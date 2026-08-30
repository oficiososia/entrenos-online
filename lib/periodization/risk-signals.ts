/**
 * risk-signals.ts — Señales de riesgo del atleta para el ESCANEO DEL LUNES
 * (roster/dashboard), review-2-backlog.md candidato #2 ("Señales de riesgo
 * real al roster + honestidad ACWR/TSB").
 *
 * Funciones puras (sin DB, sin React): reciben series ya resueltas por el
 * caller (`lib/athletes/roster-queries.ts`) y devuelven chips de aviso, cada
 * uno con su número, su fuente (real vs. planeado) y su matiz de evidencia.
 * Reusa exactamente `classifyTsb` / `computeRampSeries` / `computeAcwrSeries`
 * / `projectWeeklyPmc` de `./coach-metrics` — NINGÚN umbral nuevo se inventa
 * aquí salvo los explícitamente marcados `[heuristica de ingenieria]` (guardas
 * de suficiencia de datos, no umbrales clínicos).
 *
 * ## GOTCHA resuelto: real vs. planeado (dos caminos de PMC)
 *
 * `lib/strava/metrics.ts` (REAL, desde actividades sincronizadas) y
 * `lib/periodization/coach-metrics.ts` (PLANEADO, desde la carga objetivo del
 * plan) son fuentes DISTINTAS. Para "riesgo real del atleta" (este módulo):
 *
 *   1. Si hay suficiente historial REAL reciente (`MIN_REAL_ACTIVITY_DAYS`
 *      días con TSS>0 en la ventana `RISK_SIGNALS_WINDOW_DAYS`) → se usa REAL
 *      (source: "real"), la fuente de verdad — lo que el atleta hizo, no lo
 *      que el plan decía.
 *   2. Si NO hay suficiente REAL pero sí hay carga PLANEADA reciente
 *      (`microcycles.target_tss`, al menos `MIN_PLANNED_WEEKS` semanas no
 *      nulas) y un `current_ctl` ancla CONOCIDO (`resolveStartCtl`: ni `null`
 *      ni el centinela `0`) → se usa PLANEADO (source: "planned"), etiquetado
 *      explícitamente como tal en el detalle del chip (nunca se presenta como
 *      si fuera real).
 *   3. Si ninguna de las dos es viable → no se fabrica ningún chip de
 *      TSB/rampa/ACWR (honestidad: preferible "sin dato" a un número
 *      inventado). `no_sync`/`thresholds_stale` pueden seguir disparando
 *      independientemente (no dependen de esta serie).
 *
 * Deliberadamente NO se implementa el fallback "planeado" vía ECO
 * (`microcycle_zone_targets` + `microcycle_plan_volume`): tiene el mismo coste
 * de joins que la Foto (`fetch-foto-core.ts`) y no es barato de agregar en
 * lote para todo el roster. `target_tss` (columna plana en `microcycles`,
 * sembrada por `seed-target-tss-core.ts` para todo microciclo) es el proxy
 * MÁS BARATO ya disponible sin joins adicionales — ver coste documentado en
 * `roster-queries.ts`.
 *
 * ## Guardarraíl blando de ACWR (brief `docs/metodologias/monitorizacion-carga-dia-a-dia.md`)
 *
 * §3.4/§3.5 del brief: el ACWR es defendible SOLO como guardarraíl blando con
 * aviso explícito de sus límites (crítica metodológica activa: acoplamiento
 * matemático, Lolli 2019; ausencia de marco causal, Impellizzeri 2020/2021) —
 * NUNCA como predictor validado ni bloqueo. El texto de este módulo evita
 * "riesgo de lesión" sin matizar y el caller (UI) NUNCA debe pintarlo en rojo
 * alarmista (ver `athlete-roster-table.tsx`).
 *
 * Test colocado: `risk-signals.test.ts`.
 */

import {
  classifyTsb,
  computeAcwrSeries,
  computeRampSeries,
  projectWeeklyPmc,
  resolveStartCtl,
  type AcwrWeekResult,
  type RampWeekResult,
  type WeeklyPmcPoint,
} from "./coach-metrics";
import type { RampDiscipline } from "@/lib/planning/ctl-objetivo";

/* -------------------------------------------------------------------------- */
/* Constantes                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Ventana de historial REAL (días de `strava_activities`) que
 * `roster-queries.ts` debe pedir para que este módulo tenga suficiente
 * profundidad: 1 semana aguda + hasta 4 semanas crónicas (ACWR,
 * `coach-metrics.ts`) + 1 semana de margen = 6 semanas.
 */
export const RISK_SIGNALS_WINDOW_DAYS = 42;
/** Nº de "semanas" (buckets de 7 días) muestreadas de la ventana de arriba. */
export const RISK_SIGNALS_MAX_WEEKS = 6;

/**
 * [heuristica de ingenieria, NO clinica] Mínimo de días con TSS>0 dentro de
 * `RISK_SIGNALS_WINDOW_DAYS` para confiar en el camino REAL. Menos que esto
 * (p.ej. un atleta que acaba de conectar Strava hace 3 días) produciría un
 * ACWR crónico artificialmente bajo/vacío — mejor caer a PLANEADO o a nada.
 */
const MIN_REAL_ACTIVITY_DAYS = 5;

/**
 * [heuristica de ingenieria] Mínimo de semanas con `target_tss` no nulo para
 * confiar en el camino PLANEADO. `computeRampSeries`/`computeAcwrSeries`
 * necesitan al menos 1 semana previa para producir un delta/ACWR no nulos en
 * la última semana; 2 da un mínimo margen de señal real.
 */
const MIN_PLANNED_WEEKS = 2;

/**
 * Espejo de `NO_SYNC_DAYS` en `components/dashboard/risk-ribbon.tsx` (no
 * exportado desde ahí — es un componente "use client"). Mismo valor a
 * propósito: el chip nuevo y el ribbon existente deben estar de acuerdo.
 */
const NO_SYNC_DAYS = 7;

/**
 * Espejo de `STALE_THRESHOLD_DAYS` en
 * `components/athletes/athlete-thresholds-card.tsx` (8 semanas, no exportado
 * desde ahí por ser "use client"). Mismo valor que el pedido del encargo
 * (">8 semanas"). Brief §5.4: convención de coaching (~6-8 semanas), sin
 * estudio de deriva real de FTP/CSS — nunca presentar como validado.
 *
 * ⚠️ DISCREPANCIA VIVA, SIN RESOLVER (anotada 2026-08-30, no tocada).
 * La decisión **D-G del entrenador** (`docs/specs/copiloto-individualizacion/
 * parametros-y-variables.md`, LOCKED 2026-06-30) dice **45 días**, no 56:
 * «aviso a los 45 dias, junto al valor en el panel», y razona que FTP y CSS se
 * mueven de verdad en 4-6 semanas con carga alta. El código dice 56 en los DOS
 * sitios donde vive (aquí y en la tarjeta de umbrales), así que hoy un umbral
 * de 50 días está caducado según la doctrina del coach y fresco según la app:
 * once días de ventana muda.
 *
 * NO se cambia aquí: es un parámetro de doctrina y lo recalibra el entrenador,
 * no el código. Cuando decida, se mueve en los dos sitios a la vez (misma
 * lección que `doctrina-carga.ts`) o se le da una fuente única.
 */
export const THRESHOLD_STALE_DAYS = 56;

/** Disciplina de referencia para el cap de rampa: el roster agrega las 3
 * disciplinas (mismo enfoque "global" que `tsbNow`/`ctlNow` ya usan hoy), así
 * que se usa el default "triathlon" — igual que `fetch-foto-core.ts`. */
const RISK_RAMP_DISCIPLINE: RampDiscipline = "triathlon";

/* -------------------------------------------------------------------------- */
/* Tipos                                                                       */
/* -------------------------------------------------------------------------- */

export type RiskSignalKind =
  | "tsb_very_negative"
  | "ramp_high"
  | "acwr_out_of_range"
  | "thresholds_stale"
  | "no_sync";

/** "n/a" = la señal no deriva de una serie de carga (no_sync/thresholds_stale). */
export type RiskSignalSource = "real" | "planned" | "n/a";

export interface RiskSignal {
  kind: RiskSignalKind;
  /** Etiqueta corta para el chip. */
  label: string;
  /** Texto largo para el tooltip: número exacto + fuente + matiz de evidencia. */
  detail: string;
  source: RiskSignalSource;
  /** Menor = más prioritario (se muestra primero al truncar a 2-3 chips). */
  priority: number;
}

/** Serie diaria REAL (de `computePMC` sobre `strava_activities.tss`), en
 * orden cronológico (más antiguo -> más reciente). Solo los campos que este
 * módulo consume — deliberadamente NO acopla al tipo `PmcPoint` de
 * `lib/strava/metrics.ts` para que los fixtures de test sean triviales. */
export interface RealSignalInput {
  daily: Array<{ tss: number; ctl: number; atl: number; tsb: number }>;
}

/** Serie semanal PLANEADA (de `microcycles.target_tss`), en orden cronológico,
 * solo semanas con `week_start <= hoy`. `currentCtl` es el ancla
 * (`athletes.current_ctl` CRUDO, mismo campo que usa la Foto): se normaliza
 * aquí con `resolveStartCtl`, que trata `null` y `0` como "sin dato". */
export interface PlannedSignalInput {
  weeklyTargetTss: Array<number | null>;
  currentCtl: number | null;
}

export interface AthleteSignalContext {
  real: RealSignalInput | null;
  planned: PlannedSignalInput | null;
  /** Igual que `AthleteRosterRow.daysSinceSync` (ya calculado por el caller). */
  daysSinceSync: number | null;
  /** MAX(`athlete_thresholds.updated_at`) del atleta entre todas sus
   * disciplinas, o `null` si nunca midió un umbral manualmente (en ese caso no
   * hay "antigüedad" que avisar — ver `athlete-thresholds-card.tsx`, mismo
   * criterio: solo avisa si `updatedAt != null`). */
  latestThresholdUpdateAt: string | null;
  /** Inyectable para tests deterministas; por defecto `new Date()`. */
  now?: Date;
}

/* -------------------------------------------------------------------------- */
/* Prioridad / severidad (orden de los chips, "top 2-3" en la UI)             */
/* -------------------------------------------------------------------------- */

const PRIORITY: Record<RiskSignalKind, number> = {
  tsb_very_negative: 1,
  ramp_high: 2,
  acwr_out_of_range: 3,
  thresholds_stale: 4,
  no_sync: 5,
};

/** Peso para `riskSignalsScore` (orden por defecto del roster, no solo conteo:
 * un atleta con 1 señal grave pesa más que uno con 1 señal leve). */
const SEVERITY_WEIGHT: Record<RiskSignalKind, number> = {
  tsb_very_negative: 4,
  ramp_high: 3,
  acwr_out_of_range: 2,
  thresholds_stale: 1,
  no_sync: 1,
};

/** Suma de severidad de las señales de un atleta — clave de orden por defecto
 * del roster (F: "que se vea en 5 segundos quién necesita atención"). */
export function riskSignalsScore(signals: RiskSignal[]): number {
  return signals.reduce((sum, s) => sum + (SEVERITY_WEIGHT[s.kind] ?? 0), 0);
}

/* -------------------------------------------------------------------------- */
/* Helpers de formato                                                          */
/* -------------------------------------------------------------------------- */

function round1(x: number): number {
  return Math.round(x * 10) / 10;
}

function round2(x: number): number {
  return Math.round(x * 100) / 100;
}

function sourceLabel(source: RiskSignalSource): string {
  if (source === "real") return "real, actividades sincronizadas";
  if (source === "planned") return "planeado (TSS objetivo del plan), sin sync reciente suficiente";
  return "—";
}

/* -------------------------------------------------------------------------- */
/* Resolución real-vs-planeado                                                */
/* -------------------------------------------------------------------------- */

interface ResolvedPmc {
  tsb: number;
  ramp: RampWeekResult | null;
  acwr: AcwrWeekResult | null;
  source: Extract<RiskSignalSource, "real" | "planned">;
}

function countActivityDays(daily: RealSignalInput["daily"]): number {
  return daily.filter((d) => Number.isFinite(d.tss) && d.tss > 0).length;
}

function countNonNullWeeks(weeks: Array<number | null>): number {
  return weeks.filter((v) => v != null && Number.isFinite(v)).length;
}

/**
 * Muestrea la serie diaria en buckets de 7 días terminando en el ÚLTIMO día
 * de la serie (no en semanas naturales lunes-domingo: el roster se mira en
 * cualquier momento de la semana, no solo el lunes, así que "los últimos 7
 * días" es más útil aquí que "la semana natural" — concepto distinto del que
 * usa la Foto, que sí ata a `microcycle.week_start`, con otro propósito).
 * Devuelve como máximo `RISK_SIGNALS_MAX_WEEKS` buckets, en orden
 * cronológico (más antiguo -> más reciente), listos para
 * `computeRampSeries`/`computeAcwrSeries`.
 */
function sampleWeeklyFromDaily(daily: RealSignalInput["daily"]): {
  points: WeeklyPmcPoint[];
  tssSums: Array<number | null>;
} {
  const buckets: Array<{ point: WeeklyPmcPoint; tssSum: number }> = [];
  let end = daily.length;
  while (end > 0 && buckets.length < RISK_SIGNALS_MAX_WEEKS) {
    const start = Math.max(0, end - 7);
    const chunk = daily.slice(start, end);
    if (chunk.length === 0) break;
    const last = chunk[chunk.length - 1]!;
    const tssSum = chunk.reduce(
      (sum, d) => sum + (Number.isFinite(d.tss) ? d.tss : 0),
      0,
    );
    buckets.push({
      point: { ctl: last.ctl, atl: last.atl, tsb: last.tsb },
      tssSum,
    });
    end = start;
  }
  buckets.reverse();
  return {
    points: buckets.map((b) => b.point),
    tssSums: buckets.map((b) => b.tssSum),
  };
}

/**
 * Decide real-vs-planeado y devuelve el TSB/rampa/ACWR resueltos, o `null` si
 * ninguna de las dos fuentes es viable (honestidad: no fabricar un número).
 */
function resolvePmc(
  real: RealSignalInput | null,
  planned: PlannedSignalInput | null,
): ResolvedPmc | null {
  if (real && countActivityDays(real.daily) >= MIN_REAL_ACTIVITY_DAYS) {
    const { points, tssSums } = sampleWeeklyFromDaily(real.daily);
    if (points.length > 0) {
      const rampSeries = computeRampSeries(points, RISK_RAMP_DISCIPLINE);
      const acwrSeries = computeAcwrSeries(tssSums);
      return {
        tsb: points[points.length - 1]!.tsb,
        ramp: rampSeries[rampSeries.length - 1] ?? null,
        acwr: acwrSeries[acwrSeries.length - 1] ?? null,
        source: "real",
      };
    }
  }

  // El camino PLANEADO necesita un ANCLA real. `currentCtl != null` no basta:
  // `athletes.current_ctl` vale 0 en todo atleta cuyo CTL nunca se pudo
  // calcular (centinela de `resolveAthleteCtl`), y proyectar el TSS del plan
  // sobre ese cero fabricaba chips de "TSB muy bajo" y "Rampa alta" para
  // atletas de los que sencillamente no se sabe nada — el mismo −167 que salía
  // en la Foto, aquí disfrazado de señal de riesgo. `resolveStartCtl` distingue
  // "sin dato" de "cero" y, sin ancla, no se fabrica ninguna señal de carga.
  const startCtl = planned ? resolveStartCtl(planned.currentCtl) : null;
  if (
    planned &&
    startCtl?.known &&
    countNonNullWeeks(planned.weeklyTargetTss) >= MIN_PLANNED_WEEKS
  ) {
    const points = projectWeeklyPmc(
      startCtl.ctl,
      null,
      planned.weeklyTargetTss.map((weeklyLoad) => ({ weeklyLoad })),
    );
    if (points.length > 0) {
      const rampSeries = computeRampSeries(points, RISK_RAMP_DISCIPLINE);
      const acwrSeries = computeAcwrSeries(planned.weeklyTargetTss);
      return {
        tsb: points[points.length - 1]!.tsb,
        ramp: rampSeries[rampSeries.length - 1] ?? null,
        acwr: acwrSeries[acwrSeries.length - 1] ?? null,
        source: "planned",
      };
    }
  }

  return null;
}

/* -------------------------------------------------------------------------- */
/* Señales individuales                                                       */
/* -------------------------------------------------------------------------- */

function tsbSignal(
  tsb: number,
  source: Extract<RiskSignalSource, "real" | "planned">,
): RiskSignal | null {
  if (classifyTsb(tsb) !== "fatiga") return null;
  return {
    kind: "tsb_very_negative",
    label: "TSB muy bajo",
    detail:
      `TSB ${Math.round(tsb)} (fuente: ${sourceLabel(source)}). ` +
      "Indicador relativo de frescura/fatiga acumulada, NO una predicción de " +
      "rendimiento; umbral de práctica habitual (Coggan/Allen), no validado " +
      "por ningún estudio prospectivo.",
    source,
    priority: PRIORITY.tsb_very_negative,
  };
}

function rampSignal(
  ramp: RampWeekResult,
  source: Extract<RiskSignalSource, "real" | "planned">,
): RiskSignal | null {
  if (!ramp.exceedsCap || ramp.deltaCtl == null) return null;
  return {
    kind: "ramp_high",
    label: "Rampa alta",
    detail:
      `+${round1(ramp.deltaCtl)} CTL/semana (cap ${round1(ramp.capCtl)}) — fuente: ${sourceLabel(source)}. ` +
      "Cap de ingeniería (Nielsen 2014 no alcanzó significancia estadística; " +
      "heurística Coggan/Allen para el absoluto), no una ley fisiológica.",
    source,
    priority: PRIORITY.ramp_high,
  };
}

function acwrSignal(
  acwr: AcwrWeekResult,
  source: Extract<RiskSignalSource, "real" | "planned">,
): RiskSignal | null {
  if (acwr.status !== "ambar" || acwr.acwr == null) return null;
  return {
    kind: "acwr_out_of_range",
    label: "ACWR fuera de banda",
    detail:
      `ACWR ${round2(acwr.acwr)} (banda de referencia habitual 0.8–1.3) — fuente: ${sourceLabel(source)}. ` +
      "Guardarraíl blando: patrón correlacional, NO una predicción de lesión ni un bloqueo " +
      "(crítica metodológica activa: acoplamiento matemático, Lolli 2019; sin marco causal, Impellizzeri 2020/2021).",
    source,
    priority: PRIORITY.acwr_out_of_range,
  };
}

function thresholdsStaleSignal(
  latestUpdateAt: string | null,
  now: Date,
): RiskSignal | null {
  if (!latestUpdateAt) return null;
  const ageMs = now.getTime() - new Date(latestUpdateAt).getTime();
  if (!Number.isFinite(ageMs)) return null;
  const ageDays = ageMs / 86_400_000;
  if (ageDays <= THRESHOLD_STALE_DAYS) return null;
  return {
    kind: "thresholds_stale",
    label: "Umbral antiguo",
    detail:
      `Último umbral medido hace ${Math.floor(ageDays)} días (aviso a partir de ${THRESHOLD_STALE_DAYS}, ~8 semanas). ` +
      "Convención de coaching (retest cada 6-8 semanas en carga activa/competición), sin estudio " +
      "que mida la deriva real de FTP/CSS/ritmo umbral con el tiempo.",
    source: "n/a",
    priority: PRIORITY.thresholds_stale,
  };
}

function noSyncSignal(daysSinceSync: number | null): RiskSignal | null {
  // Mismo criterio que RiskRibbon/applyFilter (risk-ribbon.tsx,
  // athlete-roster-table.tsx): `null` (nunca sincronizado) NO cuenta aquí a
  // propósito — un atleta sin Strava conectado no es necesariamente "en
  // riesgo", puede llevar seguimiento 100% manual. Mismo umbral (7 días).
  if (daysSinceSync == null || daysSinceSync <= NO_SYNC_DAYS) return null;
  return {
    kind: "no_sync",
    label: "Sin sync reciente",
    detail: `Última sincronización de Strava hace ${daysSinceSync} días (aviso a partir de ${NO_SYNC_DAYS}).`,
    source: "n/a",
    priority: PRIORITY.no_sync,
  };
}

/* -------------------------------------------------------------------------- */
/* API principal                                                              */
/* -------------------------------------------------------------------------- */

/**
 * Deriva los chips de "señales de riesgo" de un atleta para el roster.
 * Pura, determinista (salvo `now`, inyectable para tests). Orden de salida:
 * por `priority` ascendente (más urgente primero) — la UI trunca a 2-3 y
 * agrupa el resto en "+N".
 */
export function computeAthleteRiskSignals(
  ctx: AthleteSignalContext,
): RiskSignal[] {
  const now = ctx.now ?? new Date();
  const signals: RiskSignal[] = [];

  const noSync = noSyncSignal(ctx.daysSinceSync);
  if (noSync) signals.push(noSync);

  const stale = thresholdsStaleSignal(ctx.latestThresholdUpdateAt, now);
  if (stale) signals.push(stale);

  const pmc = resolvePmc(ctx.real, ctx.planned);
  if (pmc) {
    const tsb = tsbSignal(pmc.tsb, pmc.source);
    if (tsb) signals.push(tsb);
    if (pmc.ramp) {
      const ramp = rampSignal(pmc.ramp, pmc.source);
      if (ramp) signals.push(ramp);
    }
    if (pmc.acwr) {
      const acwr = acwrSignal(pmc.acwr, pmc.source);
      if (acwr) signals.push(acwr);
    }
  }

  return signals.sort((a, b) => a.priority - b.priority);
}
