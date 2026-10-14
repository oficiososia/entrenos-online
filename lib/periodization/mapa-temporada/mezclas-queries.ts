/**
 * mezclas-queries.ts — La MEZCLA DE ZONAS por fase y banda de distancia que
 * el mapa de temporada usa para estimar la carga: `methodology_zone_templates`
 * de la metodología del plan o, sin ella, la de andamiaje (el mismo criterio
 * que la siembra de objetivos de zona, `seed-zone-targets.ts`). Fail-soft:
 * cualquier fallo ⇒ sin mezclas (el motor estima con su IF por defecto y avisa).
 *
 * ORIGEN: es la función privada `leerMezclas` de
 * `lib/grupos/mapa-del-grupo-queries.ts`, sacada aquí sin cambios para que la
 * use también el mapa del atleta. Al juntar, el grupo importa esta y borra la
 * suya (cambio exacto en el informe del 14-oct-2026).
 *
 * Lo llama `fuente-del-atleta-queries.ts`. Cliente estructural.
 */

import { plantillasDeLaBanda, SCAFFOLD_METHODOLOGY_CODE } from "@/lib/methodologies/seed-zone-targets";
import type { FourPhase } from "@/lib/periodization/phase-map";
import type { SupabaseLike } from "./casillas-queries";
import type { BandaDeDistancia, MezclasPorBanda } from "./fuente-del-atleta";
import type { MezclaDeZonas } from "./tipos";

export async function leerMezclasDeZonas(
  supabase: SupabaseLike,
  methodologyId: string | null,
): Promise<{ mezclasPorBanda: MezclasPorBanda; metodologia: string | null }> {
  const vacio = { mezclasPorBanda: { short: {}, long: {}, all: {} }, metodologia: null };
  try {
    let id = methodologyId;
    let nombre: string | null = null;
    const q = supabase.from("training_methodologies").select("id, name, code");
    const { data: met } = id ? await q.eq("id", id).maybeSingle() : await q.eq("code", SCAFFOLD_METHODOLOGY_CODE).maybeSingle();
    if (met) {
      id = (met as { id: string }).id;
      nombre = (met as { name?: string | null }).name ?? null;
    }
    if (!id) return vacio;
    const { data, error } = await supabase
      .from("methodology_zone_templates")
      .select("phase_code, zone_code, target_pct, distance_band")
      .eq("methodology_id", id);
    if (error || !data) return vacio;
    const filas = data as Array<{ phase_code: string; zone_code: string; target_pct: number; distance_band: string | null }>;
    const porBanda = (banda: BandaDeDistancia) => {
      const out: Partial<Record<FourPhase, MezclaDeZonas>> = {};
      for (const f of plantillasDeLaBanda(filas, banda)) {
        if (f.phase_code !== "base" && f.phase_code !== "build" && f.phase_code !== "peak" && f.phase_code !== "race") continue;
        (out[f.phase_code] ??= []).push({ zone_code: f.zone_code, target_pct: Number(f.target_pct) });
      }
      return out;
    };
    return { mezclasPorBanda: { short: porBanda("short"), long: porBanda("long"), all: porBanda("all") }, metodologia: nombre };
  } catch {
    return vacio;
  }
}
