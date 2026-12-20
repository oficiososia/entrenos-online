"use server";

/**
 * alternativas-actions.ts — las acciones de «Alternativas» de un nado del plan
 * del grupo (`components/grupos/plan-del-grupo/alternativas-del-hueco.tsx`).
 * Finas: validan y delegan en `lib/grupos/alternativas-del-hueco-queries.ts`.
 * Elegir una alternativa (y deshacerla) cambia la sesión del grupo: llega sola
 * a sus atletas (`aplicarCambiosDelGrupoTrasEscribir`, fase 4).
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  alternativasDelHueco,
  deshacerAlternativa,
  elegirAlternativa,
  proponerConSwimPro,
  type AlternativasDelHueco,
  type DeshacerAlternativa,
} from "@/lib/grupos/alternativas-del-hueco-queries";
import type { Alternativa } from "@/lib/grupos/alternativas-del-hueco";
import { aplicarCambiosDelGrupoTrasEscribir, planDeLaSesionDelGrupo } from "@/lib/grupos/plan-del-grupo-escritura";

type Resultado<T> = { ok: true; data: T } | { ok: false; error: string };

const UUID = z.string().uuid();

function revalidarPlan(grupoId: string): void {
  revalidatePath(`/athletes/grupos/${grupoId}`, "page");
  revalidatePath("/periodization/[id]", "page");
  revalidatePath("/temporada/atleta/[id]", "page");
  revalidatePath("/temporada/grupo/[id]", "page");
}

/** Tras cambiar la sesión del grupo: a sus atletas, sin hacer fallar lo guardado. */
async function aplicarSolo(supabase: Awaited<ReturnType<typeof createClient>>, huecoId: string): Promise<void> {
  await aplicarCambiosDelGrupoTrasEscribir(supabase, await planDeLaSesionDelGrupo(supabase, huecoId));
}

export async function alternativasDelHuecoAction(grupoId: string, huecoId: string): Promise<Resultado<AlternativasDelHueco>> {
  await requireCoach();
  const g = UUID.safeParse(grupoId);
  const h = UUID.safeParse(huecoId);
  if (!g.success || !h.success) return { ok: false, error: "Petición no válida." };
  return alternativasDelHueco(await createClient(), g.data, h.data);
}

export async function proponerConSwimProAction(grupoId: string, huecoId: string, excluir: string[]): Promise<Resultado<Alternativa>> {
  await requireCoach();
  const g = UUID.safeParse(grupoId);
  const h = UUID.safeParse(huecoId);
  const x = z.array(z.string().max(500)).max(30).safeParse(excluir);
  if (!g.success || !h.success || !x.success) return { ok: false, error: "Petición no válida." };
  return proponerConSwimPro(await createClient(), g.data, h.data, x.data);
}

const elegidaSchema = z.object({
  origen: z.enum(["biblioteca", "forma", "swim-pro", "repertorio"]),
  workoutId: z.number().int().positive().nullable(),
  texto: z.string().min(1).max(2000),
  duracionS: z.number().int().positive().max(86_400).nullable().optional(),
  distanciaM: z.number().positive().max(1_000_000).nullable().optional(),
  niveles: z.array(z.object({ nivel: z.number().int().min(1).max(10), texto: z.string().max(2000).nullable() })).max(10),
});

export async function elegirAlternativaAction(
  grupoId: string,
  huecoId: string,
  alt: z.input<typeof elegidaSchema>,
): Promise<Resultado<DeshacerAlternativa>> {
  await requireCoach();
  const g = UUID.safeParse(grupoId);
  const h = UUID.safeParse(huecoId);
  const a = elegidaSchema.safeParse(alt);
  if (!g.success || !h.success || !a.success) return { ok: false, error: "Petición no válida." };
  const supabase = await createClient();
  const r = await elegirAlternativa(supabase, g.data, h.data, a.data);
  if (!r.ok) return r;
  await aplicarSolo(supabase, h.data);
  revalidarPlan(g.data);
  return r;
}

const deshacerSchema = z.object({
  huecoId: UUID,
  antes: z.object({
    workoutId: z.number().int().positive().nullable(),
    titulo: z.string().nullable(),
    fijado: z.boolean(),
    zona: z.string().nullable(),
    duracionPedidaS: z.number().int().positive().max(86_400).nullable().optional(),
    distanciaPedidaM: z.number().positive().max(1_000_000).nullable().optional(),
  }),
  escritas: z.array(z.number().int().positive()).max(10),
});

export async function deshacerAlternativaAction(grupoId: string, d: z.input<typeof deshacerSchema>): Promise<Resultado<null>> {
  await requireCoach();
  const g = UUID.safeParse(grupoId);
  const x = deshacerSchema.safeParse(d);
  if (!g.success || !x.success) return { ok: false, error: "Petición no válida." };
  const supabase = await createClient();
  const r = await deshacerAlternativa(supabase, x.data);
  if (!r.ok) return r;
  await aplicarSolo(supabase, x.data.huecoId);
  revalidarPlan(g.data);
  return r;
}
