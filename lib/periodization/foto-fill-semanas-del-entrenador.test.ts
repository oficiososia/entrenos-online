/**
 * foto-fill-semanas-del-entrenador.test.ts — LA MÁQUINA NO SE SUMA ENCIMA DE
 * LAS SEMANAS QUE PUSO EL ENTRENADOR.
 *
 * El flujo del dueño: plan vacío → pone a mano las semanas 1-2 → pulsa
 * «Rellenar foto» (o mueve un dial, o cambia el carácter de un bloque) para que
 * el resto vaya entrando. Hasta este arreglo el motor solo evitaba repetir el
 * MISMO entreno el MISMO día (anti-duplicado por `micro|fecha|workout_id`): no
 * CONTABA lo del entrenador, así que añadía su semana entera encima de la suya
 * y la carga de las semanas 1-2 salía doblada. Este fichero lo fija sobre la
 * función real (`fillFotoGridCore` → `assignCatalogWorkouts`), con la BD en
 * memoria, midiendo filas de `workout_assignments` por semana.
 *
 * Lo que tiene que ser verdad:
 *   1. Una semana con algún entreno del entrenador (`is_manual_override`, que
 *      marcan assignWorkout/assignSession/mover/duplicar/clonar/aceptar
 *      propuesta) NO recibe ni una fila del motor, y lo suyo queda intacto.
 *   2. El resto del plan se rellena como siempre.
 *   3. El resultado LO DICE: cuántas semanas suyas se saltaron.
 *   4. La fuerza que siembra el propio motor (también `is_manual_override`)
 *      NO convierte una semana en «del entrenador».
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

import { fillFotoGridCore, type SupabaseLike } from "./foto-fill-core";
import { assignCatalogWorkouts } from "./assign-catalog-workouts";
import {
  makeFakeSupabase as makeFakeSupabaseCompartido,
  type FakeRow,
  type FakeTables,
} from "./test-helpers/fake-supabase";

function makeFakeSupabase(tables: FakeTables) {
  return makeFakeSupabaseCompartido(tables, {
    withoutMethods: ["gte"],
  }).client as unknown as SupabaseLike;
}

/** Sábado ANTES del plan: ninguna semana está vivida (la guarda del pasado no interviene). */
const HOY = new Date(2026, 0, 3, 12, 0, 0);

const MICRO_IDS = ["mc1", "mc2", "mc3", "mc4", "mc5", "mc6", "mc7"];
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

/**
 * Seis entrenos puestos A MANO en una semana, tal cual los escribe
 * `assignWorkout` (actions.ts): workout + fecha + `is_manual_override: true`,
 * sin carga por sesión.
 */
function semanaDelEntrenador(microId: string, weekStart: string): FakeRow[] {
  const workouts = [102, 201, 302, 104, 202, 301];
  return workouts.map((workoutId, i) => {
    const d = new Date(`${weekStart}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i);
    return {
      id: `wa-coach-${microId}-${i}`,
      microcycle_id: microId,
      workout_id: workoutId,
      scheduled_date: d.toISOString().slice(0, 10),
      scheduled_time: null,
      session_id: null,
      custom_description: null,
      status: "planned",
      planned_tss: null,
      generated_status: null,
      is_manual_override: true,
    };
  });
}

const filasDe = (tables: FakeTables, microId: string) =>
  (tables.workout_assignments ?? []).filter((r) => r.microcycle_id === microId);

describe("«Rellenar foto» no se suma encima de las semanas del entrenador", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(HOY);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("semanas 1-2 puestas a mano + «Rellenar» (fill-empty) → las semanas 1-2 se quedan con SUS 6 entrenos, sin nada encima", async () => {
    const tables = makeTables();
    tables.workout_assignments = [
      ...semanaDelEntrenador("mc1", WEEK_STARTS[0]),
      ...semanaDelEntrenador("mc2", WEEK_STARTS[1]),
    ];

    const result = await fillFotoGridCore(makeFakeSupabase(tables), "P1", "fill-empty");
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    // EL DOBLE: antes del arreglo mc1 acababa con sus 6 + la semana entera del
    // motor encima. Ahora, exactamente las suyas.
    for (const mc of ["mc1", "mc2"]) {
      const filas = filasDe(tables, mc);
      expect(filas.map((r) => r.id).sort()).toEqual(
        semanaDelEntrenador(mc, "2026-01-05").map((r) => r.id).sort(),
      );
      expect(filas.every((r) => r.is_manual_override === true)).toBe(true);
    }

    // El resto del plan sí entra.
    for (const mc of ["mc3", "mc4", "mc5", "mc6", "mc7"]) {
      expect(filasDe(tables, mc).length).toBeGreaterThan(0);
    }

    // Y lo dice.
    expect(result.semanasDelEntrenadorExcluidas).toBe(2);
  });

  it("«Regenerar» (overwrite, el camino de diales y objetivo de periodo) tampoco las toca", async () => {
    const tables = makeTables();
    tables.workout_assignments = [...semanaDelEntrenador("mc2", WEEK_STARTS[1])];

    const result = await fillFotoGridCore(makeFakeSupabase(tables), "P1", "overwrite");
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(filasDe(tables, "mc2")).toHaveLength(6);
    expect(filasDe(tables, "mc1").length).toBeGreaterThan(0);
    expect(result.semanasDelEntrenadorExcluidas).toBe(1);
  });

  it("acotado al bloque (carácter de bloque): la semana suya DENTRO del bloque tocado también se respeta", async () => {
    const tables = makeTables();
    tables.workout_assignments = [...semanaDelEntrenador("mc1", WEEK_STARTS[0])];

    const result = await fillFotoGridCore(makeFakeSupabase(tables), "P1", "overwrite", undefined, {
      calendarMicrocycleIds: ["mc1", "mc2", "mc3", "mc4"],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(filasDe(tables, "mc1")).toHaveLength(6);
    for (const mc of ["mc2", "mc3", "mc4"]) expect(filasDe(tables, mc).length).toBeGreaterThan(0);
    // Fuera del bloque, nada.
    for (const mc of ["mc5", "mc6", "mc7"]) expect(filasDe(tables, mc)).toHaveLength(0);
    expect(result.semanasDelEntrenadorExcluidas).toBe(1);
  });

  it("una semana que SOLO tiene filas del motor (incluida su fuerza) NO es «del entrenador»: se regenera", async () => {
    const tables = makeTables();
    tables.workout_assignments = [
      // Fila del motor de una pasada anterior.
      {
        id: "wa-motor-mc3",
        microcycle_id: "mc3",
        workout_id: 202,
        scheduled_date: "2026-01-20",
        scheduled_time: null,
        session_id: null,
        custom_description: null,
        status: "planned",
        planned_tss: 40,
        generated_status: null,
        is_manual_override: false,
      },
      // Fuerza sembrada por el motor: `assignStrengthSessions` la marca
      // `is_manual_override: true` (para que el borrado de la resistencia no
      // se la lleve), pero NO es trabajo del entrenador.
      {
        id: "wa-fuerza-mc3",
        microcycle_id: "mc3",
        workout_id: null,
        scheduled_date: "2026-01-21",
        scheduled_time: null,
        session_id: null,
        custom_description: "3 x 8 (20) ~65% 1RM. R:1m30",
        status: "planned",
        planned_tss: null,
        generated_status: null,
        is_manual_override: true,
      },
    ];

    const result = await fillFotoGridCore(makeFakeSupabase(tables), "P1", "overwrite");
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.semanasDelEntrenadorExcluidas).toBe(0);
    // La fila vieja del motor se rehízo (borrada y recreada) y la semana tiene calendario.
    expect((tables.workout_assignments ?? []).some((r) => r.id === "wa-motor-mc3")).toBe(false);
    expect(filasDe(tables, "mc3").length).toBeGreaterThan(1);
  });
});

describe("assignCatalogWorkouts — la guarda vive en el motor (todos los caminos pasan por aquí)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(HOY);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("aunque el llamador pida la semana del entrenador por `microcycleIds` (resync, horizonte), no se escribe en ella", async () => {
    const tables = makeTables();
    // Rejilla ya hecha (lo que haría un «Rellenar» previo).
    await fillFotoGridCore(makeFakeSupabase(tables), "P1", "overwrite");
    tables.workout_assignments = [...semanaDelEntrenador("mc4", WEEK_STARTS[3])];

    const res = await assignCatalogWorkouts(makeFakeSupabase(tables), "P1", undefined, undefined, {
      microcycleIds: ["mc4", "mc5"],
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(filasDe(tables, "mc4")).toHaveLength(6);
    expect(filasDe(tables, "mc5").length).toBeGreaterThan(0);
    expect(res.semanasDelEntrenadorExcluidas).toBe(1);
    expect(res.alcanceEscrito).toEqual(["mc5"]);
  });

  it("si no se puede leer de quién son los entrenos, NO escribe (no se rellena a ciegas encima del entrenador)", async () => {
    const tables = makeTables();
    await fillFotoGridCore(makeFakeSupabase(tables), "P1", "overwrite");
    const antes = (tables.workout_assignments ?? []).length;
    const supabase = makeFakeSupabaseCompartido(tables, {
      withoutMethods: ["gte"],
      errorFor: ({ table, action }) =>
        table === "workout_assignments" && action === "select" ? { message: "timeout" } : null,
    }).client as unknown as SupabaseLike;

    const res = await assignCatalogWorkouts(supabase, "P1", undefined, undefined, {
      microcycleIds: ["mc4"],
    });
    expect(res.ok).toBe(false);
    expect((tables.workout_assignments ?? []).length).toBe(antes);
  });
});

describe("«Rellenar desde la semana X» (FillFotoOptions.desdeWeekStart)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(HOY);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const semanasCon = (tables: FakeTables, tabla: string) => {
    const ids = new Set((tables[tabla] ?? []).map((r) => String(r.microcycle_id)));
    return MICRO_IDS.filter((id) => ids.has(id));
  };

  it("desde la semana 3: las semanas 1-2 se quedan SIN tocar — ni rejilla ni calendario", async () => {
    const tables = makeTables();
    const result = await fillFotoGridCore(makeFakeSupabase(tables), "P1", "fill-empty", undefined, {
      desdeWeekStart: WEEK_STARTS[2],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.filledMicrocycles).toBe(5);
    expect(semanasCon(tables, "workout_assignments")).toEqual(["mc3", "mc4", "mc5", "mc6", "mc7"]);
    expect(semanasCon(tables, "microcycle_zone_distribution")).toEqual(["mc3", "mc4", "mc5", "mc6", "mc7"]);
  });

  it("la rejilla del tramo es IDÉNTICA a la que saldría rellenando el plan entero (trocear la escritura no cambia los valores)", async () => {
    const entero = makeTables();
    await fillFotoGridCore(makeFakeSupabase(entero), "P1", "fill-empty");
    const tramo = makeTables();
    await fillFotoGridCore(makeFakeSupabase(tramo), "P1", "fill-empty", undefined, {
      desdeWeekStart: WEEK_STARTS[2],
    });

    const firma = (t: FakeTables) =>
      (t.microcycle_zone_distribution ?? [])
        .filter((r) => !["mc1", "mc2"].includes(String(r.microcycle_id)))
        .map((r) => `${r.microcycle_id}|${r.zone_id}|${r.discipline_id}|${r.planned_sessions_count}`)
        .sort();
    expect(firma(tramo)).toEqual(firma(entero));
  });

  it("«Regenerar» desde la semana 5 no borra la rejilla ni el calendario de las anteriores", async () => {
    const tables = makeTables();
    await fillFotoGridCore(makeFakeSupabase(tables), "P1", "overwrite");
    const anteriores = (t: FakeTables, tabla: string) =>
      (t[tabla] ?? []).filter((r) => ["mc1", "mc2", "mc3", "mc4"].includes(String(r.microcycle_id)));
    // El fake no pone `id` al insertar (la BD sí): sin él, el borrado por id
    // del motor (`.in("id", …)`) casaría con todas las filas sin id.
    (tables.workout_assignments ?? []).forEach((r, i) => {
      r.id ??= `wa-${i}`;
    });
    // Se marcan las filas de las semanas 1-4: si la pasada las borrara y
    // recreara (aunque fueran iguales), volverían SIN la marca.
    for (const r of anteriores(tables, "workout_assignments")) r.__marca = true;
    for (const r of anteriores(tables, "microcycle_zone_distribution")) r.__marca = true;
    const nCal = anteriores(tables, "workout_assignments").length;
    const nRej = anteriores(tables, "microcycle_zone_distribution").length;
    expect(nCal).toBeGreaterThan(0);

    const result = await fillFotoGridCore(makeFakeSupabase(tables), "P1", "overwrite", undefined, {
      desdeWeekStart: WEEK_STARTS[4],
    });
    expect(result.ok).toBe(true);

    const cal = anteriores(tables, "workout_assignments");
    const rej = anteriores(tables, "microcycle_zone_distribution");
    expect(cal).toHaveLength(nCal);
    expect(cal.every((r) => r.__marca === true)).toBe(true);
    expect(rej).toHaveLength(nRej);
    expect(rej.every((r) => r.__marca === true)).toBe(true);
  });
});
