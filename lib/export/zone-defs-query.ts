/**
 * `getZoneDefinitions`: lee la tabla `zone_definitions` (% estándar por zona,
 * iguales para todos los atletas) indexada por disciplina y código de zona.
 *
 * Lo llaman `lib/export/export-queries.ts` y
 * `app/(app)/library/warmup-session-time-actions.ts`.
 */
import "server-only";

import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { DISCIPLINE_KIND_BY_ID } from "@/lib/zones";
import type {
  ZoneDefinition,
  ZoneDefinitionsByDiscipline,
} from "@/lib/export/trainingpeaks";

interface ZoneDefRow {
  discipline_id: number;
  zone_code: string;
  pct_low: number;
  pct_high: number;
}

/**
 * Carga las `zone_definitions` (% estándar de cada zona, IGUALES para todos los
 * atletas) y las indexa por disciplina + código de zona.
 *
 * A diferencia de `getAthleteZones`, esto NO depende del umbral concreto del
 * atleta: el export a TrainingPeaks usa solo zona + % del umbral (TP calcula el
 * ritmo/potencia desde el perfil del propio atleta en TP).
 *
 * RLS permite lectura a cualquier `authenticated`. Devuelve un map vacío si hay
 * error (el export degrada a mostrar solo la zona, p.ej. "Z4").
 */
// Memoizado con React.cache: Map no es serializable para 'use cache'.
export const getZoneDefinitions = cache(
  async function getZoneDefinitions(): Promise<ZoneDefinitionsByDiscipline> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("zone_definitions")
    .select("discipline_id, zone_code, pct_low, pct_high");

  const byDiscipline: ZoneDefinitionsByDiscipline = new Map();
  if (error) {
    console.error("[getZoneDefinitions]", error);
    return byDiscipline;
  }

  for (const row of (data ?? []) as ZoneDefRow[]) {
    const kind = DISCIPLINE_KIND_BY_ID[row.discipline_id];
    if (!kind) continue;
    const inner = byDiscipline.get(kind) ?? new Map<string, ZoneDefinition>();
    inner.set(row.zone_code, {
      zoneCode: row.zone_code,
      pctLow: row.pct_low,
      pctHigh: row.pct_high,
    });
    byDiscipline.set(kind, inner);
  }

  return byDiscipline;
},
);
