import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

import {
  assignDays,
  assignCatalogWorkouts,
  buildLongTargetIndex,
  collectFamilyRungs,
  isDeloadWeekType,
  isEngineSeededAssignment,
  mesocycleWeekPositions,
  resolveLongDurationOverride,
  zoneIfForSessionWeight,
  type SupabaseLike,
} from "./assign-catalog-workouts";
import { stepLadderByIndex } from "./select-rung-by-hardness";
import { resolveLongSessionDuration } from "./discipline-volume";
import type { CatalogBlockRow } from "./resolve-catalog-workout";
import type { LongSessionTarget } from "./seed-plan-volume-core";
import { parseRestrictions, type AthleteInjuryRow } from "@/lib/athletes/injuries";
import { etapaDesdeEstado } from "@/lib/athletes/lesiones/etapas";
import { makeCannedChain, makeFilteredChain } from "./test-helpers/fake-supabase";

/**
 * RELOJ CONGELADO (GUARDA DEL PASADO, J8): los fixtures de este fichero viven
 * en fechas FIJAS de enero de 2026. Sin esto, el paso del tiempo real las
 * convierte en semanas VIVIDAS y la guarda del motor
 * (assign-catalog-workouts.ts § GUARDA DEL PASADO) las saca del alcance: los
 * tests caducaban solos. Congelado ANTES de la primera semana del fixture
 * (2026-01-05), el plan entero es futuro y el comportamiento del motor es bit
 * a bit el de siempre — que es exactamente lo que estos tests fijan.
 * `shouldAdvanceTime` deja correr los timers reales (los awaits del fake no se
 * cuelgan) — mismo patrón que foto-fill-horizonte.test.ts.
 */
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date(2026, 0, 1, 12, 0, 0));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("zoneIfForSessionWeight (PIN del fallback de ESTE consumidor)", () => {
  // 21-oct-2026: el IF sale de `ifDeLaZona` (lib/zones.ts), el centro de la
  // banda de la zona en su deporte; sin deporte, la media de los tres. Antes,
  // ZONE_IF a mano (Z4 0,88 · Z1 0,55) y el rodaje en Z2.
  it("una zona conocida usa su IF: el centro de su banda (Z4 = 1,00)", () => {
    expect(zoneIfForSessionWeight("Z4")).toBe(1);
    expect(zoneIfForSessionWeight("Z1", "carrera")).toBeCloseTo(0.73, 10);
    expect(zoneIfForSessionWeight("Z1", "ciclismo")).toBeCloseTo(0.665, 10);
  });

  it("celda sin zona (null) → Z1, el rodaje (≈0,70 sin deporte)", () => {
    expect(zoneIfForSessionWeight(null)).toBeCloseTo((0.73 + 0.665 + 0.71) / 3, 10);
    expect(zoneIfForSessionWeight(null, "carrera")).toBeCloseTo(0.73, 10);
  });

  it("zona desconocida → el IF de Z1 EN SILENCIO — la sesión pesa como un rodaje", () => {
    // La política divergente de su hermana computeZoneWeightedTss (que EXCLUYE
    // la zona y renormaliza) está pinneada en target-tss.test.ts. Aquí se fija
    // la de este consumidor: la sesión pesa como un rodaje (Z1) aunque la zona sea
    // ilegible, porque pesar 0 la sacaría del reparto del TSS. La pega (una
    // zona nueva del catálogo entraría pesando 0.7 sin aviso) está en el
    // docblock de zoneIfForSessionWeight; si se decide cerrarla, cambiar este
    // test a la vez.
    expect(zoneIfForSessionWeight("Z9")).toBeCloseTo((0.73 + 0.665 + 0.71) / 3, 10);
    expect(zoneIfForSessionWeight("umbral")).toBeCloseTo((0.73 + 0.665 + 0.71) / 3, 10);
  });
});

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

  // ───────────────────────────────────────────────────────────────────────
  // EL DESBORDE YA NO ROMPE LAS REGLAS EN SILENCIO
  //
  // Cuando `scheduleWeek` se NIEGA a colocar una sesión (dura sin hueco,
  // nado sin día de piscina) la sesión llega aquí sin día. Antes el reparto
  // era una rotación ciega que no miraba tope, ni días duros, ni días
  // permitidos — la regla se declaraba arriba y se rompía abajo. Estos
  // tests fijan que el desborde elige el mejor día LEGAL.
  // ───────────────────────────────────────────────────────────────────────

  it("el desborde NO junta dos duras el mismo día si queda un día libre", () => {
    // El scheduler colocó UNA dura de carrera el martes y se negó con la
    // segunda; hay días libres de sobra. Antes caía en el primer día de la
    // rotación (lunes) sin mirar nada; ahora debe evitar el día que ya tiene
    // una dura y separarse de ella.
    const sched = [{ day: 2, sessions: [{ discipline: "carrera", zone: "Z4" }] }];
    const days = assignDays(
      sched,
      [
        { discipline: "carrera", zone: "Z4" },
        { discipline: "ciclismo", zone: "Z5" },
      ],
      ALL,
    );
    // La primera consume el día del scheduler; la segunda (dura) NO puede
    // caer en ese mismo día.
    expect(days[0]).toBe(2);
    expect(days[1]).not.toBe(2);
  });

  it("el desborde respeta el tope de sesiones por día mientras quede hueco", () => {
    // Lunes y martes ya llenos (2 sesiones cada uno); miércoles libre.
    const sched = [
      { day: 1, sessions: [{ discipline: "natacion", zone: "Z1" }, { discipline: "ciclismo", zone: "Z1" }] },
      { day: 2, sessions: [{ discipline: "carrera", zone: "Z1" }, { discipline: "natacion", zone: "Z2" }] },
    ];
    const days = assignDays(
      sched,
      [
        { discipline: "natacion", zone: "Z1" },
        { discipline: "ciclismo", zone: "Z1" },
        { discipline: "carrera", zone: "Z1" },
        { discipline: "natacion", zone: "Z2" },
        { discipline: "carrera", zone: "Z3" }, // ← esta desborda
      ],
      [1, 2, 3],
      { maxSessionsPerDay: 2 },
    );
    expect(days[4]).toBe(3); // al día con hueco, no encima de uno lleno
  });

  it("el desborde respeta los días permitidos de la sesión (días de piscina)", () => {
    // Nado con piscina SOLO lunes y miércoles. El scheduler colocó dos y se
    // negó con la tercera: el desborde no puede mandarla a un día sin
    // piscina. Antes sí lo hacía, y sin decir nada.
    const sched = [
      { day: 1, sessions: [{ discipline: "natacion", zone: "Z2" }] },
      { day: 3, sessions: [{ discipline: "natacion", zone: "Z2" }] },
    ];
    const days = assignDays(
      sched,
      [
        { discipline: "natacion", zone: "Z2" },
        { discipline: "natacion", zone: "Z2" },
        { discipline: "natacion", zone: "Z2" },
      ],
      [1, 2, 3, 4, 5],
      { allowedDaysBySession: [[1, 3], [1, 3], [1, 3]] },
    );
    expect([1, 3]).toContain(days[2]);
  });

  it("sigue sin dejar NINGUNA sesión sin día (una fila necesita fecha)", () => {
    const days = assignDays(
      [],
      Array.from({ length: 5 }, () => ({ discipline: "carrera", zone: "Z4" })),
      [1, 2],
    );
    expect(days).toHaveLength(5);
    for (const d of days) expect([1, 2]).toContain(d);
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
  /** El motor SIEMPRE la escribe `false` — ausente del todo cuando cae al fallback defensivo (mismo criterio que `generated_status`). */
  is_manual_override?: boolean;
}

/**
 * Chains del fake por switch(tabla) — desde la cirugía de duplicación
 * 2026-08-21 viven en test-helpers/fake-supabase.ts (eran copias idénticas de
 * este fichero y path-b-cableado.test.ts). `makeChain` recibe la lista EXACTA
 * de métodos pass-through que tenía la copia local: uno fuera de la lista
 * sigue reventando con TypeError, igual que antes.
 */
const makeChain = (result: unknown) =>
  makeCannedChain(result, ["select", "eq", "neq", "not", "in", "order", "range", "limit"]);

const PERIO_ID = "10000000-0000-4000-8000-000000000001";
const ATHLETE_ID = "20000000-0000-4000-8000-000000000001";
const MESO_ID = "30000000-0000-4000-8000-000000000001";
const MICRO_ID = "40000000-0000-4000-8000-000000000001";
/** Segunda semana del MISMO mesociclo — solo existe con `twoMicrocycles`. */
const MICRO_ID_2 = "40000000-0000-4000-8000-000000000002";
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

/**
 * Asignación que YA existe en BD cuando corre el motor — lo que el P0 se
 * llevaba por delante. Shape idéntico al SELECT de propiedad que hace
 * `loadPlannedAssignments`.
 */
// `type` y no `interface` a propósito: los alias de objeto llevan índice de
// cadena implícito, así que encajan en el `Record<string, unknown>` que exige
// `makeFilteredChain` (el fake que sí honra `.in()`/`.eq()`).
type FakeExistingAssignment = {
  id: string;
  microcycle_id: string;
  scheduled_date: string;
  workout_id: number | null;
  session_id: string | null;
  scheduled_time: string | null;
  custom_description: string | null;
  planned_tss: number | null;
  override_warmup_session_id: string | null;
  override_cooldown_session_id: string | null;
  generated_status?: "pending" | "accepted" | "rejected" | null;
  /** Señal PRIMARIA de propiedad (migración 20260810142526_workout_assignments_manual_override.sql). */
  is_manual_override?: boolean;
  /** El fake filtra por él, igual que el `.eq("status","planned")` real. */
  status: "planned" | "completed" | "skipped";
};

interface FakeSupabaseOptions {
  /**
   * Obj6 completo: añade una TERCERA celda (carrera, Z3) sin workout en el
   * catálogo — resolveOrGenerate no puede resolver un match exacto y degrada
   * a la zona vecina (Z2 o Z4, empate a favor de la más baja), produciendo
   * una fila con `custom_description` marcado y `isGeneratedRow:true`.
   */
  includeZ3Gap?: boolean;
  /**
   * Obj6 completo (ampliado para is_manual_override, migración
   * 20260810142526_workout_assignments_manual_override.sql): simula que
   * `workout_assignments.generated_status` (Y `is_manual_override`, mismo
   * reintento combinado en el código real) NO existen todavía en BD — tanto
   * el SELECT de propiedad como el INSERT devuelven 42703 al mencionar
   * `generated_status`, para ejercitar los dos reintentos defensivos de
   * `assignCatalogWorkouts`. El nombre del flag se conserva (no se renombra)
   * para no ensanchar el diff de los tests existentes.
   */
  forceMissingGeneratedStatusColumn?: boolean;
  /** Asignaciones planificadas ya presentes en los microciclos del alcance. */
  existingAssignments?: FakeExistingAssignment[];
  /** Añade una SEGUNDA semana al plan, para poder probar el ALCANCE. */
  twoMicrocycles?: boolean;
  /** Días entrenables del atleta (default: los 7). */
  availableDays?: number[];
  /**
   * J1 · eventos del atleta (`athlete_goal_events`). `undefined` = la tabla NI
   * EXISTE en este fake (el `default` lanza) — ejercita el camino FAIL-SOFT de
   * `cargarReservasDeCarrera`, que debe dejar el plan bit a bit como siempre.
   * Con array (vacío incluido), la tabla responde normal.
   */
  goalEvents?: Array<{
    id: string;
    name: string;
    event_date: string;
    priority: string;
    distance: string | null;
    periodization_id: string | null;
    created_at: string;
  }>;
  /**
   * F6 · la MINI SEMANA propia del bloque (filas de `mesocycle_week_sessions`).
   * Ausente = el bloque usa la semana tipo de la temporada (como siempre).
   */
  miniSemana?: Array<Record<string, unknown>>;
}

function makeFakeSupabase(
  opts: FakeSupabaseOptions = {},
): {
  supabase: SupabaseLike;
  insertedRows: FakeAssignmentRow[];
  /** IDs que el motor pidió BORRAR (nunca debería haber ahí nada ajeno). */
  deletedIds: string[];
} {
  const insertedRows: FakeAssignmentRow[] = [];
  const deletedIds: string[] = [];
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
        case "periodization_day_preferences":
          // Sin patrón semanal fijado por defecto en estos fixtures — los
          // tests de pinnedDays viven en session-scheduler.test.ts (puro,
          // sin DB); aquí solo importa que la query no rompa el fake.
          return makeChain({ data: [], error: null });
        case "periodizations":
          return makeChain({ data: { athlete_id: ATHLETE_ID }, error: null });
        case "athletes":
          return makeChain({
            data: { available_days: opts.availableDays ?? [1, 2, 3, 4, 5, 6, 7] },
            error: null,
          });
        case "athlete_goal_events":
          // `undefined` = tabla ausente (lanza como el default) → camino
          // fail-soft de cargarReservasDeCarrera, plan idéntico al de siempre.
          if (opts.goalEvents === undefined)
            throw new Error(`fake supabase: tabla no esperada en este test: "${table}"`);
          return makeChain({ data: opts.goalEvents, error: null });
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
          return makeChain({
            data: [
              {
                id: MESO_ID,
                phase_id: PHASE_ID,
                ...(opts.miniSemana ? { start_date: "2026-01-05", end_date: "2026-02-01", order_index: 0, semana_tipo_propia: true } : {}),
              },
            ],
            error: null,
          });
        case "mesocycle_week_sessions":
          return makeChain({ data: opts.miniSemana ?? [], error: null });
        case "training_phases":
          // "especifico" → planPhaseFromTrainingPhaseCode → "build" (discipline-volume.ts).
          return makeChain({ data: [{ id: PHASE_ID, code: "especifico" }], error: null });
        case "microcycles":
          return makeChain({
            data: [
              { id: MICRO_ID, week_start: "2026-01-05", microcycle_type: "CARGA", mesocycle_id: MESO_ID, target_tss: 300 },
              ...(opts.twoMicrocycles
                ? [{ id: MICRO_ID_2, week_start: "2026-01-12", microcycle_type: "CARGA", mesocycle_id: MESO_ID, target_tss: 300 }]
                : []),
            ],
            error: null,
          });
        case "microcycle_zone_distribution":
          return makeFilteredChain([
            { microcycle_id: MICRO_ID, zone_id: ZONE_Z2, discipline_id: DISC_CARRERA, planned_sessions_count: 1 },
            { microcycle_id: MICRO_ID, zone_id: ZONE_Z4, discipline_id: DISC_CARRERA, planned_sessions_count: 1 },
            ...(opts.includeZ3Gap
              ? [{ microcycle_id: MICRO_ID, zone_id: ZONE_Z3, discipline_id: DISC_CARRERA, planned_sessions_count: 1 }]
              : []),
            ...(opts.twoMicrocycles
              ? [
                  { microcycle_id: MICRO_ID_2, zone_id: ZONE_Z2, discipline_id: DISC_CARRERA, planned_sessions_count: 1 },
                  { microcycle_id: MICRO_ID_2, zone_id: ZONE_Z4, discipline_id: DISC_CARRERA, planned_sessions_count: 1 },
                ]
              : []),
          ]);
        case "microcycle_plan_volume":
          return makeFilteredChain([
            { microcycle_id: MICRO_ID, discipline_id: DISC_CARRERA, planned_duration_s: 5 * 3600, planned_sessions_count: 2 },
            ...(opts.twoMicrocycles
              ? [{ microcycle_id: MICRO_ID_2, discipline_id: DISC_CARRERA, planned_duration_s: 5 * 3600, planned_sessions_count: 2 }]
              : []),
          ]);
        case "workout_assignments":
          return {
            // SELECT de propiedad (loadPlannedAssignments). Pre-migración de
            // `generated_status` devuelve 42703 igual que lo haría PostgREST.
            select: (columns: string) => {
              if (opts.forceMissingGeneratedStatusColumn && columns.includes("generated_status")) {
                return makeChain({
                  data: null,
                  error: {
                    code: "42703",
                    message: 'column workout_assignments.generated_status does not exist',
                  },
                });
              }
              const rows = (opts.existingAssignments ?? []).map((r) => {
                if (!opts.forceMissingGeneratedStatusColumn) return r;
                // Columna ausente = campo ausente del todo (undefined), no null.
                const { generated_status: _omit, ...rest } = r;
                void _omit;
                return rest;
              });
              return makeFilteredChain(rows);
            },
            delete: () => {
              const chain: Record<string, unknown> = {};
              chain.in = (_column: string, ids: string[]) => {
                deletedIds.push(...ids);
                return makeChain({ error: null });
              };
              chain.eq = () => chain;
              chain.then = (resolve: (v: unknown) => void) => Promise.resolve({ error: null }).then(resolve);
              return chain;
            },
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
  return { supabase, insertedRows, deletedIds };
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

  it("DEFENSIVO: columna generated_status ausente (42703) — reintenta el insert sin el campo (Y sin is_manual_override, mismo reintento), la generación no se rompe", async () => {
    const { supabase, insertedRows } = makeFakeSupabase({
      includeZ3Gap: true,
      forceMissingGeneratedStatusColumn: true,
    });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6);

    expect(result.ok).toBe(true);
    expect(insertedRows.length).toBeGreaterThan(0);
    // El fallback quitó AMBOS campos POR COMPLETO (no solo los dejó
    // null/undefined) — el insert queda indistinguible del comportamiento
    // previo a Obj6 y a la migración de is_manual_override.
    for (const r of insertedRows) {
      expect(Object.prototype.hasOwnProperty.call(r, "generated_status")).toBe(
        false,
      );
      expect(Object.prototype.hasOwnProperty.call(r, "is_manual_override")).toBe(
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

// ---------------------------------------------------------------------------
// P0 — el rellenado ya NO borra el trabajo del coach ni el de la IA
// ---------------------------------------------------------------------------
//
// El bug: `DELETE … WHERE microcycle_id IN (TODOS) AND status='planned'` en
// CADA pasada. Como todo lo planificado nace 'planned', se llevaba por delante
// las propuestas de IA aceptadas, los entrenos asignados a mano, las sesiones
// de biblioteca, la fuerza y la cola "Por validar" ya revisada.
//
// Cada protección se valida por SABOTAJE: junto al caso protegido va su
// GEMELO, idéntico salvo en la columna que lo protege, y ese SÍ se borra. Sin
// esa pareja, un predicado que devolviera `false` siempre haría pasar todos
// los tests de supervivencia sin proteger nada real.

/** Fila existente con todo a null salvo lo que el caso quiera marcar. */
function existingAssignment(
  overrides: Partial<FakeExistingAssignment> & { id: string },
): FakeExistingAssignment {
  return {
    microcycle_id: MICRO_ID,
    scheduled_date: "2026-01-08",
    workout_id: null,
    session_id: null,
    scheduled_time: null,
    custom_description: null,
    planned_tss: null,
    override_warmup_session_id: null,
    override_cooldown_session_id: null,
    generated_status: null,
    is_manual_override: false,
    status: "planned",
    ...overrides,
  };
}

/**
 * Fila con el shape EXACTO que escribe el motor (workout de catálogo, carga
 * por sesión, sin marcas humanas). Es el gemelo de sabotaje: todo lo que se
 * parezca a esto SÍ debe borrarse.
 */
function engineSeededAssignment(
  overrides: Partial<FakeExistingAssignment> & { id: string },
): FakeExistingAssignment {
  return existingAssignment({ workout_id: WORKOUT_Z2, planned_tss: 120, ...overrides });
}

describe("isEngineSeededAssignment — de quién es cada asignación (predicado puro)", () => {
  it("SÍ es del motor: workout de catálogo + carga por sesión y ninguna marca humana", () => {
    expect(isEngineSeededAssignment(engineSeededAssignment({ id: "a" }))).toBe(true);
  });

  it("SÍ es del motor: la fila GENERADA todavía pendiente de validar", () => {
    expect(
      isEngineSeededAssignment(
        engineSeededAssignment({
          id: "a",
          custom_description: "⚙ GENERADO: adaptado de Z2 para Z3 — pendiente de validación del coach",
          generated_status: "pending",
        }),
      ),
    ).toBe(true);
  });

  it.each([
    ["fuerza / texto libre / propuesta IA custom (sin workout)", { workout_id: null }],
    ["sesión de biblioteca (session_id)", { session_id: "90000000-0000-4000-8000-000000000001" }],
    ["alguien le puso hora", { scheduled_time: "07:30:00" }],
    ["calentamiento sustituido", { override_warmup_session_id: "90000000-0000-4000-8000-000000000002" }],
    ["vuelta a la calma sustituida", { override_cooldown_session_id: "90000000-0000-4000-8000-000000000003" }],
    ["descripción escrita por una persona", { custom_description: "Rodaje suave, sin mirar el ritmo" }],
    ["generado que el coach YA validó", { generated_status: "accepted" as const }],
    ["generado que el coach rechazó", { generated_status: "rejected" as const }],
    ["entreno de catálogo puesto a mano (sin carga del motor)", { planned_tss: null }],
    ["marcado a mano por el coach (is_manual_override=true)", { is_manual_override: true }],
  ])("NO es del motor: %s", (_label, patch) => {
    expect(isEngineSeededAssignment(engineSeededAssignment({ id: "a", ...patch }))).toBe(false);
  });

  it("columna generated_status AUSENTE (migración sin aplicar) = sin información, no bloquea", () => {
    const { generated_status: _omit, ...withoutColumn } = engineSeededAssignment({ id: "a" });
    void _omit;
    expect(isEngineSeededAssignment(withoutColumn)).toBe(true);
  });

  it("columna is_manual_override AUSENTE (migración sin aplicar) = sin información, cae a las condiciones heredadas", () => {
    const { is_manual_override: _omit, ...withoutColumn } = engineSeededAssignment({ id: "a" });
    void _omit;
    expect(isEngineSeededAssignment(withoutColumn)).toBe(true);
  });

  it("SÍ protege SIN ninguna otra marca: shape 100% motor (workout_id + planned_tss, nada más) con is_manual_override=true — el caso de orchestrate_micro_commit tras el parche", () => {
    // Antes de is_manual_override esta fila era indistinguible del motor
    // (§ LÍMITE HISTÓRICO del docblock de isEngineSeededAssignment): mismo
    // workout_id, misma carga, sin session_id/scheduled_time/overrides/texto
    // humano/generated_status que la delataran. is_manual_override=true es
    // la ÚNICA razón de que ahora quede protegida.
    expect(
      isEngineSeededAssignment(engineSeededAssignment({ id: "a", is_manual_override: true })),
    ).toBe(false);
  });
});

describe("assignCatalogWorkouts — (a) el trabajo de la IA sobrevive al rellenado", () => {
  it("una propuesta de IA aceptada como custom (acceptAsCustom) NO se borra", async () => {
    const aiProposal = existingAssignment({
      id: "ia-1",
      custom_description: "6x1000 a ritmo umbral con 200 de recuperación",
    });
    const { supabase, deletedIds } = makeFakeSupabase({ existingAssignments: [aiProposal] });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(deletedIds).not.toContain("ia-1");
    expect(result.preserved).toBe(1);
    expect(result.deleted).toBe(0);
  });

  it("una propuesta de IA comprometida vía orchestrate_micro_commit (el coach la ACEPTÓ en el asistente) NO se borra — shape indistinguible del motor salvo is_manual_override", async () => {
    // orchestrate_micro_commit (supabase/migrations/20260810110100_patch_
    // micro_commit_manual_override.sql) escribe EXACTAMENTE
    // {microcycle_id, scheduled_date, workout_id, planned_tss, status,
    // is_manual_override:true} -- antes del parche, sin la última columna,
    // esta fila era el caso (b) del § LÍMITE HISTÓRICO (docblock de
    // isEngineSeededAssignment): indistinguible del motor byte a byte.
    const aiCommitted = engineSeededAssignment({ id: "ia-micro-commit", is_manual_override: true });
    const { supabase, deletedIds } = makeFakeSupabase({ existingAssignments: [aiCommitted] });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(deletedIds).not.toContain("ia-micro-commit");
    // Desde SEMANAS DEL ENTRENADOR la protección es más ancha que la fila: la
    // semana entera sale del alcance (ni se lee para borrar ni se escribe en
    // ella), así que ya no cuenta como «preservada» sino como semana suya.
    expect(result.semanasDelEntrenadorExcluidas).toBe(1);
    expect(result.preserved).toBe(0);
    expect(result.deleted).toBe(0);
  });

  it("la cola 'Por validar' YA revisada (generated_status='accepted') NO se borra…", async () => {
    const reviewed = engineSeededAssignment({
      id: "validada",
      custom_description: "⚙ GENERADO: adaptado de Z2 para Z3",
      generated_status: "accepted",
    });
    const { supabase, deletedIds } = makeFakeSupabase({ existingAssignments: [reviewed] });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6);

    expect(result.ok && result.preserved).toBe(1);
    expect(deletedIds).toEqual([]);
  });

  it("…pero la MISMA fila sin revisar ('pending') sí se regenera [SABOTAJE]", async () => {
    const pending = engineSeededAssignment({
      id: "sin-validar",
      custom_description: "⚙ GENERADO: adaptado de Z2 para Z3",
      generated_status: "pending",
    });
    const { supabase, deletedIds } = makeFakeSupabase({ existingAssignments: [pending] });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6);

    expect(deletedIds).toEqual(["sin-validar"]);
    expect(result.ok && result.preserved).toBe(0);
  });
});

describe("assignCatalogWorkouts — (b) el trabajo del coach sobrevive al rellenado", () => {
  it("entreno de catálogo asignado A MANO (assignWorkout), sesión de biblioteca y texto libre: los tres se conservan", async () => {
    const manuales = [
      // assignWorkout con un workout del catálogo: el caso más difícil, porque
      // solo lo separa del motor la carga por sesión que el coach nunca escribe.
      existingAssignment({ id: "mano-catalogo", workout_id: 777 }),
      // assignSession (biblioteca).
      existingAssignment({ id: "mano-sesion", session_id: "90000000-0000-4000-8000-000000000001" }),
      // assignWorkout con descripción libre.
      existingAssignment({ id: "mano-texto", custom_description: "Test de 20 min, cuesta suave" }),
    ];
    const { supabase, deletedIds } = makeFakeSupabase({ existingAssignments: manuales });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(deletedIds).toEqual([]);
    expect(result.preserved).toBe(3);
  });

  it("la fuerza (workout_id null + dosis) sobrevive: su hermana la recoloca, no la recrea desde aquí", async () => {
    const fuerza = existingAssignment({ id: "gym", custom_description: "3 x 8 (20) ~65% 1RM. R:1m30" });
    const { supabase, deletedIds } = makeFakeSupabase({ existingAssignments: [fuerza] });

    await assignCatalogWorkouts(supabase, PERIO_ID, 6);

    expect(deletedIds).toEqual([]);
  });

  it("un entreno que el atleta ya ha completado no entra siquiera en el reparto", async () => {
    const hecho = engineSeededAssignment({ id: "hecho", status: "completed" });
    const { supabase, deletedIds } = makeFakeSupabase({ existingAssignments: [hecho] });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6);

    expect(deletedIds).toEqual([]);
    expect(result.ok && result.preserved).toBe(0); // ni preservada ni borrada: fuera del alcance
  });
});

describe("assignCatalogWorkouts — (c) una movida de día sobrevive", () => {
  it("la asignación que el coach arrastró a otro día sigue ahí, y en el día al que la movió", async () => {
    // moveAssignment (actions.ts) solo hace UPDATE de scheduled_date /
    // microcycle_id: la fila conserva las marcas de quien la creó. Aquí, una
    // sesión de biblioteca movida del miércoles al viernes.
    const movida = existingAssignment({
      id: "movida",
      session_id: "90000000-0000-4000-8000-000000000001",
      scheduled_date: "2026-01-09",
    });
    const { supabase, deletedIds } = makeFakeSupabase({ existingAssignments: [movida] });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6);

    expect(deletedIds).toEqual([]);
    expect(result.ok && result.preserved).toBe(1);
  });

  it("YA NO es un límite conocido: mover una fila que el motor sembró SÍ la protege — moveAssignment marca is_manual_override=true", async () => {
    // Hasta la migración 20260810142526_workout_assignments_manual_override.sql
    // este test se llamaba "LÍMITE CONOCIDO" y fijaba a propósito que una fila
    // del motor arrastrada a otro día seguía teniendo exactamente las mismas
    // columnas que una que nadie tocó (sin columna de PROCEDENCIA, drag&drop
    // solo hacía UPDATE de scheduled_date/microcycle_id — ver el § LÍMITE
    // HISTÓRICO del docblock de isEngineSeededAssignment). moveAssignment
    // (app/(app)/periodization/actions.ts) ahora marca is_manual_override=true
    // al mover, así que la fila SIEMPRE llega aquí ya protegida — el gemelo de
    // sabotaje de este test (que la fila SIN mover sí se borra) sigue vivo en
    // el describe "(d) regenerar SÍ rehace lo que el motor sembró".
    const engineMoved = engineSeededAssignment({
      id: "motor-movida",
      scheduled_date: "2026-01-11",
      is_manual_override: true,
    });
    const { supabase, deletedIds } = makeFakeSupabase({ existingAssignments: [engineMoved] });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6);

    expect(deletedIds).toEqual([]);
    // La semana de la fila movida es ya del entrenador: fuera del alcance entera.
    expect(result.ok && result.semanasDelEntrenadorExcluidas).toBe(1);
  });
});

describe("assignCatalogWorkouts — (d) regenerar SÍ rehace lo que el motor sembró", () => {
  it("borra sus propias filas y vuelve a crear las sesiones de la foto", async () => {
    const previas = [
      engineSeededAssignment({ id: "motor-1", workout_id: WORKOUT_Z2, scheduled_date: "2026-01-05" }),
      engineSeededAssignment({ id: "motor-2", workout_id: WORKOUT_Z4, scheduled_date: "2026-01-06" }),
    ];
    const { supabase, deletedIds, insertedRows } = makeFakeSupabase({ existingAssignments: previas });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect([...deletedIds].sort()).toEqual(["motor-1", "motor-2"]);
    expect(result.deleted).toBe(2);
    expect(result.preserved).toBe(0);
    expect(insertedRows).toHaveLength(2);
    expect(insertedRows.map((r) => r.workout_id).sort()).toEqual([WORKOUT_Z2, WORKOUT_Z4]);
  });
});

describe("assignCatalogWorkouts — (e) idempotencia: repetir la foto no destruye ni duplica", () => {
  it("segunda pasada = mismas asignaciones que la primera, sin duplicar", async () => {
    const first = makeFakeSupabase();
    const r1 = await assignCatalogWorkouts(first.supabase, PERIO_ID, 6);
    expect(r1.ok).toBe(true);
    expect(first.insertedRows).toHaveLength(2);

    // Lo que la primera pasada dejó en BD, tal cual, para la segunda.
    const persisted = first.insertedRows.map((r, i) =>
      existingAssignment({
        id: `motor-${i}`,
        microcycle_id: r.microcycle_id,
        scheduled_date: r.scheduled_date,
        workout_id: r.workout_id,
        planned_tss: r.planned_tss,
        custom_description: r.custom_description,
        generated_status: r.generated_status ?? null,
      }),
    );
    const second = makeFakeSupabase({ existingAssignments: persisted });
    const r2 = await assignCatalogWorkouts(second.supabase, PERIO_ID, 6);

    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    expect(r2.deleted).toBe(2);
    expect(second.insertedRows).toHaveLength(2);
    // Mismo resultado final: mismos (fecha, workout), no el doble.
    const key = (r: FakeAssignmentRow) => `${r.scheduled_date}|${r.workout_id}`;
    expect(second.insertedRows.map(key).sort()).toEqual(first.insertedRows.map(key).sort());
  });

  it("una fila del motor que no se pudo reconocer (sin carga) NO se duplica: el hueco ya está ocupado", async () => {
    // El límite declarado de isEngineSeededAssignment: planned_tss null la
    // protege por si fuera del coach. Sin el anti-duplicado por hueco, la
    // pasada siguiente crearía una segunda copia del mismo entreno el mismo
    // día. Se replica el hueco EXACTO que el motor elige.
    const probe = makeFakeSupabase();
    await assignCatalogWorkouts(probe.supabase, PERIO_ID, 6);
    const z2 = probe.insertedRows.find((r) => r.workout_id === WORKOUT_Z2)!;

    const { supabase, deletedIds, insertedRows } = makeFakeSupabase({
      existingAssignments: [
        existingAssignment({
          id: "sin-carga",
          scheduled_date: z2.scheduled_date,
          workout_id: WORKOUT_Z2,
          planned_tss: null,
        }),
      ],
    });
    const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(deletedIds).toEqual([]);
    expect(result.skippedOccupied).toBe(1);
    expect(insertedRows.filter((r) => r.workout_id === WORKOUT_Z2)).toHaveLength(0);
  });
});

describe("assignCatalogWorkouts — ALCANCE: solo los microciclos que esta ejecución rellena", () => {
  it("una semana FUERA del alcance no se toca: ni se lee, ni se borra, ni se siembra", async () => {
    const otraSemana = engineSeededAssignment({
      id: "semana-2",
      microcycle_id: MICRO_ID_2,
      scheduled_date: "2026-01-13",
    });
    const { supabase, deletedIds, insertedRows } = makeFakeSupabase({
      twoMicrocycles: true,
      existingAssignments: [otraSemana],
    });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6, undefined, {
      microcycleIds: [MICRO_ID],
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(deletedIds).toEqual([]); // la fila de la semana 2 ni se mira
    expect(insertedRows.every((r) => r.microcycle_id === MICRO_ID)).toBe(true);
  });

  it("sin alcance declarado sigue trabajando sobre TODO el plan (comportamiento histórico)", async () => {
    const { supabase, insertedRows } = makeFakeSupabase({ twoMicrocycles: true });

    await assignCatalogWorkouts(supabase, PERIO_ID, 6);

    expect(new Set(insertedRows.map((r) => r.microcycle_id))).toEqual(new Set([MICRO_ID, MICRO_ID_2]));
  });

  it("alcance vacío = no se toca NADA (ni un borrado de más)", async () => {
    const previa = engineSeededAssignment({ id: "motor-1" });
    const { supabase, deletedIds, insertedRows } = makeFakeSupabase({ existingAssignments: [previa] });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6, undefined, { microcycleIds: [] });

    expect(result).toEqual({
      ok: true,
      created: 0,
      generated: 0,
      // PATH B: sesiones GENERADAS on-demand. 0 aquí y en toda la batería
      // mientras el interruptor esté apagado (no se pasa `makeGenerateOnMiss`).
      generatedNew: 0,
      unresolved: 0,
      // F1 · LESIÓN: restrictedExcludedCount/restrictedZoneCappedCount/
      // restrictedZoneCapGapCount — campos nuevos de AssignResult, también
      // en 0 en la salida temprana de alcance vacío (no se procesó ninguna
      // sesión, y este test no pasa `constraints` de todos modos).
      restrictedExcludedCount: 0,
      restrictedZoneCappedCount: 0,
      restrictedZoneCapGapCount: 0,
      schedWarningWeeks: 0,
      // Auditoría del reparto FINAL (dos duras el mismo día, tope por día,
      // días de piscina): campo nuevo de AssignResult, en 0 en la salida
      // temprana de alcance vacío — no se repartió ninguna sesión.
      placementBreaches: {
        twoHardSameDay: 0,
        overCapacity: 0,
        strengthWithHard: 0,
        sameSystemTooClose: 0,
        outsideAllowedDays: 0,
        details: [],
      },
      deleted: 0,
      preserved: 0,
      skippedOccupied: 0,
      // GUARDA DEL PASADO (J8): campos nuevos de AssignResult. Con el reloj
      // congelado antes del fixture no hay semanas vividas que excluir — el
      // alcance vacío aquí lo pide el caller, no la guarda.
      semanasVividasExcluidas: 0,
      semanasDelEntrenadorExcluidas: 0,
      semanasDelEntrenadorIds: [],
      alcanceEscrito: [],
      diasVividosExcluidos: 0,
      weekSchedules: [],
      levelGaps: [],
      // P0 "dos días el mismo entreno" + aviso bloque-sin-escalera: campos
      // nuevos de AssignResult, también en 0 en la salida temprana de alcance
      // vacío (no se procesó ninguna sesión).
      noLadderCount: 0,
      noLadderByDesignCount: 0,
      repeatedCount: 0,
      // CAMBIA con la escalera por DUREZA (D4.3): `AssignResult` gana el bloque
      // `hardnessLadder` (cuántos peldaños los eligió la dureza medida, cuántos
      // cayeron al índice, cuántos se desviaron del objetivo). La salida
      // temprana de alcance vacío no procesa ninguna sesión, así que va todo a
      // 0 — pero el campo TIENE que estar, porque el tipo lo exige y este test
      // compara la forma COMPLETA del resultado a propósito.
      //
      // Y CAMBIA otra vez cuando el motor pasa a LEER LA SEMÁNTICA del catálogo:
      // `byPolicy` desglosa por qué política se eligió cada peldaño (rampa /
      // rotación / creciente / fallback) y `rotationRepeats` cuenta las
      // rotaciones que tuvieron que repetir forma. Mismo motivo para estar aquí:
      // la forma completa se compara a propósito.
      hardnessLadder: {
        byHardness: 0,
        byIndex: 0,
        offTarget: 0,
        stalled: 0,
        byPolicy: { rampa: 0, rotacion: 0, creciente: 0, fallback: 0 },
        rotationRepeats: 0,
      },
      // J1 · DÍA DE CARRERA RESERVADO: campo nuevo de AssignResult — en la
      // salida temprana de alcance vacío no se reservó nada (ni se leyó el
      // atleta). Mismo motivo que hardnessLadder para estar aquí: este test
      // compara la forma COMPLETA del resultado a propósito.
      reservaDeCarrera: { semanasConDiaReservado: 0, avisosVisperaIntermedia: [], avisosTransicionSuave: [] },
    });
    expect(deletedIds).toEqual([]);
    expect(insertedRows).toEqual([]);
  });

  it("un microciclo ajeno al plan no puede colar un borrado (se intersecta con los del plan)", async () => {
    const previa = engineSeededAssignment({ id: "motor-1" });
    const { supabase, deletedIds } = makeFakeSupabase({ existingAssignments: [previa] });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6, undefined, {
      microcycleIds: ["50000000-0000-4000-8000-0000000000ff"],
    });

    expect(result.ok && result.deleted).toBe(0);
    expect(deletedIds).toEqual([]);
  });
});

describe("assignCatalogWorkouts — la propiedad se decide igual sin la columna generated_status", () => {
  it("pre-migración: el marcador de texto basta para reconocer lo GENERADO del motor", async () => {
    const generada = engineSeededAssignment({
      id: "generada-vieja",
      custom_description: "⚙ GENERADO: adaptado de Z2 para Z3",
    });
    const coach = existingAssignment({ id: "del-coach", custom_description: "Series en cuesta" });
    const { supabase, deletedIds } = makeFakeSupabase({
      forceMissingGeneratedStatusColumn: true,
      existingAssignments: [generada, coach],
    });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6);

    expect(result.ok).toBe(true);
    expect(deletedIds).toEqual(["generada-vieja"]);
    expect(result.ok && result.preserved).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// LA ESCALERA — piezas puras
// ---------------------------------------------------------------------------
//
// R1-R5 (docs/specs/importacion-historico-coach/progresiones.md): un peldaño
// por semana, la zona no se toca, y la escalera TERMINA BAJANDO (en la semana
// de descarga). Antes de este fix el sembrado ni pedía `variation_index` ni
// `family_id`, así que `pickRotating` daba un paseo cíclico (`seed % n`) que
// volvía al peldaño 1 cada n semanas y NUNCA bajaba en la descarga.

const FAM = "70000000-0000-4000-8000-0000000000aa";

/**
 * Peldaño de escalera para los tests puros. Los `workoutId` van a PROPÓSITO en
 * orden INVERSO al `variation_index`: la duda del auditor era si ordenar por
 * `workoutId` equivale a ordenar por `variation_index`, y la respuesta medida
 * en BD (2026-07) es que NO en general — coinciden dentro de un bloque (6
 * discrepancias / 2.466 filas) pero divergen en el 86-88 % de las posiciones en
 * cuanto el pool abarca varios niveles o familias (los tiers 3 y 4 de
 * `resolveCatalogWorkout`). Con los ids invertidos, un test que pasara
 * ordenando por id sería imposible.
 */
function rung(variationIndex: number, overrides: Partial<CatalogBlockRow> = {}): CatalogBlockRow {
  return {
    workoutId: 900 + (11 - variationIndex),
    disciplineId: 3,
    zoneId: 20,
    zoneCode: "Z2",
    objectiveId: 1,
    levelId: 100,
    estimatedTss: 40,
    variationIndex,
    familyId: FAM,
    ...overrides,
  };
}

const LADDER = [1, 2, 3, 4, 5].map((i) => rung(i));

describe("isDeloadWeekType — qué semanas hacen bajar la escalera (R5)", () => {
  it.each([
    ["REC", true],
    ["RECU", true],
    ["AJUSTE", true],
    ["CARGA", false],
    ["IMPACTO", false],
  ])("%s → %s", (type, expected) => {
    expect(isDeloadWeekType(type as string)).toBe(expected);
  });

  it("null/desconocido NO es descarga (la derivación del tipo se hace aguas arriba)", () => {
    expect(isDeloadWeekType(null)).toBe(false);
    expect(isDeloadWeekType(undefined)).toBe(false);
    expect(isDeloadWeekType("LO_QUE_SEA")).toBe(false);
  });
});

describe("collectFamilyRungs — la escalera es la familia A MI NIVEL", () => {
  const index: CatalogBlockRow[] = [
    ...LADDER,
    // Misma familia, OTRO nivel: cada nivel reinicia su variation_index en 1,
    // así que mezclarlos haría colisionar los números de peldaño.
    rung(1, { workoutId: 800, levelId: 200 }),
    rung(2, { workoutId: 801, levelId: 200 }),
    // Otra familia.
    rung(1, { workoutId: 700, familyId: "70000000-0000-4000-8000-0000000000bb" }),
    // Sin familia (bloque suelto del catálogo).
    rung(1, { workoutId: 600, familyId: null }),
  ];

  it("solo los peldaños de la misma familia Y el mismo nivel", () => {
    const rungs = collectFamilyRungs(index, LADDER[0]!);
    expect(rungs.map((r) => r.workoutId).sort()).toEqual(LADDER.map((r) => r.workoutId).sort());
  });

  it("un bloque SIN familia no tiene escalera (→ el caller cae a la rotación)", () => {
    expect(collectFamilyRungs(index, rung(1, { workoutId: 600, familyId: null }))).toEqual([]);
  });

  it("descarta los peldaños sin variation_index (catálogo a medio migrar)", () => {
    const conHueco = [...LADDER, rung(9, { workoutId: 555, variationIndex: null })];
    expect(collectFamilyRungs(conHueco, LADDER[0]!).some((r) => r.workoutId === 555)).toBe(false);
  });
});

describe("stepLadderByIndex — un peldaño por semana, y abajo en la descarga", () => {
  it("primera vez en el plan → el peldaño MÁS BAJO (la escalera empieza abajo)", () => {
    expect(stepLadderByIndex(LADDER, null, false)?.rung.variationIndex).toBe(1);
  });

  it("semana de carga → el peldaño inmediatamente POR ENCIMA (R1/R3)", () => {
    expect(stepLadderByIndex(LADDER, 2, false)?.rung.variationIndex).toBe(3);
  });

  it("semana de descarga → el peldaño inmediatamente POR DEBAJO (R5)", () => {
    expect(stepLadderByIndex(LADDER, 3, true)?.rung.variationIndex).toBe(2);
  });

  it("ELIGE POR variation_index, NO por workoutId [SABOTAJE: los ids van invertidos]", () => {
    // vi=3 ⇒ workoutId 908. Si el paso ordenara por id, el 3.er peldaño sería el
    // 902 (vi=9) — que es exactamente lo que hacía pickRotating.
    expect(stepLadderByIndex(LADDER, 2, false)?.rung.workoutId).toBe(908);
  });

  it("en el tope se QUEDA en el tope (no reinicia solo: bajar lo manda la descarga)", () => {
    expect(stepLadderByIndex(LADDER, 5, false)?.rung.variationIndex).toBe(5);
    expect(stepLadderByIndex(LADDER, 99, false)?.rung.variationIndex).toBe(5);
  });

  it("en el suelo no baja de ahí", () => {
    expect(stepLadderByIndex(LADDER, 1, true)?.rung.variationIndex).toBe(1);
  });

  it("`occurrence` da VARIEDAD dentro de la semana sin mover el peldaño de la semana", () => {
    const first = stepLadderByIndex(LADDER, 2, false, 0)!;
    const second = stepLadderByIndex(LADDER, 2, false, 1)!;
    expect(first.rung.variationIndex).toBe(3);
    expect(second.rung.variationIndex).toBe(4); // no es un clon del primero…
    // …pero la semana avanza UN solo escalón (R1): las dos declaran la misma base.
    expect(first.weekVariationIndex).toBe(3);
    expect(second.weekVariationIndex).toBe(3);
  });

  it("un `occurrence` que se sale de la escalera se queda en el tope, no rompe", () => {
    expect(stepLadderByIndex(LADDER, 2, false, 99)?.rung.variationIndex).toBe(5);
  });

  it("sin peldaños → null (el caller conserva lo que eligió la rotación)", () => {
    expect(stepLadderByIndex([], 1, false)).toBeNull();
    expect(stepLadderByIndex([rung(1, { variationIndex: null })], 1, false)).toBeNull();
  });

  it("es determinista", () => {
    expect(stepLadderByIndex(LADDER, 2, false)).toEqual(stepLadderByIndex(LADDER, 2, false));
  });
});

// ---------------------------------------------------------------------------
// LA ESCALERA + EL NIVEL POR DISCIPLINA, de punta a punta
// ---------------------------------------------------------------------------
//
// Fixture de SEIS semanas (CARGA ×3 → REC → CARGA ×2), DOS disciplinas con
// niveles MUY distintos (nado N9 / carrera N3) y una familia por disciplina con
// 5 peldaños en cada uno de los 3 niveles del catálogo.
//
// Codificación de `workoutId` (reversible, y con los ids en orden INVERSO al
// variation_index a propósito — ver `rung` arriba):
//     workoutId = base(disciplina) + nivelN*100 + (11 - variationIndex)
//   nado 1000 · carrera 2000.

const DISC_NATACION = 1;
const FAM_NAT = "70000000-0000-4000-8000-00000000fa01";
const FAM_RUN = "70000000-0000-4000-8000-00000000fa02";
/** Niveles que existen en el catálogo de este fixture. */
const LADDER_LEVELS = [3, 6, 9];
const LADDER_RUNGS = [1, 2, 3, 4, 5];
const LADDER_WEEKS = ["2026-01-05", "2026-01-12", "2026-01-19", "2026-01-26", "2026-02-02", "2026-02-09"];
/** La 4.ª semana es la DESCARGA: ahí la escalera tiene que BAJAR (R5). */
const LADDER_WEEK_TYPES = ["CARGA", "CARGA", "CARGA", "REC", "CARGA", "CARGA"];
const LADDER_MICRO_IDS = LADDER_WEEKS.map((_, i) => `41000000-0000-4000-8000-00000000000${i + 1}`);

const ladderWorkoutId = (disciplineId: number, levelN: number, vi: number) =>
  (disciplineId === DISC_NATACION ? 1000 : 2000) + levelN * 100 + (11 - vi);
/** Decodifica el id: peldaño, nivel y disciplina de una fila insertada. */
const viOf = (workoutId: number) => 11 - (workoutId % 100);
const levelNOf = (workoutId: number) => Math.floor((workoutId % 1000) / 100);
const isSwim = (workoutId: number) => workoutId < 2000;

interface LadderFixtureOptions {
  /** Borra `family_id` de todo el catálogo: sin escalera, debe caer a la rotación. */
  noFamily?: boolean;
  existingAssignments?: FakeExistingAssignment[];
  /**
   * DUREZA (`workouts.hardness`) de cada peldaño, indexada por `variation_index
   * − 1`. Ausente ⇒ catálogo SIN medir, que es el caso de los tests históricos
   * de esta escalera: ahí el motor cae al paso por índice y su comportamiento no
   * cambia ni un peldaño. Presente ⇒ manda `selectRungByHardness`.
   */
  hardnessCurve?: ReadonlyArray<number | null>;
  /** `workout_blocks.hardness_span` del bloque (opcional, solo informativo). */
  hardnessSpan?: number | null;
  /**
   * `workout_blocks.progression_semantics` CRUDO (el jsonb tal cual lo sirve
   * PostgREST, en snake_case) — se pasa sin parsear a propósito, para que estos
   * tests ejerciten también `parseProgressionSemantics`. Ausente ⇒ celda sin
   * semántica, que es el caso de los tests históricos: ahí el motor hace lo de
   * siempre y su comportamiento no cambia ni un peldaño.
   */
  semantics?: unknown;
}

/** `progression_semantics` v1 crudo, para los fixtures. */
function rawSemantics(direccion: string, volumen_zona = "constante", confianza = "alta") {
  return { v: 1, direccion, volumen_zona, confianza, origen: "agente", flags: [] };
}

/**
 * La MESETA del block 114 (nado Z6 · activar · N10) a escala de 5 peldaños: un
 * v1 blando y cuatro formas que miden exactamente lo mismo. Es la curva real que
 * desploma la rampa al v1 en cada descarga.
 */
const CURVA_MESETA = [0.033, 0.067, 0.067, 0.067, 0.067];

function makeLadderSupabase(opts: LadderFixtureOptions = {}): {
  supabase: SupabaseLike;
  insertedRows: FakeAssignmentRow[];
  deletedIds: string[];
} {
  const insertedRows: FakeAssignmentRow[] = [];
  const deletedIds: string[] = [];
  const catalog = [DISC_NATACION, DISC_CARRERA].flatMap((discId) =>
    LADDER_LEVELS.flatMap((levelN) =>
      LADDER_RUNGS.map((vi) => ({
        id: ladderWorkoutId(discId, levelN, vi),
        variation_index: vi,
        hardness: opts.hardnessCurve ? (opts.hardnessCurve[vi - 1] ?? null) : null,
        workout_blocks: {
          discipline_id: discId,
          zone_id: ZONE_Z2,
          objective_id: 1,
          level_id: 100 + levelN,
          estimated_tss: 40,
          family_id: opts.noFamily ? null : discId === DISC_NATACION ? FAM_NAT : FAM_RUN,
          hardness_span: opts.hardnessSpan ?? null,
          progression_semantics: opts.semantics ?? null,
        },
      })),
    ),
  );
  const supabase: SupabaseLike = {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    from(table: string): any {
      switch (table) {
        case "disciplines":
          return makeChain({
            data: [
              { id: DISC_NATACION, code: "natacion" },
              { id: DISC_CARRERA, code: "carrera" },
            ],
            error: null,
          });
        case "zones":
          return makeChain({ data: [{ id: ZONE_Z2, code: "Z2" }], error: null });
        case "athlete_levels":
          return makeChain({ data: LADDER_LEVELS.map((n) => ({ id: 100 + n, n })), error: null });
        case "objectives":
          return makeChain({ data: [], error: null });
        case "periodization_day_preferences":
          // Sin patrón semanal fijado por defecto en estos fixtures — los
          // tests de pinnedDays viven en session-scheduler.test.ts (puro,
          // sin DB); aquí solo importa que la query no rompa el fake.
          return makeChain({ data: [], error: null });
        case "periodizations":
          return makeChain({ data: { athlete_id: ATHLETE_ID }, error: null });
        case "athletes":
          return makeChain({ data: { available_days: [1, 2, 3, 4, 5, 6, 7] }, error: null });
        case "athlete_discipline_levels":
          // Nado N9 + carrera N3 ⇒ la MEDIA REDONDEADA que hacía el motor era
          // N6, que es justo el nivel que ninguna de las dos debe recibir.
          return makeChain({ data: [{ level_id: 109 }, { level_id: 103 }], error: null });
        case "workouts":
          return makeChain({ data: catalog, error: null });
        case "mesocycles":
          return makeChain({ data: [{ id: MESO_ID, phase_id: PHASE_ID }], error: null });
        case "training_phases":
          return makeChain({ data: [{ id: PHASE_ID, code: "especifico" }], error: null });
        case "microcycles":
          return makeChain({
            data: LADDER_MICRO_IDS.map((id, i) => ({
              id,
              week_start: LADDER_WEEKS[i]!,
              microcycle_type: LADDER_WEEK_TYPES[i]!,
              mesocycle_id: MESO_ID,
              target_tss: 300,
            })),
            error: null,
          });
        case "microcycle_zone_distribution":
          return makeFilteredChain(
            LADDER_MICRO_IDS.flatMap((microcycle_id) =>
              [DISC_NATACION, DISC_CARRERA].map((discipline_id) => ({
                microcycle_id,
                zone_id: ZONE_Z2,
                discipline_id,
                planned_sessions_count: 1,
              })),
            ),
          );
        case "microcycle_plan_volume":
          return makeFilteredChain(
            LADDER_MICRO_IDS.flatMap((microcycle_id) =>
              [DISC_NATACION, DISC_CARRERA].map((discipline_id) => ({
                microcycle_id,
                discipline_id,
                planned_duration_s: 3 * 3600,
                planned_sessions_count: 1,
              })),
            ),
          );
        case "workout_assignments":
          return {
            select: () => makeFilteredChain(opts.existingAssignments ?? []),
            delete: () => {
              const chain: Record<string, unknown> = {};
              chain.in = (_c: string, ids: string[]) => {
                deletedIds.push(...ids);
                return makeChain({ error: null });
              };
              chain.eq = () => chain;
              chain.then = (resolve: (v: unknown) => void) => Promise.resolve({ error: null }).then(resolve);
              return chain;
            },
            insert: (rows: FakeAssignmentRow[]) => {
              insertedRows.push(...rows);
              return Promise.resolve({ error: null });
            },
          };
        default:
          throw new Error(`fake supabase (escalera): tabla no esperada: "${table}"`);
      }
    },
  };
  return { supabase, insertedRows, deletedIds };
}

/** Peldaño entregado en cada una de las 6 semanas, para una disciplina. */
function rungsByWeek(rows: FakeAssignmentRow[], swim: boolean): number[] {
  return LADDER_MICRO_IDS.map((microId) => {
    const row = rows.find((r) => r.microcycle_id === microId && isSwim(r.workout_id) === swim);
    return row ? viOf(row.workout_id) : -1;
  });
}

const NIVELES_POR_DISCIPLINA = { natacion: 9, carrera: 3 } as const;

describe("assignCatalogWorkouts — (a) semanas consecutivas: la escalera SUBE un peldaño por semana", () => {
  it("nado y carrera suben 1→2→3 en las tres semanas de carga", async () => {
    const { supabase, insertedRows } = makeLadderSupabase();

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, undefined, undefined, {
      levelByDiscipline: NIVELES_POR_DISCIPLINA,
    });

    expect(result.ok).toBe(true);
    expect(rungsByWeek(insertedRows, true).slice(0, 3)).toEqual([1, 2, 3]);
    expect(rungsByWeek(insertedRows, false).slice(0, 3)).toEqual([1, 2, 3]);
  });

  it("NO es el paseo cíclico de la rotación: 6 semanas sobre 5 peldaños no cierran el círculo [SABOTAJE]", async () => {
    // `pickRotating` (`seed % n`, n=5, ORDENANDO POR workoutId) da en este
    // fixture 5,4,3,2,1,5: recorre la escalera y vuelve al punto de partida.
    // Que la semana 6 NO repita la semana 1, y que además esté MÁS ARRIBA, es
    // justo lo que un paseo cíclico no puede cumplir.
    const { supabase, insertedRows } = makeLadderSupabase();
    await assignCatalogWorkouts(supabase, PERIO_ID, undefined, undefined, {
      levelByDiscipline: NIVELES_POR_DISCIPLINA,
    });
    const nado = rungsByWeek(insertedRows, true);
    expect(nado[5]).not.toBe(nado[0]);
    expect(nado[5]!).toBeGreaterThan(nado[0]!);
  });
});

describe("assignCatalogWorkouts — (b) la semana de DESCARGA baja de peldaño (R5)", () => {
  it("la 4.ª semana (REC) entrega un peldaño MENOR que la 3.ª, y luego se retoma la subida", async () => {
    const { supabase, insertedRows } = makeLadderSupabase();

    await assignCatalogWorkouts(supabase, PERIO_ID, undefined, undefined, {
      levelByDiscipline: NIVELES_POR_DISCIPLINA,
    });

    const nado = rungsByWeek(insertedRows, true);
    const carrera = rungsByWeek(insertedRows, false);
    expect(nado[3]!).toBeLessThan(nado[2]!);
    expect(carrera[3]!).toBeLessThan(carrera[2]!);
    // Volcado completo de las 6 semanas: sube, baja en la descarga, vuelve a subir.
    expect(nado).toEqual([1, 2, 3, 2, 3, 4]);
    expect(carrera).toEqual([1, 2, 3, 2, 3, 4]);
  });
});

describe("assignCatalogWorkouts — (c) cada disciplina recibe SU nivel, no la media", () => {
  it("N9 en nado y N3 en carrera: ninguna sesión sale con el N6 promediado", async () => {
    const { supabase, insertedRows } = makeLadderSupabase();

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, undefined, undefined, {
      levelByDiscipline: NIVELES_POR_DISCIPLINA,
    });

    expect(result.ok).toBe(true);
    expect(insertedRows.length).toBeGreaterThan(0);
    const nado = insertedRows.filter((r) => isSwim(r.workout_id));
    const carrera = insertedRows.filter((r) => !isSwim(r.workout_id));
    expect(nado).toHaveLength(LADDER_WEEKS.length);
    expect(carrera).toHaveLength(LADDER_WEEKS.length);
    expect(nado.every((r) => levelNOf(r.workout_id) === 9)).toBe(true);
    expect(carrera.every((r) => levelNOf(r.workout_id) === 3)).toBe(true);
    // El bug: media redondeada de (9,3) = 6 en las DOS.
    expect(insertedRows.some((r) => levelNOf(r.workout_id) === 6)).toBe(false);
  });

  it("SIN el mapa por disciplina se sigue promediando a N6 [SABOTAJE: el bug, reproducido]", async () => {
    const { supabase, insertedRows } = makeLadderSupabase();

    await assignCatalogWorkouts(supabase, PERIO_ID);

    expect(insertedRows.every((r) => levelNOf(r.workout_id) === 6)).toBe(true);
  });

  it("una disciplina AUSENTE del mapa cae al representativo, sin arrastrar a la que sí está", async () => {
    const { supabase, insertedRows } = makeLadderSupabase();

    await assignCatalogWorkouts(supabase, PERIO_ID, undefined, undefined, {
      levelByDiscipline: { natacion: 9 },
    });

    expect(insertedRows.filter((r) => isSwim(r.workout_id)).every((r) => levelNOf(r.workout_id) === 9)).toBe(true);
    expect(insertedRows.filter((r) => !isSwim(r.workout_id)).every((r) => levelNOf(r.workout_id) === 6)).toBe(true);
  });
});

describe("assignCatalogWorkouts — (d) sin escalera disponible cae a la rotación, sin romper", () => {
  it("catálogo sin family_id: siembra igual y CONSERVA LA VARIEDAD (no clava el mismo entreno)", async () => {
    const { supabase, insertedRows } = makeLadderSupabase({ noFamily: true });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, undefined, undefined, {
      levelByDiscipline: NIVELES_POR_DISCIPLINA,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.created).toBe(LADDER_WEEKS.length * 2);
    expect(result.unresolved).toBe(0);
    // Sin escalera manda la rotación: variedad semana a semana (P1 it05).
    const nado = insertedRows.filter((r) => isSwim(r.workout_id)).map((r) => r.workout_id);
    expect(new Set(nado).size).toBeGreaterThan(1);
    // …y el nivel por disciplina se sigue respetando.
    expect(nado.every((id) => levelNOf(id) === 9)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// (e) LA ESCALERA POR DUREZA, end-to-end (D4.3)
// ---------------------------------------------------------------------------
//
// Los tests (a)-(d) de arriba corren sobre un catálogo SIN `hardness` medida —
// que es el caso real de 483 de los 2.672 workouts y de 170 de los bloques—, y
// por eso siguen dando exactamente los mismos peldaños que antes: el motor cae
// al paso por índice. Aquí se enciende la dureza y se comprueba que MANDA.
//
// La curva del fixture va INVERTIDA respecto al índice (peldaño 1 = lo más
// duro) a propósito: es el sabotaje que separa "elegir por dureza" de "elegir
// por índice". Si el motor siguiera el índice, la secuencia sería la de (a)/(b),
// 1→2→3→2→3→4.
const CURVA_INVERTIDA = [0.9, 0.7, 0.5, 0.3, 0.1];
/** Dureza entregada semana a semana, para una disciplina. */
function hardnessByWeek(rows: FakeAssignmentRow[], swim: boolean, curve: readonly number[]): number[] {
  return rungsByWeek(rows, swim).map((vi) => (vi > 0 ? curve[vi - 1]! : -1));
}

describe("assignCatalogWorkouts — (e) la escalera se mueve por DUREZA, no por índice", () => {
  it("sube en carga, BAJA en la descarga, y no sigue el orden de los peldaños", async () => {
    const { supabase, insertedRows } = makeLadderSupabase({ hardnessCurve: CURVA_INVERTIDA });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, undefined, undefined, {
      levelByDiscipline: NIVELES_POR_DISCIPLINA,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // La escalera la eligió la DUREZA en las 12 sesiones (6 semanas × 2 disciplinas).
    expect(result.hardnessLadder.byIndex).toBe(0);
    expect(result.hardnessLadder.byHardness).toBe(LADDER_WEEKS.length * 2);

    const nado = rungsByWeek(insertedRows, true);
    const durezaNado = hardnessByWeek(insertedRows, true, CURVA_INVERTIDA);
    // NO es la secuencia del índice — con esta curva ir "un peldaño arriba"
    // sería ir hacia ABAJO en dureza.
    expect(nado).not.toEqual([1, 2, 3, 2, 3, 4]);
    // Estrena en lo MÁS FÁCIL (peldaño 5 con esta curva), no en el peldaño 1.
    expect(nado[0]).toBe(5);
    expect(durezaNado[0]).toBeCloseTo(0.1, 5);
    // Semanas de CARGA (1→3 y 5→6, LADDER_WEEK_TYPES): la dureza nunca baja…
    expect(durezaNado[1]!).toBeGreaterThanOrEqual(durezaNado[0]!);
    expect(durezaNado[2]!).toBeGreaterThanOrEqual(durezaNado[1]!);
    expect(durezaNado[5]!).toBeGreaterThanOrEqual(durezaNado[4]!);
    // …y sube de verdad a lo largo del plan.
    expect(durezaNado[5]!).toBeGreaterThan(durezaNado[0]!);
    // Semana 4 = REC: la dureza BAJA (doctrina §2.6, R5), no solo el índice.
    expect(durezaNado[3]!).toBeLessThan(durezaNado[2]!);
    // Carrera hace exactamente lo mismo (misma curva, otra familia y otro nivel).
    expect(hardnessByWeek(insertedRows, false, CURVA_INVERTIDA)).toEqual(durezaNado);
  });

  it("celda PLANA (todos los peldaños igual de duros) → paso por índice, idéntico a antes", async () => {
    const { supabase, insertedRows } = makeLadderSupabase({
      hardnessCurve: [0.5, 0.5, 0.5, 0.5, 0.5],
    });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, undefined, undefined, {
      levelByDiscipline: NIVELES_POR_DISCIPLINA,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.hardnessLadder.byHardness).toBe(0);
    expect(result.hardnessLadder.byIndex).toBe(LADDER_WEEKS.length * 2);
    // Y el resultado es EL DE SIEMPRE: la dureza no puede distinguir peldaños
    // idénticos, así que no se inventa nada.
    expect(rungsByWeek(insertedRows, true)).toEqual([1, 2, 3, 2, 3, 4]);
  });

  it("celda con RECORRIDO PEQUEÑO progresa a su escala, no a saltos de índice", async () => {
    // Recorrido 0,04 (> el umbral de planitud 0,02): la dureza sí manda, pero
    // el paso semanal es diminuto — que es justo lo que el índice ignoraba.
    const curva = [0.2, 0.21, 0.22, 0.23, 0.24];
    const { supabase, insertedRows } = makeLadderSupabase({ hardnessCurve: curva });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, undefined, undefined, {
      levelByDiscipline: NIVELES_POR_DISCIPLINA,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.hardnessLadder.byHardness).toBe(LADDER_WEEKS.length * 2);
    const dureza = hardnessByWeek(insertedRows, true, curva);
    expect(dureza[3]!).toBeLessThan(dureza[2]!); // la descarga sigue bajando
    expect(Math.max(...dureza) - Math.min(...dureza)).toBeLessThanOrEqual(0.04);
  });

  it("celda a medio medir (1 solo peldaño con dureza) → índice, sin romperse", async () => {
    const { supabase, insertedRows } = makeLadderSupabase({
      hardnessCurve: [null, null, 0.7, null, null],
    });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, undefined, undefined, {
      levelByDiscipline: NIVELES_POR_DISCIPLINA,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.created).toBe(LADDER_WEEKS.length * 2);
    expect(result.hardnessLadder.byHardness).toBe(0);
    expect(rungsByWeek(insertedRows, true)).toEqual([1, 2, 3, 2, 3, 4]);
  });

  it("la dureza servida como STRING por PostgREST se lee igual (numeric → string)", async () => {
    // `workouts.hardness` es `numeric`: PostgREST puede entregarlo como texto.
    // Sin la coerción, toda comparación con el objetivo saldría mal EN SILENCIO.
    const comoTexto = ["0.9", "0.7", "0.5", "0.3", "0.1"] as unknown as number[];
    const { supabase, insertedRows } = makeLadderSupabase({ hardnessCurve: comoTexto });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, undefined, undefined, {
      levelByDiscipline: NIVELES_POR_DISCIPLINA,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.hardnessLadder.byHardness).toBe(LADDER_WEEKS.length * 2);
    expect(rungsByWeek(insertedRows, true)).toEqual(rungsByWeek(insertedRows, true));
    expect(rungsByWeek(insertedRows, true)[0]).toBe(5); // el más fácil, como con números
  });

  it("la escalera por dureza sigue siendo DETERMINISTA en el alcance parcial", async () => {
    const full = makeLadderSupabase({ hardnessCurve: CURVA_INVERTIDA });
    await assignCatalogWorkouts(full.supabase, PERIO_ID, undefined, undefined, {
      levelByDiscipline: NIVELES_POR_DISCIPLINA,
    });
    const partial = makeLadderSupabase({ hardnessCurve: CURVA_INVERTIDA });
    await assignCatalogWorkouts(partial.supabase, PERIO_ID, undefined, undefined, {
      levelByDiscipline: NIVELES_POR_DISCIPLINA,
      microcycleIds: LADDER_MICRO_IDS.slice(3),
    });

    const key = (r: FakeAssignmentRow) => `${r.microcycle_id}|${r.scheduled_date}|${r.workout_id}`;
    const lateWeeks = new Set(LADDER_MICRO_IDS.slice(3));
    expect(partial.insertedRows.map(key).sort()).toEqual(
      full.insertedRows.filter((r) => lateWeeks.has(r.microcycle_id)).map(key).sort(),
    );
  });
});

describe("mesocycleWeekPositions — el CICLO DE CARGA, no el bloque de fase entero", () => {
  const micros = [
    { id: "m1", mesocycle_id: "A", week_start: "2026-01-05" },
    { id: "m2", mesocycle_id: "A", week_start: "2026-01-12" },
    { id: "m3", mesocycle_id: "A", week_start: "2026-01-19" },
    { id: "m4", mesocycle_id: "A", week_start: "2026-01-26" },
    { id: "m5", mesocycle_id: "B", week_start: "2026-02-02" },
  ];
  const deload = new Map([["m4", true]]);

  it("ordena por fecha y cuenta las semanas de CARGA del ciclo", () => {
    const pos = mesocycleWeekPositions(micros, deload);
    expect(pos.get("m1")).toEqual({ weekInBlock: 1, weeksInBlock: 4, loadWeeks: 3 });
    expect(pos.get("m4")).toEqual({ weekInBlock: 4, weeksInBlock: 4, loadWeeks: 3 });
    expect(pos.get("m5")).toEqual({ weekInBlock: 1, weeksInBlock: 1, loadWeeks: 1 });
  });

  it("un bloque de fase LARGO se parte en sus ciclos de carga [el plan real]", () => {
    // La base del plan `Ironman Vitoria 2027`: 16 semanas, 3 descargas, patrón
    // 4+1 / 4+1 / 5+1. El denominador del paso NO puede ser 13.
    const tipos = "L L L L D L L L L D L L L L L D".split(" ");
    const largo = tipos.map((_, i) => ({
      id: `w${i}`,
      mesocycle_id: "BASE",
      week_start: `2026-09-${String(7 + i * 7).padStart(2, "0")}`,
    }));
    const esDescarga = new Map(tipos.map((t, i) => [`w${i}`, t === "D"] as const));
    const pos = mesocycleWeekPositions(
      largo.map((m, i) => ({ ...m, week_start: `2026-09-${String(1 + i).padStart(2, "0")}` })),
      esDescarga,
    );
    expect(pos.get("w0")?.loadWeeks).toBe(4); // primer ciclo 4+1
    expect(pos.get("w4")?.loadWeeks).toBe(4); // la descarga hereda el ciclo que CIERRA
    expect(pos.get("w10")?.loadWeeks).toBe(5); // tercer ciclo 5+1
    expect(pos.get("w15")?.loadWeeks).toBe(5);
    expect(pos.get("w0")?.weeksInBlock).toBe(16); // el bloque de fase sigue siendo 16
  });

  it("una descarga que abre el bloque hereda el ciclo SIGUIENTE", () => {
    const abre = [
      { id: "d0", mesocycle_id: "C", week_start: "2026-03-01" },
      { id: "l1", mesocycle_id: "C", week_start: "2026-03-08" },
      { id: "l2", mesocycle_id: "C", week_start: "2026-03-15" },
    ];
    const pos = mesocycleWeekPositions(abre, new Map([["d0", true]]));
    expect(pos.get("d0")?.loadWeeks).toBe(2);
  });

  it("un bloque TODO descarga declara 1 semana de carga (nunca 0: el paso dividiría por cero)", () => {
    const todoRec = new Map([["m5", true]]);
    expect(mesocycleWeekPositions([micros[4]!], todoRec).get("m5")?.loadWeeks).toBe(1);
  });

  it("el orden de llegada de las filas no cambia el resultado (PostgREST no manda)", () => {
    const revuelto = [...micros].reverse();
    expect(mesocycleWeekPositions(revuelto, deload)).toEqual(mesocycleWeekPositions(micros, deload));
  });
});

describe("assignCatalogWorkouts — la escalera NO rompe el determinismo del alcance (P0 69fed57)", () => {
  it("regenerar SOLO las 3 últimas semanas da los MISMOS entrenos que regenerar el plan entero", async () => {
    const full = makeLadderSupabase();
    await assignCatalogWorkouts(full.supabase, PERIO_ID, undefined, undefined, {
      levelByDiscipline: NIVELES_POR_DISCIPLINA,
    });

    const partial = makeLadderSupabase();
    await assignCatalogWorkouts(partial.supabase, PERIO_ID, undefined, undefined, {
      levelByDiscipline: NIVELES_POR_DISCIPLINA,
      microcycleIds: LADDER_MICRO_IDS.slice(3),
    });

    const key = (r: FakeAssignmentRow) => `${r.microcycle_id}|${r.scheduled_date}|${r.workout_id}`;
    const lateWeeks = new Set(LADDER_MICRO_IDS.slice(3));
    expect(partial.insertedRows.map(key).sort()).toEqual(
      full.insertedRows.filter((r) => lateWeeks.has(r.microcycle_id)).map(key).sort(),
    );
    // Y el peldaño de la semana 4 (la primera del alcance) es el que le tocaba
    // por historia, no el 1 de "familia estrenada".
    expect(rungsByWeek(partial.insertedRows, true)[3]).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// BRECHA DE NIVEL — el fallback de NIVEL deja de ser mudo
// ---------------------------------------------------------------------------
//
// `resolveCatalogWorkout` resuelve por tiers y sus DOS ÚLTIMOS no filtran por
// nivel: si la biblioteca no tiene esa (disciplina, zona) al nivel del atleta,
// entrega igualmente un entreno real… del nivel que haya. Medido en el plan
// decdbf61 (atleta ~N8): 27 asignaciones de nado Z3 con pieza N3 y 11 de bici
// Z5 con N10, sin ninguna señal para el coach. El comportamiento NO cambia
// (mejor un entreno real que un hueco); lo que se añade es el AVISO, agregado
// por coordenada.
//
// Fixture: 3 semanas × 3 sesiones (nado Z3, nado Z2, carrera Z5) para un atleta
// N8 en las dos disciplinas. El catálogo tiene nado Z2 a N8 (clava: sin aviso),
// nado Z3 solo a N3 (brecha −5, sin familia) y carrera Z5 solo a N10 (brecha
// +2, CON familia de 3 peldaños → acción "propaga la familia").

const ZONE_Z5 = 50;
const FAM_Z5 = "70000000-0000-4000-8000-00000000fb01";
const GAP_WEEKS = ["2026-03-02", "2026-03-09", "2026-03-16"];
const GAP_MICRO_IDS = GAP_WEEKS.map((_, i) => `42000000-0000-4000-8000-00000000000${i + 1}`);
/** Nivel REAL del atleta en las dos disciplinas del fixture. */
const GAP_LEVELS = { natacion: 8, carrera: 8 } as const;

interface GapFixtureOptions {
  /** Pone TODO el catálogo al nivel del atleta (N8) → ninguna brecha. */
  allAtAthleteLevel?: boolean;
  existingAssignments?: FakeExistingAssignment[];
}

function makeGapSupabase(opts: GapFixtureOptions = {}): {
  supabase: SupabaseLike;
  insertedRows: FakeAssignmentRow[];
} {
  const insertedRows: FakeAssignmentRow[] = [];
  const levelId = (n: number) => 100 + n;
  const swimZ3LevelN = opts.allAtAthleteLevel ? 8 : 3;
  const runZ5LevelN = opts.allAtAthleteLevel ? 8 : 10;
  const block = (
    disciplineId: number,
    zoneId: number,
    levelN: number,
    familyId: string | null,
  ) => ({ discipline_id: disciplineId, zone_id: zoneId, objective_id: 1, level_id: levelId(levelN), estimated_tss: 45, family_id: familyId });
  const catalog = [
    // nado Z3: DOS variaciones, ninguna al nivel del atleta (salvo allAtAthleteLevel).
    { id: 3101, variation_index: null, workout_blocks: block(DISC_NATACION, ZONE_Z3, swimZ3LevelN, null) },
    { id: 3102, variation_index: null, workout_blocks: block(DISC_NATACION, ZONE_Z3, swimZ3LevelN, null) },
    // nado Z2: SÍ al nivel del atleta — el control de que no se avisa de más.
    { id: 2801, variation_index: null, workout_blocks: block(DISC_NATACION, ZONE_Z2, 8, null) },
    { id: 2802, variation_index: null, workout_blocks: block(DISC_NATACION, ZONE_Z2, 8, null) },
    // carrera Z5: familia de 3 peldaños, todos al MISMO nivel (equivocado).
    ...[1, 2, 3].map((vi) => ({
      id: 5100 + vi,
      variation_index: vi,
      workout_blocks: block(DISC_CARRERA, ZONE_Z5, runZ5LevelN, FAM_Z5),
    })),
  ];
  const supabase: SupabaseLike = {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    from(table: string): any {
      switch (table) {
        case "disciplines":
          return makeChain({
            data: [
              { id: DISC_NATACION, code: "natacion" },
              { id: DISC_CARRERA, code: "carrera" },
            ],
            error: null,
          });
        case "zones":
          return makeChain({
            data: [
              { id: ZONE_Z2, code: "Z2" },
              { id: ZONE_Z3, code: "Z3" },
              { id: ZONE_Z5, code: "Z5" },
            ],
            error: null,
          });
        case "athlete_levels":
          return makeChain({ data: Array.from({ length: 10 }, (_, i) => ({ id: levelId(i + 1), n: i + 1 })), error: null });
        case "objectives":
          return makeChain({ data: [], error: null });
        case "periodization_day_preferences":
          // Sin patrón semanal fijado por defecto en estos fixtures — los
          // tests de pinnedDays viven en session-scheduler.test.ts (puro,
          // sin DB); aquí solo importa que la query no rompa el fake.
          return makeChain({ data: [], error: null });
        case "periodizations":
          return makeChain({ data: { athlete_id: ATHLETE_ID }, error: null });
        case "athletes":
          return makeChain({ data: { available_days: [1, 2, 3, 4, 5, 6, 7] }, error: null });
        case "athlete_discipline_levels":
          return makeChain({ data: [], error: null });
        case "workouts":
          return makeChain({ data: catalog, error: null });
        case "mesocycles":
          return makeChain({ data: [{ id: MESO_ID, phase_id: PHASE_ID }], error: null });
        case "training_phases":
          return makeChain({ data: [{ id: PHASE_ID, code: "especifico" }], error: null });
        case "microcycles":
          return makeChain({
            data: GAP_MICRO_IDS.map((id, i) => ({
              id,
              week_start: GAP_WEEKS[i]!,
              microcycle_type: "CARGA",
              mesocycle_id: MESO_ID,
              target_tss: 300,
            })),
            error: null,
          });
        case "microcycle_zone_distribution":
          return makeFilteredChain(
            GAP_MICRO_IDS.flatMap((microcycle_id) => [
              { microcycle_id, zone_id: ZONE_Z3, discipline_id: DISC_NATACION, planned_sessions_count: 1 },
              { microcycle_id, zone_id: ZONE_Z2, discipline_id: DISC_NATACION, planned_sessions_count: 1 },
              { microcycle_id, zone_id: ZONE_Z5, discipline_id: DISC_CARRERA, planned_sessions_count: 1 },
            ]),
          );
        case "microcycle_plan_volume":
          return makeFilteredChain(
            GAP_MICRO_IDS.flatMap((microcycle_id) =>
              [DISC_NATACION, DISC_CARRERA].map((discipline_id) => ({
                microcycle_id,
                discipline_id,
                planned_duration_s: 3 * 3600,
                planned_sessions_count: 2,
              })),
            ),
          );
        case "workout_assignments":
          return {
            select: () => makeFilteredChain(opts.existingAssignments ?? []),
            delete: () => {
              const chain: Record<string, unknown> = {};
              chain.in = () => makeChain({ error: null });
              chain.eq = () => chain;
              chain.then = (resolve: (v: unknown) => void) => Promise.resolve({ error: null }).then(resolve);
              return chain;
            },
            insert: (rows: FakeAssignmentRow[]) => {
              insertedRows.push(...rows);
              return Promise.resolve({ error: null });
            },
          };
        default:
          throw new Error(`fake supabase (brecha de nivel): tabla no esperada: "${table}"`);
      }
    },
  };
  return { supabase, insertedRows };
}

describe("assignCatalogWorkouts — brecha de nivel (el fallback de nivel deja de ser mudo)", () => {
  it("brecha ≥2 → UN registro agregado POR COORDENADA con el conteo, no uno por asignación", async () => {
    const { supabase } = makeGapSupabase();

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, undefined, undefined, {
      levelByDiscipline: GAP_LEVELS,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // 9 asignaciones (3 semanas × 3 sesiones). Brecha agregada SOLO para el
    // fallback hacia ABAJO (nado Z3 N8→N3, asignación normal): la carrera Z5
    // (solo N10 para un N8, +2 > tope J5) ya NO es brecha muda — sale MARCADA
    // `generated`/pending rumbo a la cola «Por validar», con su nota de nivel.
    expect(result.created).toBe(9);
    expect(result.levelGaps).toEqual([
      { discipline: "natacion", zone: "Z3", requestedLevelN: 8, assignedLevelN: 3, count: 3, hasFamily: false },
    ]);
  });

  it("la coordenada que SÍ tiene el nivel del atleta (nado Z2) no aparece", async () => {
    const { supabase } = makeGapSupabase();

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, undefined, undefined, {
      levelByDiscipline: GAP_LEVELS,
    });

    expect(result.ok && result.levelGaps.some((g) => g.zone === "Z2")).toBe(false);
  });

  it("catálogo completo al nivel del atleta → CERO brechas (no se avisa de más)", async () => {
    const { supabase } = makeGapSupabase({ allAtAthleteLevel: true });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, undefined, undefined, {
      levelByDiscipline: GAP_LEVELS,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.created).toBe(9);
    expect(result.levelGaps).toEqual([]);
  });

  it("re-asignar NO acumula: la segunda pasada da exactamente las mismas brechas", async () => {
    const first = makeGapSupabase();
    const r1 = await assignCatalogWorkouts(first.supabase, PERIO_ID, undefined, undefined, {
      levelByDiscipline: GAP_LEVELS,
    });
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;

    // Lo que la primera pasada dejó en BD, tal cual, para la segunda.
    const persisted = first.insertedRows.map((r, i) =>
      existingAssignment({
        id: `motor-${i}`,
        microcycle_id: r.microcycle_id,
        scheduled_date: r.scheduled_date,
        workout_id: r.workout_id,
        planned_tss: r.planned_tss,
        custom_description: r.custom_description,
        generated_status: r.generated_status ?? null,
      }),
    );
    const second = makeGapSupabase({ existingAssignments: persisted });
    const r2 = await assignCatalogWorkouts(second.supabase, PERIO_ID, undefined, undefined, {
      levelByDiscipline: GAP_LEVELS,
    });

    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    expect(r2.levelGaps).toEqual(r1.levelGaps);
  });

  it("solo cuenta las semanas DEL ALCANCE (regenerar una semana no infla el conteo)", async () => {
    const { supabase } = makeGapSupabase();

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, undefined, undefined, {
      levelByDiscipline: GAP_LEVELS,
      microcycleIds: [GAP_MICRO_IDS[0]!],
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // Solo la brecha hacia abajo (nado Z3) — la carrera Z5 N10→N8 sale por el
    // canal J5 (generated/pending), no por levelGaps.
    expect(result.levelGaps.map((g) => g.count)).toEqual([1]);
  });

  it("una brecha de UN peldaño no se registra (ruido normal del catálogo)", async () => {
    const { supabase } = makeGapSupabase();

    // El atleta es N9 en carrera: el catálogo solo tiene N10 → brecha 1.
    const result = await assignCatalogWorkouts(supabase, PERIO_ID, undefined, undefined, {
      levelByDiscipline: { natacion: 8, carrera: 9 },
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.levelGaps.map((g) => g.zone)).toEqual(["Z3"]);
  });
});

describe("assignCatalogWorkouts — (e) el fix de 69fed57 sigue vivo con la escalera puesta", () => {
  it("lo del coach se preserva y solo se regenera lo del motor", async () => {
    const delCoach = existingAssignment({
      id: "coach-w1",
      microcycle_id: LADDER_MICRO_IDS[0]!,
      scheduled_date: LADDER_WEEKS[0]!,
      session_id: "90000000-0000-4000-8000-000000000001",
    });
    const delMotor = engineSeededAssignment({
      id: "motor-w1",
      microcycle_id: LADDER_MICRO_IDS[0]!,
      scheduled_date: LADDER_WEEKS[0]!,
      workout_id: ladderWorkoutId(DISC_NATACION, 9, 1),
    });
    const { supabase, deletedIds } = makeLadderSupabase({
      existingAssignments: [delCoach, delMotor],
    });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, undefined, undefined, {
      levelByDiscipline: NIVELES_POR_DISCIPLINA,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(deletedIds).toEqual(["motor-w1"]); // [SABOTAJE] el gemelo del motor SÍ cae
    expect(result.preserved).toBe(1);
    expect(result.deleted).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// P0 — "dos días el mismo entreno"
// ---------------------------------------------------------------------------
//
// El bug: el seed por-celda (`weekIndex + i*37`, `i` reiniciado a 0 en CADA
// celda) hacía que la PRIMERA sesión de CADA celda de la semana compartiera
// semilla. Con eso, una zona SIN catálogo (p.ej. Z1) que degrada a su vecina
// (Z2) podía resolver EXACTAMENTE la misma llamada que la celda Z2 REAL de esa
// semana → el mismo workout el mismo microciclo, dos días distintos. El fix
// tiene dos partes que se prueban juntas aquí: (A) semilla única por sesión de
// la semana (`sessionIdx` global, no `i` por-celda) y (B) una exclusión de
// workouts ya usados ESTA semana que viaja hasta `degradeToNeighbor`.
//
// Fixture dedicado: UNA semana, disciplina "carrera", zona Z1 SIN catálogo
// (fuerza la degradación) + zona Z2 CON catálogo (1 o 2 workouts según el
// caso) + opcionalmente Z4 (segundo escalón de degradación).

const ZONE_Z1 = 10;
const DUP_MICRO_ID = "43000000-0000-4000-8000-000000000001";

interface DupFixtureOptions {
  /** IDs de los workouts disponibles en Z2. */
  z2WorkoutIds?: number[];
  /** Si se da, añade una zona Z4 con este ÚNICO workout (fallback de degradación). */
  z4WorkoutId?: number;
  /**
   * Filas PREEXISTENTES en workout_assignments (p.ej. una sesión COMPLETADA):
   * las sirve el select del fake honrando eq/neq/not, igual que producción.
   */
  existingAssignments?: Array<Record<string, unknown>>;
  /** Sesiones de la celda Z1 (por defecto 1; 0 = la celda no existe). */
  z1Sessions?: number;
  /** Sesiones de la celda Z2 (por defecto 1). */
  z2Sessions?: number;
  /** Orden de las celdas en microcycle_zone_distribution — afecta cuál resuelve PRIMERO. */
  cellOrder?: "z1-first" | "z2-first";
}

function makeDupSupabase(
  opts: DupFixtureOptions = {},
): { supabase: SupabaseLike; insertedRows: FakeAssignmentRow[] } {
  const z2Ids = opts.z2WorkoutIds ?? [600, 601];
  const z1Sessions = opts.z1Sessions ?? 1;
  const z2Sessions = opts.z2Sessions ?? 1;
  const order = opts.cellOrder ?? "z1-first";
  const insertedRows: FakeAssignmentRow[] = [];
  const workoutsData = [
    ...z2Ids.map((id) => ({
      id,
      workout_blocks: { discipline_id: DISC_CARRERA, zone_id: ZONE_Z2, objective_id: 1, level_id: LEVEL_ID, estimated_tss: 40 },
    })),
    ...(opts.z4WorkoutId != null
      ? [
          {
            id: opts.z4WorkoutId,
            workout_blocks: { discipline_id: DISC_CARRERA, zone_id: ZONE_Z4, objective_id: 1, level_id: LEVEL_ID, estimated_tss: 60 },
          },
        ]
      : []),
  ];
  const zones = [
    { id: ZONE_Z1, code: "Z1" },
    { id: ZONE_Z2, code: "Z2" },
    ...(opts.z4WorkoutId != null ? [{ id: ZONE_Z4, code: "Z4" }] : []),
  ];
  const z1Cell = { microcycle_id: DUP_MICRO_ID, zone_id: ZONE_Z1, discipline_id: DISC_CARRERA, planned_sessions_count: z1Sessions };
  const z2Cell = { microcycle_id: DUP_MICRO_ID, zone_id: ZONE_Z2, discipline_id: DISC_CARRERA, planned_sessions_count: z2Sessions };
  const cells = order === "z1-first" ? [z1Cell, z2Cell] : [z2Cell, z1Cell];
  const supabase: SupabaseLike = {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    from(table: string): any {
      switch (table) {
        case "disciplines":
          return makeChain({ data: [{ id: DISC_CARRERA, code: "carrera" }], error: null });
        case "zones":
          return makeChain({ data: zones, error: null });
        case "athlete_levels":
          return makeChain({ data: [{ id: LEVEL_ID, n: 6 }], error: null });
        case "objectives":
          return makeChain({ data: [], error: null });
        case "periodization_day_preferences":
          // Sin patrón semanal fijado por defecto en estos fixtures — los
          // tests de pinnedDays viven en session-scheduler.test.ts (puro,
          // sin DB); aquí solo importa que la query no rompa el fake.
          return makeChain({ data: [], error: null });
        case "periodizations":
          return makeChain({ data: { athlete_id: ATHLETE_ID }, error: null });
        case "athletes":
          return makeChain({ data: { available_days: [1, 2, 3, 4, 5, 6, 7] }, error: null });
        case "workouts":
          // Deliberadamente SIN workout en ZONE_Z1 — es el hueco del catálogo
          // que fuerza la degradación (el escenario real del bug).
          return makeChain({ data: workoutsData, error: null });
        case "mesocycles":
          return makeChain({ data: [{ id: MESO_ID, phase_id: PHASE_ID }], error: null });
        case "training_phases":
          return makeChain({ data: [{ id: PHASE_ID, code: "especifico" }], error: null });
        case "microcycles":
          return makeChain({
            data: [{ id: DUP_MICRO_ID, week_start: "2026-01-05", microcycle_type: "CARGA", mesocycle_id: MESO_ID, target_tss: 300 }],
            error: null,
          });
        case "microcycle_zone_distribution":
          return makeFilteredChain(cells);
        case "microcycle_plan_volume":
          return makeFilteredChain([
            { microcycle_id: DUP_MICRO_ID, discipline_id: DISC_CARRERA, planned_duration_s: 5 * 3600, planned_sessions_count: z1Sessions + z2Sessions },
          ]);
        case "workout_assignments":
          return {
            select: () => makeFilteredChain(opts.existingAssignments ?? []),
            delete: () => {
              const chain: Record<string, unknown> = {};
              chain.in = () => makeChain({ error: null });
              chain.eq = () => chain;
              chain.then = (resolve: (v: unknown) => void) => Promise.resolve({ error: null }).then(resolve);
              return chain;
            },
            insert: (rows: FakeAssignmentRow[]) => {
              insertedRows.push(...rows);
              return Promise.resolve({ error: null });
            },
          };
        default:
          throw new Error(`fake supabase (dup): tabla no esperada: "${table}"`);
      }
    },
  };
  return { supabase, insertedRows };
}

describe("assignCatalogWorkouts — P0 'dos días el mismo entreno' (seed único por sesión + exclusión semanal)", () => {
  it("(a) Z1 sin catálogo (degrada) + Z2 con catálogo, misma semana/disciplina → workoutIds DISTINTOS", async () => {
    const { supabase, insertedRows } = makeDupSupabase({ z2WorkoutIds: [600, 601] });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6);

    expect(result.ok).toBe(true);
    expect(insertedRows).toHaveLength(2);
    const ids = insertedRows.map((r) => r.workout_id);
    // Antes del fix: [600, 600] (el mismo entreno los dos días) — el bug real.
    expect(new Set(ids).size).toBe(2);
  });

  it("(e) una sesión COMPLETADA veta su workout esa semana: el motor sirve el OTRO candidato (caso real del plan Ironman)", async () => {
    // La fila completed NO es 'planned' → loadPlannedAssignments no la ve y el
    // borrado no la toca; antes de la siembra del set con supervivientes, el
    // motor volvía a colocar el MISMO workout (600) encima (observado en BD:
    // completed + planned idénticas el mismo día tras regenerar).
    const completed = {
      id: "99000000-0000-4000-8000-000000000001",
      microcycle_id: DUP_MICRO_ID,
      scheduled_date: "2026-01-11",
      workout_id: 600,
      session_id: null,
      scheduled_time: null,
      custom_description: null,
      planned_tss: null,
      override_warmup_session_id: null,
      override_cooldown_session_id: null,
      generated_status: null,
      status: "completed",
    };
    const { supabase, insertedRows } = makeDupSupabase({
      z2WorkoutIds: [600, 601],
      z1Sessions: 0,
      z2Sessions: 1,
      existingAssignments: [completed],
    });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6);

    expect(result.ok).toBe(true);
    expect(insertedRows).toHaveLength(1);
    // Antes del fix: 600 (duplicado contra la completada). Ahora: el otro.
    expect(insertedRows[0]!.workout_id).toBe(601);
  });

  it("(d) la exclusión no rompe la degradación: si el candidato de Z2 ya está usado, Z1 degrada al OTRO candidato del tier Z2", async () => {
    // Orden Z2-primero: la celda REAL de Z2 resuelve primero y se queda con el
    // primer candidato (600); Z1, sin catálogo, degrada a Z2 y —como 600 ya
    // está excluido— tiene que rotar hasta el otro candidato del mismo tier (601).
    const { supabase, insertedRows } = makeDupSupabase({ z2WorkoutIds: [600, 601], cellOrder: "z2-first" });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6);

    expect(result.ok).toBe(true);
    const z2Row = insertedRows.find((r) => !r.custom_description); // resuelto EXACTO, sin marcador
    const z1Row = insertedRows.find((r) => r.custom_description?.startsWith("⚙ GENERADO:")); // degradado
    expect(z2Row).toBeDefined();
    expect(z1Row).toBeDefined();
    expect(z2Row!.workout_id).toBe(600);
    expect(z1Row!.workout_id).toBe(601); // el OTRO candidato del tier, no un duplicado de 600
  });

  it("degradación en cascada: si TODO Z2 está excluido, Z1 sigue degradando hasta encontrar Z4", async () => {
    // Z2 tiene un ÚNICO candidato (600, ya usado por su propia celda real);
    // con Z2 agotado por la exclusión, Z1 debe seguir buscando y llegar a Z4.
    const { supabase, insertedRows } = makeDupSupabase({
      z2WorkoutIds: [600],
      z4WorkoutId: 700,
      cellOrder: "z2-first",
    });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6);

    expect(result.ok).toBe(true);
    const ids = insertedRows.map((r) => r.workout_id).sort((a, b) => a - b);
    expect(ids).toEqual([600, 700]); // distintos: Z2 real=600, Z1 degradado hasta Z4=700
  });

  it("(b) tier con un ÚNICO candidato y planned_sessions_count=2 → se permite repetir, pero se cuenta para el aviso", async () => {
    // Solo la celda Z2 (Z1 con 0 sesiones no aporta nada), con 2 sesiones y un
    // único workout disponible: no hay forma de dar variedad — mejor repetir
    // que dejar una sesión sin resolver.
    const { supabase, insertedRows } = makeDupSupabase({ z2WorkoutIds: [600], z1Sessions: 0, z2Sessions: 2 });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(insertedRows).toHaveLength(2);
    expect(insertedRows.map((r) => r.workout_id)).toEqual([600, 600]);
    // No es un hueco (hay contenido, aunque repetido): unresolved sigue en 0…
    expect(result.unresolved).toBe(0);
    // …pero el motor SABE que repitió y lo cuenta para avisar al coach.
    expect(result.repeatedCount).toBe(1);
  });

  it("sin degradación posible ni nada que excluir, una única sesión NO se marca como repetida", async () => {
    const { supabase, insertedRows } = makeDupSupabase({ z2WorkoutIds: [600], z1Sessions: 0, z2Sessions: 1 });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(insertedRows).toHaveLength(1);
    expect(result.repeatedCount).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// (f) EL MOTOR LEE LA SEMÁNTICA DEL CATÁLOGO
// ---------------------------------------------------------------------------
//
// `workout_blocks.progression_semantics` (sembrado el 2026-08-05 en 322 celdas)
// dice QUÉ ES cada celda: una RAMPA hacia el continuo o una ROTACIÓN de formas a
// volumen fijo. Hasta aquí el motor rampaba las 322 por igual — incluidas las 57
// que son rotación, donde escalar dureza no significa nada.
//
// Los tests (a)-(e) de arriba corren sobre un catálogo SIN semántica (el caso de
// los 140 bloques que no la tienen) y por eso siguen dando exactamente los
// mismos peldaños: el motor cae a la rampa de siempre. Aquí se enciende.
describe("assignCatalogWorkouts — (f) la política de peldaño la decide la SEMÁNTICA", () => {
  it("celda de ROTACIÓN: salen formas DISTINTAS y la dureza no escala", async () => {
    const { supabase, insertedRows } = makeLadderSupabase({
      hardnessCurve: CURVA_MESETA,
      semantics: rawSemantics("rotacion"),
    });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, undefined, undefined, {
      levelByDiscipline: NIVELES_POR_DISCIPLINA,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // Las 6 semanas x 2 disciplinas las decidio la politica de rotacion.
    expect(result.hardnessLadder.byPolicy).toEqual({
      rampa: 0,
      rotacion: LADDER_WEEKS.length * 2,
      creciente: 0,
      fallback: 0,
    });
    // Ni una repeticion forzada: 5 formas dan para el ciclo.
    expect(result.hardnessLadder.rotationRepeats).toBe(0);
    // Y nada de esto cuenta como escalera: no se escalo dureza ni indice.
    expect(result.hardnessLadder.byHardness).toBe(0);
    expect(result.hardnessLadder.byIndex).toBe(0);

    // VARIEDAD REAL: en 6 semanas salen las 5 formas del repertorio.
    const nado = rungsByWeek(insertedRows, true);
    expect(new Set(nado).size).toBe(LADDER_RUNGS.length);
  });

  it("...y la MISMA celda sin semantica se queda corta de formas (el fallo que esto cierra)", async () => {
    // Sobre la meseta, la rampa sube por desempate 1-2-3, la descarga solo
    // encuentra un peldano por debajo (el v1) y se desploma. Ciclo tras ciclo,
    // siempre las mismas pocas formas: el repertorio existe y no se usa.
    const { supabase, insertedRows } = makeLadderSupabase({ hardnessCurve: CURVA_MESETA });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, undefined, undefined, {
      levelByDiscipline: NIVELES_POR_DISCIPLINA,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const nado = rungsByWeek(insertedRows, true);
    expect(new Set(nado).size).toBeLessThan(LADDER_RUNGS.length);
    // Y el desplome de la descarga (semana 4, indice 3) al peldano mas blando.
    expect(nado[3]).toBe(1);
  });

  it("ROTACION en DESCARGA: la semana REC entrega una forma mas blanda que la anterior", async () => {
    const { supabase, insertedRows } = makeLadderSupabase({
      hardnessCurve: CURVA_MESETA,
      semantics: rawSemantics("rotacion"),
    });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, undefined, undefined, {
      levelByDiscipline: NIVELES_POR_DISCIPLINA,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const nado = rungsByWeek(insertedRows, true);
    const durezaDe = (vi: number) => CURVA_MESETA[vi - 1]!;
    // La 4.a semana es la REC (LADDER_WEEK_TYPES). Rotar no exime de descargar:
    // en esta celda el unico estrictamente mas blando es el v1, y sale el v1.
    expect(nado[3]).toBe(1);
    expect(durezaDe(nado[3]!)).toBeLessThan(durezaDe(nado[2]!));
  });

  it("celda HACIA_CONTINUO: peldano a peldano IDENTICO a no tener semantica (cero regresiones)", async () => {
    const conSemantica = makeLadderSupabase({
      hardnessCurve: CURVA_INVERTIDA,
      semantics: rawSemantics("hacia_continuo"),
    });
    const sinSemantica = makeLadderSupabase({ hardnessCurve: CURVA_INVERTIDA });

    const a = await assignCatalogWorkouts(conSemantica.supabase, PERIO_ID, undefined, undefined, {
      levelByDiscipline: NIVELES_POR_DISCIPLINA,
    });
    const b = await assignCatalogWorkouts(sinSemantica.supabase, PERIO_ID, undefined, undefined, {
      levelByDiscipline: NIVELES_POR_DISCIPLINA,
    });

    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    // Las filas insertadas son las MISMAS: mismo entreno, mismo dia, misma carga.
    expect(conSemantica.insertedRows).toEqual(sinSemantica.insertedRows);
    // Lo unico que cambia es de quien fue la decision, que ahora se declara.
    expect(a.hardnessLadder.byPolicy.rampa).toBe(LADDER_WEEKS.length * 2);
    expect(b.hardnessLadder.byPolicy.fallback).toBe(LADDER_WEEKS.length * 2);
    expect(a.hardnessLadder.byHardness).toBe(b.hardnessLadder.byHardness);
    expect(a.hardnessLadder.stalled).toBe(b.hardnessLadder.stalled);
  });

  it("confianza BAJA (la columna que el coach declaro sin cerrar) cae al fallback", async () => {
    const baja = makeLadderSupabase({
      hardnessCurve: CURVA_MESETA,
      // Dice `rotacion`, pero ni su autor lo sostiene: no manda.
      semantics: rawSemantics("rotacion", "constante", "baja"),
    });
    const sin = makeLadderSupabase({ hardnessCurve: CURVA_MESETA });

    const a = await assignCatalogWorkouts(baja.supabase, PERIO_ID, undefined, undefined, {
      levelByDiscipline: NIVELES_POR_DISCIPLINA,
    });
    await assignCatalogWorkouts(sin.supabase, PERIO_ID, undefined, undefined, {
      levelByDiscipline: NIVELES_POR_DISCIPLINA,
    });

    expect(a.ok).toBe(true);
    if (!a.ok) return;
    expect(a.hardnessLadder.byPolicy.fallback).toBe(LADDER_WEEKS.length * 2);
    expect(a.hardnessLadder.byPolicy.rotacion).toBe(0);
    expect(baja.insertedRows).toEqual(sin.insertedRows);
  });

  it("un jsonb ILEGIBLE (version futura) no rompe el plan: cae al fallback", async () => {
    const { supabase, insertedRows } = makeLadderSupabase({
      hardnessCurve: CURVA_MESETA,
      semantics: { v: 2, direccion: "espiral", volumen_zona: "cuantico" },
    });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, undefined, undefined, {
      levelByDiscipline: NIVELES_POR_DISCIPLINA,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.hardnessLadder.byPolicy.fallback).toBe(LADDER_WEEKS.length * 2);
    expect(insertedRows).toHaveLength(LADDER_WEEKS.length * 2);
  });

  it("celda CRECIENTE: manda el indice (el volumen), aunque la dureza vaya al reves", async () => {
    const { supabase, insertedRows } = makeLadderSupabase({
      // Dureza INVERTIDA respecto al indice: el sabotaje que separa "elegir por
      // volumen" de "elegir por dureza".
      hardnessCurve: CURVA_INVERTIDA,
      semantics: rawSemantics("hacia_continuo", "creciente"),
    });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, undefined, undefined, {
      levelByDiscipline: NIVELES_POR_DISCIPLINA,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.hardnessLadder.byPolicy.creciente).toBe(LADDER_WEEKS.length * 2);
    const nado = rungsByWeek(insertedRows, true);
    // Sube de indice en carga y BAJA en la descarga (semana 4): el volumen en
    // zona nunca retrocede fuera de la descarga, que es justo lo que la rampa
    // por dureza no podia garantizar en estas 73 celdas.
    expect(nado[0]!).toBeLessThan(nado[1]!);
    expect(nado[1]!).toBeLessThan(nado[2]!);
    expect(nado[3]!).toBeLessThan(nado[2]!);
    expect(nado[3]!).toBeLessThan(nado[4]!);
  });

  it("DETERMINISMO: regenerar el plan da exactamente las mismas formas", async () => {
    const uno = makeLadderSupabase({ hardnessCurve: CURVA_MESETA, semantics: rawSemantics("rotacion") });
    const dos = makeLadderSupabase({ hardnessCurve: CURVA_MESETA, semantics: rawSemantics("rotacion") });

    await assignCatalogWorkouts(uno.supabase, PERIO_ID, undefined, undefined, {
      levelByDiscipline: NIVELES_POR_DISCIPLINA,
    });
    await assignCatalogWorkouts(dos.supabase, PERIO_ID, undefined, undefined, {
      levelByDiscipline: NIVELES_POR_DISCIPLINA,
    });

    expect(uno.insertedRows).toEqual(dos.insertedRows);
  });

  it("DETERMINISMO DE ALCANCE: regenerar media periodizacion da lo mismo que regenerarla entera", async () => {
    // El ledger de la rotacion es estado ACUMULADO, igual que el cursor de la
    // escalera: si no recorriera tambien las semanas fuera del alcance, la
    // segunda mitad de un plan saldria distinta segun como se regenerase.
    const entera = makeLadderSupabase({ hardnessCurve: CURVA_MESETA, semantics: rawSemantics("rotacion") });
    const mitad = makeLadderSupabase({ hardnessCurve: CURVA_MESETA, semantics: rawSemantics("rotacion") });
    const ultimasTres = LADDER_MICRO_IDS.slice(3);

    await assignCatalogWorkouts(entera.supabase, PERIO_ID, undefined, undefined, {
      levelByDiscipline: NIVELES_POR_DISCIPLINA,
    });
    await assignCatalogWorkouts(mitad.supabase, PERIO_ID, undefined, undefined, {
      levelByDiscipline: NIVELES_POR_DISCIPLINA,
      microcycleIds: ultimasTres,
    });

    const soloUltimas = entera.insertedRows.filter((r) => ultimasTres.includes(r.microcycle_id));
    expect(mitad.insertedRows).toEqual(soloUltimas);
  });
});

// ---------------------------------------------------------------------------
// F1 · LESIÓN — EngineConstraints llega al motor (assignCatalogWorkouts)
// ---------------------------------------------------------------------------
//
// Fixture PROPIO (no el `makeFakeSupabase` de cabecera): DOS disciplinas —
// carrera, con Z2 Y Z4 en la rejilla (para poder excluirla/toparla), y
// ciclismo, con Z2 (debe sobrevivir INTACTO) — así los tests prueban que la
// restricción es SELECTIVA (una disciplina, un tope), no un apagón general.

const DISC_CARRERA_R = 3;
const DISC_CICLISMO_R = 2;
const ZONE_Z2_R = 220;
const ZONE_Z4_R = 240;
const LEVEL_ID_R = 600;
const WORKOUT_CARRERA_Z2 = 701;
const WORKOUT_CARRERA_Z4 = 702;
const WORKOUT_CICLISMO_Z2 = 703;
const PERIO_ID_R = "90000000-0000-4000-8000-000000000001";
const ATHLETE_ID_R = "90000000-0000-4000-8000-000000000002";
const MESO_ID_R = "90000000-0000-4000-8000-000000000003";
const MICRO_ID_R = "90000000-0000-4000-8000-000000000004";
const PHASE_ID_R = 9;

function makeRestrictionFakeSupabase(): {
  supabase: SupabaseLike;
  insertedRows: FakeAssignmentRow[];
} {
  const insertedRows: FakeAssignmentRow[] = [];
  const supabase: SupabaseLike = {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    from(table: string): any {
      switch (table) {
        case "disciplines":
          return makeChain({
            data: [
              { id: DISC_CARRERA_R, code: "carrera" },
              { id: DISC_CICLISMO_R, code: "ciclismo" },
            ],
            error: null,
          });
        case "zones":
          return makeChain({ data: [{ id: ZONE_Z2_R, code: "Z2" }, { id: ZONE_Z4_R, code: "Z4" }], error: null });
        case "athlete_levels":
          return makeChain({ data: [{ id: LEVEL_ID_R, n: 6 }], error: null });
        case "objectives":
          return makeChain({ data: [], error: null });
        case "periodization_day_preferences":
          return makeChain({ data: [], error: null });
        case "periodizations":
          return makeChain({ data: { athlete_id: ATHLETE_ID_R }, error: null });
        case "athletes":
          return makeChain({ data: { available_days: [1, 2, 3, 4, 5, 6, 7] }, error: null });
        case "workouts":
          return makeChain({
            data: [
              {
                id: WORKOUT_CARRERA_Z2,
                workout_blocks: { discipline_id: DISC_CARRERA_R, zone_id: ZONE_Z2_R, objective_id: 1, level_id: LEVEL_ID_R, estimated_tss: 40 },
              },
              {
                id: WORKOUT_CARRERA_Z4,
                workout_blocks: { discipline_id: DISC_CARRERA_R, zone_id: ZONE_Z4_R, objective_id: 1, level_id: LEVEL_ID_R, estimated_tss: 70 },
              },
              {
                id: WORKOUT_CICLISMO_Z2,
                workout_blocks: { discipline_id: DISC_CICLISMO_R, zone_id: ZONE_Z2_R, objective_id: 1, level_id: LEVEL_ID_R, estimated_tss: 50 },
              },
            ],
            error: null,
          });
        case "mesocycles":
          return makeChain({ data: [{ id: MESO_ID_R, phase_id: PHASE_ID_R }], error: null });
        case "training_phases":
          return makeChain({ data: [{ id: PHASE_ID_R, code: "especifico" }], error: null });
        case "microcycles":
          return makeChain({
            data: [{ id: MICRO_ID_R, week_start: "2026-01-05", microcycle_type: "CARGA", mesocycle_id: MESO_ID_R, target_tss: 300 }],
            error: null,
          });
        case "microcycle_zone_distribution":
          return makeFilteredChain([
            { microcycle_id: MICRO_ID_R, zone_id: ZONE_Z2_R, discipline_id: DISC_CARRERA_R, planned_sessions_count: 1 },
            { microcycle_id: MICRO_ID_R, zone_id: ZONE_Z4_R, discipline_id: DISC_CARRERA_R, planned_sessions_count: 1 },
            { microcycle_id: MICRO_ID_R, zone_id: ZONE_Z2_R, discipline_id: DISC_CICLISMO_R, planned_sessions_count: 1 },
          ]);
        case "microcycle_plan_volume":
          return makeFilteredChain([
            { microcycle_id: MICRO_ID_R, discipline_id: DISC_CARRERA_R, planned_duration_s: 5 * 3600, planned_sessions_count: 2 },
            { microcycle_id: MICRO_ID_R, discipline_id: DISC_CICLISMO_R, planned_duration_s: 3 * 3600, planned_sessions_count: 1 },
          ]);
        case "workout_assignments":
          return {
            select: () => makeFilteredChain([]),
            delete: () => {
              const chain: Record<string, unknown> = {};
              chain.in = () => makeChain({ error: null });
              chain.eq = () => chain;
              chain.then = (resolve: (v: unknown) => void) => Promise.resolve({ error: null }).then(resolve);
              return chain;
            },
            insert: (rows: FakeAssignmentRow[]) => {
              insertedRows.push(...rows);
              return Promise.resolve({ error: null });
            },
          };
        default:
          throw new Error(`fake supabase (F1 restricciones): tabla no esperada en este test: "${table}"`);
      }
    },
  };
  return { supabase, insertedRows };
}

/** Lesión mínima válida — solo lo que `parseRestrictions` necesita. */
function fakeInjuryR(overrides: Partial<AthleteInjuryRow> & { restrictions: string[] }): AthleteInjuryRow {
  const { restrictions, ...rest } = overrides;
  const status = rest.status ?? "activa";
  return {
    etapas: [etapaDesdeEstado({ id: "inj-r1-e1", injuryId: "inj-r1", status, started_on: "2026-01-01", resolved_on: rest.resolved_on ?? null, restrictions })],
    ...fakeInjuryBaseR(rest),
  };
}

function fakeInjuryBaseR(overrides: Partial<AthleteInjuryRow>): Omit<AthleteInjuryRow, "etapas"> {
  return {
    id: "inj-r1",
    athlete_id: ATHLETE_ID_R,
    body_zone: "rodilla",
    side: null,
    status: "activa",
    severity: null,
    title: "Lesión de prueba",
    notes: null,
    started_on: "2026-01-01",
    resolved_on: null,
    source: "coach",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

describe("assignCatalogWorkouts — F1 · EngineConstraints llega al motor (lesión)", () => {
  it("sin restricciones (constraints ausente vs. EngineConstraints VACÍO): resultado IDÉNTICO — un atleta sano no debe notar que F1 existe", async () => {
    const a = makeRestrictionFakeSupabase();
    const resultSinOpcion = await assignCatalogWorkouts(a.supabase, PERIO_ID_R, 6);

    const b = makeRestrictionFakeSupabase();
    const resultConVacio = await assignCatalogWorkouts(b.supabase, PERIO_ID_R, 6, undefined, {
      constraints: parseRestrictions([], null),
    });

    expect(resultSinOpcion.ok).toBe(true);
    expect(resultConVacio.ok).toBe(true);
    expect(resultConVacio).toEqual(resultSinOpcion);
    expect(a.insertedRows).toHaveLength(3); // carrera Z2 + Z4 + ciclismo Z2
    expect(b.insertedRows).toEqual(a.insertedRows);
  });

  it("disciplina EXCLUIDA (sin:carrera): el plan NO trae sesiones de carrera; ciclismo sigue intacto", async () => {
    const constraints = parseRestrictions([fakeInjuryR({ restrictions: ["sin:carrera"] })], null);
    const { supabase, insertedRows } = makeRestrictionFakeSupabase();

    const result = await assignCatalogWorkouts(supabase, PERIO_ID_R, 6, undefined, { constraints });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(insertedRows.some((r) => r.workout_id === WORKOUT_CARRERA_Z2 || r.workout_id === WORKOUT_CARRERA_Z4)).toBe(false);
    expect(insertedRows.some((r) => r.workout_id === WORKOUT_CICLISMO_Z2)).toBe(true);
    // Hueco DELIBERADO — nunca cuenta como "unresolved" (eso mentiría sobre
    // la causa: no es que el catálogo no tuviera nada para esa coordenada).
    expect(result.restrictedExcludedCount).toBe(2);
    expect(result.unresolved).toBe(0);
    expect(result.generated).toBe(0);
  });

  it("tope de zona (tope_zona:carrera:Z2): NINGÚN contenido de carrera se sirve por encima de Z2", async () => {
    const constraints = parseRestrictions([fakeInjuryR({ restrictions: ["tope_zona:carrera:Z2"] })], null);
    const { supabase, insertedRows } = makeRestrictionFakeSupabase();

    const result = await assignCatalogWorkouts(supabase, PERIO_ID_R, 6, undefined, { constraints });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // La sesión que pedía Z4 se sirvió con el workout de Z2 — nunca con el de Z4.
    expect(insertedRows.some((r) => r.workout_id === WORKOUT_CARRERA_Z4)).toBe(false);
    const carreraRows = insertedRows.filter((r) => r.workout_id === WORKOUT_CARRERA_Z2);
    expect(carreraRows).toHaveLength(2); // la que pedía Z2 + la que pedía Z4, ambas serv. Z2
    // Marcada con el marcador de RESTRICCIÓN (no el de contenido_generado: la
    // causa es la ficha del atleta, no un hueco de catálogo).
    const adjusted = insertedRows.filter((r) =>
      r.custom_description?.startsWith("⚙ AJUSTADO (ficha del atleta):"),
    );
    expect(adjusted).toHaveLength(1);
    expect(adjusted[0]!.workout_id).toBe(WORKOUT_CARRERA_Z2);
    expect(adjusted[0]!.generated_status).toBe("pending"); // entra en la cola "Por validar"
    expect(result.restrictedZoneCappedCount).toBe(1);
    expect(result.restrictedZoneCapGapCount).toBe(0);
    expect(result.generated).toBe(0); // NUNCA se confunde con contenido_generado (hueco de catálogo)
    // Ciclismo, ajeno a la restricción, sigue intacto.
    expect(insertedRows.some((r) => r.workout_id === WORKOUT_CICLISMO_Z2)).toBe(true);
  });

  it("tope de zona sin NINGÚN contenido ni al tope: hueco marcado, NUNCA inventa por encima", async () => {
    // Tope en Z1: ni el workout de Z2 ni el de Z4 (los dos únicos de carrera
    // del fixture) caben — ninguna sesión de carrera debe resolverse.
    const constraints = parseRestrictions([fakeInjuryR({ restrictions: ["tope_zona:carrera:Z1"] })], null);
    const { supabase, insertedRows } = makeRestrictionFakeSupabase();

    const result = await assignCatalogWorkouts(supabase, PERIO_ID_R, 6, undefined, { constraints });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(insertedRows.some((r) => r.workout_id === WORKOUT_CARRERA_Z2 || r.workout_id === WORKOUT_CARRERA_Z4)).toBe(false);
    expect(result.restrictedZoneCapGapCount).toBe(2); // Z2 pedida y Z4 pedida, ninguna resoluble al tope
    expect(result.restrictedZoneCappedCount).toBe(0);
    expect(result.unresolved).toBe(0); // la causa es la restricción, no un catálogo pobre
    expect(insertedRows.some((r) => r.workout_id === WORKOUT_CICLISMO_Z2)).toBe(true);
  });

  it("isEngineSeededAssignment reconoce las filas AJUSTADAS por restricción como del motor (regenerables)", () => {
    expect(
      isEngineSeededAssignment({
        workout_id: WORKOUT_CARRERA_Z2,
        session_id: null,
        scheduled_time: null,
        custom_description:
          "⚙ AJUSTADO (ficha del atleta): pedía Z4 y se sirvió Z2 — tope de zona de la ficha del atleta, pendiente de validación del coach",
        planned_tss: 100,
        generated_status: "pending",
        override_warmup_session_id: null,
        override_cooldown_session_id: null,
        is_manual_override: false,
      }),
    ).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// J1 · DÍA DE CARRERA RESERVADO (veredicto del juez P0-1): entreno encima del
// día del evento en 9 de 12 planes. El día del evento OBJETIVO se reserva (la
// carrera ES la sesión), su víspera se blinda (solo activación corta Z1/Z2
// topada por doctrina) y los eventos B/C intermedios reservan su día con
// AVISO —no bloqueo— en su víspera. Fixture base: semana del 05/01 (lunes) al
// 11/01 (domingo); Z2 (candidata a larga) + Z4 (dura).
// ---------------------------------------------------------------------------

describe("assignCatalogWorkouts — J1: el día de la carrera se reserva y la víspera se blinda", () => {
  const EVENTO_A = {
    id: "ev-a",
    name: "10k objetivo",
    event_date: "2026-01-11", // domingo de MICRO_ID
    priority: "A",
    distance: "10k",
    periodization_id: PERIO_ID,
    created_at: "2026-01-01T00:00:00Z",
  };
  const LARGA_TARGET: LongSessionTarget[] = [
    { microcycle_id: MICRO_ID, discipline: "carrera", duration_s: 9000 },
  ];

  it("(a) caso del juez: el día del evento SIN asignaciones y la víspera sin dura ni larga", async () => {
    const { supabase, insertedRows } = makeFakeSupabase({ goalEvents: [EVENTO_A] });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6, LARGA_TARGET);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // El día de la carrera: NI UNA fila. La carrera ES la sesión.
    expect(insertedRows.filter((r) => r.scheduled_date === "2026-01-11")).toEqual([]);
    // La víspera (sábado 10/01): ni la dura ni la larga.
    const vispera = insertedRows.filter((r) => r.scheduled_date === "2026-01-10");
    expect(vispera.every((r) => r.workout_id !== WORKOUT_Z4)).toBe(true);
    for (const r of vispera) expect(r.planned_duration_s ?? 0).toBeLessThanOrEqual(30 * 60);
    // La semana NO pierde contenido: sus 2 sesiones existen, en lunes-viernes.
    expect(insertedRows).toHaveLength(2);
    // La LARGA (identificable por su override de duración) sobrevive entera
    // fuera del fin de semana de carrera — sin blindaje caería en el propio
    // domingo del evento (weekendScore), que es el bug del juez.
    const larga = insertedRows.find((r) => r.planned_duration_s === 9000);
    expect(larga).toBeDefined();
    expect(["2026-01-05", "2026-01-06", "2026-01-07", "2026-01-08", "2026-01-09"]).toContain(
      larga!.scheduled_date,
    );
    expect(result.reservaDeCarrera.semanasConDiaReservado).toBe(1);
    expect(result.reservaDeCarrera.avisosVisperaIntermedia).toEqual([]);
  });

  it("(a2) la reserva es innegociable también en el DESBORDE: sin más días, todo cae en la víspera TOPADO — jamás en el día del evento", async () => {
    // Atleta que solo entrena sábado y domingo… y el domingo compite. El único
    // día real es la víspera blindada: lo que caiga ahí sale topado a 30'
    // (VISPERA_ACTIVACION_TOPE_MIN) y NADA pisa el día del evento.
    const { supabase, insertedRows } = makeFakeSupabase({
      goalEvents: [EVENTO_A],
      availableDays: [6, 7],
    });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6, LARGA_TARGET);

    expect(result.ok).toBe(true);
    expect(insertedRows.filter((r) => r.scheduled_date === "2026-01-11")).toEqual([]);
    expect(insertedRows).toHaveLength(2);
    for (const r of insertedRows) {
      expect(r.scheduled_date).toBe("2026-01-10");
      expect(r.planned_duration_s).toBe(30 * 60);
    }
  });

  it("(b) evento B intermedio: su día queda reservado y su víspera AVISA sin bloquear", async () => {
    const { supabase, insertedRows } = makeFakeSupabase({
      twoMicrocycles: true,
      goalEvents: [
        { ...EVENTO_A, event_date: "2026-01-18" }, // objetivo: domingo de la semana 2
        {
          id: "ev-b",
          name: "Popular B",
          event_date: "2026-01-11", // domingo de la semana 1
          priority: "B",
          distance: "10k",
          periodization_id: null,
          created_at: "2026-01-02T00:00:00Z",
        },
      ],
    });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6, [
      { microcycle_id: MICRO_ID, discipline: "carrera", duration_s: 9000 },
      { microcycle_id: MICRO_ID_2, discipline: "carrera", duration_s: 9000 },
    ]);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // Los DOS días de carrera (B y objetivo) quedan reservados.
    expect(
      insertedRows.filter((r) => r.scheduled_date === "2026-01-11" || r.scheduled_date === "2026-01-18"),
    ).toEqual([]);
    // La víspera del B NO se bloquea: la larga de la semana 1 cae ahí…
    const largaEnVisperaB = insertedRows.find(
      (r) => r.scheduled_date === "2026-01-10" && r.planned_duration_s === 9000,
    );
    expect(largaEnVisperaB).toBeDefined();
    // …y se AVISA con el evento delante (aviso, no veto).
    expect(result.reservaDeCarrera.avisosVisperaIntermedia).toHaveLength(1);
    expect(result.reservaDeCarrera.avisosVisperaIntermedia[0]).toContain("Popular B");
    expect(result.reservaDeCarrera.avisosVisperaIntermedia[0]).toContain("(larga)");
    // La víspera del OBJETIVO (17/01) sí va blindada: nada duro ni largo.
    const visperaA = insertedRows.filter((r) => r.scheduled_date === "2026-01-17");
    expect(
      visperaA.every((r) => r.workout_id !== WORKOUT_Z4 && (r.planned_duration_s ?? 0) <= 30 * 60),
    ).toBe(true);
    expect(result.reservaDeCarrera.semanasConDiaReservado).toBe(2);
  });

  it("(c) plan SIN evento: bit a bit idéntico — tabla vacía Y tabla ausente (fail-soft) dan lo mismo", async () => {
    const legado = makeFakeSupabase(); // athlete_goal_events NI EXISTE → fail-soft
    const conTabla = makeFakeSupabase({ goalEvents: [] });

    const r1 = await assignCatalogWorkouts(legado.supabase, PERIO_ID, 6, LARGA_TARGET);
    const r2 = await assignCatalogWorkouts(conTabla.supabase, PERIO_ID, 6, LARGA_TARGET);

    expect(r1.ok && r2.ok).toBe(true);
    expect(r2).toEqual(r1);
    expect(conTabla.insertedRows).toEqual(legado.insertedRows);
    expect(legado.insertedRows.length).toBeGreaterThan(0);
    if (r1.ok) expect(r1.reservaDeCarrera).toEqual({ semanasConDiaReservado: 0, avisosVisperaIntermedia: [], avisosTransicionSuave: [] });
  });

  it("un evento de OTRO plan del atleta en la ventana también reserva su día (el atleta corre igual)", async () => {
    const { supabase, insertedRows } = makeFakeSupabase({
      goalEvents: [
        { ...EVENTO_A, id: "ev-otro", periodization_id: "99999999-0000-4000-8000-000000000009" },
      ],
    });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6, LARGA_TARGET);

    expect(result.ok).toBe(true);
    // Sin enlace directo, la proximidad en ventana lo hace OBJETIVO (misma
    // selección que la banda de distancia): día reservado, víspera blindada.
    expect(insertedRows.filter((r) => r.scheduled_date === "2026-01-11")).toEqual([]);
    expect(
      insertedRows
        .filter((r) => r.scheduled_date === "2026-01-10")
        .every((r) => r.workout_id !== WORKOUT_Z4),
    ).toBe(true);
  });
});

describe("assignDays — desborde y días de transición suave", () => {
  it("el desborde no manda una sesión por encima de Z2 a un día suave si queda otro", () => {
    // El scheduler no colocó nada (desborde puro): días 1-3 suaves, 4 libre.
    const out = assignDays([], [{ discipline: "carrera", zone: "Z4" }], [1, 2, 3, 4], { softDays: [1, 2, 3] });
    expect(out).toEqual([4]);
  });

  it("lo suave puede caer en un día suave", () => {
    const out = assignDays([], [{ discipline: "carrera", zone: "Z2" }], [1, 4], { softDays: [1] });
    expect(out).toEqual([1]);
  });

  it("si TODOS los días son suaves, la fila necesita fecha: cae igual (y se avisa aguas arriba)", () => {
    const out = assignDays([], [{ discipline: "carrera", zone: "Z4" }], [1, 2], { softDays: [1, 2] });
    expect([1, 2]).toContain(out[0]);
  });
});

describe("assignDays — la larga se queda en SU día (F6)", () => {
  it("una larga y un rodaje de la misma disciplina y zona no se cambian el día", () => {
    // El scheduler puso el rodaje el martes y la larga el domingo; la larga
    // llega PRIMERO en el orden de las sesiones (así la marca buildWeekSchedule).
    const out = assignDays(
      [
        { day: 2, sessions: [{ discipline: "carrera", zone: "Z1" }] },
        { day: 7, sessions: [{ discipline: "carrera", zone: "Z1", isLong: true }] },
      ],
      [
        { discipline: "carrera", zone: "Z1", isLong: true },
        { discipline: "carrera", zone: "Z1" },
      ],
      [1, 2, 3, 4, 5, 6, 7],
    );
    expect(out).toEqual([7, 2]);
  });

  it("con mini semana, cada sesión tipo a su día aunque compartan disciplina y zona", () => {
    const out = assignDays(
      [
        { day: 2, sessions: [{ discipline: "ciclismo", zone: "Z4", sesionTipoId: "mar" }] },
        { day: 4, sessions: [{ discipline: "ciclismo", zone: "Z4", sesionTipoId: "jue" }] },
      ],
      [
        { discipline: "ciclismo", zone: "Z4", sesionTipoId: "jue" },
        { discipline: "ciclismo", zone: "Z4", sesionTipoId: "mar" },
      ],
      [1, 2, 3, 4, 5, 6, 7],
    );
    expect(out).toEqual([4, 2]);
  });
});

describe("assignCatalogWorkouts — con la MINI SEMANA del bloque (F6, §5.1)", () => {
  const fila = (p: Record<string, unknown>) => ({
    mesocycle_id: MESO_ID,
    orden: 0,
    discipline: "carrera",
    caracter: null,
    duracion_s: null,
    nota: null,
    ...p,
  });

  it("cada sesión a SU día (la larga el miércoles, no el finde) y con SU duración", async () => {
    const { supabase, insertedRows } = makeFakeSupabase({
      miniSemana: [
        fila({ id: "mar", day_of_week: 2, tipo: "series", zonas: "Z4" }),
        fila({ id: "mie", day_of_week: 3, tipo: "larga", zonas: "Z2", duracion_s: 5400 }),
      ],
    });
    const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const z4 = insertedRows.find((r) => r.workout_id === WORKOUT_Z4)!;
    const z2 = insertedRows.find((r) => r.workout_id === WORKOUT_Z2)!;
    expect(z4.scheduled_date).toBe("2026-01-06"); // martes
    expect(z2.scheduled_date).toBe("2026-01-07"); // miércoles
    expect(z2.planned_duration_s).toBe(5400);
    expect(result.miniSemana).toEqual({ semanas: 1, semanasConDiasDeMas: 0, semanasQueSePasanDelMapa: 0 });
  });

  it("SABOTAJE — sin la mini semana, la misma Foto pone la larga en el finde (la heurística de siempre)", async () => {
    const { supabase, insertedRows } = makeFakeSupabase();
    const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const z2 = insertedRows.find((r) => r.workout_id === WORKOUT_Z2)!;
    expect(z2.scheduled_date).not.toBe("2026-01-07");
    expect(result.miniSemana).toBeUndefined();
  });
});
