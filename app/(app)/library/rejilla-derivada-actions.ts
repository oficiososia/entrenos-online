"use server";

/**
 * LEER LA REJILLA DERIVADA DE UN NIVEL. **Solo lee.**
 *
 * Fina: valida la coordenada, lee la celda entera con `leerCeldaDerivable`
 * (sus diez niveles y todos sus peldaños, suyos y de máquina) y delega en
 * `rejillaDeNivel` (`lib/library/rejilla-derivada.ts`), que corre el motor
 * (`derivarNivel`) y lo deja listo para pintar. Diseño:
 * `docs/specs/rejilla-derivada/propuesta.md` §3.
 *
 * La pinta `components/library/rejilla-derivada.tsx` en la pantalla de la
 * celda y en la ficha del nivel. Un fallo de lectura vuelve como fallo, nunca
 * como «no hay peldaños».
 */

import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { leerCeldaDerivable } from "@/lib/library/derivar/celda-queries";
import { rejillaDeNivel, type RejillaDerivadaVista } from "@/lib/library/rejilla-derivada";
import { asDisciplineCode } from "@/lib/workouts/codigos";

export type ActionResult<T = void> = { ok: true; data: T } | { ok: false; error: string };

const entradaSchema = z.object({
  discipline_code: z.string().min(1).max(20),
  zone_code: z.string().min(1).max(8),
  objective_code: z.string().min(1).max(60),
  nivel: z.number().int().min(1).max(10),
});

export async function leerRejillaDerivada(
  input: z.input<typeof entradaSchema>,
): Promise<ActionResult<RejillaDerivadaVista>> {
  await requireUser();
  const parsed = entradaSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  const disciplina = asDisciplineCode(parsed.data.discipline_code);
  if (!disciplina) return { ok: false, error: "Disciplina no válida." };

  const supabase = await createClient();
  const celda = await leerCeldaDerivable(supabase, {
    discipline_code: disciplina,
    zone_code: parsed.data.zone_code,
    objective_code: parsed.data.objective_code,
  });
  if (!celda.ok) return { ok: false, error: celda.error };
  return { ok: true, data: rejillaDeNivel(celda.data, parsed.data.nivel) };
}
