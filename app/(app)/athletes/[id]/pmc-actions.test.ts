/**
 * Tests para los server actions de PMC (`pmc-actions.ts`).
 *
 * Mockeamos:
 *  - `@/lib/auth` → requireUser siempre devuelve user-coach-1
 *  - `next/cache` → revalidatePath no-op
 *  - `@/lib/supabase/server` → fake fluent client con fixture mutable
 *
 * El PMC se calcula AL VUELO desde 2026-10-11 (ya no hay `recomputePmc` ni
 * `athlete_performance_history`): `fetchPmcRange` lee la carga cruda (actividades
 * + correcciones del entrenador) y calcula las cuatro series.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"

/* -------------------------------------------------------------------------- */
/* Mocks                                                                       */
/* -------------------------------------------------------------------------- */

const requireUserMock = vi.fn(async () => ({ id: "user-coach-1" }))
vi.mock("@/lib/auth", () => ({
  requireCoach: () => requireUserMock(),
  requireCoachPage: () => requireUserMock(),
  getCurrentCoach: () => requireUserMock(),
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

import { fetchPmcRange, upsertActualTss } from "./pmc-actions"
import { getCtlDeHoy } from "@/lib/actividades/metrics-sql"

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
  status: string
  actual_tss: number | null
  actual_tss_source: "coach" | "actividad" | null
  completed_at: string | null
  completed_by: "athlete" | "coach" | "actividad" | null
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

interface ActividadRow {
  id: string
  athlete_id: string
  source: string
  start_date_local: string
  type: string | null
  tss: number | null
  matched_assignment_id: string | null
}

interface Fixture {
  athletes: AthleteRow[]
  assignments: AssignmentRow[]
  activities: ActividadRow[]
  history: HistoryRow[]
  upserts: HistoryRow[]
  updates: Array<{
    table: string
    id: string
    values: Record<string, unknown>
  }>
  deletes: Array<{ table: string; count: number }>
}

function emptyFixture(): Fixture {
  return {
    athletes: [
      { id: ATHLETE_OK, coach_id: COACH_ID },
      { id: ATHLETE_OTHER, coach_id: "user-other-coach" },
    ],
    assignments: [],
    activities: [],
    history: [],
    upserts: [],
    updates: [],
    deletes: [],
  }
}

/* -------------------------------------------------------------------------- */
/* Fake Supabase fluent client                                                 */
/* -------------------------------------------------------------------------- */

function makeSupabase(fx: Fixture) {
  function builder(table: string) {
    interface Filter {
      kind: "eq" | "neq" | "gte" | "lte" | "notNull" | "in"
      col: string
      val?: unknown
    }
    const filters: Filter[] = []
    let pendingUpsert: unknown = null
    let pendingInsert: unknown = null
    let pendingUpdate: Record<string, unknown> | null = null
    let isUpdate = false
    let isDelete = false
    let singleMode: "maybe" | null = null

    function readRows(): Record<string, unknown>[] {
      if (table === "athletes")
        return fx.athletes as unknown as Record<string, unknown>[]
      if (table === "workout_assignments")
        return fx.assignments as unknown as Record<string, unknown>[]
      if (table === "athlete_performance_history")
        return fx.history as unknown as Record<string, unknown>[]
      if (table === "intervals_activities")
        return fx.activities as unknown as Record<string, unknown>[]
      return []
    }

    /** `a.b.c` sobre un embebido de PostgREST (objeto o array de uno). */
    function valorEn(r: Record<string, unknown>, ruta: string): unknown {
      let v: unknown = r
      for (const k of ruta.split(".")) {
        if (Array.isArray(v)) v = v[0]
        if (v == null || typeof v !== "object") return undefined
        v = (v as Record<string, unknown>)[k]
      }
      return v
    }

    function applyFilters(
      rows: Record<string, unknown>[],
    ): Record<string, unknown>[] {
      let out = rows
      for (const f of filters) {
        if (f.kind === "eq") {
          out = out.filter((r) => valorEn(r, f.col) === f.val)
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
        } else if (f.kind === "in") {
          out = out.filter((r) => (f.val as unknown[]).includes(valorEn(r, f.col)))
        } else if (f.kind === "notNull") {
          out = out.filter(
            (r) => r[f.col] !== null && r[f.col] !== undefined,
          )
        }
      }
      return out
    }

    const exec = async () => {
      // DELETE path (borrado del rango antes de reinsertar el PMC).
      if (isDelete) {
        const rows = applyFilters(readRows())
        if (table === "athlete_performance_history") {
          for (const r of rows) {
            const idx = fx.history.indexOf(r as unknown as HistoryRow)
            if (idx >= 0) fx.history.splice(idx, 1)
          }
        }
        fx.deletes.push({ table, count: rows.length })
        return { data: null, error: null }
      }

      // INSERT path
      if (pendingInsert !== null) {
        const arr = (
          Array.isArray(pendingInsert) ? pendingInsert : [pendingInsert]
        ) as HistoryRow[]
        for (const v of arr) {
          fx.history.push(v)
          fx.upserts.push(v)
        }
        return { data: null, error: null }
      }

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
      in(col: string, val: unknown[]) {
        filters.push({ kind: "in", col, val })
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
      insert(values: unknown) {
        pendingInsert = values
        return exec()
      },
      delete() {
        isDelete = true
        return api
      },
      limit(_n: number) {
        void _n
        return api
      },
      // `.range()` — `recomputePmc` pagina sus dos lecturas por encima del tope
      // de 1.000 filas de PostgREST. El fake devuelve SIEMPRE la página entera
      // y un `count` coherente con ella, así que el bucle da una vuelta y para:
      // aquí se prueba la lógica del PMC, no el paginado (que necesitaría un
      // fake con más de mil filas para decir algo).
      range(_desde: number, _hasta: number) {
        void _desde
        void _hasta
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

/**
 * Fecha `days` días antes de la base. La base es el DÍA EN QUE SE CONGELA EL
 * RELOJ en el `beforeEach` — no un literal suelto: `recomputePmc` calcula su
 * ventana por defecto desde `new Date()`, así que si el fixture se fecha
 * contra un día fijo y el reloj sigue corriendo, las actividades acaban fuera
 * del rango y las series salen planas. Congelar el reloj ata las dos puntas.
 */
const HOY_CONGELADO = "2026-06-09"

function isoBack(days: number, base = HOY_CONGELADO): string {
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
  opts: {
    completed?: boolean
    source?: "coach" | "actividad"
    completedBy?: "athlete" | "coach" | "actividad"
  } = {},
): AssignmentRow {
  const hecho = opts.completed !== false
  return {
    id,
    scheduled_date: date,
    status: hecho ? "completed" : "planned",
    actual_tss: hecho ? tss : null,
    actual_tss_source: hecho ? (opts.source ?? "coach") : null,
    completed_at: hecho ? "2026-06-08T10:00:00Z" : null,
    completed_by: hecho ? (opts.completedBy ?? "coach") : null,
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
  // Solo `Date`: falsear los temporizadores enteros dejaría colgadas las
  // promesas del cliente Supabase falso.
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(new Date(`${HOY_CONGELADO}T12:00:00Z`))
  fixture = emptyFixture()
  requireUserMock.mockClear()
  requireUserMock.mockResolvedValue({ id: COACH_ID })
})

afterEach(() => {
  vi.useRealTimers()
})

/* -------------------------------------------------------------------------- */
/* Tests                                                                       */
/* -------------------------------------------------------------------------- */

let contadorAct = 0
function act(
  date: string,
  sport: string,
  tss: number | null,
  matched: string | null = null,
): ActividadRow {
  return {
    id: `i${++contadorAct}`,
    athlete_id: ATHLETE_OK,
    source: "GARMIN_CONNECT",
    start_date_local: `${date}T08:00:00Z`,
    type: sport,
    tss,
    matched_assignment_id: matched,
  }
}

const RANGO = { athleteId: ATHLETE_OK, fromDate: isoBack(29), toDate: HOY_CONGELADO }

function dia(
  res: Awaited<ReturnType<typeof fetchPmcRange>>,
  d: string,
  disc: number | null,
) {
  return res?.days.find((x) => x.date === d && x.discipline_id === disc)
}

describe("fetchPmcRange — se calcula al vuelo, no se lee de una tabla", () => {
  it("con actividades y NADA guardado, la serie no es plana (antes hacía falta «Recalcular PMC»)", async () => {
    fixture.activities.push(act(isoBack(3), "Ride", 120), act(isoBack(1), "Run", 60))

    const res = await fetchPmcRange(RANGO)

    expect(res).not.toBeNull()
    expect(dia(res, isoBack(3), 2)?.daily_tss).toBe(120)
    expect(dia(res, isoBack(1), 3)?.daily_tss).toBe(60)
    expect(dia(res, isoBack(1), null)?.daily_tss).toBe(60)
    expect(res!.current.global.ctl).toBeGreaterThan(0)
    // No escribe nada: ni serie ni CTL guardado.
    expect(fixture.upserts).toHaveLength(0)
    expect(fixture.updates).toHaveLength(0)
  })

  it("el CTL de hoy es EL MISMO número que `getCtlDeHoy` (el del motor y el de la app del atleta)", async () => {
    for (let i = 0; i < 120; i++) fixture.activities.push(act(isoBack(i), "Ride", 50))

    const res = await fetchPmcRange(RANGO)
    const { createClient } = await import("@/lib/supabase/server")
    const hoy = await getCtlDeHoy(await createClient(), ATHLETE_OK)

    expect(res!.current.global.ctl).toBe(hoy!.ctl)
    expect(hoy!.diasConCarga).toBe(120)
  })

  it("la corrección a mano MANDA sobre la actividad emparejada (no se suma dos veces)", async () => {
    const d = isoBack(1)
    fixture.assignments.push(makeAssignment(ASSIGN_OK_1, d, 2, 120, ATHLETE_OK))
    fixture.activities.push(act(d, "Ride", 100, ASSIGN_OK_1))

    const res = await fetchPmcRange(RANGO)
    expect(dia(res, d, 2)?.daily_tss).toBe(120)
  })

  it("el TSS que copia el EMPAREJADO no es una corrección: la actividad cuenta en SU fecha", async () => {
    const planificada = isoBack(2)
    const hecha = isoBack(1)
    fixture.assignments.push(
      makeAssignment(ASSIGN_OK_1, planificada, 2, 100, ATHLETE_OK, {
        source: "actividad",
        completedBy: "actividad",
      }),
    )
    fixture.activities.push(act(hecha, "Ride", 100, ASSIGN_OK_1))

    const res = await fetchPmcRange(RANGO)
    expect(dia(res, hecha, 2)?.daily_tss).toBe(100)
    expect(dia(res, planificada, 2)?.daily_tss).toBe(0)
  })

  it("las correcciones de OTRO atleta no cuentan", async () => {
    fixture.assignments.push(
      makeAssignment(ASSIGN_OTHER, isoBack(1), 2, 90, ATHLETE_OTHER),
    )
    const res = await fetchPmcRange(RANGO)
    expect(dia(res, isoBack(1), 2)?.daily_tss).toBe(0)
  })

  it("ignora gimnasio y deportes fuera del PMC", async () => {
    fixture.assignments.push(makeAssignment(ASSIGN_OK_1, isoBack(1), 4, 80, ATHLETE_OK))
    fixture.activities.push(act(isoBack(1), "WeightTraining", 40))
    const res = await fetchPmcRange(RANGO)
    expect(dia(res, isoBack(1), null)?.daily_tss).toBe(0)
  })

  it("ramp_rate_7d = CTL del día − CTL de siete días antes", async () => {
    for (let i = 0; i < 20; i++) fixture.activities.push(act(isoBack(i), "Run", 40))
    const res = await fetchPmcRange(RANGO)
    const hoy = dia(res, HOY_CONGELADO, null)!
    const hace7 = dia(res, isoBack(7), null)!
    expect(hoy.ramp_rate_7d).toBeCloseTo(hoy.ctl - hace7.ctl, 1)
  })

  it("rango inválido (from > to) → null", async () => {
    const res = await fetchPmcRange({
      athleteId: ATHLETE_OK,
      fromDate: "2026-06-30",
      toDate: "2026-06-01",
    })
    expect(res).toBeNull()
  })

  it("atleta que no existe → null", async () => {
    const res = await fetchPmcRange({ ...RANGO, athleteId: ATHLETE_NONE })
    expect(res).toBeNull()
  })

  it("coach no es dueño del atleta → null", async () => {
    const res = await fetchPmcRange({ ...RANGO, athleteId: ATHLETE_OTHER })
    expect(res).toBeNull()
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

describe("fetchPmcRange — cobertura (distinguir descansado de no medido)", () => {
  it("una disciplina sin carga sale con dias_con_carga = 0", async () => {
    fixture.activities.push(act(isoBack(8), "Ride", 100), act(isoBack(7), "Ride", 80))
    const res = await fetchPmcRange(RANGO)
    if (!res) throw new Error("sin resultado")
    expect(res.coverage.cic.dias_con_carga).toBe(2)
    expect(res.coverage.cic.tss_total).toBe(180)
    expect(res.coverage.cic.ultimo_dia_con_carga).toBe(isoBack(7))
    // Natación: TSB=0 igual que un atleta fresco, pero SIN materia prima.
    expect(res.coverage.nat.dias_con_carga).toBe(0)
    expect(res.coverage.nat.tss_total).toBe(0)
    expect(res.coverage.nat.ultimo_dia_con_carga).toBeNull()
  })

  it("dias_rango cuenta días distintos, no filas", async () => {
    fixture.activities.push(act(isoBack(1), "Ride", 50))
    const res = await fetchPmcRange(RANGO)
    if (!res) throw new Error("sin resultado")
    expect(res.coverage.global.dias_rango).toBe(30)
    expect(res.coverage.global.dias_con_carga).toBe(1)
  })

  it("sin ninguna carga: todo a cero (la serie existe y es plana)", async () => {
    const res = await fetchPmcRange(RANGO)
    if (!res) throw new Error("sin resultado")
    expect(res.current.global.ctl).toBe(0)
    expect(res.current.nat.ctl).toBe(0)
    expect(res.coverage.global.dias_con_carga).toBe(0)
  })
})

describe("upsertActualTss", () => {
  it("corrige el TSS (origen: el entrenador) y da la sesión por HECHA con status", async () => {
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
    // «Hecho» es el status: completed_at lo pone el trigger en la base, y
    // antes esto ponía SOLO completed_at (el cumplimiento, que lee status, no
    // se enteraba).
    const upd = fixture.updates.find(
      (u) => u.table === "workout_assignments" && u.id === ASSIGN_OK_1,
    )
    expect(upd).toBeDefined()
    expect(upd?.values.actual_tss).toBe(95)
    expect(upd?.values.actual_tss_source).toBe("coach")
    expect(upd?.values.status).toBe("completed")
    expect(upd?.values.completed_at).toBeUndefined()
    // Y no guarda ningún PMC: se calcula al vuelo.
    expect(fixture.upserts).toHaveLength(0)
  })

  it("markCompleted=false → solo setea actual_tss", async () => {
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
    const upd = fixture.updates.find(
      (u) => u.table === "workout_assignments" && u.id === ASSIGN_OK_2,
    )
    expect(upd?.values.actual_tss).toBe(70)
    expect(upd?.values.status).toBeUndefined()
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

  /**
   * QUITAR LA CORRECCIÓN — la salida que no existía.
   *
   * «Corregir» con el campo vacío guardaba `actual_tss = 0` Y marcaba la
   * sesión como completada, y no había ningún control para deshacerlo: el
   * tester tuvo que revertirlo por SQL. Un 0 no es neutro aguas abajo —
   * `recomputePmc` descarta la actividad emparejada con una sesión
   * corregida, así que un cero por accidente BORRA medición real.
   */
  describe("quitar la corrección (actualTss: null)", () => {
    it("devuelve actual_tss a NULL y, si el «hecho» lo puso el entrenador, la sesión vuelve a planificada", async () => {
      fixture.assignments.push(
        makeAssignment(ASSIGN_OK_1, "2026-06-01", 2, 95, ATHLETE_OK),
      )
      const res = await upsertActualTss({
        assignmentId: ASSIGN_OK_1,
        actualTss: null,
      })
      expect(res.ok).toBe(true)

      const upd = fixture.updates.find(
        (u) => u.table === "workout_assignments" && u.id === ASSIGN_OK_1,
      )
      expect(upd?.values.actual_tss).toBeNull()
      expect(upd?.values.actual_tss_source).toBeNull()
      // La marca de completada la puso el entrenador: se va con su corrección.
      expect(upd?.values.status).toBe("planned")
    })

    it("si la sesión la marcó HECHA el atleta, quitar la corrección NO la deshace", async () => {
      fixture.assignments.push(
        makeAssignment(ASSIGN_OK_1, "2026-06-01", 2, 95, ATHLETE_OK, {
          completedBy: "athlete",
        }),
      )
      await upsertActualTss({ assignmentId: ASSIGN_OK_1, actualTss: null })

      const upd = fixture.updates.find(
        (u) => u.table === "workout_assignments" && u.id === ASSIGN_OK_1,
      )
      expect(upd?.values.actual_tss).toBeNull()
      expect(upd?.values.status).toBeUndefined()
      expect(upd?.values.completed_at).toBeUndefined()
    })

    it("un 0 ESCRITO a mano sigue siendo un dato, no un borrado", async () => {
      // La sesión que se empezó y se abandonó existe. Lo que deja de existir
      // es el cero por accidente (el `Number("")` del panel).
      fixture.assignments.push(
        makeAssignment(ASSIGN_OK_3, "2026-06-01", 2, 95, ATHLETE_OK),
      )
      await upsertActualTss({ assignmentId: ASSIGN_OK_3, actualTss: 0 })
      const upd = fixture.updates.find(
        (u) => u.table === "workout_assignments" && u.id === ASSIGN_OK_3,
      )
      expect(upd?.values.actual_tss).toBe(0)
      expect(upd?.values.actual_tss_source).toBe("coach")
    })
  })
})
