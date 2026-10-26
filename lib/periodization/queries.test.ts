/**
 * Tests for `fetchPeriodizationById` (bugfix/periodizacion-404-fetchperiodizationbyid-q1).
 *
 * Fija la conducta NUEVA tras el arreglo del 404 mentiroso
 * (`app/(app)/periodization/[id]/objetivos/page.tsx` y `.../page.tsx`
 * llamaban `notFound()` sobre CUALQUIER `null`, sin distinguir "no existe" de
 * "la consulta falló"):
 *
 *   - Un error de Postgres/PostgREST en cualquiera de las tres consultas Q1
 *     (periodización+atleta / mesociclos / microciclos) se PROPAGA como
 *     excepción — ya NO se traga en un `return null`.
 *   - Fila genuinamente ausente (id inexistente, o el atleta oculto por RLS
 *     — `athletes!inner` no devuelve fila) SIGUE devolviendo `null`.
 *   - Un camino feliz mínimo (1 mesociclo, 1 microciclo, sin asignaciones)
 *     prueba que partir Q1 en tres consultas planas (Q1a/Q1b/Q1c) reensambla
 *     EXACTAMENTE la misma forma `PeriodizationDetail` que antes — es un
 *     refactor interno, no un cambio de contrato.
 *
 * Cliente Supabase falso: mismo patrón que `lib/periodization/fetch-foto.test.ts`
 * (builder por tabla con `select/eq/in/order/maybeSingle` + protocolo
 * thenable), extendido para poder inyectar un ERROR por tabla.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PeriodizationDetail } from "./queries";

/* -------------------------------------------------------------------------- */
/* Fake supabase                                                              */
/* -------------------------------------------------------------------------- */

interface FakeError {
  code: string;
  message: string;
}

interface TableConfig {
  rows: Array<Record<string, unknown>>;
  error?: FakeError | null;
  /**
   * Devuelve este error SOLO en la PRIMERA llamada a esta tabla dentro de un
   * `fakeClient(...)`; las siguientes llamadas se comportan con `rows`
   * normalmente. Modela "el SELECT con la columna nueva falla 42703 → el
   * reintento sin ella funciona" (patrón `isMissingColumnError`) sin tener
   * que distinguir el string de `select(...)` — el fake lo ignora (ver
   * `select()` más abajo), así que no puede diferenciar QUÉ variante del
   * select se pidió, solo CUÁNTAS veces se llamó a la tabla.
   */
  errorOnce?: FakeError | null;
}

type Tables = Record<string, TableConfig>;

function fakeClient(tables: Tables) {
  const errorOnceConsumed = new Set<string>();

  function builder(table: string) {
    const cfg: TableConfig = tables[table] ?? { rows: [] };
    const eqFilters: Array<{ col: string; val: unknown }> = [];
    const inFilters: Array<{ col: string; vals: unknown[] }> = [];
    let singleMode: "single" | "maybeSingle" | null = null;

    function applyFilters(): Array<Record<string, unknown>> {
      let out = cfg.rows;
      for (const f of eqFilters) out = out.filter((r) => r[f.col] === f.val);
      for (const f of inFilters) {
        const set = new Set(f.vals);
        out = out.filter((r) => set.has(r[f.col]));
      }
      return out;
    }

    function exec(): { data: unknown; error: FakeError | null } {
      if (cfg.errorOnce && !errorOnceConsumed.has(table)) {
        errorOnceConsumed.add(table);
        return { data: null, error: cfg.errorOnce };
      }
      if (cfg.error) return { data: null, error: cfg.error };
      const rows = applyFilters();
      if (singleMode) return { data: rows[0] ?? null, error: null };
      return { data: rows, error: null };
    }

    const api = {
      select(_cols?: string) {
        void _cols;
        return api;
      },
      eq(col: string, val: unknown) {
        eqFilters.push({ col, val });
        return api;
      },
      in(col: string, vals: unknown[]) {
        inFilters.push({ col, vals });
        return api;
      },
      order(_col?: string, _opts?: unknown) {
        void _col;
        void _opts;
        return api;
      },
      limit(_n: number) {
        void _n;
        return api;
      },
      // Las asignaciones y los ítems de fuerza paginan (`leerTodas`): aquí
      // caben en una página, así que basta con no romper la cadena.
      range(_desde: number, _hasta: number) {
        void _desde;
        void _hasta;
        return api;
      },
      async single() {
        singleMode = "single";
        return exec();
      },
      async maybeSingle() {
        singleMode = "maybeSingle";
        return exec();
      },
      then(
        onFulfilled?: (v: { data: unknown; error: unknown }) => unknown,
        onRejected?: (e: unknown) => unknown,
      ) {
        return Promise.resolve(exec()).then(onFulfilled, onRejected);
      },
    };
    return api;
  }

  return {
    from: (t: string) => builder(t),
    auth: { getUser: async () => ({ data: { user: { id: "coach-user-1" } } }) },
  };
}

const clientRef = vi.hoisted(() => ({ client: null as unknown }));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => clientRef.client),
}));

const { fetchPeriodizationById } = await import("./queries");

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                   */
/* -------------------------------------------------------------------------- */

const PERIODIZATION_ID = "00d6cfc5-10dc-4683-a757-c305ca94eafb";
const ATHLETE_ID = "athlete-1";
const MESO_ID = "meso-1";
const MICRO_ID = "micro-1";

function baseTables(overrides: Partial<Tables> = {}): Tables {
  return {
    training_phases: {
      rows: [{ id: 1, code: "base", name: "Base", order_index: 1, color_hex: "#111111" }],
    },
    disciplines: { rows: [] },
    athlete_levels: { rows: [] },
    periodizations: {
      rows: [
        {
          id: PERIODIZATION_ID,
          name: "Ironman Vitoria 2027",
          start_date: "2027-01-04",
          end_date: "2027-09-12",
          notes: null,
          preferences_text: "Poco tiempo entre semana; priorizar rodillo los martes.",
          created_at: "2026-01-01T00:00:00Z",
          methodology_id: null,
          athletes: {
            id: ATHLETE_ID,
            first_name: "Test",
            last_name: "Athlete",
            weekly_hours_target: 10,
            available_days: null,
            athlete_discipline_levels: [],
          },
        },
      ],
    },
    mesocycles: {
      rows: [
        {
          id: MESO_ID,
          periodization_id: PERIODIZATION_ID,
          phase_id: 1,
          start_date: "2027-01-04",
          end_date: "2027-02-01",
          order_index: 1,
          notes: null,
          weekly_hours_target: null,
          coach_block_mode: null,
        },
      ],
    },
    microcycles: {
      rows: [
        {
          id: MICRO_ID,
          mesocycle_id: MESO_ID,
          week_start: "2027-01-04",
          notes: null,
          target_tss: null,
          microcycle_type: null,
        },
      ],
    },
    workout_assignments: { rows: [] },
    strength_session_items: { rows: [] },
    workouts: { rows: [] },
    workout_sessions: { rows: [] },
    ...overrides,
  };
}

beforeEach(() => {
  clientRef.client = null;
});

/* -------------------------------------------------------------------------- */
/* Fila ausente → null                                                       */
/* -------------------------------------------------------------------------- */

describe("fetchPeriodizationById — fila ausente", () => {
  it("devuelve null si el id no existe (0 filas, sin error — .maybeSingle())", async () => {
    clientRef.client = fakeClient(baseTables({ periodizations: { rows: [] } }));
    const result = await fetchPeriodizationById(PERIODIZATION_ID);
    expect(result).toBeNull();
  });

  it("devuelve null si el atleta no es visible por RLS (athletes!inner no matchea)", async () => {
    // Simula lo que hace `athletes!inner` cuando la RLS de `athletes` oculta
    // la fila: PostgREST excluye la periodización entera (inner join) — el
    // fake no re-implementa el join, así que lo modelamos con 0 filas, igual
    // que el caso de arriba (mismo resultado observable: null, sin error).
    clientRef.client = fakeClient(baseTables({ periodizations: { rows: [] } }));
    const result = await fetchPeriodizationById(PERIODIZATION_ID);
    expect(result).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* Error de Postgres → excepción (NO null)                                   */
/* -------------------------------------------------------------------------- */

describe("fetchPeriodizationById — error de Postgres en Q1", () => {
  it("query1a (periodización+atleta): 57014 → LANZA, no devuelve null", async () => {
    clientRef.client = fakeClient(
      baseTables({
        periodizations: {
          rows: [],
          error: { code: "57014", message: "canceling statement due to statement timeout" },
        },
      }),
    );
    await expect(fetchPeriodizationById(PERIODIZATION_ID)).rejects.toThrow(
      /query1a/,
    );
  });

  it("query1b (mesociclos): 57014 → LANZA, no devuelve null", async () => {
    clientRef.client = fakeClient(
      baseTables({
        mesocycles: {
          rows: [],
          error: { code: "57014", message: "canceling statement due to statement timeout" },
        },
      }),
    );
    await expect(fetchPeriodizationById(PERIODIZATION_ID)).rejects.toThrow(
      /query1b/,
    );
  });

  it("query1c (microciclos): 57014 → LANZA, no devuelve null", async () => {
    clientRef.client = fakeClient(
      baseTables({
        microcycles: {
          rows: [],
          error: { code: "57014", message: "canceling statement due to statement timeout" },
        },
      }),
    );
    await expect(fetchPeriodizationById(PERIODIZATION_ID)).rejects.toThrow(
      /query1c/,
    );
  });

  it("un error NO-57014 (p.ej. de conexión) también LANZA — no solo el timeout", async () => {
    clientRef.client = fakeClient(
      baseTables({
        periodizations: {
          rows: [],
          error: { code: "08006", message: "connection failure" },
        },
      }),
    );
    await expect(fetchPeriodizationById(PERIODIZATION_ID)).rejects.toThrow();
  });
});

/* -------------------------------------------------------------------------- */
/* Camino feliz — la forma sigue siendo EXACTAMENTE PeriodizationDetail       */
/* -------------------------------------------------------------------------- */

describe("fetchPeriodizationById — camino feliz (Q1a/Q1b/Q1c reensamblan igual que el embed anidado)", () => {
  it("devuelve el plan con su mesociclo y microciclo anidados", async () => {
    clientRef.client = fakeClient(baseTables());
    const result = (await fetchPeriodizationById(
      PERIODIZATION_ID,
    )) as PeriodizationDetail;

    expect(result).not.toBeNull();
    expect(result.id).toBe(PERIODIZATION_ID);
    expect(result.athlete.id).toBe(ATHLETE_ID);
    // bugfix/periodizacion-preferences-text-hueco: la columna nueva
    // (periodizations.preferences_text) viaja en Q1a (la consulta ligera,
    // NO en mesociclos/microciclos) y llega intacta hasta PeriodizationDetail
    // — este es el "reabrir el diálogo" del ciclo guardar→cerrar→reabrir:
    // createPeriodization/updatePeriodization YA escribían bien la columna
    // (verificado leyendo app/(app)/periodization/actions.ts); el hueco
    // estaba SOLO en la lectura, aquí.
    expect(result.preferences_text).toBe(
      "Poco tiempo entre semana; priorizar rodillo los martes.",
    );
    expect(result.mesocycles).toHaveLength(1);
    expect(result.mesocycles[0].id).toBe(MESO_ID);
    expect(result.mesocycles[0].phase.code).toBe("base");
    expect(result.mesocycles[0].microcycles).toHaveLength(1);
    expect(result.mesocycles[0].microcycles[0].id).toBe(MICRO_ID);
    expect(result.mesocycles[0].microcycles[0].assignments).toEqual([]);
  });

  it("plan sin mesociclos todavía: no consulta microciclos y devuelve mesocycles: []", async () => {
    clientRef.client = fakeClient(
      baseTables({ mesocycles: { rows: [] }, microcycles: { rows: [] } }),
    );
    const result = (await fetchPeriodizationById(
      PERIODIZATION_ID,
    )) as PeriodizationDetail;
    expect(result).not.toBeNull();
    expect(result.mesocycles).toEqual([]);
  });
});

/* -------------------------------------------------------------------------- */
/* preferences_text — columna nueva (migración                              */
/* 20260809125251_periodization_preferences_text.sql), select defensivo     */
/* -------------------------------------------------------------------------- */

describe("fetchPeriodizationById — preferences_text", () => {
  it("null cuando el coach aún no ha escrito preferencias (columna presente, valor null)", async () => {
    clientRef.client = fakeClient(
      baseTables({
        periodizations: {
          rows: [
            {
              ...baseTables().periodizations.rows[0],
              preferences_text: null,
            },
          ],
        },
      }),
    );
    const result = (await fetchPeriodizationById(
      PERIODIZATION_ID,
    )) as PeriodizationDetail;
    expect(result).not.toBeNull();
    expect(result.preferences_text).toBeNull();
  });

  it("defensivo: si el SELECT con preferences_text falla 42703 (migración sin aplicar), reintenta y NO tira la ficha del plan a una excepción", async () => {
    // `errorOnce` en la tabla `periodizations`: la PRIMERA llamada (el SELECT
    // que pide `preferences_text`) falla con 42703 — el fake no distingue el
    // string de `select(...)` (lo ignora, ver `select()` más arriba), así
    // que NO puede modelar que el segundo SELECT (BASE_SELECT, sin la
    // columna) devolvería un objeto sin la key `preferences_text` — solo
    // puede probar que la función NO SE ROMPE ante el 42703 y sigue
    // devolviendo el resto del plan. Que `BASE_SELECT` en queries.ts
    // realmente omite la columna (y por tanto Postgrest de verdad no la
    // traería) se verifica leyendo el código, no con este fake; el `?? null`
    // en el ensamblado final (`raw.preferences_text ?? null`) es lo que
    // normaliza esa ausencia real a `null` en producción.
    clientRef.client = fakeClient(
      baseTables({
        periodizations: {
          rows: baseTables().periodizations.rows,
          errorOnce: { code: "42703", message: 'column "preferences_text" does not exist' },
        },
      }),
    );
    const result = (await fetchPeriodizationById(
      PERIODIZATION_ID,
    )) as PeriodizationDetail;
    // Lo que SÍ prueba este test: el 42703 en Q1a no se propaga como
    // excepción (el retry lo absorbe) y el resto del plan llega intacto —
    // un 42703 real habría hecho `throwOnQueryError` lanzar, igual que
    // cualquier OTRO error no absorbido (ver el bloque de arriba).
    expect(result).not.toBeNull();
    expect(result.id).toBe(PERIODIZATION_ID);
    expect(result.mesocycles).toHaveLength(1);
  });

  it("un 42703 en la tabla mesocycles (NO periodizations) sigue lanzando — el fallback es SOLO para preferences_text en Q1a", async () => {
    // Guardarraíl: `isMissingColumnError` no debe convertirse en un "trágate
    // cualquier 42703" genérico. Un 42703 en mesocycles (columna real
    // ausente por otra razón) tiene que seguir propagándose como excepción
    // (comportamiento ya fijado en el bloque "error de Postgres en Q1" de
    // arriba) — este test solo confirma que añadir el fallback de Q1a no lo
    // rompió.
    clientRef.client = fakeClient(
      baseTables({
        mesocycles: {
          rows: [],
          error: { code: "42703", message: 'column "some_column" does not exist' },
        },
      }),
    );
    await expect(fetchPeriodizationById(PERIODIZATION_ID)).rejects.toThrow(
      /query1b/,
    );
  });
});

/* -------------------------------------------------------------------------- */
/* data_issues — Q2/Q3a/Q3b (regla 2: colecciona el fallo, la UI lo pinta)   */
/* -------------------------------------------------------------------------- */
//
// A diferencia de Q1 (arriba: un error ahí es "el plan no existe con
// seguridad" y se PROPAGA), Q2/Q3a/Q3b son consultas SECUNDARIAS: Q1 ya
// confirmó que el plan existe, así que un 57014 aquí no debe tirar el
// detalle a un 404. Pero el bug real es que antes degradaban EN SILENCIO —
// un plan con asignaciones de verdad se pintaba con `assignments: []` en
// cada microciclo, EXACTAMENTE igual que un plan recién creado. Ahora el
// fallo se COLECCIONA en `data_issues` para que la interfaz lo pinte.

const ASSIGNMENT_WITH_WORKOUT = {
  id: "a1",
  microcycle_id: MICRO_ID,
  scheduled_date: "2027-01-04",
  scheduled_time: null,
  workout_id: 1,
  session_id: null,
  custom_description: null,
  status: "planned",
  athlete_feedback: null,
  athlete_rpe: null,
  athlete_feeling: null,
  override_warmup_session_id: null,
  override_cooldown_session_id: null,
  planned_tss: null,
  generated_status: null,
};

const ASSIGNMENT_WITH_SESSION = {
  ...ASSIGNMENT_WITH_WORKOUT,
  id: "a2",
  workout_id: null,
  session_id: "S1",
};

const WORKOUT_ROW = {
  id: 1,
  description: "Rodaje Z2",
  variation_index: 1,
  structure: null,
  source: null,
  parent_workout_id: null,
  workout_blocks: null,
};

const SESSION_ROW = {
  id: "S1",
  name: "Sesión combinada",
  notes: null,
  total_duration_estimate_s: 3600,
  disciplines: { id: 1, code: "natacion", name: "Natación" },
  session_segments: [],
};

describe("fetchPeriodizationById — data_issues (Q2 asignaciones)", () => {
  it("57014 en workout_assignments → NO lanza, pero data_issues lo recoge (assignments: [] NO es 'plan vacío')", async () => {
    clientRef.client = fakeClient(
      baseTables({
        workout_assignments: {
          rows: [],
          error: { code: "57014", message: "canceling statement due to statement timeout" },
        },
      }),
    );
    const result = (await fetchPeriodizationById(PERIODIZATION_ID)) as PeriodizationDetail;
    expect(result).not.toBeNull();
    // Degrada con gracia — sigue pintando el esqueleto del plan.
    expect(result.mesocycles[0].microcycles[0].assignments).toEqual([]);
    // Pero el fallo NO desapareció.
    expect(result.data_issues).toBeDefined();
    expect(result.data_issues!.map((i) => i.query)).toContain("assignments");
    expect(result.data_issues!.find((i) => i.query === "assignments")!.message).toContain("57014");
  });

  it("camino feliz con asignaciones reales → data_issues VACÍO (no es 'siempre hay un issue')", async () => {
    clientRef.client = fakeClient(
      baseTables({
        workout_assignments: { rows: [ASSIGNMENT_WITH_WORKOUT] },
        workouts: { rows: [WORKOUT_ROW] },
      }),
    );
    const result = (await fetchPeriodizationById(PERIODIZATION_ID)) as PeriodizationDetail;
    expect(result).not.toBeNull();
    expect(result.data_issues).toEqual([]);
    expect(result.mesocycles[0].microcycles[0].assignments).toHaveLength(1);
    expect(result.mesocycles[0].microcycles[0].assignments[0].workout?.id).toBe(1);
  });
});

describe("fetchPeriodizationById — data_issues (Q3a workouts / Q3b sessions)", () => {
  it("57014 en workouts (Q3a) → la asignación afectada queda con workout: null, Y data_issues lo recoge", async () => {
    clientRef.client = fakeClient(
      baseTables({
        workout_assignments: { rows: [ASSIGNMENT_WITH_WORKOUT] },
        workouts: {
          rows: [],
          error: { code: "57014", message: "canceling statement due to statement timeout" },
        },
      }),
    );
    const result = (await fetchPeriodizationById(PERIODIZATION_ID)) as PeriodizationDetail;
    expect(result).not.toBeNull();
    const assignment = result.mesocycles[0].microcycles[0].assignments[0];
    expect(assignment.workout).toBeNull();
    expect(result.data_issues!.map((i) => i.query)).toContain("workouts");
  });

  it("57014 en workout_sessions (Q3b) → la asignación afectada queda con session: null, Y data_issues lo recoge", async () => {
    clientRef.client = fakeClient(
      baseTables({
        workout_assignments: { rows: [ASSIGNMENT_WITH_SESSION] },
        workout_sessions: {
          rows: [],
          error: { code: "08006", message: "connection failure" },
        },
      }),
    );
    const result = (await fetchPeriodizationById(PERIODIZATION_ID)) as PeriodizationDetail;
    expect(result).not.toBeNull();
    const assignment = result.mesocycles[0].microcycles[0].assignments[0];
    expect(assignment.session).toBeNull();
    expect(result.data_issues!.map((i) => i.query)).toContain("sessions");
  });

  it("camino feliz con sesión real → data_issues VACÍO y session resuelta", async () => {
    clientRef.client = fakeClient(
      baseTables({
        workout_assignments: { rows: [ASSIGNMENT_WITH_SESSION] },
        workout_sessions: { rows: [SESSION_ROW] },
      }),
    );
    const result = (await fetchPeriodizationById(PERIODIZATION_ID)) as PeriodizationDetail;
    expect(result).not.toBeNull();
    expect(result.data_issues).toEqual([]);
    expect(result.mesocycles[0].microcycles[0].assignments[0].session?.id).toBe("S1");
  });
});

describe("fetchPeriodizationById — las piezas POR DEFECTO del bloque (Q3c, 26-oct)", () => {
  const CON_PIEZAS = {
    ...WORKOUT_ROW,
    workout_blocks: {
      id: 7,
      target_duration_seconds: 1800,
      target_volume_meters: null,
      progression_rules: null,
      default_warmup_session_id: "CAL",
      default_cooldown_session_id: "VUELTA",
      is_whole_workout: false,
      disciplines: { code: "ciclismo" },
      zones: { code: "Z4" },
      objectives: null,
      athlete_levels: { n: 5 },
    },
  };
  const pieza = (id: string, texto: string) => ({
    ...SESSION_ROW,
    id,
    session_segments: [
      { id: `${id}-1`, position: 1, segment_kind: "warmup", custom_description: texto, duration_seconds: 600, volume_meters: null, notes: null, swim_role: null, disciplines: null, workouts: null },
    ],
  });

  it("las trae con sus series en `piezas_del_bloque` (y el bloque dice si es la sesión entera)", async () => {
    clientRef.client = fakeClient(
      baseTables({
        workout_assignments: { rows: [ASSIGNMENT_WITH_WORKOUT] },
        workouts: { rows: [CON_PIEZAS] },
        workout_sessions: { rows: [pieza("CAL", "10' Z1"), pieza("VUELTA", "5' Z1")] },
      }),
    );
    const result = (await fetchPeriodizationById(PERIODIZATION_ID)) as PeriodizationDetail;
    const a = result.mesocycles[0].microcycles[0].assignments[0];
    expect(result.data_issues).toEqual([]);
    expect(a.workout?.block?.is_whole_workout).toBe(false);
    expect(a.piezas_del_bloque?.calentamiento?.segments.map((s) => s.custom_description)).toEqual(["10' Z1"]);
    expect(a.piezas_del_bloque?.vuelta?.segments.map((s) => s.custom_description)).toEqual(["5' Z1"]);
  });

  it("si no se pueden leer, se dice (`piezas_del_bloque` en data_issues), no se cuentan en silencio", async () => {
    clientRef.client = fakeClient(
      baseTables({
        workout_assignments: { rows: [ASSIGNMENT_WITH_WORKOUT] },
        workouts: { rows: [CON_PIEZAS] },
        workout_sessions: { rows: [], error: { code: "57014", message: "timeout" } },
      }),
    );
    const result = (await fetchPeriodizationById(PERIODIZATION_ID)) as PeriodizationDetail;
    expect(result.data_issues!.map((i) => i.query)).toContain("piezas_del_bloque");
    expect(result.mesocycles[0].microcycles[0].assignments[0].piezas_del_bloque?.calentamiento).toBeNull();
  });
});
