import { describe, it, expect } from "vitest";

import {
  assignDays,
  assignCatalogWorkouts,
  buildLongTargetIndex,
  resolveLongDurationOverride,
  type SupabaseLike,
} from "./assign-catalog-workouts";
import { resolveLongSessionDuration } from "./discipline-volume";
import type { LongSessionTarget } from "./seed-plan-volume-core";

describe("assignDays (reparto de días del scheduler — donde vivía el P0 it11)", () => {
  const schedule = [
    { day: 2, sessions: [{ discipline: "ciclismo", zone: "Z4" }] },
    { day: 4, sessions: [{ discipline: "natacion", zone: "Z2" }, { discipline: "ciclismo", zone: "Z2" }] },
    { day: 6, sessions: [{ discipline: "natacion", zone: "Z2" }] },
  ];
  const ALL = [1, 2, 3, 4, 5, 6, 7];

  it("da a cada sesión el día que el scheduler le asignó, por (disciplina|zona), en orden", () => {
    const days = assignDays(
      schedule,
      [
        { discipline: "ciclismo", zone: "Z4" },
        { discipline: "natacion", zone: "Z2" },
        { discipline: "natacion", zone: "Z2" },
        { discipline: "ciclismo", zone: "Z2" },
      ],
      ALL,
    );
    expect(days).toEqual([2, 4, 6, 4]); // cicloZ4→2; natZ2→4 luego 6; cicloZ2→4
  });

  it("NO apila: dos sesiones de la misma (disc,zona) caen en días distintos (regresión P0 it11)", () => {
    const days = assignDays(schedule, [
      { discipline: "natacion", zone: "Z2" },
      { discipline: "natacion", zone: "Z2" },
    ], ALL);
    expect(new Set(days).size).toBe(2); // 4 y 6, no dos veces el mismo día
  });

  it("fallback rotatorio SOLO por días disponibles si el scheduler no colocó la sesión", () => {
    const days = assignDays(
      [],
      [
        { discipline: "carrera", zone: "Z5" },
        { discipline: "carrera", zone: "Z5" },
        { discipline: "carrera", zone: "Z5" },
      ],
      [2, 4], // atleta que NO entrena lunes
    );
    expect(days).toEqual([2, 4, 2]); // rota por [2,4], nunca isodow fuera de disponibles
    for (const d of days) expect([2, 4]).toContain(d);
  });

  it("alinea 1:1 con el array de sesiones (misma longitud)", () => {
    const sessions = [
      { discipline: "ciclismo", zone: "Z4" },
      { discipline: "natacion", zone: "Z2" },
    ];
    expect(assignDays(schedule, sessions, ALL)).toHaveLength(sessions.length);
  });

  it("es determinista", () => {
    const s = [{ discipline: "ciclismo", zone: "Z4" }];
    expect(assignDays(schedule, s, ALL)).toEqual(assignDays(schedule, s, ALL));
  });
});

describe("buildLongTargetIndex / resolveLongDurationOverride (helpers puros del wiring it13)", () => {
  it("indexa por microciclo|disciplina", () => {
    const idx = buildLongTargetIndex([
      { microcycle_id: "m1", discipline: "carrera", duration_s: 100 },
      { microcycle_id: "m1", discipline: "ciclismo", duration_s: 200 },
    ]);
    expect(idx.get("m1|carrera")).toBe(100);
    expect(idx.get("m1|ciclismo")).toBe(200);
    expect(idx.get("m2|carrera")).toBeUndefined();
  });

  it("undefined/vacío → índice vacío (no rompe cuando fillFotoGridCore no sembró horas)", () => {
    expect(buildLongTargetIndex(undefined).size).toBe(0);
    expect(buildLongTargetIndex([]).size).toBe(0);
  });

  it("null si la ocurrencia NO es la sesión larga (isLong=false), aunque exista target", () => {
    const idx = buildLongTargetIndex([{ microcycle_id: "m1", discipline: "carrera", duration_s: 9000 }]);
    expect(resolveLongDurationOverride(false, "m1", "carrera", idx)).toBeNull();
  });

  it("devuelve el target si es la larga y hay match (microciclo, disciplina)", () => {
    const idx = buildLongTargetIndex([{ microcycle_id: "m1", discipline: "carrera", duration_s: 9000 }]);
    expect(resolveLongDurationOverride(true, "m1", "carrera", idx)).toBe(9000);
  });

  it("null si es la larga pero sin target para esa disciplina o microciclo (degradación silenciosa segura)", () => {
    const idx = buildLongTargetIndex([{ microcycle_id: "m1", discipline: "carrera", duration_s: 9000 }]);
    expect(resolveLongDurationOverride(true, "m1", "ciclismo", idx)).toBeNull();
    expect(resolveLongDurationOverride(true, "m2", "carrera", idx)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// assignCatalogWorkouts — el LARGO se dimensiona por longSessionTargets (it13)
// ---------------------------------------------------------------------------
//
// Fake Supabase mínimo: UN microciclo, UNA disciplina (carrera) con DOS
// sesiones (Z2 aeróbica → se marca isLong por buildWeekSchedule; Z4 dura →
// nunca larga). El catálogo tiene un workout por zona, así resolveOrGenerate
// resuelve ambas sin generar (generated:false), aislando la aserción a la
// duración. `levelOverride=6` evita tener que mockear athlete_discipline_levels.

interface FakeAssignmentRow {
  microcycle_id: string;
  workout_id: number;
  scheduled_date: string;
  status: string;
  planned_tss: number | null;
  planned_duration_s: number | null;
  custom_description: string | null;
  /** Obj6 completo — ausente del todo (no solo `undefined`) cuando el insert cayó al fallback defensivo sin la columna. */
  generated_status?: "pending" | null;
}

/** Chain fluent mínima: cualquier método pass-through devuelve la misma chain;
 * al hacer `await` (o `.single()`/`.maybeSingle()`) resuelve SIEMPRE al mismo
 * `result` — válido aquí porque cada tabla de este fake devuelve un único
 * dataset fijo sin importar qué métodos se encadenaron antes. */
function makeChain(result: unknown) {
  const chain: Record<string, unknown> = {};
  const pass = () => chain;
  for (const m of ["select", "eq", "in", "order", "range", "limit"]) chain[m] = pass;
  chain.single = () => Promise.resolve(result);
  chain.maybeSingle = () => Promise.resolve(result);
  chain.then = (resolve: (v: unknown) => void, reject?: (e: unknown) => void) =>
    Promise.resolve(result).then(resolve, reject);
  return chain;
}

const PERIO_ID = "10000000-0000-4000-8000-000000000001";
const ATHLETE_ID = "20000000-0000-4000-8000-000000000001";
const MESO_ID = "30000000-0000-4000-8000-000000000001";
const MICRO_ID = "40000000-0000-4000-8000-000000000001";
const PHASE_ID = 2;
const DISC_CARRERA = 3;
const ZONE_Z2 = 20;
const ZONE_Z4 = 40;
/** Obj6 completo: SOLO se añade al catálogo de zonas cuando `includeZ3Gap` —
 * NINGÚN workout se registra para esta zona (ver `workouts` más abajo), así
 * que resolveOrGenerate SIEMPRE degrada (generated:true) para esta zona. */
const ZONE_Z3 = 30;
const LEVEL_ID = 100;
/** workout del catálogo para la zona Z2 — candidato a LARGA (aeróbica). */
const WORKOUT_Z2 = 501;
/** workout del catálogo para la zona Z4 — dura, nunca larga. */
const WORKOUT_Z4 = 502;

interface FakeSupabaseOptions {
  /**
   * Obj6 completo: añade una TERCERA celda (carrera, Z3) sin workout en el
   * catálogo — resolveOrGenerate no puede resolver un match exacto y degrada
   * a la zona vecina (Z2 o Z4, empate a favor de la más baja), produciendo
   * una fila con `custom_description` marcado y `isGeneratedRow:true`.
   */
  includeZ3Gap?: boolean;
  /**
   * Obj6 completo: simula que `workout_assignments.generated_status` NO
   * existe todavía en BD — el insert.mock devuelve 42703 la PRIMERA vez que
   * ve la columna en las filas, para ejercitar el reintento defensivo de
   * `assignCatalogWorkouts` (`toInsertRow`/`generatedStatusColumnMissing`).
   */
  forceMissingGeneratedStatusColumn?: boolean;
}

function makeFakeSupabase(
  opts: FakeSupabaseOptions = {},
): { supabase: SupabaseLike; insertedRows: FakeAssignmentRow[] } {
  const insertedRows: FakeAssignmentRow[] = [];
  const supabase: SupabaseLike = {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    from(table: string): any {
      switch (table) {
        case "disciplines":
          return makeChain({ data: [{ id: DISC_CARRERA, code: "carrera" }], error: null });
        case "zones":
          return makeChain({
            data: [
              { id: ZONE_Z2, code: "Z2" },
              { id: ZONE_Z4, code: "Z4" },
              ...(opts.includeZ3Gap ? [{ id: ZONE_Z3, code: "Z3" }] : []),
            ],
            error: null,
          });
        case "athlete_levels":
          return makeChain({ data: [{ id: LEVEL_ID, n: 6 }], error: null });
        case "objectives":
          return makeChain({ data: [], error: null });
        case "periodizations":
          return makeChain({ data: { athlete_id: ATHLETE_ID }, error: null });
        case "athletes":
          return makeChain({ data: { available_days: [1, 2, 3, 4, 5, 6, 7] }, error: null });
        case "workouts":
          return makeChain({
            data: [
              {
                id: WORKOUT_Z2,
                workout_blocks: { discipline_id: DISC_CARRERA, zone_id: ZONE_Z2, objective_id: 1, level_id: LEVEL_ID, estimated_tss: 40 },
              },
              {
                id: WORKOUT_Z4,
                workout_blocks: { discipline_id: DISC_CARRERA, zone_id: ZONE_Z4, objective_id: 1, level_id: LEVEL_ID, estimated_tss: 70 },
              },
              // Deliberadamente SIN workout para ZONE_Z3 — es el hueco del catálogo.
            ],
            error: null,
          });
        case "mesocycles":
          return makeChain({ data: [{ id: MESO_ID, phase_id: PHASE_ID }], error: null });
        case "training_phases":
          // "especifico" → planPhaseFromTrainingPhaseCode → "build" (discipline-volume.ts).
          return makeChain({ data: [{ id: PHASE_ID, code: "especifico" }], error: null });
        case "microcycles":
          return makeChain({
            data: [
              { id: MICRO_ID, week_start: "2026-01-05", microcycle_type: "CARGA", mesocycle_id: MESO_ID, target_tss: 300 },
            ],
            error: null,
          });
        case "microcycle_zone_distribution":
          return makeChain({
            data: [
              { microcycle_id: MICRO_ID, zone_id: ZONE_Z2, discipline_id: DISC_CARRERA, planned_sessions_count: 1 },
              { microcycle_id: MICRO_ID, zone_id: ZONE_Z4, discipline_id: DISC_CARRERA, planned_sessions_count: 1 },
              ...(opts.includeZ3Gap
                ? [{ microcycle_id: MICRO_ID, zone_id: ZONE_Z3, discipline_id: DISC_CARRERA, planned_sessions_count: 1 }]
                : []),
            ],
            error: null,
          });
        case "microcycle_plan_volume":
          return makeChain({
            data: [
              { microcycle_id: MICRO_ID, discipline_id: DISC_CARRERA, planned_duration_s: 5 * 3600, planned_sessions_count: 2 },
            ],
            error: null,
          });
        case "workout_assignments":
          return {
            delete: () => makeChain({ error: null }),
            insert: (rows: FakeAssignmentRow[]) => {
              if (
                opts.forceMissingGeneratedStatusColumn &&
                rows.some((r) => Object.prototype.hasOwnProperty.call(r, "generated_status"))
              ) {
                return Promise.resolve({
                  error: {
                    code: "42703",
                    message:
                      'column "generated_status" of relation "workout_assignments" does not exist',
                  },
                });
              }
              insertedRows.push(...rows);
              return Promise.resolve({ error: null });
            },
          };
        default:
          throw new Error(`fake supabase: tabla no esperada en este test: "${table}"`);
      }
    },
  };
  return { supabase, insertedRows };
}

describe("assignCatalogWorkouts — el LARGO se dimensiona por longSessionTargets (veredicto de realismo it13)", () => {
  it("aplica el target SOLO a la sesión isLong (Z2 aeróbica); la Z4 dura conserva el default del catálogo (null)", async () => {
    const { supabase, insertedRows } = makeFakeSupabase();
    const targets: LongSessionTarget[] = [{ microcycle_id: MICRO_ID, discipline: "carrera", duration_s: 9000 }];

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6, targets);

    expect(result.ok).toBe(true);
    expect(insertedRows).toHaveLength(2);
    const z2Row = insertedRows.find((r) => r.workout_id === WORKOUT_Z2);
    const z4Row = insertedRows.find((r) => r.workout_id === WORKOUT_Z4);
    expect(z2Row?.planned_duration_s).toBe(9000);
    expect(z4Row?.planned_duration_s).toBeNull();
  });

  it("sin longSessionTargets (parámetro omitido) ninguna asignación recibe override — comportamiento anterior intacto", async () => {
    const { supabase, insertedRows } = makeFakeSupabase();

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6);

    expect(result.ok).toBe(true);
    expect(insertedRows.length).toBeGreaterThan(0);
    expect(insertedRows.every((r) => r.planned_duration_s == null)).toBe(true);
  });

  it("maratón > olímpico: el target real de resolveLongSessionDuration llega tal cual a la asignación de la sesión larga", async () => {
    // Mismo primitivo que seed-plan-volume-core.ts usa para computar
    // longSessionTargets (discipline-volume.ts, ya testeado ahí) — aquí lo que
    // importa es que assignCatalogWorkouts APLIQUE ese número, no que el
    // primitivo en sí sea correcto (eso es discipline-volume.test.ts).
    const marathonS = resolveLongSessionDuration({
      modality: "running",
      distance: "marathon",
      discipline: "carrera",
      phase: "build",
      weekly_discipline_hours: 6,
      weekly_sessions: 5,
      micro_type_factor: 1,
    });
    const olympicS = resolveLongSessionDuration({
      modality: "triathlon",
      distance: "olympic",
      discipline: "carrera",
      phase: "build",
      weekly_discipline_hours: 3,
      weekly_sessions: 3,
      micro_type_factor: 1,
    });
    expect(marathonS).toBeGreaterThan(olympicS);

    const marathonRun = makeFakeSupabase();
    await assignCatalogWorkouts(marathonRun.supabase, PERIO_ID, 6, [
      { microcycle_id: MICRO_ID, discipline: "carrera", duration_s: marathonS },
    ]);
    const olympicRun = makeFakeSupabase();
    await assignCatalogWorkouts(olympicRun.supabase, PERIO_ID, 6, [
      { microcycle_id: MICRO_ID, discipline: "carrera", duration_s: olympicS },
    ]);

    const marathonLong = marathonRun.insertedRows.find((r) => r.workout_id === WORKOUT_Z2);
    const olympicLong = olympicRun.insertedRows.find((r) => r.workout_id === WORKOUT_Z2);
    expect(marathonLong?.planned_duration_s).toBe(marathonS);
    expect(olympicLong?.planned_duration_s).toBe(olympicS);
    expect(marathonLong!.planned_duration_s!).toBeGreaterThan(olympicLong!.planned_duration_s!);
  });
});

// ---------------------------------------------------------------------------
// assignCatalogWorkouts — generated_status (Obj6 completo)
// ---------------------------------------------------------------------------

describe("assignCatalogWorkouts — generated_status (Obj6 completo)", () => {
  it("filas GENERADAS (zona adaptada) llevan generated_status='pending'; las resueltas del catálogo llevan null", async () => {
    const { supabase, insertedRows } = makeFakeSupabase({ includeZ3Gap: true });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.generated).toBe(1);
    expect(insertedRows).toHaveLength(3);

    const generatedRows = insertedRows.filter((r) =>
      r.custom_description?.startsWith("⚙ GENERADO:"),
    );
    const normalRows = insertedRows.filter((r) => !r.custom_description);

    expect(generatedRows).toHaveLength(1);
    expect(normalRows).toHaveLength(2);
    expect(generatedRows[0]!.generated_status).toBe("pending");
    for (const r of normalRows) expect(r.generated_status).toBeNull();
  });

  it("DEFENSIVO: columna generated_status ausente (42703) — reintenta el insert sin el campo, la generación no se rompe", async () => {
    const { supabase, insertedRows } = makeFakeSupabase({
      includeZ3Gap: true,
      forceMissingGeneratedStatusColumn: true,
    });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6);

    expect(result.ok).toBe(true);
    expect(insertedRows.length).toBeGreaterThan(0);
    // El fallback quitó el campo POR COMPLETO (no solo lo dejó null/undefined)
    // — el insert queda indistinguible del comportamiento previo a Obj6.
    for (const r of insertedRows) {
      expect(Object.prototype.hasOwnProperty.call(r, "generated_status")).toBe(
        false,
      );
    }
    // Y el contenido (marcador de texto) sigue intacto — la columna que falta
    // no degrada la detección por el fallback de texto en isGeneratedPendingAssignment.
    expect(
      insertedRows.some((r) => r.custom_description?.startsWith("⚙ GENERADO:")),
    ).toBe(true);
  });

  it("sin el hueco de Z3 (comportamiento por defecto de este fichero de test) todas las filas llevan generated_status=null", async () => {
    const { supabase, insertedRows } = makeFakeSupabase();

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6);

    expect(result.ok).toBe(true);
    expect(insertedRows.length).toBeGreaterThan(0);
    expect(insertedRows.every((r) => r.generated_status === null)).toBe(true);
  });
});
