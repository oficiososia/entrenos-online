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
import { createClient } from "@/lib/supabase/server";
import { DIAL_NAMES, type DialName, type DialValues } from "@/lib/periodization/zone-emphasis";

const UUID = z.string().uuid({ message: "ID invalido." });

/**
 * Los valores actuales de coach_dial_overrides para un plan (0 para diales
 * sin fila -- sin mover = sin efecto).
 */
export async function fetchCoachDials(periodizationId: string): Promise<DialValues> {
  await requireCoach();
  const idCheck = UUID.safeParse(periodizationId);
  if (!idCheck.success) return {};

  const supabase = await createClient();
  const { data } = await supabase
    .from("coach_dial_overrides")
    .select("dial_name, value")
    .eq("plan_id", periodizationId);

  const dials: DialValues = {};
  for (const row of (data ?? []) as Array<{ dial_name: string; value: number }>) {
    if ((DIAL_NAMES as readonly string[]).includes(row.dial_name)) {
      dials[row.dial_name as DialName] = Number(row.value);
    }
  }
  return dials;
}
