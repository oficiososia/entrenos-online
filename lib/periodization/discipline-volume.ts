/**
 * discipline-volume.ts — Deterministic resolver for weekly sessions per discipline.
 *
 * The "regla determinista" half of the hybrid (rule + AI-refines) discipline
 * volume system. Given the event modality/distance, the plan phase, the athlete
 * level and (optionally) the weakest discipline, it returns how many sessions per
 * week of natación / ciclismo / carrera — the canonical reference being the
 * age-grouper COMPETITIVO tier.
 *
 * Doctrine source + numbers: docs/REPARTO-disciplinas-investigacion.md
 * (investigación + corrección del entrenador: natación mínimo 3 por frecuencia).
 *
 * Pure (no DB, no LLM, deterministic) → unit-tested directly and reused by the
 * macro-accept plan_volume seeder (seed-plan-volume-core.ts).
 */

import {
  floorCoachSessionMinutes,
  roundCoachSessionMinutes,
} from "@/lib/workouts/coach-duration";

import type { DistanciaEvento } from "./vocabulario-modalidad";

export type Modality = "triathlon" | "running" | "cycling" | "swimming" | "duathlon";

/** athlete_goal_events.distance values — el vocabulario vive en vocabulario-modalidad.ts. */
export type EventDistance = DistanciaEvento;

/** Plan phase derived from the mesocycle's training phase. */
export type PlanPhase = "base" | "build" | "peak" | "taper" | "maintenance" | "transition";

/**
 * Capa el TOTAL de sesiones semanales prescritas a la capacidad real de la
 * agenda del atleta: días_disponibles × maxPerDay (2, el mismo tope que
 * session-scheduler.ts usa al colocar). Sin esto, la foto prescribe p.ej. 12
 * sesiones a un atleta de 5 días (capacidad 10) y el calendario deja 2 sin
 * colocar cada semana → foto ≠ calendario entrenable (P1 it01).
 *
 * Recorta de una en una desde la disciplina con MÁS sesiones (empate → orden
 * de inserción del Record: natación primero). Determinista. Las HORAS no se
 * tocan: el presupuesto de tiempo del atleta no cambia por tener menos días
 * (sesiones más largas), solo el CONTEO se ajusta a lo colocable.
 *
 * `reservedSessions` — sesiones que YA tienen reservado su hueco en la agenda y
 * NO pasan por este reparto (hoy: el GIMNASIO). Se descuentan de la capacidad
 * ANTES de repartir, así que las de resistencia ceden y el gimnasio nunca se
 * recorta: el coach lo encendió a propósito con `includes_gym`.
 *
 * EL DESBORDE QUE ESTO CIERRA (medido sobre 15 perfiles realistas, 10
 * desbordaban). `capSessionsByDays` solo veía natación/ciclismo/carrera, y
 * `seed-plan-volume-core.ts` empujaba las filas de gimnasio DESPUÉS y FUERA del
 * cap. Con la resistencia consumiendo el presupuesto entero, el desborde era
 * exactamente el nº de sesiones de gym, GARANTIZADO por construcción para todo
 * atleta de ≤5 días con `includes_gym`:
 *
 *   5 días · base  → capacidad 10, resistencia 10 + gym 3 = 13  (+3)
 *   5 días · build → capacidad 10, resistencia 10 + gym 2 = 12  (+2)
 *   4 días · base  → capacidad  8, resistencia  8 + gym 3 = 11  (+3)
 *   3 días · peak  → capacidad  6, resistencia  6 + gym 1 =  7  (+1)
 *
 * Aguas abajo el desborde se DETECTABA y se apilaba igual
 * (`assign-strength-sessions.ts`: «la fuerza no cabía bajo el tope y se apiló
 * en N día(s)»), que es el mismo patrón de siempre: la regla se calculaba, se
 * mostraba y no se aplicaba. Todo el resto del sistema —`scheduleWeek`,
 * `placeStrengthSessions`, `countPlacementBreaches`— ya cuenta el gimnasio como
 * un hueco de la agenda; la siembra era la única pieza que no.
 *
 * ⚠️ QUIÉN CEDE — YA NO SE DECIDE AQUÍ (2026-08-16). Esta función sigue siendo
 * el mecanismo del ÚLTIMO escalón (bajar la frecuencia de resistencia), pero el
 * ORDEN DE CESIÓN lo gobierna ahora `repartirSemana` (reparto-gimnasio.ts) con
 * la doctrina que dictó el entrenador: primero la fuerza COMPARTE día con una
 * sesión suave, luego se recorta el gimnasio al suelo de la fase, luego se
 * recortan horas de resistencia un 10-20% — y solo entonces se llama aquí. El
 * comportamiento de siempre («cede la resistencia en frecuencia, las horas no
 * cambian») lo rechazó explícitamente: «hacer menos sesiones pero más largas es
 * pésimo». `reservedSessions` recibe hoy SOLO el gimnasio que ocupa hueco
 * entero, no todo el gimnasio.
 */
export function capSessionsByDays<T extends string>(
  counts: Record<T, number>,
  availableDaysCount: number | null | undefined,
  maxPerDay = 2,
  reservedSessions = 0,
): Record<T, number> {
  const days =
    availableDaysCount != null && Number.isFinite(availableDaysCount)
      ? Math.max(0, Math.floor(availableDaysCount))
      : 7;
  const capacity = Math.max(0, days * maxPerDay - Math.max(0, Math.round(reservedSessions)));
  const out: Record<T, number> = { ...counts };
  const keys = Object.keys(out) as T[];
  let total = keys.reduce((a, k) => a + Math.max(0, out[k]), 0);
  while (total > capacity) {
    let maxKey: T | null = null;
    for (const k of keys) {
      if (out[k] > 0 && (maxKey == null || out[k] > out[maxKey])) maxKey = k;
    }
    if (maxKey == null) break;
    out[maxKey] -= 1;
    total -= 1;
  }
  return out;
}

/**
 * Techo de sesiones DURAS (Z4+) que caben en una semana por AGENDA: días
 * entrenables − las salidas largas (bici y carrera reservan su día; el
 * scheduler impone ≤1 dura/día y nunca una dura en el día de la larga).
 * Prescribir más duras que esto deja sesiones sin colocar.
 *
 * FUENTE ÚNICA: la usan el reparto de zonas de la foto (`hardCap`, foto-fill.ts)
 * y la estimación de sesiones SUAVES del reparto del gimnasio
 * (`sesionesSuavesEstimadas`, reparto-gimnasio.ts) — que necesita saber cuántas
 * sesiones pueden compartir día con la fuerza. Vivían como la misma fórmula
 * escrita dos veces; ahora es una.
 *
 * Mínimo 1: una semana siempre puede llevar al menos una sesión de calidad.
 */
export function topeSesionesDurasPorAgenda(
  diasDisponibles: number,
  sesionesLargas: number,
): number {
  const dias = Number.isFinite(diasDisponibles)
    ? Math.max(1, Math.min(7, Math.floor(diasDisponibles)))
    : 7;
  const largas = Number.isFinite(sesionesLargas) ? Math.max(0, Math.floor(sesionesLargas)) : 0;
  return Math.max(1, dias - largas);
}

export type Discipline = "natacion" | "ciclismo" | "carrera";

const DISCIPLINE_LIST: readonly Discipline[] = ["natacion", "ciclismo", "carrera"];

export interface DisciplineSessions {
  natacion: number;
  ciclismo: number;
  carrera: number;
}

export interface ResolveVolumeInput {
  modality: Modality;
  distance: EventDistance;
  phase: PlanPhase;
  /** Athlete level N on the 1–10 scale (athlete_levels.n). Default 5 (competitive). */
  level_n: number;
  /** Weakest discipline (limiter) — gets +1 frequency. Optional. */
  weakest_discipline?: Discipline | null;
}

// ── Canonical reference table (age-grouper COMPETITIVO), sessions/week ──────────
// Bike-heavy in long course, run rises toward peak, swim ≥ 3 (frequency) except
// taper. Build is the highest-volume phase. Tunable; lives here as the single
// source for the deterministic envelope. See docs/REPARTO-disciplinas-investigacion.md.

const TRI_TABLE: Record<
  "sprint" | "olympic" | "70.3" | "ironman",
  Record<PlanPhase, DisciplineSessions>
> = {
  sprint: {
    base: { natacion: 3, ciclismo: 3, carrera: 3 },
    build: { natacion: 3, ciclismo: 3, carrera: 3 },
    peak: { natacion: 3, ciclismo: 3, carrera: 3 },
    taper: { natacion: 2, ciclismo: 2, carrera: 2 },
    // Offseason: low frequency, all disciplines maintained equally
    maintenance: { natacion: 2, ciclismo: 2, carrera: 2 },
    transition: { natacion: 1, ciclismo: 1, carrera: 1 },
  },
  olympic: {
    base: { natacion: 3, ciclismo: 3, carrera: 3 },
    build: { natacion: 3, ciclismo: 3, carrera: 3 },
    peak: { natacion: 3, ciclismo: 3, carrera: 3 },
    taper: { natacion: 2, ciclismo: 2, carrera: 2 },
    maintenance: { natacion: 2, ciclismo: 2, carrera: 2 },
    transition: { natacion: 1, ciclismo: 1, carrera: 1 },
  },
  "70.3": {
    base: { natacion: 3, ciclismo: 3, carrera: 3 },
    build: { natacion: 4, ciclismo: 4, carrera: 4 },
    peak: { natacion: 3, ciclismo: 3, carrera: 4 },
    taper: { natacion: 2, ciclismo: 2, carrera: 2 },
    maintenance: { natacion: 2, ciclismo: 2, carrera: 2 },
    transition: { natacion: 1, ciclismo: 1, carrera: 1 },
  },
  ironman: {
    base: { natacion: 3, ciclismo: 4, carrera: 3 },
    build: { natacion: 4, ciclismo: 4, carrera: 4 },
    peak: { natacion: 3, ciclismo: 3, carrera: 4 },
    taper: { natacion: 2, ciclismo: 2, carrera: 3 },
    maintenance: { natacion: 2, ciclismo: 2, carrera: 2 },
    transition: { natacion: 1, ciclismo: 1, carrera: 1 },
  },
};

// Pure-running total run sessions/week by distance × phase (natación/bici = 0).
const RUN_TABLE: Record<string, Record<PlanPhase, number>> = {
  "5k": { base: 4, build: 5, peak: 5, taper: 3, maintenance: 3, transition: 2 },
  "10k": { base: 4, build: 5, peak: 5, taper: 3, maintenance: 3, transition: 2 },
  half_marathon: { base: 4, build: 5, peak: 5, taper: 4, maintenance: 3, transition: 2 },
  marathon: { base: 5, build: 6, peak: 6, taper: 4, maintenance: 3, transition: 2 },
  ultra: { base: 5, build: 6, peak: 6, taper: 4, maintenance: 3, transition: 2 },
};

// ── Mono-sport session tables (Fase 1 — conservative values derived from TRI_TABLE) ──

// CYCLING — cyclist pure: only cycling. Frequencies based on TRI_TABLE ciclismo column.
export const CYCLING_SESSIONS: Record<PlanPhase, number> = {
  base: 4, build: 5, peak: 5, taper: 3, maintenance: 3, transition: 2,
};

// SWIMMING — swimmer pure: only natacion.
export const SWIMMING_SESSIONS: Record<PlanPhase, number> = {
  base: 4, build: 5, peak: 5, taper: 3, maintenance: 3, transition: 2,
};

// DUATHLON — cycling + running (no swimming). Swim share redistributed to bike/run.
export const DUATHLON_SESSIONS: Record<PlanPhase, { ciclismo: number; carrera: number }> = {
  base:        { ciclismo: 4, carrera: 3 },
  build:       { ciclismo: 5, carrera: 4 },
  peak:        { ciclismo: 5, carrera: 4 },
  taper:       { ciclismo: 3, carrera: 3 },
  maintenance: { ciclismo: 3, carrera: 3 },
  transition:  { ciclismo: 2, carrera: 2 },
};

// ── Time-share table: % of weekly TIME per discipline, by distance × phase ─────
// The HOURS dimension (vs the frequency table above). Validated with the coach
// (jun-2026) + research: monotone (swim share falls and bike share rises with
// distance; run stays ~28–30%), each row sums to 1, bike gains ~5pp base→peak.
// These are FRACTIONS of weekly time, not sessions. Doctrine + sources:
// docs/REPARTO-disciplinas-investigacion.md §1.
const TRI_TIME_SHARE: Record<
  "sprint" | "olympic" | "70.3" | "ironman",
  Record<PlanPhase, DisciplineSessions>
> = {
  sprint: {
    base: { natacion: 0.25, ciclismo: 0.45, carrera: 0.3 },
    build: { natacion: 0.22, ciclismo: 0.48, carrera: 0.3 },
    peak: { natacion: 0.2, ciclismo: 0.5, carrera: 0.3 },
    taper: { natacion: 0.22, ciclismo: 0.48, carrera: 0.3 },
    // Offseason: balanced split — no race specificity bias
    maintenance: { natacion: 0.25, ciclismo: 0.42, carrera: 0.33 },
    transition: { natacion: 0.25, ciclismo: 0.42, carrera: 0.33 },
  },
  olympic: {
    base: { natacion: 0.25, ciclismo: 0.45, carrera: 0.3 },
    build: { natacion: 0.22, ciclismo: 0.5, carrera: 0.28 },
    peak: { natacion: 0.2, ciclismo: 0.52, carrera: 0.28 },
    taper: { natacion: 0.22, ciclismo: 0.48, carrera: 0.3 },
    maintenance: { natacion: 0.25, ciclismo: 0.42, carrera: 0.33 },
    transition: { natacion: 0.25, ciclismo: 0.42, carrera: 0.33 },
  },
  "70.3": {
    base: { natacion: 0.18, ciclismo: 0.52, carrera: 0.3 },
    build: { natacion: 0.15, ciclismo: 0.57, carrera: 0.28 },
    peak: { natacion: 0.14, ciclismo: 0.58, carrera: 0.28 },
    taper: { natacion: 0.16, ciclismo: 0.54, carrera: 0.3 },
    maintenance: { natacion: 0.22, ciclismo: 0.45, carrera: 0.33 },
    transition: { natacion: 0.22, ciclismo: 0.45, carrera: 0.33 },
  },
  ironman: {
    base: { natacion: 0.13, ciclismo: 0.57, carrera: 0.3 },
    build: { natacion: 0.11, ciclismo: 0.61, carrera: 0.28 },
    peak: { natacion: 0.1, ciclismo: 0.62, carrera: 0.28 },
    taper: { natacion: 0.12, ciclismo: 0.58, carrera: 0.3 },
    maintenance: { natacion: 0.2, ciclismo: 0.47, carrera: 0.33 },
    transition: { natacion: 0.2, ciclismo: 0.47, carrera: 0.33 },
  },
};

/** Elite per-discipline caps (frequency ceilings). */
const ELITE_CAP: DisciplineSessions = { natacion: 6, ciclismo: 5, carrera: 5 };

type Tier = "beginner" | "competitive" | "elite";

function tierFromLevel(levelN: number): Tier {
  // athlete_levels.n is a 1–10 scale (verified against DB). N1–3 = beginner,
  // N4–7 = the competitive age-grouper reference, N8–10 = elite/pro.
  if (levelN <= 3) return "beginner";
  if (levelN >= 8) return "elite";
  return "competitive";
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Weekly duration (hours) per discipline — the "presupuesto" output. */
export type DisciplineHours = DisciplineSessions;

/**
 * Fallback weekly-hours budget when athletes.weekly_hours_target is null. The
 * budget should come from the athlete's own data; this is only a by-level safety
 * net. Tempered from research ranges (jun-2026).
 */
const FALLBACK_WEEKLY_HOURS: Record<Modality, Record<Tier, number>> = {
  triathlon: { beginner: 7, competitive: 11, elite: 18 },
  running:   { beginner: 3.5, competitive: 6, elite: 11 },
  cycling:   { beginner: 5, competitive: 8, elite: 14 },
  swimming:  { beginner: 3, competitive: 5, elite: 9 },
  duathlon:  { beginner: 5, competitive: 8, elite: 13 },
};

/**
 * FUENTE ÚNICA del presupuesto ASUMIDO cuando `athletes.weekly_hours_target`
 * es null. Devuelve el escalón PRUDENTE (`beginner`) de la modalidad: si no
 * sabemos las horas, quedarse corto no lesiona a nadie; pasarse sí.
 *
 * Existe porque el mismo atleta sin horas declaradas recibía TRES presupuestos
 * distintos según por dónde entrara:
 *   - motor determinista (`resolveDisciplineHours`)      → 7 h
 *   - copiloto de chat (`lib/ai/tools.ts`)               → 6 h (`?? 6` a pelo)
 *   - "generar semana v2" (`app/api/ai/generate-week-v2`) → 10 h
 * y solo el primero levantaba el aviso `horas_asumidas` (plan-warnings.ts).
 * Tres motores, tres suposiciones, y dos de ellas mudas.
 *
 * **PARÁMETRO DE DOCTRINA**: la tabla la calibra el entrenador. Lo que no puede
 * volver a pasar es que haya tres valores conviviendo.
 *
 * **NUNCA REVIENTA** (2026-08-29). Aceptaba `Modality` y confiaba en el tipo, y
 * el tipo MENTÍA: el copiloto de chat le pasaba `athletes.modality as Modality`
 * — es decir `"running_only"` o `"cycling_only"`, el vocabulario de la FICHA,
 * que no es el del motor. `FALLBACK_WEEKLY_HOURS["running_only"]` es `undefined`
 * y `.beginner` sobre `undefined` es un **TypeError**, armado para 6 de los 28
 * atletas de la base (los 4 `running_only` + los 2 `cycling_only`) y esperando a
 * que uno de ellos se quedara sin horas declaradas. El cast se ha quitado y todo
 * el mundo entra ya por `modalidadDeFicha` (modalidad.ts), pero esta función es
 * la última línea: ante CUALQUIER valor que no esté en la tabla —dato viejo,
 * columna migrada, modalidad futura— degrada al escalón MÁS PRUDENTE de toda la
 * tabla (el mínimo, derivado y no escrito a mano, para que recalibrarla no lo
 * desactive) y **lo dice** por `console.warn`, que es como este motor hace
 * visibles sus degradaciones (mismo criterio que `resolveLevelN`). El aviso que
 * ve el COACH es `modalidad_asumida` (plan-warnings.ts), hermano de
 * `horas_asumidas` y `dias_asumidos`.
 */
export function fallbackWeeklyHours(modality: Modality | string | null | undefined): number {
  // Sin `as Modality`: la tabla se mira como un diccionario de clave ABIERTA,
  // que es lo que de verdad es al recibir un string cualquiera. El cast era
  // justo la mentira que dejó pasar el crash.
  const tabla: Partial<Record<string, Record<Tier, number>>> = FALLBACK_WEEKLY_HOURS;
  const row = modality != null ? tabla[modality] : undefined;
  if (row) return row.beginner;
  const prudente = Math.min(
    ...Object.values(FALLBACK_WEEKLY_HOURS).map((r) => r.beginner),
  );
  console.warn(
    `[fallbackWeeklyHours] modalidad desconocida (${JSON.stringify(modality)}): no está en FALLBACK_WEEKLY_HOURS. ` +
      `Se degrada al presupuesto MÁS PRUDENTE de la tabla (${prudente} h/semana) en vez de reventar. ` +
      `Tradúcela antes con modalidadDeFicha (lib/periodization/modalidad.ts) — el vocabulario de la ficha ` +
      `(triathlon|running_only|cycling_only|swimming_only) NO es el del motor.`,
  );
  return prudente;
}

/**
 * Días entrenables ASUMIDOS cuando `athletes.available_days` es NULL — es
 * decir, cuando el atleta no los ha declarado.
 *
 * Desde la migración `20260815140000_athletes_available_days_nullable.sql` la
 * columna es anulable y SIN default, así que "no me lo has dicho" por fin se
 * puede representar. El motor sigue necesitando un array para poder planificar
 * (no hay plan sin días), así que asume la semana entera — pero **lo dice**:
 * `computePlanWarnings` emite `dias_asumidos`, hermano de `horas_asumidas`.
 *
 * Asumir los 7 es la opción que NO recorta el plan de nadie por una suposición;
 * el precio es que infla el tope de sesiones y el techo de duras, y por eso el
 * aviso es obligatorio. Nunca uses `[1,2,3,4,5,6,7]` a pelo: usa esto, para que
 * cada suposición sea greppable y ninguna se cuele sin aviso.
 */
export const ASSUMED_AVAILABLE_DAYS: readonly number[] = [1, 2, 3, 4, 5, 6, 7];

/**
 * `available_days` del atleta, o los ASUMIDOS si no los ha declarado.
 * Trata el array VACÍO igual que el NULL (no hay plan con cero días).
 */
export function availableDaysOrAssumed(
  days: readonly number[] | null | undefined,
): number[] {
  return Array.isArray(days) && days.length > 0 ? [...days] : [...ASSUMED_AVAILABLE_DAYS];
}

/**
 * Macro volume periodization by phase. The %-time table only changes the SPLIT
 * across disciplines (it sums to 100% per phase), so without this the total
 * weekly volume would be identical in every phase — a taper that isn't a taper.
 * This scales the total: build = reference (the athlete's weekly_hours_target =
 * their peak week), base ramps up to it, peak trims volume as intensity rises,
 * taper cuts ~50% (sport consensus 40–60%). Combines with the microcycle type
 * factor for intra-meso variation. Tunable (coach criterion / cuestionario §10).
 */
const PHASE_VOLUME_FACTOR: Record<PlanPhase, number> = {
  base: 0.85,
  build: 1.0,
  peak: 0.9,
  taper: 0.5,
  // Offseason / detraining phases (Fase 1 detraining, jun-2026).
  // maintenance: sustains ~60% of reference load — enough to preserve fitness
  //   within ~10% CTL loss while shedding fatigue. Friel ATP offseason protocol.
  // transition: very low volume (35–40%) — unstructured; no prescribed zones.
  //   Only used for 3–4 weeks post-A when no second A event is nearby.
  maintenance: 0.6,
  transition: 0.4,
};

/**
 * Factor de VOLUMEN macro de una fase (`PHASE_VOLUME_FACTOR`). Lectura pública
 * para quien compone las horas por su cuenta —el mapa de temporada
 * (`lib/periodization/mapa-temporada/`), donde cada deporte de un bloque puede
 * estar en una fase distinta— sin copiar la tabla. Fase desconocida → 1.
 */
export function phaseVolumeFactor(phase: PlanPhase): number {
  return PHASE_VOLUME_FACTOR[phase] ?? 1;
}

/**
 * Repartos FIJOS de las modalidades que no son triatlón (monodeporte: todo a su
 * disciplina; duatlón: 55/45 bici-carrera, el perfil de la prueba).
 */
const SHARE_FIJO_POR_MODALIDAD: Partial<Record<Modality, DisciplineSessions>> = {
  running: { natacion: 0, ciclismo: 0, carrera: 1 },
  cycling: { natacion: 0, ciclismo: 1, carrera: 0 },
  swimming: { natacion: 1, ciclismo: 0, carrera: 0 },
  duathlon: { natacion: 0, ciclismo: 0.55, carrera: 0.45 },
};

/**
 * Fracción del TIEMPO semanal de cada disciplina (suma 1), ANTES del sesgo del
 * limitador: la tabla `TRI_TIME_SHARE` en triatlón (distancia no-tri → la fila
 * olímpica, neutra) y el reparto fijo en las demás modalidades. Es la parte
 * de `resolveDisciplineHours` que no depende del atleta; la usa también el
 * mapa de temporada para repartir las horas de un bloque cuando un deporte no
 * entra en él.
 */
export function timeShareFor(
  modality: Modality,
  distance: EventDistance,
  phase: PlanPhase,
): DisciplineSessions {
  const fijo = modality !== "triathlon" ? SHARE_FIJO_POR_MODALIDAD[modality] : undefined;
  if (fijo) return fijo;
  const distKey =
    distance === "sprint" || distance === "olympic" || distance === "70.3" || distance === "ironman"
      ? distance
      : "olympic"; // custom / non-tri distance → olympic as the neutral default
  return TRI_TIME_SHARE[distKey][phase];
}

/**
 * Resolves the deterministic weekly session count per discipline.
 *
 * Steps: (1) base from the competitive reference table; (2) scale by level tier
 * (beginner −1/floor 2, competitive as-is, elite +1/capped); (3) keep swim ≥ 3
 * for non-beginners except taper (frequency rule); (4) +1 to the weakest
 * discipline (limiter), respecting caps. Running modality → only carrera.
 */
export function resolveWeeklySessionsByDiscipline(
  input: ResolveVolumeInput,
): DisciplineSessions {
  const tier = tierFromLevel(input.level_n);

  // ── Running modality: all carrera ──
  if (input.modality === "running") {
    const runByPhase = RUN_TABLE[input.distance] ?? RUN_TABLE["10k"]!;
    let run = runByPhase[input.phase];
    if (tier === "beginner") run = Math.max(2, run - 1);
    else if (tier === "elite") run = clamp(run + 1, 0, 7);
    return { natacion: 0, ciclismo: 0, carrera: run };
  }

  // ── Cycling modality: only ciclismo ──
  if (input.modality === "cycling") {
    let cyc = CYCLING_SESSIONS[input.phase];
    if (tier === "beginner") cyc = Math.max(2, cyc - 1);
    else if (tier === "elite") cyc = clamp(cyc + 1, 0, ELITE_CAP.ciclismo);
    return { natacion: 0, ciclismo: cyc, carrera: 0 };
  }

  // ── Swimming modality: only natacion ──
  if (input.modality === "swimming") {
    let swim = SWIMMING_SESSIONS[input.phase];
    if (tier === "beginner") swim = Math.max(2, swim - 1);
    else if (tier === "elite") swim = clamp(swim + 1, 0, ELITE_CAP.natacion);
    return { natacion: swim, ciclismo: 0, carrera: 0 };
  }

  // ── Duathlon modality: ciclismo + carrera (no natacion) ──
  if (input.modality === "duathlon") {
    const d = DUATHLON_SESSIONS[input.phase];
    let cyc = d.ciclismo;
    let run = d.carrera;
    if (tier === "beginner") {
      cyc = Math.max(2, cyc - 1);
      run = Math.max(2, run - 1);
    } else if (tier === "elite") {
      cyc = clamp(cyc + 1, 0, ELITE_CAP.ciclismo);
      run = clamp(run + 1, 0, ELITE_CAP.carrera);
    }
    if (input.weakest_discipline === "ciclismo") cyc = clamp(cyc + 1, 0, ELITE_CAP.ciclismo);
    else if (input.weakest_discipline === "carrera") run = clamp(run + 1, 0, ELITE_CAP.carrera);
    return { natacion: 0, ciclismo: cyc, carrera: run };
  }

  // ── Triathlon ──
  const distKey =
    input.distance === "sprint" ||
    input.distance === "olympic" ||
    input.distance === "70.3" ||
    input.distance === "ironman"
      ? input.distance
      : "olympic"; // custom / non-tri distance → olympic as the neutral default

  const baseRow = TRI_TABLE[distKey][input.phase];
  const out: DisciplineSessions = { ...baseRow };

  // (2) Level scaling.
  if (tier === "beginner") {
    out.natacion = Math.max(2, out.natacion - 1);
    out.ciclismo = Math.max(2, out.ciclismo - 1);
    out.carrera = Math.max(2, out.carrera - 1);
  } else if (tier === "elite") {
    out.natacion = clamp(out.natacion + 1, 0, ELITE_CAP.natacion);
    out.ciclismo = clamp(out.ciclismo + 1, 0, ELITE_CAP.ciclismo);
    out.carrera = clamp(out.carrera + 1, 0, ELITE_CAP.carrera);
  }

  // (3) Swim frequency floor: ≥ 3 for committed athletes except taper.
  if (tier !== "beginner" && input.phase !== "taper") {
    out.natacion = Math.max(out.natacion, 3);
  }

  // (4) Limiter: +1 frequency to the weakest discipline (cap at elite ceiling).
  if (input.weakest_discipline) {
    const d = input.weakest_discipline;
    out[d] = clamp(out[d] + 1, 0, ELITE_CAP[d]);
  }

  return out;
}

export interface ResolveHoursInput {
  modality: Modality;
  distance: EventDistance;
  phase: PlanPhase;
  /**
   * Athlete weekly-hours budget (athletes.weekly_hours_target). This is where the
   * total hours come from — NOT derived from level. If null, falls back by tier.
   */
  weekly_hours: number | null;
  /** Athlete level N (1–10). Only used for the fallback when weekly_hours is null. */
  level_n?: number;
  /** Microcycle load factor (CARGA 1.0, AJUSTE 0.8, IMPACTO 1.1, REC 0.5, RECU 0.4). Default 1. */
  micro_type_factor?: number;
  /**
   * Limitador declarado por el coach (athletes.performance_limiter_*, mapeado
   * a la disciplina del catalogo). "none"/null/ausente = sin sesgo (D-A).
   */
  limiter_discipline?: Discipline | "none" | null;
  /** Niveles por disciplina del atleta (athlete_levels.n), para el gap_normalizado de D-A. */
  levels_by_discipline?: Partial<Record<Discipline, number>> | null;
  /** Escala k del sesgo del limitador (default 0.10; dial limiter_emphasis la mueve 0-0.20 en Fase 5). */
  limiter_k?: number;
}

// ---------------------------------------------------------------------------
// D-A - Sesgo del limitador PROPORCIONAL a la brecha (Fase 2, motor de
// individualizacion). Sustituye cualquier LIMITER_BONUS fijo.
// ---------------------------------------------------------------------------

/** Escala default del sesgo del limitador (k). El dial `limiter_emphasis` la escala 0-0.20 (Fase 5). */
export const DEFAULT_LIMITER_K = 0.10;

export interface LimiterBonusResult {
  /** Puntos porcentuales absolutos a mover: positivo hacia el limitador, suma total = 0. */
  bonus: Record<Discipline, number>;
  /** true si se aplico sesgo (había niveles para >=2 disciplinas incluida la limitante). */
  applied: boolean;
  /** Rationale SIEMPRE con marcador [heuristica] (R4) - nunca [evidencia]. */
  rationale: string;
}

/**
 * Calcula el sesgo de reparto de horas hacia la disciplina limitante,
 * PROPORCIONAL a la brecha de nivel real del atleta (D-A, decision LOCKED
 * `parametros-y-variables.md`):
 *
 *   bonus_pp = k * gap_normalizado
 *
 * donde `gap_normalizado` es la brecha (0..1) entre el nivel de la disciplina
 * limitante y el nivel medio de las otras disciplinas, normalizada por el
 * rango de la escala (1-10 -> rango 9). Si no hay niveles para >=2
 * disciplinas (incluida la limitante), o no hay limitador declarado
 * (`none`/null), el bonus es 0 y el rationale lo indica explicitamente.
 *
 * El bonus se resta de las otras disciplinas en proporcion a su share base,
 * para que la suma de shares seguida sea exactamente la misma (invariante:
 * suma de reparto = 100%).
 *
 * [heuristica] Joyner & Coyle 2008 avala que el limitante es deporte-
 * especifico (VO2max/economia/umbral), pero NO cuantifica ningun %. Este
 * rationale SIEMPRE lleva `[heuristica]`, NUNCA `[evidencia]` (R4 del gate de
 * pre-implementacion) - no existe RCT de % optimo de reasignacion inter-
 * disciplina en triatlon.
 */
export interface GapNormalizadoResult {
  /** Brecha normalizada 0..1 (0 = sin brecha o datos insuficientes). */
  gapNormalizado: number;
  /** false cuando falta el nivel de la disciplina limitante o de las demas (bonus debe ser 0). */
  hasEnoughData: boolean;
}

/**
 * Brecha de nivel normalizada (0..1) entre la disciplina limitante y el
 * promedio de las demas, en la escala 1-10 de athlete_levels.n (rango 9).
 * Extraida de computeLimiterVolumeBonus para que otros sesgos proporcionales
 * a la brecha (Fase 3: limitador -> zona, lib/periodization/zone-emphasis.ts)
 * usen EXACTAMENTE el mismo calculo que el sesgo de volumen (D-A), sin
 * duplicar la formula ni arriesgarse a que diverjan.
 */
export function computeGapNormalizado(
  limiterDiscipline: Discipline | "none" | null | undefined,
  levelsByDiscipline: Partial<Record<Discipline, number>> | null | undefined,
): GapNormalizadoResult {
  if (!limiterDiscipline || limiterDiscipline === "none") {
    return { gapNormalizado: 0, hasEnoughData: false };
  }
  const levels = levelsByDiscipline ?? {};
  const limiterLevel = levels[limiterDiscipline];
  const otherDisciplines = DISCIPLINE_LIST.filter((d) => d !== limiterDiscipline);
  const otherLevels = otherDisciplines
    .map((d) => levels[d])
    .filter((n): n is number => typeof n === "number" && Number.isFinite(n));

  if (typeof limiterLevel !== "number" || !Number.isFinite(limiterLevel) || otherLevels.length === 0) {
    return { gapNormalizado: 0, hasEnoughData: false };
  }

  const otherAvg = otherLevels.reduce((s, n) => s + n, 0) / otherLevels.length;
  // Escala 1-10 (athlete_levels.n) -> rango 9. gap > 0 cuando el limitador va peor.
  const LEVEL_SCALE_RANGE = 9;
  const rawGap = (otherAvg - limiterLevel) / LEVEL_SCALE_RANGE;
  return { gapNormalizado: clamp(rawGap, 0, 1), hasEnoughData: true };
}

/**
 * Increment 2 de los MODOS DE BLOQUE (mesocycles.coach_limiter_discipline,
 * migracion 20260714130000_mesocycle_block_mode.sql): resuelve que disciplina
 * usar como "limitador" para el sesgo de zona de UN mesociclo concreto,
 * dandole precedencia a un `override` por-bloque (el coach eligio priorizar
 * una disciplina para ESTE mesociclo, via el toggle del panel) sobre el
 * `declared` limitador del ATLETA (athletes.performance_limiter_swim/bike/run,
 * resolveDeclaredLimiter en seed-plan-volume-core.ts). Sin override (NULL en
 * BD = "sin prioridad para este bloque"), cae al declarado -- comportamiento
 * identico al de antes de este incremento.
 *
 * Pura: no reimplementa computeGapNormalizado/computeLimiterZoneBias, solo
 * decide QUE disciplina se les pasa. Devuelve siempre `Discipline | "none"`
 * (nunca `null`/`undefined`) para poder pasarse tal cual a esas funciones.
 */
export function resolveEffectiveLimiterDiscipline(
  override: Discipline | null | undefined,
  declared: Discipline | "none" | null | undefined,
): Discipline | "none" {
  if (override) return override;
  return declared && declared !== "none" ? declared : "none";
}

export function computeLimiterVolumeBonus(
  baseShare: DisciplineSessions,
  limiterDiscipline: Discipline | "none" | null | undefined,
  levelsByDiscipline: Partial<Record<Discipline, number>> | null | undefined,
  k: number = DEFAULT_LIMITER_K,
): LimiterBonusResult {
  const zeroBonus: Record<Discipline, number> = { natacion: 0, ciclismo: 0, carrera: 0 };

  if (!limiterDiscipline || limiterDiscipline === "none") {
    return {
      bonus: zeroBonus,
      applied: false,
      rationale:
        "[heuristica] Sin limitador declarado por el coach: bonus de reparto = 0.",
    };
  }

  const { gapNormalizado, hasEnoughData } = computeGapNormalizado(limiterDiscipline, levelsByDiscipline);

  if (!hasEnoughData) {
    return {
      bonus: zeroBonus,
      applied: false,
      rationale:
        `[heuristica] Limitador declarado (${limiterDiscipline}) sin niveles por disciplina suficientes para calcular la brecha: bonus = 0.`,
    };
  }

  if (gapNormalizado <= 0) {
    return {
      bonus: zeroBonus,
      applied: true,
      rationale:
        `[heuristica] Limitador declarado (${limiterDiscipline}) sin brecha real de nivel frente a las demas disciplinas (gap=0): bonus = 0.`,
    };
  }

  const bonusPct = k * gapNormalizado; // fraccion del share del limitador a anadir
  const limiterShare = baseShare[limiterDiscipline];
  const bonusAbs = limiterShare * bonusPct; // puntos porcentuales absolutos a mover

  const otherDisciplines = DISCIPLINE_LIST.filter((d) => d !== limiterDiscipline);
  const otherShareSum = otherDisciplines.reduce((s, d) => s + baseShare[d], 0);
  const bonus: Record<Discipline, number> = { ...zeroBonus };
  bonus[limiterDiscipline] = bonusAbs;
  for (const d of otherDisciplines) {
    // Reparte el descuento proporcionalmente al share de cada disciplina donante.
    const donorShare = otherShareSum > 0 ? baseShare[d] / otherShareSum : 1 / otherDisciplines.length;
    bonus[d] = -bonusAbs * donorShare;
  }

  return {
    bonus,
    applied: true,
    rationale:
      `[heuristica] Sesgo del limitador (${limiterDiscipline}): bonus = k(${k}) * gap_normalizado(${gapNormalizado.toFixed(2)}) = ${(bonusPct * 100).toFixed(1)}pp del share de ${limiterDiscipline}. ` +
      `Joyner & Coyle 2008 avala que el limitante es deporte-especifico; NO cuantifica el %. Direccion heuristica, magnitud de ingenieria.`,
  };
}

/**
 * Resolves the deterministic weekly DURATION (hours) per discipline — the
 * "presupuesto" half of the hours model (vs the frequency resolver above).
 *
 *   horas_disc = weekly_hours × phase_volume[fase] × %tiempo[disc][fase] × micro_factor
 *
 * Total weekly hours come from the athlete's own budget (fallback by tier only
 * when null); phase_volume periodizes the MACRO volume (base ramps, build = peak
 * reference, peak trims, taper ~50%); the time-share table splits across
 * disciplines; the micro load factor scales recovery weeks. Running → all carrera.
 * Returns HOURS (the seeder multiplies by 3600 for planned_duration_s).
 *
 * Doctrine + sources: docs/REPARTO-disciplinas-investigacion.md §1.
 */
export function resolveDisciplineHours(input: ResolveHoursInput): DisciplineHours {
  const factor =
    input.micro_type_factor != null &&
    Number.isFinite(input.micro_type_factor) &&
    input.micro_type_factor > 0
      ? input.micro_type_factor
      : 1;
  // Sin horas objetivo declaradas, el VOLUMEN del atleta es desconocido → el
  // motor asume PRUDENTE (tier principiante), no competitivo: subir volumen a
  // ciegas es lo que puede lesionar. El plan lo AVISA (plan_warnings
  // 'horas_asumidas') y el flujo real debe pedir las horas. (P2 it02: antes
  // asumía 11h/competitive, más que un atleta que declaró 8h.) El nivel sigue
  // modulando sesiones/complejidad; solo el FALLBACK de horas es prudente.
  const weekly =
    input.weekly_hours != null &&
    Number.isFinite(input.weekly_hours) &&
    input.weekly_hours > 0
      ? input.weekly_hours
      // Por `fallbackWeeklyHours` y NO por la tabla a pelo: era el SEGUNDO
      // acceso directo a `FALLBACK_WEEKLY_HOURS[modalidad]`, con el mismo
      // TypeError esperando dentro. Un solo camino al presupuesto asumido.
      : fallbackWeeklyHours(input.modality);
  // Macro phase periodization: base ramps, build = peak reference, taper ~50%.
  const scaled = weekly * factor * phaseVolumeFactor(input.phase);

  const share = timeShareFor(input.modality, input.distance, input.phase);

  // Monodeporte y duatlón: el reparto es fijo, sin limitador (no hay tres
  // disciplinas entre las que mover tiempo).
  if (input.modality !== "triathlon" && SHARE_FIJO_POR_MODALIDAD[input.modality]) {
    return {
      natacion: round2(scaled * share.natacion),
      ciclismo: round2(scaled * share.ciclismo),
      carrera: round2(scaled * share.carrera),
    };
  }

  // D-A: sesgo del limitador proporcional a la brecha, aplicado solo cuando
  // hay reparto real entre 3 disciplinas (triatlon). El bonus se recalcula
  // por fase (el share base cambia por fase), pero el gap_normalizado y el
  // rationale son estables para el atleta. Ver computeLimiterVolumeBonus.
  const { bonus } = computeLimiterVolumeBonus(
    share,
    input.limiter_discipline,
    input.levels_by_discipline,
    input.limiter_k,
  );
  const shareWithBonus = {
    natacion: share.natacion + bonus.natacion,
    ciclismo: share.ciclismo + bonus.ciclismo,
    carrera: share.carrera + bonus.carrera,
  };

  return {
    natacion: round2(scaled * Math.max(0, shareWithBonus.natacion)),
    ciclismo: round2(scaled * Math.max(0, shareWithBonus.ciclismo)),
    carrera: round2(scaled * Math.max(0, shareWithBonus.carrera)),
  };
}

// ───────────────────────────────────────────────────────────────────────────
// LONG-SESSION (sesión firma) peak-duration model — el rodaje / salida larga.
// ───────────────────────────────────────────────────────────────────────────
//
// PROBLEMA (veredicto de realismo it13, docs/specs/prueba-realismo-planificador.md):
// la duración de la sesión LARGA salía del bloque de catálogo, indexado al NIVEL
// del atleta (carrera N6 = 104 min, bici N6 = 208 min) y NO a la distancia del
// objetivo → un maratoniano con un rodaje largo tope de 1h37 planos las 16
// semanas, un Ironman que nunca rueda >3h28. El motor escalaba TSS/intensidad con
// la distancia, pero NO la DURACIÓN de la sesión firma. El "Ciclismo largo N6"
// (208 min) servía igual para un olímpico (perfecto) que para un IM (corto).
//
// DOCTRINA de entrenador: el largo es la sesión que DEBE escalar con la CARRERA,
// no con el nivel (el nivel gobierna frecuencia/complejidad, no la duración firma).
// Arranca moderado, PROGRESA hacia un PICO realista por distancia construido en
// base/específico, se recorta algo en pico (baja volumen al subir intensidad) y
// cae en descarga/taper. Nunca revienta el presupuesto de horas: el largo es una
// TAJADA de las horas semanales de la disciplina, así que se capa para dejar hueco
// a las demás sesiones.
//
//   long_s = pico[distancia][disciplina] × progresión(fase, rampa) ∈ (0, pico]
//            capado por el presupuesto semanal de la disciplina.
//
// [heuristica] Los MINUTOS pico exactos son criterio de entrenador (ninguna RCT
// los fija); la DIRECCIÓN (el pico del largo escala con la distancia) es doctrina
// nuclear del fondo: rodaje largo de maratón ~2.5-3h, salida larga de IM ~5-6h,
// largos de 70.3 ~3.5h/1.75h, de olímpico/sprint ~1-2h. Monótonos con la distancia.

/** Pico del largo (MINUTOS) por distancia de triatlón × disciplina. Monótono con la distancia. */
const TRI_LONG_PEAK_MIN: Record<"sprint" | "olympic" | "70.3" | "ironman", DisciplineSessions> = {
  sprint:  { natacion: 40, ciclismo: 75,  carrera: 55 },
  olympic: { natacion: 50, ciclismo: 120, carrera: 80 },
  "70.3":  { natacion: 65, ciclismo: 210, carrera: 105 },
  ironman: { natacion: 80, ciclismo: 330, carrera: 150 },
};

/** Pico del rodaje largo (MINUTOS) para carrera pura, por distancia. Monótono. */
const RUN_LONG_PEAK_MIN: Record<string, number> = {
  "5k": 60,
  "10k": 75,
  half_marathon: 110,
  marathon: 165,
  ultra: 210,
};

/** Pico de la salida larga (MINUTOS) para ciclismo puro (gran fondo / custom). */
const CYCLING_LONG_PEAK_MIN = 300;
/** Pico del nado largo continuo (MINUTOS) para natación pura. */
const SWIMMING_LONG_PEAK_MIN = 75;

/**
 * Fracción del PICO por fase: el largo arranca moderado (base), alcanza el pico
 * en específico, se recorta algo en pico (se baja volumen al subir intensidad) y
 * cae en descarga/taper. El PICO de la tabla es el techo ABSOLUTO (clamp ≤ 1.0),
 * así que la rampa intra-bloque (micro_type_factor) nunca lo rebasa.
 * [heuristica] Forma de entrenador; magnitudes de ingeniería.
 */
const LONG_PHASE_FRACTION: Record<PlanPhase, number> = {
  base: 0.72,
  build: 0.92,
  peak: 0.85,
  taper: 0.5,
  maintenance: 0.6,
  transition: 0.4,
};

/** Suelo de la progresión (una semana REC de base no baja de esto × pico). */
const LONG_MIN_FRACTION = 0.5;
/** Techo del largo como fracción de las horas semanales de la disciplina. */
const LONG_MAX_WEEKLY_SHARE = 0.6;
/** Minutos reservados para CADA sesión no-larga al capar el largo por presupuesto. */
const LONG_OTHER_SESSION_MIN = 40;

export interface LongSessionInput {
  modality: Modality;
  distance: EventDistance;
  /** Disciplina cuyo largo se dimensiona. */
  discipline: Discipline;
  phase: PlanPhase;
  /**
   * Horas semanales presupuestadas para ESTA disciplina esta semana (de
   * resolveDisciplineHours). Capa el largo para no reventar el presupuesto ni
   * dejar sin hueco a las demás sesiones. Ausente/null → sin cap por presupuesto
   * (solo progresión × pico).
   */
  weekly_discipline_hours?: number | null;
  /** Sesiones semanales de la disciplina (reserva hueco para las no-largas). Default 3. */
  weekly_sessions?: number | null;
  /** Factor de rampa intra-bloque (WeekPlan.hoursFactor: rampa de rampa-del-ciclo.ts, +4 % por semana de carga con la suya, → REC de factor-de-descarga.ts, 0.70 en un 3+1). Default 1. */
  micro_type_factor?: number | null;
}

/** Pico del largo (minutos) para (modalidad, distancia, disciplina). 0 si esa disciplina no tiene largo en ese evento. */
function longPeakMinutes(modality: Modality, distance: EventDistance, discipline: Discipline): number {
  if (modality === "running") {
    return discipline === "carrera" ? (RUN_LONG_PEAK_MIN[distance] ?? RUN_LONG_PEAK_MIN["10k"]!) : 0;
  }
  if (modality === "cycling") return discipline === "ciclismo" ? CYCLING_LONG_PEAK_MIN : 0;
  if (modality === "swimming") return discipline === "natacion" ? SWIMMING_LONG_PEAK_MIN : 0;
  // Duatlón no nada: sin largo de natación (aunque comparta la tabla de triatlón).
  if (modality === "duathlon" && discipline === "natacion") return 0;
  // triatlón / duatlón: por disciplina desde la tabla de triatlón.
  const distKey =
    distance === "sprint" || distance === "olympic" || distance === "70.3" || distance === "ironman"
      ? distance
      : "olympic"; // custom / no-tri → olímpico como neutro (igual que el resto del módulo)
  return TRI_LONG_PEAK_MIN[distKey][discipline] ?? 0;
}

/**
 * Duración objetivo (SEGUNDOS) del largo de una disciplina para una semana — la
 * "sesión firma" que escala con la CARRERA, no con el nivel. Progresa hacia el
 * pico por distancia (fase × rampa intra-bloque, con el pico como techo) y se
 * capa por el presupuesto semanal de la disciplina (nunca > LONG_MAX_WEEKLY_SHARE
 * de sus horas ni deja sin hueco a las demás sesiones). Devuelve 0 si la
 * disciplina no tiene largo en ese evento (natación en duatlón, o disciplinas no
 * entrenadas en mono-deporte).
 *
 * FUENTE ÚNICA del motor: el sembrador de volumen (seed-plan-volume-core.ts) y la
 * capa de asignación de catálogo comparten esta función, de modo que el largo
 * PRESCRITO y el ASIGNADO no diverjan. Pura y determinista → testeable directa.
 */
/**
 * Minutos del largo SIN el cap de presupuesto: pico de la distancia × fracción
 * de fase × rampa intra-bloque (con el pico como techo). 0 si la disciplina no
 * tiene largo en ese evento. Lo comparten `resolveLongSessionDuration` (que
 * luego lo capa por las horas de la semana) y `resolveLongSessionCeiling`.
 */
function longProgressionMinutes(input: LongSessionInput): number {
  const peakMin = longPeakMinutes(input.modality, input.distance, input.discipline);
  if (peakMin <= 0) return 0;

  const microFactor =
    input.micro_type_factor != null && Number.isFinite(input.micro_type_factor) && input.micro_type_factor > 0
      ? clamp(input.micro_type_factor, 0.4, 1.25)
      : 1;
  const phaseFrac = LONG_PHASE_FRACTION[input.phase] ?? 0.8;
  // Progresión hacia el pico: fase × rampa intra-bloque, con el pico de la tabla
  // como techo absoluto (nunca se rebasa el largo realista de la distancia).
  const fraction = clamp(phaseFrac * microFactor, LONG_MIN_FRACTION, 1.0);
  return peakMin * fraction;
}

/** Redondeo de entrenador del largo (bici/carrera); natación, al minuto. */
function roundLongSeconds(discipline: Discipline, minutes: number): number {
  if (discipline === "ciclismo" || discipline === "carrera") {
    return roundCoachSessionMinutes(Math.max(0, minutes)) * 60;
  }
  return Math.max(0, Math.round(minutes)) * 60;
}

/**
 * TECHO del largo (SEGUNDOS) de una semana: lo que mediría por la DISTANCIA y
 * la progresión, SIN recortarlo por las horas de la semana. Es el máximo hasta
 * el que el reparto del presupuesto entre las sesiones de la semana
 * (`duracion-al-presupuesto.ts`) puede ALARGAR el largo cuando las demás
 * sesiones no se comen las horas que el cap de `resolveLongSessionDuration` les
 * reservó: nunca por encima del largo realista de la distancia.
 */
export function resolveLongSessionCeiling(input: LongSessionInput): number {
  const longMin = longProgressionMinutes(input);
  if (longMin <= 0) return 0;
  return roundLongSeconds(input.discipline, longMin);
}

export function resolveLongSessionDuration(input: LongSessionInput): number {
  let longMin = longProgressionMinutes(input);
  if (longMin <= 0) return 0;

  // Cap por PRESUPUESTO: el largo es una tajada de las horas semanales de la
  // disciplina. No se come más de LONG_MAX_WEEKLY_SHARE de ellas ni deja a las
  // otras sesiones sin un mínimo — así un IM en pocas horas hace un largo más
  // corto (correcto) en vez de reventar el presupuesto.
  //
  // SUELO DEL CAP: la tajada que le tocaría con un reparto A PARTES IGUALES
  // (horas ÷ sesiones, sin pasar de LONG_MAX_WEEKLY_SHARE). Sin él, con pocas
  // horas y varias sesiones la reserva de LONG_OTHER_SESSION_MIN por sesión se
  // comía el presupuesto entero: 92' de carrera en 3 sesiones dejaban el
  // «largo» en 10' (92 − 2×40 = 12 → 10), MÁS CORTO que cualquier otra sesión
  // de la semana — y con 75' en 3 sesiones, en 0: sin largo. Un largo nunca es
  // más corto que la sesión media de su semana (barrido funcional 13-oct,
  // `foto-fill-horas-calendario.test.ts`).
  const weeklyH = input.weekly_discipline_hours;
  let capMin: number | null = null;
  if (weeklyH != null && Number.isFinite(weeklyH) && weeklyH > 0) {
    const weeklyMin = weeklyH * 60;
    const sessions =
      input.weekly_sessions != null && Number.isFinite(input.weekly_sessions) && input.weekly_sessions > 0
        ? Math.floor(input.weekly_sessions)
        : 3;
    const reserveOthers = Math.max(0, sessions - 1) * LONG_OTHER_SESSION_MIN;
    const byBudget = weeklyMin - reserveOthers;
    const byShare = weeklyMin * LONG_MAX_WEEKLY_SHARE;
    const equalShare = Math.min(weeklyMin / sessions, byShare);
    capMin = Math.max(0, Math.min(byBudget, byShare), equalShare);
    longMin = Math.min(longMin, capMin);
  }

  // REDONDEO DE ENTRENADOR (bici/carrera): el largo es un dato de SESIÓN que el
  // coach lee tal cual, y "pico × fracción de fase" produce minutos crudos que
  // ningún entrenador prescribe (330' × 0,92 = 303,6' → "304'"). Se redondea al
  // múltiplo de entrenador más cercano (bandas 5'/10'/15' — política y valores
  // de doctrina en lib/workouts/coach-duration.ts): 303,6' → 300'. Petición
  // textual del coach (2026-08-03): "valores más enteros como 150". Natación
  // conserva el minuto entero de siempre: su redondeo propio es a PISCINA
  // (metros, en el generador de contenido — commit 022bcad) y no se toca aquí.
  if (input.discipline === "ciclismo" || input.discipline === "carrera") {
    let roundedMin = roundCoachSessionMinutes(Math.max(0, longMin));
    // El redondeo al alza no puede REVENTAR el cap de presupuesto que se acaba
    // de imponer (la reserva de las demás sesiones es un techo duro): si lo
    // supera, se cae al múltiplo de entrenador POR DEBAJO del cap.
    if (capMin != null && roundedMin > capMin) roundedMin = floorCoachSessionMinutes(capMin);
    return roundedMin * 60;
  }
  return Math.max(0, Math.round(longMin)) * 60;
}

/**
 * Maps a training_phases code (Spanish) to the plan phase used by the table.
 *   base → base · especifico → build · pico → peak · descarga → taper ·
 *   mantenimiento → maintenance · transicion → transition · (anything else → base)
 */
export function planPhaseFromTrainingPhaseCode(code: string | null | undefined): PlanPhase {
  if (!code) return "base";
  const c = code.toLowerCase();
  if (c.includes("especif") || c.includes("build")) return "build";
  if (c.includes("pico") || c.includes("peak")) return "peak";
  if (c.includes("descarga") || c.includes("taper") || c.includes("afil")) return "taper";
  if (c.includes("mantenim") || c.includes("maintenance")) return "maintenance";
  if (c.includes("transic") || c.includes("transition")) return "transition";
  return "base";
}

/** Maps athlete_goal_events.distance + modality to whether it's a running event. */
export function isRunningDistance(distance: EventDistance): boolean {
  return (
    distance === "5k" ||
    distance === "10k" ||
    distance === "half_marathon" ||
    distance === "marathon" ||
    distance === "ultra"
  );
}
