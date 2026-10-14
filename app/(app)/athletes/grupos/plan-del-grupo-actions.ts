"use server";

/**
 * Server actions del PLAN DE TEMPORADA DEL GRUPO, finas: autentican, validan
 * el borde, delegan en `lib/grupos/plan-del-grupo-escritura.ts` (y el
 * sugeridor del grupo) y revalidan la ficha del grupo y los planes de sus
 * atletas. Las llaman `components/grupos/plan-del-grupo/*` y la marca del
 * grupo en el plan de un atleta.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { DecisionDeConflicto } from "@/lib/grupos/aplicar-plan";
import {
  aplicarPlanDelGrupo,
  cambiarHueco,
  crearPlanDelGrupo,
  deshacerAplicacion,
  mantenerElMio,
  marcarRevisado,
  ponerHueco,
  previsualizarAplicacion,
  quitarHueco,
  volverALoDelGrupo,
  type Resultado,
  type ResultadoAplicar,
  type VistaPrevia,
} from "@/lib/grupos/plan-del-grupo-escritura";
import { sugerenciasParaHuecoDelGrupo, type SugerenciasDelGrupo } from "@/lib/grupos/sugeridor-del-grupo";

const UUID = z.string().uuid({ message: "ID inválido." });
const DIA = z.number().int().min(1).max(7);
const DECISIONES = z.record(z.string().max(80), z.enum(["adoptar", "mantener"])).optional();
const SOLO = z.array(UUID).max(200).optional();

function revalidarPlan(grupoId?: string | null): void {
  if (grupoId) revalidatePath(`/athletes/grupos/${grupoId}`, "page");
  else revalidatePath("/athletes/grupos/[id]", "page");
  revalidatePath("/periodization/[id]", "page");
}

export async function crearPlanDelGrupoAction(grupoId: string): Promise<Resultado<{ planId: string; semanas: number }>> {
  await requireUser();
  const g = UUID.safeParse(grupoId);
  if (!g.success) return { ok: false, error: "Grupo no válido." };
  const supabase = await createClient();
  const r = await crearPlanDelGrupo(supabase, g.data);
  if (r.ok) revalidarPlan(g.data);
  return r;
}

const ponerSchema = z.object({
  grupoId: UUID,
  planId: UUID,
  microcycleId: UUID,
  dia: DIA,
  workoutId: z.number().int().positive().nullable().optional(),
  titulo: z.string().max(200).nullable().optional(),
  disciplina: z.enum(["natacion", "ciclismo", "carrera", "gimnasio"]).nullable().optional(),
  fijado: z.boolean().optional(),
  notas: z.string().max(2000).nullable().optional(),
});

export async function ponerHuecoAction(input: z.input<typeof ponerSchema>): Promise<Resultado<{ id: string }>> {
  await requireUser();
  const p = ponerSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Hueco no válido." };
  const supabase = await createClient();
  const r = await ponerHueco(supabase, p.data);
  if (r.ok) revalidarPlan(p.data.grupoId);
  return r;
}

const cambiarSchema = z.object({
  dia: DIA.optional(),
  microcycleId: UUID.optional(),
  workoutId: z.number().int().positive().optional(),
  fijado: z.boolean().optional(),
  notas: z.string().max(2000).nullable().optional(),
  carreraId: UUID.nullable().optional(),
});

export async function cambiarHuecoAction(
  grupoId: string,
  slotId: string,
  cambios: z.input<typeof cambiarSchema>,
): Promise<Resultado> {
  await requireUser();
  const s = UUID.safeParse(slotId);
  const c = cambiarSchema.safeParse(cambios);
  if (!s.success || !c.success) return { ok: false, error: "Cambio no válido." };
  const supabase = await createClient();
  const r = await cambiarHueco(supabase, s.data, c.data);
  if (r.ok) revalidarPlan(grupoId);
  return r;
}

export async function quitarHuecoAction(grupoId: string, slotId: string, devolver = false): Promise<Resultado> {
  await requireUser();
  const s = UUID.safeParse(slotId);
  if (!s.success) return { ok: false, error: "Hueco no válido." };
  const supabase = await createClient();
  const r = await quitarHueco(supabase, s.data, devolver === true);
  if (r.ok) revalidarPlan(grupoId);
  return r;
}

export async function sugerenciasParaHuecoDelGrupoAction(input: {
  grupoId: string;
  planId: string;
  microcycleId: string;
  dia: number;
}): Promise<Resultado<SugerenciasDelGrupo>> {
  await requireUser();
  const p = z.object({ grupoId: UUID, planId: UUID, microcycleId: UUID, dia: DIA }).safeParse(input);
  if (!p.success) return { ok: false, error: "Hueco no válido." };
  const supabase = await createClient();
  const r = await sugerenciasParaHuecoDelGrupo(supabase, p.data);
  return r.ok ? { ok: true, data: r.data } : r;
}

export async function previsualizarAplicacionAction(
  planId: string,
  opts: { decisiones?: Record<string, DecisionDeConflicto>; soloAtletas?: string[] } = {},
): Promise<Resultado<VistaPrevia>> {
  await requireUser();
  const p = UUID.safeParse(planId);
  const d = DECISIONES.safeParse(opts.decisiones);
  const s = SOLO.safeParse(opts.soloAtletas);
  if (!p.success || !d.success || !s.success) return { ok: false, error: "Petición no válida." };
  const supabase = await createClient();
  return previsualizarAplicacion(supabase, p.data, { decisiones: d.data, soloAtletas: s.data });
}

export async function aplicarPlanDelGrupoAction(
  grupoId: string,
  planId: string,
  opts: { decisiones?: Record<string, DecisionDeConflicto>; soloAtletas?: string[] } = {},
): Promise<Resultado<ResultadoAplicar>> {
  await requireUser();
  const p = UUID.safeParse(planId);
  const d = DECISIONES.safeParse(opts.decisiones);
  const s = SOLO.safeParse(opts.soloAtletas);
  if (!p.success || !d.success || !s.success) return { ok: false, error: "Petición no válida." };
  const supabase = await createClient();
  const r = await aplicarPlanDelGrupo(supabase, p.data, { decisiones: d.data, soloAtletas: s.data });
  if (r.ok) revalidarPlan(grupoId);
  return r;
}

export async function deshacerAplicacionAction(
  grupoId: string,
  applicationId: string,
): Promise<Resultado<{ atletas: number; errores: string[] }>> {
  await requireUser();
  const a = UUID.safeParse(applicationId);
  if (!a.success) return { ok: false, error: "Aplicación no válida." };
  const supabase = await createClient();
  const r = await deshacerAplicacion(supabase, a.data);
  if (r.ok) revalidarPlan(grupoId);
  return r;
}

export async function volverALoDelGrupoAction(athleteId: string, slotId: string): Promise<Resultado<{ hecho: string }>> {
  await requireUser();
  const a = UUID.safeParse(athleteId);
  const s = UUID.safeParse(slotId);
  if (!a.success || !s.success) return { ok: false, error: "Petición no válida." };
  const supabase = await createClient();
  const r = await volverALoDelGrupo(supabase, a.data, s.data);
  if (r.ok) revalidarPlan(null);
  return r;
}

export async function mantenerElMioAction(athleteId: string, slotId: string): Promise<Resultado> {
  await requireUser();
  const a = UUID.safeParse(athleteId);
  const s = UUID.safeParse(slotId);
  if (!a.success || !s.success) return { ok: false, error: "Petición no válida." };
  const supabase = await createClient();
  const r = await mantenerElMio(supabase, a.data, s.data);
  if (r.ok) revalidarPlan(null);
  return r;
}

export async function marcarRevisadoAction(assignmentId: string): Promise<Resultado> {
  await requireUser();
  const a = UUID.safeParse(assignmentId);
  if (!a.success) return { ok: false, error: "Sesión no válida." };
  const supabase = await createClient();
  const r = await marcarRevisado(supabase, a.data);
  if (r.ok) revalidarPlan(null);
  return r;
}
