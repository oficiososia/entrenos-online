/**
 * sugeridor-de-huecos.ts — QUÉ PONER EN ESTE HUECO, de SU biblioteca, por
 * REGLAS. Sin LLM: instantáneo, gratis y determinista (mismo hueco y mismos
 * datos → mismas sugerencias, en el mismo orden). PURO: no lee la base ni el
 * reloj; el cargador (`sugeridor-de-huecos-datos.ts`) le trae todo.
 *
 * Lo pide el «＋» de un día en la vista de semanas
 * (components/periodization/panel-del-hueco.tsx): 2-5 entrenos por
 * disciplina (natación, carrera, bici, fuerza), cada uno con su POR QUÉ en una
 * frase. El entrenador pone, descarta o ignora; nada se escribe sin su clic.
 *
 * ── NO ES UN MOTOR NUEVO: REUTILIZA LOS QUE YA HAY ──────────────────────────
 *  · El peldaño lo decide `proyectarFila` (proyectar-semana.ts), lo MISMO que
 *    «Duplicar y progresar»: arranca del peldaño que puso él y avanza por SU
 *    orden de la biblioteca (progresion-por-orden.ts): al final de su escalera
 *    repite el último y en la descarga baja uno.
 *  · Los pasos entre la semana anterior y esta los cuenta
 *    `pasosRelativosDesdeLaBase` (duplicate-week.ts): +1 dentro del bloque y
 *    REINICIO al entrar en uno nuevo (decisión del entrenador, 12-oct).
 *  · La celda a su nivel la resuelve `resolveCatalogWorkout`
 *    (resolve-catalog-workout.ts), con la regla de nivel del entrenador
 *    (nivel exacto → inferiores → +1), la misma que usa el motor.
 *  · Lo que la semana PIDE sale de la Foto (`microcycle_zone_distribution`),
 *    que ya calcula el motor por fase y tipo de semana (carga/descarga).
 *
 * ── LAS REGLAS (en orden de peso) ────────────────────────────────────────────
 *  (a) `semana_anterior` — lo que tenía ESE MISMO DÍA la semana pasada, en su
 *      misma familia, con el peldaño que toca esta semana (+1 dentro del
 *      bloque; mismo peldaño al empezar bloque; baja en descarga). Vale para
 *      cualquier sesión: catálogo, sesión de biblioteca o fuerza (que se
 *      re-dosifica con la semana del bloque, como al duplicar).
 *  (b) `fase_y_semana` — las zonas que la Foto pide ESTA semana para esa
 *      disciplina y que aún no están puestas, cada una con la celda a su nivel
 *      y el peldaño de su semana del bloque. Sin Foto, las zonas de su semana
 *      pasada; sin ninguna de las dos, las de `zonasPorDefecto` (y en
 *      descarga nunca por encima de `zonaMaxEnDescarga`).
 *  (c) `nivel` — el nivel del atleta en esa disciplina
 *      (athlete_discipline_levels) elige la celda en (b) y rellena con otras
 *      familias de su nivel si faltan sugerencias. Si lo que tenía la semana
 *      pasada es de OTRO nivel, se dice — el salto de nivel lo decide él.
 *  (d) `historial` — no propone nada por sí sola: SUBE lo que él suele poner y
 *      HUNDE (al final, nunca oculto) lo que descarta repetidamente en esa
 *      fase, contado del registro de decisiones (`sugerencias_decisiones`).
 *      Sin el registro (migración sin aplicar), no pesa nada.
 *
 * ── LOS PARÁMETROS SON SUYOS ────────────────────────────────────────────────
 * Todos los números viven en `PARAMETROS_SUGERIDOR` y se pueden pasar por
 * llamada. No son doctrina recalibrada aquí: son el arranque, a ajustar con lo
 * que diga el registro.
 */

import { collectFamilyRungs } from "./assign-catalog-workouts";
import type { PlanPhase } from "./discipline-volume";
import { proyectarFila, tituloDeDosisDeFuerza, type SemanaDestino } from "./proyectar-semana";
import { resolveCatalogWorkout, type CatalogBlockRow } from "./resolve-catalog-workout";
import { zoneNumber } from "@/lib/zones";

/* -------------------------------------------------------------------------- */
/* Parámetros                                                                  */
/* -------------------------------------------------------------------------- */

export type DisciplinaSugerible = "natacion" | "carrera" | "ciclismo" | "fuerza";

export interface ParametrosSugeridor {
  /** Disciplinas que se ofrecen, en este orden (las del mismo día pasado van primero). */
  disciplinas: DisciplinaSugerible[];
  /** Tope de sugerencias por disciplina. */
  maxPorDisciplina: number;
  /** Mínimo al que se intenta llegar rellenando con la regla de nivel. */
  minPorDisciplina: number;
  /** Peso de base de cada regla. */
  puntosSemanaAnterior: number;
  puntosFotoDeLaSemana: number;
  puntosNivel: number;
  /** (d) cuánto sube cada vez que la puso en esa fase, y hasta cuántas cuenta. */
  puntosPorPuesta: number;
  topePuestas: number;
  /** (d) cuánto baja cada descarte en esa fase. */
  puntosPorDescarte: number;
  /** (d) a partir de cuántos descartes en esa fase se dice «lo descartas a menudo». */
  descartesParaHundir: number;
  /** Zona más alta que se propone en semana de descarga SIN Foto que lo diga. */
  zonaMaxEnDescarga: number;
  /** Zonas de arranque sin Foto ni semana pasada (la primera manda). */
  zonasPorDefecto: string[];
  /** Zonas que la regla de nivel usa para rellenar en semana de carga. */
  zonasDeRelleno: string[];
}

export const PARAMETROS_SUGERIDOR: ParametrosSugeridor = {
  disciplinas: ["natacion", "carrera", "ciclismo", "fuerza"],
  maxPorDisciplina: 5,
  minPorDisciplina: 2,
  puntosSemanaAnterior: 100,
  puntosFotoDeLaSemana: 70,
  puntosNivel: 40,
  puntosPorPuesta: 8,
  topePuestas: 5,
  puntosPorDescarte: 15,
  descartesParaHundir: 3,
  zonaMaxEnDescarga: 2,
  zonasPorDefecto: ["Z2", "Z1"],
  zonasDeRelleno: ["Z2", "Z1", "Z3"],
};

/* -------------------------------------------------------------------------- */
/* El contexto (lo trae el cargador)                                           */
/* -------------------------------------------------------------------------- */

/** La semana del hueco, situada en su bloque — mismo cálculo que «Duplicar». */
export interface SemanaDelHueco {
  deload: boolean;
  phase: PlanPhase;
  loadWeeksInBlock: number;
  weekInBlock: number;
  /** `pasosRelativosDesdeLaBase(semanaAnterior → esta)`: 1 dentro del bloque, reinicio al cambiar. */
  pasosDesdeLaAnterior: number;
  mismoBloqueQueLaAnterior: boolean;
  /** `training_phases.code` del bloque (clave del historial). */
  faseCodigo: string;
  /** Nombre legible de la fase («Base», «Específico»…). */
  faseNombre: string;
}

/** Una sesión ya puesta (esta semana o la anterior). */
export interface SesionPuesta {
  id: string;
  fecha: string;
  /** Código de disciplina del catálogo; `null` = libre sin disciplina. */
  disciplina: string | null;
  workoutId: number | null;
  zona: string | null;
  esFuerza: boolean;
  /** Título legible (para decir «tu rodaje del martes»). */
  titulo: string;
}

/** Una casilla de la Foto de esta semana: cuántas sesiones pide de (disciplina, zona). */
export interface CasillaDeLaFoto {
  disciplina: string;
  zona: string;
  sesiones: number;
}

export interface HistorialDeFamilia {
  puestas: number;
  descartadas: number;
}

export interface ContextoDelHueco {
  /** Día del hueco, `YYYY-MM-DD`. */
  fecha: string;
  /** «lunes», «martes»… (para el porqué). */
  diaNombre: string;
  semana: SemanaDelHueco;
  /** Lo que había ESE MISMO DÍA la semana anterior. */
  anteriorMismoDia: SesionPuesta[];
  /** La semana anterior entera (para las zonas cuando no hay Foto). */
  anteriorSemana: SesionPuesta[];
  /** Lo que ya hay esta semana (para no repetir y descontar de la Foto). */
  estaSemana: SesionPuesta[];
  /** La Foto de esta semana. `null` = la semana no tiene rejilla. */
  rejilla: CasillaDeLaFoto[] | null;
  /** Nivel N del atleta por código de disciplina (sin entrada = no declarado). */
  niveles: Partial<Record<string, number>>;
  /** Índice del catálogo (`loadCatalogIndex`). */
  index: readonly CatalogBlockRow[];
  /** Traducciones del catálogo (ids ↔ códigos). */
  catalogo: {
    disciplinaIdPorCodigo: ReadonlyMap<string, number>;
    /** Clave `disciplina|Zx` → `zones.id` (las zonas son POR disciplina en la BD). */
    zonaIdPorCodigo: ReadonlyMap<string, number>;
    nivelIdPorN: ReadonlyMap<number, number>;
    nivelNPorId: ReadonlyMap<number, number>;
  };
  /** Clave `fase|disciplina|familia` → lo que hizo con ella. Vacío sin registro. */
  historial: ReadonlyMap<string, HistorialDeFamilia>;
}

/* -------------------------------------------------------------------------- */
/* La salida                                                                   */
/* -------------------------------------------------------------------------- */

export type ReglaSugerencia = "semana_anterior" | "fase_y_semana" | "nivel";

export interface Sugerencia {
  /** Estable entre llamadas con los mismos datos. */
  clave: string;
  disciplina: DisciplinaSugerible;
  regla: ReglaSugerencia;
  /** Una frase: por qué esto, aquí. */
  porque: string;
  puntos: number;
  /** «Poner» = asignar este entreno del catálogo. */
  workoutId: number | null;
  /**
   * «Poner» = copiar ESTA sesión de la semana anterior al hueco, con el
   * peldaño que toca (el mismo camino que «Duplicar y progresar»). Solo regla (a).
   */
  copiarDe: string | null;
  /** Familia para el registro y la regla (d). `null` = texto libre. */
  familia: string | null;
  zona: string | null;
  /** Nivel N del entreno sugerido (`null` si no es de catálogo). */
  nivel: number | null;
  peldano: { de: number | null; a: number | null; total: number } | null;
  /** Título para lo que no es de catálogo (fuerza, sesión, libre). */
  titulo: string | null;
}

export interface SugerenciasPorDisciplina {
  disciplina: DisciplinaSugerible;
  sugerencias: Sugerencia[];
  /** Por qué no hay (o hay pocas), dicho para él. `null` si no hace falta. */
  nota: string | null;
}

/* -------------------------------------------------------------------------- */
/* Utilidades                                                                  */
/* -------------------------------------------------------------------------- */

const NOMBRE_DISCIPLINA: Record<DisciplinaSugerible, string> = {
  natacion: "natación",
  carrera: "carrera",
  ciclismo: "bici",
  fuerza: "fuerza",
};

function aSugerible(s: SesionPuesta): DisciplinaSugerible | null {
  if (s.esFuerza) return "fuerza";
  if (s.disciplina === "natacion" || s.disciplina === "carrera" || s.disciplina === "ciclismo") {
    return s.disciplina;
  }
  return null;
}

/** Clave de familia: la escalera del catálogo, o el propio entreno si no tiene. */
export function familiaDe(block: CatalogBlockRow | undefined, workoutId: number | null): string | null {
  if (block?.familyId) return `fam:${block.familyId}`;
  if (workoutId != null) return `w:${workoutId}`;
  return null;
}

export function claveDeHistorial(faseCodigo: string, disciplina: string, familia: string): string {
  return `${faseCodigo}|${disciplina}|${familia}`;
}

function semanaDestino(semana: SemanaDelHueco, pasos?: number): SemanaDestino {
  return {
    deload: semana.deload,
    phase: semana.phase,
    loadWeeksInBlock: semana.loadWeeksInBlock,
    weekInBlock: semana.weekInBlock,
    ...(pasos != null ? { pasosDesdeLaBase: pasos } : {}),
  };
}

function peldanoTexto(de: number | null, a: number | null, total: number): string {
  if (a == null || total < 2) return "";
  if (de != null && de !== a) return `peldaño ${de} → ${a} de ${total}`;
  return `peldaño ${a} de ${total}`;
}

/* -------------------------------------------------------------------------- */
/* (a) la semana anterior                                                      */
/* -------------------------------------------------------------------------- */

function reglaSemanaAnterior(ctx: ContextoDelHueco, p: ParametrosSugeridor): Sugerencia[] {
  const out: Sugerencia[] = [];
  const dia = ctx.diaNombre;
  for (const s of ctx.anteriorMismoDia) {
    const disciplina = aSugerible(s);
    if (!disciplina) continue;

    if (s.esFuerza) {
      const titulo = `Fuerza · ${tituloDeDosisDeFuerza(ctx.semana.weekInBlock)}`;
      out.push({
        clave: `semana_anterior:${s.id}`,
        disciplina,
        regla: "semana_anterior",
        porque: `Tu fuerza del ${dia} pasado con la dosis de la semana ${ctx.semana.weekInBlock} del bloque, como al duplicar.`,
        puntos: p.puntosSemanaAnterior,
        workoutId: null,
        copiarDe: s.id,
        familia: "fuerza",
        zona: null,
        nivel: null,
        peldano: null,
        titulo,
      });
      continue;
    }

    if (s.workoutId == null) {
      out.push({
        clave: `semana_anterior:${s.id}`,
        disciplina,
        regla: "semana_anterior",
        porque: `Tu ${dia} de la semana pasada, tal cual.`,
        puntos: p.puntosSemanaAnterior,
        workoutId: null,
        copiarDe: s.id,
        familia: null,
        zona: s.zona,
        nivel: null,
        peldano: null,
        titulo: s.titulo,
      });
      continue;
    }

    const proy = proyectarFila({
      sourceId: s.id,
      workoutId: s.workoutId,
      index: ctx.index,
      // La MISMA proyección que escribe «Poner» (`copiarSesionConProgresion`):
      // lo que se enseña aquí es exactamente lo que se escribe.
      semana: semanaDestino(ctx.semana, ctx.semana.pasosDesdeLaAnterior),
    });
    const destinoId = proy.workoutIdDestino ?? s.workoutId;
    const block = ctx.index.find((r) => r.workoutId === destinoId);
    const nivel = block ? (ctx.catalogo.nivelNPorId.get(block.levelId) ?? null) : null;
    const pel = peldanoTexto(proy.peldanoOrigen, proy.peldanoDestino, proy.totalPeldanos);

    let porque: string;
    switch (proy.motivo) {
      case "sube": {
        const n = (proy.peldanoDestino ?? 0) - (proy.peldanoOrigen ?? 0);
        porque = `+${n > 0 ? n : 1} peldaño sobre tu ${dia} de la semana pasada (${pel}).`;
        break;
      }
      case "descarga":
        porque = proy.cambia
          ? `Semana de descarga: tu ${dia} pasado un peldaño más suave (${pel}).`
          : `Semana de descarga: tu ${dia} pasado, que ya es el primero de su nivel (${pel}).`;
        break;
      case "base":
        porque = ctx.semana.mismoBloqueQueLaAnterior
          ? `Tu ${dia} de la semana pasada, en su mismo peldaño (${pel}).`
          : `Bloque nuevo: tu ${dia} de la semana pasada en su mismo peldaño, como al duplicar.`;
        break;
      case "repite_fin_de_escalera":
        porque =
          proy.totalPeldanos > 1
            ? `Tu ${dia} de la semana pasada; ya es el último de su nivel (${pel}).`
            : `Tu ${dia} de la semana pasada, igual: su nivel solo tiene un peldaño.`;
        break;
      case "repite_por_diseno":
        porque = `Tu ${dia} de la semana pasada, igual: ${proy.zona ?? "esa zona"} no lleva escalera, la dosis la mueve la semana.`;
        break;
      case "repite_sin_suyos":
        porque = `Tu ${dia} de la semana pasada, igual: lo que sigue en su nivel no es tuyo (${pel}).`;
        break;
      default:
        porque = `Tu ${dia} de la semana pasada, tal cual.`;
    }

    // (c) Si lo que tenía es de OTRO nivel que el suyo, se dice — no se cambia.
    const nivelAtleta = s.disciplina ? ctx.niveles[s.disciplina] : undefined;
    if (nivel != null && nivelAtleta != null && nivel !== nivelAtleta) {
      porque += ` Ojo: es de N${nivel} y su nivel en ${NOMBRE_DISCIPLINA[disciplina]} es N${nivelAtleta}; el salto de nivel lo decides tú.`;
    }

    out.push({
      clave: `semana_anterior:${s.id}`,
      disciplina,
      regla: "semana_anterior",
      porque,
      puntos: p.puntosSemanaAnterior,
      workoutId: destinoId,
      copiarDe: s.id,
      familia: familiaDe(block, destinoId),
      zona: block?.zoneCode ?? s.zona,
      nivel,
      peldano: proy.totalPeldanos > 0
        ? { de: proy.peldanoOrigen, a: proy.peldanoDestino, total: proy.totalPeldanos }
        : null,
      titulo: null,
    });
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* (b)+(c) lo que pide la semana, a su nivel                                   */
/* -------------------------------------------------------------------------- */

interface ZonaPedida {
  zona: string;
  porque: string;
}

/** Las zonas que esta semana pide para `disciplina`, con el porqué de cada una. */
function zonasQuePideLaSemana(
  ctx: ContextoDelHueco,
  disciplina: string,
  p: ParametrosSugeridor,
): ZonaPedida[] {
  const fase = ctx.semana.faseNombre;
  const tipoSemana = ctx.semana.deload
    ? "semana de descarga"
    : `semana ${ctx.semana.weekInBlock} de ${ctx.semana.loadWeeksInBlock} de carga`;
  const nombre = NOMBRE_DISCIPLINA[disciplina as DisciplinaSugerible] ?? disciplina;

  if (ctx.rejilla) {
    const puestas = new Map<string, number>();
    for (const s of ctx.estaSemana) {
      if (s.disciplina === disciplina && s.zona) puestas.set(s.zona, (puestas.get(s.zona) ?? 0) + 1);
    }
    return ctx.rejilla
      .filter((c) => c.disciplina === disciplina && c.sesiones > 0)
      .map((c) => ({ c, llevas: puestas.get(c.zona) ?? 0 }))
      .filter((x) => x.c.sesiones > x.llevas)
      .sort((a, b) => b.c.sesiones - b.llevas - (a.c.sesiones - a.llevas) || a.c.zona.localeCompare(b.c.zona))
      .map(({ c, llevas }) => ({
        zona: c.zona,
        porque: `Tu Foto pide ${c.sesiones} de ${c.zona} en ${nombre} esta semana y llevas ${llevas}; ${tipoSemana} en ${fase}.`,
      }));
  }

  const tope = (z: string) => !ctx.semana.deload || (zoneNumber(z) ?? 99) <= p.zonaMaxEnDescarga;
  const deLaPasada = new Map<string, number>();
  for (const s of ctx.anteriorSemana) {
    if (s.disciplina === disciplina && s.zona && tope(s.zona)) {
      deLaPasada.set(s.zona, (deLaPasada.get(s.zona) ?? 0) + 1);
    }
  }
  if (deLaPasada.size > 0) {
    return [...deLaPasada.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([zona]) => ({
        zona,
        porque: `Sin Foto esta semana: ${zona} como en tu semana pasada de ${nombre}; ${tipoSemana} en ${fase}.`,
      }));
  }
  return p.zonasPorDefecto.filter(tope).map((zona) => ({
    zona,
    porque: `Sin Foto ni semana pasada de ${nombre}: ${zona}, lo más prudente; ${tipoSemana} en ${fase}.`,
  }));
}

/**
 * La celda a su nivel para (disciplina, zona) y el peldaño que toca a esta
 * semana del bloque (desde el primer peldaño, como siembra el motor).
 * `excluir` = workouts que no se quieren (ya puestos, ya sugeridos).
 */
function celdaASuNivel(
  ctx: ContextoDelHueco,
  disciplina: string,
  zona: string,
  excluir: ReadonlySet<number>,
  familiasExcluidas: ReadonlySet<string>,
  semilla: number,
): { block: CatalogBlockRow; peldano: Sugerencia["peldano"] } | null {
  const discId = ctx.catalogo.disciplinaIdPorCodigo.get(disciplina);
  const zonaId = ctx.catalogo.zonaIdPorCodigo.get(`${disciplina}|${zona}`);
  if (discId == null || zonaId == null) return null;
  const n = ctx.niveles[disciplina];
  const levelId = n != null ? (ctx.catalogo.nivelIdPorN.get(n) ?? null) : null;

  // Excluir familias enteras ya sugeridas: la variedad es de FAMILIA, no de peldaño.
  const excluidos = new Set<number>(excluir);
  for (const r of ctx.index) {
    const f = familiaDe(r, r.workoutId);
    if (f && familiasExcluidas.has(f)) excluidos.add(r.workoutId);
  }
  const base = resolveCatalogWorkout([...ctx.index], discId, zonaId, levelId, null, semilla, excluidos);
  if (!base || excluidos.has(base.workoutId)) return null;

  const rungs = collectFamilyRungs(ctx.index, base).sort(
    (a, b) => (a.variationIndex ?? 0) - (b.variationIndex ?? 0) || a.workoutId - b.workoutId,
  );
  if (rungs.length < 2) {
    return { block: base, peldano: rungs.length === 1 ? { de: null, a: 1, total: 1 } : null };
  }
  const proy = proyectarFila({
    sourceId: `celda:${base.workoutId}`,
    workoutId: rungs[0]!.workoutId,
    index: ctx.index,
    semana: semanaDestino(ctx.semana),
  });
  const elegido = ctx.index.find((r) => r.workoutId === proy.workoutIdDestino) ?? base;
  if (excluir.has(elegido.workoutId)) return null;
  return {
    block: elegido,
    peldano: { de: null, a: proy.peldanoDestino, total: proy.totalPeldanos },
  };
}

function reglaFaseYNivel(
  ctx: ContextoDelHueco,
  disciplina: Exclude<DisciplinaSugerible, "fuerza">,
  yaSugeridos: readonly Sugerencia[],
  p: ParametrosSugeridor,
): Sugerencia[] {
  const out: Sugerencia[] = [];
  const excluir = new Set<number>();
  for (const s of ctx.estaSemana) if (s.workoutId != null && s.fecha === ctx.fecha) excluir.add(s.workoutId);
  const familias = new Set<string>();
  for (const s of yaSugeridos) {
    if (s.workoutId != null) excluir.add(s.workoutId);
    if (s.familia) familias.add(s.familia);
  }
  const nivelAtleta = ctx.niveles[disciplina];
  const nombre = NOMBRE_DISCIPLINA[disciplina];
  const sinNivel = nivelAtleta == null ? ` Sin nivel declarado en ${nombre}: elige el nivel la regla del motor.` : "";

  const empujar = (
    zona: string,
    regla: ReglaSugerencia,
    porqueBase: string,
    puntos: number,
    semilla: number,
  ): boolean => {
    const r = celdaASuNivel(ctx, disciplina, zona, excluir, familias, semilla);
    if (!r) return false;
    const familia = familiaDe(r.block, r.block.workoutId);
    const nivel = ctx.catalogo.nivelNPorId.get(r.block.levelId) ?? null;
    const pel = r.peldano ? peldanoTexto(r.peldano.de, r.peldano.a, r.peldano.total) : "";
    // El nivel se dice, y si NO es el suyo (la regla de nivel del motor cae
    // a uno inferior cuando su nivel no tiene otra familia), se dice cuál es
    // el suyo: nunca «a su nivel» sobre un entreno de otro nivel.
    const otroNivel = nivel != null && nivelAtleta != null && nivel !== nivelAtleta;
    const nivelTxt =
      nivel == null
        ? ""
        : otroNivel
          ? `N${nivel}; su nivel es N${nivelAtleta}`
          : regla === "nivel"
            ? `a su nivel, N${nivel}`
            : `N${nivel}`;
    const detalle = [nivelTxt, pel].filter(Boolean).join(", ");
    out.push({
      clave: `${regla}:${r.block.workoutId}`,
      disciplina,
      regla,
      // El detalle (nivel, peldaño) va DENTRO de la frase, antes del punto.
      porque: `${porqueBase.replace(/\.$/, "")}${detalle ? ` (${detalle})` : ""}.${sinNivel}`,
      puntos,
      workoutId: r.block.workoutId,
      copiarDe: null,
      familia,
      zona: r.block.zoneCode || zona,
      nivel,
      peldano: r.peldano,
      titulo: null,
    });
    excluir.add(r.block.workoutId);
    if (familia) familias.add(familia);
    return true;
  };

  // (b) lo que pide la semana: una por zona pedida; si sobra hueco, una
  // segunda familia de la primera zona (la que más falta).
  const pedidas = zonasQuePideLaSemana(ctx, disciplina, p);
  pedidas.forEach((z, i) => {
    empujar(z.zona, "fase_y_semana", z.porque, p.puntosFotoDeLaSemana - i, ctx.semana.weekInBlock + i * 37);
  });
  if (pedidas[0] && yaSugeridos.length + out.length < p.maxPorDisciplina) {
    empujar(
      pedidas[0].zona,
      "fase_y_semana",
      `Otra familia para el mismo hueco: ${pedidas[0].porque}`,
      p.puntosFotoDeLaSemana - pedidas.length,
      ctx.semana.weekInBlock + 101,
    );
  }

  // (c) relleno a su nivel hasta el mínimo.
  const zonasRelleno = p.zonasDeRelleno.filter(
    (z) => !ctx.semana.deload || (zoneNumber(z) ?? 99) <= p.zonaMaxEnDescarga,
  );
  let intento = 0;
  while (yaSugeridos.length + out.length < p.minPorDisciplina && intento < zonasRelleno.length * 2) {
    const zona = zonasRelleno[intento % zonasRelleno.length]!;
    empujar(
      zona,
      "nivel",
      `De tu biblioteca en ${nombre}, ${zona}, para ${ctx.semana.deload ? "una semana de descarga" : "una semana de carga"}.`,
      p.puntosNivel - intento,
      ctx.semana.weekInBlock + 211 + intento * 13,
    );
    intento += 1;
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* (d) el historial                                                            */
/* -------------------------------------------------------------------------- */

function aplicarHistorial(s: Sugerencia, ctx: ContextoDelHueco, p: ParametrosSugeridor): Sugerencia {
  if (!s.familia) return s;
  const h = ctx.historial.get(claveDeHistorial(ctx.semana.faseCodigo, s.disciplina, s.familia));
  if (!h) return s;
  let puntos = s.puntos;
  let porque = s.porque;
  if (h.puestas > 0) {
    puntos += Math.min(h.puestas, p.topePuestas) * p.puntosPorPuesta;
    porque += ` Lo has puesto ${h.puestas} ${h.puestas === 1 ? "vez" : "veces"} en ${ctx.semana.faseNombre}.`;
  }
  if (h.descartadas > 0) {
    puntos -= h.descartadas * p.puntosPorDescarte;
    if (h.descartadas >= p.descartesParaHundir) {
      // Al final, nunca oculto: él decide si lo vuelve a querer.
      puntos -= 1000;
      porque += ` Lo descartas a menudo en ${ctx.semana.faseNombre} (${h.descartadas} veces): va el último.`;
    }
  }
  return { ...s, puntos, porque };
}

/* -------------------------------------------------------------------------- */
/* La entrada                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Las sugerencias para el hueco, por disciplina. Determinista: mismo contexto
 * → mismas sugerencias en el mismo orden (desempate por la clave).
 */
export function sugerirParaElHueco(
  ctx: ContextoDelHueco,
  parametros: Partial<ParametrosSugeridor> = {},
): SugerenciasPorDisciplina[] {
  const p: ParametrosSugeridor = { ...PARAMETROS_SUGERIDOR, ...parametros };
  const anterior = reglaSemanaAnterior(ctx, p);

  // Las disciplinas que tenía ESE día van primero: es lo que más probablemente busca.
  const delDia = new Set(anterior.map((s) => s.disciplina));
  const orden = [
    ...p.disciplinas.filter((d) => delDia.has(d)),
    ...p.disciplinas.filter((d) => !delDia.has(d)),
  ];

  return orden.map((disciplina) => {
    const deAqui = anterior.filter((s) => s.disciplina === disciplina);
    const resto = disciplina === "fuerza" ? [] : reglaFaseYNivel(ctx, disciplina, deAqui, p);
    const todas = [...deAqui, ...resto]
      .map((s) => aplicarHistorial(s, ctx, p))
      .sort((a, b) => b.puntos - a.puntos || a.clave.localeCompare(b.clave))
      .slice(0, p.maxPorDisciplina);

    let nota: string | null = null;
    if (todas.length === 0) {
      nota =
        disciplina === "fuerza"
          ? `Sin fuerza el ${ctx.diaNombre} pasado. Ponla desde «Más opciones» o duplicando una semana que la tenga.`
          : `Tu biblioteca no tiene ${NOMBRE_DISCIPLINA[disciplina]} para lo que pide esta semana. Búscalo abajo, sin filtro de zona.`;
    } else if (todas.length < p.minPorDisciplina && disciplina !== "fuerza") {
      nota = `Solo ${todas.length === 1 ? "una" : todas.length} a su nivel para lo que pide esta semana; el buscador de abajo tiene el resto.`;
    }
    return { disciplina, sugerencias: todas, nota };
  });
}
