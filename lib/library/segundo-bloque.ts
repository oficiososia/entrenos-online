/**
 * segundo-bloque.ts — EL SEGUNDO BLOQUE de una celda en un nivel: cuando los
 * diez de un nivel son suyos y quiere otra escalera de la misma zona y objetivo
 * (su decisión del 16-oct, «Pide un entreno» §8.3), se abre otro bloque con su
 * propio orden de diez, en vez de pisar uno suyo.
 *
 * La base lo permite con la migración
 * `supabase/migrations/20261016180000_segundo_bloque_por_celda.sql` (columna
 * `workout_blocks.bloque_n`, dentro del UNIQUE de la coordenada). Sin ella el
 * código funciona como siempre (un bloque por nivel) y abrir el segundo se
 * NIEGA antes de escribir nada, con `FALTA_MIGRACION_SEGUNDO_BLOQUE`.
 *
 * Aquí: saber si la migración está, leer los bloques de una celda con su
 * `bloque_n`, y quedarse con UNO al derivar (`celdaDelBloque`): la lectura de
 * la celda (`derivar/celda-queries.ts`) los mezcla por nivel.
 *
 * Quién lo llama: `generar-diez-niveles.ts` (bajar y la semilla del plan, en el
 * bloque de la semilla) y `lib/library/pedido/guardar.ts`. Recibe el cliente.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import type { CeldaDeBase } from "@/lib/library/derivar/celda-queries";

type Db = SupabaseClient<Database>;

export const MIGRACION_SEGUNDO_BLOQUE = "supabase/migrations/20261016180000_segundo_bloque_por_celda.sql";

export const FALTA_MIGRACION_SEGUNDO_BLOQUE =
  `Falta aplicar la migración del segundo bloque (${MIGRACION_SEGUNDO_BLOQUE}): sin ella no se puede abrir otro bloque en un nivel lleno.`;

/** El tope de bloques de una celda en un nivel (el CHECK de la migración). */
export const BLOQUES_MAXIMOS = 9;

/** ¿El error es «esa columna no existe»? (42703, o el mensaje de PostgREST). */
function faltaLaColumna(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === "42703" || error.code === "PGRST204" || /bloque_n/.test(error.message ?? "");
}

export type LecturaDeMigracion = { ok: true; data: boolean } | { ok: false; error: string };

/** ¿Está la migración del segundo bloque? Una consulta de una fila. */
export async function hayMigracionDelSegundoBloque(supabase: Db): Promise<LecturaDeMigracion> {
  const { error } = await supabase.from("workout_blocks").select("bloque_n" as never).limit(1);
  if (!error) return { ok: true, data: true };
  if (faltaLaColumna(error)) return { ok: true, data: false };
  return { ok: false, error: "No se ha podido leer la biblioteca. La consulta falló." };
}

/** Un bloque de la celda con su nivel y su número de bloque. */
export interface BloqueDeLaCelda {
  id: number;
  level_id: number;
  bloque_n: number;
  zone_volume_meters: number | null;
  zone_volume_seconds: number | null;
  level_locked: boolean;
}

export type LecturaDeBloques =
  | { ok: true; data: BloqueDeLaCelda[] | null /* null = sin la migración */ }
  | { ok: false; error: string };

/** Los bloques de una celda con su `bloque_n`; `null` si la migración no está. */
export async function bloquesDeLaCelda(
  supabase: Db,
  ids: { discipline_id: number; zone_id: number; objective_id: number },
): Promise<LecturaDeBloques> {
  const { data, error } = await supabase
    .from("workout_blocks")
    .select("id, level_id, bloque_n, zone_volume_meters, zone_volume_seconds, level_locked" as never)
    .eq("discipline_id", ids.discipline_id)
    .eq("zone_id", ids.zone_id)
    .eq("objective_id", ids.objective_id);
  if (error) {
    if (faltaLaColumna(error)) return { ok: true, data: null };
    return { ok: false, error: "No se ha podido leer la celda. La consulta falló." };
  }
  return { ok: true, data: ((data ?? []) as unknown as BloqueDeLaCelda[]).sort((a, b) => a.id - b.id) };
}

/**
 * La celda con UN solo bloque por nivel, el `n`: sus peldaños y la cabecera de
 * cada nivel (volumen de zona, candado) del bloque `n`. Un nivel sin bloque `n`
 * queda vacío (`block_id` null). Puro.
 */
export function celdaDelBloque(celda: CeldaDeBase, bloques: readonly BloqueDeLaCelda[], n: number): CeldaDeBase {
  const delBloque = bloques.filter((b) => b.bloque_n === n);
  const ids = new Set(delBloque.map((b) => b.id));
  const porLevel = new Map(delBloque.map((b) => [b.level_id, b]));
  return {
    ...celda,
    niveles: celda.niveles.map((nv) => {
      const b = porLevel.get(nv.level_id);
      return {
        ...nv,
        block_id: b?.id ?? null,
        zona_m: b?.zone_volume_meters ?? null,
        zona_s: b?.zone_volume_seconds ?? null,
        level_locked: b?.level_locked ?? false,
      };
    }),
    peldanos: celda.peldanos.filter((p) => ids.has(p.block_id)),
  };
}

/** El `bloque_n` de un bloque (1 si no está en la lista). */
export function bloqueNDe(bloques: readonly BloqueDeLaCelda[] | null, blockId: number): number {
  return bloques?.find((b) => b.id === blockId)?.bloque_n ?? 1;
}
