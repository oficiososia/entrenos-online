/**
 * family-progress.test.ts
 *
 * Verifica los dos bugs críticos corregidos:
 *
 * (a) BUG 2 — fetchFamilyContext / resolveCurrentPeldano NO escriben en DB.
 *     El path de lectura nunca debe llamar rpc() ni insert()/upsert().
 *
 * (b) BUG 4 — La inferencia toma el variation_index correcto de la familia
 *     pedida y no el de otra familia distinta.
 */

import { describe, it, expect, vi, beforeEach } from "vitest"
import { fetchFamilyContext, resolveCurrentPeldano, updateFamilyProgress } from "./family-progress"
import type { SupabaseClient } from "@supabase/supabase-js"

// ---------------------------------------------------------------------------
// Helpers para construir un mock de supabase mínimo
// ---------------------------------------------------------------------------

/** Construye un builder encadenable que resuelve con `value` al final */
function chainable(value: unknown) {
  const obj: Record<string, unknown> = {}
  const methods = ["select", "eq", "in", "gte", "not", "maybeSingle", "single"]
  for (const m of methods) {
    obj[m] = () => obj
  }
  // Último then → devuelve la Promise con el valor
  obj["then"] = (resolve: (v: unknown) => unknown) => Promise.resolve(value).then(resolve)
  return obj
}

/** Crea un mock de supabase con respuestas configurables por tabla */
function makeSupabaseMock(
  tableResponses: Record<string, unknown>,
  rpcSpy: ReturnType<typeof vi.fn>,
): SupabaseClient {
  const fromSpy = vi.fn((table: string) => {
    const response = tableResponses[table] ?? { data: null, error: null }
    return chainable(response)
  })

  return {
    from: fromSpy,
    rpc: rpcSpy,
  } as unknown as SupabaseClient
}

// ---------------------------------------------------------------------------
// Constantes de test
// ---------------------------------------------------------------------------

const ATHLETE_ID = "athlete-uuid-1"
const FAMILY_A = "family-uuid-aaa"
const FAMILY_B = "family-uuid-bbb"

// ---------------------------------------------------------------------------
// (a) fetchFamilyContext NO llama rpc() ni funciones de escritura
// ---------------------------------------------------------------------------

describe("fetchFamilyContext — solo lectura, sin escritura en DB", () => {
  let rpcSpy: ReturnType<typeof vi.fn>

  beforeEach(() => {
    rpcSpy = vi.fn()
  })

  it("no llama rpc() cuando todas las familias tienen registro explícito", async () => {
    const supabase = makeSupabaseMock(
      {
        athlete_family_progress: {
          data: [
            { family_id: FAMILY_A, current_level: 5 },
            { family_id: FAMILY_B, current_level: 3 },
          ],
          error: null,
        },
      },
      rpcSpy,
    )

    const ctx = await fetchFamilyContext(ATHLETE_ID, [FAMILY_A, FAMILY_B], supabase)

    expect(rpcSpy).not.toHaveBeenCalled()
    expect(ctx.progressByFamily.get(FAMILY_A)).toBe(5)
    expect(ctx.progressByFamily.get(FAMILY_B)).toBe(3)
  })

  it("no llama rpc() cuando no hay registro explícito (inferencia por fallback)", async () => {
    // athlete_family_progress sin registros → inferencia por assignments (vacía)
    // → inferencia por discipline_level (sin datos) → fallback 1
    const supabase = makeSupabaseMock(
      {
        athlete_family_progress: { data: [], error: null },
        periodizations: { data: [], error: null },
        workout_families: { data: null, error: null },
        athlete_discipline_levels: { data: null, error: null },
      },
      rpcSpy,
    )

    const ctx = await fetchFamilyContext(ATHLETE_ID, [FAMILY_A], supabase)

    expect(rpcSpy).not.toHaveBeenCalled()
    // Fallback final: nivel 1
    expect(ctx.progressByFamily.get(FAMILY_A)).toBe(1)
  })

  it("no llama rpc() cuando infiere desde assignments (nivel > 1)", async () => {
    // Simular: no hay registro explícito → inferir desde assignments
    // Hay periodizations → mesocycles → microcycles → assignments → workouts
    // El workout pertenece a FAMILY_A con variation_index = 7
    const supabase = makeSupabaseMock(
      {
        athlete_family_progress: { data: [], error: null },
        periodizations: { data: [{ id: "p1" }], error: null },
        mesocycles: { data: [{ id: "m1" }], error: null },
        microcycles: { data: [{ id: "mc1" }], error: null },
        workout_assignments: { data: [{ workout_id: 101 }], error: null },
        workouts: {
          data: [
            {
              id: 101,
              variation_index: 7,
              workout_blocks: [{ family_id: FAMILY_A }],
            },
          ],
          error: null,
        },
      },
      rpcSpy,
    )

    const ctx = await fetchFamilyContext(ATHLETE_ID, [FAMILY_A], supabase)

    expect(rpcSpy).not.toHaveBeenCalled()
    expect(ctx.progressByFamily.get(FAMILY_A)).toBe(7)
  })
})

// ---------------------------------------------------------------------------
// (b) inferencia toma el variation_index de la familia correcta, no de otra
// ---------------------------------------------------------------------------

describe("resolveCurrentPeldano — filtro por familia correcto (bug 4)", () => {
  let rpcSpy: ReturnType<typeof vi.fn>

  beforeEach(() => {
    rpcSpy = vi.fn()
  })

  it("retorna max variation_index solo de FAMILY_A aunque haya workouts de FAMILY_B con índice mayor", async () => {
    // Hay dos workouts en el conjunto de asignaciones recientes:
    //   workout 101 → pertenece a FAMILY_A, variation_index = 4
    //   workout 102 → pertenece a FAMILY_B, variation_index = 9  ← NO debe contaminar
    const supabase = makeSupabaseMock(
      {
        athlete_family_progress: { data: null, error: null },
        periodizations: { data: [{ id: "p1" }], error: null },
        mesocycles: { data: [{ id: "m1" }], error: null },
        microcycles: { data: [{ id: "mc1" }], error: null },
        workout_assignments: {
          data: [{ workout_id: 101 }, { workout_id: 102 }],
          error: null,
        },
        workouts: {
          data: [
            {
              id: 101,
              variation_index: 4,
              workout_blocks: [{ family_id: FAMILY_A }],
            },
            {
              id: 102,
              variation_index: 9,
              workout_blocks: [{ family_id: FAMILY_B }], // familia DISTINTA
            },
          ],
          error: null,
        },
      },
      rpcSpy,
    )

    const level = await resolveCurrentPeldano(ATHLETE_ID, FAMILY_A, supabase)

    // Debe devolver 4 (de FAMILY_A), no 9 (de FAMILY_B)
    expect(level).toBe(4)
    // Y no debe haber escrito nada
    expect(rpcSpy).not.toHaveBeenCalled()
  })

  it("retorna 1 (fallback) cuando ningún workout asignado pertenece a la familia pedida", async () => {
    // Todos los workouts son de FAMILY_B — ninguno de FAMILY_A
    const supabase = makeSupabaseMock(
      {
        athlete_family_progress: { data: null, error: null },
        periodizations: { data: [{ id: "p1" }], error: null },
        mesocycles: { data: [{ id: "m1" }], error: null },
        microcycles: { data: [{ id: "mc1" }], error: null },
        workout_assignments: { data: [{ workout_id: 200 }], error: null },
        workouts: {
          data: [
            {
              id: 200,
              variation_index: 8,
              workout_blocks: [{ family_id: FAMILY_B }],
            },
          ],
          error: null,
        },
        workout_families: { data: null, error: null },   // sin familia → sin disciplina
      },
      rpcSpy,
    )

    const level = await resolveCurrentPeldano(ATHLETE_ID, FAMILY_A, supabase)

    // No hay datos para FAMILY_A → fallback 1
    expect(level).toBe(1)
    expect(rpcSpy).not.toHaveBeenCalled()
  })

  it("toma el MÁXIMO variation_index de entre varios workouts de la misma familia", async () => {
    const supabase = makeSupabaseMock(
      {
        athlete_family_progress: { data: null, error: null },
        periodizations: { data: [{ id: "p1" }], error: null },
        mesocycles: { data: [{ id: "m1" }], error: null },
        microcycles: { data: [{ id: "mc1" }], error: null },
        workout_assignments: {
          data: [{ workout_id: 10 }, { workout_id: 11 }, { workout_id: 12 }],
          error: null,
        },
        workouts: {
          data: [
            { id: 10, variation_index: 3, workout_blocks: [{ family_id: FAMILY_A }] },
            { id: 11, variation_index: 6, workout_blocks: [{ family_id: FAMILY_A }] },
            { id: 12, variation_index: 5, workout_blocks: [{ family_id: FAMILY_A }] },
          ],
          error: null,
        },
      },
      rpcSpy,
    )

    const level = await resolveCurrentPeldano(ATHLETE_ID, FAMILY_A, supabase)

    expect(level).toBe(6)
    expect(rpcSpy).not.toHaveBeenCalled()
  })

  it("respeta el registro explícito en athlete_family_progress sobre la inferencia", async () => {
    const supabase = makeSupabaseMock(
      {
        // Hay registro explícito en nivel 8
        athlete_family_progress: {
          data: { family_id: FAMILY_A, current_level: 8 },
          error: null,
        },
        // Estos datos NO deben consultarse si hay registro explícito
        periodizations: { data: [{ id: "p1" }], error: null },
      },
      rpcSpy,
    )

    const level = await resolveCurrentPeldano(ATHLETE_ID, FAMILY_A, supabase)

    expect(level).toBe(8)
    expect(rpcSpy).not.toHaveBeenCalled()
  })
})

// ---------------------------------------------------------------------------
// (c) updateFamilyProgress — escritura y clamp 1-10
// ---------------------------------------------------------------------------
//
// Decisión sobre el punto 3 del encargo:
//   deriveProgressAdvances NO está exportada y usa `createClient()` (Next.js server action),
//   por lo que extraerla sería invasivo. En su lugar testeamos `updateFamilyProgress`
//   directamente, que es la función pura de escritura que llama la RPC.
//
// Verificamos:
//   - con advances=[]    → no llama rpc() (guard temprano)
//   - con advance válido → llama rpc() con los args correctos
//   - newLevel < 1       → clampea a 1
//   - newLevel > 10      → clampea a 10

describe("updateFamilyProgress — escritura y clamp 1-10", () => {
  let rpcSpy: ReturnType<typeof vi.fn>

  beforeEach(() => {
    rpcSpy = vi.fn().mockResolvedValue({ data: null, error: null })
  })

  it("con advances=[] no llama rpc() en absoluto", async () => {
    const supabase = makeSupabaseMock({}, rpcSpy)

    await updateFamilyProgress(ATHLETE_ID, [], supabase)

    expect(rpcSpy).not.toHaveBeenCalled()
  })

  it("con un advance válido llama rpc 'upsert_athlete_family_progress' con los args correctos", async () => {
    const supabase = makeSupabaseMock({}, rpcSpy)

    await updateFamilyProgress(ATHLETE_ID, [
      { familyId: FAMILY_A, newLevel: 5, microcycleId: "mc-uuid-1" },
    ], supabase)

    expect(rpcSpy).toHaveBeenCalledTimes(1)
    expect(rpcSpy).toHaveBeenCalledWith("upsert_athlete_family_progress", {
      p_athlete_id: ATHLETE_ID,
      p_family_id: FAMILY_A,
      p_new_level: 5,
      p_inferred: false,
      p_microcycle_id: "mc-uuid-1",
    })
  })

  it("con N advances llama rpc N veces (una por familia)", async () => {
    const supabase = makeSupabaseMock({}, rpcSpy)

    await updateFamilyProgress(ATHLETE_ID, [
      { familyId: FAMILY_A, newLevel: 3, microcycleId: "mc-1" },
      { familyId: FAMILY_B, newLevel: 7, microcycleId: "mc-1" },
    ], supabase)

    expect(rpcSpy).toHaveBeenCalledTimes(2)
  })

  it("clampea newLevel < 1 a 1 antes de llamar al rpc", async () => {
    const supabase = makeSupabaseMock({}, rpcSpy)

    await updateFamilyProgress(ATHLETE_ID, [
      { familyId: FAMILY_A, newLevel: 0, microcycleId: "mc-1" },
    ], supabase)

    expect(rpcSpy).toHaveBeenCalledTimes(1)
    const callArgs = rpcSpy.mock.calls[0][1]
    expect(callArgs.p_new_level).toBe(1)
  })

  it("clampea newLevel > 10 a 10 antes de llamar al rpc", async () => {
    const supabase = makeSupabaseMock({}, rpcSpy)

    await updateFamilyProgress(ATHLETE_ID, [
      { familyId: FAMILY_A, newLevel: 15, microcycleId: "mc-1" },
    ], supabase)

    expect(rpcSpy).toHaveBeenCalledTimes(1)
    const callArgs = rpcSpy.mock.calls[0][1]
    expect(callArgs.p_new_level).toBe(10)
  })

  it("newLevel en rango válido (1-10) no se altera", async () => {
    const supabase = makeSupabaseMock({}, rpcSpy)

    await updateFamilyProgress(ATHLETE_ID, [
      { familyId: FAMILY_B, newLevel: 10, microcycleId: "mc-2" },
    ], supabase)

    const callArgs = rpcSpy.mock.calls[0][1]
    expect(callArgs.p_new_level).toBe(10)
  })
})
