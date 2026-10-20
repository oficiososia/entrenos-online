/**
 * LOS UMBRALES DE LO IMPORTADO — al terminar de importar a un atleta, calcula
 * los umbrales de cada temporada de su histórico y recalcula su TSS.
 *
 * NO tiene cálculo propio: es la MISMA función que el botón «Calcular» de la
 * ficha (`calcularUmbralesPorTemporada`, `lib/athletes/umbrales-por-temporada-queries.ts`:
 * lee el histórico, calcula, respeta lo corregido a mano, guarda y recalcula el
 * TSS de todo). Un concepto, un sitio. Aquí solo se añade la llave (la
 * importación es del entrenador, el atleta también y la importación no está
 * deshecha) y el FAIL-SOFT.
 *
 * ## Fail-soft
 *
 * Si el cálculo falla (la tabla de temporadas sin crear, una lectura que se
 * corta, un atleta sin actividades), la importación NO se estropea: las
 * sesiones ya están guardadas. Devuelve `{ ok: false, error }` y la pantalla lo
 * dice en una línea, con el camino de vuelta (el botón de la ficha). Nada se
 * traga: ni una excepción se vuelve «no hay umbrales».
 *
 * ## Cuándo
 *
 * La pantalla lo pide DESPUÉS de las sesiones, la potencia de los ficheros de
 * entreno y las competiciones de ese atleta (`importar-tp.tsx`): el FTP sale de
 * la MMP de los .FIT, que tiene que estar ya guardada. Es una petición aparte
 * por atleta (no el `after` de Next): el resultado se enseña en la pantalla, y
 * leer ~1.000-1.400 actividades con streams no se suma a la petición de ningún
 * trozo de sesiones.
 *
 * Lo llama `calcularUmbralesDelImportadoAction` (`app/(app)/athletes/importar/importar-actions.ts`).
 */
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { RellenoDeHoy } from "@/lib/athletes/hoy-desde-el-historico-queries";
import { calcularUmbralesPorTemporada } from "@/lib/athletes/umbrales-por-temporada-queries";
import type { TssRecalculo } from "@/lib/athletes/threshold-sync";
import type { Database } from "@/lib/database.types";
import { registrarError } from "@/lib/errores-registro";
import { comprobarDestino } from "./sesiones-core";

export type ResultadoUmbralesDelImportado =
  | { ok: true; temporadas: number; tss: TssRecalculo; hoy?: RellenoDeHoy; errorHoy?: string }
  | { ok: false; error: string };

export async function calcularUmbralesDelImportado(
  supabase: SupabaseClient<Database>,
  coachId: string,
  importacionId: string,
  atletaId: string,
): Promise<ResultadoUmbralesDelImportado> {
  const mal = await comprobarDestino(supabase, coachId, importacionId, atletaId);
  if (mal) return { ok: false, error: mal };
  try {
    const r = await calcularUmbralesPorTemporada(supabase, atletaId, coachId);
    return r.ok ? { ok: true, temporadas: r.temporadas, tss: r.tss, hoy: r.hoy, errorHoy: r.errorHoy } : { ok: false, error: r.error };
  } catch (e) {
    return {
      ok: false,
      error: registrarError("importacion_tp.umbrales.calcular", e, {
        userId: coachId,
        queIntentaba: "Calcular los umbrales del histórico recién importado",
      }).mensaje,
    };
  }
}
