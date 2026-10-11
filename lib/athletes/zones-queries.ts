/**
 * `getAthleteZones`: lee de la base las cinco entradas de la cascada de zonas
 * de un atleta y se las pasa a `resolveAthleteZones` (`zones-cascade.ts`), que
 * es la cascada ÚNICA —la misma, copiada literal, que usa la app del atleta—.
 *
 * Lo llaman `app/(app)/periodization/[id]/page.tsx`,
 * `components/periodization/add-assignment-sheet.tsx` y
 * `lib/athletes/zone-lookup.ts`.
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
 * cualquiera de las cinco lecturas devuelve `[]` y lo deja en el log: una
 * tabla de zonas a medias sería peor que ninguna.
 */
export async function getAthleteZones(
  athleteId: string,
): Promise<AthleteDisciplineZones[]> {
  const supabase = await createClient();

  const [thresholds, levels, levelThresholds, defs, overrides] =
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
    ]);

  const lecturas = {
    athlete_thresholds: thresholds.error,
    athlete_discipline_levels: levels.error,
    level_thresholds: levelThresholds.error,
    zone_definitions: defs.error,
    athlete_zone_overrides: overrides.error,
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
  });
}
