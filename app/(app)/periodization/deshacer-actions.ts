"use server";

/**
 * deshacer-actions.ts — «Deshacer» la última pasada automática de un plan
 * (Rellenar, Regenerar, Completar semana, Duplicar, horizonte). Acción fina:
 * valida, resuelve la sesión y delega en lib/periodization/lotes-deshacer.ts,
 * donde está el porqué. La llama el toast de esas acciones
 * (components/periodization/toast-con-deshacer.ts).
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { deshacerLote, type ResultadoDeshacer } from "@/lib/periodization/lotes-deshacer";

const UUID = z.string().uuid({ message: "ID inválido." });

export async function deshacerAccionAutomatica(
  loteId: string,
): Promise<{ ok: true; data: ResultadoDeshacer } | { ok: false; error: string }> {
  await requireCoach();
  const idCheck = UUID.safeParse(loteId);
  if (!idCheck.success) return { ok: false, error: "No encuentro esa acción para deshacerla." };
  const supabase = await createClient();
  const r = await deshacerLote(supabase, idCheck.data);
  if (r.ok) revalidatePath(`/periodization/${r.data.periodizationId}`, "page");
  return r;
}
