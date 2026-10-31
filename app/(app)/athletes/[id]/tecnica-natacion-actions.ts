"use server";

/**
 * Guarda los problemas de técnica de natación del atleta
 * (`athletes.tecnica_natacion`) y su piscina (`athletes.pool_length_m`, 25 o
 * 50). Finas: autentican, delegan en `lib/athletes/tecnica-natacion-queries.ts`
 * y `piscina-natacion-queries.ts`, y revalidan la ficha.
 *
 * Lo llama components/athletes/tecnica-natacion-card.tsx.
 */

import { revalidatePath } from "next/cache";
import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { guardarTecnicaNatacion, type TecnicaGuardada } from "@/lib/athletes/tecnica-natacion-queries";
import { guardarPiscinaNatacion, type PiscinaGuardada } from "@/lib/athletes/piscina-natacion-queries";

export async function guardarTecnicaDelAtletaAction(
  athleteId: string,
  entrada: { carencias: string[]; nota: string },
): Promise<TecnicaGuardada> {
  await requireCoach();
  if (!athleteId) return { ok: false, error: "Falta el atleta." };
  const supabase = await createClient();
  const r = await guardarTecnicaNatacion(supabase, "athletes", athleteId, entrada);
  if (r.ok) revalidatePath(`/athletes/${athleteId}`, "page");
  return r;
}

/** La piscina del atleta (25, 50 o `null` para borrarla). */
export async function guardarPiscinaDelAtletaAction(athleteId: string, piscina: 25 | 50 | null): Promise<PiscinaGuardada> {
  await requireCoach();
  if (!athleteId) return { ok: false, error: "Falta el atleta." };
  const supabase = await createClient();
  const r = await guardarPiscinaNatacion(supabase, "athletes", athleteId, piscina);
  if (r.ok) revalidatePath(`/athletes/${athleteId}`, "page");
  return r;
}
