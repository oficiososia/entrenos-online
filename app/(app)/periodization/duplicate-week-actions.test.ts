/**
 * Tests for duplicateMicrocycleAssignments (Fase 1 "autoría directa del
 * entrenador", docs/specs/autoria-directa-entrenador/diagnostico.md).
 *
 * Mock strategy mirrors app/(app)/periodization/[id]/foto-actions.test.ts: a
 * small generic fake Supabase builder (select/eq/in/delete/insert, thenable)
 * scoped to THIS file's own `vi.mock("@/lib/supabase/server", ...)`. Vitest
 * isolates module mocks per test FILE, so this does not interfere with
 * app/(app)/periodization/actions.test.ts's own narrower fixture (which only
 * covers accept/rejectGeneratedAssignment) even though both files import
 * from the same "./actions" module.
 *
 * Dates verified against the real calendar (`date -d`): 2026-07-06 and
 * 2026-07-13 are both Mondays.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const PERIODIZATION_A = "33333333-3333-4333-8333-333333333333";
const PERIODIZATION_B = "99999999-9999-4999-8999-999999999999";
const SOURCE_MC = "11111111-1111-4111-8111-111111111111";
const TARGET_MC = "22222222-2222-4222-8222-222222222222";
/**
 * El mesociclo del fixture es un 3+1 REAL: 3 semanas de CARGA + 1 de descarga.
 * Hacía falta para "Duplicar y progresar" — el peldaño depende de la POSICIÓN de
 * la semana destino en su bloque y de cuántas semanas de CARGA tiene su ciclo
 * (`loadWeeks` = 3, y de ahí el paso `ventana / 3` del diseño). Las dos semanas
 * nuevas no cambian nada para los tests de arriba: todas las consultas de
 * duplicar filtran por id.
 */
const MESO = "77777777-7777-4777-8777-777777777777";
const THIRD_MC = "44444444-4444-4444-8444-444444444444";
const DELOAD_MC = "55555555-5555-4555-8555-555555555555";

/* -------------------------------------------------------------------------- */
/* Mocks                                                                       */
/* -------------------------------------------------------------------------- */

const revalidatePathMock = vi.fn();
vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => revalidatePathMock(...args),
}));

interface AssignmentSeed {
  /**
   * `workout_assignments.id` de la fila ORIGEN. Viaja hasta el resultado de
   * `buildDuplicatedAssignmentRows` como `sourceId` — sin él no hay forma de
   * recolgar `strength_session_items` en la fila NUEVA (FK dura al id).
   */
  id: string;
  scheduled_date: string;
  scheduled_time: string | null;
  workout_id: number | null;
  session_id: string | null;
  custom_description: string | null;
  override_warmup_session_id: string | null;
  override_cooldown_session_id: string | null;
}

interface PgErrorLike {
  code?: string;
  message: string;
}

interface Fx {
  microcycles: Map<
    string,
    {
      week_start: string;
      periodization_id: string | null;
      mesocycle_id?: string;
      /** "CARGA" | "REC" — lo que la escalera lee para saber si sube o baja. */
      microcycle_type?: string | null;
    }
  >;
  sourceAssignments: AssignmentSeed[];
  /** `strength_session_items` colgando de las filas origen. */
  strengthItems: Array<Record<string, unknown>>;
  /** `strength_exercises`: el régimen de cada ejercicio del catálogo. */
  strengthExercises: Array<{ id: number; regimen: string }>;
  /** Índice del catálogo en el shape crudo que lee `loadCatalogIndex`. */
  catalog: Array<Record<string, unknown>>;
  insertedRows: Array<Record<string, unknown>>;
  /** Todo lo insertado, por tabla — para poder mirar los ítems de fuerza aparte. */
  insertsByTable: Array<{ table: string; rows: Array<Record<string, unknown>> }>;
  deleteOps: Array<{
    microcycle_id: unknown;
    status: unknown;
    minDate: unknown;
  }>;
  /** Error devuelto por CADA llamada sucesiva a `.insert()` (índice 0 = primer intento, 1 = reintento…); ausente/null = éxito. */
  insertErrors: Array<PgErrorLike | null>;
  deleteError: PgErrorLike | null;
  microcyclesFetchError: PgErrorLike | null;
  assignmentsFetchError: PgErrorLike | null;
}

function makeFixture(): Fx {
  return {
    microcycles: new Map([
      [
        SOURCE_MC,
        {
          week_start: "2026-07-06",
          periodization_id: PERIODIZATION_A,
          mesocycle_id: MESO,
          microcycle_type: "CARGA",
        },
      ],
      [
        TARGET_MC,
        {
          week_start: "2026-07-13",
          periodization_id: PERIODIZATION_A,
          mesocycle_id: MESO,
          microcycle_type: "CARGA",
        },
      ],
      [
        THIRD_MC,
        {
          week_start: "2026-07-20",
          periodization_id: PERIODIZATION_A,
          mesocycle_id: MESO,
          microcycle_type: "CARGA",
        },
      ],
      [
        DELOAD_MC,
        {
          week_start: "2026-07-27",
          periodization_id: PERIODIZATION_A,
          mesocycle_id: MESO,
          microcycle_type: "REC",
        },
      ],
    ]),
    sourceAssignments: [
      {
        id: "src-1",
        scheduled_date: "2026-07-07", // martes
        scheduled_time: "07:00",
        workout_id: 42,
        session_id: null,
        custom_description: null,
        override_warmup_session_id: null,
        override_cooldown_session_id: null,
      },
      {
        id: "src-2",
        scheduled_date: "2026-07-11", // sábado
        scheduled_time: null,
        workout_id: null,
        session_id: "session-1",
        custom_description: "Rodaje largo",
        override_warmup_session_id: "warmup-1",
        override_cooldown_session_id: null,
      },
    ],
    strengthItems: [],
    strengthExercises: [
      { id: 1, regimen: "carga" }, // sentadilla
      { id: 2, regimen: "carga" }, // accesorio con carga
      { id: 30, regimen: "tiempo" }, // plancha frontal
    ],
    catalog: [],
    insertedRows: [],
    insertsByTable: [],
    deleteOps: [],
    insertErrors: [],
    deleteError: null,
    microcyclesFetchError: null,
    assignmentsFetchError: null,
  };
}

let fx: Fx = makeFixture();
let insertCallCount = 0;

function makeSupabase(fixture: Fx) {
  function builder(table: string) {
    const filters: Array<{
      col: string;
      op: "eq" | "in" | "gte";
      val: unknown;
    }> = [];
    let pendingInsert: Array<Record<string, unknown>> | null = null;
    let isDelete = false;

    function readRows(): Array<Record<string, unknown>> {
      if (table === "microcycles") {
        return [...fixture.microcycles.entries()].map(([id, m]) => ({
          id,
          week_start: m.week_start,
          // `resolverSemanaDestino` (duplicar y PROGRESAR) filtra por
          // `mesocycle_id` y lee `microcycle_type` para saber si esa semana es
          // de descarga. El duplicado de siempre no los mira.
          mesocycle_id: m.mesocycle_id ?? null,
          microcycle_type: m.microcycle_type ?? null,
          mesocycles: m.periodization_id
            ? { periodization_id: m.periodization_id }
            : null,
        }));
      }
      if (table === "workout_assignments") {
        // Solo se hace SELECT sobre workout_assignments para la semana ORIGEN.
        return fixture.sourceAssignments.map((a) => ({
          ...a,
          microcycle_id: SOURCE_MC,
        }));
      }
      // ── Lo que necesita "Duplicar y progresar" ────────────────────────────
      // Se sirve SIEMPRE (no solo cuando el interruptor está puesto): las
      // consultas solo se hacen si `opts.progresar` es true, así que esto no
      // cambia nada para los tests del duplicado de siempre.
      if (table === "mesocycles") {
        // `periodization_id` hace falta porque la consulta filtra por él
        // (`.eq("periodization_id", …)`) — sin él la fila se cae del filtro y
        // el plan parece no tener mesociclos.
        return [
          { id: MESO, phase_id: 2, periodization_id: PERIODIZATION_A },
        ];
      }
      if (table === "training_phases") return [{ id: 2, code: "especifico" }];
      if (table === "zones") {
        return [
          { id: 2, code: "Z2" },
          { id: 4, code: "Z4" },
        ];
      }
      if (table === "workouts") return fixture.catalog;
      if (table === "strength_session_items") return fixture.strengthItems;
      // El RÉGIMEN de cada ejercicio: lo que decide si un `principal` puede
      // tomar la escalera (solo `carga` se prescribe en series × reps @ %1RM).
      if (table === "strength_exercises") return fixture.strengthExercises;
      return [];
    }

    function applyFilters(rowsIn: Array<Record<string, unknown>>) {
      let out = rowsIn;
      for (const f of filters) {
        out =
          f.op === "in"
            ? out.filter((r) => (f.val as unknown[]).includes(r[f.col]))
            : f.op === "gte"
              ? out.filter((r) => String(r[f.col]) >= String(f.val))
              : out.filter((r) => r[f.col] === f.val);
      }
      return out;
    }

    async function exec(): Promise<{ data: unknown; error: unknown }> {
      if (pendingInsert !== null) {
        // EL CHECK DE VERDAD, aquí dentro. `strength_item_reps_xor_duration`
        // (migración 20260807065810) rechaza una fila con `reps` Y `duration_s`,
        // o sin ninguno de los dos — y como el INSERT de los ejercicios es UN
        // SOLO LOTE, una fila mala tumba el lote entero y la semana nace sin
        // gimnasio. Un fake que no lo imponga no puede ver ese fallo.
        if (table === "strength_session_items") {
          const mala = pendingInsert.find(
            (r) => (r.reps == null) === (r.duration_s == null),
          );
          if (mala) {
            return {
              data: null,
              error: {
                code: "23514",
                message:
                  'new row for relation "strength_session_items" violates check constraint "strength_item_reps_xor_duration"',
              },
            };
          }
        }
        const idx = insertCallCount++;
        const err = fixture.insertErrors[idx] ?? null;
        if (!err) {
          fixture.insertedRows.push(...pendingInsert);
          fixture.insertsByTable.push({ table, rows: pendingInsert });
        }
        // El `.select()` de vuelta devuelve las filas con un id NUEVO, y en
        // ORDEN INVERSO a propósito: la correlación fila vieja → fila nueva es
        // por CLAVE NATURAL (`assignmentNaturalKey`), nunca por posición —
        // PostgREST no garantiza el orden de un insert múltiple.
        const devueltas = [...pendingInsert]
          .reverse()
          .map((r, i) => ({ ...r, id: `nuevo-${i}` }));
        return { data: err ? null : devueltas, error: err };
      }
      if (isDelete) {
        if (fixture.deleteError)
          return { data: null, error: fixture.deleteError };
        const eqFilters = Object.fromEntries(
          filters.map((f) => [f.col, f.val]),
        );
        fixture.deleteOps.push({
          microcycle_id: eqFilters.microcycle_id,
          status: eqFilters.status,
          minDate: eqFilters.scheduled_date,
        });
        return { data: null, error: null };
      }
      // SELECT
      if (table === "microcycles" && fixture.microcyclesFetchError) {
        return { data: null, error: fixture.microcyclesFetchError };
      }
      if (table === "workout_assignments" && fixture.assignmentsFetchError) {
        return { data: null, error: fixture.assignmentsFetchError };
      }
      return { data: applyFilters(readRows()), error: null };
    }

    const api = {
      select(_cols: string) {
        void _cols;
        return api;
      },
      eq(col: string, val: unknown) {
        filters.push({ col, op: "eq", val });
        return api;
      },
      /**
       * La guarda del pasado del borrado de `replace` (`.gte("scheduled_date",
       * hoy)`): en la semana en curso los días ya vividos NO se borran aunque
       * sigan en `planned`. Se registra como filtro para poder asertarlo.
       */
      gte(col: string, val: unknown) {
        filters.push({ col, op: "gte", val });
        return api;
      },
      in(col: string, vals: unknown[]) {
        filters.push({ col, op: "in", val: vals });
        return api;
      },
      /** `loadCatalogIndex`: `.not("variation_index","is",null).order("id").range(...)`. */
      not(_col: string, _op: string, _val: unknown) {
        void _col;
        void _op;
        void _val;
        return api;
      },
      order(_col: string) {
        void _col;
        return api;
      },
      range(_from: number, _to: number) {
        void _from;
        void _to;
        return api;
      },
      /** `fetchCicloDeRecuperacion` sobre `periodizations` (fail-soft). */
      async maybeSingle() {
        return { data: null, error: null };
      },
      delete() {
        isDelete = true;
        return api;
      },
      insert(values: unknown) {
        pendingInsert = values as Array<Record<string, unknown>>;
        return api;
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
  return { from: (t: string) => builder(t) };
}

// La puerta de entrenador (`requireCoach`, auditoría oct-2026 A3): aquí
// siempre un entrenador; la puerta tiene sus propios tests en lib/auth.test.ts.
vi.mock("@/lib/auth", () => ({
  requireCoach: vi.fn(async () => ({ id: "coach-1" })),
  getCurrentCoach: vi.fn(async () => ({ id: "coach-1" })),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => makeSupabase(fx)),
}));

/* -------------------------------------------------------------------------- */
/* Import under test                                                          */
/* -------------------------------------------------------------------------- */

import {
  duplicateMicrocycleAssignments,
  previewDuplicateWeeks,
} from "./actions";

/**
 * El resumen previo de UNA semana destino con «Progresar», en la forma que
 * tenía antes de que el diálogo pudiera pegar en varias: `data` es la
 * proyección de esa semana. El resumen multi-semana se prueba aparte
 * (lib/periodization/duplicar-semanas.test.ts).
 */
async function previewDuplicateWeekProgression(source: string, target: string) {
  const r = await previewDuplicateWeeks(source, [target], { progresar: true });
  if (!r.ok) return r;
  return { ok: true as const, data: r.data!.semanas[0]!.proyeccion! };
}

/* -------------------------------------------------------------------------- */
/* Tests                                                                       */
/* -------------------------------------------------------------------------- */

/**
 * RELOJ CONGELADO (2026-08-20). Desde que existe la guarda del pasado
 * (`isWeekLived`, plan-temporal-state.ts), duplicar sobre una semana ya vivida
 * se rechaza — así que estos tests, con sus fechas fijas de julio de 2026,
 * empezaron a fallar solos según pasaba el tiempo real. Congelar el reloj en
 * un lunes ANTERIOR a las dos semanas del fixture es lo que los vuelve
 * deterministas: sin esto el resultado depende del día en que se ejecuten.
 * 2026-07-01 es miércoles, anterior al 2026-07-06 de la semana origen.
 */
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-07-01T09:00:00"));
  fx = makeFixture();
  insertCallCount = 0;
  revalidatePathMock.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("duplicateMicrocycleAssignments", () => {
  it("copies assignments mapped by day-of-week to the target week and reports the count", async () => {
    const r = await duplicateMicrocycleAssignments(SOURCE_MC, TARGET_MC);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data?.copied).toBe(2);
    expect(fx.insertedRows).toHaveLength(2);
    // martes (offset 1 desde el lunes 2026-07-06) -> martes de la semana destino (2026-07-13 + 1)
    expect(fx.insertedRows[0]).toMatchObject({
      microcycle_id: TARGET_MC,
      scheduled_date: "2026-07-14",
      workout_id: 42,
      scheduled_time: "07:00",
      status: "planned",
      generated_status: null,
    });
    // sábado (offset 5) -> 2026-07-13 + 5 = 2026-07-18
    expect(fx.insertedRows[1]).toMatchObject({
      microcycle_id: TARGET_MC,
      scheduled_date: "2026-07-18",
      session_id: "session-1",
      custom_description: "Rodaje largo",
      override_warmup_session_id: "warmup-1",
      status: "planned",
    });
    expect(revalidatePathMock).toHaveBeenCalledWith(
      `/periodization/${PERIODIZATION_A}`,
      "page",
    );
  });

  it("does not carry over status/feedback from the source — every copy is born 'planned'", async () => {
    await duplicateMicrocycleAssignments(SOURCE_MC, TARGET_MC);
    for (const row of fx.insertedRows) {
      expect(row.status).toBe("planned");
      expect(row).not.toHaveProperty("athlete_feedback");
    }
  });

  it("replace=true deletes the target's PLANNED assignments before inserting", async () => {
    const r = await duplicateMicrocycleAssignments(SOURCE_MC, TARGET_MC, {
      replace: true,
    });
    expect(r.ok).toBe(true);
    // `minDate` es la guarda del pasado: con el reloj congelado en 2026-07-01
    // no recorta nada (la semana destino es entera futura), pero viaja siempre.
    expect(fx.deleteOps).toEqual([
      { microcycle_id: TARGET_MC, status: "planned", minDate: "2026-07-01" },
    ]);
    expect(fx.insertedRows).toHaveLength(2);
  });

  it("replace=false (default) does not delete anything in the target", async () => {
    await duplicateMicrocycleAssignments(SOURCE_MC, TARGET_MC);
    expect(fx.deleteOps).toHaveLength(0);
  });

  it("rejects when source and target are the same week (no-op, no DB calls)", async () => {
    const r = await duplicateMicrocycleAssignments(SOURCE_MC, SOURCE_MC);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toMatch(/semana destino distinta/i);
    expect(fx.insertedRows).toHaveLength(0);
  });

  it("ownership KO: source and target belong to different periodizations", async () => {
    fx.microcycles.set(TARGET_MC, {
      week_start: "2026-07-13",
      periodization_id: PERIODIZATION_B,
    });
    const r = await duplicateMicrocycleAssignments(SOURCE_MC, TARGET_MC);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toMatch(/misma periodización/i);
    expect(fx.insertedRows).toHaveLength(0);
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("ownership KO: target microcycle not found (e.g. hidden by RLS / wrong id)", async () => {
    fx.microcycles.delete(TARGET_MC);
    const r = await duplicateMicrocycleAssignments(SOURCE_MC, TARGET_MC);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toMatch(/no encontrada/i);
    expect(fx.insertedRows).toHaveLength(0);
  });

  it("DEFENSIVO: generated_status column missing (42703) — retries the insert without it and still succeeds", async () => {
    fx.insertErrors = [
      {
        code: "42703",
        message:
          'column "generated_status" of relation "workout_assignments" does not exist',
      },
    ];
    const r = await duplicateMicrocycleAssignments(SOURCE_MC, TARGET_MC);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data?.copied).toBe(2);
    expect(fx.insertedRows).toHaveLength(2);
    expect(fx.insertedRows[0]).not.toHaveProperty("generated_status");
    expect(revalidatePathMock).toHaveBeenCalled();
  });

  it("DEFENSIVO: also detects the missing column via the message text (no code)", async () => {
    fx.insertErrors = [
      {
        code: "XX000",
        message: "column workout_assignments.generated_status does not exist",
      },
    ];
    const r = await duplicateMicrocycleAssignments(SOURCE_MC, TARGET_MC);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(fx.insertedRows).toHaveLength(2);
  });

  it("a generic insert error surfaces a friendly message (no infinite retry)", async () => {
    fx.insertErrors = [{ code: "42501", message: "permission denied" }];
    const r = await duplicateMicrocycleAssignments(SOURCE_MC, TARGET_MC);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toBe("No hemos podido duplicar los entrenos.");
    expect(fx.insertedRows).toHaveLength(0);
  });

  it("an empty source week copies nothing, still succeeds, and skips the insert call entirely", async () => {
    fx.sourceAssignments = [];
    const r = await duplicateMicrocycleAssignments(SOURCE_MC, TARGET_MC);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data?.copied).toBe(0);
    expect(fx.insertedRows).toHaveLength(0);
    expect(revalidatePathMock).toHaveBeenCalledWith(
      `/periodization/${PERIODIZATION_A}`,
      "page",
    );
  });

  it("a fetch error on the microcycles lookup surfaces a friendly message", async () => {
    fx.microcyclesFetchError = { message: "timeout" };
    const r = await duplicateMicrocycleAssignments(SOURCE_MC, TARGET_MC);
    expect(r.ok).toBe(false);
  });

  it("a fetch error on the source assignments surfaces a friendly message", async () => {
    fx.assignmentsFetchError = { message: "timeout" };
    const r = await duplicateMicrocycleAssignments(SOURCE_MC, TARGET_MC);
    expect(r.ok).toBe(false);
  });
});

/**
 * GUARDA DEL PASADO en la action (2026-08-20). Una semana ya vivida es
 * historia, no plan. Antes de esto, `replace` borraba filtrando SÓLO por
 * `.eq("status","planned")` — que responde «¿lo hizo el atleta?», no «¿pasó la
 * semana?» — así que duplicar con reemplazo sobre una semana que el atleta ya
 * había vivido (y cuyas sesiones seguían en `planned` porque no las registró)
 * se la llevaba por delante. Ver `isWeekLived` en plan-temporal-state.ts.
 */
describe("duplicateMicrocycleAssignments — guarda del pasado", () => {
  it("RECHAZA duplicar sobre una semana que ya pasó entera", async () => {
    // El reloj está congelado en 2026-07-01; muevo el destino al pasado.
    fx.microcycles.set(TARGET_MC, {
      week_start: "2026-06-01",
      periodization_id: PERIODIZATION_A,
    });
    const r = await duplicateMicrocycleAssignments(SOURCE_MC, TARGET_MC);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toContain("ya pasó");
    // Y no ha escrito NADA: ni inserta ni borra.
    expect(fx.insertedRows).toHaveLength(0);
    expect(fx.deleteOps).toHaveLength(0);
  });

  it("el borrado de replace NO toca los días ya vividos de la semana en curso", async () => {
    vi.setSystemTime(new Date("2026-07-15T09:00:00")); // miércoles de la semana destino
    await duplicateMicrocycleAssignments(SOURCE_MC, TARGET_MC, {
      replace: true,
    });
    expect(fx.deleteOps).toHaveLength(1);
    // Las dos preguntas, no una: `status` Y la fecha.
    expect(fx.deleteOps[0]).toEqual({
      microcycle_id: TARGET_MC,
      status: "planned",
      minDate: "2026-07-15",
    });
  });

  it("en la semana EN CURSO sólo se pegan los días que aún no han pasado", async () => {
    vi.setSystemTime(new Date("2026-07-15T09:00:00")); // miércoles
    const r = await duplicateMicrocycleAssignments(SOURCE_MC, TARGET_MC);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // El martes (2026-07-14) ya pasó y se descarta; el sábado (2026-07-18) entra.
    expect(fx.insertedRows.map((row) => row.scheduled_date)).toEqual([
      "2026-07-18",
    ]);
    expect(r.data?.copied).toBe(1);
  });
});

/* ========================================================================== */
/* LOS DOS BUGS VIVOS + "Duplicar y progresar"                                */
/* docs/specs/semana-base-progresiones/propuesta.md §4 y §7.1                  */
/* ========================================================================== */

/** Un martes con la sesión de gimnasio del peldaño 1 de `STRENGTH_LADDER`. */
const FILA_DE_FUERZA: AssignmentSeed = {
  id: "src-fuerza",
  scheduled_date: "2026-07-07",
  scheduled_time: null,
  workout_id: null,
  session_id: null,
  custom_description: "3 x 8 (20) ~65% 1RM. R:1m30",
  override_warmup_session_id: null,
  override_cooldown_session_id: null,
};

const ITEMS_DE_FUERZA = [
  {
    assignment_id: "src-fuerza",
    exercise_id: 1,
    ord: 1,
    sets: 3,
    reps: 8,
    duration_s: null,
    pct_1rm: 65,
    rest_s: 90,
    principal: true,
    note: "sentadilla",
  },
  {
    assignment_id: "src-fuerza",
    exercise_id: 2,
    ord: 2,
    sets: 3,
    reps: 12,
    duration_s: null,
    pct_1rm: 60,
    rest_s: 60,
    principal: false,
    note: null,
  },
];

/** Un jueves con el peldaño 2 de una escalera Z4 de 5 peldaños. */
const FILA_DE_CATALOGO: AssignmentSeed = {
  id: "src-catalogo",
  scheduled_date: "2026-07-09",
  scheduled_time: null,
  workout_id: 1002,
  session_id: null,
  custom_description: null,
  override_warmup_session_id: null,
  override_cooldown_session_id: null,
};

/** Escalera Z4 medida, en el shape crudo que lee `loadCatalogIndex`. */
const CATALOGO = [1, 2, 3, 4, 5].map((v) => ({
  id: 1000 + v,
  variation_index: v,
  // Suyos: la progresión automática solo recorre los peldaños del entrenador.
  source: "coach_authored",
  hardness: 0.3 + v * 0.08,
  workout_blocks: {
    discipline_id: 2,
    zone_id: 4,
    objective_id: 1,
    level_id: 7,
    estimated_tss: 70,
    family_id: "fam-a",
    hardness_span: 0.4,
    progression_semantics: null,
  },
}));

/** Filas insertadas en una tabla concreta. */
function insertadoEn(table: string): Array<Record<string, unknown>> {
  return fx.insertsByTable.filter((i) => i.table === table).flatMap((i) => i.rows);
}

/**
 * BUG 1 — LA FUERZA PERDIDA. `duplicateMicrocycleAssignments` no mencionaba
 * `strength_session_items` en ninguna línea: la semana duplicada nacía con el
 * título de dosis correcto y CERO ejercicios, porque la FK es dura a
 * `workout_assignments.id` (el id VIEJO, que el duplicado nunca pedía de
 * vuelta). `clonePeriodizationToAthlete` ya los recolgaba —con el comentario
 * "segunda/tercera pérdida silenciosa"—; el duplicado no.
 */
describe("duplicateMicrocycleAssignments — los ejercicios de fuerza viajan", () => {
  it("recuelga los strength_session_items en la fila NUEVA (antes se perdían enteros)", async () => {
    fx.sourceAssignments = [FILA_DE_FUERZA];
    fx.strengthItems = ITEMS_DE_FUERZA;

    const r = await duplicateMicrocycleAssignments(SOURCE_MC, TARGET_MC);

    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data?.copied).toBe(1);
    expect(r.data?.ejerciciosDeFuerza).toBe(2);

    const items = insertadoEn("strength_session_items");
    expect(items).toHaveLength(2);
    // Cuelgan del id NUEVO, nunca del viejo.
    expect(items.every((i) => String(i.assignment_id).startsWith("nuevo-"))).toBe(true);
    expect(items.map((i) => i.exercise_id).sort()).toEqual([1, 2]);
    // Sin progresar, la dosis es la SUYA byte a byte, nota incluida.
    expect(items.find((i) => i.principal)).toMatchObject({
      sets: 3,
      reps: 8,
      pct_1rm: 65,
      note: "sentadilla",
    });
  });

  it("una semana sin fuerza no escribe nada en strength_session_items", async () => {
    fx.sourceAssignments = [FILA_DE_CATALOGO];

    const r = await duplicateMicrocycleAssignments(SOURCE_MC, TARGET_MC);

    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data?.ejerciciosDeFuerza).toBe(0);
    expect(insertadoEn("strength_session_items")).toHaveLength(0);
  });
});

/**
 * BUG 2 — LA DOSIS CONGELADA. Duplicar la semana 1 sobre la semana 3 entregaba
 * `3×8 @65 %` donde la escalera de fuerza pedía `4×5 @80 %`, y ahí se quedaba
 * PARA SIEMPRE: `assignStrengthSessions` nunca reescribe un (microciclo, día)
 * que ya tiene título de dosis (su paso 6, `alreadyPlaced`) y no borra nada en
 * toda la función.
 *
 * OJO — la causa NO era `is_manual_override` (ver el test de más abajo): el
 * propio motor escribe sus filas de fuerza con `is_manual_override: true`. Lo
 * que la arregla es RE-DERIVAR la dosis, no quitar la marca.
 */
describe("duplicateMicrocycleAssignments — la dosis de fuerza deja de congelarse", () => {
  // Desde 2026-10-18 la escalera tiene 4 peldaños (3x8 → 4x8 → 4x6 → 4x5, su
  // corpus 2024-26): la semana 3 es el 4x6 @75%, que él manda en circuito.
  it("con `progresar`, la semana 3 del bloque recibe 4x6 @75% y no el 3x8 @65% de la semana 1", async () => {
    fx.sourceAssignments = [FILA_DE_FUERZA];
    fx.strengthItems = ITEMS_DE_FUERZA;
    fx.catalog = CATALOGO;

    const r = await duplicateMicrocycleAssignments(SOURCE_MC, THIRD_MC, {
      progresar: true,
    });
    expect(r.ok).toBe(true);

    // El TÍTULO es la dosis en su sistema: es lo que el atleta lee.
    const asigs = insertadoEn("workout_assignments");
    expect(asigs[0]!.custom_description).toBe('4 x 6 (12) ~75% 1RM. R:25"/3m00');

    // Los EJERCICIOS son suyos; lo que sube es la dosis del PRINCIPAL, que es
    // el único que toma la escalera (`buildStrengthSession`).
    const items = insertadoEn("strength_session_items");
    expect(items.find((i) => i.principal)).toMatchObject({
      sets: 4,
      reps: 6,
      pct_1rm: 75,
      rest_s: 120,
      exercise_id: 1,
      note: "sentadilla",
    });
    // El accesorio NO se toca: su dosis no sale de la escalera.
    expect(items.find((i) => !i.principal)).toMatchObject({
      sets: 3,
      reps: 12,
      pct_1rm: 60,
    });
  });

  it("SIN `progresar`, duplicar sigue siendo COPIAR: la dosis no se toca", async () => {
    fx.sourceAssignments = [FILA_DE_FUERZA];
    fx.strengthItems = ITEMS_DE_FUERZA;

    await duplicateMicrocycleAssignments(SOURCE_MC, THIRD_MC);

    expect(insertadoEn("workout_assignments")[0]!.custom_description).toBe(
      "3 x 8 (20) ~65% 1RM. R:1m30",
    );
  });
});

/**
 * EL INTERRUPTOR. La aritmética pura del 3+1 vive en
 * `lib/periodization/proyectar-semana.test.ts`; lo que se prueba aquí es el
 * CABLEADO: que la action lee de verdad `microcycles.microcycle_type` y la
 * posición de la semana, y se los pasa a la escalera que ya está en producción.
 */
describe("duplicateMicrocycleAssignments — el interruptor de progresar", () => {
  it("con `progresar`, el entreno de catálogo AVANZA de peldaño", async () => {
    fx.sourceAssignments = [FILA_DE_CATALOGO];
    fx.catalog = CATALOGO;

    const r = await duplicateMicrocycleAssignments(SOURCE_MC, THIRD_MC, {
      progresar: true,
    });

    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data?.progresados).toBe(1);

    const asigs = insertadoEn("workout_assignments");
    expect(Number(asigs[0]!.workout_id)).toBeGreaterThan(1002);
    // Todo lo demás del duplicado sigue siendo suyo: el día no se mueve.
    expect(asigs[0]!.scheduled_date).toBe("2026-07-23"); // jueves de la semana 3
  });

  it("SIN el interruptor el workout_id viaja tal cual — nada cambia para quien no lo pida", async () => {
    fx.sourceAssignments = [FILA_DE_CATALOGO];
    fx.catalog = CATALOGO;

    const r = await duplicateMicrocycleAssignments(SOURCE_MC, THIRD_MC);

    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data?.progresados).toBe(0);
    expect(insertadoEn("workout_assignments")[0]!.workout_id).toBe(1002);
  });

  it("proyectar sobre una semana REC entrega un peldaño MÁS BAJO, nunca el mismo", async () => {
    fx.sourceAssignments = [FILA_DE_CATALOGO];
    fx.catalog = CATALOGO;

    const r = await duplicateMicrocycleAssignments(SOURCE_MC, DELOAD_MC, {
      progresar: true,
    });

    expect(r.ok).toBe(true);
    expect(Number(insertadoEn("workout_assignments")[0]!.workout_id)).toBeLessThan(1002);
  });

  it("si el catálogo no se puede leer NO se duplica a ciegas: se falla y se dice", async () => {
    // Catálogo vacío = no hay escalera que recorrer. El coach pidió progresar;
    // entregarle una copia idéntica en silencio sería mentirle.
    fx.sourceAssignments = [FILA_DE_CATALOGO];
    fx.catalog = [];

    const r = await duplicateMicrocycleAssignments(SOURCE_MC, THIRD_MC, {
      progresar: true,
    });

    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toMatch(/escalera del catálogo/i);
    expect(insertadoEn("workout_assignments")).toHaveLength(0);
  });

  /**
   * LA MARCA DE AUTORÍA SE CONSERVA — y NO es un descuido.
   *
   * Su razón está escrita en dos sitios: en esta misma action (§
   * "generated_status") y en la REGLA NO NEGOCIABLE del docblock de
   * `isEngineSeededAssignment` (assign-catalog-workouts.ts), que dice que
   * borrar algo que el coach «movió, aceptó, DUPLICÓ o clonó DESTRUYE su
   * trabajo» y nombra `buildDuplicatedAssignmentRows` en su inventario de
   * escritores que marcan `true`.
   *
   * Y quitarla no habría arreglado nada: la dosis de fuerza no se congelaba por
   * el override —el propio motor escribe la fuerza con
   * `is_manual_override: true`— sino por la idempotencia de
   * `assignStrengthSessions`. Lo único que habría conseguido es dejar que
   * "Regenerar" borre semanas que el coach duplicó.
   */
  it("las filas duplicadas conservan is_manual_override=true (autoría del coach, con razón escrita)", async () => {
    fx.sourceAssignments = [FILA_DE_CATALOGO, FILA_DE_FUERZA];
    fx.catalog = CATALOGO;

    await duplicateMicrocycleAssignments(SOURCE_MC, THIRD_MC, { progresar: true });

    const asigs = insertadoEn("workout_assignments");
    expect(asigs).toHaveLength(2);
    expect(asigs.every((a) => a.is_manual_override === true)).toBe(true);
    expect(asigs.every((a) => a.generated_status === null)).toBe(true);
  });
});

/**
 * EL RESUMEN PREVIO — lo que el coach ve ANTES de aceptar. Sin esto no se
 * entrega: 138 de las 361 casillas-nivel con familia tienen UN SOLO peldaño, y
 * descubrirlo DESPUÉS de escribir es la avería de siempre en esta casa.
 */
describe("previewDuplicateWeekProgression — qué va a pasar, sin escribir nada", () => {
  it("dice, sesión a sesión, qué peldaño se escribe y por qué", async () => {
    fx.sourceAssignments = [
      FILA_DE_CATALOGO,
      // Z2 con un solo peldaño: plana POR DISEÑO, no por carencia.
      { ...FILA_DE_FUERZA, id: "src-z2", workout_id: 2001, custom_description: null },
      FILA_DE_FUERZA,
    ];
    fx.catalog = [
      ...CATALOGO,
      {
        id: 2001,
        variation_index: 1,
        hardness: 0.1,
        workout_blocks: {
          discipline_id: 2,
          zone_id: 2,
          objective_id: 1,
          level_id: 7,
          estimated_tss: 40,
          family_id: "fam-z2",
          hardness_span: 0,
          progression_semantics: null,
        },
      },
    ];

    const r = await previewDuplicateWeekProgression(SOURCE_MC, THIRD_MC);

    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // Semana 3 del bloque = 2 pasos desde la base: p2 → p4, por SU orden.
    expect(r.data!.lineas.map((l) => [l.sourceId, l.motivo, l.workoutId])).toEqual([
      ["src-catalogo", "sube", 1004],
      ["src-z2", "repite_por_diseno", 2001],
      ["src-fuerza", "no_es_de_catalogo", null],
    ]);
    // La fuerza enseña la dosis que se va a ESCRIBIR, no la de la semana base.
    expect(r.data!.lineas[2]!.titulo).toBe('4 x 6 (12) ~75% 1RM. R:25"/3m00');
    expect(r.data!.semanaDelBloque).toBe(3);
    expect(r.data!.semanasDeCarga).toBe(3);
    expect(r.data!.esDescarga).toBe(false);

    // Y NO ha escrito nada.
    expect(fx.insertsByTable).toHaveLength(0);
    expect(fx.deleteOps).toHaveLength(0);
  });

  it("una semana destino ya vivida se rechaza en el resumen, no al escribir", async () => {
    vi.setSystemTime(new Date("2026-08-01T09:00:00")); // julio entero ya pasó
    const r = await previewDuplicateWeekProgression(SOURCE_MC, THIRD_MC);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toMatch(/ya pasó/);
  });
});

/* ========================================================================== */
/* LOS FALLOS DEL RECORRIDO ADVERSARIO                                        */
/* ========================================================================== */

/**
 * FALLO 1 — «DUPLICAR Y PROGRESAR» BORRABA EL GIMNASIO DE LA SEMANA ENTERA,
 * EN SILENCIO.
 *
 * `redosificarFuerza` escribía la dosis del peldaño sobre CUALQUIER fila
 * marcada `principal` y nunca limpiaba `duration_s`. Con un principal de
 * régimen `tiempo` (Plancha frontal, Plancha lateral, Pallof press) la fila
 * salía con `reps` Y `duration_s` y violaba
 * `strength_item_reps_xor_duration`. Como el INSERT de los ejercicios es UN
 * SOLO LOTE, se caía ENTERO: la semana destino nacía con el título de dosis
 * correcto y CERO ejercicios, **incluidas las sesiones sanas**. Y el camino es
 * NO FATAL a propósito, así que el toast seguía diciendo "N entrenos copiados"
 * sin una palabra del gimnasio.
 *
 * Medido por el tester: origen con Remo 5×3@92%, Sentadilla goblet 2×15@50% y
 * Plancha frontal 3×45"; con el interruptor APAGADO llegan las tres filas, con
 * ENCENDIDO no llega ninguna.
 */
describe("duplicateMicrocycleAssignments — un principal de TIEMPO no puede vaciar la semana", () => {
  /** El martes: sesión de gimnasio con la plancha marcada PRINCIPAL. */
  const FILA_CON_PLANCHA: AssignmentSeed = {
    id: "src-plancha",
    scheduled_date: "2026-07-07",
    scheduled_time: null,
    workout_id: null,
    session_id: null,
    custom_description: "3 x 8 (20) ~65% 1RM. R:1m30",
    override_warmup_session_id: null,
    override_cooldown_session_id: null,
  };

  /** El jueves: otra sesión de gimnasio, esta SANA. */
  const FILA_SANA: AssignmentSeed = {
    ...FILA_CON_PLANCHA,
    id: "src-sana",
    scheduled_date: "2026-07-09",
  };

  const ITEMS = [
    {
      assignment_id: "src-plancha",
      exercise_id: 30, // régimen `tiempo`
      ord: 1,
      sets: 3,
      reps: null,
      duration_s: 45,
      pct_1rm: null,
      rest_s: 60,
      principal: true,
      note: "plancha frontal",
    },
    {
      assignment_id: "src-sana",
      exercise_id: 1, // régimen `carga`
      ord: 1,
      sets: 3,
      reps: 8,
      duration_s: null,
      pct_1rm: 65,
      rest_s: 90,
      principal: true,
      note: "sentadilla",
    },
  ];

  it("la semana destino NO se queda sin gimnasio: llegan las dos sesiones", async () => {
    fx.sourceAssignments = [FILA_CON_PLANCHA, FILA_SANA];
    fx.strengthItems = ITEMS;
    fx.catalog = CATALOGO;

    const r = await duplicateMicrocycleAssignments(SOURCE_MC, THIRD_MC, {
      progresar: true,
    });

    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // Antes del arreglo: 0. El lote entero se caía por UNA fila mala.
    expect(r.data?.ejerciciosDeFuerza).toBe(2);
    expect(insertadoEn("strength_session_items")).toHaveLength(2);
  });

  it("la plancha conserva sus segundos y NO recibe repeticiones ni %1RM", async () => {
    fx.sourceAssignments = [FILA_CON_PLANCHA, FILA_SANA];
    fx.strengthItems = ITEMS;
    fx.catalog = CATALOGO;

    await duplicateMicrocycleAssignments(SOURCE_MC, THIRD_MC, { progresar: true });

    const items = insertadoEn("strength_session_items");
    const plancha = items.find((i) => i.exercise_id === 30)!;
    expect(plancha).toMatchObject({
      sets: 3,
      reps: null,
      duration_s: 45,
      pct_1rm: null,
      rest_s: 60,
      note: "plancha frontal",
    });
  });

  it("y la sesión SANA sí progresa: el arreglo no apaga la escalera", async () => {
    fx.sourceAssignments = [FILA_CON_PLANCHA, FILA_SANA];
    fx.strengthItems = ITEMS;
    fx.catalog = CATALOGO;

    await duplicateMicrocycleAssignments(SOURCE_MC, THIRD_MC, { progresar: true });

    const sentadilla = insertadoEn("strength_session_items").find(
      (i) => i.exercise_id === 1,
    )!;
    expect(sentadilla).toMatchObject({ sets: 4, reps: 6, pct_1rm: 75, rest_s: 120 });
  });
});

/**
 * FALLO 5 (el añadido) — EL PORTERO DEL TÍTULO Y EL DE LOS ÍTEMS ERAN DISTINTOS.
 *
 * El TÍTULO solo se re-derivaba si pasaba `isStrengthDoseTitle`, pero la
 * re-dosificación de los ÍTEMS no comprobaba nada: se aplicaba a cualquier
 * asignación con `strength_session_items`. Una sesión con título propio del
 * entrenador conservaba su título y veía cambiada la dosis por debajo — dos
 * criterios distintos para la misma decisión, y el coach leyendo un título que
 * ya no describe lo que hay dentro.
 */
describe("duplicateMicrocycleAssignments — la dosis solo se re-deriva donde el TÍTULO dice que es nuestra", () => {
  const FILA_TITULO_SUYO: AssignmentSeed = {
    id: "src-suya",
    scheduled_date: "2026-07-07",
    scheduled_time: null,
    workout_id: null,
    session_id: null,
    custom_description: "Fuerza específica de pretemporada — ojo a la técnica",
    override_warmup_session_id: null,
    override_cooldown_session_id: null,
  };

  const ITEMS_SUYOS = [
    {
      assignment_id: "src-suya",
      exercise_id: 1,
      ord: 1,
      sets: 5,
      reps: 3,
      duration_s: null,
      pct_1rm: 92,
      rest_s: 240,
      principal: true,
      note: "remo",
    },
  ];

  it("una sesión con título SUYO conserva título Y dosis", async () => {
    fx.sourceAssignments = [FILA_TITULO_SUYO];
    fx.strengthItems = ITEMS_SUYOS;
    fx.catalog = CATALOGO;

    const r = await duplicateMicrocycleAssignments(SOURCE_MC, THIRD_MC, {
      progresar: true,
    });
    expect(r.ok).toBe(true);

    // El título ya se respetaba.
    expect(insertadoEn("workout_assignments")[0]!.custom_description).toBe(
      "Fuerza específica de pretemporada — ojo a la técnica",
    );
    // Y ahora la dosis también: sus 5×3 @92% R:4m siguen siendo suyos.
    expect(insertadoEn("strength_session_items")[0]).toMatchObject({
      sets: 5,
      reps: 3,
      pct_1rm: 92,
      rest_s: 240,
    });
  });
});

/**
 * DIVERGENCIA RESUMEN ↔ ESCRITURA. El resumen filtraba por `minDate` ANTES de
 * proyectar y la escritura proyectaba TODAS y filtraba DESPUÉS; y la semilla de
 * la proyección es POSICIONAL (`weekInBlock + i*37`). Dos conjuntos distintos
 * con una semilla posicional son dos peldaños distintos: hoy es lunes y
 * `minDate` no recorta, pero cualquier otro día de la semana en curso el
 * resumen podía prometer un peldaño y escribirse otro sin que nada fallara.
 */
describe("previewDuplicateWeekProgression ↔ duplicateMicrocycleAssignments — lo prometido es lo escrito", () => {
  /**
   * Tres entrenos de catálogo, el primero en LUNES: pegando sobre la semana EN
   * CURSO un miércoles, el lunes se cae — y con él se desplazaba el índice de
   * todos los demás en una de las dos pasadas y no en la otra.
   */
  const TRES: AssignmentSeed[] = [
    { ...FILA_DE_CATALOGO, id: "src-lun", scheduled_date: "2026-07-06", workout_id: 1002 },
    { ...FILA_DE_CATALOGO, id: "src-mie", scheduled_date: "2026-07-08", workout_id: 1002 },
    { ...FILA_DE_CATALOGO, id: "src-vie", scheduled_date: "2026-07-10", workout_id: 1002 },
  ];

  it("en la semana EN CURSO, el peldaño prometido es el que se escribe", async () => {
    // Miércoles de la semana destino: el lunes ya pasó y no se copia.
    vi.setSystemTime(new Date("2026-07-15T09:00:00"));
    fx.sourceAssignments = TRES;
    fx.catalog = CATALOGO;

    const previo = await previewDuplicateWeekProgression(SOURCE_MC, TARGET_MC);
    expect(previo.ok).toBe(true);
    if (!previo.ok) return;
    const prometidos = previo.data!.lineas.map(
      (l) => CATALOGO.findIndex((c) => c.id === l.workoutId) + 1,
    );

    const r = await duplicateMicrocycleAssignments(SOURCE_MC, TARGET_MC, {
      progresar: true,
    });
    expect(r.ok).toBe(true);

    const escritos = insertadoEn("workout_assignments").map((a) =>
      CATALOGO.findIndex((c) => c.id === a.workout_id) + 1,
    );
    expect(prometidos).toHaveLength(2); // el lunes no entra en ninguna de las dos
    expect(escritos).toEqual(prometidos);
  });
});
