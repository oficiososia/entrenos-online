/**
 * guarda-del-pasado.test.ts — LA GUARDA DEL PASADO (J8 · invariante F3), en los
 * CUATRO caminos de escritura del calendario.
 *
 * El P0 que fija (cazado POR PANTALLA, 2026-08-22): «Regenerar» reescribió las
 * 24 semanas VIVIDAS de un plan enteramente en el pasado — semanas con badge
 * «Vivida» llenas de contenido recién generado y la cola «Por validar» con
 * fechas de febrero. En un atleta real habría destruido el histórico, justo lo
 * que la progresión adaptativa necesita. La invariante existía COMO DISEÑO
 * (docs/specs/nucleo-rediseno/diseno.md, Pieza 1: «guarda dura sin opt-out»);
 * solo el duplicado de semana la aplicaba. Ahora la aplican los cuatro caminos:
 *
 *   1. `assignCatalogWorkouts`  — la guarda del MOTOR (semana vivida fuera del
 *      alcance SIEMPRE + grano de día en la semana en curso).
 *   2. `fillFotoGridCore`       — la guarda del ALCANCE
 *      (`calcularAlcanceDelCalendario`: filtra ANTES de intersectar).
 *   3. `resyncCalendarWithFotoCore` — mismo filtro sobre `staleMicrocycleIds`.
 *   4. `assignStrengthSessions` — ni semana vivida ni día vivido.
 *
 * VERIFICADO POR MUTACIÓN — quitar cada guarda tumba tests DISTINTOS:
 *   · quitar el filtro de alcance del motor (§ scopeIds)      → «aunque vengan
 *     en microcycleIds» y «J8: plan enteramente vivido».
 *   · quitar el grano de día del motor (delete o insert)      → «la semana en
 *     curso conserva los días ya vividos».
 *   · quitar el filtro de `calcularAlcanceDelCalendario`      → su describe
 *     PURO (el flujo entero seguiría protegido por el motor — doble cinturón —
 *     pero el test puro cae).
 *   · quitar el filtro de `resyncCalendarWithFotoCore`        → «un resync
 *     sobre SOLO semanas vividas ni arranca el motor» (espía del RPC).
 *   · quitar la guarda de `assignStrengthSessions`            → su describe.
 *
 * El reloj NO caduca: `today` se INYECTA en todas las llamadas (el patrón de
 * `weekTemporalState`), y además se congela el reloj a la época del fixture
 * (patrón foto-fill-horizonte) por si algún paso interno cayera a `todayIso()`.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

import { assignCatalogWorkouts } from "./assign-catalog-workouts";
import { assignStrengthSessions } from "./assign-strength-sessions";
import { fillFotoGridCore, calcularAlcanceDelCalendario, type SupabaseLike } from "./foto-fill-core";
import { resyncCalendarWithFotoCore } from "./calendar-drift";
import {
  makeFakeSupabase as makeFakeSupabaseCompartido,
  type FakeTables,
  type FakeRow,
} from "./test-helpers/fake-supabase";

/* -------------------------------------------------------------------------- */
/* Fixture: 4 semanas — dos vividas, una en curso, una futura                  */
/* -------------------------------------------------------------------------- */

/** HOY: miércoles de la semana de mc3. Se INYECTA — el test no puede caducar. */
const HOY = "2026-01-21";
/** El mismo instante, para congelar el reloj de los pasos no inyectables. */
const HOY_DATE = new Date(2026, 0, 21, 12, 0, 0);

const MICRO_IDS = ["mc1", "mc2", "mc3", "mc4"] as const;
/** mc1/mc2 VIVIDAS · mc3 EN CURSO (lunes 19) · mc4 FUTURA. */
const WEEK_STARTS: Record<(typeof MICRO_IDS)[number], string> = {
  mc1: "2026-01-05",
  mc2: "2026-01-12",
  mc3: "2026-01-19",
  mc4: "2026-01-26",
};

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
    athletes: [
      { id: "AT1", weekly_hours_target: 10, available_days: [1, 2, 3, 4, 5, 6], equipment_profile: null },
    ],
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
      { id: "M1", periodization_id: "P1", loading_pattern: null, phase_id: 1, order_index: 0 },
      { id: "M2", periodization_id: "P1", loading_pattern: null, phase_id: 2, order_index: 1 },
    ],
    microcycles: MICRO_IDS.map((id, i) => ({
      id,
      microcycle_type: null,
      mesocycle_id: i < 2 ? "M1" : "M2",
      week_start: WEEK_STARTS[id],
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
    // Catálogo: un entreno por (disciplina, zona) — el motor resuelve cualquier
    // celda sin degradar ni generar.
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

/** La FOTO ya sembrada (para llamar al motor DIRECTO, sin pasar por el fill). */
function seedFoto(tables: FakeTables, updatedAt = "2026-01-02T11:00:00.000Z"): void {
  tables.microcycle_zone_distribution = MICRO_IDS.flatMap((id) => [
    { microcycle_id: id, discipline_id: 3, zone_id: zoneId(3, 1), planned_sessions_count: 2, updated_at: updatedAt },
    { microcycle_id: id, discipline_id: 2, zone_id: zoneId(2, 1), planned_sessions_count: 1, updated_at: updatedAt },
  ]);
}

/** Fila con el shape EXACTO del motor (isEngineSeededAssignment ⇒ true). */
function engineRow(row: Partial<FakeRow> & { id: string; microcycle_id: string; scheduled_date: string }): FakeRow {
  return {
    workout_id: 999,
    session_id: null,
    scheduled_time: null,
    custom_description: null,
    planned_tss: 40,
    planned_duration_s: null,
    override_warmup_session_id: null,
    override_cooldown_session_id: null,
    generated_status: null,
    is_manual_override: false,
    status: "planned",
    created_at: "2026-01-02T10:00:00.000Z",
    ...row,
  };
}

function makeSupabase(tables: FakeTables, rpc?: (...args: unknown[]) => Promise<unknown>) {
  return makeFakeSupabaseCompartido(tables, {
    withoutMethods: ["gte"],
    ...(rpc ? { rpc } : {}),
  });
}

/** IDs de las filas PREEXISTENTES que siguen vivas (las nuevas no llevan id). */
const survivorIds = (tables: FakeTables): string[] =>
  (tables.workout_assignments ?? [])
    .filter((r) => typeof r.id === "string")
    .map((r) => String(r.id))
    .sort();

/** Filas del calendario de un microciclo (las escritas no llevan id). */
const rowsOf = (tables: FakeTables, microId: string): FakeRow[] =>
  (tables.workout_assignments ?? []).filter((r) => r.microcycle_id === microId);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(HOY_DATE);
});
afterEach(() => {
  vi.useRealTimers();
});

/* -------------------------------------------------------------------------- */
/* 1 · assignCatalogWorkouts — la guarda del MOTOR                             */
/* -------------------------------------------------------------------------- */

describe("assignCatalogWorkouts · GUARDA DEL PASADO — semanas vividas", () => {
  it("las semanas VIVIDAS salen del alcance aunque vengan en microcycleIds, y se cuentan", async () => {
    const tables = makeTables();
    seedFoto(tables);
    tables.workout_assignments = [
      engineRow({ id: "mc1-motor", microcycle_id: "mc1", scheduled_date: "2026-01-07" }),
      engineRow({ id: "mc2-motor", microcycle_id: "mc2", scheduled_date: "2026-01-14" }),
      engineRow({ id: "mc4-motor", microcycle_id: "mc4", scheduled_date: "2026-01-27" }),
    ];
    const { client, writes } = makeSupabase(tables);

    const result = await assignCatalogWorkouts(client as never, "P1", 6, undefined, {
      // El caller pide EXPLÍCITAMENTE las cuatro — la guarda no es opcional.
      microcycleIds: [...MICRO_IDS],
      today: HOY,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // Lo vivido, intacto; lo futuro del motor, regenerado.
    expect(survivorIds(tables)).toEqual(["mc1-motor", "mc2-motor"]);
    expect(result.semanasVividasExcluidas).toBe(2);
    expect(result.deleted).toBe(1); // solo mc4-motor
    // Ni una fila NUEVA aterriza en una semana vivida.
    const escritas = writes["workout_assignments"] ?? [];
    expect(escritas.length).toBeGreaterThan(0);
    for (const r of escritas) {
      expect(["mc3", "mc4"]).toContain(r.microcycle_id);
    }
  });

  it("J8: plan ENTERAMENTE vivido — Regenerar no crea, no borra, no genera NADA; y lo dice", async () => {
    const tables = makeTables();
    seedFoto(tables);
    tables.workout_assignments = [
      engineRow({ id: "mc1-motor", microcycle_id: "mc1", scheduled_date: "2026-01-07" }),
      engineRow({ id: "mc4-motor", microcycle_id: "mc4", scheduled_date: "2026-01-27" }),
    ];
    const antes = JSON.stringify(tables.workout_assignments);
    const { client, writes } = makeSupabase(tables);

    // «Hoy» posterior al plan entero: las cuatro semanas son historia.
    const result = await assignCatalogWorkouts(client as never, "P1", 6, undefined, {
      today: "2026-03-01",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.created).toBe(0);
    expect(result.deleted).toBe(0);
    expect(result.generated).toBe(0);
    expect(result.generatedNew).toBe(0);
    expect(result.semanasVividasExcluidas).toBe(4);
    expect(writes["workout_assignments"] ?? []).toEqual([]);
    // Byte a byte: el calendario quedó EXACTAMENTE como estaba.
    expect(JSON.stringify(tables.workout_assignments)).toBe(antes);
  });
});

describe("assignCatalogWorkouts · GUARDA DEL PASADO — grano de día en la semana EN CURSO", () => {
  it("conserva intactos los días < hoy (aunque sigan `planned`) y reescribe solo ≥ hoy", async () => {
    const tables = makeTables();
    seedFoto(tables);
    tables.workout_assignments = [
      // Lunes y martes YA VIVIDOS: el atleta pudo entrenar sin registrar —
      // siguen `planned` y AUN ASÍ no se tocan.
      engineRow({ id: "mc3-lunes", microcycle_id: "mc3", scheduled_date: "2026-01-19", workout_id: 999 }),
      engineRow({ id: "mc3-martes", microcycle_id: "mc3", scheduled_date: "2026-01-20", workout_id: 998 }),
      // HOY todavía es plan (mismo borde que el duplicado): se regenera.
      engineRow({ id: "mc3-hoy", microcycle_id: "mc3", scheduled_date: "2026-01-21", workout_id: 997 }),
      // Y el futuro de la semana, también.
      engineRow({ id: "mc3-jueves", microcycle_id: "mc3", scheduled_date: "2026-01-22", workout_id: 996 }),
    ];
    const { client, writes } = makeSupabase(tables);

    const result = await assignCatalogWorkouts(client as never, "P1", 6, undefined, {
      microcycleIds: ["mc3"],
      today: HOY,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // Ayer historia (lunes y martes se quedan); hoy plan (hoy y jueves caen).
    expect(survivorIds(tables)).toEqual(["mc3-lunes", "mc3-martes"]);
    expect(result.deleted).toBe(2);
    expect(result.semanasVividasExcluidas).toBe(0);
    // Las DOS fechas vividas de la semana en curso, contadas.
    expect(result.diasVividosExcluidos).toBe(2);
    // Ni una fila nueva por detrás de hoy.
    const escritas = writes["workout_assignments"] ?? [];
    expect(escritas.length).toBeGreaterThan(0);
    for (const r of escritas) {
      expect(String(r.scheduled_date) >= HOY).toBe(true);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 2 · fillFotoGridCore — la guarda del ALCANCE                                */
/* -------------------------------------------------------------------------- */

describe("calcularAlcanceDelCalendario (PURA) · filtra las vividas ANTES de intersectar", () => {
  const weekStartById = new Map(MICRO_IDS.map((id) => [id, WEEK_STARTS[id]]));

  it("sin acotados: las vividas caen y se cuentan", () => {
    const res = calcularAlcanceDelCalendario({
      microIdsToFill: [...MICRO_IDS],
      weekStartById,
      acotados: [],
      today: HOY,
    });
    expect(res.ids).toEqual(["mc3", "mc4"]);
    expect(res.semanasVividasExcluidas).toBe(2);
  });

  it("un acotado explícito NO puede re-meter una semana vivida (la guarda va primero)", () => {
    const res = calcularAlcanceDelCalendario({
      microIdsToFill: [...MICRO_IDS],
      weekStartById,
      // El caller pide exactamente las dos vividas + la futura.
      acotados: [new Set(["mc1", "mc2", "mc4"])],
      today: HOY,
    });
    expect(res.ids).toEqual(["mc4"]);
    expect(res.semanasVividasExcluidas).toBe(2);
  });

  it("plan entero futuro: no filtra nada (bit a bit el alcance de siempre)", () => {
    const res = calcularAlcanceDelCalendario({
      microIdsToFill: [...MICRO_IDS],
      weekStartById,
      acotados: [],
      today: "2026-01-01",
    });
    expect(res.ids).toEqual([...MICRO_IDS]);
    expect(res.semanasVividasExcluidas).toBe(0);
  });
});

describe("fillFotoGridCore · «Regenerar» sobre un plan enteramente vivido (la reproducción de J8)", () => {
  it("reescribe la INTENCIÓN (rejilla) pero no toca NI UNA workout_assignment; y cuenta las excluidas", async () => {
    const tables = makeTables();
    tables.workout_assignments = [
      engineRow({ id: "mc1-motor", microcycle_id: "mc1", scheduled_date: "2026-01-07" }),
      engineRow({ id: "mc2-motor", microcycle_id: "mc2", scheduled_date: "2026-01-14" }),
      engineRow({ id: "mc4-motor", microcycle_id: "mc4", scheduled_date: "2026-01-27" }),
    ];
    const antes = JSON.stringify(tables.workout_assignments);
    const { client, writes } = makeSupabase(tables);

    const result = await fillFotoGridCore(client as unknown as SupabaseLike, "P1", "overwrite", undefined, {
      // «Hoy» posterior al plan entero — el caso exacto del IM ancla batería.
      today: "2026-03-01",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // La rejilla (intención) SÍ se recomputa — fuera de la guarda a propósito.
    expect((tables.microcycle_zone_distribution ?? []).length).toBeGreaterThan(0);
    // El calendario (historia) queda byte a byte como estaba.
    expect(writes["workout_assignments"] ?? []).toEqual([]);
    expect(JSON.stringify(tables.workout_assignments)).toBe(antes);
    expect(result.assignmentsCreated ?? 0).toBe(0);
    expect(result.semanasVividasExcluidas).toBe(4);
  });

  it("plan que CRUZA hoy: la en-curso conserva los días vividos y las futuras se regeneran como siempre", async () => {
    const tables = makeTables();
    tables.workout_assignments = [
      engineRow({ id: "mc2-motor", microcycle_id: "mc2", scheduled_date: "2026-01-14" }),
      engineRow({ id: "mc3-lunes", microcycle_id: "mc3", scheduled_date: "2026-01-19" }),
      engineRow({ id: "mc4-motor", microcycle_id: "mc4", scheduled_date: "2026-01-27" }),
    ];
    const { client, writes } = makeSupabase(tables);

    const result = await fillFotoGridCore(client as unknown as SupabaseLike, "P1", "overwrite", undefined, {
      today: HOY,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // mc2 (vivida) y el lunes vivido de mc3 sobreviven; mc4-motor se regeneró.
    expect(survivorIds(tables)).toEqual(["mc2-motor", "mc3-lunes"]);
    expect(result.semanasVividasExcluidas).toBe(2);
    const escritas = writes["workout_assignments"] ?? [];
    expect(escritas.length).toBeGreaterThan(0);
    for (const r of escritas) {
      expect(["mc3", "mc4"]).toContain(r.microcycle_id);
      if (r.microcycle_id === "mc3") expect(String(r.scheduled_date) >= HOY).toBe(true);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 3 · resyncCalendarWithFotoCore — mismo filtro sobre staleMicrocycleIds      */
/* -------------------------------------------------------------------------- */

describe("resyncCalendarWithFotoCore · el desfase de una semana vivida es historia, no un arreglo", () => {
  it("re-deriva SOLO las semanas desfasadas no vividas, y cuenta las excluidas", async () => {
    const tables = makeTables();
    // Las dos con foto MÁS NUEVA que su calendario ⇒ ambas «stale»…
    seedFoto(tables, "2026-01-02T11:00:00.000Z");
    tables.workout_assignments = [
      engineRow({ id: "mc1-motor", microcycle_id: "mc1", scheduled_date: "2026-01-07" }),
      engineRow({ id: "mc4-motor", microcycle_id: "mc4", scheduled_date: "2026-01-27" }),
    ];
    const { client, writes } = makeSupabase(tables);

    // …pero mc1 está VIVIDA: solo mc4 (futura) entra al re-derivado.
    const res = await resyncCalendarWithFotoCore(client as never, "P1", "C1", HOY);

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.semanasVividasExcluidas).toBeGreaterThanOrEqual(1);
    expect((tables.workout_assignments ?? []).some((r) => r.id === "mc1-motor")).toBe(true);
    expect((tables.workout_assignments ?? []).some((r) => r.id === "mc4-motor")).toBe(false);
    for (const r of writes["workout_assignments"] ?? []) {
      expect(r.microcycle_id).not.toBe("mc1");
      expect(r.microcycle_id).not.toBe("mc2");
    }
  });

  it("un resync donde TODO lo desfasado está vivido ni siquiera arranca el motor (cero RPCs, cero escrituras)", async () => {
    const tables = makeTables();
    seedFoto(tables, "2026-01-02T11:00:00.000Z");
    tables.workout_assignments = [
      engineRow({ id: "mc1-motor", microcycle_id: "mc1", scheduled_date: "2026-01-07" }),
      engineRow({ id: "mc2-motor", microcycle_id: "mc2", scheduled_date: "2026-01-14" }),
    ];
    // mc3/mc4 sin foto «más nueva» que nada: quita su rejilla para que no
    // cuenten como desfase de tipo «nunca derivado».
    tables.microcycle_zone_distribution = (tables.microcycle_zone_distribution ?? []).filter(
      (r) => r.microcycle_id === "mc1" || r.microcycle_id === "mc2",
    );
    const rpcSpy = vi.fn(async () => ({ data: null, error: null }));
    const { client, writes } = makeSupabase(tables, rpcSpy);

    // «Hoy» posterior a mc1/mc2: TODO lo desfasado es historia.
    const res = await resyncCalendarWithFotoCore(client as never, "P1", "C1", HOY);

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.weeks).toBe(0);
    expect(res.created).toBe(0);
    expect(res.semanasVividasExcluidas).toBe(2);
    // La salida temprana es ANTES del motor: ni el seed de volumen (RPC) ni
    // ninguna escritura llegaron a dispararse. Quitar el filtro del resync —
    // aunque el motor re-filtre después (doble cinturón) — tumba esto.
    expect(rpcSpy).not.toHaveBeenCalled();
    expect(writes["workout_assignments"] ?? []).toEqual([]);
    expect(survivorIds(tables)).toEqual(["mc1-motor", "mc2-motor"]);
  });
});

/* -------------------------------------------------------------------------- */
/* 4 · assignStrengthSessions — ni semana vivida ni día vivido                 */
/* -------------------------------------------------------------------------- */

describe("assignStrengthSessions · GUARDA DEL PASADO", () => {
  function makeGymTables(): FakeTables {
    const tables = makeTables();
    // Fuerza sembrada en una VIVIDA, la EN CURSO y la FUTURA.
    tables.microcycle_plan_volume = [
      { microcycle_id: "mc1", discipline_id: 4, planned_sessions_count: 2 },
      { microcycle_id: "mc3", discipline_id: 4, planned_sessions_count: 2 },
      { microcycle_id: "mc4", discipline_id: 4, planned_sessions_count: 2 },
    ];
    // Solo lunes y martes entrenables: en la semana EN CURSO (hoy miércoles)
    // TODOS sus huecos caen en días ya vividos — el caso más duro.
    tables.athletes = [{ id: "AT1", available_days: [1, 2], equipment_profile: null }];
    return tables;
  }

  it("la semana vivida no recibe fuerza; la en-curso no recibe días < hoy; la futura, normal", async () => {
    const tables = makeGymTables();
    const { client } = makeSupabase(tables);

    const res = await assignStrengthSessions(client as never, "P1", [], undefined, HOY);

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    // mc1 (vivida): nada. Excluida y contada.
    expect(rowsOf(tables, "mc1")).toEqual([]);
    expect(res.semanasVividasExcluidas).toBe(1);
    // mc3 (en curso, agenda L-M): sus dos huecos caían en días vividos — nada
    // escrito ahí, y las fechas contadas.
    expect(rowsOf(tables, "mc3")).toEqual([]);
    expect(res.diasVividosExcluidos).toBeGreaterThanOrEqual(1);
    // mc4 (futura): las 2 sesiones de siempre, todas ≥ hoy.
    const mc4 = rowsOf(tables, "mc4");
    expect(mc4).toHaveLength(2);
    for (const r of mc4) expect(String(r.scheduled_date) >= HOY).toBe(true);
    expect(res.created).toBe(2);
    // `weeks` no cuenta la vivida: 2 semanas con fuerza EN PLAN (mc3 y mc4).
    expect(res.weeks).toBe(2);
  });

  it("plan enteramente futuro: idéntico a siempre (la guarda no roza nada)", async () => {
    const tables = makeGymTables();
    const { client } = makeSupabase(tables);

    const res = await assignStrengthSessions(client as never, "P1", [], undefined, "2026-01-01");

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.semanasVividasExcluidas).toBe(0);
    expect(res.diasVividosExcluidos).toBe(0);
    expect(rowsOf(tables, "mc1")).toHaveLength(2);
    expect(rowsOf(tables, "mc3")).toHaveLength(2);
    expect(rowsOf(tables, "mc4")).toHaveLength(2);
  });
});
