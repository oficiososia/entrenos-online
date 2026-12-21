"use server";

/**
 * day-preferences-actions.ts — F1 autoría-directa-entrenador
 * (docs/specs/autoria-directa-entrenador/diseno-plantilla-adaptador.md §L1):
 * server actions finas del
 * patrón semanal del coach (`periodization_day_preferences`). Auth + zod +
 * revalidate aquí; la lectura/escritura real vive en
 * lib/periodization/day-preferences.ts (RLS hace el chequeo de propiedad —
 * mismo criterio que el resto de actions de este directorio, ver
 * foto-actions.ts / dial-actions.ts).
 *
 * Escritura doble (fase 12): tras guardar en `periodization_day_preferences`
 * (la que leen los motores), `reflejarSinRomper` rehace las filas del plan en
 * `semanas_tipo` (lib/temporada/semanas-tipo-tabla.ts); sin la migración
 * aplicada no hace nada, y un fallo suyo no tumba la acción.
 *
 * Guardar una preferencia NO regenera nada: el patrón se aplica en el
 * siguiente Rellenar/Regenerar de la foto (el motor "propone, no pisa").
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { mensajeDeFormulario } from "@/lib/errores";
import {
  fetchDayPreferences as fetchDayPreferencesCore,
  upsertDayPreference as upsertDayPreferenceCore,
  deleteDayPreference as deleteDayPreferenceCore,
  SLOT_KINDS,
  type DayPreferenceItem,
  type SlotKind,
} from "@/lib/periodization/day-preferences";
import { reflejarSinRomper } from "@/lib/temporada/semanas-tipo-tabla";

const UUID = z.string().uuid({ message: "ID inválido." });
const disciplineCodeSchema = z.string().min(1).max(40);
const slotKindSchema = z.enum(SLOT_KINDS);
const dayOfWeekSchema = z.number().int().min(1).max(7);

export type DayPreferenceActionResult = { ok: true } | { ok: false; error: string };

/** Lee el patrón semanal completo de un plan (rejilla "Patrón semanal" en /objetivos). */
export async function fetchDayPreferences(periodizationId: string): Promise<DayPreferenceItem[]> {
  await requireCoach();
  const idCheck = UUID.safeParse(periodizationId);
  if (!idCheck.success) return [];

  const supabase = await createClient();
  return fetchDayPreferencesCore(supabase, periodizationId);
}

/**
 * Fija un día del patrón: la larga (hasta 2) y la calidad (hasta 3) AÑADEN un
 * día por disciplina; con la migración 20260803150000 (calidad) o
 * 20261019120000 (2ª larga) sin aplicar, el 2º día devuelve un error legible,
 * ver day-preferences.ts.
 */
export async function upsertDayPreference(input: {
  periodizationId: string;
  disciplineCode: string;
  slotKind: SlotKind;
  dayOfWeek: number;
}): Promise<DayPreferenceActionResult> {
  await requireCoach();

  const idCheck = UUID.safeParse(input.periodizationId);
  if (!idCheck.success) return { ok: false, error: mensajeDeFormulario(idCheck.error) };
  const discCheck = disciplineCodeSchema.safeParse(input.disciplineCode);
  if (!discCheck.success) return { ok: false, error: mensajeDeFormulario(discCheck.error) };
  const slotCheck = slotKindSchema.safeParse(input.slotKind);
  if (!slotCheck.success) return { ok: false, error: mensajeDeFormulario(slotCheck.error) };
  const dayCheck = dayOfWeekSchema.safeParse(input.dayOfWeek);
  if (!dayCheck.success) return { ok: false, error: mensajeDeFormulario(dayCheck.error) };

  const supabase = await createClient();
  const result = await upsertDayPreferenceCore(supabase, {
    periodizationId: idCheck.data,
    disciplineCode: discCheck.data,
    slotKind: slotCheck.data,
    dayOfWeek: dayCheck.data,
  });
  if (!result.ok) {
    console.error("[upsertDayPreference]", result.error);
    return result;
  }

  await reflejarSinRomper(supabase, idCheck.data, "upsertDayPreference");
  revalidatePath(`/periodization/${idCheck.data}`, "page");
  revalidatePath(`/periodization/${idCheck.data}/objetivos`, "page");
  return { ok: true };
}

/**
 * Quita el pin de una disciplina+tipo (vuelve a la heurística del scheduler).
 * Con `dayOfWeek` borra SOLO ese día (multi-calidad: quitar el pin del jueves
 * no toca el del martes); sin él, el par completo.
 */
export async function deleteDayPreference(input: {
  periodizationId: string;
  disciplineCode: string;
  slotKind: SlotKind;
  dayOfWeek?: number;
}): Promise<DayPreferenceActionResult> {
  await requireCoach();

  const idCheck = UUID.safeParse(input.periodizationId);
  if (!idCheck.success) return { ok: false, error: mensajeDeFormulario(idCheck.error) };
  const discCheck = disciplineCodeSchema.safeParse(input.disciplineCode);
  if (!discCheck.success) return { ok: false, error: mensajeDeFormulario(discCheck.error) };
  const slotCheck = slotKindSchema.safeParse(input.slotKind);
  if (!slotCheck.success) return { ok: false, error: mensajeDeFormulario(slotCheck.error) };
  const dayCheck = dayOfWeekSchema.optional().safeParse(input.dayOfWeek);
  if (!dayCheck.success) return { ok: false, error: mensajeDeFormulario(dayCheck.error) };

  const supabase = await createClient();
  const result = await deleteDayPreferenceCore(supabase, {
    periodizationId: idCheck.data,
    disciplineCode: discCheck.data,
    slotKind: slotCheck.data,
    dayOfWeek: dayCheck.data,
  });
  if (!result.ok) {
    console.error("[deleteDayPreference]", result.error);
    return result;
  }

  await reflejarSinRomper(supabase, idCheck.data, "deleteDayPreference");
  revalidatePath(`/periodization/${idCheck.data}`, "page");
  revalidatePath(`/periodization/${idCheck.data}/objetivos`, "page");
  return { ok: true };
}
