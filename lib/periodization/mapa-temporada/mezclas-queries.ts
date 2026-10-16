/**
 * mezclas-queries.ts — La MEZCLA DE ZONAS por fase y banda de distancia que
 * el mapa de temporada usa para estimar la carga: `methodology_zone_templates`
 * de la metodología del plan o, sin ella, la de andamiaje (el mismo criterio
 * que la siembra de objetivos de zona, `seed-zone-targets.ts`).
 *
 * Un fallo de lectura NO es «sin mezclas»: sale `ok: false` con su porqué, y
 * quien la lee lo dice (a la forma, como aviso: el motor estima entonces como
 * rodaje aeróbico y el TSS cambia). Sin metodología de andamiaje en la BD sí
 * es «sin mezclas» (confirmado, no una lectura caída).
 *
 * Es la ÚNICA lectura de mezclas del mapa: la usan el grupo
 * (`lib/grupos/mapa-del-grupo-queries.ts`) y el atleta
 * (`fuente-del-atleta-queries.ts`). Cliente estructural.
 */

import { plantillasDeLaBanda, SCAFFOLD_METHODOLOGY_CODE } from "@/lib/methodologies/seed-zone-targets";
import type { FourPhase } from "@/lib/periodization/phase-map";
import type { SupabaseLike } from "./casillas-queries";
import { SIN_MEZCLAS, type BandaDeDistancia, type MezclasPorBanda } from "./fuente";
import type { MezclaDeZonas } from "./tipos";

/** Las mezclas de una metodología, o por qué no se pudieron leer. */
export type MezclasLeidas =
  | { ok: true; mezclasPorBanda: MezclasPorBanda; metodologia: string | null }
  | { ok: false; error: string };

export async function leerMezclasDeZonas(supabase: SupabaseLike, methodologyId: string | null): Promise<MezclasLeidas> {
  try {
    let id = methodologyId;
    let nombre: string | null = null;
    const q = supabase.from("training_methodologies").select("id, name, code");
    const { data: met, error: errorMet } = id
      ? await q.eq("id", id).maybeSingle()
      : await q.eq("code", SCAFFOLD_METHODOLOGY_CODE).maybeSingle();
    if (errorMet) return { ok: false, error: errorMet.message ?? "error" };
    if (met) {
      id = (met as { id: string }).id;
      nombre = (met as { name?: string | null }).name ?? null;
    }
    if (!id) return { ok: true, mezclasPorBanda: SIN_MEZCLAS, metodologia: null };
    const { data, error } = await supabase
      .from("methodology_zone_templates")
      .select("phase_code, zone_code, target_pct, distance_band")
      .eq("methodology_id", id);
    if (error) return { ok: false, error: error.message ?? "error" };
    const filas = (data ?? []) as Array<{ phase_code: string; zone_code: string; target_pct: number; distance_band: string | null }>;
    const porBanda = (banda: BandaDeDistancia) => {
      const out: Partial<Record<FourPhase, MezclaDeZonas>> = {};
      for (const f of plantillasDeLaBanda(filas, banda)) {
        if (f.phase_code !== "base" && f.phase_code !== "build" && f.phase_code !== "peak" && f.phase_code !== "race") continue;
        (out[f.phase_code] ??= []).push({ zone_code: f.zone_code, target_pct: Number(f.target_pct) });
      }
      return out;
    };
    return { ok: true, mezclasPorBanda: { short: porBanda("short"), long: porBanda("long"), all: porBanda("all") }, metodologia: nombre };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Error de lectura" };
  }
}

/**
 * Lo que el mapa usa de unas mezclas leídas: las mezclas (vacías si no se
 * pudieron leer) y el aviso que toca a la forma, si falló. PURA.
 */
export function mezclasParaElMapa(leidas: MezclasLeidas | undefined): {
  mezclasPorBanda: MezclasPorBanda;
  metodologia: string | null;
  aviso: string | null;
} {
  if (!leidas) return { mezclasPorBanda: SIN_MEZCLAS, metodologia: null, aviso: null };
  if (!leidas.ok) {
    return {
      mezclasPorBanda: SIN_MEZCLAS,
      metodologia: null,
      aviso: `No se pudo leer el reparto de zonas de la metodología: la carga en TSS se estima como rodaje aeróbico (${leidas.error}).`,
    };
  }
  return { mezclasPorBanda: leidas.mezclasPorBanda, metodologia: leidas.metodologia, aviso: null };
}
