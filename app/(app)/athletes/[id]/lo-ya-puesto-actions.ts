"use server";

/**
 * lo-ya-puesto-actions.ts — Server actions del BANNER DE LESIÓN (gestión de
 * lesiones L4): leer lo que hay que revisar y devolver, aplicar lo decidido en
 * «Revisar», «Devolver» al alta, «Visto» en un aviso de dolor y la respuesta a
 * «Me he recuperado» del atleta («Confirmar alta» / «Aún no»). FINAS:
 * validan el borde y delegan en `lib/athletes/lesiones/lo-ya-puesto-queries.ts`.
 * La RLS decide quién puede (el atleta es del entrenador).
 *
 * Las llama `components/athletes/lesiones/banner-de-lesion.tsx`.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { aplicarRevision, devolver, leerLoYaPuesto, marcarDolorVisto, type LoYaPuesto } from "@/lib/athletes/lesiones/lo-ya-puesto-queries";
import { aunNoRecuperado, confirmarRecuperacion } from "@/lib/athletes/lesiones/recuperacion-queries";
import { decisionesPorLesionSchema, mapaDeDecisionesPorLesion, type DecisionPorLesion } from "@/lib/athletes/lesiones/por-lesion";
import { todayIso } from "@/lib/periodization/utils";

type Resultado<T> = { ok: true; data: T } | { ok: false; error: string };

const UUID = z.string().uuid({ message: "ID inválido." });

function refrescar(athleteId: string) {
  revalidatePath(`/athletes/${athleteId}`, "page");
  revalidatePath(`/athletes/${athleteId}/temporada`, "page");
}

/** El banner y sus dos listas. **Solo lee.** */
export async function leerLoYaPuestoAction(input: {
  athleteId: string;
  porLesion?: Record<string, DecisionPorLesion>;
}): Promise<Resultado<LoYaPuesto>> {
  await requireCoach();
  const a = UUID.safeParse(input.athleteId);
  const d = decisionesPorLesionSchema.safeParse(input.porLesion);
  if (!a.success || !d.success) return { ok: false, error: "Datos no válidos." };
  return leerLoYaPuesto(await createClient(), a.data, todayIso(), mapaDeDecisionesPorLesion(d.data));
}

/** «Revisar»: escribe lo decidido sobre lo ya puesto. */
export async function aplicarRevisionAction(input: {
  athleteId: string;
  porLesion?: Record<string, DecisionPorLesion>;
}): Promise<Resultado<{ cambiadas: number; quitadas: number; dejadas: number }>> {
  await requireCoach();
  const a = UUID.safeParse(input.athleteId);
  const d = decisionesPorLesionSchema.safeParse(input.porLesion);
  if (!a.success || !d.success) return { ok: false, error: "Datos no válidos." };
  const r = await aplicarRevision(await createClient(), a.data, todayIso(), mapaDeDecisionesPorLesion(d.data));
  if (r.ok) refrescar(a.data);
  return r;
}

/** «Devolver»: lo de antes de la lesión, en las filas elegidas. */
export async function devolverAction(input: { athleteId: string; ajustes: string[] }): Promise<Resultado<{ devueltas: number; errores: string[] }>> {
  await requireCoach();
  const p = z.object({ athleteId: UUID, ajustes: z.array(UUID).min(1).max(200) }).safeParse(input);
  if (!p.success) return { ok: false, error: "Datos no válidos." };
  const r = await devolver(await createClient(), p.data.athleteId, todayIso(), p.data.ajustes);
  if (r.ok) refrescar(p.data.athleteId);
  return r;
}

/** «Visto» en un aviso de dolor. */
export async function marcarDolorVistoAction(input: { athleteId: string; reporteId: string }): Promise<Resultado<null>> {
  await requireCoach();
  const p = z.object({ athleteId: UUID, reporteId: UUID }).safeParse(input);
  if (!p.success) return { ok: false, error: "Datos no válidos." };
  const r = await marcarDolorVisto(await createClient(), p.data.athleteId, p.data.reporteId);
  if (r.ok) refrescar(p.data.athleteId);
  return r;
}

/**
 * «Confirmar alta» a un «Me he recuperado»: el alta de siempre, hoy. Lo
 * adaptado NO se toca (decisión del 12-nov): queda en «Devolver».
 */
export async function confirmarRecuperacionAction(input: { athleteId: string; injuryId: string }): Promise<Resultado<null>> {
  await requireCoach();
  const p = z.object({ athleteId: UUID, injuryId: UUID }).safeParse(input);
  if (!p.success) return { ok: false, error: "Datos no válidos." };
  const r = await confirmarRecuperacion(await createClient(), p.data.injuryId, p.data.athleteId, todayIso());
  if (r.ok) {
    refrescar(p.data.athleteId);
    revalidatePath("/dashboard"); // el chip «Dice recuperado» del roster
  }
  return r;
}

/** «Aún no» a un «Me he recuperado»: la lesión sigue igual y él puede volver a pedirlo. */
export async function aunNoRecuperadoAction(input: { athleteId: string; injuryId: string }): Promise<Resultado<null>> {
  await requireCoach();
  const p = z.object({ athleteId: UUID, injuryId: UUID }).safeParse(input);
  if (!p.success) return { ok: false, error: "Datos no válidos." };
  const r = await aunNoRecuperado(await createClient(), p.data.injuryId, p.data.athleteId);
  if (r.ok) {
    refrescar(p.data.athleteId);
    revalidatePath("/dashboard");
  }
  return r;
}
