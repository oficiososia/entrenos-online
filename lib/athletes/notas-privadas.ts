/**
 * Las notas privadas del entrenador sobre su atleta (`athlete_coach_notes`, una
 * fila por atleta con nota). Viven en su propia tabla porque el atleta lee su
 * fila de `athletes` entera: aquí la RLS solo deja pasar a quien lo gestiona.
 *
 * Se leen incrustadas en la consulta de la ficha (`ConNotasPrivadas`): con la
 * sesión de un atleta llegan `null`. Sin "use server": lo usan las lecturas de la
 * ficha, el alta, el copiloto y el MCP, y `saveCoachNotes` para guardar.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";

/**
 * Lo que trae `athlete_coach_notes ( notes )` en un `select` de `athletes`. Es 1:1:
 * PostgREST da un objeto o `null`; el cliente sin tipos la cree una lista.
 */
export interface ConNotasPrivadas {
  athlete_coach_notes?: { notes: string } | { notes: string }[] | null;
}

export function notasPrivadasDe(fila: ConNotasPrivadas): string | null {
  const incrustada = fila.athlete_coach_notes;
  return (Array.isArray(incrustada) ? incrustada[0] : incrustada)?.notes ?? null;
}

/** Guarda las notas; vacías = se borra la fila. La RLS decide quién puede. */
export async function guardarNotasPrivadas(
  supabase: SupabaseClient<Database>,
  athleteId: string,
  notas: string,
): Promise<{ error: { message: string } | null }> {
  const tabla = supabase.from("athlete_coach_notes");
  const { error } =
    notas.trim() === ""
      ? await tabla.delete().eq("athlete_id", athleteId)
      : await tabla.upsert({ athlete_id: athleteId, notes: notas }, { onConflict: "athlete_id" });
  return { error };
}
