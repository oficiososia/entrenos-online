/**
 * EL DETALLE DE LOS FICHEROS DE ENTRENO EN LA BASE — guardar el detalle
 * reconstruido de cada .FIT (mapa, perfil, parciales, vueltas, largos:
 * `lib/actividades/detalle-reconstruido.ts`) en su sesión de TrainingPeaks
 * (`trainingpeaks_detalle`, migración 20261025100000) y borrarlo al deshacer.
 *
 * Va DESPUÉS de la potencia (`entrenos-core.ts`) y con la MISMA regla de
 * casado (`casarEntrenos`, uno a uno por día): por eso viajan TODOS los
 * ficheros del atleta de esos días, con detalle o sin él (uno sin detalle
 * también ocupa su sesión), en trozos de días ENTEROS más pequeños que los de
 * la potencia (`DETALLES_POR_LLAMADA`): cada detalle son unos KB.
 *
 * Es ACCESORIO: sin la tabla (migración sin aplicar) se dice `sinTabla` y la
 * importación sigue; lo ya guardado no se pisa (un choque de clave es «ya
 * estaba»). Recibe el cliente del entrenador: la RLS decide qué es suyo.
 *
 * Lo llaman `guardarDetallesAction` (guardar) y `deshacer-core.ts` (borrar).
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { esFaltaDeEsquema } from "@/lib/actividades/leer";
import type { Database } from "@/lib/database.types";
import { registrarError } from "@/lib/errores-registro";
import { casarEntrenos } from "./casar-entrenos";
import { sesionesDelRango } from "./entrenos-core";
import type { EntrenoConDetalle } from "./entrenos";
import { comprobarDestino } from "./sesiones-core";

type Cliente = SupabaseClient<Database>;

export type ResultadoGuardarDetalles =
  | { ok: true; guardados: number; yaEstaban: number; sinTabla: boolean }
  | { ok: false; error: string };

const FILAS_POR_INSERT = 20;

export async function guardarDetalles(
  supabase: Cliente,
  coachId: string,
  importacionId: string,
  atletaId: string,
  entrenos: readonly EntrenoConDetalle[],
): Promise<ResultadoGuardarDetalles> {
  if (!entrenos.some((e) => e.detalle)) return { ok: true, guardados: 0, yaEstaban: 0, sinTabla: false };

  const mal = await comprobarDestino(supabase, coachId, importacionId, atletaId);
  if (mal) return { ok: false, error: mal };

  const dias = entrenos.map((e) => e.dia).sort();
  const s = await sesionesDelRango(supabase, atletaId, dias[0], dias[dias.length - 1]);
  if (!s.ok) {
    return {
      ok: false,
      error: registrarError("importacion_tp.detalles.leer_sesiones", s.error, {
        userId: coachId,
        queIntentaba: "Leer las sesiones de TrainingPeaks con las que casar los ficheros de entreno",
      }).mensaje,
    };
  }
  const casados = casarEntrenos(entrenos, s.sesiones);
  const filas = entrenos.flatMap((e, i) =>
    casados[i] && e.detalle ? [{ actividad_id: casados[i]!, importacion_id: importacionId, detalle: e.detalle }] : [],
  );
  if (filas.length === 0) return { ok: true, guardados: 0, yaEstaban: 0, sinTabla: false };

  // La tabla es nueva: aún no está en los tipos generados.
  const sb = supabase as unknown as SupabaseClient;
  let guardados = 0;
  for (let i = 0; i < filas.length; i += FILAS_POR_INSERT) {
    const trozo = filas.slice(i, i + FILAS_POR_INSERT);
    const { data, error } = await sb
      .from("trainingpeaks_detalle")
      .upsert(trozo, { onConflict: "actividad_id", ignoreDuplicates: true })
      .select("actividad_id");
    if (error) {
      if (esFaltaDeEsquema(error)) {
        console.warn("[importacion_tp.detalles] trainingpeaks_detalle no existe (migración 20261025100000): los ficheros van sin mapa ni parciales.");
        return { ok: true, guardados, yaEstaban: 0, sinTabla: true };
      }
      return {
        ok: false,
        error:
          registrarError("importacion_tp.detalles.insertar", error, {
            userId: coachId,
            queIntentaba: "Guardar el mapa y los parciales de los ficheros de entreno",
          }).mensaje + (guardados > 0 ? ` Ya se habían guardado ${guardados}.` : ""),
      };
    }
    guardados += data?.length ?? 0;
  }
  return { ok: true, guardados, yaEstaban: filas.length - guardados, sinTabla: false };
}

/** Deshacer: el detalle que guardó esta importación (por SU sello). Sin la tabla, no guardó nada. */
export async function borrarDetalles(
  supabase: Cliente,
  coachId: string,
  importacionId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const sb = supabase as unknown as SupabaseClient;
  const { error } = await sb.from("trainingpeaks_detalle").delete().eq("importacion_id", importacionId);
  if (!error || esFaltaDeEsquema(error)) return { ok: true };
  return {
    ok: false,
    error: registrarError("importacion_tp.deshacer.borrar_detalles", error, {
      userId: coachId,
      queIntentaba: "Borrar el mapa y los parciales de los ficheros de entreno de la importación",
    }).mensaje,
  };
}
