/**
 * bloques-del-plan-queries.ts — Lee los BLOQUES de un plan del grupo tal como
 * están en BD en la forma que entienden el mapa de temporada (`PlanDelMapa`,
 * mapa-temporada/fuente.ts) y su escritura. La estructura (mesociclos, su
 * descarga, semanas, su tipo y la casilla de cada deporte) la lee la ÚNICA
 * lectura, `leerEstructuraGuardada` (mapa-temporada/estructura-guardada-queries.ts);
 * lo propio del grupo es lo que cuelga de cada semana —sus HUECOS
 * (`group_plan_slots` vivos)— y cuántas veces se ha aplicado.
 *
 * Cliente estructural, sin `server-only`: lo usan `mapa-del-grupo-queries.ts`
 * (la pantalla) y `bloques-del-plan-escritura.ts` (vista previa y guardar), y
 * sus tests con BD en memoria.
 */

import { leerEstructuraGuardada } from "@/lib/periodization/mapa-temporada/estructura-guardada-queries";
import type { PlanDelMapa } from "@/lib/periodization/mapa-temporada/fuente";
import type { SupabaseLike } from "./pertenencia";

export type { PlanDelMapa };

/** El plan del grupo `p` con su estructura. `null` (y un aviso) si no se pudo leer. */
export async function leerPlanDelMapa(
  supabase: SupabaseLike,
  p: { id: string; name: string; start_date: string; end_date: string },
  avisos: string[],
): Promise<PlanDelMapa | null> {
  let huecos = 0;
  const [est, aRes, vRes] = await Promise.all([
    leerEstructuraGuardada(supabase, p, async () => {
      // Los huecos vivos del plan, por semana. Sin poder contarlos no se lee el
      // plan: con 0 se podría quitar una semana que tiene huecos.
      const { data, error } = await supabase
        .from("group_plan_slots")
        .select("microcycle_id")
        .eq("periodization_id", p.id)
        .is("borrado_en", null);
      const porSemana = new Map<string, number>();
      if (error) return { porSemana, error: `No se pudieron leer los huecos del plan (${error.message ?? "error"}).` };
      for (const h of (data ?? []) as Array<{ microcycle_id: string }>) {
        porSemana.set(h.microcycle_id, (porSemana.get(h.microcycle_id) ?? 0) + 1);
        huecos += 1;
      }
      return { porSemana, error: null };
    }),
    supabase.from("group_plan_applications").select("id", { count: "exact", head: true }).eq("periodization_id", p.id),
    supabase.from("periodizations").select("id", { count: "exact", head: true }).eq("group_plan_id", p.id),
  ]);
  if (!est.ok) {
    avisos.push(est.error);
    return null;
  }
  avisos.push(...est.data.avisos);
  return {
    id: p.id,
    nombre: p.name,
    inicio: p.start_date,
    fin: p.end_date,
    guardado: est.data.guardado,
    huecos,
    aplicaciones: aRes.error ? 0 : (aRes.count ?? 0),
    planesDeAtletas: vRes.error ? 0 : (vRes.count ?? 0),
    casillasCompletas: est.data.casillasCompletas,
  };
}
