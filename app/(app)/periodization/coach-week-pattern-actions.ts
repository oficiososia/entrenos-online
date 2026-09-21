"use server";

/**
 * coach-week-pattern-actions.ts — server actions finas de la SEMANA TIPO del
 * coach (`coach_week_pattern`, migración 20260803110000): su patrón de días
 * por defecto, declarado UNA vez y sembrado en cada plan nuevo
 * (createPeriodization → seedDayPreferencesFromCoachPattern).
 *
 * Mismo reparto que day-preferences-actions.ts (la variante POR PLAN): aquí
 * solo auth + zod; la lectura/escritura real vive en
 * lib/periodization/coach-week-pattern.ts. Dos diferencias deliberadas:
 *
 *  - El dueño es el USUARIO (RLS directa coach_id = auth.uid()), no un plan:
 *    no hay periodizationId en las firmas.
 *  - DEPLOY-GATED: si la tabla aún no está desplegada (42P01), la lectura
 *    devuelve NULL y la UI (chip "Semana tipo" del lienzo de /nueva) no
 *    renderiza nada — la feature se oculta, jamás rompe la página.
 *
 * Editar el default NO regenera ni toca ningún plan existente: solo cambia lo
 * que se sembrará en los planes que se creen a partir de ahora.
 */

import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { mensajeDeFormulario } from "@/lib/errores";
import {
  deleteCoachWeekPatternPin as deleteCore,
  fetchCoachWeekPattern as fetchCore,
  upsertCoachWeekPatternPin as upsertCore,
  type CoachWeekPatternItem,
} from "@/lib/periodization/coach-week-pattern";
import { SLOT_KINDS, type SlotKind } from "@/lib/periodization/day-preferences";

const disciplineCodeSchema = z.string().min(1).max(40);
const slotKindSchema = z.enum(SLOT_KINDS);
const dayOfWeekSchema = z.number().int().min(1).max(7);

export type CoachWeekPatternActionResult = { ok: true } | { ok: false; error: string };

/**
 * Lee el patrón del coach autenticado. `null` = la tabla no existe todavía (o
 * la lectura falló): la UI debe ocultar la feature. `[]` = tabla desplegada
 * pero sin patrón aún: la UI ofrece "Definir mi semana tipo".
 */
export async function fetchMyCoachWeekPattern(): Promise<CoachWeekPatternItem[] | null> {
  await requireUser();
  const supabase = await createClient();
  return fetchCore(supabase);
}

/**
 * Fija un día por defecto: la larga MUEVE su día único; la calidad AÑADE un
 * día (hasta 3 por disciplina — multi-calidad, ver day-preferences.ts).
 */
export async function upsertMyCoachWeekPatternPin(input: {
  disciplineCode: string;
  slotKind: SlotKind;
  dayOfWeek: number;
}): Promise<CoachWeekPatternActionResult> {
  const user = await requireUser();

  const discCheck = disciplineCodeSchema.safeParse(input.disciplineCode);
  if (!discCheck.success) return { ok: false, error: mensajeDeFormulario(discCheck.error) };
  const slotCheck = slotKindSchema.safeParse(input.slotKind);
  if (!slotCheck.success) return { ok: false, error: mensajeDeFormulario(slotCheck.error) };
  const dayCheck = dayOfWeekSchema.safeParse(input.dayOfWeek);
  if (!dayCheck.success) return { ok: false, error: mensajeDeFormulario(dayCheck.error) };

  const supabase = await createClient();
  const result = await upsertCore(supabase, {
    coachId: user.id,
    disciplineCode: discCheck.data,
    slotKind: slotCheck.data,
    dayOfWeek: dayCheck.data,
  });
  if (!result.ok) {
    console.error("[upsertMyCoachWeekPatternPin]", result.error);
  }
  return result;
}

/**
 * Quita un pin del default (los planes ya sembrados no se tocan). Con
 * `dayOfWeek` borra SOLO ese día (multi-calidad); sin él, el par completo.
 */
export async function deleteMyCoachWeekPatternPin(input: {
  disciplineCode: string;
  slotKind: SlotKind;
  dayOfWeek?: number;
}): Promise<CoachWeekPatternActionResult> {
  const user = await requireUser();

  const discCheck = disciplineCodeSchema.safeParse(input.disciplineCode);
  if (!discCheck.success) return { ok: false, error: mensajeDeFormulario(discCheck.error) };
  const slotCheck = slotKindSchema.safeParse(input.slotKind);
  if (!slotCheck.success) return { ok: false, error: mensajeDeFormulario(slotCheck.error) };
  const dayCheck = dayOfWeekSchema.optional().safeParse(input.dayOfWeek);
  if (!dayCheck.success) return { ok: false, error: mensajeDeFormulario(dayCheck.error) };

  const supabase = await createClient();
  const result = await deleteCore(supabase, {
    coachId: user.id,
    disciplineCode: discCheck.data,
    slotKind: slotCheck.data,
    dayOfWeek: dayCheck.data,
  });
  if (!result.ok) {
    console.error("[deleteMyCoachWeekPatternPin]", result.error);
  }
  return result;
}
