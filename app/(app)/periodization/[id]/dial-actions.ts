"use server";

/**
 * dial-actions.ts — la LECTURA de los 3 diales del coach de un plan
 * (`coach_dial_overrides`).
 *
 * El panel que los movía (Individualización, `coach-dials-panel.tsx`) y sus
 * escrituras (`previewCoachDials`, `saveCoachDials`, `revertCoachDials`) se
 * borraron en la limpieza del 20-dic-2026 (decisión 19: el plan de grupo ya
 * adapta por nivel). Queda la lectura porque el motor sigue respetando los
 * diales que un plan YA tenga guardados: la usa
 * `mesocycle-mode-actions.ts` al recalcular las zonas de un bloque
 * (`recomputeZoneTargetsForDials`), igual que `foto-fill-core.ts` y
 * `seed-plan-volume-core.ts` los leen por su cuenta.
 */

import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import type { DialValues } from "@/lib/periodization/zone-emphasis";

const UUID = z.string().uuid({ message: "ID invalido." });

/**
 * Los valores actuales de coach_dial_overrides para un plan (0 para diales
 * sin fila -- sin mover = sin efecto).
 */
export async function fetchCoachDials(periodizationId: string): Promise<DialValues> {
  await requireCoach();
  const idCheck = UUID.safeParse(periodizationId);
  if (!idCheck.success) return {};

  // Los diales de individualización se retiraron (fase 11, 20-dic-2026): lo
  // guardado ya no se lee y los motores ven «sin mover». La tabla se queda sin
  // uso hasta su migración de borrado.
  const dials: DialValues = {};
  return dials;
}
