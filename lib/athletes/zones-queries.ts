/**
 * `getAthleteZones`: lee de la base las entradas de la cascada de zonas
 * de un atleta y se las pasa a `resolveAthleteZones` (`zones-cascade.ts`), que
 * es la cascada ÚNICA —la misma, copiada literal, que usa la app del atleta—.
 *
 * Lo llaman `app/(app)/periodization/[id]/page.tsx`,
 * `components/periodization/add-assignment-sheet.tsx`,
 * `lib/athletes/zone-lookup.ts` y (con su cliente, `zonasDelAtletaCon`)
 * `lib/grupos/plan-del-grupo-queries.ts`.
 */
import "server-only";

import { createClient } from "@/lib/supabase/server";
import {
  resolveAthleteZones,
  type AthleteDisciplineZones,
  type LevelRow,
  type LevelThresholdRow,
  type OverrideRow,
  type ThresholdRow,
  type ZoneDefRow,
} from "@/lib/athletes/zones-cascade";

export type { AthleteDisciplineZones } from "@/lib/athletes/zones-cascade";

/**
 * Las zonas del atleta por disciplina (natación, ciclismo, carrera), con el
 * umbral efectivo y su origen. RLS limita a los atletas del coach. Si falla
 * cualquiera de las siete lecturas devuelve `[]` y lo deja en el log: una
 * tabla de zonas a medias sería peor que ninguna.
 */
export async function getAthleteZones(
  athleteId: string,
): Promise<AthleteDisciplineZones[]> {
  return zonasDelAtletaCon(await createClient(), athleteId);
}

/**
 * Lo mismo con el cliente que da quien llama (la vista previa de «Aplicar»
 * lee los ritmos de un atleta lesionado para trasladar sus metros a tiempo:
 * `lib/grupos/plan-del-grupo-queries.ts`).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function zonasDelAtletaCon(supabase: any, athleteId: string): Promise<AthleteDisciplineZones[]> {
  const [thresholds, levels, levelThresholds, defs, overrides, physiology, atleta] =
    await Promise.all([
      supabase
        .from("athlete_thresholds")
        .select(
          "discipline_id, threshold_pace_seconds, threshold_cycling_decimal, updated_at",
        )
        .eq("athlete_id", athleteId),
      supabase
        .from("athlete_discipline_levels")
        .select("discipline_id, level_id")
        .eq("athlete_id", athleteId),
      supabase
        .from("level_thresholds")
        .select("discipline_id, level_id, z4_pace_seconds, z4_cycling_decimal"),
      supabase
        .from("zone_definitions")
        .select("discipline_id, zone_code, label, pct_low, pct_high, order_index")
        .order("order_index", { ascending: true }),
      supabase
        .from("athlete_zone_overrides")
        .select("discipline_id, zone_code, low_value, high_value")
        .eq("athlete_id", athleteId),
      // La bici va en vatios: el FTP en W (el mismo del TSS) y el peso, solo
      // para el W/kg secundario.
      supabase
        .from("athlete_physiology")
        .select("ftp_watts")
        .eq("athlete_id", athleteId)
        .maybeSingle(),
      supabase
        .from("athletes")
        .select("body_weight_kg")
        .eq("id", athleteId)
        .maybeSingle(),
    ]);

  const lecturas = {
    athlete_thresholds: thresholds.error,
    athlete_discipline_levels: levels.error,
    level_thresholds: levelThresholds.error,
    zone_definitions: defs.error,
    athlete_zone_overrides: overrides.error,
    athlete_physiology: physiology.error,
    athletes: atleta.error,
  };
  for (const [tabla, error] of Object.entries(lecturas)) {
    if (error) {
      console.error(`[getAthleteZones] ${tabla}`, error);
      return [];
    }
  }

  return resolveAthleteZones({
    thresholds: (thresholds.data ?? []) as ThresholdRow[],
    levels: (levels.data ?? []) as LevelRow[],
    levelThresholds: (levelThresholds.data ?? []) as LevelThresholdRow[],
    definitions: (defs.data ?? []) as ZoneDefRow[],
    overrides: (overrides.data ?? []) as OverrideRow[],
    ftpWatts: physiology.data?.ftp_watts ?? null,
    bodyWeightKg:
      atleta.data?.body_weight_kg != null
        ? Number(atleta.data.body_weight_kg)
        : null,
  });
}
