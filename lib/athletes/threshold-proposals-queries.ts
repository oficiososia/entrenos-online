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
 * NOTA DE TIPOS. La tabla la crea
 * `supabase/migrations/20260720120000_athlete_threshold_proposals.sql`, que
 * está PENDIENTE DE APLICAR, así que `lib/database.types.ts` todavía no la
 * declara y `supabase.from("athlete_threshold_proposals")` no typecheckea.
 * Se usa el mismo cast defensivo que ya emplea el repo del atleta para
 * `athletes.body_weight_kg` (columna real que el tipo no conoce): se tipa a
 * mano la forma de la fila y se castea el acceso. Cuando se regeneren los
 * tipos, el cast se puede borrar sin tocar nada más.
 *
 * Mientras la migración no esté aplicada, la consulta falla (tabla
 * inexistente) y se devuelve lista vacía: la ficha del atleta sigue
 * funcionando exactamente igual, solo que sin avisos de propuesta.
 */

interface RawProposalRow {
  discipline_id: number;
  proposed_pace_seconds: number | null;
  proposed_cycling_decimal: number | null;
  proposed_at: string;
  status: string;
}

type ProposalsQueryClient = {
  from: (table: "athlete_threshold_proposals") => {
    select: (columns: string) => {
      eq: (
        column: "athlete_id",
        value: string,
      ) => {
        eq: (
          column: "status",
          value: ThresholdProposalStatus,
        ) => PromiseLike<{
          data: RawProposalRow[] | null;
          error: { message: string } | null;
        }>;
      };
    };
  };
};

function isProposalStatus(value: string): value is ThresholdProposalStatus {
  return value === "pending" || value === "adopted" || value === "discarded";
}

/**
 * Propuestas PENDIENTES de un atleta. Devuelve `[]` ante cualquier fallo
 * (incluida la migración sin aplicar) — un aviso que no se puede leer nunca
 * debe tumbar la ficha del atleta.
 */
export async function fetchPendingThresholdProposals(
  athleteId: string,
): Promise<ThresholdProposalRow[]> {
  try {
    const supabase = await createClient();
    const client = supabase as unknown as ProposalsQueryClient;

    const { data, error } = await client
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
