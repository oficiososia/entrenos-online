import "server-only";

import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

// ---------------------------------------------------------------------------
// MethodologyCode — used by AI suggestion endpoint and UI component
// ---------------------------------------------------------------------------
// FUENTE ÚNICA de los códigos de metodología (tupla `as const` para poder
// alimentar z.enum) — el tipo se DERIVA de ella. No dupliques esta lista: los
// endpoints (suggest-methodology, refine-mesocycles) la importan de aquí.
export const METHODOLOGY_CODES = [
  "polarized_80_20",
  "threshold_sweet_spot",
  "pyramidal",
  "friel",
  "block_issurin",
  "linear_matveyev",
  "cejuela",
  "daniels_vdot",
  "pfitzinger",
] as const;

export type MethodologyCode = (typeof METHODOLOGY_CODES)[number];

export interface MethodologyListItem {
  id: string;
  code: string;
  name: string;
  description_short: string;
  display_order: number;
}

export const fetchMethodologies = cache(async (): Promise<MethodologyListItem[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("training_methodologies")
    .select("id, code, name, description_short, display_order")
    .eq("is_active", true)
    .order("display_order");
  return (data ?? []) as MethodologyListItem[];
});

export interface MethodologyDetail extends MethodologyListItem {
  description_long: string;
  when_to_use: string[];
  when_not_to_use: string[];
  coach_tips: string[];
  athlete_explanation: string;
  evidence_summary: string;
  ai_system_instructions: string;
}

export const fetchMethodologyById = cache(async (id: string): Promise<MethodologyDetail | null> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("training_methodologies")
    .select(
      "id, code, name, description_short, description_long, when_to_use, when_not_to_use, coach_tips, athlete_explanation, evidence_summary, ai_system_instructions, display_order",
    )
    .eq("id", id)
    .maybeSingle();
  return data as MethodologyDetail | null;
});

// ---------------------------------------------------------------------------
// Microcycle zone targets
// ---------------------------------------------------------------------------

export interface MicrocycleZoneTargetRow {
  zone_code: string;
  target_pct: number;
  is_manual_override: boolean;
}

/**
 * Fetches zone targets for a batch of microcycles and groups them by
 * microcycle_id. Returns an empty Map when the list is empty.
 */
export const fetchMicrocycleZoneTargets = cache(
  async (
    microcycleIds: string[],
  ): Promise<Map<string, MicrocycleZoneTargetRow[]>> => {
    if (microcycleIds.length === 0) return new Map();
    const supabase = await createClient();
    const { data } = await supabase
      .from("microcycle_zone_targets")
      .select("microcycle_id, zone_code, target_pct, is_manual_override")
      .in("microcycle_id", microcycleIds);
    const map = new Map<string, MicrocycleZoneTargetRow[]>();
    for (const r of data ?? []) {
      const list = map.get(r.microcycle_id) ?? [];
      list.push({
        zone_code: r.zone_code,
        target_pct: Number(r.target_pct),
        is_manual_override: r.is_manual_override,
      });
      map.set(r.microcycle_id, list);
    }
    return map;
  },
);

// Para auto-seed: trae todas las % por fase/zona de una metodología
export interface MethodologyZoneTarget {
  phase_code: "base" | "build" | "peak" | "race";
  zone_code: "Z1" | "Z2" | "Z3" | "Z4" | "Z5" | "Z6" | "Z7" | "Z8";
  target_pct: number;
  distance_band?: "long" | "short" | "all";
}

/**
 * Banda de distancia del evento objetivo (methodology_zone_templates.distance_band).
 * FUENTE UNICA (columna en la tabla existente, no tabla separada, ver
 * migracion 20260701120000_methodology_zone_templates_distance_band_column.sql,
 * R7 del pre-implementacion-gate.md). 'all' = generico, sin especificidad.
 */
export type DistanceBand = "long" | "short" | "all";

/**
 * Trae las plantillas de zona de una metodologia para una banda de distancia
 * concreta, con FALLBACK a 'all' (generico) cuando la metodologia no tiene
 * seed para esa banda todavia (Fase 3 solo sembro cejuela y polarized_80_20;
 * el resto sigue en 'all' hasta que se extienda el seed). Nunca hace COALESCE
 * entre dos tablas: una unica query a la unica tabla, fallback en TypeScript.
 */
export const fetchMethodologyZoneTargets = cache(
  async (
    methodologyId: string,
    distanceBand: DistanceBand = "all",
  ): Promise<MethodologyZoneTarget[]> => {
    const supabase = await createClient();
    const { data } = await supabase
      .from("methodology_zone_templates")
      .select("phase_code, zone_code, target_pct, distance_band")
      .eq("methodology_id", methodologyId);
    const rows = (data ?? []) as MethodologyZoneTarget[];
    if (distanceBand === "all") {
      return rows.filter((r) => (r.distance_band ?? "all") === "all");
    }
    const forBand = rows.filter((r) => r.distance_band === distanceBand);
    if (forBand.length > 0) return forBand;
    // Fallback: metodologia sin seed para esta banda -> usa el generico 'all'.
    return rows.filter((r) => (r.distance_band ?? "all") === "all");
  },
);
