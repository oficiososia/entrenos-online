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

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"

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
  status: string
  actual_tss: number | null
  actual_tss_source: "coach" | "strava" | null
  completed_at: string | null
  completed_by: "athlete" | "coach" | "strava" | null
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

interface StravaRow {
  athlete_id: string
  start_date_local: string
  sport_type: string | null
  tss: number | null
  matched_assignment_id: string | null
}

interface Fixture {
  athletes: AthleteRow[]
  assignments: AssignmentRow[]
  activities: StravaRow[]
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
      kind: "eq" | "neq" | "gte" | "lte" | "notNull"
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
      if (table === "strava_activities")
        return fx.activities as unknown as Record<string, unknown>[]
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
    source?: "coach" | "strava"
    completedBy?: "athlete" | "coach" | "strava"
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

describe("recomputePmc — fuente Strava y precedencia de la corrección", () => {
  function act(
    date: string,
    sport: string,
    tss: number | null,
    matched: string | null = null,
  ): StravaRow {
    return {
      athlete_id: ATHLETE_OK,
      start_date_local: `${date}T08:00:00Z`,
      sport_type: sport,
      tss,
      matched_assignment_id: matched,
    }
  }

  it("sin assignments completados pero CON Strava → la serie NO es plana", async () => {
    // Este es el caso real del producto: 0 sesiones completadas en toda la
    // vida de la app, pero actividades de Strava con TSS calculado.
    for (let i = 0; i < 20; i++) {
      fixture.activities.push(act(isoBack(20 - i), "Ride", 100))
    }
    const res = await recomputePmc({ athleteId: ATHLETE_OK })
    expect(res.ok).toBe(true)

    const cic = fixture.upserts.filter((u) => u.discipline_id === 2)
    expect(cic.some((r) => r.daily_tss === 100)).toBe(true)
    expect(cic.at(-1)!.ctl).toBeGreaterThan(0)

    // Y la global recoge la misma carga.
    const global = fixture.upserts.filter((u) => u.discipline_id === null)
    expect(global.at(-1)!.ctl).toBeGreaterThan(0)
  })

  it("mapea sport_type a disciplina: Run→3, Ride→2, Swim→1", async () => {
    const d = isoBack(1)
    fixture.activities.push(
      act(d, "Run", 50),
      act(d, "Ride", 60),
      act(d, "Swim", 7),
    )
    await recomputePmc({ athleteId: ATHLETE_OK })
    const dia = fixture.upserts.filter((u) => u.snapshot_date === d)
    expect(dia.find((r) => r.discipline_id === 3)!.daily_tss).toBe(50)
    expect(dia.find((r) => r.discipline_id === 2)!.daily_tss).toBe(60)
    expect(dia.find((r) => r.discipline_id === 1)!.daily_tss).toBe(7)
    expect(dia.find((r) => r.discipline_id === null)!.daily_tss).toBe(117)
  })

  it("descarta deportes fuera del PMC (fuerza, yoga…)", async () => {
    const d = isoBack(1)
    fixture.activities.push(act(d, "WeightTraining", 90), act(d, "Yoga", 30))
    await recomputePmc({ athleteId: ATHLETE_OK })
    const global = fixture.upserts.find(
      (u) => u.snapshot_date === d && u.discipline_id === null,
    )
    expect(global!.daily_tss).toBe(0)
  })

  it("la corrección a mano MANDA sobre la actividad emparejada (no se suma dos veces)", async () => {
    const d = isoBack(1)
    fixture.assignments.push(
      makeAssignment(ASSIGN_OK_1, d, 2, 120, ATHLETE_OK, { completed: true }),
    )
    // Misma sesión, medida por Strava en 100 y emparejada al assignment.
    fixture.activities.push(act(d, "Ride", 100, ASSIGN_OK_1))

    await recomputePmc({ athleteId: ATHLETE_OK })
    const cic = fixture.upserts.find(
      (u) => u.snapshot_date === d && u.discipline_id === 2,
    )
    // 120 (la corrección), NO 220 (la suma de ambas fuentes).
    expect(cic!.daily_tss).toBe(120)
  })

  it("el TSS que copia el EMPAREJADO no es una corrección: la actividad cuenta en SU fecha", async () => {
    // Emparejada a mano a la sesión del día anterior: el emparejado copió su
    // TSS a la asignación (`actual_tss_source = 'strava'`, 20261011110100).
    const planificada = isoBack(2)
    const hecha = isoBack(1)
    fixture.assignments.push(
      makeAssignment(ASSIGN_OK_1, planificada, 2, 100, ATHLETE_OK, {
        source: "strava",
        completedBy: "strava",
      }),
    )
    fixture.activities.push(act(hecha, "Ride", 100, ASSIGN_OK_1))

    await recomputePmc({ athleteId: ATHLETE_OK })
    const dia = (d: string) =>
      fixture.upserts.find((u) => u.snapshot_date === d && u.discipline_id === 2)
    expect(dia(hecha)!.daily_tss).toBe(100)
    expect(dia(planificada)!.daily_tss).toBe(0)
  })

  it("una actividad NO emparejada sí suma junto a la corregida", async () => {
    const d = isoBack(1)
    fixture.assignments.push(
      makeAssignment(ASSIGN_OK_1, d, 2, 120, ATHLETE_OK, { completed: true }),
    )
    fixture.activities.push(act(d, "Ride", 100, null))

    await recomputePmc({ athleteId: ATHLETE_OK })
    const cic = fixture.upserts.find(
      (u) => u.snapshot_date === d && u.discipline_id === 2,
    )
    expect(cic!.daily_tss).toBe(220)
  })

  it("borra el rango antes de reinsertar (la serie global no se duplica)", async () => {
    fixture.activities.push(act(isoBack(1), "Ride", 100))
    await recomputePmc({ athleteId: ATHLETE_OK })
    const tras1 = fixture.history.filter((h) => h.discipline_id === null).length

    await recomputePmc({ athleteId: ATHLETE_OK })
    const tras2 = fixture.history.filter((h) => h.discipline_id === null).length

    // Sin el delete previo, el segundo recálculo duplicaría la global: el
    // UNIQUE de la tabla es un btree normal sobre discipline_id NULLABLE y en
    // Postgres NULL nunca colisiona con NULL.
    expect(tras2).toBe(tras1)
    expect(fixture.deletes.length).toBeGreaterThan(0)
  })

  it("ignora TSS nulo o no positivo de Strava", async () => {
    const d = isoBack(1)
    fixture.activities.push(act(d, "Ride", null), act(d, "Run", 0))
    await recomputePmc({ athleteId: ATHLETE_OK })
    const global = fixture.upserts.find(
      (u) => u.snapshot_date === d && u.discipline_id === null,
    )
    expect(global!.daily_tss).toBe(0)
  })
})

/**
 * EL ARRANQUE DE LA EWMA — que es lo que hacía que el mismo atleta saliera con
 * tres CTL distintos el mismo día en tres pantallas.
 *
 * `computePmcByDiscipline` empieza en `ctl = 0` en el primer día que se le
 * pase. Con tau = 42 d, pedir sólo los 90 del rango dejaba el CTL en el 88,7%
 * de su valor — y ese último día se escribe en `athletes.current_ctl`, que es
 * lo que el motor lee para calcular la rampa hacia la carrera.
 */
describe("recomputePmc — el calentamiento se calcula pero NO se persiste", () => {
  /** Carga constante de `tss` diarios durante `dias` días hasta hoy. */
  function cargaConstante(dias: number, tss: number) {
    for (let i = 0; i < dias; i++) {
      fixture.activities.push({
        athlete_id: ATHLETE_OK,
        start_date_local: `${isoBack(i)}T08:00:00Z`,
        sport_type: "Ride",
        tss,
        matched_assignment_id: null,
      })
    }
  }

  it("no escribe ni un día anterior al rango pedido", async () => {
    cargaConstante(270, 30)
    const res = await recomputePmc({ athleteId: ATHLETE_OK })
    expect(res.ok).toBe(true)
    if (!res.ok) return

    const desde = isoBack(90)
    const masViejo = fixture.upserts
      .map((u) => u.snapshot_date)
      .sort()[0]
    // Los 180 días de calentamiento existen para la EWMA, no para la tabla.
    expect(masViejo).toBe(desde)
    expect(res.days_computed).toBe(91)
    expect(
      fixture.upserts.filter((u) => u.discipline_id === null),
    ).toHaveLength(91)
  })

  it("el borrado previo NO se lleva por delante el histórico anterior al rango", async () => {
    cargaConstante(270, 30)
    // Una fila vieja, fuera del rango pedido: no es de este recálculo y tiene
    // que sobrevivir. Si el delete usara `calientaDesde` en vez de `fromDate`,
    // cada recálculo borraría medio año de historial ajeno.
    fixture.history.push({
      athlete_id: ATHLETE_OK,
      snapshot_date: isoBack(200),
      discipline_id: null,
      daily_tss: 10,
      ctl: 5,
      atl: 5,
      tsb: 0,
      ramp_rate_7d: null,
      source: "computed",
    })
    await recomputePmc({ athleteId: ATHLETE_OK })
    expect(
      fixture.history.some((h) => h.snapshot_date === isoBack(200)),
    ).toBe(true)
  })

  it("el primer día del rango llega CALIENTE: su CTL ya no arranca de cero", async () => {
    cargaConstante(270, 30)
    await recomputePmc({ athleteId: ATHLETE_OK })

    const primero = fixture.upserts
      .filter((u) => u.discipline_id === null)
      .sort((a, b) => a.snapshot_date.localeCompare(b.snapshot_date))[0]

    // Con carga constante de 30 el CTL de equilibrio es 30. Arrancando en cero
    // el primer día valdría 30/42 ≈ 0,71; con 180 días de arranque tiene que
    // venir ya pegado al equilibrio.
    expect(primero.ctl).toBeGreaterThan(25)
  })

  it("y el último día del rango converge al equilibrio (era 26,6 con el arranque frío)", async () => {
    cargaConstante(270, 30)
    await recomputePmc({ athleteId: ATHLETE_OK })

    const ultimo = fixture.upserts
      .filter((u) => u.discipline_id === null)
      .sort((a, b) => a.snapshot_date.localeCompare(b.snapshot_date))
      .at(-1)!
    expect(ultimo.ctl).toBeGreaterThan(29)
    expect(ultimo.ctl).toBeLessThanOrEqual(30)
  })
})

/**
 * PASO 7 — LA COMPUERTA DE `athletes.current_ctl`.
 *
 * Esta columna es la invariante de la que se fían TODOS los lectores (la Foto,
 * la tarjeta ATP, el roster, el motor): «o NULL, o un ancla respaldada». El
 * `> 0` de antes la rompía — un tester corrigió UNA sesión de TSS 52 en un
 * atleta sin historial, aquí se persistió 0,254174 y la Foto se puso a
 * publicar TSB de −81,6 y rampas de +27,7 como si fueran medidos.
 */
describe("recomputePmc — el CTL que se PERSISTE tiene que sostener una proyección", () => {
  /** El update a `athletes` de este recálculo, si lo hubo. */
  function ctlPersistido(): unknown {
    return fixture.updates.find(
      (u) => u.table === "athletes" && u.id === ATHLETE_OK,
    )?.values.current_ctl
  }

  function sesionDeStrava(diasAtras: number, tss: number) {
    fixture.activities.push({
      athlete_id: ATHLETE_OK,
      start_date_local: `${isoBack(diasAtras)}T08:00:00Z`,
      sport_type: "Ride",
      tss,
      matched_assignment_id: null,
    })
  }

  it("UNA sesión suelta deja la columna en NULL, no en 0,25", async () => {
    // El repro exacto del tester: una corrección de TSS 52 y nada más.
    sesionDeStrava(60, 52)
    const res = await recomputePmc({ athleteId: ATHLETE_OK })
    expect(res.ok).toBe(true)

    // La serie SÍ se escribe (la pantalla de carga es correcta); lo que no se
    // escribe es un ancla que no ancla.
    expect(fixture.upserts.length).toBeGreaterThan(0)
    expect(ctlPersistido()).toBeNull()
  })

  it("seis días con carga tampoco: el criterio es el del veredicto de frescura", async () => {
    for (let i = 0; i < 6; i++) sesionDeStrava(10 + i, 80)
    await recomputePmc({ athleteId: ATHLETE_OK })
    expect(ctlPersistido()).toBeNull()
  })

  it("siete sí, y se persiste el CTL del último día de la serie global", async () => {
    for (let i = 0; i < 7; i++) sesionDeStrava(10 + i, 80)
    await recomputePmc({ athleteId: ATHLETE_OK })

    const ultimo = fixture.upserts
      .filter((u) => u.discipline_id === null)
      .sort((a, b) => a.snapshot_date.localeCompare(b.snapshot_date))
      .at(-1)!
    expect(ctlPersistido()).toBe(ultimo.ctl)
    expect(ctlPersistido()).toBeGreaterThan(0)
  })

  it("y BORRA un CTL viejo cuando el respaldo ya no llega (no lo deja a medias)", async () => {
    // Un valor anterior en la columna no sobrevive a un recálculo que ya no lo
    // sostiene: dejarlo rompería la invariante igual que haberlo escrito.
    sesionDeStrava(60, 52)
    await recomputePmc({ athleteId: ATHLETE_OK })
    const upd = fixture.updates.find(
      (u) => u.table === "athletes" && u.id === ATHLETE_OK,
    )
    expect(upd, "el UPDATE tiene que ocurrir, no omitirse").toBeDefined()
    expect(upd?.values.current_ctl).toBeNull()
  })

  it("los días de carga se cuentan sobre la serie CALCULADA, calentamiento incluido", async () => {
    // Siete días de carga, todos ellos ANTES del rango que se persiste: son
    // calentamiento de la EWMA, pero alimentaron el número igual. Si se
    // contaran solo los persistidos, un recálculo de rango estrecho borraría
    // el CTL de un atleta que sí entrena.
    for (let i = 0; i < 7; i++) sesionDeStrava(100 + i, 90)
    const res = await recomputePmc({
      athleteId: ATHLETE_OK,
      fromDate: isoBack(10),
      toDate: isoBack(0),
    })
    expect(res.ok).toBe(true)
    expect(ctlPersistido()).toBeGreaterThan(0)
  })
})

describe("fetchPmcRange — cobertura (distinguir descansado de no medido)", () => {
  function hist(
    date: string,
    disciplineId: number | null,
    dailyTss: number,
  ): HistoryRow {
    return {
      athlete_id: ATHLETE_OK,
      snapshot_date: date,
      discipline_id: disciplineId,
      daily_tss: dailyTss,
      ctl: 10,
      atl: 10,
      tsb: 0,
      ramp_rate_7d: null,
      source: "computed",
    }
  }

  it("una disciplina sin carga sale con dias_con_carga = 0", async () => {
    fixture.history.push(
      hist("2026-06-01", 2, 100),
      hist("2026-06-02", 2, 80),
      hist("2026-06-01", 1, 0),
      hist("2026-06-02", 1, 0),
    )
    const res = await fetchPmcRange({
      athleteId: ATHLETE_OK,
      fromDate: "2026-06-01",
      toDate: "2026-06-30",
    })
    expect(res).not.toBeNull()
    if (!res) return
    expect(res.coverage.cic.dias_con_carga).toBe(2)
    expect(res.coverage.cic.tss_total).toBe(180)
    expect(res.coverage.cic.ultimo_dia_con_carga).toBe("2026-06-02")
    // Natación: TSB=0 igual que un atleta fresco, pero SIN materia prima.
    expect(res.coverage.nat.dias_con_carga).toBe(0)
    expect(res.coverage.nat.tss_total).toBe(0)
    expect(res.coverage.nat.ultimo_dia_con_carga).toBeNull()
  })

  it("dias_rango cuenta días distintos, no filas", async () => {
    fixture.history.push(
      hist("2026-06-01", null, 50),
      hist("2026-06-01", 2, 50),
      hist("2026-06-02", null, 0),
      hist("2026-06-02", 2, 0),
    )
    const res = await fetchPmcRange({
      athleteId: ATHLETE_OK,
      fromDate: "2026-06-01",
      toDate: "2026-06-30",
    })
    if (!res) throw new Error("sin resultado")
    expect(res.coverage.global.dias_rango).toBe(2)
    expect(res.coverage.global.dias_con_carga).toBe(1)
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
  it("corrige el TSS (origen: el entrenador), da la sesión por HECHA con status y dispara recompute", async () => {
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
   * `recomputePmc` descarta la actividad de Strava emparejada con una sesión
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

    it("recalcula el PMC aunque markCompleted sea false", async () => {
      // Si no, la serie se quedaría con la corrección recién retirada dentro.
      fixture.assignments.push(
        makeAssignment(ASSIGN_OK_2, "2026-06-01", 2, 95, ATHLETE_OK),
      )
      const res = await upsertActualTss({
        assignmentId: ASSIGN_OK_2,
        actualTss: null,
        markCompleted: false,
      })
      expect(res.ok).toBe(true)
      if (!res.ok) return
      expect(res.pmc_recomputed).toBe(true)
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
