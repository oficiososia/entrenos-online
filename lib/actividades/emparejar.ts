// ESPEJO de entrenos-atleta/lib/actividades/emparejar.ts — idéntico (24-oct-2026: las dos apps sin Strava, solo intervals.icu y TrainingPeaks). Un arreglo aquí debe llevarse allí (y al revés).
/**
 * Relanzar el EMPAREJADO automático de las actividades de un atleta con sus
 * sesiones planificadas: `auto_match_intervals_activity` (intervals.icu,
 * migración 20261013100100). El emparejado vive en la base; esto solo lo
 * vuelve a pedir para las que no están emparejadas A MANO. TrainingPeaks no se
 * empareja: es anterior al plan.
 *
 * Lo llama la reparación de la app del atleta
 * (`app/api/actividades/repair/route.ts`).
 *
 * Sin la migración no hay RPC ni columna `manual_pair`: no se empareja nada y
 * se avisa en el log.
 */
import "server-only";

import { esFaltaDeEsquema, type ClienteActividades } from "./leer";

export interface ResultadoEmparejar {
  repaired: number;
  failed: number;
}

/** PGRST202: la función no está en la caché de PostgREST (migración sin aplicar). */
function faltaLaFuncion(error: { code?: string } | null): boolean {
  return error?.code === "PGRST202" || error?.code === "42883";
}

/**
 * Re-empareja las actividades no manuales de `athleteId`. Con `soloIds`
 * (ids canónicos), solo esas. `ok: false` si no se pudo ni listar.
 */
export async function reEmparejarActividades(
  supabase: ClienteActividades,
  athleteId: string,
  soloIds?: readonly string[],
): Promise<({ ok: true } & ResultadoEmparejar) | { ok: false; error: string }> {
  const icuIds = soloIds?.filter((id) => /^i\d+$/.test(id));
  if (icuIds && icuIds.length === 0) return { ok: true, repaired: 0, failed: 0 };

  let qi = supabase
    .from("intervals_activities")
    .select("id")
    .eq("athlete_id", athleteId)
    .eq("manual_pair", false);
  if (icuIds) qi = qi.in("id", icuIds);

  const i = await qi;
  if (i.error) {
    if (!esFaltaDeEsquema(i.error)) return { ok: false, error: i.error.message };
    console.warn("[actividades.emparejar] intervals.icu sin la migración 20261013100000: no se empareja nada.");
    return { ok: true, repaired: 0, failed: 0 };
  }

  let repaired = 0;
  let failed = 0;

  for (const r of (i.data ?? []) as Array<{ id: string }>) {
    const { error } = await supabase.rpc("auto_match_intervals_activity", { p_activity_id: r.id });
    if (error && faltaLaFuncion(error)) {
      console.warn("[actividades.emparejar] sin auto_match_intervals_activity (migración 20261013100100 sin aplicar).");
      break;
    }
    if (error) {
      failed++;
      console.warn("[actividades.emparejar] intervals", r.id, error.message);
    } else {
      repaired++;
    }
  }

  return { ok: true, repaired, failed };
}
