import "server-only";

import { createClient } from "@/lib/supabase/server";
import {
  computeAthleteZones,
  DISCIPLINE_KIND_BY_ID,
  type DisciplineKind,
  type ZoneRange,
} from "@/lib/zones";

/** Zonas calculadas de una disciplina concreta de un atleta. */
export interface AthleteDisciplineZones {
  disciplineId: number;
  disciplineKind: DisciplineKind;
  /** Umbral en seg (natación/carrera) o null. */
  thresholdPaceSeconds: number | null;
  /** Umbral en W/kg (ciclismo) o null. */
  thresholdCyclingDecimal: number | null;
  /** Los 8 ZoneRange ya calculados ([] si no hay umbral para la disciplina). */
  zones: ZoneRange[];
}

interface ThresholdRow {
  discipline_id: number;
  threshold_pace_seconds: number | null;
  threshold_cycling_decimal: number | null;
}

interface ZoneDefRow {
  discipline_id: number;
  zone_code: string;
  label: string | null;
  pct_low: number;
  pct_high: number;
  order_index: number;
}

/**
 * Para cada disciplina con umbral definido en el atleta, devuelve los 8
 * ZoneRange ya calculados. Junta `athlete_thresholds` + `zone_definitions` y
 * aplica `computeAthleteZones`.
 *
 * Solo incluye disciplinas para las que el atleta tiene umbral (filas en
 * `athlete_thresholds`). RLS limita la lectura a atletas del coach.
 */
export async function getAthleteZones(
  athleteId: string,
): Promise<AthleteDisciplineZones[]> {
  const supabase = await createClient();

  const [{ data: thresholds, error: thErr }, { data: defs, error: defErr }] =
    await Promise.all([
      supabase
        .from("athlete_thresholds")
        .select(
          "discipline_id, threshold_pace_seconds, threshold_cycling_decimal",
        )
        .eq("athlete_id", athleteId),
      supabase
        .from("zone_definitions")
        .select("discipline_id, zone_code, label, pct_low, pct_high, order_index")
        .order("order_index", { ascending: true }),
    ]);

  if (thErr) {
    console.error("[getAthleteZones] thresholds", thErr);
    return [];
  }
  if (defErr) {
    console.error("[getAthleteZones] zone_definitions", defErr);
    return [];
  }

  const defsByDiscipline = new Map<number, ZoneDefRow[]>();
  for (const d of (defs ?? []) as ZoneDefRow[]) {
    const arr = defsByDiscipline.get(d.discipline_id) ?? [];
    arr.push(d);
    defsByDiscipline.set(d.discipline_id, arr);
  }

  const result: AthleteDisciplineZones[] = [];
  for (const t of (thresholds ?? []) as ThresholdRow[]) {
    const kind = DISCIPLINE_KIND_BY_ID[t.discipline_id];
    if (!kind) continue; // disciplina desconocida → la ignoramos
    const definitions = defsByDiscipline.get(t.discipline_id) ?? [];

    const zones = computeAthleteZones({
      discipline: kind,
      thresholdPaceSeconds: t.threshold_pace_seconds,
      thresholdCyclingDecimal: t.threshold_cycling_decimal,
      definitions,
    });

    result.push({
      disciplineId: t.discipline_id,
      disciplineKind: kind,
      thresholdPaceSeconds: t.threshold_pace_seconds,
      thresholdCyclingDecimal: t.threshold_cycling_decimal,
      zones,
    });
  }

  // Orden estable por discipline_id (natación, ciclismo, carrera).
  result.sort((a, b) => a.disciplineId - b.disciplineId);
  return result;
}
