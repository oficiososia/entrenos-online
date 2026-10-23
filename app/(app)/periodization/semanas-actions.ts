"use server";

/**
 * Server action de LA TEMPORADA CONTINUA, fina: autentica, valida el borde y
 * delega en el único camino para «una semana que falta»
 * (`asegurarSemanas`, lib/periodization/semanas-del-dueno-escritura.ts).
 *
 * La llaman el mapa de temporada al pasar de mes más allá de lo que hay
 * (`components/periodization/mapa-temporada/mapa-de-temporada.tsx`, vía
 * `AccionesDelMapa.asegurarSemanas`) y el «＋» de un día sin semana del mes
 * (`SemanaFueraDelPlan`, components/periodization/microcycle-grid.tsx), en el
 * grupo y en el atleta. Revalida las dos temporadas.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { asegurarSemanas, type DuenoDelCalendario, type ResultadoDeSemanas } from "@/lib/periodization/semanas-del-dueno-escritura";

const DUENO = z.object({ tipo: z.enum(["grupo", "atleta"]), id: z.string().uuid() });
const FECHAS = z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).min(1).max(12);

/** Deja creadas las semanas de esas fechas en el calendario del dueño. */
export async function asegurarSemanasAction(dueno: DuenoDelCalendario, fechas: string[]): Promise<ResultadoDeSemanas> {
  await requireUser();
  const d = DUENO.safeParse(dueno);
  if (!d.success) return { ok: false, error: "Calendario no válido." };
  const f = FECHAS.safeParse(fechas);
  if (!f.success) return { ok: false, error: "Fechas no válidas." };
  const supabase = await createClient();
  const r = await asegurarSemanas(supabase, d.data, f.data);
  if (r.ok && r.data.creadas > 0) {
    revalidatePath("/athletes/grupos/[id]", "page");
    revalidatePath("/athletes/[id]/temporada", "page");
  }
  return r;
}
