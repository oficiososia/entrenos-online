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

import { describe, it, expect, vi, beforeEach } from "vitest";

const PERIODIZATION_A = "33333333-3333-4333-8333-333333333333";
const PERIODIZATION_B = "99999999-9999-4999-8999-999999999999";
const SOURCE_MC = "11111111-1111-4111-8111-111111111111";
const TARGET_MC = "22222222-2222-4222-8222-222222222222";

/* -------------------------------------------------------------------------- */
/* Mocks                                                                       */
/* -------------------------------------------------------------------------- */

const revalidatePathMock = vi.fn();
vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => revalidatePathMock(...args),
}));

interface AssignmentSeed {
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
  microcycles: Map<string, { week_start: string; periodization_id: string | null }>;
  sourceAssignments: AssignmentSeed[];
  insertedRows: Array<Record<string, unknown>>;
  deleteOps: Array<{ microcycle_id: unknown; status: unknown }>;
  /** Error devuelto por CADA llamada sucesiva a `.insert()` (índice 0 = primer intento, 1 = reintento…); ausente/null = éxito. */
  insertErrors: Array<PgErrorLike | null>;
  deleteError: PgErrorLike | null;
  microcyclesFetchError: PgErrorLike | null;
  assignmentsFetchError: PgErrorLike | null;
}

function makeFixture(): Fx {
  return {
    microcycles: new Map([
      [SOURCE_MC, { week_start: "2026-07-06", periodization_id: PERIODIZATION_A }],
      [TARGET_MC, { week_start: "2026-07-13", periodization_id: PERIODIZATION_A }],
    ]),
    sourceAssignments: [
      {
        scheduled_date: "2026-07-07", // martes
        scheduled_time: "07:00",
        workout_id: 42,
        session_id: null,
        custom_description: null,
        override_warmup_session_id: null,
        override_cooldown_session_id: null,
      },
      {
        scheduled_date: "2026-07-11", // sábado
        scheduled_time: null,
        workout_id: null,
        session_id: "session-1",
        custom_description: "Rodaje largo",
        override_warmup_session_id: "warmup-1",
        override_cooldown_session_id: null,
      },
    ],
    insertedRows: [],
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
    const filters: Array<{ col: string; op: "eq" | "in"; val: unknown }> = [];
    let pendingInsert: Array<Record<string, unknown>> | null = null;
    let isDelete = false;

    function readRows(): Array<Record<string, unknown>> {
      if (table === "microcycles") {
        return [...fixture.microcycles.entries()].map(([id, m]) => ({
          id,
          week_start: m.week_start,
          mesocycles: m.periodization_id ? { periodization_id: m.periodization_id } : null,
        }));
      }
      if (table === "workout_assignments") {
        // Solo se hace SELECT sobre workout_assignments para la semana ORIGEN.
        return fixture.sourceAssignments.map((a) => ({ ...a, microcycle_id: SOURCE_MC }));
      }
      return [];
    }

    function applyFilters(rowsIn: Array<Record<string, unknown>>) {
      let out = rowsIn;
      for (const f of filters) {
        out =
          f.op === "in"
            ? out.filter((r) => (f.val as unknown[]).includes(r[f.col]))
            : out.filter((r) => r[f.col] === f.val);
      }
      return out;
    }

    async function exec(): Promise<{ data: unknown; error: unknown }> {
      if (pendingInsert !== null) {
        const idx = insertCallCount++;
        const err = fixture.insertErrors[idx] ?? null;
        if (!err) fixture.insertedRows.push(...pendingInsert);
        return { data: err ? null : [], error: err };
      }
      if (isDelete) {
        if (fixture.deleteError) return { data: null, error: fixture.deleteError };
        const eqFilters = Object.fromEntries(filters.map((f) => [f.col, f.val]));
        fixture.deleteOps.push({
          microcycle_id: eqFilters.microcycle_id,
          status: eqFilters.status,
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
      in(col: string, vals: unknown[]) {
        filters.push({ col, op: "in", val: vals });
        return api;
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

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => makeSupabase(fx)),
}));

/* -------------------------------------------------------------------------- */
/* Import under test                                                          */
/* -------------------------------------------------------------------------- */

import { duplicateMicrocycleAssignments } from "./actions";

/* -------------------------------------------------------------------------- */
/* Tests                                                                       */
/* -------------------------------------------------------------------------- */

beforeEach(() => {
  fx = makeFixture();
  insertCallCount = 0;
  revalidatePathMock.mockClear();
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
    const r = await duplicateMicrocycleAssignments(SOURCE_MC, TARGET_MC, { replace: true });
    expect(r.ok).toBe(true);
    expect(fx.deleteOps).toEqual([{ microcycle_id: TARGET_MC, status: "planned" }]);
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
    fx.microcycles.set(TARGET_MC, { week_start: "2026-07-13", periodization_id: PERIODIZATION_B });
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
    fx.insertErrors = [{ code: "42703", message: 'column "generated_status" of relation "workout_assignments" does not exist' }];
    const r = await duplicateMicrocycleAssignments(SOURCE_MC, TARGET_MC);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data?.copied).toBe(2);
    expect(fx.insertedRows).toHaveLength(2);
    expect(fx.insertedRows[0]).not.toHaveProperty("generated_status");
    expect(revalidatePathMock).toHaveBeenCalled();
  });

  it("DEFENSIVO: also detects the missing column via the message text (no code)", async () => {
    fx.insertErrors = [{ code: "XX000", message: "column workout_assignments.generated_status does not exist" }];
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
