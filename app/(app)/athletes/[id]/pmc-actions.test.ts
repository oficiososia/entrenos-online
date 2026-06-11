/**
 * Tests para los server actions de PMC (`pmc-actions.ts`).
 *
 * Mockeamos:
 *  - `@/lib/auth` → requireUser siempre devuelve user-coach-1
 *  - `next/cache` → revalidatePath no-op
 *  - `@/lib/supabase/server` → fake fluent client con fixture mutable
 *
 * Total: 12 tests.
 */

import { describe, it, expect, vi, beforeEach } from "vitest"

/* -------------------------------------------------------------------------- */
/* Mocks                                                                       */
/* -------------------------------------------------------------------------- */

const requireUserMock = vi.fn(async () => ({ id: "user-coach-1" }))
vi.mock("@/lib/auth", () => ({
  requireUser: () => requireUserMock(),
}))

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}))

const COACH_ID = "user-coach-1"
// UUIDs RFC4122-compliant (v4: tercer grupo "4xxx", cuarto grupo "8|9|a|bxxx").
const ATHLETE_OK = "11111111-1111-4111-8111-111111111111"
const ATHLETE_OTHER = "22222222-2222-4222-8222-222222222222"
const ATHLETE_NONE = "33333333-3333-4333-8333-333333333333"
const ASSIGN_OK_1 = "aaaaaaaa-1111-4111-8111-111111111111"
const ASSIGN_OK_2 = "aaaaaaaa-2222-4222-8222-222222222222"
const ASSIGN_OK_3 = "aaaaaaaa-3333-4333-8333-333333333333"
const ASSIGN_OTHER = "bbbbbbbb-4444-4444-8444-444444444444"
const ASSIGN_NONE = "cccccccc-5555-4555-8555-555555555555"

let fixture: Fixture = emptyFixture()

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => makeSupabase(fixture)),
}))

/* -------------------------------------------------------------------------- */
/* Import under test (después de los mocks)                                    */
/* -------------------------------------------------------------------------- */

import {
  fetchPmcRange,
  recomputePmc,
  upsertActualTss,
} from "./pmc-actions"

/* -------------------------------------------------------------------------- */
/* Fixture types                                                               */
/* -------------------------------------------------------------------------- */

interface AthleteRow {
  id: string
  coach_id: string
}

interface AssignmentRow {
  id: string
  scheduled_date: string
  actual_tss: number | null
  completed_at: string | null
  /** Embedded shape esperado por las queries de las actions. */
  workouts: {
    block_id: number
    workout_blocks: { discipline_id: number }
  } | null
  microcycles: {
    mesocycles: {
      periodizations: { athlete_id: string }
    }
  } | null
}

interface HistoryRow {
  athlete_id: string
  snapshot_date: string
  discipline_id: number | null
  daily_tss: number
  ctl: number
  atl: number
  tsb: number
  ramp_rate_7d: number | null
  source: string
}

interface Fixture {
  athletes: AthleteRow[]
  assignments: AssignmentRow[]
  history: HistoryRow[]
  upserts: HistoryRow[]
  updates: Array<{
    table: string
    id: string
    values: Record<string, unknown>
  }>
}

function emptyFixture(): Fixture {
  return {
    athletes: [
      { id: ATHLETE_OK, coach_id: COACH_ID },
      { id: ATHLETE_OTHER, coach_id: "user-other-coach" },
    ],
    assignments: [],
    history: [],
    upserts: [],
    updates: [],
  }
}

/* -------------------------------------------------------------------------- */
/* Fake Supabase fluent client                                                 */
/* -------------------------------------------------------------------------- */

function makeSupabase(fx: Fixture) {
  function builder(table: string) {
    interface Filter {
      kind: "eq" | "neq" | "gte" | "lte" | "notNull"
      col: string
      val?: unknown
    }
    const filters: Filter[] = []
    let pendingUpsert: unknown = null
    let pendingUpdate: Record<string, unknown> | null = null
    let isUpdate = false
    let singleMode: "maybe" | null = null

    function readRows(): Record<string, unknown>[] {
      if (table === "athletes")
        return fx.athletes as unknown as Record<string, unknown>[]
      if (table === "workout_assignments")
        return fx.assignments as unknown as Record<string, unknown>[]
      if (table === "athlete_performance_history")
        return fx.history as unknown as Record<string, unknown>[]
      return []
    }

    function applyFilters(
      rows: Record<string, unknown>[],
    ): Record<string, unknown>[] {
      let out = rows
      for (const f of filters) {
        if (f.kind === "eq") {
          out = out.filter((r) => r[f.col] === f.val)
        } else if (f.kind === "neq") {
          out = out.filter((r) => r[f.col] !== f.val)
        } else if (f.kind === "gte") {
          out = out.filter(
            (r) => (r[f.col] as string) >= (f.val as string),
          )
        } else if (f.kind === "lte") {
          out = out.filter(
            (r) => (r[f.col] as string) <= (f.val as string),
          )
        } else if (f.kind === "notNull") {
          out = out.filter(
            (r) => r[f.col] !== null && r[f.col] !== undefined,
          )
        }
      }
      return out
    }

    const exec = async () => {
      // UPSERT path
      if (pendingUpsert !== null) {
        const arr = Array.isArray(pendingUpsert)
          ? pendingUpsert
          : [pendingUpsert]
        for (const v of arr as HistoryRow[]) {
          // Simula UPSERT con conflict on (athlete_id, snapshot_date, discipline_id)
          const existingIdx = fx.history.findIndex(
            (h) =>
              h.athlete_id === v.athlete_id &&
              h.snapshot_date === v.snapshot_date &&
              h.discipline_id === v.discipline_id,
          )
          if (existingIdx >= 0) {
            fx.history[existingIdx] = v
          } else {
            fx.history.push(v)
          }
          fx.upserts.push(v)
        }
        return { data: null, error: null }
      }

      // UPDATE path
      if (isUpdate && pendingUpdate !== null) {
        const rows = applyFilters(readRows())
        for (const r of rows) {
          // Solo asignments soportan update por id.
          const id = r.id as string
          fx.updates.push({ table, id, values: { ...pendingUpdate } })
          // Aplica también al fixture en memoria.
          if (table === "workout_assignments") {
            const idx = fx.assignments.findIndex((a) => a.id === id)
            if (idx >= 0) {
              fx.assignments[idx] = {
                ...fx.assignments[idx],
                ...(pendingUpdate as Partial<AssignmentRow>),
              }
            }
          }
        }
        return { data: null, error: null }
      }

      // SELECT path
      const rows = applyFilters(readRows())
      if (singleMode === "maybe") {
        return { data: rows[0] ?? null, error: null }
      }
      return { data: rows, error: null }
    }

    const api = {
      select(_cols: string) {
        void _cols
        return api
      },
      eq(col: string, val: unknown) {
        filters.push({ kind: "eq", col, val })
        return api
      },
      neq(col: string, val: unknown) {
        filters.push({ kind: "neq", col, val })
        return api
      },
      gte(col: string, val: unknown) {
        filters.push({ kind: "gte", col, val })
        return api
      },
      lte(col: string, val: unknown) {
        filters.push({ kind: "lte", col, val })
        return api
      },
      not(col: string, op: string, _val: unknown) {
        // Soportamos `.not(col, "is", null)` → notNull.
        void op
        void _val
        filters.push({ kind: "notNull", col })
        return api
      },
      order(_col: string, _opts?: unknown) {
        void _col
        void _opts
        return api
      },
      maybeSingle() {
        singleMode = "maybe"
        return exec()
      },
      upsert(values: unknown, _opts?: unknown) {
        void _opts
        pendingUpsert = values
        return exec()
      },
      update(values: Record<string, unknown>) {
        isUpdate = true
        pendingUpdate = values
        return api
      },
      then(
        onFulfilled?: (v: { data: unknown; error: unknown }) => unknown,
        onRejected?: (e: unknown) => unknown,
      ) {
        return Promise.resolve(exec()).then(onFulfilled, onRejected)
      },
    }
    return api
  }
  return { from: (table: string) => builder(table) }
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

function isoBack(days: number, base = "2026-06-09"): string {
  const d = new Date(base + "T00:00:00Z")
  d.setUTCDate(d.getUTCDate() - days)
  return d.toISOString().slice(0, 10)
}

function makeAssignment(
  id: string,
  date: string,
  disciplineId: number,
  tss: number,
  athleteId = ATHLETE_OK,
  opts: { completed?: boolean } = {},
): AssignmentRow {
  return {
    id,
    scheduled_date: date,
    actual_tss: opts.completed === false ? null : tss,
    completed_at:
      opts.completed === false ? null : "2026-06-08T10:00:00Z",
    workouts: {
      block_id: 100,
      workout_blocks: { discipline_id: disciplineId },
    },
    microcycles: {
      mesocycles: {
        periodizations: { athlete_id: athleteId },
      },
    },
  }
}

beforeEach(() => {
  fixture = emptyFixture()
  requireUserMock.mockClear()
  requireUserMock.mockResolvedValue({ id: COACH_ID })
})

/* -------------------------------------------------------------------------- */
/* Tests                                                                       */
/* -------------------------------------------------------------------------- */

describe("recomputePmc", () => {
  it("happy path: 30 días con assignments completados", async () => {
    // 30 assignments en los últimos 30 días, alternando disciplinas.
    for (let i = 0; i < 30; i++) {
      const date = isoBack(30 - i)
      const did = ((i % 3) + 1) as 1 | 2 | 3
      fixture.assignments.push(
        makeAssignment(`a-${i}`, date, did, 80),
      )
    }
    const res = await recomputePmc({ athleteId: ATHLETE_OK })
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.days_computed).toBeGreaterThan(0)
    // Cada día computado upserts 4 snapshots (nat, cic, car, global).
    expect(fixture.upserts.length).toBe(res.days_computed * 4)
    // El upsert debe incluir source="computed".
    expect(fixture.upserts[0].source).toBe("computed")
  })

  it("sin datos (atleta sin assignments) → days_computed = 90 (rango default) y no falla", async () => {
    const res = await recomputePmc({ athleteId: ATHLETE_OK })
    expect(res.ok).toBe(true)
    if (!res.ok) return
    // Default lookback 90d + today = 91 días.
    expect(res.days_computed).toBe(91)
    // Pero todos los CTL/ATL/TSS son 0.
    const globalRows = fixture.upserts.filter(
      (u) => u.discipline_id === null,
    )
    expect(globalRows.length).toBe(91)
    for (const r of globalRows) {
      expect(r.daily_tss).toBe(0)
      expect(r.ctl).toBe(0)
    }
  })

  it("rango inválido (from > to) → error", async () => {
    const res = await recomputePmc({
      athleteId: ATHLETE_OK,
      fromDate: "2026-06-01",
      toDate: "2026-05-01",
    })
    expect(res.ok).toBe(false)
    if (res.ok) return
    expect(res.error).toMatch(/rango/i)
  })

  it("auth requerida — requireUser falla → propaga", async () => {
    requireUserMock.mockRejectedValueOnce(new Error("redirect /login"))
    await expect(
      recomputePmc({ athleteId: ATHLETE_OK }),
    ).rejects.toThrow(/redirect/)
  })

  it("coach no es dueño del atleta → error 'sin permiso'", async () => {
    const res = await recomputePmc({ athleteId: ATHLETE_OTHER })
    expect(res.ok).toBe(false)
    if (res.ok) return
    expect(res.error).toMatch(/permiso/i)
  })

  it("atleta no existe → error 'no encontrado'", async () => {
    const res = await recomputePmc({ athleteId: ATHLETE_NONE })
    expect(res.ok).toBe(false)
    if (res.ok) return
    expect(res.error).toMatch(/no encontrado/i)
  })

  it("schema zod inválido (athleteId no uuid) → error", async () => {
    const res = await recomputePmc({
      athleteId: "not-a-uuid",
    } as unknown as Parameters<typeof recomputePmc>[0])
    expect(res.ok).toBe(false)
  })

  it("ignora gimnasio (discipline_id=4)", async () => {
    // Single day, gimnasio assignment.
    fixture.assignments.push(
      makeAssignment("g-1", isoBack(0), 4, 150),
    )
    const res = await recomputePmc({
      athleteId: ATHLETE_OK,
      fromDate: isoBack(0),
      toDate: isoBack(0),
    })
    expect(res.ok).toBe(true)
    // Todas las series deben tener daily_tss=0 ese día.
    const todaySnaps = fixture.upserts.filter(
      (u) => u.snapshot_date === isoBack(0),
    )
    expect(todaySnaps.length).toBe(4)
    for (const s of todaySnaps) {
      expect(s.daily_tss).toBe(0)
    }
  })
})

describe("fetchPmcRange", () => {
  it("devuelve current correcto con datos previos", async () => {
    // Sembramos history con un día con valores conocidos.
    const date = "2026-06-09"
    fixture.history.push(
      {
        athlete_id: ATHLETE_OK,
        snapshot_date: date,
        discipline_id: null,
        daily_tss: 100,
        ctl: 50,
        atl: 60,
        tsb: -10,
        ramp_rate_7d: 1.2,
        source: "computed",
      },
      {
        athlete_id: ATHLETE_OK,
        snapshot_date: date,
        discipline_id: 1,
        daily_tss: 40,
        ctl: 20,
        atl: 25,
        tsb: -5,
        ramp_rate_7d: 0.5,
        source: "computed",
      },
    )
    const res = await fetchPmcRange({
      athleteId: ATHLETE_OK,
      fromDate: "2026-06-01",
      toDate: "2026-06-30",
    })
    expect(res).not.toBeNull()
    if (!res) return
    expect(res.current.global.ctl).toBe(50)
    expect(res.current.global.tsb).toBe(-10)
    expect(res.current.nat.ctl).toBe(20)
    expect(res.current.cic.ctl).toBe(0) // sin datos
  })

  it("sin datos en rango → current con zeros", async () => {
    const res = await fetchPmcRange({
      athleteId: ATHLETE_OK,
      fromDate: "2026-06-01",
      toDate: "2026-06-30",
    })
    expect(res).not.toBeNull()
    if (!res) return
    expect(res.days).toEqual([])
    expect(res.current.global.ctl).toBe(0)
    expect(res.current.nat.ctl).toBe(0)
    expect(res.current.global.ramp_rate_7d).toBeNull()
  })

  it("schema inválido (date no ISO) → null", async () => {
    const res = await fetchPmcRange({
      athleteId: ATHLETE_OK,
      fromDate: "06/01/2026",
      toDate: "2026-06-30",
    } as unknown as Parameters<typeof fetchPmcRange>[0])
    expect(res).toBeNull()
  })
})

describe("upsertActualTss", () => {
  it("setea actual_tss + completed_at y dispara recompute", async () => {
    fixture.assignments.push(
      makeAssignment(ASSIGN_OK_1, "2026-06-01", 2, 0, ATHLETE_OK, {
        completed: false,
      }),
    )
    const res = await upsertActualTss({
      assignmentId: ASSIGN_OK_1,
      actualTss: 95,
      markCompleted: true,
    })
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.pmc_recomputed).toBe(true)
    // El update debe haber tocado actual_tss + completed_at.
    const upd = fixture.updates.find(
      (u) => u.table === "workout_assignments" && u.id === ASSIGN_OK_1,
    )
    expect(upd).toBeDefined()
    expect(upd?.values.actual_tss).toBe(95)
    expect(typeof upd?.values.completed_at).toBe("string")
    // El recompute debe haber generado upserts en history.
    expect(fixture.upserts.length).toBeGreaterThan(0)
  })

  it("markCompleted=false → solo setea actual_tss y NO recomputa", async () => {
    fixture.assignments.push(
      makeAssignment(ASSIGN_OK_2, "2026-06-01", 2, 0, ATHLETE_OK, {
        completed: false,
      }),
    )
    const res = await upsertActualTss({
      assignmentId: ASSIGN_OK_2,
      actualTss: 70,
      markCompleted: false,
    })
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.pmc_recomputed).toBe(false)
    const upd = fixture.updates.find(
      (u) => u.table === "workout_assignments" && u.id === ASSIGN_OK_2,
    )
    expect(upd?.values.actual_tss).toBe(70)
    expect(upd?.values.completed_at).toBeUndefined()
    expect(fixture.upserts.length).toBe(0)
  })

  it("assignment no existe → error 'no encontrado'", async () => {
    const res = await upsertActualTss({
      assignmentId: ASSIGN_NONE,
      actualTss: 50,
    })
    expect(res.ok).toBe(false)
    if (res.ok) return
    expect(res.error).toMatch(/no encontrado/i)
  })

  it("assignment de otro coach (wrong owner) → error 'sin permiso'", async () => {
    fixture.assignments.push(
      makeAssignment(ASSIGN_OTHER, "2026-06-01", 2, 50, ATHLETE_OTHER),
    )
    const res = await upsertActualTss({
      assignmentId: ASSIGN_OTHER,
      actualTss: 50,
    })
    expect(res.ok).toBe(false)
    if (res.ok) return
    expect(res.error).toMatch(/permiso/i)
  })

  it("schema zod (actualTss negativo) → error", async () => {
    const res = await upsertActualTss({
      assignmentId: ASSIGN_OK_3,
      actualTss: -10,
    })
    expect(res.ok).toBe(false)
  })
})
