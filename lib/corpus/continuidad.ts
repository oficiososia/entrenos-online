/**
 * LA CONTINUIDAD ENTRE TEMPORADAS — cómo acaba una temporada y cómo empieza
 * la siguiente, para que los resúmenes no se lean como islas.
 *
 * El entrenador (20-oct-2026): «si te fijas en los resúmenes, hay que luego
 * UNIRLOS para que se entienda la continuidad de todo el sistema». El corte de
 * temporada es arbitrario (`CORTE_DE_TEMPORADA`, lib/importacion-tp/
 * temporada.ts): un bloque, una progresión o el calendario del club pueden
 * cruzarlo, y cada resumen —una llamada al modelo por temporada— solo ve su
 * lado. Esto los COSE sin llamar a ningún modelo: por cada par de temporadas
 * consecutivas de un atleta, una FRONTERA con
 *
 *   · la CARGA a los dos lados: horas y sesiones planificadas por semana, N
 *     semanas antes y N después del corte, leídas de `corpus_sesiones` (de
 *     TODO el perfil: la semana que el corte parte sale una vez, entera);
 *   · el bloque que CIERRA la de antes y el que ABRE la de después, y si el
 *     corte parece partir un bloque (el de antes llega a su última semana sin
 *     cierre visto y el de después empieza en su primera con la misma fase);
 *   · las PROGRESIONES que se cortan, que siguen (misma disciplina y zona a
 *     los dos lados) o que empiezan;
 *   · las COMPETICIONES cerca del corte y el calendario del CLUB si lo cruza.
 *
 * La continuidad se calcula sobre las FECHAS reales de cada temporada, no
 * sobre su etiqueta ni sobre el corte de hoy: el histórico es una línea
 * continua (decisión del entrenador, 20-oct-2026) y una temporada es solo la
 * ventana que se resume. Por eso valen igual temporadas de cortes mezclados
 * (las del 1-jul guardadas antes del 20-oct, las del 1-nov, los trozos
 * recortados entre ellas) y temporadas con HUECO entre medias:
 *   · seguidas (`diasEntreMedias` = 0) o solapadas (< 0): la frontera es el
 *     primer día de la de después, y la semana que parte, una vez y entera;
 *   · con hueco (> 0): la carga de antes son las N semanas que ACABAN con el
 *     último día de la de antes, y la de después las N que EMPIEZAN con el
 *     primero de la de después (el hueco no tiene filas: no se inventa); un
 *     bloque no se da por «partido» y una progresión no «sigue» a través de un
 *     hueco de más de `DIAS_DE_FRONTERA` días.
 *
 * Todo sale de lo que ya está guardado y citado (los resúmenes con su
 * procedencia y las filas planificadas): nada se infiere aquí que no esté en
 * un resumen o en las filas. Una temporada sin resumen aporta solo su carga.
 * El NIVEL del atleta no se cose: `perfil_entonces` es la foto de HOY de la
 * ficha en todas las temporadas (propuesta del importador §F4), así que no
 * hay un «nivel de entonces» que comparar. Lo que cambia en el MÉTODO
 * (notación, esquema de fuerza) tampoco: eso pide leer las dos temporadas a
 * la vez, y es la decisión abierta de `docs/specs/corpus-historico/
 * continuidad-entre-temporadas.md`.
 *
 * Puro: sin BD, sin red, sin reloj. Lo llama `lib/corpus/temporadas-pasadas.ts`
 * (la vista de la ficha del atleta).
 */

import type { ResumenTemporada } from "@/lib/ai/resumen-temporada-historica";
import { lunesDe } from "@/lib/periodization/mapa-temporada/temporada";
import { shiftIso } from "@/lib/periodization/utils";

/** Semanas a cada lado del corte que se miran por defecto (un mesociclo largo del entrenador). */
export const SEMANAS_A_CADA_LADO = 6;

/** Días antes/después del corte en que una progresión o competición cuenta como «en la frontera». */
const DIAS_DE_FRONTERA = 21;

export interface TemporadaParaCoser {
  id: string;
  desde: string;
  hasta: string;
  /** «24/25». */
  etiqueta: string;
  /** `null` si no hay resumen generado (o no se puede leer). */
  resumen: ResumenTemporada | null;
}

export interface FilaParaCoser {
  workout_day: string;
  duracion_planificada_h: number | null;
}

export interface SemanaDeLaFrontera {
  /** Lunes `AAAA-MM-DD`. */
  lunes: string;
  /** De qué lado del corte cae: la que el corte parte (no empieza en lunes) es «partida». */
  lado: "antes" | "partida" | "despues";
  /** Horas planificadas (las filas sin duración no suman). */
  horas: number;
  /** Filas planificadas. */
  sesiones: number;
}

type Bloque = ResumenTemporada["bloques"][number];
type Progresion = ResumenTemporada["progresiones"][number];
type Competicion = ResumenTemporada["competiciones"][number];

export interface ProgresionEnLaFrontera {
  disciplina: Progresion["disciplina"];
  zona: string | null;
  /** «sigue»: una acaba cerca del corte y otra de la misma disciplina y zona empieza cerca, al otro lado. */
  estado: "sigue" | "se_corta" | "empieza";
  /** Sus peldaños antes del corte (la que acaba), en su notación. */
  antes: Pick<Progresion, "peldanos" | "desde" | "hasta"> | null;
  /** Sus peldaños después del corte (la que empieza). */
  despues: Pick<Progresion, "peldanos" | "desde" | "hasta"> | null;
}

export interface Frontera {
  antes: { id: string; etiqueta: string; hasta: string };
  despues: { id: string; etiqueta: string; desde: string };
  /** Días sin temporada entre las dos (0 = seguidas; negativo = se solapan: cortes distintos). */
  diasEntreMedias: number;
  semanas: SemanaDeLaFrontera[];
  /** Media de horas por semana de las semanas enteras de cada lado (null si ninguna tiene filas). */
  horasPorSemana: { antes: number | null; despues: number | null };
  bloqueQueCierra: Bloque | null;
  bloqueQueAbre: Bloque | null;
  /** El corte parece caer a mitad de un bloque (ver la cabecera). */
  bloquePartido: boolean;
  progresiones: ProgresionEnLaFrontera[];
  competiciones: Array<Competicion & { lado: "antes" | "despues" }>;
  /** El calendario del club llega al final de la de antes y/o arranca al principio de la de después. */
  club: { antes: ResumenTemporada["calendario_club"]; despues: ResumenTemporada["calendario_club"] };
}

const DIA_MS = 86_400_000;
const diasEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DIA_MS);
const redondear = (n: number) => Math.round(n * 100) / 100;

/** ¿La fecha `f` está a `dias` o menos del día `dia`? */
const cerca = (f: string, dia: string, dias: number) => Math.abs(diasEntre(dia, f)) <= dias;

/** Las semanas de una frontera sin hueco: la del corte `corte` (el primer día de la de después) en medio. */
function lunesAlrededorDelCorte(corte: string, semanasALado: number): Array<{ lunes: string; lado: SemanaDeLaFrontera["lado"] }> {
  const lunesDelCorte = lunesDe(corte);
  const partida = lunesDelCorte !== corte;
  // Antes: las N semanas enteras anteriores a la del corte. Después: la del corte (si empieza en lunes) y las siguientes.
  const lunes: Array<{ lunes: string; lado: SemanaDeLaFrontera["lado"] }> = [];
  for (let i = semanasALado; i >= 1; i--) lunes.push({ lunes: shiftIso(lunesDelCorte, -7 * i), lado: "antes" });
  if (partida) lunes.push({ lunes: lunesDelCorte, lado: "partida" });
  const primeraDespues = partida ? shiftIso(lunesDelCorte, 7) : lunesDelCorte;
  for (let i = 0; i < semanasALado; i++) lunes.push({ lunes: shiftIso(primeraDespues, 7 * i), lado: "despues" });
  return lunes;
}

/**
 * Las semanas de la frontera entre una temporada que acaba en `finAntes` y
 * otra que empieza en `inicioDespues`, por sus fechas reales (ver la
 * cabecera): sin hueco, alrededor del corte; con hueco, las N que acaban con
 * la de antes y las N que empiezan con la de después.
 */
function semanasDeLaFrontera(
  finAntes: string,
  inicioDespues: string,
  filas: readonly FilaParaCoser[],
  semanasALado: number,
): SemanaDeLaFrontera[] {
  const ultimaAntes = lunesDe(finAntes);
  const primeraDespues = lunesDe(inicioDespues);
  const hueco = diasEntre(finAntes, inicioDespues) > 1;
  const lunes: Array<{ lunes: string; lado: SemanaDeLaFrontera["lado"] }> = [];
  if (!hueco || ultimaAntes === primeraDespues) {
    lunes.push(...lunesAlrededorDelCorte(inicioDespues, semanasALado));
  } else {
    for (let i = semanasALado - 1; i >= 0; i--) lunes.push({ lunes: shiftIso(ultimaAntes, -7 * i), lado: "antes" });
    for (let i = 0; i < semanasALado; i++) lunes.push({ lunes: shiftIso(primeraDespues, 7 * i), lado: "despues" });
  }

  const porLunes = new Map(lunes.map((l) => [l.lunes, { ...l, horas: 0, sesiones: 0 }]));
  for (const f of filas) {
    const s = porLunes.get(lunesDe(f.workout_day));
    if (!s) continue;
    s.sesiones++;
    s.horas += f.duracion_planificada_h ?? 0;
  }
  return [...porLunes.values()].map((s) => ({ ...s, horas: redondear(s.horas) }));
}

function media(semanas: readonly SemanaDeLaFrontera[], lado: "antes" | "despues"): number | null {
  const suyas = semanas.filter((s) => s.lado === lado);
  if (!suyas.some((s) => s.sesiones > 0)) return null;
  return redondear(suyas.reduce((a, s) => a + s.horas, 0) / suyas.length);
}

function ultimoBloque(r: ResumenTemporada | null): Bloque | null {
  if (!r || r.bloques.length === 0) return null;
  return [...r.bloques].sort((a, b) => a.hasta.localeCompare(b.hasta)).at(-1) ?? null;
}

function primerBloque(r: ResumenTemporada | null): Bloque | null {
  if (!r || r.bloques.length === 0) return null;
  return [...r.bloques].sort((a, b) => a.desde.localeCompare(b.desde))[0] ?? null;
}

const claveDeProgresion = (p: Pick<Progresion, "disciplina" | "zona">) =>
  `${p.disciplina}|${(p.zona ?? "").trim().toLowerCase()}`;

function progresionesDeLaFrontera(
  antes: ResumenTemporada | null,
  despues: ResumenTemporada | null,
  finAntes: string,
  inicioDespues: string,
): ProgresionEnLaFrontera[] {
  const queAcaban = (antes?.progresiones ?? []).filter((p) => cerca(p.hasta, finAntes, DIAS_DE_FRONTERA));
  const queEmpiezan = (despues?.progresiones ?? []).filter((p) => cerca(p.desde, inicioDespues, DIAS_DE_FRONTERA));
  // A través de un hueco largo nada «sigue»: lo de antes se corta y lo de después empieza.
  const puedeSeguir = diasEntre(finAntes, inicioDespues) - 1 <= DIAS_DE_FRONTERA;
  const sinPareja = new Set(queEmpiezan);
  const out: ProgresionEnLaFrontera[] = [];
  const tramo = (p: Progresion) => ({ peldanos: p.peldanos, desde: p.desde, hasta: p.hasta });
  for (const a of queAcaban) {
    const pareja = puedeSeguir ? queEmpiezan.find((d) => sinPareja.has(d) && claveDeProgresion(d) === claveDeProgresion(a)) : undefined;
    if (pareja) sinPareja.delete(pareja);
    out.push({
      disciplina: a.disciplina,
      zona: a.zona,
      estado: pareja ? "sigue" : "se_corta",
      antes: tramo(a),
      despues: pareja ? tramo(pareja) : null,
    });
  }
  for (const d of queEmpiezan) {
    if (sinPareja.has(d)) out.push({ disciplina: d.disciplina, zona: d.zona, estado: "empieza", antes: null, despues: tramo(d) });
  }
  return out;
}

/**
 * Las fronteras entre las temporadas consecutivas de UN atleta (en el orden de
 * sus fechas, la más antigua primero). `filas` son sus filas planificadas de
 * todo el corpus (de cualquier temporada).
 */
export function coserTemporadas(
  temporadas: readonly TemporadaParaCoser[],
  filas: readonly FilaParaCoser[],
  semanasALado: number = SEMANAS_A_CADA_LADO,
): Frontera[] {
  const ordenadas = [...temporadas].sort((a, b) => a.desde.localeCompare(b.desde));
  const fronteras: Frontera[] = [];
  for (let i = 1; i < ordenadas.length; i++) {
    const a = ordenadas[i - 1]!;
    const b = ordenadas[i]!;
    const diasEntreMedias = diasEntre(a.hasta, b.desde) - 1;
    const semanas = semanasDeLaFrontera(a.hasta, b.desde, filas, semanasALado);
    const cierra = ultimoBloque(a.resumen);
    const abre = primerBloque(b.resumen);
    const ultimaSemanaDeA = lunesDe(a.hasta);
    const primeraSemanaDeB = lunesDe(b.desde);
    const bloquePartido =
      diasEntreMedias <= 0 &&
      cierra !== null &&
      abre !== null &&
      cierra.cierre === null &&
      lunesDe(cierra.hasta) >= shiftIso(ultimaSemanaDeA, -7) &&
      lunesDe(abre.desde) <= shiftIso(primeraSemanaDeB, 7) &&
      cierra.fase !== null &&
      cierra.fase === abre.fase;

    const competiciones: Frontera["competiciones"] = [
      ...(a.resumen?.competiciones ?? []).filter((c) => cerca(c.fecha, a.hasta, DIAS_DE_FRONTERA)).map((c) => ({ ...c, lado: "antes" as const })),
      ...(b.resumen?.competiciones ?? []).filter((c) => cerca(c.fecha, b.desde, DIAS_DE_FRONTERA)).map((c) => ({ ...c, lado: "despues" as const })),
    ];
    const clubAntes = a.resumen?.calendario_club ?? null;
    const clubDespues = b.resumen?.calendario_club ?? null;

    fronteras.push({
      antes: { id: a.id, etiqueta: a.etiqueta, hasta: a.hasta },
      despues: { id: b.id, etiqueta: b.etiqueta, desde: b.desde },
      diasEntreMedias,
      semanas,
      horasPorSemana: { antes: media(semanas, "antes"), despues: media(semanas, "despues") },
      bloqueQueCierra: cierra,
      bloqueQueAbre: abre,
      bloquePartido,
      progresiones: progresionesDeLaFrontera(a.resumen, b.resumen, a.hasta, b.desde),
      competiciones,
      club: {
        antes: clubAntes && cerca(clubAntes.hasta, a.hasta, DIAS_DE_FRONTERA) ? clubAntes : null,
        despues: clubDespues && cerca(clubDespues.desde, b.desde, DIAS_DE_FRONTERA) ? clubDespues : null,
      },
    });
  }
  return fronteras;
}
