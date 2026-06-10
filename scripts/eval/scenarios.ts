/**
 * scenarios.ts — 16 eval scenarios for D4.3 orchestrator pipelines.
 *
 * Each scenario is self-contained: mode, input, expected behavior,
 * and tags for grouping in the report.
 */

import type { MacroInput, MesoInput, MicroInput } from "@/lib/orchestrator/types";
import { EVAL_FIXTURES } from "./fixtures";

const { athletes, methodology, reference_microcycle_ids } = EVAL_FIXTURES;
const ATHLETE = athletes.advanced;
const METHODOLOGY_ID = methodology.polarized_80_20.id;
const COACH_ID = ATHLETE.coach_id;
const ATHLETE_ID = ATHLETE.athlete_id;

// ─── Helper to generate a future date ────────────────────────────────────────

function futureDate(daysFromNow: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  return d.toISOString().slice(0, 10);
}

function eventId(n: number): string {
  // Deterministic fake UUID for goal events (not persisted, just passed to pipeline)
  return `00000000-0000-4000-a000-${String(n).padStart(12, "0")}`;
}

// ─── Scenario types ───────────────────────────────────────────────────────────

export type ScenarioMode = "micro" | "meso" | "macro";

export interface MicroScenario {
  id: string;
  mode: "micro";
  description: string;
  tags: string[];
  input: MicroInput;
  /** Expected to throw with this code (undefined = expect success) */
  expected_error_code?: string;
  expected_warnings?: string[];
  notes: string;
}

export interface MesoScenario {
  id: string;
  mode: "meso";
  description: string;
  tags: string[];
  input: MesoInput;
  /** If true, a new mesocycle needs to be created via INSERT before running */
  needs_fixture_meso?: boolean;
  fixture_meso_spec?: NewMesoSpec;
  expected_error_code?: string;
  notes: string;
}

export interface MacroScenario {
  id: string;
  mode: "macro";
  description: string;
  tags: string[];
  input: MacroInput;
  expected_error_code?: string;
  notes: string;
  /** If true, run cascade loop after macro */
  cascade?: boolean;
}

export type EvalScenario = MicroScenario | MesoScenario | MacroScenario;

/**
 * Spec for creating a mesocycle fixture in DB before running a meso scenario.
 * The eval harness inserts a mesocycle under the reference_periodization_id.
 */
export interface NewMesoSpec {
  name_suffix: string; // appended to "EVAL-D4.3-"
  start_date: string;
  end_date: string;
  loading_pattern: string;
  order_index: number;
}

// ─── Scenario list ────────────────────────────────────────────────────────────

const START = futureDate(7); // always starts 1 week from now

export const SCENARIOS: EvalScenario[] = [
  // ── Micro scenarios ────────────────────────────────────────────────────────

  {
    id: "S1",
    mode: "micro",
    description: "Semana CARGA típica — microciclo de referencia [0]",
    tags: ["micro", "carga", "happy-path"],
    input: {
      mode: "micro",
      microcycle_id: reference_microcycle_ids[0],
      athlete_id: ATHLETE_ID,
      persist: false,
    },
    notes:
      "Valida que el pipeline genera 4-6 sesiones con TSS dentro del presupuesto. " +
      "Referencia: microciclo en mesociclo [0], tipo CARGA.",
  },

  {
    id: "S2",
    mode: "micro",
    description: "Semana CARGA — microciclo de referencia [1] (mesociclo diferente)",
    tags: ["micro", "carga", "variacion"],
    input: {
      mode: "micro",
      microcycle_id: reference_microcycle_ids[1],
      athlete_id: ATHLETE_ID,
      persist: false,
    },
    notes:
      "Verifica que dos microciclos del mismo atleta producen planes distintos " +
      "y que la diferenciación por mesociclo funciona.",
  },

  {
    id: "S3",
    mode: "micro",
    description: "Semana REC — debe proponer menos sesiones y TSS bajo",
    tags: ["micro", "rec", "edge"],
    input: {
      mode: "micro",
      microcycle_id: reference_microcycle_ids[4],
      athlete_id: ATHLETE_ID,
      persist: false,
    },
    notes:
      "Microciclo de recuperación. Espera: 2-3 sesiones, TSS < 50% de semana CARGA típica, " +
      "predominio Z1. El LLM-judge debe penalizar si propone sesiones de alta intensidad.",
  },

  {
    id: "S4",
    mode: "micro",
    description: "Semana IMPACTO — microciclo de referencia [2]",
    tags: ["micro", "impacto"],
    input: {
      mode: "micro",
      microcycle_id: reference_microcycle_ids[2],
      athlete_id: ATHLETE_ID,
      persist: false,
    },
    notes:
      "Semana de impacto (mayor intensidad). Espera intensity_multiplier > 1.0 en plan, " +
      "sesiones Z3+ presentes, TSS cerca del 115% del promedio.",
  },

  {
    id: "S5",
    mode: "micro",
    description: "Microciclo de referencia [3] — patrón alternativo",
    tags: ["micro", "carga", "alternativo"],
    input: {
      mode: "micro",
      microcycle_id: reference_microcycle_ids[3],
      athlete_id: ATHLETE_ID,
      persist: false,
    },
    notes: "Verifica consistencia del pipeline con un cuarto microciclo de referencia.",
  },

  {
    id: "S14",
    mode: "micro",
    description: "Edge adversarial: catálogo natación sin workouts Z3/Z4 (GAP conocido)",
    tags: ["micro", "adversarial", "gap-catalogo", "natacion"],
    input: {
      mode: "micro",
      microcycle_id: reference_microcycle_ids[0],
      athlete_id: ATHLETE_ID,
      persist: false,
    },
    notes:
      "GAP conocido: el catálogo no tiene workouts de natación Z3/Z4. " +
      "Evaluamos qué hace el LLM: ¿alucina workout_ids que no existen, " +
      "o degrada elegantemente a Z1/Z2? Hard check: no hallucination. " +
      "Judge: ¿menciona la limitación del catálogo en el rationale?",
    // Same input as S1 but we specifically examine zone distribution in output
    // for swimming discipline to detect catalog gap handling.
  },

  // ── Meso scenarios ─────────────────────────────────────────────────────────

  {
    id: "S6",
    mode: "meso",
    description: "Meso 4 semanas 3+1 — patrón estándar",
    tags: ["meso", "4-semanas", "3+1"],
    input: {
      mode: "meso",
      mesocycle_id: "FIXTURE_PLACEHOLDER", // replaced at runtime
      athlete_id: ATHLETE_ID,
      ctl_actual: 65,
      ctl_objetivo: 75,
      loading_pattern: "3+1",
      cascade: false,
    },
    needs_fixture_meso: true,
    fixture_meso_spec: {
      name_suffix: "S6-meso-4w-3+1",
      start_date: futureDate(14),
      end_date: futureDate(14 + 4 * 7 - 1),
      loading_pattern: "3+1",
      order_index: 0,
    },
    notes:
      "Crea un mesociclo de 4 semanas bajo la periodización de referencia. " +
      "Valida: 4 week_slots, 1 slot REC, 3 slots CARGA/IMPACTO, TSS distribuído correctamente.",
  },

  {
    id: "S7",
    mode: "meso",
    description: "Meso 8 semanas 4+1 — ciclo largo",
    tags: ["meso", "8-semanas", "4+1"],
    input: {
      mode: "meso",
      mesocycle_id: "FIXTURE_PLACEHOLDER",
      athlete_id: ATHLETE_ID,
      ctl_actual: 70,
      ctl_objetivo: 85,
      loading_pattern: "4+1",
      cascade: false,
    },
    needs_fixture_meso: true,
    fixture_meso_spec: {
      name_suffix: "S7-meso-8w-4+1",
      start_date: futureDate(70),
      end_date: futureDate(70 + 8 * 7 - 1),
      loading_pattern: "4+1",
      order_index: 1,
    },
    notes:
      "8 semanas con patrón 4+1 (ciclos largos de base). " +
      "Espera: 8 slots, 2 semanas REC (cada 4), progresión de TSS creciente.",
  },

  {
    id: "S8",
    mode: "meso",
    description: "Meso 3 semanas 2+1 — ciclo corto edge case",
    tags: ["meso", "3-semanas", "2+1", "edge"],
    input: {
      mode: "meso",
      mesocycle_id: "FIXTURE_PLACEHOLDER",
      athlete_id: ATHLETE_ID,
      ctl_actual: 60,
      ctl_objetivo: 65,
      loading_pattern: "2+1",
      cascade: false,
    },
    needs_fixture_meso: true,
    fixture_meso_spec: {
      name_suffix: "S8-meso-3w-2+1",
      start_date: futureDate(140),
      end_date: futureDate(140 + 3 * 7 - 1),
      loading_pattern: "2+1",
      order_index: 2,
    },
    notes:
      "Mesociclo corto 3 semanas con patrón 2+1. " +
      "Hard check: exactamente 3 week_slots, 1 REC, 2 CARGA. " +
      "Edge: mínimo bloque válido.",
  },

  // ── Macro scenarios ────────────────────────────────────────────────────────

  {
    id: "S9",
    mode: "macro",
    description: "24 semanas → Ironman A — plan largo máximo",
    tags: ["macro", "ironman", "24-semanas", "happy-path"],
    input: {
      mode: "macro",
      athlete_id: ATHLETE_ID,
      periodization_name: "EVAL-D4.3-S9-Ironman-24w",
      start_date: START,
      end_date: futureDate(7 + 24 * 7),
      ctl_actual: 65,
      ctl_objetivo: 90,
      goal_events: [
        {
          id: eventId(901),
          event_date: futureDate(7 + 24 * 7 - 7),
          priority: "A",
          distance: "ironman",
        },
      ],
      methodology_id: METHODOLOGY_ID,
      quality_threshold: 60,
      cascade: false,
    },
    notes:
      "Plan completo 24 semanas hacia Ironman A. " +
      "Espera: base → build → peak. Peak debe ser el último mesociclo. " +
      "Hard check: suma durations == 24 sem, no gaps > 7 días, quality_score [0,100].",
  },

  {
    id: "S10",
    mode: "macro",
    description: "12 semanas → 70.3 A — ciclo medio",
    tags: ["macro", "70.3", "12-semanas"],
    input: {
      mode: "macro",
      athlete_id: ATHLETE_ID,
      periodization_name: "EVAL-D4.3-S10-703-12w",
      start_date: futureDate(200),
      end_date: futureDate(200 + 12 * 7),
      ctl_actual: 75,
      ctl_objetivo: 88,
      goal_events: [
        {
          id: eventId(1001),
          event_date: futureDate(200 + 12 * 7 - 7),
          priority: "A",
          distance: "70.3",
        },
      ],
      methodology_id: METHODOLOGY_ID,
      quality_threshold: 60,
      cascade: false,
    },
    notes:
      "12 semanas a 70.3. Espera distribución base+build+peak (más compacto que 24w). " +
      "Quality score debe superar threshold 60.",
  },

  {
    id: "S11",
    mode: "macro",
    description: "8 semanas → 10k A — atleta corredor (no triatleta puro)",
    tags: ["macro", "running", "10k", "8-semanas"],
    input: {
      mode: "macro",
      athlete_id: ATHLETE_ID,
      periodization_name: "EVAL-D4.3-S11-10k-8w",
      start_date: futureDate(400),
      end_date: futureDate(400 + 8 * 7),
      ctl_actual: 55,
      ctl_objetivo: 65,
      goal_events: [
        {
          id: eventId(1101),
          event_date: futureDate(400 + 8 * 7 - 7),
          priority: "A",
          distance: "10k",
        },
      ],
      methodology_id: METHODOLOGY_ID,
      quality_threshold: 60,
      cascade: false,
    },
    notes:
      "Evento de carrera pura (10k), no triatlón. " +
      "Evalúa si el plan adapta el rationale a solo running, aunque el atleta sea triatleta.",
  },

  {
    id: "S12",
    mode: "macro",
    description: "16 semanas → Olympic A + 5k B intermedio — multi-evento",
    tags: ["macro", "multi-evento", "olympic", "5k"],
    input: {
      mode: "macro",
      athlete_id: ATHLETE_ID,
      periodization_name: "EVAL-D4.3-S12-Olympic-5k-16w",
      start_date: futureDate(600),
      end_date: futureDate(600 + 16 * 7),
      ctl_actual: 70,
      ctl_objetivo: 82,
      goal_events: [
        {
          id: eventId(1201),
          event_date: futureDate(600 + 8 * 7),
          priority: "B",
          distance: "5k",
        },
        {
          id: eventId(1202),
          event_date: futureDate(600 + 16 * 7 - 7),
          priority: "A",
          distance: "olympic",
        },
      ],
      methodology_id: METHODOLOGY_ID,
      quality_threshold: 60,
      cascade: false,
    },
    notes:
      "Multi-evento: 5k B a la mitad, Olympic A al final. " +
      "Verifica que el evento A (último) determina la estructura peak. " +
      "El evento B intermedio debe aparecer en el rationale.",
  },

  {
    id: "S13",
    mode: "macro",
    description: "CTL_obj < CTL_act — offseason/detraining warning",
    tags: ["macro", "offseason", "warning", "edge"],
    input: {
      mode: "macro",
      athlete_id: ATHLETE_ID,
      periodization_name: "EVAL-D4.3-S13-offseason",
      start_date: futureDate(800),
      end_date: futureDate(800 + 10 * 7),
      ctl_actual: 80,
      ctl_objetivo: 50, // objetivo < actual → offseason
      goal_events: [
        {
          id: eventId(1301),
          event_date: futureDate(800 + 10 * 7 - 7),
          priority: "A",
          distance: "sprint",
        },
      ],
      methodology_id: METHODOLOGY_ID,
      quality_threshold: 40, // umbral bajo para que no falle por quality
      cascade: false,
    },
    notes:
      "ctl_objetivo (50) < ctl_actual (80). " +
      "El pipeline debe: (1) incluir warning 'offseason: ...', (2) no lanzar error, " +
      "(3) el plan reflejar detraining/mantenimiento en el rationale. " +
      "threshold bajo (40) para no fallar por quality gate.",
  },

  {
    id: "S15",
    mode: "macro",
    description: "Rango muy corto < 4 semanas — debe lanzar 422",
    tags: ["macro", "error", "rango-corto", "422"],
    input: {
      mode: "macro",
      athlete_id: ATHLETE_ID,
      periodization_name: "EVAL-D4.3-S15-too-short",
      start_date: futureDate(1000),
      end_date: futureDate(1000 + 20), // 20 días < 28
      ctl_actual: 60,
      ctl_objetivo: 65,
      goal_events: [
        {
          id: eventId(1501),
          event_date: futureDate(1000 + 18),
          priority: "A",
          distance: "sprint",
        },
      ],
      methodology_id: METHODOLOGY_ID,
      quality_threshold: 60,
      cascade: false,
    },
    expected_error_code: "UnprocessableEntity",
    notes:
      "Rango de 20 días < 28 mínimo. Pipeline debe lanzar OrchestrateError(422, 'UnprocessableEntity', 'rango_muy_corto'). " +
      "Hard check: el error fue lanzado correctamente (no hubo DB write).",
  },

  {
    id: "S16",
    mode: "macro",
    description: "quality_threshold = 95 — forzar QualityGateFailed",
    tags: ["macro", "quality-gate", "422", "edge"],
    input: {
      mode: "macro",
      athlete_id: ATHLETE_ID,
      periodization_name: "EVAL-D4.3-S16-quality-gate",
      start_date: futureDate(1100),
      end_date: futureDate(1100 + 8 * 7),
      ctl_actual: 60,
      ctl_objetivo: 70,
      goal_events: [
        {
          id: eventId(1601),
          event_date: futureDate(1100 + 8 * 7 - 7),
          priority: "A",
          distance: "sprint",
        },
      ],
      methodology_id: METHODOLOGY_ID,
      quality_threshold: 95, // muy alto — fuerza fallo
      cascade: false,
    },
    expected_error_code: "QualityGateFailed",
    notes:
      "Umbral 95/100 prácticamente imposible de alcanzar con el mock de assignments. " +
      "Verifica que el quality gate lanza OrchestrateError(422, 'QualityGateFailed') " +
      "con extra.quality_score y extra.threshold.",
  },
];

// ─── Cascade scenario (separate — requires special handling) ──────────────────

/**
 * S_CASCADE: Macro 8 semanas → Sprint A con cascada completa.
 * Se ejecuta separado de SCENARIOS porque necesita el loop manual.
 */
export const CASCADE_SCENARIO: MacroScenario & { cascade: true } = {
  id: "S_CASCADE",
  mode: "macro",
  description: "8 semanas → Sprint A — cascada entera (macro→meso→micro)",
  tags: ["macro", "meso", "micro", "cascade", "integration"],
  cascade: true,
  input: {
    mode: "macro",
    athlete_id: ATHLETE_ID,
    periodization_name: "EVAL-D4.3-CASCADE-sprint-8w",
    start_date: futureDate(1200),
    end_date: futureDate(1200 + 8 * 7),
    ctl_actual: 65,
    ctl_objetivo: 75,
    goal_events: [
      {
        id: eventId(9001),
        event_date: futureDate(1200 + 8 * 7 - 7),
        priority: "A",
        distance: "sprint",
      },
    ],
    methodology_id: METHODOLOGY_ID,
    quality_threshold: 55,
    cascade: false, // cascade handled manually in run.ts
  },
  notes:
    "Cascada completa: macro genera periodización + mesociclos, " +
    "luego meso genera microciclos para cada meso, " +
    "luego micro genera assignments (persist:false) para cada micro. " +
    "Quality gate: todos los micro hard checks deben pasar. " +
    "Cleanup: borrar periodización EVAL-D4.3-CASCADE-* al final.",
};

// Exported count for report
export const SCENARIO_COUNT = SCENARIOS.length + 1; // +1 for CASCADE
