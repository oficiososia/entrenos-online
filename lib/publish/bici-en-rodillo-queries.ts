import "server-only";

/**
 * bici-en-rodillo-queries.ts — LAS FECHAS EN QUE LA BICI VA «EN RODILLO» POR
 * LESIÓN, leídas de la base. **Solo lee.** Recibe el cliente de Supabase:
 * quién lee lo decide quien llama, y la RLS hace el resto.
 *
 * La regla es la de `lib/athletes/lesiones/en-rodillo.ts` (pura); aquí solo se
 * leen sus lesiones con `leerLesionesParaElReloj` y se le pasan. UN sitio para
 * las dos salidas que llevan la marca:
 *
 *  · lo que viaja al reloj (`eventosDeLaSemana`, `eventos-de-la-semana.ts`), y
 *  · lo que él pega en TrainingPeaks («Copiar» sesión/día/semana,
 *    `biciEnRodilloParaCopiar` en `app/(app)/periodization/copiar-sesion-actions.ts`).
 *
 * Si las lesiones no se pueden leer, `ok: false`: quien llama NO sigue como si
 * no hubiera ninguna (nunca a carretera a ciegas).
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { leerLesionesParaElReloj, type QuienLeeLesiones } from "@/lib/athletes/injuries-queries";
import { fechasConBiciEnRodillo } from "@/lib/athletes/lesiones/en-rodillo";
import { todayIso } from "@/lib/periodization/utils";

/** De esas fechas, en las que su bici va solo en rodillo; `ok: false` si no se pudieron leer sus lesiones. */
export async function biciEnRodilloDeLasFechas(
  supabase: SupabaseClient,
  athleteId: string,
  quien: QuienLeeLesiones,
  fechas: Iterable<string>,
): Promise<{ ok: true; fechas: Set<string> } | { ok: false }> {
  const lesiones = await leerLesionesParaElReloj(supabase, athleteId, quien);
  if (!lesiones.ok) return { ok: false };
  return { ok: true, fechas: fechasConBiciEnRodillo(lesiones.lesiones, fechas, todayIso()) };
}

/**
 * El atleta de una semana (microciclo → mesociclo → periodización). `null` si
 * no se ve (RLS) o no es de un atleta; `ok: false` si la lectura falló.
 */
export async function atletaDelMicrociclo(
  supabase: SupabaseClient,
  microcycleId: string,
): Promise<{ ok: true; athleteId: string | null } | { ok: false }> {
  const { data, error } = await supabase
    .from("microcycles")
    .select("mesocycle:mesocycles(periodization:periodizations(athlete_id))")
    .eq("id", microcycleId)
    .maybeSingle();
  if (error) return { ok: false };
  const meso = (data as { mesocycle?: unknown } | null)?.mesocycle;
  const m = (Array.isArray(meso) ? meso[0] : meso) as { periodization?: unknown } | null | undefined;
  const p = (Array.isArray(m?.periodization) ? m?.periodization[0] : m?.periodization) as
    | { athlete_id?: string | null }
    | null
    | undefined;
  return { ok: true, athleteId: p?.athlete_id ?? null };
}
