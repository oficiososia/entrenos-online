/**
 * Lee las propuestas de umbral pendientes del atleta
 * (`fetchPendingThresholdProposals`); la lógica pura está en
 * `lib/athletes/threshold-proposals.ts`.
 *
 * Lo llama `app/(app)/athletes/[id]/page.tsx`.
 */
import "server-only";

import { createClient } from "@/lib/supabase/server";
import type {
  ThresholdProposalRow,
  ThresholdProposalStatus,
} from "@/lib/athletes/threshold-proposals";

/**
 * Lectura de `athlete_threshold_proposals` (propuestas de umbral del atleta).
 *
 * La lógica pura de qué mostrar y cómo vive en
 * `lib/athletes/threshold-proposals.ts` (misma separación que
 * `threshold-sync.ts` puro ↔ `zones-queries.ts` con DB).
 *
 * Si la consulta falla se devuelve lista vacía: la ficha del atleta sigue
 * funcionando exactamente igual, solo que sin avisos de propuesta.
 */

function isProposalStatus(value: string): value is ThresholdProposalStatus {
  return value === "pending" || value === "adopted" || value === "discarded";
}

/**
 * Propuestas PENDIENTES de un atleta. Devuelve `[]` ante cualquier fallo —
 * un aviso que no se puede leer nunca debe tumbar la ficha del atleta.
 */
export async function fetchPendingThresholdProposals(
  athleteId: string,
): Promise<ThresholdProposalRow[]> {
  try {
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("athlete_threshold_proposals")
      .select(
        "discipline_id, proposed_pace_seconds, proposed_cycling_decimal, proposed_at, status",
      )
      .eq("athlete_id", athleteId)
      .eq("status", "pending");

    if (error || !data) {
      if (error) {
        console.warn(
          "[threshold-proposals] no se pudieron leer las propuestas (la ficha sigue OK):",
          error.message,
        );
      }
      return [];
    }

    return data.flatMap((row) =>
      isProposalStatus(row.status)
        ? [
            {
              disciplineId: row.discipline_id,
              proposedPaceSeconds: row.proposed_pace_seconds,
              proposedCyclingDecimal: row.proposed_cycling_decimal,
              proposedAt: row.proposed_at,
              status: row.status,
            },
          ]
        : [],
    );
  } catch (e) {
    console.warn(
      "[threshold-proposals] excepción leyendo propuestas (la ficha sigue OK):",
      e,
    );
    return [];
  }
}
