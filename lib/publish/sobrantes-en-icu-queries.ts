/**
 * sobrantes-en-icu-queries.ts — ¿puede quien publica quitar eventos del
 * calendario de intervals.icu de este atleta? Pregunta a la base
 * (`icu_puede_quitar_sobrantes`, migración 20261223120000).
 *
 * Sí solo si quien publica es SU entrenador y ningún otro entrenador publica
 * en ese calendario: la existencia de una asignación se mira con la RLS de
 * quien publica, y la de otro entrenador no se ve (parecería borrada). Ante
 * cualquier duda —la función aún no existe, la base falla— dice que no: no
 * quitar nada es lo que había antes.
 *
 * Lo llama `quitarLosQueSobran` (app/(app)/periodization/publish-icu-actions.ts).
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export async function puedeQuitarSobrantes(supabase: SupabaseClient, athleteId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("icu_puede_quitar_sobrantes", { p_athlete_id: athleteId });
  if (error) {
    // PGRST202/42883: migración sin aplicar. Callado: es lo esperado hasta entonces.
    if (error.code !== "PGRST202" && error.code !== "42883") console.error("[publish-icu] icu_puede_quitar_sobrantes:", error.message);
    return false;
  }
  return data === true;
}
