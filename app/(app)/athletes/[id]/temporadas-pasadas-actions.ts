"use server";

/**
 * Acción fina del veredicto del entrenador sobre el resumen de una temporada
 * pasada: valida el borde y delega en `ponerVeredicto`
 * (lib/corpus/veredicto.ts). Generar el resumen NO va aquí: es la ruta
 * `POST /api/corpus/resumen-temporada` (una llamada de hasta 4 minutos).
 *
 * Lo llama components/athletes/temporadas-pasadas/veredicto-de-temporada.tsx.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { mensajeDeFormulario } from "@/lib/errores";
import { ACCIONES_DE_VEREDICTO, TOPE_TEXTO_VEREDICTO, ponerVeredicto } from "@/lib/corpus/veredicto";

const Entrada = z.object({
  athleteId: z.string().uuid(),
  temporadaId: z.string().uuid(),
  accion: z.enum(ACCIONES_DE_VEREDICTO),
  texto: z.string().max(TOPE_TEXTO_VEREDICTO).nullable(),
});

export async function ponerVeredictoDeTemporada(
  input: z.input<typeof Entrada>,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const parsed = Entrada.safeParse(input);
  if (!parsed.success) return { ok: false, error: mensajeDeFormulario(parsed.error) };

  const user = await requireCoach();
  const supabase = await createClient();
  const r = await ponerVeredicto(supabase, {
    temporadaId: parsed.data.temporadaId,
    coachId: user.id,
    accion: parsed.data.accion,
    texto: parsed.data.texto,
  });
  if (r.ok) revalidatePath(`/athletes/${parsed.data.athleteId}`);
  return r;
}
