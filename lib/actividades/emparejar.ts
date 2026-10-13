/**
 * Relanzar el EMPAREJADO automático de las actividades de un atleta con sus
 * sesiones planificadas, para las dos fuentes: `auto_match_activity_to_assignment`
 * (Strava) y `auto_match_intervals_activity` (intervals.icu, migración
 * 20261013100100). El emparejado vive en la base; esto solo lo vuelve a pedir
 * para las que no están emparejadas A MANO (y, en intervals.icu, para las que
 * no tienen gemela de Strava: esas no son actividades por sí mismas).
 *
 * Lo llaman el botón «Re-empareja todo» del entrenador
 * (`app/api/coach/repair/[athleteId]/route.ts`) y la reparación de la app del
 * atleta (`app/api/strava/repair/route.ts`).
 *
 * Sin la migración no hay RPC de intervals.icu (ni columna `manual_pair`): se
 * empareja solo Strava y se avisa en el log.
 *
 * ES EL MISMO FICHERO EN LAS DOS APPS (cabecera ESPEJO idéntico en
 * entrenos-atleta).
 */
import "server-only";

import { esFaltaDeEsquema, type ClienteActividades } from "./leer";

export interface ResultadoEmparejar {
  repaired: number;
  failed: number;
  /** Ids canónicos reintentados (de las dos fuentes). */
  ids: string[];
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
  const stravaIds = soloIds?.filter((id) => /^\d+$/.test(id)).map(Number);
  const icuIds = soloIds?.filter((id) => /^i\d+$/.test(id));

  let qs = supabase.from("strava_activities").select("id").eq("athlete_id", athleteId).eq("manual_pair", false);
  if (stravaIds) qs = qs.in("id", stravaIds);
  let qi = supabase
    .from("intervals_activities")
    .select("id")
    .eq("athlete_id", athleteId)
    .eq("manual_pair", false)
    .is("matched_strava_id", null);
  if (icuIds) qi = qi.in("id", icuIds);

  const [s, i] = await Promise.all([
    stravaIds && stravaIds.length === 0 ? { data: [], error: null } : qs,
    icuIds && icuIds.length === 0 ? { data: [], error: null } : qi,
  ]);
  if (s.error) return { ok: false, error: s.error.message };
  let filasIcu = (i.data ?? []) as Array<{ id: string }>;
  if (i.error) {
    if (!esFaltaDeEsquema(i.error)) return { ok: false, error: i.error.message };
    console.warn("[actividades.emparejar] intervals.icu sin la migración 20261013100000: solo se empareja Strava.");
    filasIcu = [];
  }

  let repaired = 0;
  let failed = 0;
  const ids: string[] = [];

  for (const r of (s.data ?? []) as Array<{ id: number }>) {
    const { error } = await supabase.rpc("auto_match_activity_to_assignment", { p_activity_id: r.id });
    if (error) {
      failed++;
      console.warn("[actividades.emparejar] strava", r.id, error.message);
    } else {
      repaired++;
      ids.push(String(r.id));
    }
  }

  for (const r of filasIcu) {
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
      ids.push(r.id);
    }
  }

  return { ok: true, repaired, failed, ids };
}
