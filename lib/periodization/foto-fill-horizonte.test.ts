/**
 * foto-fill-horizonte.test.ts — EL HORIZONTE DE MATERIALIZACIÓN, cableado.
 *
 * Lo que se prueba aquí es el EFECTO sobre la tabla (BD en memoria), no el
 * predicado: qué semanas acaban con `workout_assignments` escritas y qué
 * semanas se quedan como intención.
 *
 * Las tres propiedades que tienen que ser verdad:
 *   1. APAGADO (el default) ⇒ el motor escribe el calendario de TODAS las
 *      semanas del plan, bit a bit como hoy.
 *   2. ENCENDIDO ⇒ solo las semanas DENTRO del horizonte (la de hoy y la
 *      siguiente, con el default de doctrina = 2) reciben entrenos.
 *   3. ENCENDIDO ⇒ una semana que YA estaba materializada FUERA del horizonte
 *      no se desmaterializa: es un SUELO, no un techo.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

import { fillFotoGridCore, type SupabaseLike } from "./foto-fill-core";
import { HORIZONTE_ENV_FLAG } from "./doctrina-horizonte";

/* -------------------------------------------------------------------------- */
/* Fake Supabase respaldado por tablas en memoria                             */
/* -------------------------------------------------------------------------- */

type FakeRow = Record<string, unknown>;
type FakeTables = Record<string, FakeRow[]>;

function makeFakeSupabase(tables: FakeTables) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const from = (table: string): any => {
    const filters: Array<(r: FakeRow) => boolean> = [];
    let action: "select" | "update" | "delete" | "write" = "select";
    let patch: FakeRow = {};
    let payload: FakeRow[] = [];

    const run = (): { data: FakeRow[] | null; error: null } => {
      const src = tables[table] ?? (tables[table] = []);
      const matched = src.filter((r) => filters.every((f) => f(r)));
      if (action === "update") {
        for (const r of matched) Object.assign(r, patch);
        return { data: null, error: null };
      }
      if (action === "delete") {
        tables[table] = src.filter((r) => !matched.includes(r));
        return { data: null, error: null };
      }
      if (action === "write") {
        tables[table] = [...src, ...payload];
        return { data: null, error: null };
      }
      return { data: matched, error: null };
    };

    const asRows = (p: unknown): FakeRow[] => (Array.isArray(p) ? (p as FakeRow[]) : [p as FakeRow]);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const chain: any = {
      select: () => chain,
      order: () => chain,
      limit: () => chain,
      range: () => chain,
      eq: (col: string, val: unknown) => {
        filters.push((r) => r[col] === val);
        return chain;
      },
      in: (col: string, vals: unknown[]) => {
        filters.push((r) => vals.includes(r[col]));
        return chain;
      },
      is: (col: string, val: unknown) => {
        filters.push((r) => (r[col] ?? null) === val);
        return chain;
      },
      neq: (col: string, val: unknown) => {
        filters.push((r) => r[col] !== val);
        return chain;
      },
      not: (col: string, op: string, val: unknown) => {
        if (op === "is") filters.push((r) => (r[col] ?? null) !== val);
        return chain;
      },
      update: (p: FakeRow) => {
        action = "update";
        patch = p;
        return chain;
      },
      delete: () => {
        action = "delete";
        return chain;
      },
      upsert: (p: unknown) => {
        action = "write";
        payload = asRows(p);
        return chain;
      },
      insert: (p: unknown) => {
        action = "write";
        payload = asRows(p);
        return chain;
      },
      maybeSingle: async () => {
        const r = run();
        return { data: r.data?.[0] ?? null, error: r.error };
      },
      single: async () => {
        const r = run();
        return { data: r.data?.[0] ?? null, error: r.error };
      },
      then: (onOk: (v: unknown) => unknown, onErr?: (e: unknown) => unknown) =>
        Promise.resolve(run()).then(onOk, onErr),
    };
    return chain;
  };

  return { from, rpc: async () => ({ data: null, error: null }) } as unknown as SupabaseLike;
}

/* -------------------------------------------------------------------------- */
/* Fixture: 7 semanas consecutivas, hoy dentro de la primera                   */
/* -------------------------------------------------------------------------- */

/** Miércoles. La semana en curso arranca el lunes 2026-01-05. */
const HOY = new Date(2026, 0, 7, 12, 0, 0);

const MICRO_IDS = ["mc1", "mc2", "mc3", "mc4", "mc5", "mc6", "mc7"];
/** offset en semanas respecto a HOY: mc1 = 0 (en curso), mc7 = +6. */
const WEEK_STARTS = [
  "2026-01-05",
  "2026-01-12",
  "2026-01-19",
  "2026-01-26",
  "2026-02-02",
  "2026-02-09",
  "2026-02-16",
];

const ZONE_TARGETS = [
  { zone_code: "Z1", target_pct: 15 },
  { zone_code: "Z2", target_pct: 50 },
  { zone_code: "Z3", target_pct: 10 },
  { zone_code: "Z4", target_pct: 15 },
  { zone_code: "Z5", target_pct: 7 },
  { zone_code: "Z6", target_pct: 3 },
];
const CORE_ZONES = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6"] as const;
const DISCIPLINES = [
  { id: 1, code: "natacion" },
  { id: 2, code: "ciclismo" },
  { id: 3, code: "carrera" },
  { id: 4, code: "gimnasio" },
];
const ENDURANCE = DISCIPLINES.filter((d) => d.code !== "gimnasio");
const LEVEL_ID = 60;

/** zone_id sintético, único por (disciplina, zona) — igual que el resto de fakes. */
const zoneId = (discId: number, zi: number) => discId * 100 + zi + 1;

function makeTables(): FakeTables {
  return {
    periodizations: [{ id: "P1", athlete_id: "AT1" }],
    athletes: [{ id: "AT1", weekly_hours_target: 10, available_days: [1, 2, 3, 4, 5, 6] }],
    athlete_goal_events: [{ sport: "triathlon", distance: "olympic", periodization_id: "P1" }],
    athlete_discipline_levels: [{ discipline_id: 1 }, { discipline_id: 2 }, { discipline_id: 3 }],
    athlete_levels: [{ id: LEVEL_ID, n: 6 }],
    objectives: [{ id: 1, code: "desarrollo_progresion" }],
    coach_dial_overrides: [],
    periodization_day_preferences: [],
    training_phases: [
      { id: 1, code: "base" },
      { id: 2, code: "especifico" },
    ],
    mesocycles: [
      { id: "M1", periodization_id: "P1", loading_pattern: null, phase_id: 1 },
      { id: "M2", periodization_id: "P1", loading_pattern: null, phase_id: 2 },
    ],
    microcycles: MICRO_IDS.map((id, i) => ({
      id,
      microcycle_type: null,
      mesocycle_id: i < 4 ? "M1" : "M2",
      week_start: WEEK_STARTS[i],
      target_tss: 300,
      materialized_at: null,
    })),
    microcycle_zone_targets: MICRO_IDS.flatMap((id) =>
      ZONE_TARGETS.map((z) => ({ microcycle_id: id, ...z })),
    ),
    disciplines: DISCIPLINES,
    zones: ENDURANCE.flatMap((d) =>
      CORE_ZONES.map((code, zi) => ({ id: zoneId(d.id, zi), code, discipline_id: d.id })),
    ),
    // Catálogo: un entreno por (disciplina, zona) — suficiente para que el
    // motor resuelva cualquier celda de la rejilla sin degradar.
    workouts: ENDURANCE.flatMap((d) =>
      CORE_ZONES.map((_code, zi) => ({
        id: d.id * 100 + zi + 1,
        variation_index: 1,
        hardness: null,
        workout_blocks: {
          discipline_id: d.id,
          zone_id: zoneId(d.id, zi),
          objective_id: 1,
          level_id: LEVEL_ID,
          estimated_tss: 50,
          family_id: null,
          hardness_span: null,
          progression_semantics: null,
        },
      })),
    ),
    microcycle_plan_volume: [],
    microcycle_zone_distribution: [],
    workout_assignments: [],
    plan_warnings: [],
  };
}

/** Semanas (microcycle_id) que acabaron con calendario escrito. */
function semanasConEntrenos(tables: FakeTables): string[] {
  const ids = new Set(
    (tables.workout_assignments ?? []).map((r) => String(r.microcycle_id)),
  );
  return MICRO_IDS.filter((id) => ids.has(id));
}

/* -------------------------------------------------------------------------- */
/* Tests                                                                       */
/* -------------------------------------------------------------------------- */

describe("fillFotoGridCore · horizonte de materialización", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(HOY);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("APAGADO (default) — escribe el calendario de TODAS las semanas, como hoy", async () => {
    const tables = makeTables();
    const result = await fillFotoGridCore(makeFakeSupabase(tables), "P1", "overwrite");

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.assignmentsCreated ?? 0).toBeGreaterThan(0);
    // Las 7, incluida la que está a mes y medio vista.
    expect(semanasConEntrenos(tables)).toEqual(MICRO_IDS);
  });

  it("APAGADO — no hay NI UNA lectura de más: el apagado es estructural, no una promesa", async () => {
    const contarAccesos = async (encendido: boolean) => {
      if (encendido) vi.stubEnv(HORIZONTE_ENV_FLAG, "1");
      const supabase = makeFakeSupabase(makeTables());
      const spy = vi.spyOn(supabase, "from");
      await fillFotoGridCore(supabase, "P1", "overwrite");
      const n = spy.mock.calls.filter((c) => c[0] === "workout_assignments").length;
      spy.mockRestore();
      vi.unstubAllEnvs();
      return n;
    };

    const apagado = await contarAccesos(false);
    const encendido = await contarAccesos(true);

    // La ÚNICA lectura que añade el horizonte es «¿qué semanas están ya
    // materializadas?». Apagado, esa consulta no existe: el motor hace
    // exactamente las mismas llamadas que hacía antes de que este código
    // existiera.
    expect(encendido).toBe(apagado + 1);
  });

  it("ENCENDIDO — solo las 2 semanas del horizonte reciben entrenos; el resto queda como INTENCIÓN", async () => {
    vi.stubEnv(HORIZONTE_ENV_FLAG, "1");
    const tables = makeTables();
    const result = await fillFotoGridCore(makeFakeSupabase(tables), "P1", "overwrite");

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    // mc1 = semana en curso, mc2 = la siguiente. Nada más.
    expect(semanasConEntrenos(tables)).toEqual(["mc1", "mc2"]);

    // Y la INTENCIÓN de las otras cinco sigue ahí: la rejilla NO se trocea, así
    // que la Foto sigue pintando el plan largo entero.
    const semanasConRejilla = new Set(
      (tables.microcycle_zone_distribution ?? []).map((r) => String(r.microcycle_id)),
    );
    for (const id of MICRO_IDS) expect(semanasConRejilla.has(id)).toBe(true);
  });

  it("ENCENDIDO — una semana YA materializada FUERA del horizonte NO se desmaterializa (es un SUELO)", async () => {
    vi.stubEnv(HORIZONTE_ENV_FLAG, "1");
    const tables = makeTables();
    // mc5 (a un mes vista) ya tenía calendario: una sesión del motor de una
    // pasada anterior y otra que puso el coach a mano.
    tables.workout_assignments = [
      {
        id: "wa-motor-mc5",
        microcycle_id: "mc5",
        workout_id: 202,
        scheduled_date: "2026-02-03",
        status: "planned",
        planned_tss: 50,
        is_manual_override: false,
        generated_status: null,
      },
      {
        id: "wa-coach-mc5",
        microcycle_id: "mc5",
        workout_id: 203,
        scheduled_date: "2026-02-05",
        status: "planned",
        planned_tss: null,
        is_manual_override: true,
        generated_status: null,
      },
    ];

    const result = await fillFotoGridCore(makeFakeSupabase(tables), "P1", "overwrite");
    expect(result.ok).toBe(true);

    // mc5 sigue teniendo entrenos: entra en el alcance por el suelo.
    expect(semanasConEntrenos(tables)).toEqual(["mc1", "mc2", "mc5"]);
    // Y lo del coach sigue intacto, con su marca.
    const delCoach = (tables.workout_assignments ?? []).find((r) => r.id === "wa-coach-mc5");
    expect(delCoach).toBeDefined();
    expect(delCoach!.is_manual_override).toBe(true);
  });
});

describe("assignCatalogWorkouts · EL SELLO (microcycles.materialized_at)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(HOY);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  const sello = (tables: FakeTables, id: string) =>
    (tables.microcycles ?? []).find((m) => m.id === id)?.materialized_at ?? null;

  it("quien materializa, sella: la semana escrita se queda con la fecha", async () => {
    const tables = makeTables();
    await fillFotoGridCore(makeFakeSupabase(tables), "P1", "overwrite");

    for (const id of MICRO_IDS) {
      expect(sello(tables, id)).toBe(HOY.toISOString());
    }
  });

  it("el sello es un HECHO, no un estado: solo se sella lo que de verdad se escribió", async () => {
    vi.stubEnv(HORIZONTE_ENV_FLAG, "1");
    const tables = makeTables();
    await fillFotoGridCore(makeFakeSupabase(tables), "P1", "overwrite");

    // Las dos del horizonte llevan fecha…
    expect(sello(tables, "mc1")).toBe(HOY.toISOString());
    expect(sello(tables, "mc2")).toBe(HOY.toISOString());
    // …y las que se quedaron como intención siguen sin sellar. NULL = nunca.
    for (const id of ["mc3", "mc4", "mc5", "mc6", "mc7"]) {
      expect(sello(tables, id)).toBeNull();
    }
  });
});
