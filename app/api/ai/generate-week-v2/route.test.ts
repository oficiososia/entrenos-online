/**
 * Tests para POST /api/ai/generate-week-v2 — FASE DEL MESOCICLO.
 *
 * REGRESIÓN del bug: la ruta pasaba `training_phases.code` (español:
 * "especifico", "pico", "descarga", …) a `selectWorkoutsForMicrocycle` casteado
 * a la unión en inglés de `WorkoutSelectorInput["phase"]`. Aguas abajo,
 * `mapToWeekPlannerPhase` no reconocía esos valores y caía al `?? "base"`, así
 * que TODO mesociclo que no fuera base se planificaba como base — sin la calidad
 * que le toca. No existía ningún test que cubriera esto.
 *
 * Aquí verificamos el contrato en el punto exacto del bug: con qué `phase`
 * invoca la ruta al motor compartido para cada `training_phases.code` real.
 *
 * Mockeamos todo lo que toca red/BD; el motor de selección es un spy (devuelve
 * 0 slots, la ruta corta con 400 no_slots — no nos importa el cuerpo, solo la
 * llamada).
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

import { __resetRateLimitForTests } from "@/lib/rate-limit";

// ---------------------------------------------------------------------------
// Mocks — declarados ANTES de importar el módulo bajo test
// ---------------------------------------------------------------------------

vi.mock("@/lib/auth", () => ({
  requireCoach: vi.fn(async () => ({ id: "user-123" })),
  requireCoachPage: vi.fn(async () => ({ id: "user-123" })),
  getCurrentCoach: vi.fn(async () => ({ id: "user-123" })),
  coachDeLaRuta: vi.fn(async () => ({ user: { id: "user-123" }, respuesta: null })),
  requireUser: vi.fn(async () => ({ id: "user-123" })),
}));

let trainingPhaseCode: string | null = "base";
let microcycleType: string | null = "CARGA";

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => makeSupabase()),
}));

vi.mock("@/lib/ai/methodology-context", () => ({
  fetchMethodologyAiContextByPeriodizationId: vi.fn(async () => ({
    methodology_code: "polarized_80_20",
    methodology_name: "Polarizado 80/20",
    ai_system_instructions: "",
    phases: {
      base: {
        phase_focus: "",
        ai_guidance: "",
        weekly_pattern: "",
        warnings: [],
        tss_weekly_min: 200,
        tss_weekly_max: 400,
      },
    },
  })),
}));

vi.mock("@/lib/methodologies/queries", () => ({
  fetchMicrocycleZoneTargets: vi.fn(async () => new Map()),
}));

/** Solo nos interesa el campo `phase`/`isDeloadWeek` del input del motor. */
type SelectorCall = { phase: unknown; isDeloadWeek?: unknown };

/** Los slots que devuelve el motor (vacío = la ruta corta con 400 no_slots). */
let slotsDelMotor: unknown[] = [];

const selectWorkoutsForMicrocycleMock = vi.fn(async (input: SelectorCall) => {
  void input;
  return {
    slots: slotsDelMotor,
    warnings: [],
    eco: { total: 0, byDiscipline: {}, byZone: {} },
  };
});

vi.mock("@/lib/planning/workout-selector", () => ({
  selectWorkoutsForMicrocycle: (input: SelectorCall) =>
    selectWorkoutsForMicrocycleMock(input),
}));

vi.mock("@/lib/knowledge/search", () => ({
  searchKnowledge: vi.fn(async () => []),
}));

vi.mock("@/lib/logger", () => ({ logEvent: vi.fn() }));

// model-config: stub modelFor para evitar inicializar @ai-sdk/openai (que
// puede requerir env vars como OPENAI_API_KEY a import time).
// Mock PARCIAL: `modelFor` se stubea, pero el resto del módulo tiene que
// seguir vivo — `recordAiUsage` → `pricing.ts` deriva `MODEL_KEY_FOR_TASK` de
// aquí, y un mock total lo dejaba `undefined` al importar la ruta.
vi.mock("@/lib/ai/model-config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/model-config")>()),
  modelFor: vi.fn(() => ({})),
}));

vi.mock("ai", async (importOriginal) => ({
  // El resto del AI SDK real: `model-config` envuelve los modelos de Claude con `wrapLanguageModel`.
  ...(await importOriginal<typeof import("ai")>()), generateObject: vi.fn() }));

/** Lo que «escribe la IA» en cada llamada, en orden. */
const generateObjectGuardedMock = vi.fn();
vi.mock("@/lib/ai/generate-object-guarded", () => ({
  generateObjectGuarded: (...args: unknown[]) => generateObjectGuardedMock(...args),
}));
vi.mock("@/lib/ai/usage-recorder", () => ({ recordAiUsage: vi.fn(async () => {}) }));

// ---------------------------------------------------------------------------
// Import bajo test — DESPUÉS de los vi.mock
// ---------------------------------------------------------------------------

import { POST } from "./route";

// ---------------------------------------------------------------------------
// Fake supabase
// ---------------------------------------------------------------------------

const MICROCYCLE_ID = "11111111-1111-4111-8111-111111111111";

/** Lo que la ruta manda a `ai_workout_proposals`. */
const filasInsertadas: unknown[] = [];

function microcycleRow() {
  return {
    id: MICROCYCLE_ID,
    week_start: "2027-03-01",
    target_tss: 350,
    microcycle_type: microcycleType,
    mesocycles: {
      id: "meso-1",
      phase_id: 2,
      training_phases:
        trainingPhaseCode === null ? null : { code: trainingPhaseCode, name: "X" },
      periodizations: {
        id: "per-1",
        name: "Plan",
        athlete_id: "ath-1",
        methodology_id: "met-1",
        athletes: {
          id: "ath-1",
          first_name: "A",
          last_name: "B",
          weekly_hours_target: 10,
          coach_id: "user-123",
          available_days: [1, 2, 3, 4, 5, 6],
          athlete_discipline_levels: [
            { disciplines: { code: "carrera" }, athlete_levels: { n: 5 } },
          ],
        },
      },
    },
  };
}

function makeSupabase() {
  function builder(table: string) {
    const exec = () => {
      if (table === "microcycles") {
        return Promise.resolve({ data: microcycleRow(), error: null });
      }
      if (table === "workout_assignments") {
        return Promise.resolve({ data: [], error: null });
      }
      if (table === "workout_tags") {
        return Promise.resolve({ data: [], error: null });
      }
      return Promise.resolve({ data: [], error: null });
    };

    const api = {
      select: () => api,
      eq: () => api,
      gte: () => api,
      in: () => api,
      limit: () => exec(),
      single: () => exec(),
      maybeSingle: () => exec(),
      insert: (rows: unknown[]) => {
        filasInsertadas.push(...rows);
        return Promise.resolve({ data: null, error: null });
      },
      then(
        onFulfilled?: (v: { data: unknown; error: unknown }) => unknown,
        onRejected?: (e: unknown) => unknown,
      ) {
        return exec().then(onFulfilled, onRejected);
      },
    };
    return api;
  }

  return {
    from: (table: string) => builder(table),
    auth: {
      getUser: async () => ({ data: { user: { id: "user-123" } }, error: null }),
    },
  };
}

function makeRequest(): Request {
  return new Request("http://localhost/api/ai/generate-week-v2", {
    method: "POST",
    body: JSON.stringify({ microcycle_id: MICROCYCLE_ID }),
    headers: { "content-type": "application/json" },
  });
}

/** Ejecuta la ruta con ese training_phases.code y devuelve el `phase` que recibió el motor. */
async function phasePassedToSelector(dbCode: string | null): Promise<unknown> {
  trainingPhaseCode = dbCode;
  await POST(makeRequest());
  expect(selectWorkoutsForMicrocycleMock).toHaveBeenCalledTimes(1);
  return selectWorkoutsForMicrocycleMock.mock.calls[0]![0].phase;
}

/** Ejecuta la ruta con ese microcycle_type y devuelve el `isDeloadWeek` que recibió el motor. */
async function isDeloadWeekPassedToSelector(dbType: string | null): Promise<unknown> {
  microcycleType = dbType;
  await POST(makeRequest());
  expect(selectWorkoutsForMicrocycleMock).toHaveBeenCalledTimes(1);
  return selectWorkoutsForMicrocycleMock.mock.calls[0]![0].isDeloadWeek;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

beforeEach(() => {
  selectWorkoutsForMicrocycleMock.mockClear();
  generateObjectGuardedMock.mockReset();
  slotsDelMotor = [];
  filasInsertadas.length = 0;
  trainingPhaseCode = "base";
  microcycleType = "CARGA";
  // El rate-limit es un Map a nivel de módulo: resetear entre casos evita que
  // las llamadas repetidas del mismo user choquen con la ventana de 10/min.
  __resetRateLimitForTests();
});

describe("generate-week-v2 — la fase del mesociclo llega traducida al motor", () => {
  it("'base' → base", async () => {
    expect(await phasePassedToSelector("base")).toBe("base");
  });

  it("'especifico' → build (antes se planificaba como base)", async () => {
    expect(await phasePassedToSelector("especifico")).toBe("build");
  });

  it("'pico' → peak (antes se planificaba como base)", async () => {
    expect(await phasePassedToSelector("pico")).toBe("peak");
  });

  it("'descarga' → taper (antes se planificaba como base)", async () => {
    expect(await phasePassedToSelector("descarga")).toBe("taper");
  });

  it("'transicion' → recovery", async () => {
    expect(await phasePassedToSelector("transicion")).toBe("recovery");
  });

  it("'mantenimiento' → base (bloque de sostenimiento)", async () => {
    expect(await phasePassedToSelector("mantenimiento")).toBe("base");
  });

  it("sin fase en el mesociclo → base (fallback seguro)", async () => {
    expect(await phasePassedToSelector(null)).toBe("base");
  });

  it("NUNCA pasa el código español crudo al motor", async () => {
    for (const code of ["especifico", "pico", "descarga", "transicion", "mantenimiento"]) {
      selectWorkoutsForMicrocycleMock.mockClear();
      expect(await phasePassedToSelector(code)).not.toBe(code);
    }
  });
});

/**
 * REGRESIÓN: la ruta llamaba a selectWorkoutsForMicrocycle SIN pasar
 * isDeloadWeek (default false en workout-selector.ts), y su SELECT de
 * `microcycles` ni siquiera traía `microcycle_type`. Resultado: toda semana de
 * descarga (REC/RECU/AJUSTE) generada con el botón "generar semana IA"
 * intentaba SUBIR peldaño en vez de bajarlo.
 *
 * Mismo criterio que isDeloadWeekType (lib/periodization/assign-catalog-workouts.ts):
 * REC/RECU son descarga real y AJUSTE es la semana recortada del taper.
 */
describe("generate-week-v2 — isDeloadWeek llega al motor según microcycle_type", () => {
  it("'REC' → true (descarga)", async () => {
    expect(await isDeloadWeekPassedToSelector("REC")).toBe(true);
  });

  it("'RECU' → true (descarga)", async () => {
    expect(await isDeloadWeekPassedToSelector("RECU")).toBe(true);
  });

  it("'AJUSTE' → true (taper recortado)", async () => {
    expect(await isDeloadWeekPassedToSelector("AJUSTE")).toBe(true);
  });

  it("'CARGA' → false", async () => {
    expect(await isDeloadWeekPassedToSelector("CARGA")).toBe(false);
  });

  it("'IMPACTO' → false", async () => {
    expect(await isDeloadWeekPassedToSelector("IMPACTO")).toBe(false);
  });

  it("sin microcycle_type (null) → false", async () => {
    expect(await isDeloadWeekPassedToSelector(null)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// LA LEY DURA sobre lo que escribe la IA
// ---------------------------------------------------------------------------

/** Una sesión de carrera·Z5 de la IA con su bloque de trabajo de `trabajoS`. */
function sesionDeLaIA(trabajoS: number) {
  return {
    object: {
      name: "Z5",
      description: "Z5",
      structure: {
        blocks: [
          { duration_s: 600, zone_code: "Z1", discipline_code: "carrera", notes: null },
          { duration_s: trabajoS, zone_code: "Z5", discipline_code: "carrera", notes: null },
          { duration_s: 600, zone_code: "Z1", discipline_code: "carrera", notes: null },
        ],
      },
      meta: {
        discipline_code: "carrera",
        primary_zone: "Z5",
        level_n: 5,
        objective_code: "desarrollo_generico",
        tags: [],
        total_duration_s: 1200 + trabajoS,
      },
      rationale: "r",
    },
    usage: {},
  };
}

describe("generate-week-v2 — la ley dura sobre cada sesión de la IA", () => {
  beforeEach(() => {
    // Un slot sin entreno del catálogo: lo escribe la IA.
    slotsDelMotor = [
      {
        dayOfWeek: 2,
        disciplineCode: "carrera",
        zoneCode: "Z5",
        plannedDurationSeconds: 1800,
        selectionReason: "sin catálogo",
        workoutId: null,
      },
    ];
  });

  it("legal a la primera: se guarda, con una sola llamada", async () => {
    generateObjectGuardedMock.mockResolvedValue(sesionDeLaIA(240));
    const res = await POST(makeRequest());
    expect(res.status).toBe(200);
    expect(generateObjectGuardedMock).toHaveBeenCalledTimes(1);
    expect(filasInsertadas).toHaveLength(1);
  });

  it("ilegal y luego legal: UN reintento con las violaciones, y se guarda la legal", async () => {
    generateObjectGuardedMock.mockResolvedValueOnce(sesionDeLaIA(1200)).mockResolvedValueOnce(sesionDeLaIA(240));
    const res = await POST(makeRequest());
    expect(res.status).toBe(200);
    expect(generateObjectGuardedMock).toHaveBeenCalledTimes(2);
    const segundo = generateObjectGuardedMock.mock.calls[1]![0] as { prompt: string };
    expect(segundo.prompt).toMatch(/NO vale por esto:\n- tramo (continuo )?de 20' en Z5/);
    expect(filasInsertadas).toHaveLength(1);
    const fila = filasInsertadas[0] as { proposed_workout_structure: { blocks: Array<{ duration_s: number }> } };
    expect(fila.proposed_workout_structure.blocks[1]!.duration_s).toBe(240);
  });

  it("ilegal dos veces: NO se guarda, y se dice en `fallos`", async () => {
    generateObjectGuardedMock.mockResolvedValue(sesionDeLaIA(1200));
    const res = await POST(makeRequest());
    const body = (await res.json()) as { fallos: Array<{ familia: string; mensaje: string }> };
    expect(generateObjectGuardedMock).toHaveBeenCalledTimes(2);
    expect(filasInsertadas).toHaveLength(0);
    expect(res.status).toBe(502);
    expect(body.fallos[0]!.familia).toBe("ley_dura");
    expect(body.fallos[0]!.mensaje).toMatch(/no cumple la ley dura/);
  });
});
