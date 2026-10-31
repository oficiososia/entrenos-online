"use server";

/**
 * Server actions de los umbrales de cada temporada del histórico: «Calcular»
 * (`calcularDelHistorico`) y corregir un valor a mano (`corregirUmbralTemporada`).
 * Finas: validan el borde y delegan en `lib/athletes/umbrales-por-temporada-queries.ts`.
 * Los umbrales de hoy solo se rellenan si están vacíos (con los de la última
 * temporada); uno con valor no se pisa.
 *
 * Las llama `components/athletes/umbrales-por-temporada.tsx`.
 */

import { revalidatePath } from "next/cache";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  calcularUmbralesPorTemporada,
  corregirUmbralDeTemporada,
  type ResultadoCalcular,
  type ResultadoCorregir,
} from "@/lib/athletes/umbrales-por-temporada-queries";
import { esColumnaDelTss } from "@/lib/athletes/umbrales-con-fecha";

function revalidar(athleteId: string): void {
  // La ficha entera: su cabecera y todas sus pestañas (PMC, Carga…).
  revalidatePath(`/athletes/${athleteId}`, "layout");
}

export async function calcularDelHistorico(input: { athleteId: string }): Promise<ResultadoCalcular> {
  const user = await requireCoach();
  const supabase = await createClient();
  const r = await calcularUmbralesPorTemporada(supabase, input.athleteId, user.id);
  if (r.ok) revalidar(input.athleteId);
  return r;
}

export async function corregirUmbralTemporada(input: {
  athleteId: string;
  desde: string;
  columna: string;
  valor: number | null;
}): Promise<ResultadoCorregir> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.desde)) return { ok: false, error: "Temporada no válida." };
  if (!esColumnaDelTss(input.columna)) return { ok: false, error: "Columna no válida." };
  await requireCoach();
  const supabase = await createClient();
  const r = await corregirUmbralDeTemporada(supabase, input.athleteId, input.desde, input.columna, input.valor);
  if (r.ok) revalidar(input.athleteId);
  return r;
}
