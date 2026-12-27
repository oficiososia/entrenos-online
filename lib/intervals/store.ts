// ESPEJO de entrenos-atleta/lib/intervals-icu/store.ts — idéntico salvo los imports (`@/lib/intervals/…` aquí, `@/lib/intervals-icu/…` allí). Un arreglo aquí debe llevarse allí (y al revés).
import "server-only";

/**
 * Guardar lo traído de intervals.icu (`intervals_activities` y su detalle).
 * Cada actividad de intervals.icu es una sesión por sí misma: no hay gemelas
 * que enlazar al guardar. Lo de TrainingPeaks y lo que el atleta subió a mano
 * se casan al LEER (`lib/actividades/fusion.ts` y `gemelas.ts`); una subida
 * tiene otro id, así que esto no la pisa.
 *
 * TOLERA QUE LA MIGRACIÓN 20261013100000 NO ESTÉ: si faltan las columnas
 * nuevas o la tabla de detalle, guarda las columnas de siempre y lo dice en el
 * log.
 *
 * La usa la traída (`app/api/intervals-icu/sync/route.ts`).
 */

import type {
  IcuActividadTraida,
} from "@/lib/intervals/activities";
import { esFaltaDeEsquema, type ClienteActividades } from "@/lib/actividades/leer";
import type { Json } from "@/lib/database.types";

/**
 * Guarda (o actualiza) lo traído. `onConflict: "id"` porque su id es estable:
 * volver a traer la misma ventana ACTUALIZA en vez de duplicar. NO se envían
 * `matched_assignment_id`, `manual_pair` ni `tss`: los escriben el emparejado
 * de la base, el atleta y el recálculo del TSS, y una traída no los pisa.
 */
export async function guardarActividadesIcu(
  supabase: ClienteActividades,
  traidas: readonly IcuActividadTraida[],
): Promise<{ ok: boolean; message?: string; sinMigracion: boolean }> {
  if (traidas.length === 0) return { ok: true, sinMigracion: false };

  const completas = traidas.map((t) => ({
    ...t.fila,
    ...t.extra,
    // La actividad entera de su API: un objeto JSON, que el tipo no puede probar.
    datos: t.extra.datos as unknown as Json,
  }));
  let { error } = await supabase.from("intervals_activities").upsert(completas, { onConflict: "id" });
  let sinMigracion = false;

  if (error && esFaltaDeEsquema(error)) {
    sinMigracion = true;
    console.warn("[icu.store] intervals_activities sin la migración 20261013100000: se guardan las columnas de siempre.");
    const base = traidas.map((t) => ({ ...t.fila }));
    ({ error } = await supabase.from("intervals_activities").upsert(base, { onConflict: "id" }));
  }
  if (error) {
    console.error("[icu.store] upsert:", error);
    return { ok: false, message: error.message, sinMigracion };
  }

  // Las zonas (vienen dentro de la actividad: gratis) al detalle.
  if (!sinMigracion) {
    const zonas = traidas
      .filter((t) => t.zonas.hr_zone_buckets || t.zonas.power_zone_buckets || t.zonas.pace_zone_times)
      .map((t) => ({
        activity_id: t.fila.id,
        hr_zone_buckets: t.zonas.hr_zone_buckets as unknown as Json,
        power_zone_buckets: t.zonas.power_zone_buckets as unknown as Json,
        pace_zone_times: t.zonas.pace_zone_times,
        updated_at: new Date().toISOString(),
      }));
    if (zonas.length > 0) {
      const { error: ez } = await supabase
        .from("intervals_activity_details")
        .upsert(zonas, { onConflict: "activity_id" });
      if (ez && !esFaltaDeEsquema(ez)) console.error("[icu.store] zonas:", ez);
    }
  }
  return { ok: true, sinMigracion };
}

/** De estas actividades, las que todavía no tienen streams guardados. */
export async function idsSinStreams(
  supabase: ClienteActividades,
  ids: readonly string[],
): Promise<string[]> {
  if (ids.length === 0) return [];
  const { data, error } = await supabase
    .from("intervals_activity_details")
    .select("activity_id")
    .in("activity_id", ids)
    .not("streams", "is", null);
  if (error) {
    if (!esFaltaDeEsquema(error)) console.error("[icu.store] sin streams:", error);
    return [];
  }
  const con = new Set(((data ?? []) as Array<{ activity_id: string }>).map((r) => r.activity_id));
  return ids.filter((id) => !con.has(id));
}
