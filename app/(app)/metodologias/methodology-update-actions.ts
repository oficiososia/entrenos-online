"use server";

/**
 * Server actions de escritura de la pantalla de metodologías: actualizar la
 * metodología, la guía de una fase y las plantillas de zona (updateMethodologyAction,
 * updatePhaseGuidanceAction, updateZoneTemplatesAction). La lectura está en
 * methodology-rules-actions.ts.
 *
 * Las llama app/(app)/metodologias/methodology-rules-client.tsx.
 */

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireCoach, getCurrentProfile } from "@/lib/auth";

// ─── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Cliente de sesión (nunca service_role: no existe en Vercel desde 56b327a) +
 * guard de rol en TS.
 *
 * El permiso real de escritura lo dan las policies coach/admin de
 * supabase/migrations/20260723120000_knowledge_methodology_coach_writes_rls.sql
 * (`training_methodologies_update_coach`, `methodology_phase_guidance_update_coach`,
 * `methodology_zone_templates_{insert,update}_coach`). El guard de aquí no es la
 * defensa — es el que devuelve un error legible antes de llegar a la BD.
 */
async function getAuthorizedClient() {
  await requireCoach();
  const profile = await getCurrentProfile();
  if (!profile || (profile.role !== "coach" && profile.role !== "admin")) {
    throw new Error(
      "Unauthorized: Solo los entrenadores o administradores pueden editar las reglas de metodología.",
    );
  }
  return createClient();
}

// ─── Input types ───────────────────────────────────────────────────────────────

export interface UpdateMethodologyInput {
  id: string;
  name: string;
  description_short: string;
  description_long: string;
  when_to_use: string[];
  when_not_to_use: string[];
  coach_tips: string[];
  athlete_explanation: string;
  evidence_summary: string;
  ai_system_instructions: string;
}

export interface UpdatePhaseGuidanceInput {
  methodology_id: string;
  phase_code: string;
  phase_focus: string;
  ai_guidance: string;
  weekly_pattern: string;
  warnings: string[];
  tss_weekly_min: number | null;
  tss_weekly_max: number | null;
  quality_sessions_per_week: number | null;
  deload_volume_reduction_pct: number | null;
  taper_strategy: string;
}

export interface UpdateZoneTemplatesInput {
  methodology_id: string;
  /**
   * Fase de `methodology_zone_templates` — el vocabulario de 4 fases del motor
   * ('base' | 'build' | 'peak' | 'race'), NO el de `training_phases`. Lo trae
   * la UI en `PhaseGuidance.zone_template_phase`, ya traducido con
   * `toMethodologyPhaseCode`. Mandar 'especifico' aquí rompería el CHECK de la
   * tabla.
   */
  phase_code: string;
  /** Cada zona con su nuevo target_pct */
  zones: { zone_code: string; target_pct: number }[];
}

/**
 * Fases válidas en `methodology_zone_templates` (CHECK de la migración
 * 20260603150000). El guard vive aquí para devolver un error legible en vez de
 * un fallo opaco de constraint si alguien manda una fase real por error.
 */
const ZONE_TEMPLATE_PHASES = new Set(["base", "build", "peak", "race"]);

/**
 * Banda de distancia que edita esta pantalla. `/metodologias` es el CATÁLOGO
 * (sin atleta ni evento), así que trabaja sobre la genérica — la misma que el
 * motor usa de fallback. Las bandas long/short se siembran por migración.
 *
 * A diferencia de la LECTURA (que cae a un select sin banda si la columna no
 * existiese, para no tumbar la pantalla entera), aquí NO hay fallback a
 * propósito: una escritura contra un esquema que no está debe fallar fuerte y
 * con mensaje legible, no colarse a medias.
 */
const CATALOG_DISTANCE_BAND = "all";

// ─── Validations ───────────────────────────────────────────────────────────────

function validateMethodology(input: UpdateMethodologyInput): string | null {
  if (!input.id) return "Falta el ID de la metodología.";
  if (!input.name.trim()) return "El nombre no puede estar vacío.";
  if (!input.description_short.trim()) return "La descripción corta no puede estar vacía.";
  return null;
}

function validatePhaseGuidance(input: UpdatePhaseGuidanceInput): string | null {
  if (!input.methodology_id) return "Falta el ID de la metodología.";
  if (!input.phase_code) return "Falta el código de fase.";
  if (
    input.tss_weekly_min !== null &&
    input.tss_weekly_max !== null &&
    input.tss_weekly_min > input.tss_weekly_max
  ) {
    return `TSS mínimo (${input.tss_weekly_min}) no puede ser mayor que el máximo (${input.tss_weekly_max}).`;
  }
  if (
    input.deload_volume_reduction_pct !== null &&
    (input.deload_volume_reduction_pct < 0 || input.deload_volume_reduction_pct > 100)
  ) {
    return "La reducción de descarga debe estar entre 0 y 100.";
  }
  if (
    input.quality_sessions_per_week !== null &&
    (input.quality_sessions_per_week < 0 || input.quality_sessions_per_week > 14)
  ) {
    return "Las sesiones de calidad por semana deben estar entre 0 y 14.";
  }
  return null;
}

function validateZoneTemplates(input: UpdateZoneTemplatesInput): string | null {
  if (!input.methodology_id) return "Falta el ID de la metodología.";
  if (!input.phase_code) return "Falta el código de fase.";
  if (!ZONE_TEMPLATE_PHASES.has(input.phase_code)) {
    return `Fase de plantilla no válida (${input.phase_code}). Las plantillas de zona usan base, build, peak o race.`;
  }
  for (const z of input.zones) {
    if (z.target_pct < 0 || z.target_pct > 100) {
      return `El target_pct de la zona ${z.zone_code} debe estar entre 0 y 100.`;
    }
  }
  return null;
}

// ─── Server actions ────────────────────────────────────────────────────────────

/** Actualiza los campos de identidad de una metodología (training_methodologies). */
export async function updateMethodologyAction(
  input: UpdateMethodologyInput,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireCoach();
  const validationError = validateMethodology(input);
  if (validationError) return { ok: false, error: validationError };

  let supabase;
  try {
    supabase = await getAuthorizedClient();
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const { error } = await supabase
    .from("training_methodologies")
    .update({
      name: input.name.trim(),
      description_short: input.description_short.trim(),
      description_long: input.description_long.trim(),
      when_to_use: input.when_to_use.filter((s) => s.trim()),
      when_not_to_use: input.when_not_to_use.filter((s) => s.trim()),
      coach_tips: input.coach_tips.filter((s) => s.trim()),
      athlete_explanation: input.athlete_explanation.trim(),
      evidence_summary: input.evidence_summary.trim(),
      ai_system_instructions: input.ai_system_instructions.trim(),
    })
    .eq("id", input.id);

  if (error) {
    console.error("[updateMethodologyAction]", error);
    return { ok: false, error: error.message };
  }

  revalidatePath("/metodologias");
  return { ok: true };
}

/** Actualiza el guidance de una fase (methodology_phase_guidance). */
export async function updatePhaseGuidanceAction(
  input: UpdatePhaseGuidanceInput,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireCoach();
  const validationError = validatePhaseGuidance(input);
  if (validationError) return { ok: false, error: validationError };

  let supabase;
  try {
    supabase = await getAuthorizedClient();
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const { error } = await supabase
    .from("methodology_phase_guidance")
    .update({
      phase_focus: input.phase_focus.trim(),
      ai_guidance: input.ai_guidance.trim(),
      weekly_pattern: input.weekly_pattern.trim(),
      warnings: input.warnings.filter((s) => s.trim()),
      tss_weekly_min: input.tss_weekly_min,
      tss_weekly_max: input.tss_weekly_max,
      quality_sessions_per_week: input.quality_sessions_per_week,
      deload_volume_reduction_pct: input.deload_volume_reduction_pct,
      taper_strategy: input.taper_strategy.trim(),
    })
    .eq("methodology_id", input.methodology_id)
    .eq("phase_code", input.phase_code);

  if (error) {
    console.error("[updatePhaseGuidanceAction]", error);
    return { ok: false, error: error.message };
  }

  revalidatePath("/metodologias");
  return { ok: true };
}

/**
 * Upserta los zone_templates de una fase.
 * Si la fila (methodology_id, phase_code, zone_code) no existe, la crea.
 */
export async function updateZoneTemplatesAction(
  input: UpdateZoneTemplatesInput,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireCoach();
  const validationError = validateZoneTemplates(input);
  if (validationError) return { ok: false, error: validationError };

  if (input.zones.length === 0) return { ok: true };

  let supabase;
  try {
    supabase = await getAuthorizedClient();
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const rows = input.zones.map((z) => ({
    methodology_id: input.methodology_id,
    phase_code: input.phase_code,
    zone_code: z.zone_code,
    distance_band: CATALOG_DISTANCE_BAND,
    target_pct: z.target_pct,
  }));

  // `onConflict` DEBE listar la PK entera. Desde la migración 20260701120000 la
  // PK incluye `distance_band`, así que el viejo
  // "methodology_id,phase_code,zone_code" ya no casa con ninguna constraint
  // única y Postgres rechaza el upsert entero ("no unique or exclusion
  // constraint matching the ON CONFLICT specification"): guardar zonas desde
  // esta pantalla estaba roto.
  const { error } = await supabase
    .from("methodology_zone_templates")
    .upsert(rows, {
      onConflict: "methodology_id,phase_code,zone_code,distance_band",
    });

  if (error) {
    console.error("[updateZoneTemplatesAction]", error);
    return { ok: false, error: error.message };
  }

  revalidatePath("/metodologias");
  return { ok: true };
}
