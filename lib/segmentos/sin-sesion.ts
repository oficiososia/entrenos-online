/**
 * MEDIR LOS SEGMENTOS EN LA TRAÍDA SIN SESIÓN (el cron de las 05:00 y «traer
 * al momento»): los caminos A y C de `docs/specs/mis-rutas/MIS-SEGMENTOS.md`
 * §4.2 para quien no tiene sesión. UNA función, `segmentosSinSesion`, que se
 * llama UNA vez por atleta al acabar su traída:
 *
 *   1. sus segmentos (los suyos y los de su entrenador), por la RPC
 *      `icu_traida_segmentos`. Si no tiene ninguno, acaba ahí: un atleta sin
 *      segmentos cuesta una llamada;
 *   2. sus trazas guardadas o cambiadas en las últimas `HORAS_DE_LA_RED` horas
 *      (`icu_traida_trazas_recientes`): lo que se acaba de traer Y lo que se
 *      quedara sin medir (una traza guardada desde el detalle de una actividad
 *      antigua, una pasada que falló);
 *   3. el MISMO prefiltro y detector que con sesión (`pasosDeLaActividad` de
 *      `al-llegar.ts`) y la escritura por `icu_traida_pasos`, que no escribe si
 *      lo guardado ya es lo mismo (repasar las mismas trazas dos días no
 *      reescribe nada).
 *
 * Las tres RPC son de la migración 20261119100000 (secreto `icu_traida`, el de
 * toda la traída). Sin ella no hace nada. Es accesorio: NUNCA lanza ni tumba
 * la traída; un fallo se registra y lo recoge la pasada siguiente.
 *
 * QUIÉN LA LLAMA: `traerDelAtletaSinSesion` (`lib/intervals/traida-automatica.ts`),
 * al final, después de la carga: la usan el cron y `/api/atleta/traer`, así
 * que quedan los dos. El webhook de intervals.icu no guarda trazas y no la
 * necesita.
 *
 * Con sesión —«Traer actividades» del entrenador, `lib/intervals/traer-actividades.ts`—
 * no se mide al momento: la traza que guarde la recoge la pasada del cron
 * siguiente (por eso la ventana es de 48 h). Si un día se quiere al momento:
 * `detectarAlLlegar(supabase, id)` de `al-llegar.ts` tras cada
 * `traerDetalleIcu` que vaya bien.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { trazaDeLaFila, type FilaDeTraza } from "@/lib/actividades/traza-resumida";

import { pasosDeLaActividad, type ActividadParaMedir } from "./al-llegar";
import { segmentoConFormaDeFila, type FilaDeSegmento, type SegmentoConForma } from "./segmento";

/** Hasta cuándo atrás se repasan las trazas guardadas. Dos pasadas diarias del cron. */
export const HORAS_DE_LA_RED = 48;
/** Trazas por atleta y pasada, como mucho (las más recientes). */
export const TRAZAS_POR_PASADA = 30;

/** El cliente sin sesión (anon): solo llama a las RPC con secreto. */
type ClienteSinSesion = Pick<SupabaseClient, "rpc">;

/** Lo que devuelve `icu_traida_trazas_recientes` por cada traza. */
type TrazaReciente = Pick<FilaDeTraza, "actividad_id" | "version" | "polilinea" | "canales" | "min_lat" | "min_lon" | "max_lat" | "max_lon"> & {
  tipo: string | null;
  rodillo: boolean | null;
  inicio: string | null;
};

export interface ResultadoSinSesion {
  /** Segmentos que le tocan al atleta. */
  segmentos: number;
  /** Trazas recientes miradas. */
  trazas: number;
  /** Pasos que han quedado guardados de ellas. */
  pasos: number;
}

/** ¿El error es que la función de la migración aún no existe? */
function faltaFuncion(error: { code?: string | null; message?: string | null }): boolean {
  return error.code === "PGRST202" || error.code === "42883";
}

export async function segmentosSinSesion(input: {
  /** El cliente de la traída. Se acepta el tipado de la app: estas RPC aún no están en su `database.types.ts`. */
  supabase: { rpc: unknown };
  secreto: string;
  athleteId: string;
  hoy?: Date;
}): Promise<ResultadoSinSesion> {
  const supabase = input.supabase as unknown as ClienteSinSesion;
  const resultado: ResultadoSinSesion = { segmentos: 0, trazas: 0, pasos: 0 };
  try {
    const s = await supabase.rpc("icu_traida_segmentos", { p_secret: input.secreto, p_athlete_id: input.athleteId });
    if (s.error) {
      if (!faltaFuncion(s.error)) console.error("[segmentos.traida] segmentos", input.athleteId, s.error.message);
      return resultado;
    }
    const segmentos = (Array.isArray(s.data) ? (s.data as FilaDeSegmento[]) : [])
      .map(segmentoConFormaDeFila)
      .filter((x): x is SegmentoConForma => x !== null);
    resultado.segmentos = segmentos.length;
    if (segmentos.length === 0) return resultado;

    const desde = new Date((input.hoy ?? new Date()).getTime() - HORAS_DE_LA_RED * 3_600_000).toISOString();
    const t = await supabase.rpc("icu_traida_trazas_recientes", {
      p_secret: input.secreto,
      p_athlete_id: input.athleteId,
      p_desde: desde,
      p_limite: TRAZAS_POR_PASADA,
    });
    if (t.error) {
      console.error("[segmentos.traida] trazas", input.athleteId, t.error.message);
      return resultado;
    }
    for (const fila of Array.isArray(t.data) ? (t.data as TrazaReciente[]) : []) {
      const traza = trazaDeLaFila(fila);
      if (!traza) continue;
      resultado.trazas++;
      const actividad: ActividadParaMedir = { id: fila.actividad_id, tipo: fila.tipo, rodillo: fila.rodillo, inicio: fila.inicio };
      for (const segmento of segmentos) {
        const pasos = pasosDeLaActividad(segmento, actividad, traza);
        if (!pasos) continue;
        const g = await supabase.rpc("icu_traida_pasos", {
          p_secret: input.secreto,
          p_athlete_id: input.athleteId,
          p_segmento_id: segmento.id,
          p_actividad_id: fila.actividad_id,
          p_pasos: pasos,
        });
        if (g.error) console.error("[segmentos.traida] pasos", segmento.id, fila.actividad_id, g.error.message);
        else if (typeof g.data === "number" && g.data > 0) resultado.pasos += g.data;
      }
    }
  } catch (e) {
    console.error("[segmentos.traida]", input.athleteId, e instanceof Error ? e.message : "error");
  }
  return resultado;
}
