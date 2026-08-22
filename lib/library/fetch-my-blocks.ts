/**
 * Fetcher para los bloques propios del coach autenticado (workout_blocks
 * con `owner_user_id = auth.uid()`). El catálogo canónico (filas con
 * owner_user_id NULL) se mantiene fuera de este resultado.
 *
 * GOTCHA — joins planos, no `!inner`: PostgREST devuelve resultados vacíos en
 * silencio cuando un join `!inner` no encuentra match en una tabla relacionada.
 * Hacemos joins planos (sin `!inner`) y compensamos los nulos del lado app.
 *
 * Orden: `id DESC` como proxy monotónico de "creación" — `workout_blocks` no
 * tiene `created_at`. Es un patrón ya establecido en `find-similar-blocks.ts`.
 *
 * Server-only en producción (usa `@/lib/supabase/server`). Para los tests
 * inyectamos un cliente vía el parámetro opcional `client` para evitar levantar
 * cookies/headers.
 *
 * NOTA: no usamos la directiva `'use cache'` porque es incompatible con
 * cookies en este codebase. Memoizamos por request con `React.cache`.
 */

import { cache } from "react"

// PostgREST corta en 1.000 filas y no avisa. Se reutiliza el recorredor de
// `queries.ts` en vez de escribir aquí otro bucle de `.range()`.
import { leerTodasLasPaginas } from "@/lib/library/queries"

/* -------------------------------------------------------------------------- */
/* Tipos                                                                       */
/* -------------------------------------------------------------------------- */

export interface MyBlockRow {
  id: number
  discipline_id: number
  discipline_code: string
  zone_id: number
  zone_code: string
  objective_id: number
  objective_name: string
  level_id: number
  level_n: number
  /** F2-T1: dedicated name column (preferred for display). */
  name: string | null
  notes: string | null
  structure: unknown
  progression_rules: unknown
  has_progression_rules: boolean
  target_duration_seconds: number | null
  target_volume_meters: number | null
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type SupabaseLike = any

interface FetchMyBlocksOptions {
  client?: SupabaseLike
}

/* -------------------------------------------------------------------------- */
/* Implementación                                                              */
/* -------------------------------------------------------------------------- */

async function fetchMyBlocksImpl(
  userId: string,
  options: FetchMyBlocksOptions = {},
): Promise<MyBlockRow[]> {
  let client: SupabaseLike = options.client
  if (!client) {
    const mod = await import("@/lib/supabase/server")
    client = await mod.createClient()
  }

  /* PAGINADA (2026-08-22). PostgREST corta en 1.000 filas, `.limit()` NO lo
     levanta y no avisa: devuelve 200 con menos filas. Son SUS bloques, y una
     lista que deja de enseñarlos a partir de la mil es un catálogo que miente
     por abajo — el mismo fallo que esta semana produjo dos cifras falsas.
     El `order` ya estaba y sirve de orden total (`id` es la clave). */
  const { filas: data, error } = await leerTodasLasPaginas<Record<string, unknown>>(
    (desde, hasta) =>
      client
        .from("workout_blocks")
        .select(
          [
            "id",
            "discipline_id",
            "zone_id",
            "objective_id",
            "level_id",
            "name",
            "notes",
            "structure",
            "progression_rules",
            "target_duration_seconds",
            "target_volume_meters",
            // Joins planos (NO `!inner` — silent-empty gotcha).
            "disciplines(code)",
            "zones(code)",
            "objectives(name)",
            "athlete_levels(n)",
          ].join(", "),
        )
        .eq("owner_user_id", userId)
        .order("id", { ascending: false })
        .range(desde, hasta),
  )

  if (error) {
    console.error("[fetchMyBlocks] error:", error)
    return []
  }
  if (data.length === 0) return []

  // Map rows: PostgREST may return embedded relations as either an object
  // (one-to-one) or an array (one-to-many). Both shapes are tolerated.
  const rows: MyBlockRow[] = []
  for (const raw of data as Array<{
    id: number
    discipline_id: number
    zone_id: number
    objective_id: number
    level_id: number
    name: string | null
    notes: string | null
    structure: unknown
    progression_rules: unknown
    target_duration_seconds: number | null
    target_volume_meters: number | null
    disciplines:
      | { code: string }
      | Array<{ code: string }>
      | null
    zones: { code: string } | Array<{ code: string }> | null
    objectives:
      | { name: string }
      | Array<{ name: string }>
      | null
    athlete_levels:
      | { n: number }
      | Array<{ n: number }>
      | null
  }>) {
    const discCode = pickOne(raw.disciplines)?.code ?? ""
    const zoneCode = pickOne(raw.zones)?.code ?? ""
    const objectiveName = pickOne(raw.objectives)?.name ?? ""
    const levelN = pickOne(raw.athlete_levels)?.n ?? 0

    rows.push({
      id: raw.id,
      discipline_id: raw.discipline_id,
      discipline_code: discCode,
      zone_id: raw.zone_id,
      zone_code: zoneCode,
      objective_id: raw.objective_id,
      objective_name: objectiveName,
      level_id: raw.level_id,
      level_n: levelN,
      // F2-T1: expose both name and notes; callers use name ?? notes for display
      name: raw.name ?? null,
      notes: raw.notes,
      structure: raw.structure ?? null,
      progression_rules: raw.progression_rules ?? null,
      has_progression_rules:
        raw.progression_rules !== null &&
        raw.progression_rules !== undefined,
      target_duration_seconds: raw.target_duration_seconds,
      target_volume_meters: raw.target_volume_meters,
    })
  }

  return rows
}

function pickOne<T>(v: T | T[] | null | undefined): T | null {
  if (v === null || v === undefined) return null
  if (Array.isArray(v)) return v[0] ?? null
  return v
}

/**
 * `React.cache` deduplica por request para que dos llamadas con el mismo
 * userId compartan la misma promesa (página + header counter).
 */
export const fetchMyBlocks = cache(
  async (
    userId: string,
    options: FetchMyBlocksOptions = {},
  ): Promise<MyBlockRow[]> => fetchMyBlocksImpl(userId, options),
)
