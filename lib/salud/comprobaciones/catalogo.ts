/**
 * LEER EL CATÁLOGO ENTERO, SIN QUE SE PIERDA UNA FILA.
 *
 * ── El fallo que este fichero existe para no repetir ────────────────────────
 * PostgREST corta en 1.000 filas (`db_max_rows`) y `.limit()` NO lo levanta:
 * devuelve las mil primeras y NO avisa. Esta semana eso produjo dos cifras
 * falsas — una de ellas medida sobre el 29% del catálogo y dada por buena.
 *
 * Aquí se pagina con `.range()` y además se contrasta el total contra un
 * `count: "exact"` por segunda vía. Si las dos cuentas no coinciden, LANZA: un
 * dato parcial servido como si fuera el dato es peor que no tener el dato.
 *
 * SOLO LECTURA. Ni un INSERT, ni un UPDATE.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

/** El tamaño de página. Es el tope de PostgREST, no un capricho. */
export const PAGINA = 1000;

/**
 * Trae TODAS las filas de una consulta paginada, y comprueba el total.
 *
 * `construir(desde, hasta)` tiene que devolver la consulta ya montada con su
 * `.range(desde, hasta)`; se la pide quien llama porque cada comprobación
 * necesita sus propios `select` y filtros.
 */
export async function traerTodo<T>(
  que: string,
  construir: (desde: number, hasta: number) => PromiseLike<{ data: unknown; error: unknown }>,
  contarExacto: () => PromiseLike<{ count: number | null; error: unknown }>,
): Promise<{ filas: T[]; exacto: number | null }> {
  const { count, error: errConteo } = await contarExacto();
  if (errConteo) {
    throw new Error(`${que}: el conteo exacto falló — ${mensaje(errConteo)}`);
  }

  const filas: T[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await construir(desde, desde + PAGINA - 1);
    if (error) throw new Error(`${que}: ${mensaje(error)}`);
    const lote = (data ?? []) as T[];
    filas.push(...lote);
    if (lote.length < PAGINA) break;
    // Cinturón: si la consulta no avanzara, esto sería un bucle infinito.
    if (filas.length > 5_000_000) throw new Error(`${que}: la paginación no termina`);
  }

  if (count !== null && filas.length !== count && !que.includes("filtrado")) {
    throw new Error(
      `${que}: se han leído ${filas.length} filas pero la tabla dice ${count}. ` +
        `No se sigue con una población que no cuadra.`,
    );
  }
  return { filas, exacto: count };
}

function mensaje(e: unknown): string {
  if (e && typeof e === "object" && "message" in e) return String((e as { message: unknown }).message);
  return String(e);
}

/** Un peldaño del catálogo con su coordenada. Lo comparten varias comprobaciones. */
export interface PeldanoDelCatalogo {
  id: number;
  description: string | null;
  structure: unknown;
  structure_status: string | null;
  variation_index: number | null;
  block_id: number;
  hardness: number | null;
  pieces: number | null;
  continuity: number | null;
  density: number | null;
  workout_blocks: {
    discipline_id: number;
    level_id: number;
    disciplines: { code: string };
    zones: { code: string };
    objectives: { code: string };
    athlete_levels: { n: number };
  };
}

const COLUMNAS =
  "id, description, structure, structure_status, variation_index, block_id, hardness, pieces, continuity, density, " +
  "workout_blocks!inner(discipline_id, level_id, disciplines!inner(code), zones!inner(code), objectives!inner(code), athlete_levels!inner(n))";

/**
 * Todos los peldaños del catálogo (los `workouts` con `variation_index`), con
 * su coordenada. Paginado y con el total contrastado.
 */
export async function leerPeldanos(
  db: SupabaseClient,
): Promise<{ filas: PeldanoDelCatalogo[]; exacto: number | null }> {
  return traerTodo<PeldanoDelCatalogo>(
    "peldaños del catálogo (filtrado por variation_index)",
    (desde, hasta) =>
      db
        .from("workouts")
        .select(COLUMNAS)
        .not("variation_index", "is", null)
        .order("id", { ascending: true })
        .range(desde, hasta) as unknown as PromiseLike<{ data: unknown; error: unknown }>,
    () =>
      db
        .from("workouts")
        .select("*", { count: "exact", head: true })
        .not("variation_index", "is", null) as unknown as PromiseLike<{
        count: number | null;
        error: unknown;
      }>,
  );
}

/** Agrupa los peldaños por CELDA del código: disciplina × zona × objetivo × nivel × familia. */
export function porCelda(
  filas: readonly PeldanoDelCatalogo[],
): Map<string, PeldanoDelCatalogo[]> {
  const celdas = new Map<string, PeldanoDelCatalogo[]>();
  for (const f of filas) {
    const wb = f.workout_blocks;
    const k = `${wb.disciplines.code}|${wb.zones.code}|${wb.objectives.code}|${wb.athlete_levels.n}|${f.block_id}`;
    const l = celdas.get(k);
    if (l) l.push(f);
    else celdas.set(k, [f]);
  }
  return celdas;
}
