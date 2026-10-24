// ESPEJO de entrenos-atleta/lib/actividades/clima-queries.ts — idéntico. Un arreglo aquí debe llevarse allí (y al revés).
import "server-only";

/**
 * EL CLIMA DE UNA ACTIVIDAD, CACHEADO — lo lee de `actividad_clima`
 * (migración 20261025100000) y, si no está, lo pide a Open-Meteo
 * (`lib/meteo/historico.ts`) y lo guarda: el reanálisis se recalcula y una
 * consulta dentro de seis meses no daría el mismo número; lo que vio el atleta
 * es lo que se queda.
 *
 * Sin la migración no hay dónde guardarlo: se pide cada vez (y se avisa una
 * vez). Un fallo de Open-Meteo deja la actividad sin clima, nunca con uno
 * inventado. En interior (rodillo, cinta, piscina) no hay clima que pedir.
 *
 * Lo llama `detalle-queries.ts`. ES EL MISMO FICHERO EN LAS DOS APPS.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { esFaltaDeEsquema, type ClienteActividades } from "@/lib/actividades/leer";
import { leerClimaDeActividad, obtenerClimaHistorico, type ClimaDeActividad } from "@/lib/meteo/historico";
import type { SalidaDeActividad } from "./detalle-reconstruido";

let sinTablaAvisado = false;

export async function climaDeLaActividad(
  supabase: ClienteActividades,
  entrada: { actividadId: string; athleteId: string; salida: SalidaDeActividad | null; enInterior: boolean },
): Promise<ClimaDeActividad | null> {
  const { actividadId, athleteId, salida, enInterior } = entrada;
  if (enInterior || !salida?.instante || salida.lat == null || salida.lng == null) return null;
  // La tabla es nueva: aún no está en los tipos generados.
  const sb = supabase as unknown as SupabaseClient;

  let conTabla = true;
  const leido = await sb.from("actividad_clima").select("clima").eq("actividad_id", actividadId).maybeSingle();
  if (leido.error) {
    if (esFaltaDeEsquema(leido.error)) {
      conTabla = false;
      if (!sinTablaAvisado) {
        console.warn("[clima] actividad_clima no existe (migración 20261025100000): el clima se pide cada vez y no se guarda.");
        sinTablaAvisado = true;
      }
    } else {
      console.warn("[clima] leer", actividadId, leido.error.message);
    }
  } else {
    const guardado = leerClimaDeActividad((leido.data as { clima?: unknown } | null)?.clima);
    if (guardado) return guardado;
  }

  const r = await obtenerClimaHistorico(salida.lat, salida.lng, salida.instante);
  if (!r.ok) {
    console.warn("[clima] open-meteo", actividadId, r.error);
    return null;
  }
  if (r.clima && conTabla) {
    const { error } = await sb
      .from("actividad_clima")
      .upsert({ actividad_id: actividadId, athlete_id: athleteId, clima: r.clima }, { onConflict: "actividad_id", ignoreDuplicates: true });
    if (error && !esFaltaDeEsquema(error)) console.warn("[clima] guardar", actividadId, error.message);
  }
  return r.clima;
}
