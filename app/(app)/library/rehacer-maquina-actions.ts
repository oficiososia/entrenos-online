"use server";

/**
 * Server actions de «Rehacer los de máquina» (rejilla derivada, P7). FINAS:
 * validan, abren sesión y delegan en `lib/library/rehacer-maquina.ts`.
 * Vista previa (no escribe), rehacer (en su sitio, archivando lo sustituido) y
 * «Deshacer» (el token vuelve validado). La pantalla del nivel las llamará.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  deshacerRehacer,
  deshacerRehacerSchema,
  previsualizarRehacer,
  rehacerMaquina,
  type ResultadoPlanRehacer,
  type ResultadoRehacer,
} from "@/lib/library/rehacer-maquina";

const coordSchema = z.object({
  discipline_code: z.enum(["natacion", "ciclismo", "carrera"]),
  zone_code: z.string().regex(/^Z[1-8]$/),
  objective_code: z.string().min(1).max(60),
});

/** Qué se rehace en esa celda, qué está en uso y qué espera. No escribe nada. */
export async function previsualizarRehacerMaquina(coord: z.input<typeof coordSchema>): Promise<ResultadoPlanRehacer> {
  await requireCoach();
  const c = coordSchema.safeParse(coord);
  if (!c.success) return { ok: false, error: "Celda no válida." };
  const supabase = await createClient();
  return previsualizarRehacer(supabase, c.data);
}

const rehacerSchema = z.object({
  coord: coordSchema,
  workout_ids: z.array(z.number().int().positive()).max(100).optional(),
});

/** Rehace en su sitio los de máquina pedidos (o todos los que se pueden), archivando lo que había. */
export async function rehacerPeldanosDeMaquina(input: z.input<typeof rehacerSchema>): Promise<ResultadoRehacer> {
  const user = await requireCoach();
  const p = rehacerSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Datos no válidos." };
  const supabase = await createClient();
  const r = await rehacerMaquina(supabase, user.id, p.data.coord, p.data.workout_ids);
  revalidatePath("/library", "layout");
  return r;
}

/** Deshace `rehacerPeldanosDeMaquina`: cada peldaño vuelve a su texto y su copia sale del archivo. */
export async function deshacerRehacerMaquina(token: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireCoach();
  const t = deshacerRehacerSchema.safeParse(token);
  if (!t.success) return { ok: false, error: "No se puede deshacer: falta lo que había antes." };
  const supabase = await createClient();
  const r = await deshacerRehacer(supabase, t.data);
  revalidatePath("/library", "layout");
  return r;
}
