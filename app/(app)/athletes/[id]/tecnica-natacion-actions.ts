"use server";

/**
 * Guarda los problemas de técnica de natación del atleta
 * (`athletes.tecnica_natacion`). Fina: autentica, delega en
 * `lib/athletes/tecnica-natacion-queries.ts` y revalida la ficha.
 *
 * Lo llama components/athletes/tecnica-natacion-card.tsx.
 */

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { guardarTecnicaNatacion, type TecnicaGuardada } from "@/lib/athletes/tecnica-natacion-queries";

export async function guardarTecnicaDelAtletaAction(
  athleteId: string,
  entrada: { carencias: string[]; nota: string },
): Promise<TecnicaGuardada> {
  await requireUser();
  if (!athleteId) return { ok: false, error: "Falta el atleta." };
  const supabase = await createClient();
  const r = await guardarTecnicaNatacion(supabase, "athletes", athleteId, entrada);
  if (r.ok) revalidatePath(`/athletes/${athleteId}`, "page");
  return r;
}
