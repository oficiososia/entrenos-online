/**
 * Tests para lib/athletes/field-actions.ts
 *
 * Patrón "fluent fake": inyectamos un cliente Supabase fake con la API mínima
 * que usan las actions (.from, .select, .eq, .in, .order, .limit, .maybeSingle,
 * .update, .insert, .rpc) y el userId vía el segundo parámetro.
 *
 * Tras BD hardening:
 *  - `upsertAthleteField` ahora llama a la RPC `upsert_athlete_field_atomic`
 *    en lugar de UPDATE + INSERT secuencial. Los tests mockean `.rpc(...)`
 *    y verifican la fila history mediante inserción simulada por el fake.
 *  - Schemas por campo: validamos modality/values estrictamente.
 *
 * Cubre:
 *  - upsertAthleteField (10)
 *  - fetchAthleteWithFieldOrigins (4)
 *  - fetchFieldHistory (4)
 *  - Validación por campo (8 nuevos)
 *  - Guards explícitos en fetchers (2 nuevos)
 */

import { describe, it, expect, vi, beforeEach } from "vitest"

import {
  upsertAthleteField,
  fetchAthleteWithFieldOrigins,
  fetchFieldHistory,
} from "@/lib/athletes/field-actions"

/* -------------------------------------------------------------------------- */
/* Mock revalidatePath                                                         */
/* -------------------------------------------------------------------------- */

const revalidateSpy = vi.fn()
vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => revalidateSpy(...args),
}))

vi.mock("@/lib/auth", () => ({
  getCurrentUser: async () => null,
}))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => {
    throw new Error("createClient should not be called in tests")
  },
}))

beforeEach(() => {
  revalidateSpy.mockReset()
})

/* -------------------------------------------------------------------------- */
/* Fluent fake supabase                                                        */
/* -------------------------------------------------------------------------- */

interface AthleteRow {
  id: string
  coach_id: string | null
  user_id: string | null
  modality?: string | null
  includes_gym?: boolean | null
  weekly_hours_target?: number | null
  coach_notes?: string | null
  constraints_notes?: string | null
  notes?: string | null
  available_days?: number[] | null
  birthdate?: string | null
  [k: string]: unknown
}

interface HistoryRow {
  id: number
  athlete_id: string
  field_name: string
  old_value: unknown
  new_value: unknown
  updated_by: string
  updated_by_role: "coach" | "athlete"
  updated_at: string
}

interface ProfileRow {
  id: string
  display_name: string | null
}

interface FakeDb {
  athletes: AthleteRow[]
  athlete_field_history: HistoryRow[]
  profiles: ProfileRow[]
  /** Si se setea, la table indicada fallará en `exec()` con el message. */
  errorOn?: { table: string; op?: "select" | "update" | "insert"; message: string }
  /** Si se setea, la RPC fallará con este error. */
  rpcError?: { message: string; code?: string }
  nextHistoryId?: number
}

function makeClient(db: FakeDb) {
  db.nextHistoryId = db.nextHistoryId ?? 1

  function fromBuilder(table: keyof FakeDb | string) {
    interface Filter {
      kind: "eq" | "in"
      col: string
      val?: unknown
      vals?: unknown[]
    }
    const filters: Filter[] = []
    let orderCol: string | null = null
    let orderAsc = true
    let limitN: number | null = null
    let singleMode: "maybe" | null = null
    let mode: "select" | "update" | "insert" = "select"
    let updatePayload: Record<string, unknown> | null = null
    let insertPayload: Record<string, unknown> | null = null

    const applyFilters = (rows: Record<string, unknown>[]) => {
      let out = rows
      for (const f of filters) {
        if (f.kind === "eq") {
          out = out.filter((r) => r[f.col] === f.val)
        } else if (f.kind === "in") {
          const set = new Set(f.vals ?? [])
          out = out.filter((r) => set.has(r[f.col]))
        }
      }
      if (orderCol) {
        const col = orderCol
        const asc = orderAsc
        out = [...out].sort((a, b) => {
          const av = a[col] as string | number
          const bv = b[col] as string | number
          if (av === bv) return 0
          return asc ? (av < bv ? -1 : 1) : av < bv ? 1 : -1
        })
      }
      if (limitN !== null) out = out.slice(0, limitN)
      return out
    }

    const exec = () => {
      const errCfg = db.errorOn
      if (errCfg && errCfg.table === (table as string)) {
        if (!errCfg.op || errCfg.op === mode) {
          return Promise.resolve({ data: null, error: { message: errCfg.message } })
        }
      }
      const tableKey = table as keyof FakeDb
      if (mode === "update") {
        const rows = db[tableKey] as unknown as Record<string, unknown>[]
        const matching = applyFilters(rows)
        for (const r of matching) {
          Object.assign(r, updatePayload ?? {})
        }
        return Promise.resolve({ data: matching, error: null })
      }
      if (mode === "insert") {
        const rows = db[tableKey] as unknown as Record<string, unknown>[]
        const newRow = { ...(insertPayload ?? {}) }
        if (table === "athlete_field_history") {
          ;(newRow as { id: number }).id = db.nextHistoryId!++
          if (!(newRow as { updated_at?: string }).updated_at) {
            ;(newRow as { updated_at: string }).updated_at =
              new Date().toISOString()
          }
        }
        rows.push(newRow)
        return Promise.resolve({ data: [newRow], error: null })
      }
      // select
      const rows = (db[tableKey] as unknown as Record<string, unknown>[]) ?? []
      const filtered = applyFilters(rows)
      if (singleMode === "maybe") {
        return Promise.resolve({ data: filtered[0] ?? null, error: null })
      }
      return Promise.resolve({ data: filtered, error: null })
    }

    const builder = {
      select(_cols?: string) {
        mode = "select"
        void _cols
        return builder
      },
      update(payload: Record<string, unknown>) {
        mode = "update"
        updatePayload = payload
        return builder
      },
      insert(payload: Record<string, unknown>) {
        mode = "insert"
        insertPayload = payload
        return exec()
      },
      eq(col: string, val: unknown) {
        filters.push({ kind: "eq", col, val })
        return builder
      },
      in(col: string, vals: unknown[]) {
        filters.push({ kind: "in", col, vals })
        return builder
      },
      order(col: string, opts?: { ascending?: boolean }) {
        orderCol = col
        orderAsc = opts?.ascending ?? true
        return builder
      },
      limit(n: number) {
        limitN = n
        return builder
      },
      maybeSingle() {
        singleMode = "maybe"
        return exec()
      },
      then(
        onFulfilled?: (v: { data: unknown; error: unknown }) => unknown,
        onRejected?: (e: unknown) => unknown,
      ) {
        return exec().then(onFulfilled, onRejected)
      },
    }
    return builder
  }

  /**
   * Mock de la RPC `upsert_athlete_field_atomic`. Replica el comportamiento
   * atómico del PG function: UPDATE athletes + INSERT history + return old_value.
   */
  function rpc(
    name: string,
    params: {
      p_athlete_id: string
      p_field_name: string
      p_new_value: unknown
      p_updated_by: string
      p_updated_by_role: "coach" | "athlete"
    },
  ) {
    if (db.rpcError) {
      return Promise.resolve({ data: null, error: db.rpcError })
    }
    if (name !== "upsert_athlete_field_atomic") {
      return Promise.resolve({
        data: null,
        error: { message: `Unknown RPC: ${name}` },
      })
    }
    const athlete = db.athletes.find((a) => a.id === params.p_athlete_id)
    if (!athlete) {
      return Promise.resolve({
        data: null,
        error: { code: "P0002", message: "Athlete not found" },
      })
    }
    const oldValue = athlete[params.p_field_name] ?? null
    athlete[params.p_field_name] = params.p_new_value as unknown
    db.athlete_field_history.push({
      id: db.nextHistoryId!++,
      athlete_id: params.p_athlete_id,
      field_name: params.p_field_name,
      old_value: oldValue,
      new_value: params.p_new_value ?? null,
      updated_by: params.p_updated_by,
      updated_by_role: params.p_updated_by_role,
      updated_at: new Date().toISOString(),
    })
    return Promise.resolve({ data: oldValue, error: null })
  }

  return {
    from: (t: string) => fromBuilder(t),
    rpc,
  }
}

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                    */
/* -------------------------------------------------------------------------- */

const COACH_ID = "11111111-1111-4111-8111-111111111111"
const ATHLETE_USER_ID = "22222222-2222-4222-8222-222222222222"
const STRANGER_ID = "33333333-3333-4333-8333-333333333333"
const ATHLETE_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"

function baseDb(overrides: Partial<FakeDb> = {}): FakeDb {
  return {
    athletes: [
      {
        id: ATHLETE_ID,
        coach_id: COACH_ID,
        user_id: ATHLETE_USER_ID,
        modality: "triathlon",
        includes_gym: false,
        weekly_hours_target: 8,
        coach_notes: "n/a",
      },
    ],
    athlete_field_history: [],
    profiles: [
      { id: COACH_ID, display_name: "Coach Pepe" },
      { id: ATHLETE_USER_ID, display_name: "Atleta Ana" },
    ],
    ...overrides,
  }
}

/* -------------------------------------------------------------------------- */
/* upsertAthleteField                                                          */
/* -------------------------------------------------------------------------- */

describe("upsertAthleteField", () => {
  it("coach actualiza modality → history row con role='coach'", async () => {
    const db = baseDb()
    const result = await upsertAthleteField(
      { athleteId: ATHLETE_ID, field: "modality", value: "cycling_only" },
      { client: makeClient(db), userId: COACH_ID },
    )
    expect(result).toEqual({ ok: true, updated_by_role: "coach" })
    expect(db.athletes[0].modality).toBe("cycling_only")
    expect(db.athlete_field_history).toHaveLength(1)
    expect(db.athlete_field_history[0]).toMatchObject({
      athlete_id: ATHLETE_ID,
      field_name: "modality",
      old_value: "triathlon",
      new_value: "cycling_only",
      updated_by: COACH_ID,
      updated_by_role: "coach",
    })
  })

  it("athlete (user_id match) actualiza modality → history + role='athlete'", async () => {
    const db = baseDb()
    const result = await upsertAthleteField(
      { athleteId: ATHLETE_ID, field: "weekly_hours_target", value: 12 },
      { client: makeClient(db), userId: ATHLETE_USER_ID },
    )
    expect(result).toEqual({ ok: true, updated_by_role: "athlete" })
    expect(db.athletes[0].weekly_hours_target).toBe(12)
    expect(db.athlete_field_history[0]).toMatchObject({
      field_name: "weekly_hours_target",
      old_value: 8,
      new_value: 12,
      updated_by_role: "athlete",
    })
  })

  it("athlete intenta actualizar coach_only field → error 403", async () => {
    const db = baseDb()
    const result = await upsertAthleteField(
      { athleteId: ATHLETE_ID, field: "coach_notes", value: "hack" },
      { client: makeClient(db), userId: ATHLETE_USER_ID },
    )
    expect(result.ok).toBe(false)
    // No se modificó nada.
    expect(db.athletes[0].coach_notes).toBe("n/a")
    expect(db.athlete_field_history).toHaveLength(0)
  })

  it("usuario sin coach_id ni user_id match → error 403", async () => {
    const db = baseDb()
    const result = await upsertAthleteField(
      { athleteId: ATHLETE_ID, field: "modality", value: "cycling_only" },
      { client: makeClient(db), userId: STRANGER_ID },
    )
    expect(result).toEqual({
      ok: false,
      error: "No tienes permiso para editar este atleta.",
    })
    expect(db.athletes[0].modality).toBe("triathlon")
    expect(db.athlete_field_history).toHaveLength(0)
  })

  it("field no editable → 400 validation", async () => {
    const db = baseDb()
    const result = await upsertAthleteField(
      { athleteId: ATHLETE_ID, field: "first_name", value: "Pepa" },
      { client: makeClient(db), userId: COACH_ID },
    )
    expect(result.ok).toBe(false)
    expect(db.athlete_field_history).toHaveLength(0)
  })

  it("old_value se captura correctamente al cambiar", async () => {
    const db = baseDb()
    await upsertAthleteField(
      { athleteId: ATHLETE_ID, field: "weekly_hours_target", value: 10 },
      { client: makeClient(db), userId: COACH_ID },
    )
    expect(db.athlete_field_history[0].old_value).toBe(8)
    expect(db.athlete_field_history[0].new_value).toBe(10)
  })

  it("new_value = null permitido (clearing campo)", async () => {
    const db = baseDb()
    const result = await upsertAthleteField(
      { athleteId: ATHLETE_ID, field: "weekly_hours_target", value: null },
      { client: makeClient(db), userId: COACH_ID },
    )
    expect(result.ok).toBe(true)
    expect(db.athletes[0].weekly_hours_target).toBeNull()
    expect(db.athlete_field_history[0].new_value).toBeNull()
  })

  it("error RPC → devuelve error sin tocar state", async () => {
    const db = baseDb({
      rpcError: { message: "DB unavailable" },
    })
    const result = await upsertAthleteField(
      { athleteId: ATHLETE_ID, field: "modality", value: "cycling_only" },
      { client: makeClient(db), userId: COACH_ID },
    )
    expect(result.ok).toBe(false)
    // El estado de athletes no cambia (mock RPC corta antes de tocar).
    expect(db.athletes[0].modality).toBe("triathlon")
    expect(db.athlete_field_history).toHaveLength(0)
  })

  it("revalidatePath se llama con /athletes/[id] y /perfil tras éxito", async () => {
    const db = baseDb()
    await upsertAthleteField(
      { athleteId: ATHLETE_ID, field: "modality", value: "cycling_only" },
      { client: makeClient(db), userId: COACH_ID },
    )
    const calls = revalidateSpy.mock.calls.map((c) => c[0])
    expect(calls).toContain(`/athletes/${ATHLETE_ID}`)
    expect(calls).toContain("/perfil")
  })

  it("múltiples cambios consecutivos → múltiples rows en history", async () => {
    const db = baseDb()
    const client = makeClient(db)
    await upsertAthleteField(
      { athleteId: ATHLETE_ID, field: "modality", value: "cycling_only" },
      { client, userId: COACH_ID },
    )
    await upsertAthleteField(
      { athleteId: ATHLETE_ID, field: "modality", value: "running_only" },
      { client, userId: ATHLETE_USER_ID },
    )
    await upsertAthleteField(
      { athleteId: ATHLETE_ID, field: "weekly_hours_target", value: 14 },
      { client, userId: COACH_ID },
    )
    expect(db.athlete_field_history).toHaveLength(3)
    // El segundo cambio: old_value = "cycling_only", new_value = "running_only".
    expect(db.athlete_field_history[1]).toMatchObject({
      old_value: "cycling_only",
      new_value: "running_only",
      updated_by_role: "athlete",
    })
  })
})

/* -------------------------------------------------------------------------- */
/* Validación por campo (defense-in-depth)                                     */
/* -------------------------------------------------------------------------- */

describe("upsertAthleteField — validación por campo", () => {
  it("modality con valor inválido 'running' → 400", async () => {
    const db = baseDb()
    const result = await upsertAthleteField(
      { athleteId: ATHLETE_ID, field: "modality", value: "running" },
      { client: makeClient(db), userId: COACH_ID },
    )
    expect(result.ok).toBe(false)
    expect(db.athletes[0].modality).toBe("triathlon")
    expect(db.athlete_field_history).toHaveLength(0)
  })

  it("weekly_hours_target=999 excede max 100 → 400", async () => {
    const db = baseDb()
    const result = await upsertAthleteField(
      { athleteId: ATHLETE_ID, field: "weekly_hours_target", value: 999 },
      { client: makeClient(db), userId: COACH_ID },
    )
    expect(result.ok).toBe(false)
    expect(db.athletes[0].weekly_hours_target).toBe(8)
  })

  it("weekly_hours_target negativo → 400", async () => {
    const db = baseDb()
    const result = await upsertAthleteField(
      { athleteId: ATHLETE_ID, field: "weekly_hours_target", value: -5 },
      { client: makeClient(db), userId: COACH_ID },
    )
    expect(result.ok).toBe(false)
  })

  it("available_days con valor 8 (>7) → 400", async () => {
    const db = baseDb()
    const result = await upsertAthleteField(
      { athleteId: ATHLETE_ID, field: "available_days", value: [1, 2, 8] },
      { client: makeClient(db), userId: COACH_ID },
    )
    expect(result.ok).toBe(false)
    expect(db.athlete_field_history).toHaveLength(0)
  })

  it("available_days válido [1,3,5] → OK", async () => {
    const db = baseDb()
    const result = await upsertAthleteField(
      { athleteId: ATHLETE_ID, field: "available_days", value: [1, 3, 5] },
      { client: makeClient(db), userId: COACH_ID },
    )
    expect(result.ok).toBe(true)
  })

  it("birthdate con formato inválido '01-01-1990' → 400", async () => {
    const db = baseDb()
    const result = await upsertAthleteField(
      { athleteId: ATHLETE_ID, field: "birthdate", value: "01-01-1990" },
      { client: makeClient(db), userId: COACH_ID },
    )
    expect(result.ok).toBe(false)
  })

  it("birthdate ISO 'YYYY-MM-DD' → OK", async () => {
    const db = baseDb()
    const result = await upsertAthleteField(
      { athleteId: ATHLETE_ID, field: "birthdate", value: "1990-05-15" },
      { client: makeClient(db), userId: COACH_ID },
    )
    expect(result.ok).toBe(true)
  })

  it("coach_notes con >2000 chars → 400", async () => {
    const db = baseDb()
    const big = "x".repeat(2001)
    const result = await upsertAthleteField(
      { athleteId: ATHLETE_ID, field: "coach_notes", value: big },
      { client: makeClient(db), userId: COACH_ID },
    )
    expect(result.ok).toBe(false)
    expect(db.athletes[0].coach_notes).toBe("n/a")
  })

  it("recovery_cycle_weeks=1 fuera de rango [2,8] → 400", async () => {
    const db = baseDb()
    const result = await upsertAthleteField(
      { athleteId: ATHLETE_ID, field: "recovery_cycle_weeks", value: 1 },
      { client: makeClient(db), userId: COACH_ID },
    )
    expect(result.ok).toBe(false)
  })

  it("includes_gym = boolean → OK", async () => {
    const db = baseDb()
    const result = await upsertAthleteField(
      { athleteId: ATHLETE_ID, field: "includes_gym", value: true },
      { client: makeClient(db), userId: COACH_ID },
    )
    expect(result.ok).toBe(true)
    expect(db.athletes[0].includes_gym).toBe(true)
  })

  it("includes_gym = string 'yes' → 400 (type check)", async () => {
    const db = baseDb()
    const result = await upsertAthleteField(
      { athleteId: ATHLETE_ID, field: "includes_gym", value: "yes" },
      { client: makeClient(db), userId: COACH_ID },
    )
    expect(result.ok).toBe(false)
  })
})

/* -------------------------------------------------------------------------- */
/* fetchAthleteWithFieldOrigins                                                */
/* -------------------------------------------------------------------------- */

describe("fetchAthleteWithFieldOrigins", () => {
  it("athlete sin history → field_origins vacío", async () => {
    const db = baseDb()
    const result = await fetchAthleteWithFieldOrigins(
      { athleteId: ATHLETE_ID },
      { client: makeClient(db), userId: COACH_ID },
    )
    expect(result).not.toBeNull()
    expect(result!.athlete?.id).toBe(ATHLETE_ID)
    expect(result!.field_origins).toEqual({})
  })

  it("athlete con cambios mixtos coach+athlete → cada field con su rol correcto", async () => {
    const db = baseDb({
      athlete_field_history: [
        {
          id: 1,
          athlete_id: ATHLETE_ID,
          field_name: "modality",
          old_value: null,
          new_value: "triathlon",
          updated_by: COACH_ID,
          updated_by_role: "coach",
          updated_at: "2026-01-01T10:00:00Z",
        },
        // Cambio más reciente del mismo field por el athlete.
        {
          id: 2,
          athlete_id: ATHLETE_ID,
          field_name: "modality",
          old_value: "triathlon",
          new_value: "cycling_only",
          updated_by: ATHLETE_USER_ID,
          updated_by_role: "athlete",
          updated_at: "2026-02-01T10:00:00Z",
        },
        {
          id: 3,
          athlete_id: ATHLETE_ID,
          field_name: "weekly_hours_target",
          old_value: null,
          new_value: 10,
          updated_by: COACH_ID,
          updated_by_role: "coach",
          updated_at: "2026-01-15T10:00:00Z",
        },
      ],
    })
    const result = await fetchAthleteWithFieldOrigins(
      { athleteId: ATHLETE_ID },
      { client: makeClient(db), userId: COACH_ID },
    )
    expect(result).not.toBeNull()
    expect(result!.field_origins.modality).toMatchObject({
      field_name: "modality",
      updated_by_role: "athlete",
      updated_by_name: "Atleta Ana",
    })
    expect(result!.field_origins.weekly_hours_target).toMatchObject({
      field_name: "weekly_hours_target",
      updated_by_role: "coach",
      updated_by_name: "Coach Pepe",
    })
  })

  it("updated_by_name viene de profiles.display_name", async () => {
    const db = baseDb({
      profiles: [
        { id: COACH_ID, display_name: "Mister X" },
        { id: ATHLETE_USER_ID, display_name: null },
      ],
      athlete_field_history: [
        {
          id: 1,
          athlete_id: ATHLETE_ID,
          field_name: "modality",
          old_value: null,
          new_value: "cycling_only",
          updated_by: COACH_ID,
          updated_by_role: "coach",
          updated_at: "2026-01-01T10:00:00Z",
        },
      ],
    })
    const result = await fetchAthleteWithFieldOrigins(
      { athleteId: ATHLETE_ID },
      { client: makeClient(db), userId: COACH_ID },
    )
    expect(result!.field_origins.modality.updated_by_name).toBe("Mister X")
  })

  it("RLS: atleta no encontrado (no autorizado) → null", async () => {
    const db = baseDb({ athletes: [] })
    const result = await fetchAthleteWithFieldOrigins(
      { athleteId: ATHLETE_ID },
      { client: makeClient(db), userId: STRANGER_ID },
    )
    expect(result).toBeNull()
  })

  it("Guard explícito: stranger autenticado pero no coach/athlete → null", async () => {
    // El athlete existe en DB pero el caller no es ni coach ni user_id.
    const db = baseDb()
    const result = await fetchAthleteWithFieldOrigins(
      { athleteId: ATHLETE_ID },
      { client: makeClient(db), userId: STRANGER_ID },
    )
    expect(result).toBeNull()
  })
})

/* -------------------------------------------------------------------------- */
/* fetchFieldHistory                                                           */
/* -------------------------------------------------------------------------- */

describe("fetchFieldHistory", () => {
  it("devuelve historial ordenado por updated_at DESC", async () => {
    const db = baseDb({
      athlete_field_history: [
        {
          id: 1,
          athlete_id: ATHLETE_ID,
          field_name: "modality",
          old_value: null,
          new_value: "triathlon",
          updated_by: COACH_ID,
          updated_by_role: "coach",
          updated_at: "2026-01-01T10:00:00Z",
        },
        {
          id: 2,
          athlete_id: ATHLETE_ID,
          field_name: "modality",
          old_value: "triathlon",
          new_value: "cycling_only",
          updated_by: ATHLETE_USER_ID,
          updated_by_role: "athlete",
          updated_at: "2026-03-01T10:00:00Z",
        },
        {
          id: 3,
          athlete_id: ATHLETE_ID,
          field_name: "modality",
          old_value: "cycling_only",
          new_value: "running_only",
          updated_by: COACH_ID,
          updated_by_role: "coach",
          updated_at: "2026-02-01T10:00:00Z",
        },
      ],
    })
    const rows = await fetchFieldHistory(
      { athleteId: ATHLETE_ID, field: "modality", limit: 20 },
      { client: makeClient(db), userId: COACH_ID },
    )
    expect(rows.map((r) => r.id)).toEqual([2, 3, 1])
    expect(rows[0].updated_by_name).toBe("Atleta Ana")
    expect(rows[1].updated_by_name).toBe("Coach Pepe")
  })

  it("respeta el limit", async () => {
    const rows: HistoryRow[] = Array.from({ length: 5 }, (_, i) => ({
      id: i + 1,
      athlete_id: ATHLETE_ID,
      field_name: "modality",
      old_value: null,
      new_value: `v${i}`,
      updated_by: COACH_ID,
      updated_by_role: "coach",
      updated_at: `2026-01-0${i + 1}T10:00:00Z`,
    }))
    const db = baseDb({ athlete_field_history: rows })
    const out = await fetchFieldHistory(
      { athleteId: ATHLETE_ID, field: "modality", limit: 2 },
      { client: makeClient(db), userId: COACH_ID },
    )
    expect(out).toHaveLength(2)
  })

  it("filtra por field concreto", async () => {
    const db = baseDb({
      athlete_field_history: [
        {
          id: 1,
          athlete_id: ATHLETE_ID,
          field_name: "modality",
          old_value: null,
          new_value: "triathlon",
          updated_by: COACH_ID,
          updated_by_role: "coach",
          updated_at: "2026-01-01T10:00:00Z",
        },
        {
          id: 2,
          athlete_id: ATHLETE_ID,
          field_name: "weekly_hours_target",
          old_value: null,
          new_value: 10,
          updated_by: COACH_ID,
          updated_by_role: "coach",
          updated_at: "2026-02-01T10:00:00Z",
        },
      ],
    })
    const out = await fetchFieldHistory(
      { athleteId: ATHLETE_ID, field: "modality", limit: 20 },
      { client: makeClient(db), userId: COACH_ID },
    )
    expect(out).toHaveLength(1)
    expect(out[0].id).toBe(1)
  })

  it("history vacío → []", async () => {
    const db = baseDb()
    const out = await fetchFieldHistory(
      { athleteId: ATHLETE_ID, field: "modality", limit: 20 },
      { client: makeClient(db), userId: COACH_ID },
    )
    expect(out).toEqual([])
  })

  it("Guard explícito: stranger → [] aunque history exista", async () => {
    const db = baseDb({
      athlete_field_history: [
        {
          id: 1,
          athlete_id: ATHLETE_ID,
          field_name: "modality",
          old_value: null,
          new_value: "triathlon",
          updated_by: COACH_ID,
          updated_by_role: "coach",
          updated_at: "2026-01-01T10:00:00Z",
        },
      ],
    })
    const out = await fetchFieldHistory(
      { athleteId: ATHLETE_ID, field: "modality", limit: 20 },
      { client: makeClient(db), userId: STRANGER_ID },
    )
    expect(out).toEqual([])
  })
})
