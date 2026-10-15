"use server";

/**
 * Server actions de «Generar para los diez» (rejilla derivada, P8). FINAS:
 * validan, abren sesión y delegan en `lib/library/generar-diez-niveles.ts`.
 *
 * Las llama el selector de planificación («Duplicar y progresar») y, cuando se
 * monte, la pantalla del nivel. La vista previa no escribe; generar escribe con
 * `machine_composed` y devuelve lo escrito para «Deshacer».
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { PeldanoEscrito } from "@/lib/library/catalog-cell-core";
import {
  deshacerDiezNiveles,
  escribirSemillaDelPlan,
  generarParaDiezNiveles,
  type ResultadoDiezNiveles,
  type ResultadoSemilla,
} from "@/lib/library/generar-diez-niveles";

const idSchema = z.number().int().positive();

/** Lo que haría «generar para los diez» con ese peldaño, sin escribir nada. */
export async function previsualizarDiezNiveles(workoutId: number): Promise<ResultadoDiezNiveles> {
  const user = await requireUser();
  const id = idSchema.safeParse(workoutId);
  if (!id.success) return { ok: false, error: "Entreno no válido." };
  const supabase = await createClient();
  return generarParaDiezNiveles(id.data, { supabase, userId: user.id, modo: "vista_previa" });
}

/** Escribe la cadena (machine_composed) y devuelve lo escrito para «Deshacer». */
export async function generarDiezNiveles(workoutId: number): Promise<ResultadoDiezNiveles> {
  const user = await requireUser();
  const id = idSchema.safeParse(workoutId);
  if (!id.success) return { ok: false, error: "Entreno no válido." };
  const supabase = await createClient();
  const r = await generarParaDiezNiveles(id.data, { supabase, userId: user.id, modo: "escribir" });
  revalidatePath("/library", "layout");
  return r;
}

const semillaSchema = z.object({
  discipline_code: z.enum(["natacion", "ciclismo", "carrera"]),
  zone_code: z.string().min(1),
  objective_code: z.string().min(1),
  nivel: z.number().int().min(1).max(10),
  texto: z.string().min(1),
});

/** Guarda el peldaño que él escribe en el plan, en su nivel (§6 (1)-(2)). */
export async function guardarSemillaDelPlan(input: z.input<typeof semillaSchema>): Promise<ResultadoSemilla> {
  const user = await requireUser();
  const p = semillaSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Datos no válidos." };
  const supabase = await createClient();
  const { nivel, texto, ...coord } = p.data;
  const r = await escribirSemillaDelPlan(supabase, user.id, coord, nivel, texto);
  if (r.ok) revalidatePath("/library", "layout");
  return r;
}

/** Deshace lo que escribió `generarDiezNiveles`, en orden inverso. */
export async function deshacerGenerarDiezNiveles(
  escritos: PeldanoEscrito[],
  zonaDeLaCelda: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireUser();
  const supabase = await createClient();
  const r = await deshacerDiezNiveles(supabase, escritos, zonaDeLaCelda);
  revalidatePath("/library", "layout");
  return r;
}
