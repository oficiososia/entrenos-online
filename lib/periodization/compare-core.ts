/**
 * compare-core.ts: Fase 7 (cierre): vista de varianza multi-atleta.
 *
 * Materializa el diferenciador de producto descrito en `diseno.md` §4.4 y
 * `plan-implementacion.md` Fase 7: una tabla donde cada FILA es un atleta y
 * las columnas son metricas de enfasis clave, con color diverging por
 * desviacion del grupo. Ninguna plataforma (TrainingPeaks incluido) muestra
 * lado a lado por que dos atletas llevan enfasis distinto con el
 * razonamiento expuesto.
 *
 * Pura (sin DB, sin React): recibe ya resuelto un `CompareAthleteInput` por
 * periodizacion (el caller server-side hace las queries y llama aqui). Test
 * colocado: `compare-core.test.ts`.
 */

import type { PeriodizationFoto } from "./fetch-foto-core";

/* -------------------------------------------------------------------------- */
/* Input                                                                      */
/* -------------------------------------------------------------------------- */

export interface CompareAthleteInput {
  periodization_id: string;
  athlete_id: string;
  athlete_name: string;
  /** athletes.performance_limiter_{swim,bike,run}: solo la disciplina limitante. */
  limiter: string | null;
  /** athlete_goal_events.target_ctl del evento A vinculado (si existe). */
  target_ctl: number | null;
  /** La foto completa de esta periodizacion (fetchPeriodizationFotoWithClient). */
  foto: PeriodizationFoto;
}

/* -------------------------------------------------------------------------- */
/* Output                                                                     */
/* -------------------------------------------------------------------------- */

export interface CompareRow {
  periodization_id: string;
  athlete_id: string;
  athlete_name: string;
  limiter: string | null;
  target_ctl: number | null;
  /** % medio de tiempo en Z2 durante las semanas de fase BUILD (PREPARATORIO/build). null si no hay semanas de build. */
  emphasis_z2_build_pct: number | null;
  /** Horas medias semanales de carrera (todas las semanas con dato). */
  horas_run_avg: number | null;
  /** Horas medias semanales de ciclismo. */
  horas_bike_avg: number | null;
  /** Horas medias semanales de natacion. */
  horas_swim_avg: number | null;
  /** Ramp rate medio (ΔCTL/semana) de coach_metrics, ignorando la primera semana (null). */
  ramp_rate_avg: number | null;
}

/** Un plan pedido que no entró en la tabla, y por qué: no existe ≠ la lectura falló. */
export interface CompareOmitido {
  id: string;
  motivo: "no_encontrado" | "fallo";
}

export interface CompareTableResult {
  rows: CompareRow[];
  /** Planes pedidos que no entraron (lo pone `fetchCompareTable`; vacío/ausente = todos entraron). */
  omitidos?: CompareOmitido[];
  /** Medias del grupo, para calcular desviacion/color diverging por columna. */
  group_averages: {
    emphasis_z2_build_pct: number | null;
    horas_run_avg: number | null;
    horas_bike_avg: number | null;
    horas_swim_avg: number | null;
    target_ctl: number | null;
    ramp_rate_avg: number | null;
  };
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

function average(values: Array<number | null | undefined>): number | null {
  const nums = values.filter((v): v is number => v != null && Number.isFinite(v));
  if (nums.length === 0) return null;
  return nums.reduce((s, v) => s + v, 0) / nums.length;
}

function round1(n: number | null): number | null {
  return n == null ? null : Math.round(n * 10) / 10;
}

/**
 * % de tiempo en Z2 (natacion+ciclismo+carrera combinado por sesiones,
 * ponderado por disciplina) para las semanas cuya `phase_label` es
 * "PREPARATORIO" (mapPhaseCodeToLabel colapsa base+build ahi: ver
 * `fetch-foto-core.ts`). Usamos zone_targets (el % objetivo, la MISMA fuente
 * que gobierna el reparto real) en vez de zone_distribution (conteo de
 * sesiones) porque zone_targets es comparable entre metodologias distintas
 * sin depender de cuantas sesiones tenga cada semana.
 */
function emphasisZ2BuildPct(foto: PeriodizationFoto): number | null {
  const buildWeeks = foto.weeks.filter((w) => w.phase_label === "PREPARATORIO");
  const z2Pcts = buildWeeks
    .map((w) => w.zone_targets.find((z) => z.zone_code === "Z2")?.target_pct ?? null)
    .filter((v): v is number => v != null);
  return average(z2Pcts);
}

/**
 * Segundos planeados de una disciplina en una semana: manda el dato propio de la
 * celda (`plan_volume_by_discipline`); si no lo hay, el respaldo computado desde
 * la rejilla (`plan_volume_computed_by_discipline`) — la MISMA cascada que pinta
 * la Foto (ver `resumen-semana-prevista.ts`). Sin ella la tabla salía vacía en
 * los planes cuya tabla de volumen no estaba rellena.
 */
function plannedSecondsOf(
  week: PeriodizationFoto["weeks"][number],
  disciplineCode: string,
): number | null {
  const propio = week.plan_volume_by_discipline[disciplineCode]?.planned_duration_s;
  if (typeof propio === "number" && Number.isFinite(propio) && propio > 0) return propio;
  const computado = week.plan_volume_computed_by_discipline?.[disciplineCode]?.duration_s;
  if (typeof computado === "number" && Number.isFinite(computado) && computado > 0) {
    return computado;
  }
  return typeof propio === "number" ? propio : null;
}

function disciplineHoursAvg(foto: PeriodizationFoto, disciplineCode: string): number | null {
  const hours = foto.weeks
    .map((w) => plannedSecondsOf(w, disciplineCode))
    .filter((v): v is number => v != null)
    .map((s) => s / 3600);
  return average(hours);
}

function rampRateAvg(foto: PeriodizationFoto): number | null {
  const deltas = foto.weeks
    .map((w) => w.coach_metrics.ramp_delta_ctl)
    .filter((v): v is number => v != null);
  return average(deltas);
}

/* -------------------------------------------------------------------------- */
/* Main export                                                                */
/* -------------------------------------------------------------------------- */

export function buildCompareTable(inputs: CompareAthleteInput[]): CompareTableResult {
  const rows: CompareRow[] = inputs.map((input) => ({
    periodization_id: input.periodization_id,
    athlete_id: input.athlete_id,
    athlete_name: input.athlete_name,
    limiter: input.limiter,
    target_ctl: input.target_ctl,
    emphasis_z2_build_pct: round1(emphasisZ2BuildPct(input.foto)),
    horas_run_avg: round1(disciplineHoursAvg(input.foto, "carrera")),
    horas_bike_avg: round1(disciplineHoursAvg(input.foto, "ciclismo")),
    horas_swim_avg: round1(disciplineHoursAvg(input.foto, "natacion")),
    ramp_rate_avg: round1(rampRateAvg(input.foto)),
  }));

  const group_averages = {
    emphasis_z2_build_pct: round1(average(rows.map((r) => r.emphasis_z2_build_pct))),
    horas_run_avg: round1(average(rows.map((r) => r.horas_run_avg))),
    horas_bike_avg: round1(average(rows.map((r) => r.horas_bike_avg))),
    horas_swim_avg: round1(average(rows.map((r) => r.horas_swim_avg))),
    target_ctl: round1(average(rows.map((r) => r.target_ctl))),
    ramp_rate_avg: round1(average(rows.map((r) => r.ramp_rate_avg))),
  };

  return { rows, group_averages };
}

/* -------------------------------------------------------------------------- */
/* Color diverging por desviacion del grupo                                   */
/* -------------------------------------------------------------------------- */

export type DeviationLevel = "low" | "mid" | "high";

/**
 * Clasifica cuanto se desvia un valor de la media del grupo, en unidades de
 * "porcentaje relativo a la media" (no desviacion estandar: con <=5 atletas
 * tipicos en una comparativa, la std es poco robusta; el % relativo a la
 * media del grupo es mas legible para un coach). Umbral [heuristica]:
 * <15% = low (gris/neutro), 15-35% = mid (amarillo), >35% = high (naranja/rojo).
 */
export function classifyDeviation(value: number | null, groupAverage: number | null): DeviationLevel | null {
  if (value == null || groupAverage == null || groupAverage === 0) return null;
  const relDelta = Math.abs(value - groupAverage) / Math.abs(groupAverage);
  if (relDelta < 0.15) return "low";
  if (relDelta < 0.35) return "mid";
  return "high";
}
