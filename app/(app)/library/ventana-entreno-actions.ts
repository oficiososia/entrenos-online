"use server";

/**
 * Lo que la ventana «Meter un entreno» lee del servidor antes de guardar: los
 * peldaños del nivel donde va y, con varios entrenos pegados, el plan de cada
 * uno. Guardar sigue siendo `escribirEntreno` (o `escribirVariosEntrenos`)
 * (`escribir-entreno-actions.ts`). Fina: la lógica vive en
 * `lib/library/ventana-entreno/peldanos-del-nivel.ts`.
 */

import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { SCAFFOLD_LEVELS, SCAFFOLD_OBJECTIVES, SCAFFOLD_ZONE_CODES } from "@/lib/library/catalog-scaffold";
import { peldanosDelNivel, type PeldanosDelNivel } from "@/lib/library/ventana-entreno/peldanos-del-nivel";
import {
  claveDelNivel,
  entrenosDelPegado,
  queHace,
  type EntrenoDelLote,
  type PlanDelEntreno,
} from "@/lib/library/ventana-entreno/varios";

const schema = z.object({
  discipline_code: z.enum(["natacion", "ciclismo", "carrera"]),
  zone_code: z.enum(SCAFFOLD_ZONE_CODES as unknown as [string, ...string[]]),
  objective_code: z.enum(SCAFFOLD_OBJECTIVES.map((o) => o.code) as [string, ...string[]]),
  level_n: z
    .number()
    .int()
    .refine((n) => (SCAFFOLD_LEVELS as readonly number[]).includes(n), { message: "Nivel fuera de rango" }),
});

export async function leerPeldanosDelNivel(
  input: z.input<typeof schema>,
): Promise<{ ok: true; data: PeldanosDelNivel } | { ok: false; error: string }> {
  await requireCoach();
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  try {
    const supabase = await createClient();
    return await peldanosDelNivel(supabase, parsed.data);
  } catch (e) {
    console.error("[leerPeldanosDelNivel]", e);
    return { ok: false, error: "No se han podido leer los peldaños de este nivel." };
  }
}

/* -------------------------------------------------------------------------- */
/* Varios entrenos pegados a la vez (fase 5)                                   */
/* -------------------------------------------------------------------------- */

const variosSchema = z.object({
  texto: z.string().trim().min(1).max(40_000),
  disciplina: z.enum(["natacion", "ciclismo", "carrera"]).nullable(),
});

export interface EntrenoPlaneado extends EntrenoDelLote {
  plan: PlanDelEntreno;
}

/**
 * Lo pegado, entreno a entreno: dónde va, sus piezas y qué haría guardarlo
 * (nuevo / sustituye / duplicado / por revisar). Lee cada nivel una vez. No
 * escribe nada; guardar es `escribirVariosEntrenos`.
 */
export async function planearVariosEntrenos(
  input: z.input<typeof variosSchema>,
): Promise<{ ok: true; data: EntrenoPlaneado[] } | { ok: false; error: string }> {
  await requireCoach();
  const p = variosSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Pegado no válido." };
  try {
    const supabase = await createClient();
    const lote = entrenosDelPegado(p.data.texto, p.data.disciplina);
    const niveles = new Map<string, PeldanosDelNivel["peldanos"] | null>();
    for (const e of lote) {
      const clave = claveDelNivel(e);
      if (niveles.has(clave)) continue;
      const coord = schema.safeParse({ discipline_code: e.disciplina, zone_code: e.zona, objective_code: e.objetivo, level_n: e.nivel });
      if (!coord.success) {
        niveles.set(clave, null);
        continue;
      }
      const r = await peldanosDelNivel(supabase, coord.data);
      if (!r.ok) return { ok: false, error: r.error };
      niveles.set(clave, r.data.peldanos);
    }
    return {
      ok: true,
      data: lote.map((e, i) => ({ ...e, plan: queHace(e, niveles.get(claveDelNivel(e)) ?? [], lote.slice(0, i)) })),
    };
  } catch (e) {
    console.error("[planearVariosEntrenos]", e);
    return { ok: false, error: "No he podido leer lo pegado." };
  }
}
