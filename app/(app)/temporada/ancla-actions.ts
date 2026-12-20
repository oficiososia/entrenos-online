"use server";

/**
 * ancla-actions.ts — las server actions del ANCLA A LA CARRERA A (decisión 11,
 * fase 8), FINAS: autentican, validan el borde con zod y delegan en
 * `lib/temporada/ancla-mover.ts`, que comprueba que el plan es de un atleta de
 * este entrenador. Las llaman `components/temporada/ancla-de-la-temporada.tsx`
 * y `components/temporada/nueva-temporada.tsx`.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { hoyEnMadrid } from "@/lib/periodization/utils";
import {
  anclarLaTemporada,
  dejarLosBloquesDondeEstan,
  moverLosBloques,
  type BloquesMovidos,
  type ResultadoDelAncla,
} from "@/lib/temporada/ancla-mover";

const UUID = z.string().uuid({ message: "ID inválido." });

function revalidar(): void {
  revalidatePath("/temporada/atleta/[id]", "page");
  revalidatePath("/athletes/[id]/temporada", "page");
}

/** Ancla la temporada a una carrera A del atleta (null = quitar el ancla). */
export async function anclarTemporadaAction(
  planId: string,
  carreraId: string | null,
): Promise<ResultadoDelAncla<{ carreraId: string | null; fecha: string | null }>> {
  const user = await requireCoach();
  const p = UUID.safeParse(planId);
  if (!p.success) return { ok: false, error: "Temporada no válida." };
  const c = UUID.nullable().safeParse(carreraId);
  if (!c.success) return { ok: false, error: "Carrera no válida." };
  const supabase = await createClient();
  const r = await anclarLaTemporada(supabase, { planId: p.data, coachId: user.id, carreraId: c.data });
  if (r.ok) revalidar();
  return r;
}

/** «Dejarlos donde están»: la carrera se movió, los bloques no. */
export async function dejarBloquesDondeEstanAction(planId: string): Promise<ResultadoDelAncla<{ fecha: string }>> {
  const user = await requireCoach();
  const p = UUID.safeParse(planId);
  if (!p.success) return { ok: false, error: "Temporada no válida." };
  const supabase = await createClient();
  const r = await dejarLosBloquesDondeEstan(supabase, { planId: p.data, coachId: user.id });
  if (r.ok) revalidar();
  return r;
}

/** «Mover»: los bloques siguen a la carrera A las semanas que se movió. */
export async function moverBloquesAction(planId: string, semanas: number): Promise<ResultadoDelAncla<BloquesMovidos>> {
  const user = await requireCoach();
  const p = UUID.safeParse(planId);
  if (!p.success) return { ok: false, error: "Temporada no válida." };
  const n = z.number().int().min(-52).max(52).safeParse(semanas);
  if (!n.success || n.data === 0) return { ok: false, error: "Semanas no válidas." };
  const supabase = await createClient();
  const r = await moverLosBloques(supabase, { planId: p.data, coachId: user.id, hoy: hoyEnMadrid(), semanasEsperadas: n.data });
  if (r.ok) revalidar();
  return r;
}
