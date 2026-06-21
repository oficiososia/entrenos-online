/**
 * Tests para los helpers de lock de F3 en lib/library/catalog-cell-core.ts
 *
 * Cubre:
 * - markBlockLevelLocked: ok:true cuando update OK, ok:false cuando error
 * - markPeldanoLocked: ok:true cuando update OK, ok:false cuando error
 *
 * Patrón de fake Supabase idéntico al usado en propagate-family.test.ts y
 * resolve-or-create-family.test.ts.
 */

import { describe, it, expect } from "vitest"
import {
  markBlockLevelLocked,
  markPeldanoLocked,
} from "@/lib/library/catalog-cell-core"

/* -------------------------------------------------------------------------- */
/* Fake Supabase                                                               */
/* -------------------------------------------------------------------------- */

function buildFake(opts: {
  updateError?: string | null
}) {
  function dmlChain(result: { error: { message: string } | null }) {
    const chain: Record<string, unknown> = {
      eq(_col: string, _val: unknown) { return chain },
      ...result,
    }
    return chain
  }

  return {
    from(_table: string) {
      return {
        update(_data: unknown) {
          const error = opts.updateError ? { message: opts.updateError } : null
          return dmlChain({ error })
        },
      }
    },
  }
}

type Param = Parameters<typeof markBlockLevelLocked>[0]

/* -------------------------------------------------------------------------- */
/* markBlockLevelLocked                                                        */
/* -------------------------------------------------------------------------- */

describe("markBlockLevelLocked", () => {
  it("retorna ok:true cuando el update es exitoso", async () => {
    const supabase = buildFake({ updateError: null })
    const result = await markBlockLevelLocked(supabase as unknown as Param, 42)
    expect(result.ok).toBe(true)
  })

  it("retorna ok:false cuando el update falla", async () => {
    const supabase = buildFake({ updateError: "permission denied" })
    const result = await markBlockLevelLocked(supabase as unknown as Param, 42)
    expect(result.ok).toBe(false)
  })
})

/* -------------------------------------------------------------------------- */
/* markPeldanoLocked                                                           */
/* -------------------------------------------------------------------------- */

describe("markPeldanoLocked", () => {
  it("retorna ok:true cuando el update es exitoso", async () => {
    const supabase = buildFake({ updateError: null })
    const result = await markPeldanoLocked(supabase as unknown as Param, 999)
    expect(result.ok).toBe(true)
  })

  it("retorna ok:false cuando el update falla", async () => {
    const supabase = buildFake({ updateError: "rls violation" })
    const result = await markPeldanoLocked(supabase as unknown as Param, 999)
    expect(result.ok).toBe(false)
  })
})
