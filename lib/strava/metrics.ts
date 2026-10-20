/**
 * Métricas derivadas de las actividades (de cualquier fuente: Strava o
 * intervals.icu, ver `lib/actividades/`): TSS, IF y la curva PMC con
 * CTL/ATL/TSB, y su continuación hacia delante: la FORMA PREVISTA
 * (`formaPrevista`), la única proyección de las dos apps — vive aquí, junto a
 * la recursión que continúa, porque este fichero es el mismo en entrenos-atleta.
 *
 * Funciones puras, sin dependencias de DB. La capa que lee DB y aplica esto
 * vive en `metrics-sql.ts` / `metrics-backfill.ts`.
 *
 * Para la elección de fórmulas por disciplina y los fallbacks ver
 * `architecture/pmc-metrics` en engram (project: entrenos-online).
 */

import type { Step, WorkoutStructure } from "@/lib/workouts/structure";
import type { DisciplineCode } from "@/lib/workouts/stringify";
import { ALPHA_ATL, ALPHA_CTL, pasoEwma, tssDeIntensidad } from "@/lib/planning/doctrina-carga";
import { sportToDiscipline } from "./discipline";

/** Umbrales fisiológicos del atleta (opcionales, todos nullables). */
export interface PhysiologyThresholds {
  ftpWatts: number | null;
  thresholdHr: number | null;
  maxHr: number | null;
  /** Ritmo umbral en carrera, seg/km. */
  thresholdPaceSPerKm: number | null;
  /** Critical Swim Speed, seg/100m. */
  cssSwimSPer100m: number | null;
}

/**
 * Lo que necesita el TSS de una actividad — de la actividad YA FUNDIDA de sus
 * fuentes (`entradaTss`, lib/actividades/fusion.ts), no de una tabla.
 */
export interface ActivityForTss {
  sportType: string | null;
  movingTimeS: number | null;
  distanceM: number | null;
  averageHeartrate: number | null;
  /** Normalized Power (W) — Strava lo proporciona como weighted_average_watts. */
  weightedAverageWatts: number | null;
  averageWatts: number | null;
  sufferScore: number | null;
  /**
   * La carga que calcula intervals.icu (`icu_training_load`), con los umbrales
   * del atleta sobre el fichero del reloj. Opcional: solo la tiene una
   * actividad que llega por intervals.icu.
   */
  cargaIntervals?: number | null;
}

export type TssBasis = "power" | "pace" | "hr" | "intervals" | "suffer" | "none";

export interface TssResult {
  tss: number | null;
  ifFactor: number | null;
  basis: TssBasis;
}

/* ---------------------------------------------------------------- helpers */

const TSS_CAP = 700;

function round1(x: number): number {
  return Math.round(x * 10) / 10;
}

function round3(x: number): number {
  return Math.round(x * 1000) / 1000;
}

function clampTss(tss: number): number {
  if (!Number.isFinite(tss) || tss <= 0) return 0;
  return Math.min(tss, TSS_CAP);
}

function finiteOrNull(n: number | null | undefined): n is number {
  return n != null && Number.isFinite(n) && n > 0;
}

/* ---------------------------------------------------------- TSS por deporte */

function tssCycling(a: ActivityForTss, t: PhysiologyThresholds): TssResult | null {
  if (!finiteOrNull(t.ftpWatts) || !finiteOrNull(a.movingTimeS)) return null;
  // Preferimos NP (weighted_average_watts). Si no, caemos a avg como estimación.
  const np = finiteOrNull(a.weightedAverageWatts)
    ? a.weightedAverageWatts
    : finiteOrNull(a.averageWatts)
      ? a.averageWatts
      : null;
  if (np == null) return null;

  const ifFactor = np / t.ftpWatts;
  const tss = (a.movingTimeS * np * ifFactor) / (t.ftpWatts * 3600) * 100;
  return {
    tss: round1(clampTss(tss)),
    ifFactor: round3(ifFactor),
    basis: "power",
  };
}

function tssRunningPace(
  a: ActivityForTss,
  t: PhysiologyThresholds,
): TssResult | null {
  if (
    !finiteOrNull(t.thresholdPaceSPerKm) ||
    !finiteOrNull(a.movingTimeS) ||
    !finiteOrNull(a.distanceM) ||
    a.distanceM < 100 // descarta GPS basura
  ) {
    return null;
  }
  const ngpSPerKm = a.movingTimeS / (a.distanceM / 1000);
  if (!Number.isFinite(ngpSPerKm) || ngpSPerKm <= 0) return null;
  // Más rápido = IF más alto.
  const ifFactor = t.thresholdPaceSPerKm / ngpSPerKm;
  const tss = tssDeIntensidad(a.movingTimeS, ifFactor, "carrera");
  return {
    tss: round1(clampTss(tss)),
    ifFactor: round3(ifFactor),
    basis: "pace",
  };
}

function tssSwimPace(
  a: ActivityForTss,
  t: PhysiologyThresholds,
): TssResult | null {
  if (
    !finiteOrNull(t.cssSwimSPer100m) ||
    !finiteOrNull(a.movingTimeS) ||
    !finiteOrNull(a.distanceM) ||
    a.distanceM < 50
  ) {
    return null;
  }
  const paceSPer100 = a.movingTimeS / (a.distanceM / 100);
  if (!Number.isFinite(paceSPer100) || paceSPer100 <= 0) return null;
  const ifFactor = t.cssSwimSPer100m / paceSPer100;
  // sTSS: IF³, no IF² — el porqué y la fuente en `exponenteDelIf` (doctrina-carga.ts).
  const tss = tssDeIntensidad(a.movingTimeS, ifFactor, "natacion");
  return {
    tss: round1(clampTss(tss)),
    ifFactor: round3(ifFactor),
    basis: "pace",
  };
}

function tssHr(a: ActivityForTss, t: PhysiologyThresholds): TssResult | null {
  if (
    !finiteOrNull(t.thresholdHr) ||
    !finiteOrNull(a.averageHeartrate) ||
    !finiteOrNull(a.movingTimeS)
  ) {
    return null;
  }
  // hrTSS simplificado: IF = avgHr / thresholdHr.
  const ifFactor = a.averageHeartrate / t.thresholdHr;
  const tss = (a.movingTimeS * ifFactor * ifFactor) / 3600 * 100;
  return {
    tss: round1(clampTss(tss)),
    ifFactor: round3(ifFactor),
    basis: "hr",
  };
}

function tssIntervals(a: ActivityForTss): TssResult | null {
  if (!finiteOrNull(a.cargaIntervals)) return null;
  // Es un TSS, pero SUYO: calculado por intervals.icu con sus umbrales. Va
  // detrás del nuestro y delante del Relative Effort de Strava, que es una
  // aproximación más gruesa.
  return {
    tss: round1(clampTss(a.cargaIntervals)),
    ifFactor: null,
    basis: "intervals",
  };
}

function tssSuffer(a: ActivityForTss): TssResult | null {
  if (!finiteOrNull(a.sufferScore)) return null;
  // El "Relative Effort" de Strava es aproximadamente equivalente a un TSS
  // de FC. Lo aceptamos como último recurso cuando no hay umbrales.
  return {
    tss: round1(clampTss(a.sufferScore)),
    ifFactor: null,
    basis: "suffer",
  };
}

/**
 * Calcula TSS/IF de una actividad eligiendo la mejor base disponible:
 *
 *   ciclismo → power (NP/FTP) → hr → intervals → suffer
 *   carrera  → pace (umbral)   → hr → intervals → suffer
 *   natación → pace (CSS)      → hr → intervals → suffer
 *   otros    → hr → intervals → suffer
 *
 * `intervals` = la carga que da intervals.icu (`cargaIntervals`), cuando no
 * hay umbrales nuestros para calcular la propia.
 */
export function computeTSS(
  a: ActivityForTss,
  t: PhysiologyThresholds,
): TssResult {
  const discipline = sportToDiscipline(a.sportType);

  let result: TssResult | null = null;
  if (discipline === "ciclismo") {
    result = tssCycling(a, t) ?? tssHr(a, t);
  } else if (discipline === "carrera") {
    result = tssRunningPace(a, t) ?? tssHr(a, t);
  } else if (discipline === "natacion") {
    result = tssSwimPace(a, t) ?? tssHr(a, t);
  } else {
    result = tssHr(a, t);
  }
  if (result) return result;

  const deIntervals = tssIntervals(a);
  if (deIntervals) return deIntervals;

  const suffer = tssSuffer(a);
  if (suffer) return suffer;

  return { tss: null, ifFactor: null, basis: "none" };
}

/* ------------------------------------------------------------- PMC / CTL ATL */

export interface PmcPoint {
  date: string;
  tss: number;
  ctl: number;
  atl: number;
  tsb: number;
}

/**
 * CUÁNTA HISTORIA HAY QUE PEDIR PARA QUE EL CTL SIGNIFIQUE ALGO.
 *
 * `computePMC` arranca la EWMA en `ctl = 0` en el borde izquierdo de la serie
 * que le den. Como el CTL tiene tau = 42 d, ese cero tarda en olvidarse: con
 * `n` días de historia el valor sale a `1 − e^(−n/42)` de lo que vale de
 * verdad. **El 42 del CTL es su tau, no su ventana**: el CTL no es «la carga
 * de las últimas 6 semanas», es un promedio exponencial de TODO lo que el
 * atleta lleva hecho. Recortarlo por la izquierda no contesta otra pregunta:
 * contesta la misma peor.
 *
 * Medido el 2026-08-30 sobre un atleta real (f9c8…, 86 actividades con TSS,
 * mismo día, mismo motor, misma fuente — sólo cambia la ventana pedida):
 *
 *   ventana pedida →  CTL      quién la pedía
 *      42 d        →   7,0     el roster del dashboard
 *      60 d        →  10,6     el PMC «Global con proyección»
 *      90 d        →  15,4     lo que su rótulo decía
 *     120 d        →  17,9
 *     180 d        →  19,9     ← converge; 365 d y toda la historia dan lo mismo
 *
 * Tres pantallas daban 7, 10,6 y 15,8 del MISMO atleta el MISMO día, y las
 * tres se quedaban cortas. No eran tres preguntas: era una con tres
 * calentamientos distintos.
 *
 * 180 d = **4·tau + un poco**: el residuo del arranque en cero cae a
 * `e^(−180/42)` ≈ 1,4%, por debajo del ruido del propio TSS. Más historia no
 * mueve la cifra (medido arriba) y sí cuesta filas.
 *
 * **Quien pida menos de esto, que diga en pantalla que su número está frío.**
 */
export const CTL_WARMUP_DAYS = 180;

/**
 * LA VENTANA MÁS LARGA QUE SE PINTA (un año). Con ella se fija el arranque.
 */
export const PMC_VENTANA_MAX_DIAS = 365;

/**
 * EL ARRANQUE ÚNICO DEL PMC: la EWMA empieza SIEMPRE `PMC_ARRANQUE_DIAS` antes
 * de hoy, pida quien pida y para la ventana que sea (2026-10-11).
 *
 * Con un arranque por llamada —«lo que vaya a pintar, más 180 días»— dos
 * pantallas que piden ventanas distintas calientan la EWMA desde días
 * distintos, y su CTL de HOY difiere en el residuo del arranque (hasta un
 * `e^(−180/42)` ≈ 1,4% del CTL de entonces: una décima que se ve). Con un
 * arranque fijo el CTL de un día es UNA función de los datos: el motor, la
 * ficha del entrenador y la app del atleta dan el mismo número.
 *
 * `CTL_WARMUP_DAYS + PMC_VENTANA_MAX_DIAS`: cualquier ventana de hasta un año
 * llega con al menos 180 días de calentamiento detrás.
 */
export const PMC_ARRANQUE_DIAS = CTL_WARMUP_DAYS + PMC_VENTANA_MAX_DIAS;

function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

/**
 * Calcula CTL/ATL/TSB diarios con EWMA (42/7) sobre la serie de TSS dada.
 *
 * La recursión es la de `@/lib/planning/doctrina-carga` (`pasoEwma` con
 * `ALPHA_CTL = 1 − e^(−1/42)`), la misma del motor de periodización. Hasta el
 * 2026-10-11 esta función usaba `1/42` y el PMC por disciplina del entrenador
 * la exponencial: el mismo atleta, el mismo día, dos CTL un 1,2% distintos.
 * Rellena huecos con TSS=0 entre la primera y la última fecha de la serie.
 * Si `daily` está vacío, devuelve `[]`.
 *
 * @param days Si se pasa, se usa como longitud mínima — la serie se extiende
 * hacia atrás desde el último día hasta cubrir `days` jornadas.
 */
export function computePMC(
  daily: { date: string; tss: number }[],
  days?: number,
): PmcPoint[] {
  if (daily.length === 0) return [];

  // Mapa por fecha (suma TSS si vinieran duplicados).
  const byDate = new Map<string, number>();
  for (const row of daily) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.date)) continue;
    byDate.set(row.date, (byDate.get(row.date) ?? 0) + (row.tss ?? 0));
  }
  const dates = Array.from(byDate.keys()).sort();
  let firstDate = dates[0];
  const lastDate = dates[dates.length - 1];

  if (typeof days === "number" && days > 0) {
    const minFirst = addDaysIso(lastDate, -(days - 1));
    if (minFirst < firstDate) firstDate = minFirst;
  }

  const points: PmcPoint[] = [];
  let ctl = 0;
  let atl = 0;

  let cursor = firstDate;
  while (cursor <= lastDate) {
    const tss = byDate.get(cursor) ?? 0;
    ctl = pasoEwma(ctl, tss, ALPHA_CTL);
    atl = pasoEwma(atl, tss, ALPHA_ATL);
    points.push({
      date: cursor,
      tss: round1(tss),
      ctl: round1(ctl),
      atl: round1(atl),
      tsb: round1(ctl - atl),
    });
    cursor = addDaysIso(cursor, 1);
  }
  return points;
}

/* ---------------------------------------------------------- TSS planeado ---- */

/**
 * Pseudo-pace (s/m) por disciplina para convertir distancia a duración cuando
 * el step solo lleva `distance_m`. Espejo de los valores en `lib/strava/overlay.ts`.
 */
function pseudoPaceSPerM(discipline: DisciplineCode | null): number {
  switch (discipline) {
    case "natacion":
      return 1.0;
    case "ciclismo":
      return 0.12;
    case "carrera":
      return 0.30;
    default:
      // fallback razonable cuando no conocemos la disciplina
      return 0.20;
  }
}

/** IF aproximado por zona (Z1..Z7) cuando no hay pct/target numérico. */
function ifFactorForZone(zone: string | null | undefined): number | null {
  if (!zone) return null;
  const n = parseInt(zone.replace(/[^0-9]/g, ""), 10);
  if (!Number.isFinite(n) || n < 1) return null;
  switch (n) {
    case 1:
      return 0.55;
    case 2:
      return 0.70;
    case 3:
      return 0.82;
    case 4:
      return 0.92;
    case 5:
      return 1.02;
    case 6:
      return 1.10;
    case 7:
      return 1.18;
    default:
      return 1.0;
  }
}

/** Duración estimada (s) de un step "hoja" (interval/rest/ramp). */
function stepDurationS(
  step: Step,
  discipline: DisciplineCode | null,
): number {
  if (step.type === "interval" || step.type === "rest") {
    if (step.duration_s != null) return step.duration_s;
    if (step.distance_m != null) {
      return step.distance_m * pseudoPaceSPerM(discipline);
    }
    return 0;
  }
  if (step.type === "ramp") return 30;
  return 0;
}

/**
 * IF planeado de un step según los thresholds disponibles. Cadena de fallbacks:
 *
 *   ciclismo  → pct_low/high del target → midpoint/100 (ej: pct=90..95 → IF=0.925)
 *   carrera   → si target.pct_low/high → midpoint/100 sobre umbral (≈ IF)
 *   natación  → idem
 *   any       → si target.zone (Z1..Z7) → IF tabulado
 *   no info   → 0.70 (Z2 fallback)
 *
 * NOTA: para ramp tomamos la zona "más alta" entre `ramp_from` y `ramp_to`,
 * y como aproximación el IF tabulado por zona.
 */
function planIfFromStep(
  step: Step,
  _discipline: DisciplineCode | null,
): number {
  // Target principal (interval/rest) o el "más alto" del ramp.
  let target = step.target;
  if (step.type === "ramp") {
    // El IF representativo del ramp lo estimamos como promedio de from/to.
    const fromIf = ifFactorForZone(step.ramp_from?.zone);
    const toIf = ifFactorForZone(step.ramp_to?.zone);
    if (fromIf != null && toIf != null) return (fromIf + toIf) / 2;
    if (fromIf != null) return fromIf;
    if (toIf != null) return toIf;
    target = step.ramp_to ?? step.ramp_from;
  }

  if (target) {
    // pct_low/pct_high: midpoint sobre 100.
    const lo = target.pct_low;
    const hi = target.pct_high;
    if (typeof lo === "number" && typeof hi === "number") {
      return (lo + hi) / 200;
    }
    if (typeof lo === "number") return lo / 100;
    if (typeof hi === "number") return hi / 100;
    // zone tabulado
    const z = ifFactorForZone(target.zone);
    if (z != null) return z;
  }

  // fallback Z2
  return 0.70;
}

/**
 * Aplana el árbol de `WorkoutStructure` a hojas (interval/rest/ramp) en orden,
 * expandiendo `repeat.children` × `reps`.
 */
function flattenSteps(steps: Step[]): Step[] {
  const out: Step[] = [];
  for (const s of steps) {
    if (s.type === "repeat") {
      const reps = s.reps ?? 1;
      const inner = flattenSteps(s.children ?? []);
      for (let i = 0; i < reps; i++) out.push(...inner);
      continue;
    }
    out.push(s);
  }
  return out;
}

/**
 * Estima TSS planeado a partir de la estructura del workout.
 *
 * Algoritmo (mismo "peso" temporal que `overlay.buildOverlay`, pero sin estirar
 * a tiempo real — usamos la duración planificada directamente):
 *   1. Aplanar el árbol → hojas (interval/rest/ramp).
 *   2. Para cada hoja: duración planificada (s) e IF planeado (via cadena de
 *      fallbacks: pct_low/high → zone tabulada → 0.70).
 *   3. TSS = Σ (durSeg · IF^e) / 3600 · 100, cap 700 — e = 2, y 3 en natación
 *      (sTSS; `exponenteDelIf`, doctrina-carga.ts).
 *   4. Devuelve null si no hay nada que medir (estructura vacía, sin spans
 *      con duración o distancia, etc.).
 *
 * Los `thresholds` se aceptan por compatibilidad — la fórmula relativa (IF^e)
 * no los necesita salvo que más adelante refinemos pct vs unidad absoluta.
 */
export function estimatePlannedTss(
  structure: WorkoutStructure | null | undefined,
  discipline: DisciplineCode | null,
  _thresholds: PhysiologyThresholds,
): number | null {
  if (!structure?.steps?.length) return null;
  const leaves = flattenSteps(structure.steps);
  if (leaves.length === 0) return null;

  let totalSeconds = 0;
  let tssAccum = 0;
  for (const leaf of leaves) {
    const durS = stepDurationS(leaf, discipline);
    if (durS <= 0) continue;
    // rest cuenta como IF muy bajo: lo tratamos como Z1.
    let ifFactor: number;
    if (leaf.type === "rest") {
      const z = ifFactorForZone(leaf.target?.zone);
      ifFactor = z != null ? z : 0.5;
    } else {
      ifFactor = planIfFromStep(leaf, discipline);
    }
    totalSeconds += durS;
    tssAccum += tssDeIntensidad(durS, ifFactor, discipline);
  }

  if (totalSeconds <= 0) return null;
  return round1(clampTss(tssAccum));
}

/* ------------------------------------------------------ La forma prevista --- */

/** Un día de la forma REAL (un punto de `computePMC`, sin su TSS). */
export interface PuntoReal {
  fecha: string;
  ctl: number;
  atl: number;
}

/**
 * EL ANCLA de la forma prevista: el último día de la serie REAL (hoy) con su
 * CTL y su ATL —los dos del MISMO punto (`ctlDeHoyDeLaSerie`)—, y lo real de
 * antes (`pasado`), para los días de un plan que ya han pasado.
 *
 * Quien la construye la pasa antes por la compuerta del CTL desconocido
 * (`resolveStartCtl`, entrenos-online `lib/periodization/coach-metrics.ts`):
 * proyectar desde un hilo de carga da TSB de −150.
 */
export interface AnclaDeForma extends PuntoReal {
  /**
   * La serie real hasta el ancla (puede incluirla). Ausente = solo se sabe el
   * ancla: los días anteriores no salen (nunca se inventan).
   */
  pasado?: ReadonlyArray<PuntoReal>;
}

export interface PuntoDeForma extends PuntoReal {
  tsb: number;
  /** `real` = de la serie (días hasta el ancla); `prevista` = proyectada. */
  origen: "real" | "prevista";
}

/**
 * LA FORMA PREVISTA — la ÚNICA proyección de CTL/ATL/TSB de las dos apps: la
 * Foto, el mapa de temporada, las señales de riesgo del roster y el PMC del
 * análisis salen de aquí.
 *
 * Los días de `[desde, hasta]` hasta el ancla (incluida) son la serie REAL; los
 * de después, la recursión de `computePMC` (`pasoEwma`, 42/7) desde el ANCLA,
 * con la carga de `cargaPorDia` (TSS; un día sin entrada es descanso). La
 * proyección arranca SIEMPRE en el día del ancla, aunque `desde` sea posterior
 * (los días entre hoy y el inicio del plan cuentan) y aunque sea anterior (un
 * plan empezado no vuelve a arrancar en su primer lunes: sus semanas pasadas
 * son lo que el atleta hizo). El 42 es una constante de tiempo, no una
 * ventana: reiniciar la EWMA en el borde del plan es empezar de cero ahí.
 *
 * `cargaPorDia` es TSS y nada más: el ECO es otra moneda (lo pinta la Foto en
 * su toggle) y mezclarlo aquí es la avería de la Foto que esto cierra.
 *
 * Devuelve un punto por día conocido, en orden: los anteriores al ancla que no
 * estén en `pasado` no salen. Pura.
 */
export function formaPrevista(
  ancla: AnclaDeForma,
  cargaPorDia: ReadonlyMap<string, number>,
  desde: string,
  hasta: string,
): PuntoDeForma[] {
  if (!(desde <= hasta) || !Number.isFinite(ancla.ctl) || !Number.isFinite(ancla.atl)) return [];
  const out: PuntoDeForma[] = [];

  // Lo real: el pasado y el ancla, dentro de la ventana.
  const real = new Map<string, PuntoReal>();
  for (const p of ancla.pasado ?? []) if (p.fecha <= ancla.fecha) real.set(p.fecha, p);
  real.set(ancla.fecha, ancla);
  for (const p of [...real.values()].sort((a, b) => a.fecha.localeCompare(b.fecha))) {
    if (p.fecha < desde || p.fecha > hasta) continue;
    out.push({ fecha: p.fecha, ctl: p.ctl, atl: p.atl, tsb: p.ctl - p.atl, origen: "real" });
  }

  // Lo previsto: del día siguiente al ancla en adelante.
  let ctl = ancla.ctl;
  let atl = ancla.atl;
  for (let fecha = addDaysIso(ancla.fecha, 1); fecha <= hasta; fecha = addDaysIso(fecha, 1)) {
    const crudo = cargaPorDia.get(fecha);
    const carga = crudo != null && Number.isFinite(crudo) && crudo > 0 ? crudo : 0;
    ctl = pasoEwma(ctl, carga, ALPHA_CTL);
    atl = pasoEwma(atl, carga, ALPHA_ATL);
    if (fecha >= desde) out.push({ fecha, ctl, atl, tsb: ctl - atl, origen: "prevista" });
  }
  return out;
}

/* ------------------------------------------------- Carga diaria (fuente) --- */

/** Las tres disciplinas del PMC: 1 natación, 2 ciclismo, 3 carrera. */
export type DisciplinaPmc = 1 | 2 | 3;

const DISCIPLINA_PMC: Record<DisciplineCode, DisciplinaPmc> = {
  natacion: 1,
  ciclismo: 2,
  carrera: 3,
};

/**
 * Una actividad (ya fundida de sus fuentes, `lib/actividades/`) con su TSS.
 * La misma sesión por Strava y por intervals.icu llega aquí UNA vez.
 */
export interface ActividadConCarga {
  start_date_local: string;
  sport_type: string | null;
  tss: number | string | null;
  matched_assignment_id: string | null;
}

/**
 * Una CORRECCIÓN A MANO del entrenador: `workout_assignments.actual_tss` con
 * `actual_tss_source = 'coach'`, de una sesión hecha. (El `actual_tss` que
 * copia el emparejado con una actividad NO es corrección: su carga ya está en
 * la actividad.)
 */
export interface CorreccionDeCarga {
  assignment_id: string;
  scheduled_date: string;
  discipline_id: number | null;
  actual_tss: number | string;
}

/** Carga de un día por disciplina. */
export type CargaDelDia = Partial<Record<DisciplinaPmc, number>>;

/**
 * QUÉ CARGA CUENTA Y EN QUÉ DÍA. La fuente única de las dos apps: el PMC del
 * entrenador, el CTL que lee su motor y el de la app del atleta salen de aquí.
 *
 *   · Una corrección del entrenador cuenta en el día de su sesión, y MANDA: la
 *     actividad emparejada con esa sesión se descarta (no se cuenta la misma
 *     sesión dos veces).
 *   · Una actividad cuenta en su día, en su disciplina, si tiene TSS > 0.
 *   · Solo natación, ciclismo y carrera: el gimnasio y los deportes sin
 *     disciplina no entran en el PMC.
 */
export function cargaDiaria(
  actividades: ReadonlyArray<ActividadConCarga>,
  correcciones: ReadonlyArray<CorreccionDeCarga>,
): Map<string, CargaDelDia> {
  const porDia = new Map<string, CargaDelDia>();
  const sumar = (fecha: string, d: DisciplinaPmc, tss: number) => {
    const dia = porDia.get(fecha) ?? {};
    dia[d] = (dia[d] ?? 0) + tss;
    porDia.set(fecha, dia);
  };

  const corregidas = new Set<string>();
  for (const c of correcciones) {
    const d = c.discipline_id;
    if (d !== 1 && d !== 2 && d !== 3) continue;
    const tss = Number(c.actual_tss);
    if (!Number.isFinite(tss) || tss < 0) continue;
    sumar(c.scheduled_date.slice(0, 10), d, tss);
    corregidas.add(c.assignment_id);
  }

  for (const a of actividades) {
    if (a.matched_assignment_id && corregidas.has(a.matched_assignment_id)) continue;
    const tss = Number(a.tss);
    if (a.tss == null || !Number.isFinite(tss) || tss <= 0) continue;
    const code = sportToDiscipline(a.sport_type);
    if (!code) continue;
    sumar(a.start_date_local.slice(0, 10), DISCIPLINA_PMC[code], tss);
  }

  return porDia;
}

/** Primer día de la EWMA para un «hoy» dado (`PMC_ARRANQUE_DIAS` antes). */
export function arranqueDelPmc(hoyIso: string): string {
  return addDaysIso(hoyIso, -PMC_ARRANQUE_DIAS);
}

/**
 * El PMC de una serie (la global, o la de una disciplina) desde el ARRANQUE
 * ÚNICO hasta hoy, ambos incluidos. `disciplina` ausente = global (la suma de
 * las tres).
 *
 * `desde`: un arranque ANTERIOR al único, solo para quien necesita el CTL de
 * días más viejos que los que el arranque único calienta (la carga alrededor
 * de una carrera de hace dos temporadas). Más calentamiento no cambia el CTL
 * de hoy (el residuo de 545 días es `e^(−545/42)`, cero a la décima); uno
 * POSTERIOR al único se ignora: nadie puede pedir un CTL más frío.
 */
export function pmcDesdeElArranque(
  carga: ReadonlyMap<string, CargaDelDia>,
  hoyIso: string,
  disciplina?: DisciplinaPmc,
  desdeAntes?: string,
): PmcPoint[] {
  const unico = arranqueDelPmc(hoyIso);
  const desde = desdeAntes && desdeAntes < unico ? desdeAntes : unico;
  const serie: { date: string; tss: number }[] = [
    { date: desde, tss: 0 },
    { date: hoyIso, tss: 0 },
  ];
  for (const [fecha, dia] of carga) {
    if (fecha < desde || fecha > hoyIso) continue;
    const tss =
      disciplina != null
        ? (dia[disciplina] ?? 0)
        : (dia[1] ?? 0) + (dia[2] ?? 0) + (dia[3] ?? 0);
    if (tss > 0) serie.push({ date: fecha, tss });
  }
  return computePMC(serie);
}

/** El CTL de hoy y lo que lo respalda. */
export interface CtlDeHoy {
  /** CTL global del último día de la serie. */
  ctl: number;
  /** ATL del MISMO punto: con el CTL, el ancla de la forma prevista (`formaPrevista`). */
  atl: number;
  /** Días con carga (TSS > 0) de la serie global entera, calentamiento incluido. */
  diasConCarga: number;
  /** El día al que corresponde (hoy). */
  fecha: string;
}

/** Último punto de la serie global + cuántos días con carga lo sostienen. */
export function ctlDeHoyDeLaSerie(global: ReadonlyArray<PmcPoint>): CtlDeHoy | null {
  const ultimo = global.at(-1);
  if (!ultimo) return null;
  return {
    ctl: ultimo.ctl,
    atl: ultimo.atl,
    diasConCarga: global.filter((p) => p.tss > 0).length,
    fecha: ultimo.date,
  };
}
