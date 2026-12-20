"use server";

/**
 * Lo que la ventana «Meter un entreno» lee del servidor antes de guardar: los
 * peldaños del nivel donde va. Guardar sigue siendo `escribirEntreno`
 * (`escribir-entreno-actions.ts`). Fina: la lógica vive en
 * `lib/library/ventana-entreno/peldanos-del-nivel.ts`.
 */

import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { SCAFFOLD_LEVELS, SCAFFOLD_OBJECTIVES, SCAFFOLD_ZONE_CODES } from "@/lib/library/catalog-scaffold";
import { peldanosDelNivel, type PeldanosDelNivel } from "@/lib/library/ventana-entreno/peldanos-del-nivel";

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
