/**
 * Fetcher para los bloques canónicos del catálogo cuya `structure` está vacía
 * y por tanto deben pasar por el flujo de regeneración con IA.
 *
 * Origen de verdad: vista `public.workout_block_audit`, filtrada por
 * `bucket = 'REGENERAR_VACIO'` (96 filas según el último audit del catálogo).
 *
 * GOTCHA — la vista ya colapsa los joins (discipline_code, zone_code, level_n,
 * objective_code son columnas planas en la vista), así que no hay que reproducir
 * el patrón de joins embebidos de PostgREST. Aun así filtramos defensivamente
 * por `block_id IS NOT NULL` por si la vista incluyera huecos.
 *
 * Server-only en producción (usa `@/lib/supabase/server`). Para los tests
 * inyectamos un cliente vía `options.client` (mismo patrón que
 * `find-similar-blocks` y `fetch-my-blocks`).
 *
 * Memoizado con `React.cache` para deduplicar entre página + contador del
 * header en /library.
 */

import { cache } from "react"

/* -------------------------------------------------------------------------- */
/* Tipos                                                                       */
/* -------------------------------------------------------------------------- */

export interface EmptyBlockRow {
  block_id: number
  discipline_code: string
  zone_code: string
  level_n: number
  objective_code: string
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type SupabaseLike = any

interface FetchEmptyBlocksOptions {
  client?: SupabaseLike
}

/* -------------------------------------------------------------------------- */
/* Implementación                                                              */
/* -------------------------------------------------------------------------- */

async function fetchEmptyBlocksImpl(
  options: FetchEmptyBlocksOptions = {},
): Promise<EmptyBlockRow[]> {
  let client: SupabaseLike = options.client
  if (!client) {
    const mod = await import("@/lib/supabase/server")
    client = await mod.createClient()
  }

  const { data, error } = await client
    .from("workout_block_audit")
    .select("block_id, discipline_code, zone_code, level_n, objective_code, bucket")
    .eq("bucket", "REGENERAR_VACIO")
    .order("discipline_code", { ascending: true })
    .order("zone_code", { ascending: true })
    .order("level_n", { ascending: true })

  if (error) {
    console.error("[fetchEmptyBlocks] error:", error)
    return []
  }
  if (!data || data.length === 0) return []

  const rows: EmptyBlockRow[] = []
  for (const raw of data as Array<{
    block_id: number | null
    discipline_code: string | null
    zone_code: string | null
    level_n: number | null
    objective_code: string | null
  }>) {
    if (raw.block_id === null || raw.block_id === undefined) continue
    rows.push({
      block_id: raw.block_id,
      discipline_code: raw.discipline_code ?? "",
      zone_code: raw.zone_code ?? "",
      level_n: raw.level_n ?? 0,
      objective_code: raw.objective_code ?? "",
    })
  }

  return rows
}

export const fetchEmptyBlocks = cache(
  async (options: FetchEmptyBlocksOptions = {}): Promise<EmptyBlockRow[]> =>
    fetchEmptyBlocksImpl(options),
)
