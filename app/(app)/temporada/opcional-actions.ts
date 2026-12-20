"use server";

/**
 * Server actions de la marca «Opcional» (decisión 15), finas: autentican,
 * validan el borde y delegan en `lib/periodization/sesion-opcional-escritura.ts`.
 * Las llaman la ficha de la sesión del atleta
 * (`components/periodization/assignment-detail-sheet.tsx`) y la sesión del
 * grupo (`components/grupos/plan-del-grupo/modal-del-hueco.tsx` y
 * `panel-hueco-grupo.tsx`). La pantalla se refresca sola (`router.refresh`).
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { marcarHuecoOpcional, marcarSesionOpcional, type ResultadoOpcional } from "@/lib/periodization/sesion-opcional-escritura";

const UUID = z.string().uuid();

export async function marcarSesionOpcionalAction(assignmentId: string, opcional: boolean): Promise<ResultadoOpcional> {
  await requireCoach();
  const id = UUID.safeParse(assignmentId);
  if (!id.success || typeof opcional !== "boolean") return { ok: false, error: "Sesión no válida." };
  const supabase = await createClient();
  const r = await marcarSesionOpcional(supabase, id.data, opcional);
  if (r.ok) revalidatePath("/temporada/atleta/[id]", "page");
  return r;
}

export async function marcarHuecoOpcionalAction(grupoId: string, slotId: string, opcional: boolean): Promise<ResultadoOpcional> {
  await requireCoach();
  const g = UUID.safeParse(grupoId);
  const s = UUID.safeParse(slotId);
  if (!g.success || !s.success || typeof opcional !== "boolean") return { ok: false, error: "Sesión no válida." };
  const supabase = await createClient();
  const r = await marcarHuecoOpcional(supabase, s.data, opcional);
  if (r.ok) {
    revalidatePath(`/athletes/grupos/${g.data}`, "page");
    revalidatePath(`/temporada/grupo/${g.data}`, "page");
  }
  return r;
}
