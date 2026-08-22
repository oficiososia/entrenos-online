/**
 * Tests para lib/library/fetch-empty-blocks.ts
 *
 * Fake supabase mínimo (la vista no tiene joins embebidos, así que el builder
 * es más simple que el de fetch-my-blocks). Inyectamos el cliente vía
 * `options.client` para evitar cookies/headers.
 */

import { describe, it, expect } from "vitest"
import { fetchEmptyBlocks } from "@/lib/library/fetch-empty-blocks"

/** El `db_max_rows` del doble, igual que el de PostgREST. */
const TOPE_DE_POSTGREST = 1000

/** Los `.range(desde, hasta)` que ha pedido el fetcher, en orden. */
const rangosPedidos: Array<[number, number]> = []

interface AuditRow {
  block_id: number | null
  discipline_code: string | null
  zone_code: string | null
  level_n: number | null
  objective_code: string | null
  bucket: string | null
}

interface FakeDb {
  workout_block_audit: AuditRow[]
  errorOn?: { table: string; message: string }
}

function makeClient(db: FakeDb) {
  function fromBuilder(table: string) {
    interface Filter {
      col: string
      val: unknown
    }
    const filters: Filter[] = []
    const orderCols: Array<{ col: string; asc: boolean }> = []
    let rangeDesde: number | null = null
    let rangeHasta: number | null = null

    const exec = () => {
      if (db.errorOn?.table === table) {
        return Promise.resolve({
          data: null,
          error: { message: db.errorOn.message },
        })
      }
      const all = (db.workout_block_audit ?? []) as unknown as Record<
        string,
        unknown
      >[]
      let out = all
      for (const f of filters) {
        out = out.filter((r) => r[f.col] === f.val)
      }
      // Multi-column sort: apply orderCols in declared order, stable.
      for (const o of [...orderCols].reverse()) {
        out = [...out].sort((a, b) => {
          const av = a[o.col]
          const bv = b[o.col]
          if (av === bv) return 0
          if (av === null || av === undefined) return 1
          if (bv === null || bv === undefined) return -1
          if (typeof av === "number" && typeof bv === "number") {
            return o.asc ? av - bv : bv - av
          }
          const as = String(av)
          const bs = String(bv)
          return o.asc ? as.localeCompare(bs) : bs.localeCompare(as)
        })
      }
      if (rangeDesde !== null && rangeHasta !== null) {
        // El tope del SERVIDOR manda sobre lo pedido, como en PostgREST: nunca
        // devuelve más de `db_max_rows`, y lo hace sin avisar (200 con menos
        // filas). Un doble que lo ignorase aprobaría una lista truncada — y
        // ésta dice qué le falta por rellenar, así que truncarla se leería como
        // «ya no queda tanto»: un error servido como una buena noticia.
        const pedidas = rangeHasta - rangeDesde + 1
        out = out.slice(rangeDesde, rangeDesde + Math.min(pedidas, TOPE_DE_POSTGREST))
      }
      return Promise.resolve({ data: out, error: null })
    }

    const builder = {
      select(_cols: string) {
        void _cols
        return builder
      },
      eq(col: string, val: unknown) {
        filters.push({ col, val })
        return builder
      },
      order(col: string, opts?: { ascending?: boolean }) {
        orderCols.push({ col, asc: opts?.ascending ?? true })
        return builder
      },
      range(desde: number, hasta: number) {
        rangeDesde = desde
        rangeHasta = hasta
        rangosPedidos.push([desde, hasta])
        return builder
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
  return {
    from(table: string) {
      return fromBuilder(table)
    },
  }
}

/* -------------------------------------------------------------------------- */
/* Tests                                                                       */
/* -------------------------------------------------------------------------- */

describe("fetchEmptyBlocks", () => {
  it("devuelve [] cuando la vista no tiene filas REGENERAR_VACIO", async () => {
    const db: FakeDb = {
      workout_block_audit: [
        {
          block_id: 1,
          discipline_code: "natacion",
          zone_code: "Z3",
          level_n: 1,
          objective_code: "umbral",
          bucket: "BUENO",
        },
        {
          block_id: 2,
          discipline_code: "ciclismo",
          zone_code: "Z4",
          level_n: 5,
          objective_code: "umbral",
          bucket: "BORRAR",
        },
      ],
    }
    const result = await fetchEmptyBlocks({ client: makeClient(db) })
    expect(result).toEqual([])
  })

  it("filtra solo bloques bucket=REGENERAR_VACIO y mapea las columnas", async () => {
    const db: FakeDb = {
      workout_block_audit: [
        {
          block_id: 42,
          discipline_code: "ciclismo",
          zone_code: "Z6",
          level_n: 5,
          objective_code: "vo2max",
          bucket: "REGENERAR_VACIO",
        },
        {
          block_id: 7,
          discipline_code: "natacion",
          zone_code: "Z3",
          level_n: 1,
          objective_code: "umbral",
          bucket: "BUENO",
        },
      ],
    }
    const result = await fetchEmptyBlocks({ client: makeClient(db) })
    expect(result).toHaveLength(1)
    expect(result[0]).toEqual({
      block_id: 42,
      discipline_code: "ciclismo",
      zone_code: "Z6",
      level_n: 5,
      objective_code: "vo2max",
    })
  })

  it("ordena por discipline_code, luego zone_code, luego level_n (asc)", async () => {
    const db: FakeDb = {
      workout_block_audit: [
        {
          block_id: 1,
          discipline_code: "natacion",
          zone_code: "Z5",
          level_n: 3,
          objective_code: "vo2max",
          bucket: "REGENERAR_VACIO",
        },
        {
          block_id: 2,
          discipline_code: "carrera",
          zone_code: "Z7",
          level_n: 9,
          objective_code: "vo2max",
          bucket: "REGENERAR_VACIO",
        },
        {
          block_id: 3,
          discipline_code: "ciclismo",
          zone_code: "Z8",
          level_n: 1,
          objective_code: "neuro",
          bucket: "REGENERAR_VACIO",
        },
        {
          block_id: 4,
          discipline_code: "ciclismo",
          zone_code: "Z6",
          level_n: 10,
          objective_code: "vo2max",
          bucket: "REGENERAR_VACIO",
        },
        {
          block_id: 5,
          discipline_code: "ciclismo",
          zone_code: "Z6",
          level_n: 1,
          objective_code: "vo2max",
          bucket: "REGENERAR_VACIO",
        },
      ],
    }
    const result = await fetchEmptyBlocks({ client: makeClient(db) })
    expect(result.map((r) => r.block_id)).toEqual([2, 5, 4, 3, 1])
  })

  it("ignora filas con block_id null defensivamente", async () => {
    const db: FakeDb = {
      workout_block_audit: [
        {
          block_id: null,
          discipline_code: "natacion",
          zone_code: "Z5",
          level_n: 1,
          objective_code: "vo2max",
          bucket: "REGENERAR_VACIO",
        },
        {
          block_id: 99,
          discipline_code: "natacion",
          zone_code: "Z5",
          level_n: 1,
          objective_code: "vo2max",
          bucket: "REGENERAR_VACIO",
        },
      ],
    }
    const result = await fetchEmptyBlocks({ client: makeClient(db) })
    expect(result).toHaveLength(1)
    expect(result[0].block_id).toBe(99)
  })

  it("devuelve [] (no throw) si la query falla", async () => {
    const db: FakeDb = {
      workout_block_audit: [
        {
          block_id: 1,
          discipline_code: "natacion",
          zone_code: "Z5",
          level_n: 1,
          objective_code: "vo2max",
          bucket: "REGENERAR_VACIO",
        },
      ],
      errorOn: { table: "workout_block_audit", message: "boom" },
    }
    const result = await fetchEmptyBlocks({ client: makeClient(db) })
    expect(result).toEqual([])
  })
})

/* ========================================================================== */
/* POSTGREST CORTA EN 1.000 FILAS, Y AQUÍ SE LEERÍA COMO BUENA NOTICIA        */
/* ========================================================================== */

describe("fetchEmptyBlocks · pagina, porque el corte es mudo", () => {
  it("con 1.001 huecos los devuelve LOS 1.001, no los mil primeros", async () => {
    // Esta lista dice qué le falta por rellenar. Truncarla no se lee como un
    // fallo: se lee como «ya no queda tanto». PostgREST corta sin avisar —
    // devuelve 200 con menos filas— y `.limit()` no lo levanta.
    rangosPedidos.length = 0
    const db: FakeDb = {
      workout_block_audit: Array.from({ length: 1001 }, (_, i) => ({
        block_id: i + 1,
        discipline_code: "natacion",
        zone_code: "Z6",
        level_n: 1,
        objective_code: "mantenimiento",
        bucket: "REGENERAR_VACIO",
      })),
    }
    const rows = await fetchEmptyBlocks({ client: makeClient(db) })
    expect(rows).toHaveLength(1001)
    expect(rangosPedidos).toEqual([
      [0, 999],
      [1000, 1999],
    ])
  })
})
