"use server";

/**
 * aviso-del-grupo-actions.ts — «Entendido» del aviso «El grupo cambió 3
 * sesiones el 20-dic» de la Temporada del atleta (fase 4). Fina: autentica,
 * valida y delega en `lib/temporada/aviso-del-grupo-queries.ts`. La llama
 * `components/temporada/aviso-del-grupo.tsx`.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { marcarAvisosVistos } from "@/lib/temporada/aviso-del-grupo-queries";

const entrada = z.object({
  athleteId: z.string().uuid(),
  aplicaciones: z.array(z.string().uuid()).min(1).max(100),
});

export async function entendidoAvisoDelGrupoAction(
  athleteId: string,
  aplicaciones: string[],
): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireCoach();
  const p = entrada.safeParse({ athleteId, aplicaciones });
  if (!p.success) return { ok: false, error: "Petición no válida." };
  const r = await marcarAvisosVistos(await createClient(), p.data.athleteId, p.data.aplicaciones);
  if (r.ok) revalidatePath(`/temporada/atleta/${p.data.athleteId}`, "page");
  return r;
}
