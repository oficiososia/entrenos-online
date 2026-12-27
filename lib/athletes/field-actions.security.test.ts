/**
 * Tests defensivos de seguridad para lib/athletes/field-actions.ts
 *
 * Foco: garantizar que las server actions implementan autorización correcta
 * y que la validación de entrada bloquea casos maliciosos. La RLS de la DB
 * actúa como segunda capa, pero la action DEBE devolver 403 antes de tocar
 * la DB en todos los casos de coach/atleta cruzados.
 *
 * Tras BD hardening:
 *  - `upsertAthleteField` llama a la RPC atómica `upsert_athlete_field_atomic`
 *    en lugar de UPDATE + INSERT secuencial. El fake client mockea `.rpc(...)`.
 *  - Schemas por campo estricto: modality enum, hours bounds, etc.
 *  - Guards explícitos en fetchers (coach_id/user_id antes del SELECT).
 *
 * Categorías:
 *  - Authorization (8 tests)
 *  - Input validation (4 tests)
 *  - Edge cases (2 tests)
 *  - Defense-in-depth sequence (1 test)
 */

import { describe, it, expect, vi, beforeEach } from "vitest"

import {
  upsertAthleteField,
  fetchAthleteWithFieldOrigins,
} from "@/lib/athletes/field-actions"

/* -------------------------------------------------------------------------- */
/* Mocks runtime                                                               */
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
    throw new Error("createClient should not be called in security tests")
  },
}))

beforeEach(() => {
  revalidateSpy.mockReset()
})

/* -------------------------------------------------------------------------- */
/* Fluent fake supabase con soporte de RPC                                     */
/* -------------------------------------------------------------------------- */

interface AthleteRow {
  id: string
  coach_id: string | null
  user_id: string | null
  modality?: string | null
  includes_gym?: boolean | null
  weekly_hours_target?: number | null
  coach_notes?: string | null
  notes?: string | null
  available_days?: number[] | null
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
  errorOn?: { table: string; op?: "select" | "update" | "insert"; message: string }
  /** Si se setea, todas las llamadas RPC fallan con este error. */
  rpcError?: { code?: string; message: string }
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
   * Mock de la RPC atómica `upsert_athlete_field_atomic`.
   * Replica el contrato del PG function (UPDATE + INSERT en transacción).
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
/* Fixtures (dos coaches + dos atletas para cruces)                            */
/* -------------------------------------------------------------------------- */

const COACH_1 = "11111111-1111-4111-8111-111111111111"
const COACH_2 = "22222222-2222-4222-8222-222222222222"
const ATHLETE_USER_1 = "33333333-3333-4333-8333-333333333333"
const ATHLETE_USER_2 = "44444444-4444-4444-8444-444444444444"
const STRANGER = "55555555-5555-4555-8555-555555555555"

const ATHLETE_1_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
const ATHLETE_2_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
const ATHLETE_ORPHAN_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"

function multiCoachDb(): FakeDb {
  return {
    athletes: [
      {
        id: ATHLETE_1_ID,
        coach_id: COACH_1,
        user_id: ATHLETE_USER_1,
        modality: "triathlon",
        weekly_hours_target: 8,
        coach_notes: "secreto-1",
        notes: "vip",
      },
      {
        id: ATHLETE_2_ID,
        coach_id: COACH_2,
        user_id: ATHLETE_USER_2,
        modality: "running_only",
        weekly_hours_target: 6,
        coach_notes: "secreto-2",
      },
      {
        // Atleta sin coach asignado (caso real: athlete sin onboarding completo).
        id: ATHLETE_ORPHAN_ID,
        coach_id: null,
        user_id: ATHLETE_USER_1,
        modality: "cycling_only",
      },
    ],
    athlete_field_history: [],
    profiles: [
      { id: COACH_1, display_name: "Coach 1" },
      { id: COACH_2, display_name: "Coach 2" },
      { id: ATHLETE_USER_1, display_name: "Atleta 1" },
      { id: ATHLETE_USER_2, display_name: "Atleta 2" },
    ],
  }
}

/* -------------------------------------------------------------------------- */
/* Categoría: Authorization                                                    */
/* -------------------------------------------------------------------------- */

describe("Security: authorization checks", () => {
  it("Coach1 NO puede editar atleta de Coach2 → 403 en español", async () => {
    const db = multiCoachDb()
    const result = await upsertAthleteField(
      { athleteId: ATHLETE_2_ID, field: "modality", value: "cycling_only" },
      { client: makeClient(db), userId: COACH_1 },
    )
    expect(result).toEqual({
      ok: false,
      error: "No tienes permiso para editar este atleta.",
    })
    expect(db.athletes[1].modality).toBe("running_only")
    expect(db.athlete_field_history).toHaveLength(0)
  })

  it("Atleta1 NO puede editar perfil de Atleta2 → 403", async () => {
    const db = multiCoachDb()
    const result = await upsertAthleteField(
      { athleteId: ATHLETE_2_ID, field: "weekly_hours_target", value: 12 },
      { client: makeClient(db), userId: ATHLETE_USER_1 },
    )
    expect(result.ok).toBe(false)
    expect(result).toMatchObject({
      error: "No tienes permiso para editar este atleta.",
    })
    expect(db.athletes[1].weekly_hours_target).toBe(6)
    expect(db.athlete_field_history).toHaveLength(0)
  })

  it("Usuario autenticado sin rol (ni coach ni athlete) → 403", async () => {
    const db = multiCoachDb()
    const result = await upsertAthleteField(
      { athleteId: ATHLETE_1_ID, field: "modality", value: "cycling_only" },
      { client: makeClient(db), userId: STRANGER },
    )
    expect(result.ok).toBe(false)
    expect(result).toMatchObject({
      error: "No tienes permiso para editar este atleta.",
    })
    expect(db.athletes[0].modality).toBe("triathlon")
  })

  it("Coach intenta editar atleta sin coach_id asignado → 403", async () => {
    const db = multiCoachDb()
    const result = await upsertAthleteField(
      {
        athleteId: ATHLETE_ORPHAN_ID,
        field: "modality",
        value: "running_only",
      },
      { client: makeClient(db), userId: COACH_1 },
    )
    expect(result.ok).toBe(false)
    expect(result).toMatchObject({
      error: "No tienes permiso para editar este atleta.",
    })
  })

  it("Athlete intenta editar 'coach_notes' → 403 y NO se escribe", async () => {
    const db = multiCoachDb()
    const result = await upsertAthleteField(
      { athleteId: ATHLETE_1_ID, field: "coach_notes", value: "hack" },
      { client: makeClient(db), userId: ATHLETE_USER_1 },
    )
    expect(result.ok).toBe(false)
    expect(db.athletes[0].coach_notes).toBe("secreto-1")
    expect(db.athlete_field_history).toHaveLength(0)
  })

  it("'constraints_notes' ya no es un campo editable (retirado el 12-oct) → rechazado", async () => {
    const db = multiCoachDb()
    const result = await upsertAthleteField(
      { athleteId: ATHLETE_1_ID, field: "constraints_notes" as never, value: "fake" },
      { client: makeClient(db), userId: ATHLETE_USER_1 },
    )
    expect(result.ok).toBe(false)
    expect(db.athlete_field_history).toHaveLength(0)
  })

  it("'notes' ya no es un campo editable (fundido en coach_notes el 12-oct) → rechazado", async () => {
    const db = multiCoachDb()
    const result = await upsertAthleteField(
      { athleteId: ATHLETE_1_ID, field: "notes" as never, value: "owned" },
      { client: makeClient(db), userId: ATHLETE_USER_1 },
    )
    expect(result.ok).toBe(false)
    expect(db.athletes[0].notes).toBe("vip")
  })

  it("Athlete intenta editar field inexistente 'foo_bar' → 400 validation", async () => {
    const db = multiCoachDb()
    const result = await upsertAthleteField(
      { athleteId: ATHLETE_1_ID, field: "foo_bar", value: "anything" },
      { client: makeClient(db), userId: ATHLETE_USER_1 },
    )
    expect(result.ok).toBe(false)
    expect(db.athlete_field_history).toHaveLength(0)
  })
})

/* -------------------------------------------------------------------------- */
/* Categoría: Input validation                                                 */
/* -------------------------------------------------------------------------- */

describe("Security: input validation", () => {
  it("field_name con SQL injection 'modality; DROP TABLE' → bloqueado por validación", async () => {
    const db = multiCoachDb()
    const result = await upsertAthleteField(
      {
        athleteId: ATHLETE_1_ID,
        field: "modality; DROP TABLE athletes;--",
        value: "x",
      },
      { client: makeClient(db), userId: COACH_1 },
    )
    expect(result.ok).toBe(false)
    expect(db.athletes[0].modality).toBe("triathlon")
    expect(db.athlete_field_history).toHaveLength(0)
  })

  it("athleteId no es UUID válido → 400", async () => {
    const db = multiCoachDb()
    const result = await upsertAthleteField(
      { athleteId: "not-a-uuid", field: "modality", value: "triathlon" },
      { client: makeClient(db), userId: COACH_1 },
    )
    expect(result.ok).toBe(false)
    expect(db.athlete_field_history).toHaveLength(0)
  })

  it("JSON injection en value ({ $ne: null }) bloqueada por schema por campo", async () => {
    const db = multiCoachDb()
    const maliciousValue = { $ne: null, __proto__: "evil" } as unknown
    const result = await upsertAthleteField(
      {
        athleteId: ATHLETE_1_ID,
        field: "available_days",
        value: maliciousValue,
      },
      { client: makeClient(db), userId: COACH_1 },
    )
    // available_days exige array de int(1..7) → objeto plano rechazado.
    expect(result.ok).toBe(false)
    expect(db.athlete_field_history).toHaveLength(0)
    // Defensa en runtime: prototype no contaminado.
    expect(({} as Record<string, unknown>).$ne).toBeUndefined()
  })

  it("field con caracteres especiales / unicode raro → bloqueado", async () => {
    const db = multiCoachDb()
    const result = await upsertAthleteField(
      {
        athleteId: ATHLETE_1_ID,
        field: "modality ‮",
        value: "triathlon",
      },
      { client: makeClient(db), userId: COACH_1 },
    )
    expect(result.ok).toBe(false)
    expect(db.athletes[0].modality).toBe("triathlon")
  })

  it("modality con valor fuera del enum 'maraton' → 400", async () => {
    const db = multiCoachDb()
    const result = await upsertAthleteField(
      { athleteId: ATHLETE_1_ID, field: "modality", value: "maraton" },
      { client: makeClient(db), userId: COACH_1 },
    )
    expect(result.ok).toBe(false)
    expect(db.athletes[0].modality).toBe("triathlon")
  })

  it("weekly_hours_target con valor 10000 (DoS via large number) → 400", async () => {
    const db = multiCoachDb()
    const result = await upsertAthleteField(
      { athleteId: ATHLETE_1_ID, field: "weekly_hours_target", value: 10000 },
      { client: makeClient(db), userId: COACH_1 },
    )
    expect(result.ok).toBe(false)
    expect(db.athletes[0].weekly_hours_target).toBe(8)
  })

  it("coach_notes no se guarda por aquí ni siquiera el coach (dejaría rastro en el historial)", async () => {
    const db = multiCoachDb()
    const result = await upsertAthleteField(
      { athleteId: ATHLETE_1_ID, field: "coach_notes", value: "nota" },
      { client: makeClient(db), userId: COACH_1 },
    )
    expect(result.ok).toBe(false)
    expect(db.athletes[0].coach_notes).toBe("secreto-1")
    expect(db.athlete_field_history).toHaveLength(0)
  })
})

/* -------------------------------------------------------------------------- */
/* Categoría: Edge cases                                                       */
/* -------------------------------------------------------------------------- */

describe("Security: edge cases", () => {
  it("RPC falla → action devuelve error y NO hay history huérfano", async () => {
    const db = multiCoachDb()
    db.rpcError = { message: "transaction failure" }
    const result = await upsertAthleteField(
      { athleteId: ATHLETE_1_ID, field: "modality", value: "cycling_only" },
      { client: makeClient(db), userId: COACH_1 },
    )
    expect(result.ok).toBe(false)
    // El estado no se modifica (la RPC es atómica — fallo = nada cambia).
    expect(db.athletes[0].modality).toBe("triathlon")
    expect(db.athlete_field_history).toHaveLength(0)
  })

  it("fetchAthleteWithFieldOrigins con athlete que no te pertenece → null (guard explícito)", async () => {
    // El athlete existe pero el caller no es ni coach ni user_id.
    const db = multiCoachDb()
    const result = await fetchAthleteWithFieldOrigins(
      { athleteId: ATHLETE_1_ID },
      { client: makeClient(db), userId: STRANGER },
    )
    expect(result).toBeNull()
  })
})

/* -------------------------------------------------------------------------- */
/* Categoría: Defense in depth — sequence checks                               */
/* -------------------------------------------------------------------------- */

describe("Security: consecutive request sequence", () => {
  it("403, 403, 200: cada intento responde de forma independiente y correcta", async () => {
    const db = multiCoachDb()
    const client = makeClient(db)

    // Intento 1: COACH_1 contra atleta de COACH_2 → 403.
    const r1 = await upsertAthleteField(
      { athleteId: ATHLETE_2_ID, field: "modality", value: "triathlon" },
      { client, userId: COACH_1 },
    )
    expect(r1.ok).toBe(false)

    // Intento 2: ATHLETE_USER_2 contra atleta1 → 403.
    const r2 = await upsertAthleteField(
      { athleteId: ATHLETE_1_ID, field: "modality", value: "running_only" },
      { client, userId: ATHLETE_USER_2 },
    )
    expect(r2.ok).toBe(false)

    // Intento 3: COACH_1 contra su propio atleta → OK.
    const r3 = await upsertAthleteField(
      { athleteId: ATHLETE_1_ID, field: "modality", value: "cycling_only" },
      { client, userId: COACH_1 },
    )
    expect(r3).toEqual({ ok: true, updated_by_role: "coach" })
    expect(db.athletes[0].modality).toBe("cycling_only")
    // Sólo un history row (el de COACH_1, los 403 no escribieron).
    expect(db.athlete_field_history).toHaveLength(1)
    expect(db.athlete_field_history[0].updated_by).toBe(COACH_1)
  })
})
