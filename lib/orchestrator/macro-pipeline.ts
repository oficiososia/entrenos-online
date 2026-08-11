/**
 * macro-pipeline.ts — runMacroPipeline (Task B, D4.3)
 *
 * 8-step deterministic pipeline for generating a macro plan proposal:
 *   1. Fetch athlete + methodology
 *   2. Validate date range + goal events
 *   3. computeTssInverse
 *   4. Distribute mesocycles (delegates to proposeMesocycleStructure)
 *   5. computePeakWeeks per mesocycle
 *   6. LLM rationale (text only)
 *   7. scorePlanQuality — quality gate
 *   8. INSERT ai_plan_proposals (pending) — NO DB write of mesocycles
 *
 * Mesocycles are materialized only when the coach accepts the proposal
 * via acceptAiProposal (which calls orchestrate_macro_materialize RPC).
 *
 * Throws: OrchestrateError({ httpStatus, code, detail, extra })
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { MacroInput, MacroOutput } from "./types";
import { OrchestrateError } from "./db-helpers";
import { resolveAthleteCtl } from "./resolve-athlete-ctl";
import { resolveLevelN } from "./resolve-athlete-context";
import { deriveCtlObjetivo, type RampDiscipline } from "@/lib/planning/ctl-objetivo";
import { computeTssInverse } from "@/lib/planning/tss-inverse";
import { computePeakWeeks } from "@/lib/planning/peak-weeks";
import type { LoadingPattern, WeekSlot } from "@/lib/planning/peak-weeks";
import {
  scorePlanQuality,
} from "@/lib/planning/plan-quality-score";
import type { ProposedAssignment } from "@/lib/planning/plan-quality-score";
import {
  taperWeeksForEvent,
  type EventDistance,
  type EventPriority,
} from "@/lib/planning/event-windows";
import { callOrchestrateLLM } from "@/lib/orchestrator/llm-caller";
import {
  buildSystemPrompt as buildMacroSystem,
  buildUserPrompt as buildMacroUser,
  MacroRationaleSchema,
} from "@/lib/orchestrator/prompts/macro";
import {
  proposeMesocycleStructure,
} from "@/lib/methodologies/propose-structure";
import type { MethodologyCode } from "@/lib/methodologies/queries";
import { getPhaseDirective } from "@/lib/periodization/phase-directive";

// Inline list of valid methodology codes to avoid importing the server-only
// queries module (which carries "server-only" and React cache).
const VALID_METHODOLOGY_CODES: readonly string[] = [
  "polarized_80_20",
  "threshold_sweet_spot",
  "pyramidal",
  "friel",
  "block_issurin",
  "linear_matveyev",
];

// ---------------------------------------------------------------------------
// Internal resolved input shape — all fields required after DB derivation
// ---------------------------------------------------------------------------

export interface MacroInputResolved {
  mode: "macro";
  athlete_id: string;
  /** The existing periodization this macro plan targets. Always set when resolved from DB. */
  periodization_id: string;
  periodization_name: string;
  start_date: string;
  end_date: string;
  ctl_actual: number;
  ctl_objetivo: number;
  goal_events: Array<{
    id: string;
    event_date: string;
    priority: "A" | "B" | "C";
    distance: EventDistance;
  }>;
  methodology_id?: string;
  methodology_description?: string;
  methodology_overrides?: string;
  /**
   * Free-text note from the coach (periodizations.notes).
   * Injected into the LLM prompt so the AI rationale considers it.
   */
  coach_note?: string;
  quality_threshold: number;
  escalation_threshold?: number;
  /**
   * True when ctl_objetivo was inferred (ctl_actual * 1.15) rather than explicitly
   * provided by the caller. Used to emit a warning in the pipeline output.
   */
  ctl_objetivo_inferred?: boolean;
}

// ---------------------------------------------------------------------------
// Sport → distance mapping for athlete_goal_events
// ---------------------------------------------------------------------------

const SPORT_TO_DISTANCE_MAP: Record<string, EventDistance> = {
  triathlon: "70.3",
  run: "marathon",
  bike: "custom",
  swim: "custom",
  duathlon: "custom",
  other: "custom",
};

function sportToDistance(sport: string | null): EventDistance {
  if (!sport) return "custom";
  return SPORT_TO_DISTANCE_MAP[sport] ?? "custom";
}

// ---------------------------------------------------------------------------
// resolveMacroInputFromDb — derives all required fields from periodization_id
// ---------------------------------------------------------------------------

/**
 * Given a `periodization_id` and `athlete_id`, fetches from the DB:
 *  - periodization (name, start_date, end_date, methodology_id)
 *  - athlete (coach_id for ownership check, current_ctl)
 *  - athlete_goal_events (all events for the athlete in the plan window)
 *
 * Throws OrchestrateError on:
 *  - 404 if periodization not found
 *  - 403 if coach does not own the athlete
 *  - 422 if no goal events exist for this athlete
 */
export async function resolveMacroInputFromDb(
  supabase: SupabaseClient,
  periodizationId: string,
  athleteId: string,
  coachId: string,
  overrides: {
    ctl_actual?: number;
    ctl_objetivo?: number;
    quality_threshold: number;
    escalation_threshold?: number;
    methodology_description?: string;
    methodology_overrides?: string;
  },
): Promise<MacroInputResolved> {
  // Fetch periodization with joined athlete and methodology
  const { data: periodizationData, error: periodizationError } = await supabase
    .from("periodizations")
    .select(
      "id, name, start_date, end_date, notes, methodology_id, athlete_id, athletes(id, coach_id, current_ctl)",
    )
    .eq("id", periodizationId)
    .maybeSingle();

  if (periodizationError || !periodizationData) {
    throw new OrchestrateError(
      404,
      "PeriodizationNotFound",
      `Periodization ${periodizationId} not found`,
    );
  }

  const perio = periodizationData as unknown as {
    id: string;
    name: string;
    start_date: string;
    end_date: string;
    notes: string | null;
    methodology_id: string | null;
    athlete_id: string;
    athletes: { id: string; coach_id: string; current_ctl: number | null } | null;
  };

  // Ownership: verify the periodization belongs to an athlete owned by this coach
  const athleteFromPeriodization = perio.athletes;
  if (!athleteFromPeriodization) {
    throw new OrchestrateError(
      404,
      "AthleteNotFound",
      "Athlete not found for this periodization",
    );
  }

  // Verify the athlete_id matches what the client sent
  if (perio.athlete_id !== athleteId) {
    throw new OrchestrateError(
      403,
      "Forbidden",
      "athlete_id does not match this periodization",
    );
  }

  if (athleteFromPeriodization.coach_id !== coachId) {
    throw new OrchestrateError(
      403,
      "Forbidden",
      "Coach does not own this periodization",
    );
  }

  // Derive CTL values - compute on-demand if not cached in the DB.
  const ctlActual = overrides.ctl_actual !== undefined && overrides.ctl_actual !== null
    ? overrides.ctl_actual
    : await resolveAthleteCtl(supabase, athleteId, athleteFromPeriodization.current_ctl ?? null);

  // Fetch athlete's goal events.
  // Strategy: prefer events linked via periodization_id (the unified source of
  // truth after Phase A migration). If none exist, fall back to date-range scan
  // so that pre-migration plans (or manually created events) still work.
  type GoalEventRow = {
    id: string;
    event_date: string;
    priority: string;
    sport: string | null;
    distance: string | null;
    target_ctl: number | null;
  };

  let eventsData: GoalEventRow[] = [];

  {
    const { data: byPeriodization, error: byPeriodizationError } = await supabase
      .from("athlete_goal_events")
      .select("id, event_date, priority, sport, distance, target_ctl")
      .eq("periodization_id", periodizationId)
      .order("event_date", { ascending: true });

    if (byPeriodizationError) {
      throw new OrchestrateError(
        500,
        "DbError",
        `Failed to fetch goal events by periodization_id: ${byPeriodizationError.message}`,
      );
    }

    if (byPeriodization && byPeriodization.length > 0) {
      eventsData = byPeriodization as unknown as GoalEventRow[];
    } else {
      // Fallback: scan by date range (pre-migration or standalone events)
      const { data: byDateRange, error: byDateRangeError } = await supabase
        .from("athlete_goal_events")
        .select("id, event_date, priority, sport, distance, target_ctl")
        .eq("athlete_id", athleteId)
        .gte("event_date", perio.start_date)
        .lte("event_date", perio.end_date)
        .order("event_date", { ascending: true });

      if (byDateRangeError) {
        throw new OrchestrateError(
          500,
          "DbError",
          `Failed to fetch goal events: ${byDateRangeError.message}`,
        );
      }

      eventsData = (byDateRange ?? []) as unknown as GoalEventRow[];
    }
  }

  if (eventsData.length === 0) {
    throw new OrchestrateError(
      422,
      "NoGoalEvents",
      "La periodización no tiene eventos objetivo en su rango de fechas. Añade al menos uno antes de generar el plan.",
    );
  }

  const VALID_EVENT_DISTANCES = new Set<string>([
    "sprint", "olympic", "70.3", "ironman",
    "half_marathon", "marathon", "5k", "10k", "ultra", "custom",
  ]);

  const goalEvents = (eventsData as Array<{
    id: string;
    event_date: string;
    priority: string;
    sport: string | null;
    distance: string | null;
    target_ctl: number | null;
  }>).map((ev) => ({
    id: ev.id,
    event_date: ev.event_date,
    priority: (ev.priority === "A" || ev.priority === "B" || ev.priority === "C"
      ? ev.priority
      : "C") as "A" | "B" | "C",
    // Use the stored distance if valid, otherwise fall back to sport-based approximation
    // (backward compat for rows that existed before the distance column was added).
    distance: (ev.distance && VALID_EVENT_DISTANCES.has(ev.distance)
      ? ev.distance
      : sportToDistance(ev.sport)) as EventDistance,
  }));

  // ctl_objetivo (D-B, `parametros-y-variables.md`): rampa individual con cap
  // hibrido. Prioridad: (1) override explicito del caller; (2) target_ctl del
  // evento de prioridad A vinculado (athlete_goal_events.target_ctl, F1),
  // clampeado por computeRampRate a lo alcanzable con seguridad en las
  // semanas restantes del plan; (3) fallback conservador +10% (FALLBACK_RAMP_GAIN)
  // cuando no hay target_ctl. Sustituye el `ctl_actual * 1.15` fijo previo.
  const ctlObjetivoProvided = overrides.ctl_objetivo != null;
  let ctlObjetivo: number;
  if (ctlObjetivoProvided) {
    ctlObjetivo = overrides.ctl_objetivo!;
  } else {
    const priorityAEvent = (eventsData as GoalEventRow[]).find((ev) => ev.priority === "A");
    const targetCtlFromEvent = priorityAEvent?.target_ctl ?? null;
    const rampDiscipline: RampDiscipline =
      priorityAEvent?.sport === "run" ? "running" : "triathlon";
    const weeksTotal = Math.max(
      1,
      Math.round(
        (new Date(perio.end_date + "T00:00:00Z").getTime() -
          new Date(perio.start_date + "T00:00:00Z").getTime()) /
          (7 * 24 * 60 * 60 * 1000),
      ),
    );
    ctlObjetivo = deriveCtlObjetivo(ctlActual, targetCtlFromEvent, weeksTotal, rampDiscipline);
  }

  return {
    mode: "macro",
    athlete_id: athleteId,
    periodization_id: periodizationId,
    periodization_name: perio.name,
    start_date: perio.start_date,
    end_date: perio.end_date,
    ctl_actual: ctlActual,
    ctl_objetivo: ctlObjetivo,
    ctl_objetivo_inferred: !ctlObjetivoProvided,
    goal_events: goalEvents,
    methodology_id: perio.methodology_id ?? undefined,
    methodology_description: overrides.methodology_description,
    methodology_overrides: overrides.methodology_overrides,
    coach_note: perio.notes ?? undefined,
    quality_threshold: overrides.quality_threshold,
    escalation_threshold: overrides.escalation_threshold,
  };
}

// ---------------------------------------------------------------------------
// Internal types
// ---------------------------------------------------------------------------

interface AthleteRow {
  id: string;
  coach_id: string;
  birthdate: string | null;
  weekly_hours_target: number | null;
}

interface MethodologyRow {
  id: string;
  code: string | null;
  name: string;
  /** Populated after fetching from methodology_zone_templates (not a DB column). */
  zone_target_distribution: Record<string, number> | null;
}

interface MesocyclePlan {
  phase_id: number;
  phase_label: string;
  loading_pattern: LoadingPattern;
  start_date: string;
  end_date: string;
  order_index: number;
  duration_weeks: number;
  /**
   * Per-week intensity overrides for taper weeks.
   * Key = 1-based week number, value = intensity_multiplier (0-1).
   * Absent weeks use the default from computePeakWeeks.
   */
  taper_week_overrides?: Record<number, number>;
  /**
   * Estrategia de taper de la metodología activa (informativa), p.ej.
   * "volume_down_intensity_hold". Solo se rellena en el mesociclo de taper
   * cuando la metodología la aporta. No afecta al cálculo numérico.
   */
  taper_strategy?: string | null;
}

/**
 * Parámetros de taper de la metodología activa, leídos de la fase de
 * afilamiento (phase_code "descarga") de methodology_phase_guidance.
 *   - volume_reduction: fracción 0-1 = deload_volume_reduction_pct / 100.
 *   - strategy: taper_strategy (informativa).
 * Función pura: el orquestador resuelve estos valores desde la DB y los inyecta.
 */
interface MethodologyTaperParams {
  volume_reduction?: number | null;
  strategy?: string | null;
}

interface GoalEventForDistrib {
  event_date: string;
  priority: EventPriority;
  distance: EventDistance;
}

// ---------------------------------------------------------------------------
// Date helpers
// ---------------------------------------------------------------------------

const MS_PER_DAY = 86_400_000;

function parseISO(iso: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) throw new Error(`Invalid date: ${iso}`);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function daysBetween(a: string, b: string): number {
  return Math.round((parseISO(b) - parseISO(a)) / MS_PER_DAY);
}

function addDays(iso: string, days: number): string {
  const ms = parseISO(iso) + days * MS_PER_DAY;
  const d = new Date(ms);
  const yyyy = d.getUTCFullYear().toString().padStart(4, "0");
  const mm = (d.getUTCMonth() + 1).toString().padStart(2, "0");
  const dd = d.getUTCDate().toString().padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

// ---------------------------------------------------------------------------
// Phase fallback map
// ---------------------------------------------------------------------------

const PHASE_FALLBACK: Record<string, number> = {
  base: 1,
  build: 2,
  peak: 3,
  race: 4,
  transition: 5,
  maintenance: 6,
  // "taper" uses peak phase_id (same as before)
  taper: 3,
};

async function fetchPhaseMap(
  supabase: SupabaseClient,
): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  try {
    // training_phases uses "code" column (not "label") per the DB schema.
    // The DB stores Spanish codes (base, especifico, pico, descarga, transicion,
    // mantenimiento). After loading them, we add English aliases so that
    // phaseIdFromLabel("maintenance", map) resolves correctly without relying
    // solely on PHASE_FALLBACK.
    const { data } = await supabase
      .from("training_phases")
      .select("id, code");
    if (data) {
      for (const row of data as Array<{ id: number; code: string }>) {
        map.set(row.code, row.id);
      }
      // Map Spanish DB codes → English labels used internally.
      // "taper" borrows pico's id (peak/taper share the same phase_id = 3).
      const SPANISH_TO_ENGLISH: Record<string, string[]> = {
        base: ["base"],
        especifico: ["build"],
        pico: ["peak", "taper"],
        descarga: ["race"],
        transicion: ["transition"],
        mantenimiento: ["maintenance"],
      };
      for (const [spanishCode, englishLabels] of Object.entries(SPANISH_TO_ENGLISH)) {
        const id = map.get(spanishCode);
        if (id !== undefined) {
          for (const eng of englishLabels) {
            if (!map.has(eng)) map.set(eng, id);
          }
        }
      }
    }
  } catch {
    // non-fatal: fall back to hardcoded map
  }
  if (map.size === 0) {
    for (const [label, id] of Object.entries(PHASE_FALLBACK)) {
      map.set(label, id);
    }
  }
  return map;
}

function phaseIdFromLabel(
  label: string,
  phaseMap: Map<string, number>,
): number {
  return phaseMap.get(label) ?? PHASE_FALLBACK[label] ?? 1;
}

// ---------------------------------------------------------------------------
// Exported for testing
// ---------------------------------------------------------------------------

export type { MesocyclePlan, GoalEventForDistrib };

// ---------------------------------------------------------------------------
// Taper helpers
// ---------------------------------------------------------------------------

/**
 * Progressive taper VOLUME multipliers (aplican sobre el TSS/volumen semanal
 * de la semana de taper, NUNCA sobre la intensidad de sesion - ver nota mas
 * abajo). El nombre historico "TAPER_INTENSITY" es enganoso: el campo que
 * modula es `intensity_multiplier` de `computePeakWeeks`, pero ese campo en
 * realidad escala target_tss (VOLUMEN), no la intensidad real de la sesion.
 *
 * Applied to the last N weeks before a priority-A event when we inject a
 * dedicated taper mesocycle. El número de semanas lo decide `taperWeeksForEvent`
 * (lib/planning/event-windows.ts), fuente única del proyecto — NO
 * `ceil(taper_days / 7)`, que topaba en 2 y dejaba el escalón de 3 semanas
 * inalcanzable.
 *
 * Three-week taper: [0.60, 0.55, 0.50]  (oldest -> most-recent)
 * Two-week taper:   [0.60, 0.50]
 * One-week taper:   [0.50]
 *
 * D-C / R1 (gate pre-implementacion, `pre-implementacion-gate.md`): reducir
 * SOLO volumen 41-60% respecto al pico (1.0), manteniendo intensidad 0.95-1.0
 * en TODAS las metodologias (0.95-1.0 no se modela aqui porque este array es
 * puramente de volumen; la intensidad de sesion no se toca en taper).
 *
 * CONSTANTE (Alta): Bosquet 2007 (meta-analisis n=27) / Mujika & Padilla 2003
 * establecen que la reduccion de volumen optima en taper es 41-60% respecto
 * al pico, manteniendo intensidad y frecuencia sin alterar. R2: la cita de
 * "mantener intensidad" es de Bosquet 2007 / Mujika & Padilla 2003 - NUNCA de
 * Stoggl & Sperlich 2014 (ese paper es de distribucion de intensidad/TID, no
 * de taper; citarlo aqui seria cita fuera de alcance).
 *
 * Cada escalon debe quedar dentro de 0.40-0.59 (reduccion 41-60%) para caer
 * en la franja optima; NINGUN escalon puede superar 0.60 (reduccion < 41%,
 * fuera de banda). Los valores exactos son DEFAULT-AJUSTABLE (confianza
 * Baja-Media para los % exactos por escalon): se eligen con descenso
 * progresivo (no escalon) y ultimo valor 0.50 (50% de reduccion = centro de
 * la franja optima). La FORMA decreciente es INVARIANTE (Bosquet 2007;
 * Mujika-Padilla 2003; Wang 2023: progresivo > escalon).
 *
 * Historial: los valores previos [0.6, 0.4, 0.3] / [0.5, 0.3] / [0.4] daban
 * una reduccion del 70% en el ultimo escalon (>60%, fuera de la franja
 * optima). El valor previo [0.65, 0.55, 0.50] tenia el PRIMER escalon en
 * 0.65 (reduccion 35%, < 41%, tambien fuera de banda) - corregido a 0.60.
 */
const TAPER_INTENSITY: Record<number, number[]> = {
  3: [0.60, 0.55, 0.50],
  2: [0.60, 0.50],
  1: [0.50],
};

function taperMultipliersForWeeks(nWeeks: number): number[] {
  if (nWeeks >= 3) return TAPER_INTENSITY[3]!;
  if (nWeeks === 2) return TAPER_INTENSITY[2]!;
  return TAPER_INTENSITY[1]!;
}

// ---------------------------------------------------------------------------
// Loading pattern per meta-phase
// ---------------------------------------------------------------------------

const LOADING_PATTERN_BY_META: Record<string, LoadingPattern> = {
  base: "4+1",
  build: "3+1",
  peak: "2+1",
  race: "2+1",
  taper: "2+1",
  // Offseason: low-stress patterns. Maintenance keeps some structure;
  // transition is deliberately unstructured (custom / athlete-driven).
  maintenance: "3+1",
  transition: "custom",
};

// ---------------------------------------------------------------------------
// A2 — Guardarrail global de deload (MAX_CONSECUTIVE_LOAD_WEEKS)
// ---------------------------------------------------------------------------

/**
 * Numero maximo de semanas consecutivas de CARGA/IMPACTO (no-REC) permitidas
 * sin una semana de recuperacion, contando A TRAVES de fronteras de mesociclo.
 *
 * DEFAULT-AJUSTABLE (confianza Baja): Bell 2023 avala la existencia del deload;
 * la cadencia exacta (3:1 vs 2:1) no tiene RCT comparativo en triatlon. El
 * umbral 5 se fija como limite conservador (no el de FAIL, que es 7): se
 * redondea cada mesociclo para que termine en semana REC, garantizando que la
 * racha cruzando fronteras nunca exceda 5 semanas de CARGA seguidas.
 *
 * Por que 5: con patrones 4+1 (5-sem/ciclo) y 3+1 (4-sem/ciclo), redondear
 * a multiplos del ciclo hace que el maximo teorico de la racha al cruzar
 * fronteras sea tail_of_meso_N + head_of_meso_N+1. Si ambos terminan/empiezan
 * en REC la racha cruzada es 0+0=0. Si el siguiente meso tiene patron 3+1 la
 * racha maxima dentro de un ciclo es 3 (CCI). Con base 4+1 finalizado en REC
 * y build 3+1 empezando con CCI: 0+3 = 3 <= 5. Seguro.
 */
export const MAX_CONSECUTIVE_LOAD_WEEKS = 5; // DEFAULT-AJUSTABLE

/** Longitud del ciclo para cada loading pattern (numero de semanas por ciclo). */
const CYCLE_LENGTH: Record<Exclude<LoadingPattern, "custom">, number> = {
  "4+1": 5, // [C, C, C, I, R]
  "3+1": 4, // [C, C, I, R]
  "2+1": 3, // [C, I, R]
  "1+1": 2, // [I, R]
};

/**
 * Alinea mesociclos BASE y BUILD a multiplos de su ciclo para que ambos
 * terminen en semana REC. Esto elimina rachas de CARGA que cruzan fronteras
 * de mesociclo y exceden MAX_CONSECUTIVE_LOAD_WEEKS.
 *
 * Defectos sistematicos corregidos:
 *
 * 1. BASE mal alineado (4+1): BASE con duracion no multiplo de 5 termina en
 *    IMPACTO o CARGA. Su "cola" no-REC se suma al inicio de BUILD (hasta 3 sem
 *    CCI con 3+1), creando rachas de hasta 7 sem (FAIL). Fix: redondear BASE
 *    al multiplo mas cercano de 5, cediendo/recibiendo semanas de BUILD.
 *
 * 2. BUILD mal alineado (3+1): BUILD con duracion no multiplo de 4 termina en
 *    IMPACTO o CARGA. Cuando peak+taper son de 2 sem cada uno (sin REC interna
 *    con patron 2+1), la cola de BUILD (hasta 3 sem CCI) se suma a peak (CI) y
 *    taper (CI), creando rachas de hasta 7 sem (FAIL). Fix: redondear BUILD al
 *    multiplo mas cercano de 4, cediendo/recibiendo semanas de PEAK.
 *
 * Invariante de diseno (CORREGIDO — ver bug MESO_DURATION_MISMATCH):
 * PEAK >= 1 semana siempre, Y la suma total de semanas de `plans` NUNCA
 * cambia por esta funcion. Cada paso es un traspaso de suma cero entre
 * donante y receptor (o un no-op) — nunca "inventa" semanas. Antes, cuando el
 * donante no tenia margen suficiente, el codigo igual forzaba el redondeo
 * hacia arriba en el receptor sin descontar el donante correspondiente
 * (comentario previo, incorrecto: "el exceso lo absorbe
 * normalizeMesocyclePlanDates" — normalize solo encadena fechas, NO recorta
 * duraciones, asi que el exceso se colaba en la duracion TOTAL del plan).
 * Eso inflaba planes cortos con evento A (p.ej. 8 semanas -> 11 semanas
 * propuestas) y disparaba `MESO_DURATION_MISMATCH` en el eval. Ahora, si el
 * donante no puede costear la alineacion en ninguna direccion, la fase se
 * queda sin alinear (racha de carga ligeramente mas larga) en vez de inflar
 * el plan.
 *
 * Esta funcion MUTA el array `plans` in-place y devuelve el mismo array.
 */
/**
 * Redondea una duracion al multiplo de `cl` mas cercano. Puede ceder semanas
 * desde `donor` (recibir, `current` crece) o cederselas al donante (`current`
 * decrece, el donante las recibe) — el llamador aplica el delta al donante.
 *
 * Nunca devuelve un valor que requiera mas de `donorSlack` semanas del
 * donante: si `current` es mas corto que un ciclo completo (`current < cl`,
 * caso tipico en planes cortos donde una fase estructural solo recibe 1-2
 * semanas) y el donante no tiene margen suficiente para completar el ciclo,
 * NO se fuerza el redondeo hacia arriba — se devuelve `current` sin cambios.
 * Esto es lo que garantiza que la suma total de semanas del plan jamas crezca
 * por esta alineacion (ver `applyDeloadCycleAlignment`).
 */
function alignToCycle(
  current: number,
  cl: number,
  donorSlack: number,
): number {
  if (current % cl === 0) return current; // ya alineado

  // `lower` puede ser 0 cuando current < cl (fase mas corta que un ciclo
  // completo) — 0 NUNCA es un valor valido (la fase desaparecería), asi que
  // `lowerIsValid` lo descarta explicitamente mas abajo.
  const lower = Math.floor(current / cl) * cl;
  const upper = Math.ceil(current / cl) * cl;
  const dLower = current - lower; // semanas a ceder al donante (siempre >= 0)
  const dUpper = upper - current; // semanas a pedir prestadas al donante
  const lowerIsValid = lower >= 1;

  // Preferir upper cuando es la opcion mas cercana (o lower no es una fase
  // valida) Y el donante puede costearla.
  if ((dUpper <= dLower || !lowerIsValid) && donorSlack >= dUpper) return upper;
  // Si no, preferir lower siempre que sea una fase valida (>= 1 semana):
  // esto SIEMPRE cabe porque es el propio donante (`current`) quien cede el
  // exceso — no requiere `donorSlack`.
  if (lowerIsValid) return lower;
  // Ni lower es valida ni el donante alcanza para upper: no forzar la
  // alineacion. Mejor una racha de carga un poco mas larga que inflar la
  // duracion total del plan con semanas que no existen.
  return current;
}

function applyDeloadCycleAlignment(plans: MesocyclePlan[]): MesocyclePlan[] {
  // --- Paso 1: Alinear BASE (4+1, cl=5) --- la racha sistematica base->build.
  const baseMeso = plans.find((m) => m.phase_label === "base");
  const buildMeso = plans.find((m) => m.phase_label === "build");

  if (baseMeso && baseMeso.loading_pattern !== "custom") {
    const cl = CYCLE_LENGTH[baseMeso.loading_pattern as Exclude<LoadingPattern, "custom">];
    if (baseMeso.duration_weeks % cl !== 0) {
      const buildSlack = buildMeso ? buildMeso.duration_weeks - 1 : 0;
      const aligned = alignToCycle(baseMeso.duration_weeks, cl, buildSlack);
      const delta = aligned - baseMeso.duration_weeks;
      baseMeso.duration_weeks = aligned;
      if (buildMeso) {
        const newBuild = buildMeso.duration_weeks - delta;
        if (newBuild >= 1) buildMeso.duration_weeks = newBuild;
      }
    }
  }

  // --- Paso 2: Alinear BUILD (3+1, cl=4) --- la racha sistematica build->peak.
  // Si BUILD no termina en REC, su cola (hasta 3 sem CCI) se encadena con peak+taper
  // (ambos de 2 sem sin REC con patron 2+1), creando rachas de 7 sem (FAIL).
  // Solucion: redondear BUILD al siguiente multiplo de su ciclo, cediendo semanas
  // desde PEAK. PEAK minimo = 1 semana.
  if (buildMeso && buildMeso.loading_pattern !== "custom") {
    const cl = CYCLE_LENGTH[buildMeso.loading_pattern as Exclude<LoadingPattern, "custom">];
    if (buildMeso.duration_weeks % cl !== 0) {
      const peakMeso = plans.find(
        (m) => m.phase_label === "peak" || m.phase_label === "race",
      );
      const peakSlack = peakMeso ? peakMeso.duration_weeks - 1 : 0;
      const aligned = alignToCycle(buildMeso.duration_weeks, cl, peakSlack);
      const delta = aligned - buildMeso.duration_weeks;
      buildMeso.duration_weeks = aligned;
      if (peakMeso) {
        const newPeak = peakMeso.duration_weeks - delta;
        if (newPeak >= 1) peakMeso.duration_weeks = newPeak;
      }
    }
  }

  return plans;
}

// ---------------------------------------------------------------------------
// weekly_hours_target multipliers per meta-phase
// (base hours target * multiplier = phase target)
// ---------------------------------------------------------------------------

const HOURS_MULTIPLIER_BY_META: Record<string, number> = {
  base: 0.80,
  build: 1.00,
  peak: 0.90,
  race: 0.60,
  // Offseason phases: lower than base — sustain fitness without accumulating fatigue.
  maintenance: 0.60,
  transition: 0.40,
};

// ---------------------------------------------------------------------------
// Adapt available phases from phaseMap for proposeMesocycleStructure
// ---------------------------------------------------------------------------

function phaseMapToAvailablePhases(
  phaseMap: Map<string, number>,
): Array<{ id: number | string; code: string; name: string }> {
  const result: Array<{ id: number | string; code: string; name: string }> = [];
  for (const [code, id] of phaseMap.entries()) {
    result.push({ id, code, name: code });
  }
  // If phaseMap is empty (shouldn't happen after fetchPhaseMap), use PHASE_FALLBACK
  if (result.length === 0) {
    for (const [code, id] of Object.entries(PHASE_FALLBACK)) {
      result.push({ id, code, name: code });
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// Normalize a methodology code string → MethodologyCode | null
// Returns null for "custom" or unrecognized codes (Mode B: description only).
// ---------------------------------------------------------------------------

function normalizeMethodologyCode(code: string | null | undefined): MethodologyCode | null {
  if (!code) return null;
  const lower = code.toLowerCase();
  return VALID_METHODOLOGY_CODES.includes(lower) ? (lower as MethodologyCode) : null;
}

// ---------------------------------------------------------------------------
// distributeMesocycles — unified engine
//
// Delegates phase distribution to proposeMesocycleStructure (uses RATIOS per
// methodology), then adapts the result to MesocyclePlan[] and applies taper
// week overrides sized by taperWeeksForEvent (lib/planning/event-windows.ts).
//
// Preserved behaviours from the old heuristic:
//   - If no event A or total < 8 weeks: proposeMesocycleStructure returns a
//     short-plan structure (base + race, or base + build + race). These are
//     adapted directly; no taper overrides are injected.
//   - Taper overrides (per-week intensity) are still applied when a priority-A
//     event is present: taperWeeks >= 2 → separate taper meso (phase_label=
//     "taper"); taperWeeks == 1 → taper_week_overrides on the last mesocycle.
//   - methodology_code is optional; when null (Mode B: description only) the
//     function falls back to "polarized_80_20" for structural distribution only
//     (not for zone targets, which are passed separately to the LLM).
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Mini-discharge constants (B events)
// ---------------------------------------------------------------------------

/**
 * Reduced-load multiplier applied to the week containing a priority-B event.
 * The athlete trains through B events; the week gets a soft off-load (0.65×)
 * without a full taper mesocycle.
 * Doctrine: Friel ATP / TrainingPeaks — B events get a "mini-rest", not a
 * full peak/taper cycle.
 *
 * NOTE: The mini-discharge is applied at weekly granularity (whole week
 * containing the B event gets multiplier 0.65). The macro has no day-level
 * resolution, so this over-trims the days before/after the event that are NOT
 * race day. A day-level implementation would require micro-pipeline
 * intervention (out of scope here).
 */
const B_EVENT_MINIDISCHARGE_MULTIPLIER = 0.65;

/**
 * Applies mini-discharge intensity overrides for all priority-B events.
 * Called from both distributeMesocycles (normal path) and after
 * buildMaintenancePlan (maintenance path) so B events are honoured in all plans.
 *
 * Mutates plans in-place and returns the same array for convenience.
 */
function applyBEventMiniDischarge(
  plans: MesocyclePlan[],
  goal_events: GoalEventForDistrib[],
): MesocyclePlan[] {
  const eventsB = goal_events.filter((ev) => ev.priority === "B");
  for (const evB of eventsB) {
    for (const plan of plans) {
      const daysFromStart = daysBetween(plan.start_date, evB.event_date);
      const daysToEnd = daysBetween(evB.event_date, plan.end_date);
      if (daysFromStart >= 0 && daysToEnd >= 0) {
        const weekNum = Math.floor(daysFromStart / 7) + 1;
        if (weekNum >= 1 && weekNum <= plan.duration_weeks) {
          if (!plan.taper_week_overrides) plan.taper_week_overrides = {};
          if (plan.taper_week_overrides[weekNum] === undefined) {
            plan.taper_week_overrides[weekNum] = B_EVENT_MINIDISCHARGE_MULTIPLIER;
          }
        }
        break;
      }
    }
  }
  return plans;
}

// ---------------------------------------------------------------------------
// Transition post-A thresholds
// ---------------------------------------------------------------------------

/**
 * Minimum weeks remaining after the A event's taper to insert a transition block.
 * If fewer than this, the remaining time is folded into the preceding phase.
 */
const TRANSITION_MIN_WEEKS = 3;

/**
 * Maximum transition duration (weeks). Beyond this, the post-event time is
 * split: transition (3–4w) + re-base (remaining).
 */
const TRANSITION_MAX_WEEKS = 4;

// ---------------------------------------------------------------------------
// Double-peak detection — distance-dependent threshold
// ---------------------------------------------------------------------------

/**
 * Minimum weeks required between two A-priority races to allow a genuine
 * second peak (as opposed to re-basing or maintaining).
 *
 * If the gap between the first and second A event is LESS than this threshold,
 * the engine treats them as a "double-peak season" and skips the transition
 * block (re-base instead).
 *
 * Values are the CONSERVATIVE (upper) end of published ranges per distance:
 *   sprint      — 4–6 weeks   → 6 (TrainingPeaks / Friel sprint cycle)
 *   olympic     — 6–8 weeks   → 8 (WTC/ITU Olympic peaking literature)
 *   70.3 / half — 12–17 weeks → 16 (peer-review: sufficient aerobic re-stimulus)
 *   ironman     — 17–24 weeks → 22 (Bompa/Friel IM: full base-build rebuild)
 *   marathon    — 17–24 weeks → 22 (Pfitzinger/Daniels: full aerobic rebuild)
 *   other       — 16 (safe default)
 *
 * This is the SINGLE SOURCE OF TRUTH for double-peak thresholds.
 * TODO(coach-config): Allow a per-methodology override in training_methodologies
 *   if the coach wants to shorten/lengthen these for a specific methodology
 *   (e.g. block_issurin can peak faster). Until that override is wired, this
 *   constant acts as the fallback for all methodologies.
 */
export const DOUBLE_PEAK_MIN_WEEKS_BY_DISTANCE: Record<EventDistance, number> = {
  sprint: 6,
  olympic: 8,
  "70.3": 16,
  ironman: 22,
  half_marathon: 16,
  marathon: 22,
  "5k": 6,
  "10k": 8,
  ultra: 26,
  custom: 16,
};

// ---------------------------------------------------------------------------
// Offseason / detraining detection
// ---------------------------------------------------------------------------

/**
 * Returns true when the plan is a "maintenance / detraining" scenario.
 *
 * Decision rule (5% margin, coach convention):
 *   Only trigger maintenance when CTL_obj is CLEARLY lower than CTL_act
 *   (more than 5% below). Differences < 5% are a normal plateau that should
 *   be addressed with volume adjustments in a regular plan, not with a
 *   structural maintenance block. This avoids mis-classifying athletes who
 *   are roughly at their target fitness as "offseason" when they just need
 *   a mild deload.
 *
 *   Maintenance if: CTL_obj < CTL_act * 0.95
 */
function isMaintenanceScenario(ctl_actual: number, ctl_objetivo: number): boolean {
  return ctl_objetivo < ctl_actual * 0.95;
}

/**
 * Builds a MAINTENANCE macro plan:
 *   - All weeks are a single "maintenance" mesocycle (PHASE_VOLUME_FACTOR 0.6).
 *   - No build, no peak, no taper — just enough load to hold CTL ±10%.
 *   - If there's a priority-A event, we still insert a short taper (1 week)
 *     around it so the athlete peaks for race day even without a build cycle.
 */
function buildMaintenancePlan(
  total_weeks: number,
  start_date: string,
  phaseMap: Map<string, number>,
  goal_events: GoalEventForDistrib[],
  methodology_taper?: MethodologyTaperParams | null,
): MesocyclePlan[] {
  const firstEventA = goal_events.find((ev) => ev.priority === "A");

  // If there's an A event and enough room, insert a mini-taper (1–2 weeks)
  if (firstEventA) {
    // Misma fuente única que el resto (`taperWeeksForEvent`), pero SIN
    // `plan_weeks`: en mantenimiento no hay semanas de "carga" que proteger
    // (no hay build ni pico), así que ni el suelo de 4 semanas ni la 3ª
    // semana de ventana larga tienen sentido aquí. El contexto de
    // mantenimiento impone su propio techo: taper corto, máx. 2 semanas.
    const taperWeeks = Math.min(
      2,
      Math.max(
        1,
        taperWeeksForEvent({
          priority: firstEventA.priority,
          distance: firstEventA.distance,
        }),
      ),
    );
    const maintenanceWeeks = Math.max(1, total_weeks - taperWeeks);

    const maintEnd = addDays(start_date, maintenanceWeeks * 7 - 1);
    const taperStart = addDays(maintEnd, 1);
    const taperEnd = addDays(taperStart, taperWeeks * 7 - 1);

    const multipliers = taperMultipliersForWeeks(taperWeeks);
    const taperOverrides: Record<number, number> = {};
    for (let w = 0; w < taperWeeks; w++) {
      taperOverrides[w + 1] = multipliers[multipliers.length - taperWeeks + w] ?? 0.4;
    }

    return normalizeMesocyclePlanDates([
      {
        phase_id: phaseIdFromLabel("maintenance", phaseMap),
        phase_label: "maintenance",
        loading_pattern: LOADING_PATTERN_BY_META["maintenance"] ?? "3+1",
        start_date,
        end_date: maintEnd,
        order_index: 0,
        duration_weeks: maintenanceWeeks,
      },
      {
        phase_id: phaseIdFromLabel("peak", phaseMap), // uses peak phase_id for taper
        phase_label: "taper",
        loading_pattern: "2+1",
        start_date: taperStart,
        end_date: taperEnd,
        order_index: 1,
        duration_weeks: taperWeeks,
        taper_week_overrides: taperOverrides,
        taper_strategy: methodology_taper?.strategy ?? null,
      },
    ]);
  }

  // No A event: pure maintenance block for the full duration
  return normalizeMesocyclePlanDates([
    {
      phase_id: phaseIdFromLabel("maintenance", phaseMap),
      phase_label: "maintenance",
      loading_pattern: LOADING_PATTERN_BY_META["maintenance"] ?? "3+1",
      start_date,
      end_date: addDays(start_date, total_weeks * 7 - 1),
      order_index: 0,
      duration_weeks: total_weeks,
    },
  ]);
}

export function distributeMesocycles(
  total_weeks: number,
  start_date: string,
  hasEventA: boolean,
  phaseMap: Map<string, number>,
  goal_events: GoalEventForDistrib[],
  athlete_age: number | null,
  methodology_code?: MethodologyCode | null,
  weekly_hours_target?: number | null,
  ctl_actual?: number | null,
  ctl_objetivo?: number | null,
  methodology_taper?: MethodologyTaperParams | null,
): MesocyclePlan[] {
  const effectiveMethodology: MethodologyCode = methodology_code ?? "polarized_80_20";
  const availablePhases = phaseMapToAvailablePhases(phaseMap);

  // ── Offseason / Maintenance scenario (S13) ──────────────────────────────
  // When CTL_obj ≤ CTL_act the athlete is already at or above target fitness.
  // A standard BUILD plan is incorrect — generate a MAINTENANCE plan instead.
  if (
    ctl_actual != null &&
    ctl_objetivo != null &&
    isMaintenanceScenario(ctl_actual, ctl_objetivo)
  ) {
    const maintenancePlans = buildMaintenancePlan(
      total_weeks,
      start_date,
      phaseMap,
      goal_events,
      methodology_taper,
    );
    return applyBEventMiniDischarge(maintenancePlans, goal_events);
  }

  // Derive event_date for anchoring (first priority-A event, if present)
  const firstEventA = goal_events.find((ev) => ev.priority === "A");
  const eventDateForAnchor = hasEventA && firstEventA ? firstEventA.event_date : null;

  // Compute taper requirements (only when there is a priority-A event).
  // FUENTE ÚNICA: `taperWeeksForEvent` — la misma que usa el formulario de
  // nueva periodización (vía `taperWeeksFor`/`buildDefaultMacro`) y el juez
  // `scoreMacroStructure`. Antes esto era `ceil(taper_days / 7)`, que ignoraba
  // la ventana del plan y topaba en 2 semanas: un Ironman A preparado en ≥28
  // semanas recibía 2 aquí y 3 por el formulario (y `TAPER_INTENSITY[3]` era
  // inalcanzable). `athlete_age` y `methodology_taper` NO entran: el primero
  // solo mueve `recovery_days` y el segundo solo `volume_reduction`; ninguno
  // cambia la DURACIÓN del taper.
  const taperWeeks = (() => {
    if (!hasEventA || !firstEventA) return 0;
    return taperWeeksForEvent({
      priority: firstEventA.priority,
      distance: firstEventA.distance,
      plan_weeks: total_weeks,
    });
  })();

  const useSeparateTaperMeso = taperWeeks >= 2;

  // Structural weeks = the portion given to proposeMesocycleStructure.
  // When a separate taper meso will be injected, we carve out those weeks here
  // so that structuralWeeks + taperWeeks == total_weeks exactly.
  const structuralWeeks = useSeparateTaperMeso
    ? total_weeks - taperWeeks
    : total_weeks;

  // End date for the structural portion: always derived from structuralWeeks
  // relative to start_date, ignoring the Monday alignment inside
  // proposeMesocycleStructure (which can shrink the window by a few days).
  // This guarantees structuralWeeks + taperWeeks == total_weeks.
  const structuralEndDateFull = addDays(start_date, structuralWeeks * 7 - 1);

  // Call the canonical engine
  const proposed = proposeMesocycleStructure({
    start_date,
    end_date: structuralEndDateFull,
    methodology_code: effectiveMethodology,
    // Pass event_date anchor only when NOT using a separate taper meso.
    // When we use a separate taper meso, the structural end already stops
    // before the taper window; no additional anchoring is needed.
    event_date: useSeparateTaperMeso ? null : eventDateForAnchor,
    available_phases: availablePhases,
    // FIX (audit/plan-olimpico-revision, taper de 1 semana): sin esto,
    // resolveRaceWeeks (propose-structure.ts) no conocía la distancia del
    // evento y sizaba el bloque "race" con el RATIO de la metodología
    // (~8-10% de las semanas) en vez de con `taperWeeksForEvent` — la MISMA
    // fuente que ya usa `taperWeeks` arriba. Con taper >= 2 semanas
    // (useSeparateTaperMeso) esto no se notaba: el bloque "race" del ratio se
    // descarta (se funde en la fase anterior, ver más abajo) y se inyecta un
    // mesociclo de taper aparte ya del tamaño correcto. Pero con taper == 1
    // semana (p.ej. olímpico prioridad A) no se inyecta mesociclo aparte: el
    // código de abajo (rama `else`) solo RENOMBRA el último bloque de "race"
    // a "taper" y le aplica el override de intensidad de su última semana —
    // si ese bloque nace con 3 semanas (ratio) en vez de 1 (distancia), se
    // queda con 3 semanas etiquetadas "taper" pero solo la última recortada.
    // Reenviar distance/tier hace que propose-structure use taperWeeksForEvent
    // también, así el bloque ya nace del tamaño correcto y no hace falta
    // encogerlo aquí. Cuando useSeparateTaperMeso es true, event_date ya es
    // null arriba, así que estos dos campos no tienen efecto (resolveRaceWeeks
    // exige event_date) — no hace falta condicionarlos también.
    event_distance: firstEventA?.distance ?? null,
    event_tier: firstEventA?.priority ?? "A",
  });

  // Adapt ProposedMesocycle[] → MesocyclePlan[]
  const plans: MesocyclePlan[] = [];

  for (let i = 0; i < proposed.length; i++) {
    const p = proposed[i]!;
    const meta = p.meta_phase;

    // weekly_hours_target for this phase (stored for future use; MesocyclePlan
    // doesn't carry it yet — follow-up: expose on MesocyclePlan and wire to DB).
    const phaseHoursTarget =
      weekly_hours_target != null
        ? Math.round((weekly_hours_target * (HOURS_MULTIPLIER_BY_META[meta] ?? 1.0)) * 10) / 10
        : null;
    void phaseHoursTarget;

    plans.push({
      phase_id: phaseIdFromLabel(p.phase_code, phaseMap),
      phase_label: meta,
      loading_pattern: LOADING_PATTERN_BY_META[meta] ?? "4+1",
      start_date: p.start_date,
      end_date: p.end_date,
      order_index: i,
      duration_weeks: p.weeks,
    });
  }

  // If the structural distribution produced nothing (edge case: dates collapsed),
  // emit a single base mesocycle as the old code did.
  if (plans.length === 0) {
    const endDate = addDays(start_date, Math.max(1, structuralWeeks) * 7 - 1);
    plans.push({
      phase_id: phaseIdFromLabel("base", phaseMap),
      phase_label: "base",
      loading_pattern: "4+1",
      start_date,
      end_date: endDate,
      order_index: 0,
      duration_weeks: Math.max(1, structuralWeeks),
    });
  }

  // A2 — Guardarrail de deload: alinear mesociclos a multiplos de su ciclo
  // para garantizar que cada mesociclo termine en semana REC. Esto previene
  // rachas de CARGA que crucen fronteras de mesociclo y excedan
  // MAX_CONSECUTIVE_LOAD_WEEKS. Se aplica ANTES de inyectar el taper para que
  // el taper siga siendo el cierre correcto del plan.
  applyDeloadCycleAlignment(plans);

  // Apply taper overrides
  if (hasEventA && taperWeeks >= 1) {
    if (useSeparateTaperMeso) {
      // The structural distribution ends with a short "race" block; with a
      // dedicated taper meso about to be injected, that race block is redundant
      // (race-prep IS the taper). Fold it into the previous phase so the sequence
      // is the clean base→build→peak→taper, not base→build→peak→race→taper.
      const tail = plans[plans.length - 1];
      if (tail && tail.phase_label === "race" && plans.length >= 2) {
        const prev = plans[plans.length - 2]!;
        prev.duration_weeks += tail.duration_weeks;
        prev.end_date = tail.end_date;
        plans.pop();
      }
      // Inject a dedicated taper mesocycle after the structural blocks
      const lastPlan = plans[plans.length - 1]!;
      const taperStart = addDays(lastPlan.end_date, 1);
      const taperEnd = addDays(taperStart, taperWeeks * 7 - 1);
      const multipliers = taperMultipliersForWeeks(taperWeeks);
      const taperOverrides: Record<number, number> = {};
      for (let w = 0; w < taperWeeks; w++) {
        const multiplierIdx = multipliers.length - taperWeeks + w;
        taperOverrides[w + 1] =
          multiplierIdx >= 0 ? multipliers[multiplierIdx]! : 0.4;
      }
      plans.push({
        phase_id: phaseIdFromLabel("peak", phaseMap), // uses peak phase_id; coaches see it as taper
        phase_label: "taper",
        loading_pattern: "2+1",
        start_date: taperStart,
        end_date: taperEnd,
        order_index: plans.length,
        duration_weeks: taperWeeks,
        taper_week_overrides: taperOverrides,
        taper_strategy: methodology_taper?.strategy ?? null,
      });
    } else {
      // Apply taper_week_overrides to the last mesocycle (race / peak block)
      const lastPlan = plans[plans.length - 1]!;
      const multipliers = taperMultipliersForWeeks(taperWeeks);
      const taperOverrides: Record<number, number> = {};
      for (let i = 0; i < taperWeeks; i++) {
        const weekNum = lastPlan.duration_weeks - taperWeeks + 1 + i; // 1-based
        if (weekNum >= 1) {
          const multiplierIdx = multipliers.length - taperWeeks + i;
          taperOverrides[weekNum] =
            multiplierIdx >= 0 ? multipliers[multiplierIdx]! : 0.4;
        }
      }
      if (Object.keys(taperOverrides).length > 0) {
        // The trailing "race" block IS the taper for short events (taper ≤ 1 wk):
        // relabel it so coaches see a clear taper instead of a phantom "race".
        const isRace = lastPlan.phase_label === "race";
        plans[plans.length - 1] = {
          ...lastPlan,
          phase_label: isRace ? "taper" : lastPlan.phase_label,
          phase_id: isRace ? phaseIdFromLabel("peak", phaseMap) : lastPlan.phase_id,
          taper_week_overrides: taperOverrides,
          taper_strategy: methodology_taper?.strategy ?? lastPlan.taper_strategy ?? null,
        };
      }
    }
  }

  // ── Transition post-A (Fase 1, doctrina: "sí, salvo otra A cercana") ─────
  // If there's a priority-A event AND there's meaningful time after the taper
  // (≥ TRANSITION_MIN_WEEKS), insert a TRANSITION block for post-race recovery.
  // Exception: if another A event is within ~16 weeks of this one, skip transition
  // (double-peak season → re-base / maintenance instead).
  if (hasEventA && firstEventA) {
    const lastBlock = plans[plans.length - 1];
    if (lastBlock) {
      const remainingWeeks = daysBetween(lastBlock.end_date, addDays(start_date, total_weeks * 7 - 1)) / 7;

      if (remainingWeeks >= TRANSITION_MIN_WEEKS) {
        // Check for a second A event within the distance-dependent double-peak
        // threshold of the first. The threshold is per DOUBLE_PEAK_MIN_WEEKS_BY_DISTANCE
        // and is derived from the NEXT (second) A event's distance, since that
        // determines how much preparation is needed for the second peak.
        // If the gap is less than the threshold → double-peak season → re-base, no transition.
        const eventsA = goal_events.filter((ev) => ev.priority === "A");
        const hasNearbySecondA =
          eventsA.length >= 2 &&
          eventsA.some((ev) => {
            const daysApart = Math.abs(daysBetween(firstEventA.event_date, ev.event_date));
            const minWeeks = DOUBLE_PEAK_MIN_WEEKS_BY_DISTANCE[ev.distance] ?? 16;
            return daysApart > 1 && daysApart <= minWeeks * 7;
          });

        if (!hasNearbySecondA) {
          const transitionWeeks = Math.min(TRANSITION_MAX_WEEKS, Math.floor(remainingWeeks));
          if (transitionWeeks >= TRANSITION_MIN_WEEKS) {
            const transStart = addDays(lastBlock.end_date, 1);
            const transEnd = addDays(transStart, transitionWeeks * 7 - 1);
            plans.push({
              phase_id: phaseIdFromLabel("transition", phaseMap),
              phase_label: "transition",
              loading_pattern: LOADING_PATTERN_BY_META["transition"] ?? "custom",
              start_date: transStart,
              end_date: transEnd,
              order_index: plans.length,
              duration_weeks: transitionWeeks,
            });
          }
        }
      }
    }
  }

  // ── Mini-discharge for B events ────────────────────────────────────────────
  applyBEventMiniDischarge(plans, goal_events);

  return normalizeMesocyclePlanDates(plans);
}

/**
 * Finalizes the mesocycle blocks: contiguous, valid, non-overlapping dates +
 * sequential order_index. Each block starts the day after the previous ends and
 * spans exactly duration_weeks*7 days. Fixes inverted (end < start), overlapping
 * or gapped dates that the upstream phase carving can emit when phases are
 * squeezed into a short window (observed: 8-week plans with several 1-week
 * phases). The first block keeps its (Monday-aligned) start.
 */
export function normalizeMesocyclePlanDates(plans: MesocyclePlan[]): MesocyclePlan[] {
  const out: MesocyclePlan[] = [];
  let prevEnd: string | null = null;
  for (const p of plans) {
    const weeks = Math.max(1, Math.round(p.duration_weeks));
    const start = prevEnd ? addDays(prevEnd, 1) : p.start_date;
    const end = addDays(start, weeks * 7 - 1);
    out.push({
      ...p,
      start_date: start,
      end_date: end,
      duration_weeks: weeks,
      order_index: out.length,
    });
    prevEnd = end;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Build ProposedAssignments (mock) for quality gate
// ---------------------------------------------------------------------------

function buildMockAssignments(
  mesoplans: MesocyclePlan[],
  allSlots: Array<{ meso: MesocyclePlan; slots: WeekSlot[] }>,
  tssSemanalPromedio: number,
): ProposedAssignment[] {
  const assignments: ProposedAssignment[] = [];

  for (const { meso, slots } of allSlots) {
    for (const slot of slots) {
      // Apply taper_week_overrides if present for this week number.
      const intensityMultiplier =
        meso.taper_week_overrides?.[slot.week_number] ??
        slot.intensity_multiplier;

      // One session per week (mock), tss = weekly * multiplier / 3 (simulate 3 sessions)
      const weekStart = addDays(meso.start_date, (slot.week_number - 1) * 7);
      const planned_tss = (tssSemanalPromedio * intensityMultiplier) / 3;
      assignments.push({
        date: weekStart,
        discipline_id: 1,
        block_id: slot.week_number * 100 + meso.order_index,
        planned_tss: Math.max(1, Math.round(planned_tss)),
        zone_code: undefined,
      });
    }
  }

  void mesoplans; // used indirectly via allSlots

  return assignments;
}

// ---------------------------------------------------------------------------
// Compute athlete age from birthdate
// ---------------------------------------------------------------------------

function computeAge(birthdate: string | null): number | null {
  if (!birthdate) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthdate);
  if (!m) return null;
  const today = new Date();
  let age = today.getUTCFullYear() - Number(m[1]);
  const mDelta = today.getUTCMonth() + 1 - Number(m[2]);
  if (mDelta < 0 || (mDelta === 0 && today.getUTCDate() < Number(m[3]))) {
    age--;
  }
  return age >= 0 && age < 150 ? age : null;
}

// ---------------------------------------------------------------------------
// runMacroPipeline
// ---------------------------------------------------------------------------

export async function runMacroPipeline(
  input: MacroInputResolved,
  supabase: SupabaseClient,
  coachId: string,
): Promise<MacroOutput> {
  // ── Step 1: Fetch athlete ────────────────────────────────────────────────
  const { data: athleteData, error: athleteError } = await supabase
    .from("athletes")
    .select(
      "id, coach_id, birthdate, weekly_hours_target",
    )
    .eq("id", input.athlete_id)
    .maybeSingle();

  if (athleteError || !athleteData) {
    throw new OrchestrateError(
      404,
      "AthleteNotFound",
      `Athlete ${input.athlete_id} not found`,
    );
  }

  const athlete = athleteData as AthleteRow;

  // Ownership check
  if (athlete.coach_id !== coachId) {
    throw new OrchestrateError(
      403,
      "Forbidden",
      "Coach does not own this athlete",
    );
  }

  // ── Fetch or construct methodology ──────────────────────────────────────
  // Mode A: methodology_id only → DB fetch
  // Mode B: methodology_description only → virtual methodology, no DB lookup
  // Mode C: both → DB fetch + store overrides for prompt injection
  let methodology: MethodologyRow;

  if (input.methodology_id) {
    const { data: methodologyData, error: methodologyError } = await supabase
      .from("training_methodologies")
      .select("id, code, name")
      .eq("id", input.methodology_id)
      .maybeSingle();

    if (methodologyError || !methodologyData) {
      throw new OrchestrateError(
        404,
        "MethodologyNotFound",
        `Methodology ${input.methodology_id} not found`,
      );
    }

    // Fetch zone distribution from methodology_zone_templates (same pattern as micro-pipeline).
    const { data: zoneRows } = await supabase
      .from("methodology_zone_templates")
      .select("zone_code, target_pct")
      .eq("methodology_id", input.methodology_id);

    const zoneDist: Record<string, number> = {};
    for (const z of zoneRows ?? []) {
      const row = z as { zone_code: string; target_pct: number };
      zoneDist[row.zone_code] = Number(row.target_pct);
    }

    methodology = {
      id: (methodologyData as { id: string }).id,
      code: (methodologyData as { code: string | null }).code,
      name: (methodologyData as { name: string }).name,
      zone_target_distribution: Object.keys(zoneDist).length > 0 ? zoneDist : null,
    };
  } else {
    // Mode B: description only — virtual methodology with neutral values
    methodology = {
      id: "custom",
      code: null,
      name: "Coach-defined",
      zone_target_distribution: null,
    };
  }

  // ── Step 2: Validate date range + goal events ────────────────────────────
  const totalDays = daysBetween(input.start_date, input.end_date);

  if (totalDays < 28) {
    throw new OrchestrateError(
      422,
      "UnprocessableEntity",
      "rango_muy_corto",
    );
  }

  // Validate goal events are within range
  for (const ev of input.goal_events) {
    const daysFromStart = daysBetween(input.start_date, ev.event_date);
    const daysToEnd = daysBetween(ev.event_date, input.end_date);
    if (daysFromStart < 0 || daysToEnd < 0) {
      throw new OrchestrateError(
        422,
        "UnprocessableEntity",
        `goal_event ${ev.id} (${ev.event_date}) is outside the plan range [${input.start_date}, ${input.end_date}]`,
      );
    }
  }

  const totalWeeks = Math.floor(totalDays / 7);
  const warnings: string[] = [];

  // ── Step 3: computeTssInverse ────────────────────────────────────────────
  const tssInverse = computeTssInverse({
    ctl_actual: input.ctl_actual,
    ctl_objetivo: input.ctl_objetivo,
    weeks_total: totalWeeks,
  });

  // Warn when ctl_objetivo was inferred (not explicitly provided by the coach).
  // D-B: ya no es un +15% fijo - se deriva via computeRampRate con cap hibrido
  // (min(0.30*CTL,8), sub-cap 5 running) cuando hay target_ctl del evento A, o
  // el fallback conservador +10% (FALLBACK_RAMP_GAIN) cuando no lo hay.
  if (input.ctl_objetivo_inferred) {
    warnings.push(
      `[ctl_objetivo:inferido] CTL objetivo no especificado explicitamente - se derivo de CTL actual (${input.ctl_actual} -> ${input.ctl_objetivo}) via rampa individual (D-B). El coach puede ajustarlo explicitamente.`,
    );
  }

  // Add offseason warning if objective is lower than actual
  if (input.ctl_objetivo < input.ctl_actual) {
    warnings.push(
      `offseason: ctl_objetivo (${input.ctl_objetivo}) < ctl_actual (${input.ctl_actual}). Plan de detraining/mantenimiento.`,
    );
  }
  if (tssInverse.warning) {
    warnings.push(tssInverse.warning);
  }

  // ── Step 4: Distribute mesocycles via proposeMesocycleStructure ──────────
  const phaseMap = await fetchPhaseMap(supabase);
  const hasEventA = input.goal_events.some((ev) => ev.priority === "A");
  const athleteAge = computeAge(athlete.birthdate);
  const methodologyCode = normalizeMethodologyCode(methodology.code);

  // ── Taper de la metodología (DIVERGE por metodología) ────────────────────
  // La ventana de taper del evento ya no usa el 0.5/0.3 plano: lee los
  // parámetros sembrados en methodology_phase_guidance para la fase de
  // afilamiento (phase_code "descarga" → ver lib/methodologies/phase-mapping.ts,
  // donde "descarga" es el taper pre-competición). Convierte
  // deload_volume_reduction_pct (0-100) a fracción (0-1); el clamp [0.2, 0.8]
  // vive dentro de computeEventWindow. Solo Mode A/C tiene fila en DB; en
  // Mode B (descripción libre, methodology.id === "custom") no hay taper sembrado.
  let methodologyTaper: MethodologyTaperParams | null = null;
  if (input.methodology_id) {
    const directive = await getPhaseDirective(
      supabase as Parameters<typeof getPhaseDirective>[0],
      methodology.id,
      "descarga",
    );
    if (directive) {
      methodologyTaper = {
        volume_reduction:
          directive.deloadVolumeReductionPct != null
            ? directive.deloadVolumeReductionPct / 100
            : null,
        strategy: directive.taperStrategy ?? null,
      };
    }
  }

  const mesoplans = distributeMesocycles(
    totalWeeks,
    input.start_date,
    hasEventA,
    phaseMap,
    input.goal_events.map((ev) => ({
      event_date: ev.event_date,
      priority: ev.priority as EventPriority,
      distance: ev.distance as EventDistance,
    })),
    athleteAge,
    methodologyCode,
    athlete.weekly_hours_target,
    input.ctl_actual,
    input.ctl_objetivo,
    methodologyTaper,
  );

  // ── Step 5: computePeakWeeks per mesocycle ───────────────────────────────
  const allSlots: Array<{ meso: MesocyclePlan; slots: WeekSlot[] }> = [];

  for (const meso of mesoplans) {
    const slots = computePeakWeeks({
      duration_weeks: meso.duration_weeks,
      loading_pattern: meso.loading_pattern,
    });
    allSlots.push({ meso, slots });
  }

  // ── Step 6: LLM rationale ────────────────────────────────────────────────
  // Resolve athlete level via shared resolver (athlete_discipline_levels → athlete_levels.n)
  const levelN = await resolveLevelN(supabase, input.athlete_id);

  // Build flat weekSlots for prompt
  const promptWeekSlots = allSlots.flatMap(({ meso, slots }, mesoIdx) =>
    slots.map((slot) => ({
      mesocycle_index: mesoIdx,
      week_number: slot.week_number,
      type: slot.type,
      intensity_multiplier: slot.intensity_multiplier,
      target_tss: Math.round(
        tssInverse.tss_semanal_promedio * slot.intensity_multiplier,
      ),
    })),
  );

  const promptMesocycles = mesoplans.map((m) => ({
    order_index: m.order_index,
    phase_label: m.phase_label,
    loading_pattern: m.loading_pattern,
    start_date: m.start_date,
    end_date: m.end_date,
    duration_weeks: m.duration_weeks,
  }));

  const escalationThreshold = input.escalation_threshold ?? 60;

  const { object: llmResult, ai_meta: llmAiMeta } = await callOrchestrateLLM({
    task: "mesocycle_refinement",
    schema: MacroRationaleSchema,
    systemPrompt: buildMacroSystem(),
    userPrompt: buildMacroUser({
      athlete: {
        level_n: levelN,
        ctl_actual: input.ctl_actual,
        ctl_objetivo: input.ctl_objetivo,
      },
      methodology: methodology.name,
      methodology_description: input.methodology_description,
      methodology_overrides: input.methodology_overrides,
      coach_note: input.coach_note,
      tssInverse: {
        tss_semanal_promedio: tssInverse.tss_semanal_promedio,
        ramp_rate_diario: tssInverse.ramp_rate_diario,
        is_safe: tssInverse.is_safe,
        warning: tssInverse.warning,
      },
      mesocycles: promptMesocycles,
      weekSlots: promptWeekSlots,
      goalEvents: input.goal_events.map((ev) => ({
        event_date: ev.event_date,
        priority: ev.priority,
        distance: ev.distance,
      })),
    }),
    escalationThreshold,
    // Scorer for escalation: uses the quality score computed in Step 7 below.
    // We pre-compute mock assignments here to allow scoring before escalation
    // would require the full Step 7 result — use the escalation threshold as
    // the proxy. After LLM call, quality gate runs normally.
  });

  // ── Step 7: Quality gate ─────────────────────────────────────────────────
  const mockAssignments = buildMockAssignments(
    mesoplans,
    allSlots,
    tssInverse.tss_semanal_promedio,
  );

  // Use first mesocycle for quality context (or a synthetic one)
  const firstMeso = mesoplans[0];
  const lastMeso = mesoplans[mesoplans.length - 1];

  const scoreResult = scorePlanQuality({
    proposal: mockAssignments,
    context: {
      mesocycle: {
        start_date: input.start_date,
        end_date: firstMeso ? lastMeso!.end_date : input.end_date,
        duration_weeks: totalWeeks,
        loading_pattern: firstMeso ? firstMeso.loading_pattern : null,
        phase: firstMeso
          ? (firstMeso.phase_label as
              | "base"
              | "build"
              | "peak"
              | "race"
              | "transition"
              | "maintenance")
          : "base",
      },
      athlete: {
        current_ctl: input.ctl_actual,
        weekly_hours_target: athlete.weekly_hours_target,
        age: athleteAge,
      },
      events: input.goal_events.map((ev) => ({
        id: ev.id,
        date: ev.event_date,
        priority: ev.priority as "A" | "B" | "C",
        distance: ev.distance as EventDistance,
        athlete_age: athleteAge,
      })),
      methodology_target_distribution:
        methodology.zone_target_distribution ?? null,
      macro_phases: mesoplans.map((m) => ({
        phase_label: m.phase_label,
        duration_weeks: m.duration_weeks,
      })),
    },
    catalog_blocks_used: [],
    scope: "macro",
  });

  // Collect quality warnings as strings
  for (const w of scoreResult.warnings) {
    warnings.push(`[quality:${w.sub_score}:${w.severity}] ${w.message_es}`);
  }

  const qualityThreshold = input.quality_threshold;

  // El umbral de calidad NO bloquea en el flujo de revisión humana: la propuesta
  // se genera y persiste igualmente para que el coach la revise y decida al ver
  // el score. Si está por debajo del umbral recomendado, se antepone un aviso.
  if (scoreResult.total_score < qualityThreshold) {
    warnings.unshift(
      `[quality:overall:warning] Calidad ${scoreResult.total_score}/100 por debajo del umbral recomendado (${qualityThreshold}). Revisa el plan con atención antes de aceptar.`,
    );
  }

  // ── Step 8: INSERT ai_plan_proposals (pending) — NO mesocycle materialization ─
  // The proposed mesocycle structure is stored in proposed_assignments so the
  // coach can review it. Mesocycles are materialized only when the coach calls
  // acceptAiProposal, which invokes orchestrate_macro_materialize RPC.
  const proposedPayload = {
    periodization_name: input.periodization_name,
    start_date: input.start_date,
    end_date: input.end_date,
    ctl_actual: input.ctl_actual,
    ctl_objetivo: input.ctl_objetivo,
    tss_semanal_promedio: tssInverse.tss_semanal_promedio,
    mesocycles: mesoplans.map((m) => ({
      phase_id: m.phase_id,
      phase_label: m.phase_label,
      start_date: m.start_date,
      end_date: m.end_date,
      duration_weeks: m.duration_weeks,
      loading_pattern: m.loading_pattern,
      order_index: m.order_index,
      ...(m.taper_strategy ? { taper_strategy: m.taper_strategy } : {}),
    })),
    goal_events: input.goal_events,
    methodology: methodology.name,
    rationale: llmResult.rationale,
    ai_meta: {
      model_used: llmAiMeta.model_used,
      escalated: llmAiMeta.escalated,
      attempts: llmAiMeta.attempts,
      prompt_tokens: llmAiMeta.tokens_in_total,
      completion_tokens: llmAiMeta.tokens_out_total,
      latency_ms: llmAiMeta.latency_ms_total,
      estimated_cost_usd: llmAiMeta.estimated_cost_usd,
    },
  };

  const { data: proposalRow, error: proposalError } = await supabase
    .from("ai_plan_proposals")
    .insert({
      athlete_id: input.athlete_id,
      periodization_id: input.periodization_id,
      ai_model: llmAiMeta.model_used,
      ai_rationale: llmResult.rationale,
      ai_duration_ms: llmAiMeta.latency_ms_total,
      ai_cost_usd: llmAiMeta.estimated_cost_usd,
      input_snapshot: {
        mode: "macro",
        periodization_id: input.periodization_id,
        periodization_name: input.periodization_name,
        start_date: input.start_date,
        end_date: input.end_date,
        athlete_id: input.athlete_id,
      } as unknown as Record<string, unknown>,
      proposed_assignments: proposedPayload as unknown as Record<string, unknown>,
      quality_score: scoreResult.total_score,
      score_breakdown: scoreResult.breakdown as unknown as Record<string, unknown>,
      score_warnings: warnings,
      coach_decision: "pending",
      is_gold_standard: false,
    })
    .select("id")
    .single();

  if (proposalError || !proposalRow) {
    console.error("[macro-pipeline] ai_plan_proposals insert failed", proposalError);
  }

  const proposalId = (proposalRow as { id: string } | null)?.id ?? null;

  // ── Build output ──────────────────────────────────────────────────────────
  console.info(
    "[orchestrate] mode=macro quality_score=%d threshold=%d proposal_id=%s model=%s escalated=%s periodization_id=%s",
    scoreResult.total_score,
    qualityThreshold,
    proposalId ?? "none",
    llmAiMeta.model_used,
    llmAiMeta.escalated,
    input.periodization_id,
  );

  const proposedMesocycles = mesoplans.map((m) => ({
    phase_label: m.phase_label,
    start_date: m.start_date,
    end_date: m.end_date,
    duration_weeks: m.duration_weeks,
    loading_pattern: m.loading_pattern,
  }));

  return {
    mode: "macro",
    proposal_id: proposalId,
    periodization_id: input.periodization_id,
    proposed_mesocycles: proposedMesocycles,
    quality_score: scoreResult.total_score,
    quality_breakdown: scoreResult.breakdown,
    rationale: llmResult.rationale,
    warnings,
    executed_writes: [
      {
        table: "ai_plan_proposals",
        ids: proposalId ? [proposalId] : [],
      },
    ],
    ai_meta: {
      model_used: llmAiMeta.model_used,
      escalated: llmAiMeta.escalated,
      attempts: llmAiMeta.attempts,
      prompt_tokens: llmAiMeta.tokens_in_total,
      completion_tokens: llmAiMeta.tokens_out_total,
      latency_ms: llmAiMeta.latency_ms_total,
      estimated_cost_usd: llmAiMeta.estimated_cost_usd,
    },
  };
}
