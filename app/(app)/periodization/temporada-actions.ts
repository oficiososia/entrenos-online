"use server";

/**
 * Server actions del MAPA DE TEMPORADA de UN ATLETA, finas: autentican,
 * validan el borde, delegan en
 * `lib/periodization/mapa-temporada/plan-del-atleta-escritura.ts` y revalidan
 * el plan y su mapa. Las gemelas del grupo están en
 * `app/(app)/athletes/grupos/plan-del-grupo-actions.ts`.
 *
 * Además, lo único del plan que el mapa no edita: su nombre
 * (`renombrarPlanDelAtletaAction`) y borrarlo (`borrarPlanDelAtletaAction`),
 * desde «Plan» en la cabecera de la temporada.
 *
 * Crear un plan nunca escribe de un clic: la pantalla enseña antes
 * `vistaPreviaDeCreacionAction` y solo «Crear el plan» llama a
 * `crearPlanDelAtletaAction`. Cambiar bloques: vista previa, guardar (que
 * devuelve el borrador de antes) y deshacer (guardar ese borrador).
 *
 * Las ata a su atleta la página `/athletes/[id]/temporada` (`AccionesDelMapa`,
 * lib/periodization/mapa-temporada/fuente.ts) y las llama `MapaDeTemporada`
 * (components/periodization/mapa-temporada/).
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { parsearBorrador } from "@/lib/periodization/mapa-temporada/borrador-schema";
import {
  antesDeDeshacerCreacionDelAtleta,
  borrarPlanDelAtleta,
  crearPlanDelAtleta,
  deshacerCreacionDelAtleta,
  guardarBloquesDelAtleta,
  renombrarPlanDelAtleta,
  vistaPreviaDeBloquesDelAtleta,
  vistaPreviaDeCreacion,
  type BloquesDelAtletaGuardados,
  type ResultadoDelAtleta,
  type VistaPreviaDeCreacion,
  type VistaPreviaDelAtleta,
} from "@/lib/periodization/mapa-temporada/plan-del-atleta-escritura";

const UUID = z.string().uuid({ message: "ID inválido." });

/** La temporada de los atletas (donde se ve y se edita cualquier plan de atleta). */
function revalidarPlan(): void {
  revalidatePath("/athletes/[id]/temporada", "page");
}

/** Lo que se escribiría al crear el plan del atleta, sin escribir nada. */
export async function vistaPreviaDeCreacionAction(athleteId: string, borrador: unknown): Promise<ResultadoDelAtleta<VistaPreviaDeCreacion>> {
  await requireUser();
  const a = UUID.safeParse(athleteId);
  if (!a.success) return { ok: false, error: "Atleta no válido." };
  const b = parsearBorrador(borrador);
  if (!b.ok) return { ok: false, error: b.error };
  const supabase = await createClient();
  return vistaPreviaDeCreacion(supabase, a.data, b.borrador);
}

/** Crea el plan del atleta con los bloques del borrador (después de la vista previa). */
export async function crearPlanDelAtletaAction(
  athleteId: string,
  input: { borrador: unknown; nombre?: string | null },
): Promise<ResultadoDelAtleta<{ planId: string; semanas: number; aviso: string | null }>> {
  await requireUser();
  const a = UUID.safeParse(athleteId);
  if (!a.success) return { ok: false, error: "Atleta no válido." };
  const b = parsearBorrador(input?.borrador);
  if (!b.ok) return { ok: false, error: b.error };
  const nombre = z.string().max(120).nullable().optional().safeParse(input?.nombre);
  if (!nombre.success) return { ok: false, error: "El nombre es demasiado largo (120 como mucho)." };
  const supabase = await createClient();
  const r = await crearPlanDelAtleta(supabase, a.data, { borrador: b.borrador, nombre: nombre.data ?? null });
  if (r.ok) {
    revalidatePath("/athletes", "page");
    revalidatePath(`/athletes/${a.data}`, "page");
    revalidarPlan();
  }
  return r;
}

/** Lo que cambiaría en los bloques del plan del atleta, sin escribir nada. */
export async function vistaPreviaDeBloquesDelAtletaAction(planId: string, borrador: unknown): Promise<ResultadoDelAtleta<VistaPreviaDelAtleta>> {
  await requireUser();
  const p = UUID.safeParse(planId);
  if (!p.success) return { ok: false, error: "Plan no válido." };
  const b = parsearBorrador(borrador);
  if (!b.ok) return { ok: false, error: b.error };
  const supabase = await createClient();
  return vistaPreviaDeBloquesDelAtleta(supabase, p.data, b.borrador);
}

/**
 * Guarda los bloques del plan del atleta. Devuelve el borrador de antes (para
 * «Deshacer», que es esta misma acción con él). Si el plan viene del de un
 * grupo, sin `confirmarVinculo` no escribe y responde `confirmar: "vinculo"`.
 */
export async function guardarBloquesDelAtletaAction(
  planId: string,
  borrador: unknown,
  opts: { confirmarVinculo?: boolean } = {},
): Promise<ResultadoDelAtleta<BloquesDelAtletaGuardados>> {
  await requireUser();
  const p = UUID.safeParse(planId);
  if (!p.success) return { ok: false, error: "Plan no válido." };
  const b = parsearBorrador(borrador);
  if (!b.ok) return { ok: false, error: b.error };
  const supabase = await createClient();
  const r = await guardarBloquesDelAtleta(supabase, p.data, b.borrador, { confirmarVinculo: opts?.confirmarVinculo === true });
  if (r.ok) revalidarPlan();
  return r;
}

/** ¿Se puede deshacer la creación? (para el aviso). */
export async function antesDeDeshacerCreacionDelAtletaAction(planId: string): Promise<ResultadoDelAtleta<{ nombre: string }>> {
  await requireUser();
  const p = UUID.safeParse(planId);
  if (!p.success) return { ok: false, error: "Plan no válido." };
  const supabase = await createClient();
  return antesDeDeshacerCreacionDelAtleta(supabase, p.data);
}

/** Deshace la creación: borra el plan recién creado si aún no tiene entrenos. */
export async function deshacerCreacionDelAtletaAction(planId: string): Promise<ResultadoDelAtleta<{ nombre: string }>> {
  await requireUser();
  const p = UUID.safeParse(planId);
  if (!p.success) return { ok: false, error: "Plan no válido." };
  const supabase = await createClient();
  const r = await deshacerCreacionDelAtleta(supabase, p.data);
  if (r.ok) {
    revalidatePath("/athletes", "page");
    revalidatePath("/athletes/[id]", "page");
  }
  return r;
}

/** Cambia el nombre del plan. */
export async function renombrarPlanDelAtletaAction(planId: string, nombre: string): Promise<ResultadoDelAtleta<{ nombre: string }>> {
  await requireUser();
  const p = UUID.safeParse(planId);
  if (!p.success) return { ok: false, error: "Plan no válido." };
  if (typeof nombre !== "string") return { ok: false, error: "Nombre no válido." };
  const supabase = await createClient();
  const r = await renombrarPlanDelAtleta(supabase, p.data, nombre);
  if (r.ok) revalidarPlan();
  return r;
}

/** Borra el plan entero (bloques, semanas y entrenos). */
export async function borrarPlanDelAtletaAction(planId: string): Promise<ResultadoDelAtleta<{ athleteId: string | null }>> {
  await requireUser();
  const p = UUID.safeParse(planId);
  if (!p.success) return { ok: false, error: "Plan no válido." };
  const supabase = await createClient();
  const r = await borrarPlanDelAtleta(supabase, p.data);
  if (r.ok) {
    revalidatePath("/athletes", "page");
    if (r.data.athleteId) revalidatePath(`/athletes/${r.data.athleteId}`, "page");
    revalidatePath("/athletes/[id]/temporada", "page");
  }
  return r;
}
