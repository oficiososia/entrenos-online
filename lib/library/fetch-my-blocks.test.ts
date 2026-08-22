/**
 * Tests para lib/library/fetch-my-blocks.ts
 *
 * Fluent fake supabase consistente con el resto del repo (ver
 * find-similar-blocks.test.ts). Inyectamos el cliente a través de
 * `options.client` para evitar cookies/headers.
 *
 * Notas sobre el fake:
 *  - Soportamos un único select por query que mezcla columnas planas + joins
 *    embebidos (e.g. `disciplines(code)`). El fake parsea esos nombres y
 *    hidrata los embebidos como objeto (one-to-one) leyendo de su tabla por la
 *    FK <table>_id.
 *  - eq/order/limit/range son los únicos modificadores que usamos.
 *  - `range` NO es un adorno del doble. PostgREST corta en 1.000 filas, no
 *    avisa (devuelve 200 con menos filas) y `.limit()` NO lo levanta. El doble
 *    corta igual: si un día este fetcher dejara de paginar, la lista se
 *    quedaría en mil bloques y el test lo diría en vez de aprobarlo.
 */

import { describe, it, expect } from "vitest"
import { fetchMyBlocks } from "@/lib/library/fetch-my-blocks"

/** El `db_max_rows` del doble, igual que el de PostgREST. */
const TOPE_DE_POSTGREST = 1000

/** Los `.range(desde, hasta)` que ha pedido el fetcher, en orden. */
const rangosPedidos: Array<[number, number]> = []

interface BlockRow {
  id: number
  discipline_id: number
  zone_id: number
  objective_id: number
  level_id: number
  notes: string | null
  structure: unknown
  progression_rules: unknown
  target_duration_seconds: number | null
  target_volume_meters: number | null
  owner_user_id: string | null
}

interface DisciplineRow {
  id: number
  code: string
}
interface ZoneRow {
  id: number
  code: string
}
interface ObjectiveRow {
  id: number
  name: string
}
interface AthleteLevelRow {
  id: number
  n: number
}

interface FakeDb {
  workout_blocks: BlockRow[]
  disciplines: DisciplineRow[]
  zones: ZoneRow[]
  objectives: ObjectiveRow[]
  athlete_levels: AthleteLevelRow[]
  errorOn?: { table: string; message: string }
}

const EMBED_RE = /([a-z_]+)\(([^)]+)\)/g

interface ParsedSelect {
  flatCols: string[]
  embeds: Array<{ table: keyof FakeDb; cols: string[] }>
}

function parseSelect(select: string): ParsedSelect {
  const embeds: ParsedSelect["embeds"] = []
  let m: RegExpExecArray | null
  EMBED_RE.lastIndex = 0
  while ((m = EMBED_RE.exec(select)) !== null) {
    embeds.push({
      table: m[1] as keyof FakeDb,
      cols: m[2].split(",").map((s) => s.trim()),
    })
  }
  const flat = select
    .replace(EMBED_RE, "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
  return { flatCols: flat, embeds }
}

const EMBED_TO_FK: Record<string, string> = {
  disciplines: "discipline_id",
  zones: "zone_id",
  objectives: "objective_id",
  athlete_levels: "level_id",
}

function makeClient(db: FakeDb) {
  function fromBuilder(table: keyof FakeDb) {
    interface Filter {
      kind: "eq" | "neq" | "in"
      col: string
      val?: unknown
      vals?: unknown[]
    }
    const filters: Filter[] = []
    let orderCol: string | null = null
    let orderAsc = true
    let limitN: number | null = null
    /**
     * LA VENTANA DE `.range()`, con el tope del SERVIDOR encima.
     *
     * No basta con cortar por lo pedido: PostgREST nunca devuelve más de
     * `db_max_rows` aunque le pidas más, y ése es el corte que muerde de verdad.
     */
    let rangeDesde: number | null = null
    let rangeHasta: number | null = null
    let parsedSelect: ParsedSelect = { flatCols: [], embeds: [] }

    const applyFilters = (rows: Record<string, unknown>[]) => {
      let out = rows
      for (const f of filters) {
        if (f.kind === "eq") out = out.filter((r) => r[f.col] === f.val)
        else if (f.kind === "neq") out = out.filter((r) => r[f.col] !== f.val)
        else if (f.kind === "in") {
          const set = new Set(f.vals ?? [])
          out = out.filter((r) => set.has(r[f.col]))
        }
      }
      if (orderCol) {
        const col = orderCol
        const asc = orderAsc
        out = [...out].sort((a, b) => {
          const av = a[col] as number
          const bv = b[col] as number
          if (av === bv) return 0
          return asc ? (av < bv ? -1 : 1) : av < bv ? 1 : -1
        })
      }
      if (limitN !== null) out = out.slice(0, limitN)
      if (rangeDesde !== null && rangeHasta !== null) {
        // El tope del SERVIDOR manda sobre lo pedido, como en PostgREST.
        const pedidas = rangeHasta - rangeDesde + 1
        out = out.slice(rangeDesde, rangeDesde + Math.min(pedidas, TOPE_DE_POSTGREST))
      }
      return out
    }

    const hydrate = (rows: Record<string, unknown>[]) => {
      if (parsedSelect.embeds.length === 0) return rows
      return rows.map((r) => {
        const result: Record<string, unknown> = { ...r }
        for (const emb of parsedSelect.embeds) {
          const fk = EMBED_TO_FK[emb.table as string]
          if (!fk) continue
          const fkVal = r[fk]
          const sourceRows = (db[emb.table] as unknown as Array<
            Record<string, unknown>
          >) || []
          const match = sourceRows.find((s) => s.id === fkVal)
          if (!match) {
            result[emb.table as string] = null
          } else {
            const picked: Record<string, unknown> = {}
            for (const c of emb.cols) picked[c] = match[c]
            result[emb.table as string] = picked
          }
        }
        return result
      })
    }

    const exec = () => {
      if (db.errorOn?.table === (table as string)) {
        return Promise.resolve({
          data: null,
          error: { message: db.errorOn.message },
        })
      }
      const rows = (db[table] as unknown as Record<string, unknown>[]) || []
      const filtered = applyFilters(rows)
      const hydrated = hydrate(filtered)
      return Promise.resolve({ data: hydrated, error: null })
    }

    const builder = {
      select(cols: string) {
        parsedSelect = parseSelect(cols)
        return builder
      },
      eq(col: string, val: unknown) {
        filters.push({ kind: "eq", col, val })
        return builder
      },
      neq(col: string, val: unknown) {
        filters.push({ kind: "neq", col, val })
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
      return fromBuilder(table as keyof FakeDb)
    },
  }
}

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                    */
/* -------------------------------------------------------------------------- */

const USER_A = "11111111-1111-1111-1111-111111111111"
const USER_B = "22222222-2222-2222-2222-222222222222"

const CATALOG = {
  disciplines: [
    { id: 10, code: "natacion" },
    { id: 11, code: "ciclismo" },
  ],
  zones: [
    { id: 100, code: "Z2" },
    { id: 101, code: "Z4" },
  ],
  objectives: [
    { id: 200, name: "Resistencia aeróbica" },
    { id: 201, name: "Umbral" },
  ],
  athlete_levels: [
    { id: 1, n: 1 },
    { id: 5, n: 5 },
  ],
}

/* -------------------------------------------------------------------------- */
/* Tests                                                                       */
/* -------------------------------------------------------------------------- */

describe("fetchMyBlocks", () => {
  it("devuelve [] cuando el coach no tiene bloques", async () => {
    const db: FakeDb = {
      ...CATALOG,
      workout_blocks: [
        // Pertenece a otro coach → no debe aparecer.
        {
          id: 1,
          discipline_id: 10,
          zone_id: 100,
          objective_id: 200,
          level_id: 5,
          notes: "ajeno",
          structure: null,
          progression_rules: null,
          target_duration_seconds: null,
          target_volume_meters: null,
          owner_user_id: USER_B,
        },
        // Canónico → no debe aparecer.
        {
          id: 2,
          discipline_id: 10,
          zone_id: 100,
          objective_id: 200,
          level_id: 5,
          notes: "canónico",
          structure: null,
          progression_rules: null,
          target_duration_seconds: null,
          target_volume_meters: null,
          owner_user_id: null,
        },
      ],
    }
    const result = await fetchMyBlocks(USER_A, { client: makeClient(db) })
    expect(result).toEqual([])
  })

  it("ordena por id DESC (proxy de created_at)", async () => {
    const db: FakeDb = {
      ...CATALOG,
      workout_blocks: [
        {
          id: 3,
          discipline_id: 10,
          zone_id: 100,
          objective_id: 200,
          level_id: 5,
          notes: "mid",
          structure: null,
          progression_rules: null,
          target_duration_seconds: null,
          target_volume_meters: null,
          owner_user_id: USER_A,
        },
        {
          id: 11,
          discipline_id: 11,
          zone_id: 101,
          objective_id: 201,
          level_id: 1,
          notes: "newest",
          structure: null,
          progression_rules: null,
          target_duration_seconds: null,
          target_volume_meters: null,
          owner_user_id: USER_A,
        },
        {
          id: 1,
          discipline_id: 10,
          zone_id: 100,
          objective_id: 200,
          level_id: 5,
          notes: "oldest",
          structure: null,
          progression_rules: null,
          target_duration_seconds: null,
          target_volume_meters: null,
          owner_user_id: USER_A,
        },
      ],
    }
    const result = await fetchMyBlocks(USER_A, { client: makeClient(db) })
    expect(result.map((r) => r.id)).toEqual([11, 3, 1])
  })

  it("hidrata discipline_code, zone_code, objective_name, level_n vía joins planos", async () => {
    const db: FakeDb = {
      ...CATALOG,
      workout_blocks: [
        {
          id: 42,
          discipline_id: 11,
          zone_id: 101,
          objective_id: 201,
          level_id: 5,
          notes: "umbral block",
          structure: { steps: [] },
          progression_rules: null,
          target_duration_seconds: 3600,
          target_volume_meters: 40000,
          owner_user_id: USER_A,
        },
      ],
    }
    const [row] = await fetchMyBlocks(USER_A, { client: makeClient(db) })
    expect(row).toMatchObject({
      id: 42,
      discipline_id: 11,
      discipline_code: "ciclismo",
      zone_id: 101,
      zone_code: "Z4",
      objective_id: 201,
      objective_name: "Umbral",
      level_id: 5,
      level_n: 5,
      notes: "umbral block",
      target_duration_seconds: 3600,
      target_volume_meters: 40000,
      has_progression_rules: false,
    })
  })

  it("has_progression_rules=true cuando hay JSONB de reglas", async () => {
    const db: FakeDb = {
      ...CATALOG,
      workout_blocks: [
        {
          id: 1,
          discipline_id: 10,
          zone_id: 100,
          objective_id: 200,
          level_id: 1,
          notes: "with-rules",
          structure: null,
          progression_rules: {
            weeks: 4,
            deload_week: 4,
            dimension: "reps",
            by_level: { N1: { base: 4, increment: 1 } },
          },
          target_duration_seconds: null,
          target_volume_meters: null,
          owner_user_id: USER_A,
        },
        {
          id: 2,
          discipline_id: 10,
          zone_id: 100,
          objective_id: 200,
          level_id: 1,
          notes: "no-rules",
          structure: null,
          progression_rules: null,
          target_duration_seconds: null,
          target_volume_meters: null,
          owner_user_id: USER_A,
        },
      ],
    }
    const result = await fetchMyBlocks(USER_A, { client: makeClient(db) })
    const byId = new Map(result.map((r) => [r.id, r]))
    expect(byId.get(1)?.has_progression_rules).toBe(true)
    expect(byId.get(2)?.has_progression_rules).toBe(false)
  })

  it("excluye bloques de otros coaches y el catálogo canónico", async () => {
    const db: FakeDb = {
      ...CATALOG,
      workout_blocks: [
        {
          id: 1,
          discipline_id: 10,
          zone_id: 100,
          objective_id: 200,
          level_id: 1,
          notes: "mine",
          structure: null,
          progression_rules: null,
          target_duration_seconds: null,
          target_volume_meters: null,
          owner_user_id: USER_A,
        },
        {
          id: 2,
          discipline_id: 10,
          zone_id: 100,
          objective_id: 200,
          level_id: 1,
          notes: "other-coach",
          structure: null,
          progression_rules: null,
          target_duration_seconds: null,
          target_volume_meters: null,
          owner_user_id: USER_B,
        },
        {
          id: 3,
          discipline_id: 10,
          zone_id: 100,
          objective_id: 200,
          level_id: 1,
          notes: "canonical",
          structure: null,
          progression_rules: null,
          target_duration_seconds: null,
          target_volume_meters: null,
          owner_user_id: null,
        },
      ],
    }
    const result = await fetchMyBlocks(USER_A, { client: makeClient(db) })
    expect(result.map((r) => r.id)).toEqual([1])
  })

  it("devuelve [] (no throw) si la query falla", async () => {
    const db: FakeDb = {
      ...CATALOG,
      workout_blocks: [
        {
          id: 1,
          discipline_id: 10,
          zone_id: 100,
          objective_id: 200,
          level_id: 1,
          notes: "x",
          structure: null,
          progression_rules: null,
          target_duration_seconds: null,
          target_volume_meters: null,
          owner_user_id: USER_A,
        },
      ],
      errorOn: { table: "workout_blocks", message: "boom" },
    }
    const result = await fetchMyBlocks(USER_A, { client: makeClient(db) })
    expect(result).toEqual([])
  })
})

/* ========================================================================== */
/* POSTGREST CORTA EN 1.000 FILAS, Y NO AVISA                                 */
/* ========================================================================== */

describe("fetchMyBlocks · pagina, porque el corte de PostgREST es mudo", () => {
  it("con 1.001 bloques suyos los devuelve LOS 1.001, no los mil primeros", async () => {
    // El corte no da error: devuelve 200 con menos filas. Sin paginar, esta
    // lista se quedaría en mil y la pantalla diría que ésos son todos sus
    // bloques — un catálogo que miente por abajo. Es el mismo fallo que esta
    // semana produjo dos cifras falsas, una medida sobre el 29% del catálogo.
    rangosPedidos.length = 0
    const db: FakeDb = {
      ...CATALOG,
      workout_blocks: Array.from({ length: 1001 }, (_, i) => ({
        id: i + 1,
        discipline_id: 10,
        zone_id: 100,
        objective_id: 200,
        level_id: 1,
        notes: null,
        structure: null,
        progression_rules: null,
        target_duration_seconds: null,
        target_volume_meters: null,
        owner_user_id: USER_A,
      })),
    }
    const result = await fetchMyBlocks(USER_A, { client: makeClient(db) })
    expect(result).toHaveLength(1001)
    // Y se piden las páginas SIGUIENTES, no una sola tacada más grande:
    // `.limit(20000)` no levanta el tope y por eso no vale.
    expect(rangosPedidos).toEqual([
      [0, 999],
      [1000, 1999],
    ])
  })

  it("con menos de mil se para en la primera página: no pide de más", async () => {
    rangosPedidos.length = 0
    const db: FakeDb = {
      ...CATALOG,
      workout_blocks: Array.from({ length: 3 }, (_, i) => ({
        id: i + 1,
        discipline_id: 10,
        zone_id: 100,
        objective_id: 200,
        level_id: 1,
        notes: null,
        structure: null,
        progression_rules: null,
        target_duration_seconds: null,
        target_volume_meters: null,
        owner_user_id: USER_A,
      })),
    }
    const result = await fetchMyBlocks(USER_A, { client: makeClient(db) })
    expect(result).toHaveLength(3)
    expect(rangosPedidos).toEqual([[0, 999]])
  })
})
