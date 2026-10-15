/**
 * Tests para lib/library/propagate-family.ts
 *
 * Usa un Supabase "handler fake" inspirado en find-similar-blocks.test.ts.
 * Cada llamada a .from(table) consulta un handler central que devuelve datos
 * según la tabla y la operación.
 *
 * `server-only` está aliasado a un stub vacío en vitest.config.ts.
 * `variation-cache` está mockeado con vi.mock.
 *
 * Cubre:
 * - Familia no encontrada → ok:false con mensaje
 * - Sin canonical_block_id → ok:false con mensaje
 * - CONTENCIÓN: sin scaling_rule calibrada → ok:false, code "no_scaling_rule"
 *   y CERO escrituras (ni Supabase ni regeneración de caché)
 * - Happy path sin locks → ok:true, levelsWritten=9
 * - levelsSkipped=0 cuando no hay locks
 * - onlyLevels=[1,2,3] → como máximo 3 niveles procesados
 * - onlyLevels=[] → 0 niveles procesados
 * - Sin peldaños en canónico → ok:true
 * - Metodología + fase como opciones → ok:true
 * - scaling_rule explícita en la familia → ok:true, levelsWritten=9
 *
 * NOTA (contención, ver lib/library/propagate-family.ts §3): el motor ya NO cae
 * a `defaultScalingRule` cuando la familia no tiene regla. Por eso las familias
 * de estos fixtures llevan `scaling_rule` explícita. Para que los números
 * esperados sigan siendo EXACTAMENTE los de antes, esa regla se construye con
 * `defaultScalingRule(zona, null, null, ancla)` — el mismo valor que producía el
 * fallback eliminado. Así estos tests siguen certificando que, con regla
 * presente, el comportamiento es idéntico al histórico.
 */

import { describe, it, expect, vi, beforeEach } from "vitest"

const { generateAllVariationsMock } = vi.hoisted(() => ({
  generateAllVariationsMock: vi.fn(),
}))

vi.mock("@/lib/library/variation-cache", () => ({
  generateAllVariations: generateAllVariationsMock,
}))

import {
  propagateFamily,
  previewPropagationDeletions,
} from "@/lib/library/propagate-family";
import { esPeldanoDelEntrenador } from "@/lib/library/version-lineage";
import { defaultScalingRule } from "@/lib/library/default-scaling-rule"

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                    */
/* -------------------------------------------------------------------------- */

generateAllVariationsMock.mockResolvedValue({ generated: 10, blockId: 0, combinations: 40 })

beforeEach(() => {
  generateAllVariationsMock.mockClear()
})

const FAMILY_ID = "fam-uuid-0001"
const CANONICAL_BLOCK_ID = 100

/**
 * Regla de escalado CALIBRADA de la familia (modo ABSOLUTO, dimensión "reps").
 *
 * Estos tests miden la MECÁNICA de propagación (qué niveles se derivan, cuáles
 * se saltan, que el ancla no se re-deriva, que la escalera es monótona), no las
 * tablas del motor de escalado. Antes tomaban prestada la salida de
 * `defaultScalingRule("Z4", …)` como regla de ejemplo, lo que los acoplaba a
 * ese módulo: al pasar `defaultScalingRule` a modo RELATIVO con las tablas
 * medidas del entrenador (y a escalar Z4 por MEDIDA en vez de por series),
 * estos tests reventaban por un cambio que no les incumbe.
 *
 * Ahora la regla está CONGELADA aquí como literal — exactamente los valores que
 * producía el histórico (LEVEL_FACTORS_QUALITY × REFERENCE_VALUE(reps) = 10,
 * renormalizado al ancla) — así que las escaleras esperadas más abajo
 * (4,5,5,6,6,7,8,8,9 y N10=12 / N5=8 con ancla 8) siguen siendo las mismas.
 * De paso certifica la RETROCOMPATIBILIDAD: una `scaling_rule` ya persistida en
 * modo absoluto se sigue aplicando igual que siempre.
 */
const FROZEN_ABSOLUTE_BASES: Record<number, readonly number[]> = {
  // ancla 10 → round(10 × f)          f = [0.40,0.47,0.53,0.58,0.64,0.70,0.77,0.84,0.92,1.00]
  10: [4, 5, 5, 6, 6, 7, 8, 8, 9, 10],
  // ancla 8  → round(10 × f / 0.84)
  8: [5, 6, 6, 7, 8, 8, 9, 10, 11, 12],
}

function calibratedRule(anchorLevel: 8 | 10 = 10): Record<string, unknown> {
  const bases = FROZEN_ABSOLUTE_BASES[anchorLevel]
  return {
    weeks: 4,
    deload_week: 4,
    deload_pct: 0.6,
    dimension: "reps",
    // sin `mode` → "absolute" (el modo de las reglas ya persistidas)
    by_level: Object.fromEntries(
      bases.map((base, i) => [`N${i + 1}`, { base, increment: Math.max(0, Math.round(base * 0.1)) }]),
    ),
  }
}

const BASE_FAMILY = {
  id: FAMILY_ID,
  canonical_block_id: CANONICAL_BLOCK_ID,
  scaling_rule: calibratedRule(10),
  discipline_id: 1,
  zone_id: 4,
  objective_id: 1,
  owner_user_id: "user-uuid-0001",
}

const CANONICAL_STRUCTURE = {
  version: 1,
  steps: [
    {
      type: "repeat",
      reps: 10,
      children: [
        { type: "interval", duration_s: 300, target: { zone: "Z4" } },
        { type: "rest", duration_s: 60 },
      ],
    },
  ],
}

const CANONICAL_BLOCK = {
  id: CANONICAL_BLOCK_ID,
  structure: CANONICAL_STRUCTURE,
  level_id: 10,
}

const CANONICAL_PELDANOS = [
  { id: 1000, variation_index: 1, description: "10×5' Z4", structure: CANONICAL_STRUCTURE, structure_status: "parsed" },
  { id: 1001, variation_index: 2, description: "5×10' Z4", structure: CANONICAL_STRUCTURE, structure_status: "parsed" },
]

const LEVEL_ROWS_N1_N9 = Array.from({ length: 9 }, (_, i) => ({ id: i + 1, n: i + 1 }))

/* -------------------------------------------------------------------------- */
/* Fluent fake Supabase                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Crea un Supabase fake a partir de un handler central.
 *
 * El builder de consultas es completamente chainable. Acumula los filtros
 * en un objeto `ctx` y los pasa al handler en el método terminal.
 *
 * Métodos terminales:
 *   - single()       → handler(table, "single", ctx)
 *   - maybeSingle()  → handler(table, "maybeSingle", ctx)
 *   - [await chain]  → handler(table, "list", ctx)  (para .order() directo)
 *
 * Métodos DML:
 *   - insert(data)   → handler(table, "insert", {}, data)
 *   - update(data)   → handler(table, "update", {}, data)
 *   - delete()       → { data: null, error: null }
 *
 * La cadena después de insert() soporta .select().single() para devolver
 * el id del bloque creado.
 */
type Op = "single" | "maybeSingle" | "list" | "insert" | "update" | "delete"
type Handler = (table: string, op: Op, ctx: Record<string, unknown>, data?: unknown) => unknown

function buildSupabaseFake(handler: Handler) {
  function selectChain(table: string, ctx: Record<string, unknown>) {
    const chain = {
      eq(col: string, val: unknown) { ctx[col] = val; return chain },
      lte(_col: string, _val: unknown) { return chain },
      // Pass-through: propagate-family filtra la espina (variation_index IS
      // NOT NULL) — las colgadas ni se propagan ni se borran.
      not(_col: string, _op: string, _val: unknown) { return chain },
      order(_col: string, _opts?: unknown) {
        // order() es terminal — devuelve Promise directamente
        return Promise.resolve(handler(table, "list", { ...ctx }))
      },
      single() { return Promise.resolve(handler(table, "single", { ...ctx })) },
      maybeSingle() { return Promise.resolve(handler(table, "maybeSingle", { ...ctx })) },
    }
    return chain
  }

  function insertChain(table: string, data: unknown) {
    const result = handler(table, "insert", {}, data)
    // Soportar .select().single() después de insert
    return {
      select(..._args: unknown[]) {
        return {
          single() { return Promise.resolve(result) },
          maybeSingle() { return Promise.resolve(result) },
        }
      },
      // También por si se usa directamente como promesa
      then: undefined,
      data: null,
      error: null,
    }
  }

  function dmlChain(_result: unknown = { data: null, error: null }) {
    const chain: Record<string, unknown> = {
      eq(_col: string, _val: unknown) { return chain },
      is(_col: string, _val: unknown) { return chain },
      data: null,
      error: null,
    }
    return chain
  }

  return {
    from(table: string) {
      return {
        select(..._args: unknown[]) {
          return selectChain(table, {})
        },
        insert(data: unknown) {
          return insertChain(table, data)
        },
        update(data: unknown) {
          handler(table, "update", {}, data)
          return dmlChain()
        },
        delete() {
          handler(table, "delete", {})
          return dmlChain()
        },
        upsert(data: unknown) {
          const result = handler(table, "insert", {}, data)
          return insertChain(table, result)
        },
      }
    },
  }
}

/* -------------------------------------------------------------------------- */
/* Handler central por defecto                                                 */
/* -------------------------------------------------------------------------- */

function buildDefaultHandler(opts: {
  familyOverride?: unknown
  canonicalPeldanosOverride?: unknown
  /** level_id → true para simular level_locked */
  lockedLevels?: Set<number>
  /** Código de zona devuelto por la tabla `zones` (default "Z4", tier calidad/medida). */
  zoneCodeOverride?: string
} = {}): Handler {
  let blockIdCounter = 200

  return (table, op, ctx, data) => {
    // ── workout_families ────────────────────────────────────────────────────
    if (table === "workout_families") {
      if (opts.familyOverride !== undefined) return opts.familyOverride
      return { data: BASE_FAMILY, error: null }
    }

    // ── zones ───────────────────────────────────────────────────────────────
    if (table === "zones") {
      return { data: { code: opts.zoneCodeOverride ?? "Z4" }, error: null }
    }

    // ── athlete_levels ──────────────────────────────────────────────────────
    if (table === "athlete_levels") {
      return { data: LEVEL_ROWS_N1_N9, error: null }
    }

    // ── workout_blocks ──────────────────────────────────────────────────────
    if (table === "workout_blocks") {
      if (op === "insert" || op === "update") {
        if (op === "insert") {
          const d = data as Record<string, unknown>
          const newId = ++blockIdCounter
          const levelId = d?.level_id as number | undefined
          const locked = levelId !== undefined && (opts.lockedLevels?.has(levelId) ?? false)
          return { data: { id: newId, level_locked: locked }, error: null }
        }
        return { data: null, error: null }
      }

      // SELECT queries
      if (op === "single") {
        // Canónico por id
        if (ctx["id"] === CANONICAL_BLOCK_ID || Object.keys(ctx).length === 0) {
          return { data: CANONICAL_BLOCK, error: null }
        }
        return { data: CANONICAL_BLOCK, error: null }
      }

      if (op === "maybeSingle") {
        // upsertDerivedBlock: busca por discipline+zone+objective+level
        // Si level_id existe en lockedLevels → bloque ya existente con lock
        const levelId = ctx["level_id"] as number | undefined
        if (levelId !== undefined && opts.lockedLevels?.has(levelId)) {
          return { data: { id: 300 + levelId, level_locked: true }, error: null }
        }
        // No existe → null (se creará via insert)
        return { data: null, error: null }
      }

      // list (no se usa para blocks en el flujo actual)
      return { data: [], error: null }
    }

    // ── workouts ─────────────────────────────────────────────────────────────
    if (table === "workouts") {
      if (op === "insert") {
        return { data: { id: Math.random() * 10000 | 0 }, error: null }
      }
      if (op === "update") {
        return { data: null, error: null }
      }
      if (op === "delete") {
        return { data: null, error: null }
      }
      // SELECT: peldaños del canónico o de bloques derivados
      const blockId = ctx["block_id"] as number | undefined
      if (blockId === CANONICAL_BLOCK_ID) {
        if (opts.canonicalPeldanosOverride !== undefined) return opts.canonicalPeldanosOverride
        return { data: CANONICAL_PELDANOS, error: null }
      }
      // Derivados → no tienen peldaños previos
      return { data: [], error: null }
    }

    // Default
    return { data: null, error: null }
  }
}

type PropagateParam = Parameters<typeof propagateFamily>[1]

/* -------------------------------------------------------------------------- */
/* Tests                                                                       */
/* -------------------------------------------------------------------------- */

describe("propagateFamily — error: familia no encontrada", () => {
  it("devuelve ok:false cuando la familia no existe", async () => {
    const supabase = buildSupabaseFake(buildDefaultHandler({
      familyOverride: { data: null, error: { message: "PGRST116" } },
    }))
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error).toContain(FAMILY_ID)
    }
  })
})

describe("propagateFamily — error: sin canonical_block_id", () => {
  it("devuelve ok:false cuando la familia no tiene canónico", async () => {
    const supabase = buildSupabaseFake(buildDefaultHandler({
      familyOverride: { data: { ...BASE_FAMILY, canonical_block_id: null }, error: null },
    }))
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error).toContain("canonical_block_id")
    }
  })
})

/* -------------------------------------------------------------------------- */
/* CONTENCIÓN: familia sin regla de escalado calibrada                         */
/* -------------------------------------------------------------------------- */

/**
 * Envuelve un handler y registra TODA operación de escritura (insert/update/
 * delete) contra CUALQUIER tabla.
 *
 * Es el instrumento de sabotaje: si el guard de `scaling_rule` desapareciera,
 * `writes` dejaría de estar vacío (el motor entra al bucle de niveles y empieza
 * a insertar bloques y peldaños) y estos tests fallarían.
 */
function spyWrites(inner: Handler): {
  handler: Handler
  writes: Array<{ table: string; op: Op }>
} {
  const writes: Array<{ table: string; op: Op }> = []
  const handler: Handler = (table, op, ctx, data) => {
    if (op === "insert" || op === "update" || op === "delete") writes.push({ table, op })
    return inner(table, op, ctx, data)
  }
  return { handler, writes }
}

/** Familia SIN regla calibrada — el estado de 30 de las 39 familias reales. */
const FAMILY_WITHOUT_RULE = {
  data: { ...BASE_FAMILY, scaling_rule: null },
  error: null,
}

describe("propagateFamily — contención: familia sin regla de escalado calibrada", () => {
  it("devuelve ok:false con code 'no_scaling_rule' y mensaje accionable", async () => {
    const supabase = buildSupabaseFake(
      buildDefaultHandler({ familyOverride: FAMILY_WITHOUT_RULE }),
    )
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.code).toBe("no_scaling_rule")
      expect(result.error).toMatch(/regla de escalado/i)
    }
  })

  it("NO escribe NADA: cero inserts/updates/deletes en cualquier tabla", async () => {
    const { handler, writes } = spyWrites(
      buildDefaultHandler({ familyOverride: FAMILY_WITHOUT_RULE }),
    )
    const supabase = buildSupabaseFake(handler)
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(result.ok).toBe(false)
    expect(writes).toEqual([])
  })

  it("tampoco regenera la caché de variaciones", async () => {
    const supabase = buildSupabaseFake(
      buildDefaultHandler({ familyOverride: FAMILY_WITHOUT_RULE }),
    )
    await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(generateAllVariationsMock).not.toHaveBeenCalled()
  })

  it("sigue sin escribir con anchorLevel/metodología/fase explícitos", async () => {
    // El camino peligroso era justo este: el botón "Adaptar a todos los niveles"
    // llama con anchorLevel del autor y metodología/fase a null.
    const { handler, writes } = spyWrites(
      buildDefaultHandler({ familyOverride: FAMILY_WITHOUT_RULE }),
    )
    const supabase = buildSupabaseFake(handler)
    const result = await propagateFamily(
      FAMILY_ID,
      supabase as unknown as PropagateParam,
      { anchorLevel: 8, methodologyCode: null, phaseCode: null },
    )
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.code).toBe("no_scaling_rule")
    expect(writes).toEqual([])
  })

  it("CON scaling_rule presente el comportamiento es idéntico: propaga y escribe", async () => {
    const { handler, writes } = spyWrites(buildDefaultHandler())
    const supabase = buildSupabaseFake(handler)
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.levelsWritten).toBe(9)
    expect(writes.some((w) => w.table === "workouts" && w.op === "insert")).toBe(true)
    expect(writes.some((w) => w.table === "workout_blocks")).toBe(true)
    expect(generateAllVariationsMock).toHaveBeenCalled()
  })

  it("CON scaling_rule presente produce la MISMA escalera Z4 que antes (4,5,5,6,6,7,8,8,9)", async () => {
    // Valores congelados del histórico: Z4 → LEVEL_FACTORS_QUALITY
    // [0.40 … 1.00] × REFERENCE_VALUE(reps) = 10, anclado en N10.
    // Antes salían del fallback interno; ahora de la regla calibrada de la
    // familia. Mismo número ⇒ mismo comportamiento.
    const { handler, derivedReps } = buildCapturingHandler(calibratedRule(10))
    const supabase = buildSupabaseFake(handler)
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(result.ok).toBe(true)

    const escalera = Array.from({ length: 9 }, (_, i) => derivedReps.get(i + 1))
    expect(escalera).toEqual([4, 5, 5, 6, 6, 7, 8, 8, 9])
    // N10 es el ancla (la semilla): no se re-deriva.
    expect(derivedReps.has(10)).toBe(false)
  })
})

/* -------------------------------------------------------------------------- */
/* AJUSTE DE ALCANCE: defaultRuleProposal (dry-run, gateado por zona + semilla) */
/* -------------------------------------------------------------------------- */

/**
 * "los niveles antes de sembrar hay que evaluar si lo que se propone es
 * correcto y variable" (coach) — el guard `no_scaling_rule` sigue sin escribir
 * NUNCA, pero ahora puede adjuntar una `defaultRuleProposal` calculada
 * (dry-run) para que el caller la muestre al coach vía el flujo YA existente
 * de propuesta→revisión→aceptación (`acceptFamilyScalingRule`).
 */
describe("propagateFamily — defaultRuleProposal (dry-run, sin escritura)", () => {
  it("zona MEDIDA (Z4, calidad) + semilla escalable → adjunta defaultRuleProposal, sigue sin escribir", async () => {
    const { handler, writes } = spyWrites(
      buildDefaultHandler({ familyOverride: FAMILY_WITHOUT_RULE }),
    )
    const supabase = buildSupabaseFake(handler)
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.code).toBe("no_scaling_rule")
    expect(result.defaultRuleProposal).toBeDefined()
    expect(result.defaultRuleProposal?.zoneCode).toBe("Z4")
    expect(result.defaultRuleProposal?.tier).toBe("quality")
    expect(result.defaultRuleProposal?.anchorLevel).toBe(10)
    expect(result.defaultRuleProposal?.rule.mode).toBe("relative")

    // La regla adjunta es EXACTAMENTE la que produce defaultScalingRule — no una
    // aproximación: el caller la pasa tal cual a `acceptFamilyScalingRule`.
    const expectedRule = defaultScalingRule("Z4", null, null, 10)
    expect(result.defaultRuleProposal?.rule).toEqual(expectedRule)

    // Sigue sin escribir NADA — la propuesta es puro cálculo + una lectura extra
    // (zones), nunca una escritura.
    expect(writes).toEqual([])
    expect(generateAllVariationsMock).not.toHaveBeenCalled()
  })

  it("zona heurística NO validada (Z2, aeróbico) → NO adjunta defaultRuleProposal", async () => {
    const supabase = buildSupabaseFake(
      buildDefaultHandler({ familyOverride: FAMILY_WITHOUT_RULE, zoneCodeOverride: "Z2" }),
    )
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.code).toBe("no_scaling_rule")
    expect(result.defaultRuleProposal).toBeUndefined()
  })

  it("zona heurística NO validada (Z3, umbral) → NO adjunta defaultRuleProposal", async () => {
    const supabase = buildSupabaseFake(
      buildDefaultHandler({ familyOverride: FAMILY_WITHOUT_RULE, zoneCodeOverride: "Z3" }),
    )
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.defaultRuleProposal).toBeUndefined()
  })

  it("zona MEDIDA pero canónico sin ningún peldaño parseado → NO adjunta propuesta (nada que medir)", async () => {
    const supabase = buildSupabaseFake(
      buildDefaultHandler({
        familyOverride: FAMILY_WITHOUT_RULE,
        canonicalPeldanosOverride: { data: [], error: null },
      }),
    )
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.defaultRuleProposal).toBeUndefined()
  })

  it("zona MEDIDA pero semilla no medible (ramp-only, sin interval) → NO adjunta propuesta (evitar N1..N9 = N10 disfrazado de propuesta)", async () => {
    const RAMP_ONLY_STRUCTURE = {
      version: 1,
      steps: [{ type: "ramp", duration_s: 600, from_pct: 50, to_pct: 90 }],
    }
    const supabase = buildSupabaseFake(
      buildDefaultHandler({
        familyOverride: FAMILY_WITHOUT_RULE,
        canonicalPeldanosOverride: {
          data: [
            { id: 9001, variation_index: 1, description: "rampa", structure: RAMP_ONLY_STRUCTURE, structure_status: "parsed" },
          ],
          error: null,
        },
      }),
    )
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(result.ok).toBe(false)
    if (result.ok) return
    // Sigue marcando la zona medida correctamente, pero sin propuesta accionable.
    expect(result.defaultRuleProposal).toBeUndefined()
  })

  it("respeta anchorLevel explícito (8): defaultRuleProposal.anchorLevel=8 y la regla está renormalizada a ese ancla", async () => {
    const supabase = buildSupabaseFake(
      buildDefaultHandler({ familyOverride: FAMILY_WITHOUT_RULE }),
    )
    const result = await propagateFamily(
      FAMILY_ID,
      supabase as unknown as PropagateParam,
      { anchorLevel: 8 },
    )
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.defaultRuleProposal?.anchorLevel).toBe(8)
    // El ancla renormaliza a factor 1.0 en su propio nivel (N8), no en N10.
    expect(result.defaultRuleProposal?.rule.by_level["N8"]?.base).toBe(1)
    const expectedRule = defaultScalingRule("Z4", null, null, 8)
    expect(result.defaultRuleProposal?.rule).toEqual(expectedRule)
  })

  it("CON scaling_rule ya calibrada → NUNCA adjunta defaultRuleProposal (ni se calcula)", async () => {
    const supabase = buildSupabaseFake(buildDefaultHandler())
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(result.ok).toBe(true)
    // ok:true no tiene el campo en absoluto (discriminated union).
  })
})

describe("propagateFamily — caso base (sin locks)", () => {
  it("retorna ok:true cuando todo va bien", async () => {
    const supabase = buildSupabaseFake(buildDefaultHandler())
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(result.ok).toBe(true)
  })

  it("levelsSkipped = 0 cuando ningún nivel está locked", async () => {
    const supabase = buildSupabaseFake(buildDefaultHandler())
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    if (result.ok) expect(result.levelsSkipped).toBe(0)
  })

  it("levelsWritten = 9 (todos los niveles N1–N9)", async () => {
    const supabase = buildSupabaseFake(buildDefaultHandler())
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    if (result.ok) expect(result.levelsWritten).toBe(9)
  })
})

describe("propagateFamily — level_locked", () => {
  it("nivel locked → levelsSkipped ≥ 1 y ok:true", async () => {
    // N3 (level_id=3) está locked
    const lockedLevels = new Set([3])
    const supabase = buildSupabaseFake(buildDefaultHandler({ lockedLevels }))
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.levelsSkipped).toBeGreaterThanOrEqual(1)
      expect(result.levelsWritten).toBeLessThanOrEqual(8)
    }
  })

  it("todos los niveles locked → levelsSkipped=9, levelsWritten=0", async () => {
    const lockedLevels = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9])
    const supabase = buildSupabaseFake(buildDefaultHandler({ lockedLevels }))
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.levelsSkipped).toBe(9)
      expect(result.levelsWritten).toBe(0)
    }
  })
})

describe("propagateFamily — onlyLevels", () => {
  it("con onlyLevels=[1,2,3] procesa como máximo 3 niveles", async () => {
    const supabase = buildSupabaseFake(buildDefaultHandler())
    const result = await propagateFamily(
      FAMILY_ID,
      supabase as unknown as PropagateParam,
      { onlyLevels: [1, 2, 3] },
    )
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.levelsWritten + result.levelsSkipped).toBeLessThanOrEqual(3)
    }
  })

  it("onlyLevels vacío → levelsWritten=0, ok:true", async () => {
    const supabase = buildSupabaseFake(buildDefaultHandler())
    const result = await propagateFamily(
      FAMILY_ID,
      supabase as unknown as PropagateParam,
      { onlyLevels: [] },
    )
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.levelsWritten).toBe(0)
      expect(result.levelsSkipped).toBe(0)
    }
  })
})

describe("propagateFamily — canónico sin peldaños", () => {
  it("retorna ok:true con 0 peldaños", async () => {
    const supabase = buildSupabaseFake(buildDefaultHandler({
      canonicalPeldanosOverride: { data: [], error: null },
    }))
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.levelsWritten).toBe(9)
    }
  })
})

describe("propagateFamily — metodología y fase", () => {
  it("acepta methodologyCode y phaseCode sin lanzar", async () => {
    const supabase = buildSupabaseFake(buildDefaultHandler())
    const result = await propagateFamily(
      FAMILY_ID,
      supabase as unknown as PropagateParam,
      { methodologyCode: "polarized", phaseCode: "pico" },
    )
    expect(result.ok).toBe(true)
  })
})

describe("propagateFamily — scaling_rule explícita", () => {
  it("usa la regla de la familia y produce levelsWritten=9", async () => {
    const customRule = {
      weeks: 4,
      deload_week: 4,
      deload_pct: 0.6,
      dimension: "reps",
      by_level: Object.fromEntries(
        Array.from({ length: 10 }, (_, i) => [`N${i + 1}`, { base: (i + 1) * 2, increment: 1 }]),
      ),
    }
    const supabase = buildSupabaseFake(buildDefaultHandler({
      familyOverride: { data: { ...BASE_FAMILY, scaling_rule: customRule }, error: null },
    }))
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.levelsWritten).toBe(9)
    }
  })
})

/* -------------------------------------------------------------------------- */
/* Anclaje en el nivel del autor (opts.anchorLevel)                            */
/* -------------------------------------------------------------------------- */

/** athlete_levels con los 10 niveles (necesario para que N10 sea DERIVABLE). */
const LEVEL_ROWS_N1_N10 = Array.from({ length: 10 }, (_, i) => ({ id: i + 1, n: i + 1 }))

/**
 * Handler que CAPTURA, por nivel derivado, el `reps` aplicado a la estructura.
 * La zona de la familia es Z4 (dimension "reps"), así que `resolveWithRule`
 * sobrescribe `steps[0].reps` con `base[nivel]`. Mapeamos block_id → level_id
 * (con id === n) para saber qué nivel produjo cada escritura.
 */
function buildCapturingHandler(
  scalingRule: unknown = calibratedRule(10),
): { handler: Handler; derivedReps: Map<number, number> } {
  let blockIdCounter = 500
  const blockLevel = new Map<number, number>() // block_id → n
  const derivedReps = new Map<number, number>() // n → reps aplicado

  const handler: Handler = (table, op, ctx, data) => {
    if (table === "workout_families") {
      return { data: { ...BASE_FAMILY, scaling_rule: scalingRule }, error: null }
    }
    if (table === "zones") return { data: { code: "Z4" }, error: null }
    if (table === "athlete_levels") return { data: LEVEL_ROWS_N1_N10, error: null }

    if (table === "workout_blocks") {
      if (op === "insert") {
        const d = data as Record<string, unknown>
        const newId = ++blockIdCounter
        const levelId = d?.level_id as number | undefined
        if (levelId !== undefined) blockLevel.set(newId, levelId)
        return { data: { id: newId, level_locked: false }, error: null }
      }
      if (op === "update") return { data: null, error: null }
      if (op === "single") return { data: CANONICAL_BLOCK, error: null } // carga del canónico/semilla
      if (op === "maybeSingle") return { data: null, error: null } // upsertDerivedBlock → insert; regen → skip
      return { data: [], error: null }
    }

    if (table === "workouts") {
      if (op === "insert") {
        const d = data as { block_id?: number; structure?: { steps?: Array<{ reps?: number }> } }
        const level = d?.block_id !== undefined ? blockLevel.get(d.block_id) : undefined
        const reps = d?.structure?.steps?.[0]?.reps
        if (level !== undefined && typeof reps === "number") derivedReps.set(level, reps)
        return { data: { id: (Math.random() * 10000) | 0 }, error: null }
      }
      if (op === "update") return { data: null, error: null }
      if (op === "delete") return { data: null, error: null }
      const blockId = ctx["block_id"] as number | undefined
      if (blockId === CANONICAL_BLOCK_ID) return { data: CANONICAL_PELDANOS, error: null }
      return { data: [], error: null }
    }

    return { data: null, error: null }
  }

  return { handler, derivedReps }
}

describe("propagateFamily — anclaje en N8 (semilla del autor)", () => {
  it("excluye el ancla N8 y genera el resto en ambas direcciones (N10 > N8 > N5)", async () => {
    // Regla calibrada renormalizada al ancla N8 — exactamente lo que producía el
    // fallback eliminado para `{ anchorLevel: 8 }`, así que los números
    // esperados abajo son los MISMOS que antes de la contención.
    const { handler, derivedReps } = buildCapturingHandler(calibratedRule(8))
    const supabase = buildSupabaseFake(handler)
    const result = await propagateFamily(
      FAMILY_ID,
      supabase as unknown as PropagateParam,
      { anchorLevel: 8 },
    )
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.levelsWritten).toBe(9) // 1..10 salvo el ancla (8)

    // El ancla NO se re-deriva (conserva su volumen: la semilla queda intacta).
    expect(derivedReps.has(8)).toBe(false)
    // Se generan niveles POR ENCIMA del ancla (N9, N10) y por debajo.
    expect(derivedReps.has(9)).toBe(true)
    expect(derivedReps.has(10)).toBe(true)
    expect(derivedReps.size).toBe(9)

    // Z4 (reps, REFERENCE_VALUE=10) anclado en N8: base[N8]=10 (referencia).
    // base[N10]=round(10×1.00/0.84)=12; base[N5]=round(10×0.64/0.84)=8.
    const repsN10 = derivedReps.get(10)!
    const repsN5 = derivedReps.get(5)!
    expect(repsN10).toBe(12)
    expect(repsN5).toBe(8)
    expect(repsN10).toBeGreaterThan(10) // N10 > N8 (referencia = 10)
    expect(repsN5).toBeLessThan(10) //     N5  < N8 (referencia = 10)
    expect(repsN10).toBeGreaterThan(repsN5)

    // Monotonía: reps no decreciente al subir de nivel (entre los derivados).
    const levels = [...derivedReps.keys()].sort((a, b) => a - b)
    let prev = 0
    for (const n of levels) {
      expect(derivedReps.get(n)!).toBeGreaterThanOrEqual(prev)
      prev = derivedReps.get(n)!
    }
  })
})

describe("propagateFamily — anclaje por defecto (N10) = comportamiento histórico", () => {
  it("anchorLevel=10 explícito: deriva N1..N9 y EXCLUYE N10 (la semilla/canónico)", async () => {
    const { handler, derivedReps } = buildCapturingHandler()
    const supabase = buildSupabaseFake(handler)
    const result = await propagateFamily(
      FAMILY_ID,
      supabase as unknown as PropagateParam,
      { anchorLevel: 10 },
    )
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.levelsWritten).toBe(9)

    // N10 es la semilla → NO se deriva; N8 SÍ (contraste con el test de ancla=8).
    expect(derivedReps.has(10)).toBe(false)
    expect(derivedReps.has(8)).toBe(true)
    expect(derivedReps.size).toBe(9)
  })

  it("omitir anchorLevel produce el mismo levelsWritten que anchorLevel=10", async () => {
    const noOpts = await propagateFamily(
      FAMILY_ID,
      buildSupabaseFake(buildDefaultHandler()) as unknown as PropagateParam,
    )
    const explicit10 = await propagateFamily(
      FAMILY_ID,
      buildSupabaseFake(buildDefaultHandler()) as unknown as PropagateParam,
      { anchorLevel: 10 },
    )
    expect(noOpts.ok && explicit10.ok).toBe(true)
    if (noOpts.ok && explicit10.ok) {
      expect(explicit10.levelsWritten).toBe(noOpts.levelsWritten)
      expect(explicit10.levelsWritten).toBe(9)
    }
  })
})

/* -------------------------------------------------------------------------- */
/* previewPropagationDeletions — aviso de pérdida ANTES de propagar            */
/* -------------------------------------------------------------------------- */

/**
 * Fake Supabase DEDICADO — no reutiliza `buildSupabaseFake`/`buildDefaultHandler`
 * de arriba: las consultas de `previewPropagationDeletions` no calzan con su
 * dispatch por table+op (pensado para el motor de propagación completo, con
 * `single`/`maybeSingle`/`insert`/`update` en `workout_blocks` que aquí no
 * aplican), y mezclar los dos arriesgaba reventar los ~30 tests de arriba por
 * un cambio que no les incumbe.
 *
 * Cada builder es "thenable" en cualquier punto de la cadena (como el cliente
 * real de supabase-js): `.then()` resuelve según los filtros YA capturados en
 * ese momento, así que el orden exacto de `.eq()/.in()/.not()/.order()` no
 * importa — solo qué filtros se acumularon.
 */
type PreviewPeldanoFixture = {
  variation_index: number
  description: string | null
  peldano_locked: boolean
}

interface PreviewFakeState {
  /** variation_index de los peldaños del bloque ANCLA (la semilla real). */
  anchorVariationIndexes: number[]
  levels?: Array<{ id: number; n: number }>
  blocks?: Array<{ id: number; level_id: number; level_locked: boolean }>
  peldanosByBlock?: Map<number, PreviewPeldanoFixture[]>
}

function buildPreviewFake(state: PreviewFakeState) {
  const levels = state.levels ?? Array.from({ length: 10 }, (_, i) => ({ id: i + 1, n: i + 1 }))
  const blocks = state.blocks ?? []
  const peldanosByBlock = state.peldanosByBlock ?? new Map<number, PreviewPeldanoFixture[]>()

  function chain(resolver: (filters: Record<string, unknown>) => { data: unknown; error: null }) {
    const filters: Record<string, unknown> = {}
    const builder: Record<string, unknown> = {
      eq(col: string, val: unknown) { filters[`eq_${col}`] = val; return builder },
      in(col: string, val: unknown) { filters[`in_${col}`] = val; return builder },
      not(col: string, _op: string, _val: unknown) { filters[`not_${col}`] = true; return builder },
      lte(col: string, val: unknown) { filters[`lte_${col}`] = val; return builder },
      order(_col: string, _opts?: unknown) { return builder },
      then(onFulfilled: (v: unknown) => unknown, onRejected?: (e: unknown) => unknown) {
        return Promise.resolve(resolver(filters)).then(onFulfilled, onRejected)
      },
    }
    return builder
  }

  return {
    from(table: string) {
      return {
        select(_cols: string) {
          if (table === "workouts") {
            return chain((filters) => {
              if (filters["eq_block_id"] !== undefined) {
                // Query de la semilla (ancla): un único block_id vía .eq
                return {
                  data: state.anchorVariationIndexes.map((v) => ({ variation_index: v })),
                  error: null,
                }
              }
              if (filters["in_block_id"] !== undefined) {
                // Query de peldaños derivados: varios block_id vía .in
                const ids = filters["in_block_id"] as number[]
                const rows = ids.flatMap((bid) =>
                  (peldanosByBlock.get(bid) ?? []).map((p) => ({ block_id: bid, ...p })),
                )
                return { data: rows, error: null }
              }
              return { data: [], error: null }
            })
          }
          if (table === "athlete_levels") {
            return chain(() => ({ data: levels, error: null }))
          }
          if (table === "workout_blocks") {
            return chain(() => ({ data: blocks, error: null }))
          }
          return chain(() => ({ data: [], error: null }))
        },
      }
    },
  }
}

type PreviewParam = Parameters<typeof previewPropagationDeletions>[0]

const PREVIEW_COORD = {
  disciplineId: 1,
  zoneId: 4,
  objectiveId: 1,
  ownerUserId: "user-uuid-0001",
  anchorBlockId: 9000,
}

describe("previewPropagationDeletions — aviso de pérdida antes de propagar (P0 §1)", () => {
  it("caso real reportado: ancla con 1 peldaño, N7 con 2 → detecta EXACTAMENTE el 2º peldaño de N7, con su notación", async () => {
    const peldanosByBlock = new Map([
      [
        700,
        [
          { variation_index: 1, description: "8x100 Z4 r=20''", peldano_locked: false },
          { variation_index: 2, description: "4x200 Z4 r=30''", peldano_locked: false },
        ],
      ],
    ])
    const supabase = buildPreviewFake({
      anchorVariationIndexes: [1], // el N10 (ancla) solo tiene el peldaño 1
      blocks: [{ id: 700, level_id: 7, level_locked: false }],
      peldanosByBlock,
    })
    const result = await previewPropagationDeletions(
      supabase as unknown as PreviewParam,
      { ...PREVIEW_COORD, anchorLevel: 10 },
    )
    expect(result.deletions).toEqual([
      { levelN: 7, variationIndex: 2, text: "4x200 Z4 r=30''" },
    ])
  })

  it("el peldaño que SÍ existe en el ancla nunca aparece como pérdida", async () => {
    const peldanosByBlock = new Map([
      [700, [{ variation_index: 1, description: "8x100 Z4 r=20''", peldano_locked: false }]],
    ])
    const supabase = buildPreviewFake({
      anchorVariationIndexes: [1],
      blocks: [{ id: 700, level_id: 7, level_locked: false }],
      peldanosByBlock,
    })
    const result = await previewPropagationDeletions(
      supabase as unknown as PreviewParam,
      { ...PREVIEW_COORD, anchorLevel: 10 },
    )
    expect(result.deletions).toEqual([])
  })

  it("peldano_locked SÍ protege: el peldaño en riesgo no aparece si está bloqueado", async () => {
    const peldanosByBlock = new Map([
      [
        700,
        [
          { variation_index: 1, description: "8x100 Z4 r=20''", peldano_locked: false },
          { variation_index: 2, description: "4x200 Z4 r=30''", peldano_locked: true },
        ],
      ],
    ])
    const supabase = buildPreviewFake({
      anchorVariationIndexes: [1],
      blocks: [{ id: 700, level_id: 7, level_locked: false }],
      peldanosByBlock,
    })
    const result = await previewPropagationDeletions(
      supabase as unknown as PreviewParam,
      { ...PREVIEW_COORD, anchorLevel: 10 },
    )
    expect(result.deletions).toEqual([])
  })

  it("level_locked salta el nivel entero: nada se pierde ahí aunque tenga peldaños fuera del ancla", async () => {
    const peldanosByBlock = new Map([
      [
        700,
        [
          { variation_index: 1, description: "8x100 Z4 r=20''", peldano_locked: false },
          { variation_index: 2, description: "4x200 Z4 r=30''", peldano_locked: false },
        ],
      ],
    ])
    const supabase = buildPreviewFake({
      anchorVariationIndexes: [1],
      blocks: [{ id: 700, level_id: 7, level_locked: true }],
      peldanosByBlock,
    })
    const result = await previewPropagationDeletions(
      supabase as unknown as PreviewParam,
      { ...PREVIEW_COORD, anchorLevel: 10 },
    )
    expect(result.deletions).toEqual([])
  })

  it("varios niveles afectados: agrupa por nivel y ordena descendente (N7 antes que N5)", async () => {
    const peldanosByBlock = new Map([
      [
        700,
        [
          { variation_index: 1, description: "N7 base", peldano_locked: false },
          { variation_index: 2, description: "N7 extra", peldano_locked: false },
        ],
      ],
      [
        500,
        [
          { variation_index: 1, description: "N5 base", peldano_locked: false },
          { variation_index: 3, description: "N5 extra", peldano_locked: false },
        ],
      ],
    ])
    const supabase = buildPreviewFake({
      anchorVariationIndexes: [1],
      blocks: [
        { id: 700, level_id: 7, level_locked: false },
        { id: 500, level_id: 5, level_locked: false },
      ],
      peldanosByBlock,
    })
    const result = await previewPropagationDeletions(
      supabase as unknown as PreviewParam,
      { ...PREVIEW_COORD, anchorLevel: 10 },
    )
    expect(result.deletions).toEqual([
      { levelN: 7, variationIndex: 2, text: "N7 extra" },
      { levelN: 5, variationIndex: 3, text: "N5 extra" },
    ])
  })

  it("sin niveles derivados con block todavía → deletions: [] (nada que perder)", async () => {
    const supabase = buildPreviewFake({ anchorVariationIndexes: [1] })
    const result = await previewPropagationDeletions(
      supabase as unknown as PreviewParam,
      { ...PREVIEW_COORD, anchorLevel: 10 },
    )
    expect(result.deletions).toEqual([])
  })

  it("peldaño sin descripción → usa un rótulo legible en vez de texto vacío", async () => {
    const peldanosByBlock = new Map([
      [700, [{ variation_index: 2, description: null, peldano_locked: false }]],
    ])
    const supabase = buildPreviewFake({
      anchorVariationIndexes: [],
      blocks: [{ id: 700, level_id: 7, level_locked: false }],
      peldanosByBlock,
    })
    const result = await previewPropagationDeletions(
      supabase as unknown as PreviewParam,
      { ...PREVIEW_COORD, anchorLevel: 10 },
    )
    expect(result.deletions).toEqual([{ levelN: 7, variationIndex: 2, text: "Peldaño 2" }])
  })

  it("compara contra el conjunto de variation_index del ancla que llega por parámetro, no uno fijo", async () => {
    // Mismo fixture de N7 que el caso real, pero con una semilla que SÍ tiene
    // ambos peldaños (p.ej. si el coach ya lo estructuró en el ancla): ya no
    // hay nada que perder. Descarta que la comparación esté hardcodeada.
    const peldanosByBlock = new Map([
      [
        700,
        [
          { variation_index: 1, description: "8x100 Z4 r=20''", peldano_locked: false },
          { variation_index: 2, description: "4x200 Z4 r=30''", peldano_locked: false },
        ],
      ],
    ])
    const supabase = buildPreviewFake({
      anchorVariationIndexes: [1, 2], // el ancla YA tiene los dos peldaños
      blocks: [{ id: 700, level_id: 7, level_locked: false }],
      peldanosByBlock,
    })
    const result = await previewPropagationDeletions(
      supabase as unknown as PreviewParam,
      { ...PREVIEW_COORD, anchorLevel: 10 },
    )
    expect(result.deletions).toEqual([])
  })
})

/* -------------------------------------------------------------------------- */
/* LA NOTACIÓN ES SUYA — la propagación no escribe encima de `description`     */
/* -------------------------------------------------------------------------- */

/**
 * Fake DEDICADO (mismo motivo que `buildPreviewFake`: no tocar los ~35 tests de
 * arriba). Éste sí necesita saber QUÉ FILA se actualiza, porque lo que se está
 * certificando es exactamente eso: que el UPDATE de un peldaño derivado no
 * lleva `description`. El fake compartido descarta el `.eq("id", …)` del update.
 *
 * Convención del fixture: el block derivado del nivel N vive en el id `600 + N`
 * (los `athlete_levels` de estos tests tienen `id === n`).
 */
const estructuraReps = (reps: number) => ({
  version: 1,
  steps: [
    {
      type: "repeat",
      reps,
      children: [
        { type: "interval", duration_s: 300, target: { zone: "Z4" } },
        { type: "rest", duration_s: 60 },
      ],
    },
  ],
})

interface PeldanoDerivadoFixture {
  id: number
  variation_index: number
  description: string
  structure: unknown
  peldano_locked?: boolean
  /**
   * QUIÉN ESCRIBIÓ ESTA FILA. En la base es NOT NULL y solo hay tres valores
   * (`coach_imported`, `machine_generated`, `unknown`), así que un fixture que
   * no lo diga se comporta como los dos que NO son de máquina: el motor lo
   * trata como SUYO y no lo toca (ver `esPeldanoDelEntrenador`). Los tests que
   * certifican la ESCRITURA lo dicen explícitamente.
   */
  source?: string
}

/**
 * Regla de prueba: en N5 la semilla sale INTACTA (10 series) y en el resto baja
 * a 4. Así el mismo fixture cubre los dos casos que decide el código — "la
 * notación del ancla sigue siendo cierta" y "ya no lo es" — sin depender de las
 * tablas de `defaultScalingRule`.
 */
const REGLA_N5_INTACTO = {
  weeks: 4,
  deload_week: 4,
  deload_pct: 0.6,
  dimension: "reps",
  by_level: Object.fromEntries(
    Array.from({ length: 10 }, (_, i) => [`N${i + 1}`, { base: i + 1 === 5 ? 10 : 4, increment: 0 }]),
  ),
}

function buildNotacionFake(opts: {
  derivados?: Array<{ levelN: number; peldanos: PeldanoDerivadoFixture[] }>
  scalingRule?: unknown
} = {}) {
  const porBlock = new Map<number, PeldanoDerivadoFixture[]>(
    (opts.derivados ?? []).map((d) => [600 + d.levelN, d.peldanos]),
  )
  const inserts: Array<Record<string, unknown>> = []
  const updates: Array<{ id: number; data: Record<string, unknown> }> = []

  const resolver = (table: string, ctx: Record<string, unknown>) => {
    if (table === "workout_families") {
      return { data: { ...BASE_FAMILY, scaling_rule: opts.scalingRule ?? REGLA_N5_INTACTO }, error: null }
    }
    if (table === "zones") return { data: { code: "Z4" }, error: null }
    if (table === "athlete_levels") return { data: LEVEL_ROWS_N1_N10, error: null }
    if (table === "workout_blocks") {
      if (ctx["id"] === CANONICAL_BLOCK_ID) return { data: CANONICAL_BLOCK, error: null }
      // upsertDerivedBlock filtra por la coordenada; la regeneración de caché
      // filtra por family_id (y ahí devolvemos null para saltarla).
      if (ctx["discipline_id"] !== undefined) {
        return { data: { id: 600 + (ctx["level_id"] as number), level_locked: false }, error: null }
      }
      return { data: null, error: null }
    }
    if (table === "workouts") {
      const blockId = ctx["block_id"] as number | undefined
      if (blockId === CANONICAL_BLOCK_ID) return { data: CANONICAL_PELDANOS, error: null }
      return { data: porBlock.get(blockId ?? -1) ?? [], error: null }
    }
    return { data: null, error: null }
  }

  function selectBuilder(table: string) {
    const ctx: Record<string, unknown> = {}
    const b: Record<string, unknown> = {
      eq(col: string, val: unknown) { ctx[col] = val; return b },
      in(col: string, val: unknown) { ctx[col] = val; return b },
      not() { return b },
      lte() { return b },
      is() { return b },
      order() { return Promise.resolve(resolver(table, ctx)) },
      single() { return Promise.resolve(resolver(table, ctx)) },
      maybeSingle() { return Promise.resolve(resolver(table, ctx)) },
      then(ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) {
        return Promise.resolve(resolver(table, ctx)).then(ok, ko)
      },
    }
    return b
  }

  function dmlBuilder(onEqId: (id: number) => void) {
    const b: Record<string, unknown> = {
      eq(col: string, val: unknown) { if (col === "id") onEqId(val as number); return b },
      is() { return b },
      then(ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) {
        return Promise.resolve({ data: null, error: null }).then(ok, ko)
      },
    }
    return b
  }

  const supabase = {
    from(table: string) {
      return {
        select() { return selectBuilder(table) },
        insert(data: Record<string, unknown>) {
          if (table === "workouts") inserts.push(data)
          const res = { data: { id: 9000 + inserts.length, level_locked: false }, error: null }
          return {
            select() { return { single: async () => res, maybeSingle: async () => res } },
            then: undefined,
            data: null,
            error: null,
          }
        },
        update(data: Record<string, unknown>) {
          return dmlBuilder((id) => {
            if (table === "workouts") updates.push({ id, data })
          })
        },
        delete() { return dmlBuilder(() => {}) },
      }
    },
  }

  return { supabase, inserts, updates }
}

describe("propagateFamily — la notación del peldaño derivado es SUYA", () => {
  it("peldaño NUEVO cuya estructura escalada ya no cuadra con el texto del ancla → se crea SIN notación", async () => {
    const { supabase, inserts } = buildNotacionFake()
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(result.ok).toBe(true)

    // N1 baja de 10 a 4 series: `10×5' Z4` dejaría de ser cierto ahí.
    const enN1 = inserts.filter((i) => i["block_id"] === 601)
    expect(enN1.length).toBe(2)
    for (const fila of enN1) expect(fila["description"]).toBe("")
  })

  it("peldaño NUEVO cuya estructura escalada mide LO MISMO → sí se copia la notación del ancla", async () => {
    const { supabase, inserts } = buildNotacionFake()
    await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)

    // N5 sale con las 10 series de la semilla: el texto del ancla sigue siendo
    // cierto para ese nivel y copiarlo no miente.
    const enN5 = inserts.filter((i) => i["block_id"] === 605)
    expect(enN5.map((f) => f["description"]).sort()).toEqual(["10×5' Z4", "5×10' Z4"])
  })

  it("cuenta los peldaños creados sin notación en `peldanosSinNotacion`", async () => {
    const { supabase } = buildNotacionFake()
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    // 9 niveles derivados × 2 peldaños = 18; los 2 de N5 conservan texto.
    expect(result.peldanosSinNotacion).toBe(16)
  })

  it("NINGÚN insert deja un texto que diga una cantidad distinta de su estructura", async () => {
    // La regla innegociable, expresada como invariante sobre TODO lo escrito.
    const { supabase, inserts } = buildNotacionFake()
    await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(inserts.length).toBe(18)
    for (const fila of inserts) {
      const texto = fila["description"] as string
      if (texto === "") continue // sin texto no hay contradicción posible
      // Si lleva el texto del ancla, la estructura tiene que medir como la del ancla.
      const st = fila["structure"] as { steps: Array<{ reps?: number }> }
      expect(st.steps[0]?.reps).toBe(10)
    }
  })

  it("peldaño que YA EXISTE: el UPDATE no lleva `description` — su texto no se toca", async () => {
    // El caso medido en la base: N1 tiene HOY `4×5' Z4` con 4 series al lado, y
    // cuadra. La propagación antigua lo machacaba con el texto del ancla.
    const { supabase, updates } = buildNotacionFake({
      derivados: [
        {
          levelN: 1,
          peldanos: [
            { id: 7001, variation_index: 1, description: "4×5' Z4", structure: estructuraReps(4), source: "machine_generated" },
            { id: 7002, variation_index: 2, description: "2×10' Z4", structure: estructuraReps(4), source: "machine_generated" },
          ],
        },
      ],
    })
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(result.ok).toBe(true)

    const tocados = updates.filter((u) => u.id === 7001 || u.id === 7002)
    expect(tocados.length).toBe(2)
    for (const u of tocados) {
      expect(Object.keys(u.data)).not.toContain("description")
      expect(u.data["structure"]).toBeDefined() // la estructura SÍ se escala
    }
  })

  it("si al escalar la notación existente deja de cuadrar, no se toca pero SE DICE", async () => {
    const { supabase, updates } = buildNotacionFake({
      derivados: [
        {
          levelN: 2,
          peldanos: [
            // 9 series escritas, 9 series guardadas: hoy cuadra. Al escalar a 4
            // deja de cuadrar — y ese texto es suyo, así que se conserva.
            { id: 7100, variation_index: 1, description: "9×5' Z4", structure: estructuraReps(9), source: "machine_generated" },
          ],
        },
      ],
    })
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(result.ok).toBe(true)
    if (!result.ok) return

    expect(result.notacionesDesfasadas).toEqual([
      {
        levelN: 2,
        variationIndex: 1,
        texto: "9×5' Z4",
        resumen: "Tu texto dice 45 min y la estructura, 20 min.",
      },
    ])
    // Y su texto sigue intacto: no se ha escrito nada encima.
    expect(Object.keys(updates.find((u) => u.id === 7100)!.data)).not.toContain("description")
  })

  it("si la estructura escalada NO cambia, la notación existente no se reporta como desfasada", async () => {
    const { supabase } = buildNotacionFake({
      derivados: [
        {
          levelN: 1,
          peldanos: [
            { id: 7200, variation_index: 1, description: "4×5' Z4", structure: estructuraReps(4), source: "machine_generated" },
          ],
        },
      ],
    })
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.notacionesDesfasadas).toBeUndefined()
  })

  it("un hueco de notación SÍ se rellena, si el texto del ancla sigue siendo cierto", async () => {
    // Rellenar un hueco no es sobrescribir. N5 conserva las 10 series, así que
    // el texto del ancla vale para ese nivel.
    const { supabase, updates } = buildNotacionFake({
      derivados: [
        {
          levelN: 5,
          peldanos: [
            { id: 7300, variation_index: 1, description: "", structure: estructuraReps(10) },
          ],
        },
      ],
    })
    await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    const u = updates.find((x) => x.id === 7300)!
    expect(u.data["description"]).toBe("10×5' Z4")
  })

  it("un hueco de notación NO se rellena con un texto que mentiría", async () => {
    const { supabase, updates } = buildNotacionFake({
      derivados: [
        {
          levelN: 1,
          peldanos: [
            { id: 7400, variation_index: 1, description: "", structure: estructuraReps(4) },
          ],
        },
      ],
    })
    await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(Object.keys(updates.find((x) => x.id === 7400)!.data)).not.toContain("description")
  })

  it("peldano_locked sigue mandando: ni se toca ni se reporta", async () => {
    const { supabase, updates } = buildNotacionFake({
      derivados: [
        {
          levelN: 2,
          peldanos: [
            { id: 7500, variation_index: 1, description: "9×5' Z4", structure: estructuraReps(9), peldano_locked: true },
          ],
        },
      ],
    })
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(updates.find((u) => u.id === 7500)).toBeUndefined()
    expect(result.notacionesDesfasadas).toBeUndefined()
  })
})

/* -------------------------------------------------------------------------- */
/* LO SUYO SE RESPETA AUNQUE NO LLEVE CANDADO                                  */
/* -------------------------------------------------------------------------- */

/**
 * Su decisión sobre el botón «Bajar a todos los niveles» (2026-09-15):
 * *«Respetarlos — baja el N10 a los peldaños vacíos y a los generados, pero no
 * pisa lo que escribiste tú.»*
 *
 * Hasta aquí lo único que lo respetaba era `peldano_locked`, y en toda la base
 * hay 9 candados y 0 `level_locked` (medido, `scripts/eval/_bajada-recuento.ts`).
 */
describe("propagateFamily — lo suyo se respeta sin candado", () => {
  it("peldaño SUYO (notación propia + `coach_imported`) → NO se toca y se cuenta", async () => {
    const { supabase, updates } = buildNotacionFake({
      derivados: [
        {
          levelN: 2,
          peldanos: [
            {
              id: 8001,
              variation_index: 1,
              description: "9×5' Z4",
              structure: estructuraReps(9),
              source: "coach_imported",
            },
          ],
        },
      ],
    })
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(result.ok).toBe(true)
    if (!result.ok) return

    // Ni un UPDATE sobre esa fila: ni estructura, ni `source`, ni nada.
    expect(updates.find((u) => u.id === 8001)).toBeUndefined()
    expect(result.peldanosDelEntrenador).toBe(1)
  })

  it("no lo relabela: un peldaño suyo NUNCA sale de la bajada marcado `machine_generated`", async () => {
    // El lavado silencioso: el UPDATE ponía `source: "machine_generated"`, así
    // que una sola pasada convertía lo suyo en "de máquina" y a partir de ahí
    // ninguna señal podía volver a distinguirlo.
    const { supabase, updates } = buildNotacionFake({
      derivados: [
        {
          levelN: 3,
          peldanos: [
            {
              id: 8002,
              variation_index: 1,
              description: "7×5' Z4",
              structure: estructuraReps(7),
              source: "coach_imported",
            },
          ],
        },
      ],
    })
    await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(updates.some((u) => u.data["source"] === "machine_generated" && u.id === 8002)).toBe(false)
  })

  it("peldaño GENERADO (`machine_generated`) SÍ se baja: la propagación sigue viva", async () => {
    const { supabase, updates } = buildNotacionFake({
      derivados: [
        {
          levelN: 2,
          peldanos: [
            {
              id: 8003,
              variation_index: 1,
              description: "9×5' Z4",
              structure: estructuraReps(9),
              source: "machine_generated",
            },
          ],
        },
      ],
    })
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(result.ok).toBe(true)
    if (!result.ok) return

    const u = updates.find((x) => x.id === 8003)
    expect(u).toBeDefined()
    expect(u!.data["structure"]).toBeDefined()
    expect(result.peldanosDelEntrenador).toBeUndefined()
  })

  it("peldaño VACÍO se rellena aunque no sea de máquina: un hueco no es obra suya", async () => {
    const { supabase, updates } = buildNotacionFake({
      derivados: [
        {
          levelN: 5,
          peldanos: [
            {
              id: 8004,
              variation_index: 1,
              description: "",
              structure: estructuraReps(10),
              source: "coach_imported",
            },
          ],
        },
      ],
    })
    await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    const u = updates.find((x) => x.id === 8004)
    expect(u).toBeDefined()
    // N5 conserva las 10 series, así que el texto del ancla vale ahí.
    expect(u!.data["description"]).toBe("10×5' Z4")
  })

  it("`unknown` cuenta como suyo: la fila que no sabe decir quién la escribió no se pisa", async () => {
    const { supabase, updates } = buildNotacionFake({
      derivados: [
        {
          levelN: 4,
          peldanos: [
            {
              id: 8005,
              variation_index: 1,
              description: "475m continuo Z4",
              structure: estructuraReps(6),
              source: "unknown",
            },
          ],
        },
      ],
    })
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(updates.find((u) => u.id === 8005)).toBeUndefined()
    expect(result.peldanosDelEntrenador).toBe(1)
  })

  it("lo suyo y lo bloqueado se cuentan POR SEPARADO: el candado lo puso él, esto no", async () => {
    const { supabase } = buildNotacionFake({
      derivados: [
        {
          levelN: 2,
          peldanos: [
            { id: 8006, variation_index: 1, description: "9×5' Z4", structure: estructuraReps(9), source: "coach_imported" },
            { id: 8007, variation_index: 2, description: "4×10' Z4", structure: estructuraReps(4), peldano_locked: true },
          ],
        },
      ],
    })
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.peldanosDelEntrenador).toBe(1)
    expect(result.peldanosBloqueados).toBe(1)
  })

  it("un peldaño suyo intacto NO se reporta como notación desfasada: no se ha desfasado nada", async () => {
    const { supabase } = buildNotacionFake({
      derivados: [
        {
          levelN: 2,
          peldanos: [
            { id: 8008, variation_index: 1, description: "9×5' Z4", structure: estructuraReps(9), source: "coach_imported" },
          ],
        },
      ],
    })
    const result = await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.notacionesDesfasadas).toBeUndefined()
  })
})

describe("esPeldanoDelEntrenador — la señal, sus dos caras", () => {
  it("con notación y no generado por máquina → suyo", () => {
    expect(esPeldanoDelEntrenador({ description: "8x100 Z4", source: "coach_imported" })).toBe(true)
    expect(esPeldanoDelEntrenador({ description: "8x100 Z4", source: "unknown" })).toBe(true)
  })

  it("vacío → NO es suyo, aunque `source` no sea de máquina: un hueco es un hueco", () => {
    expect(esPeldanoDelEntrenador({ description: "", source: "coach_imported" })).toBe(false)
    expect(esPeldanoDelEntrenador({ description: "   ", source: "coach_imported" })).toBe(false)
    expect(esPeldanoDelEntrenador({ description: null, source: "coach_imported" })).toBe(false)
  })

  it("generado por máquina → NO es suyo, aunque tenga texto", () => {
    expect(esPeldanoDelEntrenador({ description: "8x100 Z4", source: "machine_generated" })).toBe(false)
  })

  it("sin `source` → se trata como suyo (en la base la columna es NOT NULL)", () => {
    expect(esPeldanoDelEntrenador({ description: "8x100 Z4" })).toBe(true)
  })
})

describe("propagateFamily — un target que no se ha calculado no se escribe", () => {
  /**
   * `derivedTarget*` sale del peldaño base del nivel derivado, y ese peldaño
   * puede no llegar a escribirse (candado, escalado vacío, o —desde el
   * 2026-09-15— por ser suyo). El UPDATE de 5f metía entonces `null` encima de
   * los targets que el bloque ya tenía. En natación·Z2·desarrollo_generico,
   * donde los nueve derivados tienen UN peldaño y los nueve llevan candado,
   * bajar el N10 les vaciaba los dos targets sin decir nada.
   */
  function buildTargetsFake(peldanoDerivado: PeldanoDerivadoFixture) {
    const updatesBloques: Array<Record<string, unknown>> = []
    const { supabase } = buildNotacionFake({ derivados: [{ levelN: 2, peldanos: [peldanoDerivado] }] })
    const original = supabase.from.bind(supabase)
    const espiado = {
      from(table: string) {
        const real = original(table) as Record<string, unknown>
        if (table !== "workout_blocks") return real
        return {
          ...real,
          update(data: Record<string, unknown>) {
            updatesBloques.push(data)
            return (real["update"] as (d: unknown) => unknown)(data)
          },
        }
      },
    }
    return { supabase: espiado, updatesBloques }
  }

  it("peldaño SUYO saltado → el UPDATE del bloque NO lleva los targets", async () => {
    const { supabase, updatesBloques } = buildTargetsFake({
      id: 8101,
      variation_index: 1,
      description: "9×5' Z4",
      structure: estructuraReps(9),
      source: "coach_imported",
    })
    await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    // El nivel 2 es el único con un peldaño derivado suyo: su UPDATE no puede
    // llevar los targets, porque nadie los ha calculado.
    const delBloque = updatesBloques.filter((u) => "derived_from_canonical_at" in u)
    expect(delBloque.length).toBe(9)
    const sinTargets = delBloque.filter((u) => !("target_duration_seconds" in u))
    expect(sinTargets.length).toBe(1)
    for (const u of sinTargets) expect("target_volume_meters" in u).toBe(false)
    // Y ninguno escribe `null` encima de lo que hubiera.
    for (const u of delBloque) {
      expect(u["target_duration_seconds"] ?? 1).not.toBeNull()
      expect(u["target_volume_meters"] ?? 1).not.toBeNull()
    }
  })

  it("peldaño de máquina escrito → el target SÍ se escribe (no se pierde la función)", async () => {
    const { supabase, updatesBloques } = buildTargetsFake({
      id: 8102,
      variation_index: 1,
      description: "9×5' Z4",
      structure: estructuraReps(9),
      source: "machine_generated",
    })
    await propagateFamily(FAMILY_ID, supabase as unknown as PropagateParam)
    expect(
      updatesBloques.some((u) => typeof u["target_duration_seconds"] === "number"),
    ).toBe(true)
  })
})
