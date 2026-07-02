/**
 * coach-metrics.ts - Fase 7 (cierre): filas nuevas del coach en la foto.
 *
 * Funciones puras (sin DB, sin React) que derivan, semana a semana, las
 * metricas que un coach de Ironman mira cada semana y que `revision-mockup.md`
 * (P1.2) marca como ausentes: TSB/forma proyectada, tirada larga / rodaje
 * largo, ramp (delta CTL) con aviso, y ACWR con semaforo SEPARADO del
 * cumplimiento (P0.4: cumplimiento = real/plan es una cosa distinta, ver
 * `lib/methodologies/compliance.ts`).
 *
 * Todas las heuristicas estan documentadas inline con su fuente y su nivel de
 * confianza (nunca se presenta un numero heuristico como si fuera medido).
 * Fuente principal de los umbrales: `docs/specs/motor-distancia-ironman/evidencia.md`
 * bloques 5 y 6 (ya validados en el repo, confianza declarada baja/media).
 *
 * Test colocado: `coach-metrics.test.ts`.
 */

import { rampCapPerWeek, type RampDiscipline } from "@/lib/planning/ctl-objetivo";

/* -------------------------------------------------------------------------- */
/* TSB / forma proyectada (PMC simple semanal)                                */
/* -------------------------------------------------------------------------- */

/** Time constant CTL (dias): mismo valor que `lib/planning/pmc.ts` (Friel/Coggan). */
const CTL_TC_DAYS = 42;
/** Time constant ATL (dias). */
const ATL_TC_DAYS = 7;

/**
 * PMC semanal aproximado: en vez de EWMA diaria (que exige el historial
 * dia-a-dia de TSS real, no disponible para semanas FUTURAS planeadas), se
 * aproxima cada semana como si su carga total (TSS o ECO planeado) se
 * repartiera uniformemente en sus 7 dias y se aplican los pasos EWMA diarios
 * siete veces con ese daily_load = weekly_load / 7.
 *
 * [heuristica] Esto es una aproximacion deliberada para PROYECTAR semanas que
 * aun no tienen entrenos reales dia a dia. No sustituye el PMC diario real
 * (`lib/planning/pmc.ts`) para el pasado/presente, que usa TSS real dia a dia.
 * Aqui el objetivo es responder "si el plan se cumple tal cual, ¿que forma
 * (TSB) tendre la semana de la carrera?": la pregunta #1 que un coach de IM
 * hace segun `revision-mockup.md` P1.2.
 */
export interface WeeklyPmcInput {
  /** Carga semanal (TSS o ECO, misma unidad en toda la serie) planeada. */
  weeklyLoad: number | null;
}

export interface WeeklyPmcPoint {
  /** CTL al FINAL de la semana (tras aplicar los 7 pasos EWMA). */
  ctl: number;
  /** ATL al FINAL de la semana. */
  atl: number;
  /** TSB al FINAL de la semana = ctl - atl. */
  tsb: number;
}

/**
 * Proyecta CTL/ATL/TSB semana a semana desde un `startCtl`/`startAtl` (el
 * estado actual real del atleta, `athletes.current_ctl`: ver
 * `lib/orchestrator/resolve-athlete-ctl.ts`) aplicando la carga PLANEADA
 * (TSS o ECO) de cada semana como si fuera TSS diario uniforme.
 *
 * Si `startAtl` no esta disponible (no existe `athletes.current_atl` en el
 * esquema hoy: ver `v2-fields.md`), se aproxima `startAtl = startCtl` (TSB=0,
 * "ni fresco ni fatigado"), documentado como heuristica de arranque neutra.
 *
 * Semanas sin carga planeada (`weeklyLoad == null`) se tratan como
 * `weeklyLoad = 0` para no romper la serie (la proyeccion sigue, refleja el
 * descanso), pero el caller puede decidir no pintar la celda si lo prefiere.
 */
export function projectWeeklyPmc(
  startCtl: number,
  startAtl: number | null,
  weeks: WeeklyPmcInput[],
): WeeklyPmcPoint[] {
  const alphaCtl = 1 - Math.exp(-1 / CTL_TC_DAYS);
  const alphaAtl = 1 - Math.exp(-1 / ATL_TC_DAYS);

  let ctl = Number.isFinite(startCtl) ? startCtl : 0;
  let atl = startAtl != null && Number.isFinite(startAtl) ? startAtl : ctl;

  const out: WeeklyPmcPoint[] = [];
  for (const w of weeks) {
    const weeklyLoad = w.weeklyLoad != null && Number.isFinite(w.weeklyLoad) ? w.weeklyLoad : 0;
    const dailyLoad = weeklyLoad / 7;
    for (let d = 0; d < 7; d += 1) {
      ctl = ctl + (dailyLoad - ctl) * alphaCtl;
      atl = atl + (dailyLoad - atl) * alphaAtl;
    }
    out.push({ ctl, atl, tsb: ctl - atl });
  }
  return out;
}

/**
 * Clasifica el TSB proyectado para colorear la celda "TSB / forma".
 *
 * Umbrales de practitioner (Coggan/Allen, sin RCT que fije el numero exacto,
 * `[heuristica]`): TSB muy negativo = fatiga acumulada (rojo); TSB positivo
 * cerca de una carrera A = forma (verde); TSB positivo lejos de una carrera
 * suele ser sub-entreno (ambar, salvo que sea semana de descarga).
 */
export type TsbStatus = "fatiga" | "carga" | "neutro" | "forma";

export function classifyTsb(tsb: number): TsbStatus {
  if (tsb <= -20) return "fatiga";
  if (tsb < -5) return "carga";
  if (tsb < 10) return "neutro";
  return "forma";
}

/* -------------------------------------------------------------------------- */
/* Ramp (delta CTL) por semana + aviso de tolerancia (cap hibrido D-B, F2)    */
/* -------------------------------------------------------------------------- */

export interface RampWeekResult {
  /** CTL semana actual - CTL semana anterior (null en la primera semana de la serie). */
  deltaCtl: number | null;
  /** Cap D-B para esa semana (`rampCapPerWeek`), en las mismas unidades que deltaCtl. */
  capCtl: number;
  /** true si deltaCtl supera el cap D-B (F2): aviso visual en la fila. */
  exceedsCap: boolean;
}

/**
 * Deriva el ramp rate semanal (delta CTL) a partir de la serie de PMC
 * proyectado y lo compara contra el MISMO cap hibrido D-B que ya gobierna la
 * rampa del motor (`rampCapPerWeek`, Fase 2): para no introducir un segundo
 * criterio de tolerancia que pueda divergir del que ya usa el motor.
 */
export function computeRampSeries(
  pmc: WeeklyPmcPoint[],
  discipline: RampDiscipline = "triathlon",
): RampWeekResult[] {
  return pmc.map((point, idx) => {
    const prev = idx > 0 ? pmc[idx - 1] : null;
    const deltaCtl = prev ? point.ctl - prev.ctl : null;
    const cap = rampCapPerWeek(prev ? prev.ctl : point.ctl, discipline);
    return {
      deltaCtl,
      capCtl: cap,
      exceedsCap: deltaCtl != null && deltaCtl > cap,
    };
  });
}

/* -------------------------------------------------------------------------- */
/* Tirada larga (h) / Rodaje largo (h): heuristica de sesion mas larga       */
/* -------------------------------------------------------------------------- */

/**
 * [heuristica] Share de la sesion larga sobre el volumen semanal de SU
 * disciplina. Fuente: `docs/specs/motor-distancia-ironman/evidencia.md`
 * bloque 5.1: "no hay RCT que fije el %; practica estandar de planes de IM
 * ~25-35% en fase de construccion". Confianza declarada BAJA en la fuente.
 * No hay dato de sesion individual persistido (no existe una tabla de
 * sesiones planeadas discretas, solo horas totales por disciplina y semana:
 * `microcycle_plan_volume`), asi que esta funcion estima la sesion mas larga
 * como una FRACCION del total semanal de esa disciplina, no como un dato
 * medido. Documentado tambien en `v2-fields.md` como limitacion a resolver
 * cuando exista modelo de sesion discreta en el plan (hoy solo en el
 * calendario ejecutado, no en la foto agregada).
 */
export const LONG_SESSION_SHARE_DEFAULT = 0.30;
/** Rango citado por la evidencia (25-35%); se expone para que el caller pueda
 * mostrar un rango en vez de un numero falsamente preciso si lo prefiere. */
export const LONG_SESSION_SHARE_RANGE = { min: 0.25, max: 0.35 } as const;

/**
 * Estima la duracion (horas) de la sesion mas larga de la semana para una
 * disciplina, a partir de las horas TOTALES planeadas de esa disciplina esa
 * semana. Si `sessionsCount` esta disponible y es >= 1, se usa como techo
 * adicional de sentido comun: la sesion larga nunca puede ser mayor que el
 * total (obviamente) ni pretender ser mas precisa que "total / max(1, sesiones-1
 * repartidas uniformes, sesion larga concentra el resto)": se mantiene el
 * modelo simple de "share fijo del total" por ser el que la evidencia soporta
 * (no hay dato para repartir de forma no-uniforme con mas precision).
 */
export function estimateLongSessionHours(
  totalDisciplineHours: number | null | undefined,
  share: number = LONG_SESSION_SHARE_DEFAULT,
): number | null {
  if (totalDisciplineHours == null || !Number.isFinite(totalDisciplineHours) || totalDisciplineHours <= 0) {
    return null;
  }
  return Math.round(totalDisciplineHours * share * 100) / 100;
}

/* -------------------------------------------------------------------------- */
/* ACWR (ratio agudo:cronico): SEPARADO del cumplimiento (P0.4)              */
/* -------------------------------------------------------------------------- */

/**
 * ACWR = carga aguda (esta semana) / carga cronica (promedio de las N
 * semanas previas, tipicamente 4: aproxima la ventana 7d:28d de Hulin &
 * Gabbett 2016 a resolucion semanal porque la foto es semanal, no diaria).
 *
 * [heuristica, confianza baja-media segun la propia evidencia citada en
 * `docs/specs/motor-distancia-ironman/evidencia.md` bloque 6.1] "sweet spot"
 * 0.8-1.3 surge de datos categorizados y es correlacional, no causal (Hulin &
 * Gabbett 2016; criticas posteriores en BJSM). Se usa como guardarrail
 * operativo con semaforo, NUNCA como verdad fisiologica.
 *
 * Explicitamente DISTINTO de "cumplimiento" (real/plan, ver
 * `lib/methodologies/compliance.ts`): ACWR aqui compara carga PLANEADA de
 * esta semana contra carga PLANEADA cronica (mismo eje temporal del plan, no
 * real vs plan). Esto resuelve P0.4 de `revision-mockup.md`: antes "ratio
 * carga" mezclaba ambos conceptos bajo un nombre ambiguo.
 */
export type AcwrStatus = "verde" | "ambar" | "gris";

export interface AcwrWeekResult {
  /** null si no hay al menos 1 semana previa con carga > 0 para promediar. */
  acwr: number | null;
  status: AcwrStatus;
}

const ACWR_CHRONIC_WINDOW_WEEKS = 4;
const ACWR_GREEN_MIN = 0.8;
const ACWR_GREEN_MAX = 1.3;

/**
 * Calcula el ACWR semana a semana sobre una serie de cargas PLANEADAS
 * (TSS o ECO, la misma moneda que se este mostrando: ver toggle ECO/TSS de
 * la foto). Ventana cronica = media de las hasta 4 semanas previas
 * disponibles (menos si el plan tiene menos historial, p.ej. semana 2).
 *
 * Semaforo (coach, `revision-mockup.md` P0.4):
 *   - gris:  sin suficiente historial (< 1 semana previa con carga) o ACWR < 0.8
 *            (carga baja: no hay riesgo de sobrecarga, pero tampoco es la
 *            franja "verde" de referencia: se muestra neutro, no alarma).
 *   - verde: 0.8 <= ACWR <= 1.3 (franja de referencia Hulin & Gabbett).
 *   - ambar: ACWR > 1.3 (por encima de la franja de referencia; aviso, no
 *            bloqueo: la propia evidencia es correlacional).
 */
export function computeAcwrSeries(weeklyLoads: Array<number | null>): AcwrWeekResult[] {
  return weeklyLoads.map((_, idx) => {
    const priorStart = Math.max(0, idx - ACWR_CHRONIC_WINDOW_WEEKS);
    const priorWeeks = weeklyLoads.slice(priorStart, idx).filter(
      (v): v is number => v != null && Number.isFinite(v) && v > 0,
    );
    const acute = weeklyLoads[idx];
    if (acute == null || !Number.isFinite(acute) || priorWeeks.length === 0) {
      return { acwr: null, status: "gris" };
    }
    const chronic = priorWeeks.reduce((s, v) => s + v, 0) / priorWeeks.length;
    if (chronic <= 0) return { acwr: null, status: "gris" };
    const acwr = acute / chronic;
    let status: AcwrStatus;
    if (acwr < ACWR_GREEN_MIN) status = "gris";
    else if (acwr <= ACWR_GREEN_MAX) status = "verde";
    else status = "ambar";
    return { acwr, status };
  });
}
