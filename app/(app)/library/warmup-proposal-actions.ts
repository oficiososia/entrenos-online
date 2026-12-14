"use server";

/**
 * POBLAR CALENTAMIENTOS — la action, fina, de la ficha de un bloque.
 *
 * Patrón de `docs/ESTRUCTURA.md`: `app/` enruta y valida el borde; `lib/`
 * decide. Aquí no hay ni una regla de doctrina — vive toda en
 * `lib/library/warmup-proposal-for-block.ts` y en `lib/library/warmup-checks.ts`,
 * que son puros y testeables sin request.
 *
 * MODO PROPUESTA: esta action NO escribe en el catálogo. Devuelve candidatos
 * para que el entrenador los lea. Quien guarda es `saveWarmupsToLibrary`
 * (`warmup-save-actions.ts`), y solo cuando él acepta.
 *
 * Los avisos viajan TAL CUAL hasta la respuesta. No se filtran los feos: una
 * propuesta que incumple el piso de 400 m tiene que llegar diciéndolo, porque
 * el juez es él leyendo y un aviso que no sube es un aviso que no existe.
 */

import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { errorSiCuotaAgotada } from "@/lib/ai/cuota";
import {
  proponerCalentamientosParaBloque,
  type PropuestasParaBloque,
} from "@/lib/library/warmup-proposal-for-block";

export type ProposeWarmupsResult =
  | { ok: true; data: PropuestasParaBloque }
  | { ok: false; error: string };

const inputSchema = z.object({
  block_id: z.number().int().positive(),
  /** Cuántas propuestas variadas (2-3). Default 2. */
  count: z.number().int().min(2).max(3).optional(),
  /**
   * Tamaño explícito del calentamiento (metros en natación, segundos en
   * bici/carrera). Si no viene, `lib/` lo deriva del peldaño Y LO DECLARA.
   */
  amount: z.number().int().positive().max(20_000).nullish(),
  pool_length_m: z.union([z.literal(25), z.literal(50)]).optional(),
  methodology_code: z.string().max(60).optional(),
});

export type ProposeWarmupsInput = z.input<typeof inputSchema>;

/**
 * Propone 2-3 calentamientos para un bloque del catálogo, en la disciplina que
 * toque. Sin escrituras en el catálogo.
 */
export async function proposeWarmupsForBlock(
  input: ProposeWarmupsInput,
): Promise<ProposeWarmupsResult> {
  const user = await requireCoach();

  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }

  const supabase = await createClient();
  const cuota = await errorSiCuotaAgotada(supabase, user.id);
  if (cuota) return { ok: false, error: cuota };

  try {
    const data = await proponerCalentamientosParaBloque(supabase, {
      blockId: parsed.data.block_id,
      count: parsed.data.count,
      amount: parsed.data.amount ?? null,
      poolLengthM: parsed.data.pool_length_m,
      methodologyCode: parsed.data.methodology_code,
    });
    return { ok: true, data };
  } catch (err) {
    // El modelo puede agotar su presupuesto de tiempo o devolver algo que no
    // encaja en el schema. Eso es un fallo REAL y se dice como tal — no se
    // devuelve una lista vacía, que se leería como "no hay nada que proponer".
    console.error("[proposeWarmupsForBlock]", err);
    return {
      ok: false,
      error: `No se han podido generar las propuestas: ${
        err instanceof Error ? err.message : "error desconocido"
      }`,
    };
  }
}
