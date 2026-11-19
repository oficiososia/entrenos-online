/**
 * MEDIR UNA ACTIVIDAD CONTRA LOS SEGMENTOS, CON SESIÓN: lo que corre justo
 * después de guardar su traza resumida (camino A de
 * `docs/specs/mis-rutas/MIS-SEGMENTOS.md` §4.2, entrenos-online). LAS
 * PANTALLAS NO LLAMAN A ESTO: abrir una lista o una ficha solo lee.
 *
 *   · `leerActividadesParaMedir`: el deporte, el rodillo y el comienzo de unas
 *     actividades — LA lectura de eso para todo lo que mide con sesión (aquí y
 *     en `historico.ts`). Hoy solo hay trazas con tiempo de intervals.icu
 *     (`i…`); cuando las haya de TrainingPeaks (`tp-…`), se leen AQUÍ y nada
 *     más cambia;
 *   · `pasosParaGuardar`: los pasos del detector → la lista que entiende la
 *     base (`segmento_pasos_reemplazar`), con el instante de cada uno;
 *   · `medirYGuardar`: UN segmento contra UNA traza — el prefiltro (deporte y
 *     caja), el detector (`detectar.ts`) y la escritura. La usan también la
 *     búsqueda en las salidas ya guardadas (`historico.ts`, en Nexo) y la
 *     traída sin sesión de la app del entrenador;
 *   · `detectarAlLlegar`: una actividad recién guardada contra todos los
 *     segmentos que le tocan a su atleta (los suyos y, si quien llama es su
 *     entrenador, los del entrenador). La RLS decide lo que se ve.
 *
 * Es accesorio: NUNCA tumba la traída. Sin las tablas (migración
 * 20261119100000 sin aplicar) no hace nada; cualquier otro fallo se registra y
 * devuelve 0. Lo que se quede sin medir lo recoge la red diaria o «Buscar otra
 * vez».
 *
 * Quién lo llama: en Nexo, el detalle de una actividad cuando acaba de traer
 * su serie (`app/(app)/actividades/[id]/page.tsx`); en entrenos-online, quien
 * guarde una traza con sesión.
 *
 * ES EL MISMO FICHERO EN LAS DOS APPS (por eso el cliente va sin tipos de
 * tabla: la app del entrenador aún no tiene estas en su `database.types.ts`).
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { esFaltaDeEsquema, type ClienteActividades } from "@/lib/actividades/leer";
import { trazaDeLaFila, type FilaDeTraza, type TrazaResumida } from "@/lib/actividades/traza-resumida";

import { cajaContiene, deporteDeLaActividad, detectarPasos, type PasoDetectado } from "./detectar";
import { COLUMNAS_DE_SEGMENTO_CON_FORMA, segmentoConFormaDeFila, type FilaDeSegmento, type SegmentoConForma } from "./segmento";

/** Lo que hace falta saber de la actividad para medirla. */
export interface ActividadParaMedir {
  id: string;
  /** El tipo de la fuente (`Ride`, `TrailRun`…). */
  tipo: string | null;
  rodillo: boolean | null;
  /** Cuándo empezó (instante, ISO); sin él no se puede fechar un paso. */
  inicio: string | null;
}

/**
 * Lo que hace falta de cada actividad para medirla, por su id; `null` si no se
 * pudo leer. Las que no salen en el mapa no se pueden medir (no son de
 * intervals.icu, o quien llama no las ve).
 */
export async function leerActividadesParaMedir(supabase: ClienteActividades, ids: readonly string[]): Promise<Map<string, ActividadParaMedir> | null> {
  const actividades = new Map<string, ActividadParaMedir>();
  if (ids.length === 0) return actividades;
  const { data, error } = await (supabase as unknown as SupabaseClient)
    .from("intervals_activities")
    .select("id, type, trainer, start_date, start_date_local")
    .in("id", [...ids]);
  if (error) {
    console.error("[segmentos] actividades para medir", error.message);
    return null;
  }
  for (const f of data ?? []) {
    actividades.set(f.id, { id: f.id, tipo: f.type ?? null, rodillo: f.trainer ?? null, inicio: f.start_date ?? f.start_date_local ?? null });
  }
  return actividades;
}

/** Un paso como lo guarda `segmento_pasos_reemplazar`. */
export type PasoParaGuardar = PasoDetectado & { inicio_at: string };

/** Los pasos del detector con el instante en que empezó cada uno; lista vacía si la actividad no tiene comienzo. */
export function pasosParaGuardar(pasos: readonly PasoDetectado[], inicio: string | null): PasoParaGuardar[] {
  const t0 = inicio ? Date.parse(inicio) : NaN;
  if (!Number.isFinite(t0)) return [];
  return pasos.map((p) => ({ ...p, inicio_at: new Date(t0 + p.t_inicio_s * 1000).toISOString() }));
}

/** Los pasos de la actividad por el segmento, o `null` si no le toca (otro deporte, o su caja no lo contiene). */
export function pasosDeLaActividad(segmento: SegmentoConForma, actividad: ActividadParaMedir, traza: TrazaResumida): PasoParaGuardar[] | null {
  if (deporteDeLaActividad(actividad) !== segmento.deporte) return null;
  if (!cajaContiene(traza.caja, segmento.caja, segmento.toleranciaM)) return null;
  return pasosParaGuardar(detectarPasos(segmento, traza), actividad.inicio);
}

/**
 * Mide UNA traza contra UN segmento y deja en la base lo que salga (también
 * «ninguno»: una actividad que ya no pasa pierde sus pasos). Devuelve cuántos
 * pasos quedan; `null` si no le tocaba o no se pudo guardar.
 */
export async function medirYGuardar(
  supabase: ClienteActividades,
  segmento: SegmentoConForma,
  actividad: ActividadParaMedir,
  traza: TrazaResumida,
): Promise<number | null> {
  const pasos = pasosDeLaActividad(segmento, actividad, traza);
  if (!pasos) return null;
  const { data, error } = await (supabase as unknown as SupabaseClient).rpc("segmento_pasos_reemplazar", {
    p_segmento_id: segmento.id,
    p_actividad_id: actividad.id,
    p_pasos: pasos,
  });
  if (error) {
    console.error("[segmentos] guardar pasos", segmento.id, actividad.id, error.message);
    return null;
  }
  return typeof data === "number" && data >= 0 ? data : null;
}

type FilaLeida = Pick<FilaDeTraza, "actividad_id" | "athlete_id" | "version" | "polilinea" | "canales" | "min_lat" | "min_lon" | "max_lat" | "max_lon">;

/**
 * La actividad `actividadId` (de intervals.icu), cuya traza se acaba de
 * guardar, contra los segmentos de su atleta. Devuelve cuántos pasos dejó.
 * Nunca lanza.
 */
export async function detectarAlLlegar(supabase: ClienteActividades, actividadId: string): Promise<number> {
  const sb = supabase as unknown as SupabaseClient;
  try {
    const [t, actividades] = await Promise.all([
      sb.from("actividad_trazas").select("actividad_id, athlete_id, version, polilinea, canales, min_lat, min_lon, max_lat, max_lon").eq("actividad_id", actividadId).maybeSingle(),
      leerActividadesParaMedir(supabase, [actividadId]),
    ]);
    const actividad = actividades?.get(actividadId);
    if (t.error || !t.data || !actividad) return 0;
    const fila = t.data as FilaLeida;
    const deporte = deporteDeLaActividad(actividad);
    const traza = deporte ? trazaDeLaFila(fila) : null;
    if (!deporte || !traza) return 0;

    // Los suyos y (si los ve quien llama) los de su entrenador; sin los archivados.
    const s = await sb
      .from("segmentos")
      .select(COLUMNAS_DE_SEGMENTO_CON_FORMA)
      .eq("deporte", deporte)
      .is("archivado_at", null)
      .or(`athlete_id.eq.${fila.athlete_id},coach_id.not.is.null`);
    if (s.error) {
      if (!esFaltaDeEsquema(s.error)) console.error("[segmentos] al llegar", actividadId, s.error.message);
      return 0;
    }
    let pasos = 0;
    for (const f of (s.data ?? []) as unknown as FilaDeSegmento[]) {
      const segmento = segmentoConFormaDeFila(f);
      if (!segmento) continue;
      pasos += (await medirYGuardar(supabase, segmento, actividad, traza)) ?? 0;
    }
    return pasos;
  } catch (e) {
    console.error("[segmentos] al llegar", actividadId, e instanceof Error ? e.message : "error");
    return 0;
  }
}
