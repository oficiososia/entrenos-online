/**
 * dia-del-hueco.ts — A QUÉ DÍA va un hueco del grupo que cae en un día que el
 * atleta no entrena (D8, dueño 13-oct-2026). Puro y determinista: sin BD, sin
 * reloj, sin LLM.
 *
 * ── LA PETICIÓN, LITERAL ────────────────────────────────────────────────────
 * «Al día disponible que tenga sentido con toda la lógica del solapamiento de
 * entrenos» — NO al más cercano. Se prueba cada día disponible de esa semana
 * con el hueco puesto ahí, junto a TODO lo que el atleta ya tiene esa semana
 * (lo suyo y lo que le llega del grupo), y se mide con las MISMAS reglas que
 * audita el motor (`countPlacementBreaches`, session-scheduler.ts) más la que
 * el motor no cuenta por día pero el entrenador sí pidió:
 *
 *   1. dos sesiones DURAS (Z4+) el mismo día           [heurística del motor]
 *   2. fuerza el mismo día que una dura de resistencia [Robineau 2016]
 *   3. duras del MISMO sistema a menos de 2 días       [48-72 h]
 *   4. dos duras en días SEGUIDOS, de cualquier disciplina  («no dos duras seguidas»)
 *   5. más sesiones en el día que el tope (2: días dobles sí, triples no)
 *   6. dos sesiones de la MISMA disciplina el mismo día
 *   7. la víspera de su carrera solo admite una activación suave (J1)
 *   8. carga del día: cuántas sesiones tiene ya (mejor el día más libre)
 *   9. desempate: el más cercano al día del grupo, y luego el anterior
 *
 * Se compara LEXICOGRÁFICAMENTE en ese orden (romper una regla dura nunca se
 * compensa con un día más libre). El día de la carrera y los días ya vividos
 * no son candidatos. El resultado lleva SIEMPRE su porqué en una frase, para
 * marcar la fila «para revisar»: nada se mueve en silencio.
 *
 * Lo llama `aplicar-plan.ts`.
 */

import { isHardZone, countPlacementBreaches, type PlacedSession } from "@/lib/periodization/session-scheduler";

const NOMBRE_DIA = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"] as const;

export function nombreDelDia(dia: number): string {
  return NOMBRE_DIA[dia - 1] ?? `día ${dia}`;
}

const NOMBRE_DISCIPLINA: Record<string, string> = {
  natacion: "natación",
  ciclismo: "bici",
  carrera: "carrera",
  gimnasio: "fuerza",
};

/** Una sesión ya puesta en la semana del atleta (suya o del grupo). */
export interface SesionDeLaSemana {
  dia: number;
  disciplina: string;
  /** Zona de la serie principal; null en fuerza o texto libre. */
  zona: string | null;
}

export interface EntradaDiaDelHueco {
  /** El día que el grupo le dio (1..7). */
  diaDelGrupo: number;
  disciplina: string;
  zona: string | null;
  /** Días que entrena el atleta (1..7). Vacío o null = los 7. */
  diasDisponibles: readonly number[] | null;
  /** Lo que ya tiene esa semana (sin este hueco). */
  semana: readonly SesionDeLaSemana[];
  /** Días que NO pueden recibir nada: ya vividos, el día de su carrera. */
  diasBloqueados?: readonly number[];
  /** Víspera de su carrera (J1): solo una activación suave. */
  vispera?: number | null;
  /** Tope de sesiones por día. Por defecto 2 (como el motor). */
  maxPorDia?: number;
}

export type ResultadoDiaDelHueco =
  | { estado: "mismo_dia"; dia: number }
  | { estado: "movido"; dia: number; porque: string }
  | { estado: "sin_dia"; porque: string };

/** Lo que cuesta poner el hueco en un día: una tupla que se compara en orden. */
interface Coste {
  dia: number;
  dosDuras: number;
  fuerzaConDura: number;
  mismoSistemaCerca: number;
  durasSeguidas: number;
  sobreTope: number;
  mismaDisciplina: number;
  vispera: number;
  carga: number;
  distancia: number;
}

const ORDEN: Array<keyof Omit<Coste, "dia">> = [
  "dosDuras",
  "fuerzaConDura",
  "mismoSistemaCerca",
  "durasSeguidas",
  "sobreTope",
  "mismaDisciplina",
  "vispera",
  "carga",
  "distancia",
];

function esFuerza(disciplina: string): boolean {
  return disciplina === "gimnasio" || disciplina === "fuerza";
}

function esDura(s: { disciplina: string; zona: string | null }): boolean {
  return !esFuerza(s.disciplina) && s.zona != null && isHardZone(s.zona);
}

function aPlaced(s: SesionDeLaSemana): PlacedSession {
  return esFuerza(s.disciplina)
    ? { discipline: s.disciplina, zone: "", day: s.dia, strength: true }
    : { discipline: s.disciplina, zone: s.zona ?? "Z1", day: s.dia };
}

function durasEnDiasSeguidos(sesiones: readonly SesionDeLaSemana[]): number {
  const dias = [...new Set(sesiones.filter(esDura).map((s) => s.dia))].sort((a, b) => a - b);
  let n = 0;
  for (let i = 1; i < dias.length; i++) if (dias[i]! - dias[i - 1]! === 1) n += 1;
  return n;
}

function costeDe(dia: number, e: EntradaDiaDelHueco): Coste {
  const nueva: SesionDeLaSemana = { dia, disciplina: e.disciplina, zona: e.zona };
  const antes = countPlacementBreaches(e.semana.map(aPlaced), { maxSessionsPerDay: e.maxPorDia ?? 2 });
  const con = [...e.semana, nueva];
  const despues = countPlacementBreaches(con.map(aPlaced), { maxSessionsPerDay: e.maxPorDia ?? 2 });
  const delDia = e.semana.filter((s) => s.dia === dia);
  const enVispera =
    e.vispera === dia && (esDura(nueva) || (nueva.zona != null && !/^Z[12]\b/.test(nueva.zona)) || delDia.length > 0)
      ? 1
      : 0;
  return {
    dia,
    dosDuras: despues.twoHardSameDay - antes.twoHardSameDay,
    fuerzaConDura: despues.strengthWithHard - antes.strengthWithHard,
    mismoSistemaCerca: despues.sameSystemTooClose - antes.sameSystemTooClose,
    durasSeguidas: durasEnDiasSeguidos(con) - durasEnDiasSeguidos(e.semana),
    sobreTope: despues.overCapacity - antes.overCapacity,
    mismaDisciplina: delDia.some((s) => s.disciplina === e.disciplina) ? 1 : 0,
    vispera: enVispera,
    carga: delDia.length,
    distancia: Math.abs(dia - e.diaDelGrupo),
  };
}

function comparar(a: Coste, b: Coste): number {
  for (const k of ORDEN) if (a[k] !== b[k]) return a[k] - b[k];
  return a.dia - b.dia;
}

function frasesDeLoQueRompe(c: Coste, e: EntradaDiaDelHueco): string[] {
  const d = nombreDelDia(c.dia);
  const out: string[] = [];
  if (c.dosDuras > 0) out.push(`el ${d} ya tiene otra sesión dura`);
  if (c.fuerzaConDura > 0) out.push(`el ${d} juntaría fuerza con una sesión dura`);
  if (c.mismoSistemaCerca > 0) out.push(`el ${d} deja dos duras de ${NOMBRE_DISCIPLINA[e.disciplina] ?? e.disciplina} sin 48 h entre ellas`);
  if (c.durasSeguidas > 0) out.push(`el ${d} pone dos duras en días seguidos`);
  if (c.sobreTope > 0) out.push(`el ${d} pasaría de ${e.maxPorDia ?? 2} sesiones`);
  if (c.mismaDisciplina > 0) out.push(`el ${d} ya tiene ${NOMBRE_DISCIPLINA[e.disciplina] ?? e.disciplina}`);
  if (c.vispera > 0) out.push(`el ${d} es la víspera de su carrera`);
  return out;
}

/** ¿Rompe alguna regla dura (todo menos carga y distancia)? */
function rompe(c: Coste): boolean {
  return ORDEN.slice(0, 7).some((k) => c[k] > 0);
}

/**
 * El día del hueco para este atleta, con su porqué. Si el día del grupo está
 * disponible y no bloqueado, se queda (aunque rompa algo: es el día que eligió
 * el entrenador para todo el grupo; las reglas de colocación solo deciden
 * cuando HAY que mover).
 */
export function elegirDiaDelHueco(e: EntradaDiaDelHueco): ResultadoDiaDelHueco {
  const bloqueados = new Set(e.diasBloqueados ?? []);
  const disponibles = (e.diasDisponibles && e.diasDisponibles.length > 0 ? [...e.diasDisponibles] : [1, 2, 3, 4, 5, 6, 7])
    .filter((d) => Number.isInteger(d) && d >= 1 && d <= 7);
  const libres = [...new Set(disponibles)].filter((d) => !bloqueados.has(d)).sort((a, b) => a - b);

  if (libres.includes(e.diaDelGrupo)) return { estado: "mismo_dia", dia: e.diaDelGrupo };

  const motivoOrigen = bloqueados.has(e.diaDelGrupo)
    ? `El grupo lo tiene el ${nombreDelDia(e.diaDelGrupo)} y ese día no se puede (ya pasó o es su carrera)`
    : `El grupo lo tiene el ${nombreDelDia(e.diaDelGrupo)} y no entrena ese día`;

  if (libres.length === 0) {
    return { estado: "sin_dia", porque: `${motivoOrigen}; no le queda ningún día disponible esa semana: no se pone.` };
  }

  const costes = libres.map((d) => costeDe(d, e)).sort(comparar);
  const mejor = costes[0]!;
  const descartes = costes
    .slice(1)
    .filter((c) => c.distancia <= mejor.distancia && rompe(c))
    .flatMap((c) => frasesDeLoQueRompe(c, e))
    .slice(0, 2);

  let porque = `${motivoOrigen}. Va al ${nombreDelDia(mejor.dia)}`;
  if (rompe(mejor)) {
    porque += `, el que menos choca de sus días (${frasesDeLoQueRompe(mejor, e).join("; ")}): revísalo`;
  } else if (descartes.length > 0) {
    porque += `: ${descartes.join(" y ")}`;
  } else if (mejor.carga === 0) {
    porque += ": es su día disponible más libre sin chocar con nada";
  } else {
    porque += ": no choca con lo que ya tiene ese día";
  }
  return { estado: "movido", dia: mejor.dia, porque: `${porque}.` };
}
