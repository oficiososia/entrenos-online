/**
 * carga-del-plan.ts — LA CARGA DEL PLAN, día a día y en TSS: lo único que
 * alimenta la forma prevista (`formaPrevista`, lib/strava/metrics.ts) en la
 * Foto, el mapa de temporada, las señales de riesgo del roster y el PMC del
 * análisis. Una carga, una proyección: las cuatro pantallas no pueden dar
 * otro TSB para la misma semana.
 *
 * Dos pasos, los dos puros:
 *
 *   1. `cargaColocada(asignaciones)` — lo PUESTO. Cada sesión cuenta su TSS en
 *      su día: `planned_tss` si lo tiene; si no, la estimación por su
 *      estructura (`estimatePlannedTss`, la del PMC del análisis), tramo a
 *      tramo (un brick suma cada segmento con su disciplina). Qué cuenta y qué
 *      no lo decide la cuenta única (`medirAsignacion`,
 *      totales-por-disciplina.ts): las propuestas de IA pendientes o
 *      rechazadas no están puestas, y la fuerza no suma TSS. Es serializable:
 *      viaja al navegador para que el mapa recalcule a cada gesto.
 *
 *   2. `cargaDiariaDelPlan` — semana ISO a semana ISO: si la semana tiene
 *      alguna sesión puesta con TSS, manda lo puesto (cada sesión en su día;
 *      los demás días, descanso); si no, la estimación del mapa
 *      (`cargaPrevista`: las horas del bloque por fase y semana). Y dice de
 *      dónde salió cada semana, «sesiones» o «estimación», para que la
 *      pantalla lo marque.
 *
 * El ECO no entra aquí NUNCA: es otra moneda (la Foto lo enseña en su
 * toggle) y meterlo en una proyección anclada en TSS era la avería de la
 * Foto. Lo prueba `carga-del-plan.test.ts`.
 */

import { estimatePlannedTss, type PhysiologyThresholds } from "@/lib/strava/metrics";
import { isValidStructure, type WorkoutStructure } from "@/lib/workouts/structure";
import type { DisciplineCode } from "@/lib/workouts/stringify";
import { formatDate, getISOWeekStart, parseDate, shiftIso } from "./utils";
import { DISCIPLINAS_DE_RESISTENCIA, medirAsignacion, type AsignacionContable } from "./totales-por-disciplina";

/** De dónde sale la carga de una semana. */
export type FuenteDeCarga = "sesiones" | "estimación";

/** Lo puesto en el plan, en TSS. Serializable (viaja al navegador). */
export interface CargaColocada {
  /** TSS por día (`YYYY-MM-DD`) de las sesiones puestas que tienen TSS. */
  porDia: Record<string, number>;
  /**
   * Por lunes ISO: sesiones de resistencia puestas que tienen TSS, y las que
   * no (sin `planned_tss` ni estructura que estimar). Solo las semanas con alguna.
   */
  porSemana: Record<string, { conTss: number; sinTss: number }>;
}

export const CARGA_COLOCADA_VACIA: CargaColocada = { porDia: {}, porSemana: {} };

/** Una asignación con lo que la carga necesita además de lo que mide la cuenta. */
export type AsignacionConCarga = AsignacionContable & {
  scheduled_date: string;
  planned_tss?: number | null;
};

/** La fórmula relativa (IF²) no lee los umbrales: `estimatePlannedTss` los pide por contrato. */
const SIN_UMBRALES: PhysiologyThresholds = {
  ftpWatts: null,
  thresholdHr: null,
  maxHr: null,
  thresholdPaceSPerKm: null,
  cssSwimSPer100m: null,
};

function esDeResistencia(code: string): code is DisciplineCode {
  return (DISCIPLINAS_DE_RESISTENCIA as readonly string[]).includes(code);
}

/** El lunes ISO de una fecha. */
function lunesDe(iso: string): string {
  return formatDate(getISOWeekStart(parseDate(iso)));
}

/**
 * El TSS de UNA asignación. `undefined` = no cuenta (no está puesta, fuerza o
 * sin disciplina de resistencia); `null` = cuenta pero nadie sabe su TSS (ni
 * `planned_tss` ni estructura que estimar) — no es cero.
 */
export function tssDeAsignacion(a: AsignacionConCarga): number | null | undefined {
  const medida = medirAsignacion(a);
  if (!medida || medida.fuerza || !esDeResistencia(medida.code)) return undefined;
  if (a.planned_tss != null && Number.isFinite(Number(a.planned_tss))) return Math.max(0, Number(a.planned_tss));
  let total: number | null = null;
  for (const t of medida.tramos) {
    if (!esDeResistencia(t.code) || !isValidStructure(t.estructura)) continue;
    const tss = estimatePlannedTss(t.estructura as WorkoutStructure, t.code, SIN_UMBRALES);
    if (tss != null && tss > 0) total = (total ?? 0) + tss;
  }
  return total;
}

/** Lo puesto en el plan, día a día y en TSS (paso 1). */
export function cargaColocada(asignaciones: Iterable<AsignacionConCarga>): CargaColocada {
  const porDia: Record<string, number> = {};
  const porSemana: Record<string, { conTss: number; sinTss: number }> = {};
  for (const a of asignaciones) {
    if (!a.scheduled_date) continue;
    const tss = tssDeAsignacion(a);
    if (tss === undefined) continue;
    const fecha = a.scheduled_date.slice(0, 10);
    const semana = (porSemana[lunesDe(fecha)] ??= { conTss: 0, sinTss: 0 });
    if (tss == null) {
      semana.sinTss += 1;
      continue;
    }
    semana.conTss += 1;
    porDia[fecha] = (porDia[fecha] ?? 0) + tss;
  }
  return { porDia, porSemana };
}

/** La carga del plan en TSS por día y la fuente de cada semana (paso 2). */
export interface CargaDelPlan {
  /** TSS por día de `[desde, hasta]` (los días sin carga no están). */
  porDia: Map<string, number>;
  /** Por lunes ISO de las semanas que tocan `[desde, hasta]`. */
  semanas: Map<string, { fuente: FuenteDeCarga; tss: number }>;
}

/**
 * La carga con la que se proyecta la forma, de `desde` a `hasta` (ambos
 * incluidos): por semana ISO, lo puesto si la semana tiene alguna sesión con
 * TSS; si no, `estimacion` (la del mapa, TSS por día). Una semana partida por
 * `desde`/`hasta` decide con TODA su semana, no con el trozo.
 */
export function cargaDiariaDelPlan(args: {
  colocada: CargaColocada | null | undefined;
  estimacion: ReadonlyMap<string, number>;
  desde: string;
  hasta: string;
}): CargaDelPlan {
  const { desde, hasta } = args;
  const colocada = args.colocada ?? CARGA_COLOCADA_VACIA;
  const porDia = new Map<string, number>();
  const semanas = new Map<string, { fuente: FuenteDeCarga; tss: number }>();
  if (!(desde <= hasta)) return { porDia, semanas };
  for (let fecha = desde; fecha <= hasta; fecha = shiftIso(fecha, 1)) {
    const lunes = lunesDe(fecha);
    let semana = semanas.get(lunes);
    if (!semana) {
      semana = { fuente: (colocada.porSemana[lunes]?.conTss ?? 0) > 0 ? "sesiones" : "estimación", tss: 0 };
      semanas.set(lunes, semana);
    }
    const crudo = semana.fuente === "sesiones" ? colocada.porDia[fecha] : args.estimacion.get(fecha);
    const tss = crudo != null && Number.isFinite(crudo) && crudo > 0 ? crudo : 0;
    if (tss > 0) porDia.set(fecha, tss);
    semana.tss += tss;
  }
  return { porDia, semanas };
}
