"use server";

/**
 * Server actions de «Generar para los diez» (rejilla derivada, P8). FINAS:
 * validan, abren sesión y delegan en `lib/library/generar-diez-niveles.ts`.
 *
 * Las llaman el diálogo «Duplicar semana» tras «Escribir otro»
 * (`components/periodization/duplicate-week-dialog.tsx`), el panel «Escribir
 * un entreno» al guardar en N10 (las dos, por `DiezNivelesDelPeldano`) y «Bajar
 * N… a todos los niveles» de la pantalla de la celda
 * (`components/library/bajar-el-nivel.tsx`): vista previa, generar y
 * «Deshacer». La vista previa no escribe; generar escribe las derivadas como
 * `machine_generated` y devuelve el «Deshacer», que vuelve validado.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { deshacerPeldanoCore } from "@/lib/library/catalog-cell-core";
import { deshacerSustituciones } from "@/lib/library/sustituir-peldano";
import {
  deshacerDiezNiveles,
  deshacerDiezNivelesSchema,
  deshacerNivelEnDiez,
  deshacerNivelEnDiezSchema,
  deshacerSemillaSchema,
  escribirSemillaDelPlan,
  generarNivelParaDiezNiveles,
  generarParaDiezNiveles,
  type ResultadoDiezNiveles,
  type ResultadoNivelEnDiez,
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

/** Escribe la cadena y devuelve lo escrito y su «Deshacer». */
export async function generarDiezNiveles(workoutId: number): Promise<ResultadoDiezNiveles> {
  const user = await requireUser();
  const id = idSchema.safeParse(workoutId);
  if (!id.success) return { ok: false, error: "Entreno no válido." };
  const supabase = await createClient();
  const r = await generarParaDiezNiveles(id.data, { supabase, userId: user.id, modo: "escribir" });
  revalidatePath("/library", "layout");
  return r;
}

/** Deshace lo que escribió `generarDiezNiveles`. El token se valida antes de tocar nada. */
export async function deshacerGenerarDiezNiveles(token: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireUser();
  const t = deshacerDiezNivelesSchema.safeParse(token);
  if (!t.success) return { ok: false, error: "No se puede deshacer: falta lo que había antes." };
  const supabase = await createClient();
  const r = await deshacerDiezNiveles(supabase, t.data);
  revalidatePath("/library", "layout");
  return r;
}

const semillaSchema = z.object({
  discipline_code: z.enum(["natacion", "ciclismo", "carrera"]),
  zone_code: z.string().regex(/^Z[1-8]$/),
  objective_code: z.string().min(1),
  nivel: z.number().int().min(1).max(10),
  texto: z.string().trim().min(1).max(4000),
  /** En un nivel lleno: el peldaño de máquina que sustituir (si no, el de máquina más alto libre). */
  sustituir: z.number().int().positive().optional(),
});

/** Guarda el peldaño que él escribe en el plan, en su nivel (§6 (1)-(2)); en un nivel lleno sustituye a uno de máquina. */
export async function guardarSemillaDelPlan(input: z.input<typeof semillaSchema>): Promise<ResultadoSemilla> {
  const user = await requireUser();
  const p = semillaSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Datos no válidos." };
  const supabase = await createClient();
  const { nivel, texto, sustituir, ...coord } = p.data;
  const r = await escribirSemillaDelPlan(supabase, user.id, coord, nivel, texto, "coach_authored", sustituir);
  if (r.ok) revalidatePath("/library", "layout");
  return r;
}

/** Deshace `guardarSemillaDelPlan`: el peldaño vuelve a como estaba (y lo sustituido, de su archivo). */
export async function deshacerSemillaDelPlan(token: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireUser();
  const t = deshacerSemillaSchema.safeParse(token);
  if (!t.success) return { ok: false, error: "No se puede deshacer: falta lo que había antes." };
  const supabase = await createClient();
  const r = t.data.sustitucion
    ? await deshacerSustituciones(supabase, [t.data.sustitucion], t.data.zona)
    : await deshacerPeldanoCore(supabase, t.data.escrito, t.data.zona);
  revalidatePath("/library", "layout");
  return r.ok ? { ok: true } : { ok: false, error: r.error };
}

/* -------------------------------------------------------------------------- */
/* «Bajar N… a todos los niveles»: el nivel entero                              */
/* -------------------------------------------------------------------------- */

const nivelSchema = z.object({
  discipline_code: z.enum(["natacion", "ciclismo", "carrera"]),
  zone_code: z.string().regex(/^Z[1-8]$/),
  objective_code: z.string().min(1).max(60),
  nivel: z.number().int().min(1).max(10),
});

/** Lo que haría bajar cada peldaño del nivel a los diez, sin escribir nada. */
export async function previsualizarNivelEnDiez(input: z.input<typeof nivelSchema>): Promise<ResultadoNivelEnDiez> {
  const user = await requireUser();
  const p = nivelSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Nivel no válido." };
  const { nivel, ...coord } = p.data;
  const supabase = await createClient();
  return generarNivelParaDiezNiveles(coord, nivel, { supabase, userId: user.id, modo: "vista_previa" });
}

/** Escribe la cadena de cada peldaño del nivel y devuelve su «Deshacer». */
export async function generarNivelEnDiez(input: z.input<typeof nivelSchema>): Promise<ResultadoNivelEnDiez> {
  const user = await requireUser();
  const p = nivelSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Nivel no válido." };
  const { nivel, ...coord } = p.data;
  const supabase = await createClient();
  const r = await generarNivelParaDiezNiveles(coord, nivel, { supabase, userId: user.id, modo: "escribir" });
  revalidatePath("/library", "layout");
  return r;
}

/** Deshace `generarNivelEnDiez`. El token se valida antes de tocar nada. */
export async function deshacerNivelEnDiezAccion(token: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireUser();
  const t = deshacerNivelEnDiezSchema.safeParse(token);
  if (!t.success) return { ok: false, error: "No se puede deshacer: falta lo que había antes." };
  const supabase = await createClient();
  const r = await deshacerNivelEnDiez(supabase, t.data);
  revalidatePath("/library", "layout");
  return r;
}
