"use server";

/**
 * mesocycle-mode-actions.ts - Increment 2 de los MODOS DE BLOQUE
 * (lib/periodization/block-modes.ts): server actions del SELECTOR de modo
 * (base|calidad|descarga|afinamiento) + el toggle de limitador-por-bloque
 * ("prioriza natación/bici/carrera"), dentro del panel de individualización
 * (components/periodization/coach-dials-panel.tsx).
 *
 * Mismo contrato Modo B que dial-actions.ts (plan-implementacion.md §1.3,
 * Fase 5 punto 5): elegir un modo/prioridad NUNCA aplica directo.
 * `previewMesocycleBlockMode` calcula el impacto -- SOLO en las semanas de
 * ESE mesociclo -- sin escribir nada; `saveMesocycleBlockMode` persiste
 * mesocycles.coach_block_mode/coach_limiter_discipline, y luego RE-LEE de BD
 * (recomputeZoneTargetsForDials sin override) para recalcular
 * microcycle_zone_targets -- prueba que el motor lee el modo de BD, no de un
 * valor en memoria. Es el MISMO motor que "mover un dial"
 * (recomputeZoneTargetsForDials, ahora mesociclo-aware): respeta
 * is_manual_override / objetivos de periodo aceptados / periodizacion
 * inversa exactamente igual que dial-actions.ts.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { PostgrestError } from "@supabase/supabase-js";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fillFotoGridCore } from "@/lib/periodization/foto-fill-core";
import {
  recomputeZoneTargetsForDials,
  type MicrocycleZoneTargetDiff,
} from "@/lib/periodization/coach-dial-recompute";
import { isMissingColumnError } from "@/lib/periodization/validation-queue";
import { fetchCoachDials } from "./dial-actions";
import type { BlockMode } from "@/lib/periodization/block-modes";

const UUID = z.string().uuid({ message: "ID invalido." });

/** Disciplina para el toggle de limitador-por-bloque (mesocycles.coach_limiter_discipline). */
export type LimiterDisciplineOption = "natacion" | "ciclismo" | "carrera";

// BLOCK_MODES (block-modes.ts) y Discipline (discipline-volume.ts) son 4/3
// literales cerrados -- si cambian alli, este schema debe actualizarse a
// mano. Mismo criterio que dialValuesSchema en dial-actions.ts, que tampoco
// deriva el schema de DIAL_NAMES dinamicamente.
const blockModeSchema = z.enum(["base", "calidad", "descarga", "afinamiento"]).nullable();
const limiterDisciplineSchema = z.enum(["natacion", "ciclismo", "carrera"]).nullable();
// Objetivo de bloque (G7 Fase 1): frase libre del coach, <=500 chars (calza con
// el CHECK de la columna coach_block_objective). Se normaliza a null cuando
// llega vacío/espacios (ver saveMesocycleBlockMode). Opcional en el input:
// cuando el caller NO lo pasa (undefined), la columna NO se toca.
const objectiveTextSchema = z
  .string()
  .max(500, { message: "El objetivo del bloque no puede superar los 500 caracteres." })
  .nullable();

export type MesocycleModeActionResult = { ok: true } | { ok: false; error: string };

export interface MesocycleModeOption {
  id: string;
  order_index: number;
  start_date: string;
  end_date: string;
  phase_name: string;
  phase_color_hex: string;
  coach_block_mode: BlockMode | null;
  /** G7 Fase 1: frase de objetivo del coach para este bloque. NULL = sin objetivo. */
  coach_block_objective: string | null;
  coach_limiter_discipline: LimiterDisciplineOption | null;
}

/**
 * Lista los mesociclos del plan (orden cronologico) para el picker del
 * selector de modo. Self-fetch client-side desde CoachDialsPanel -- mismo
 * patron que fetchCoachDials/fetchActivePeriodObjectives/fetchPeriodizationInverse
 * (el panel no recibe la lista de mesociclos por props).
 */
export async function fetchMesocyclesForModePicker(
  periodizationId: string,
): Promise<MesocycleModeOption[]> {
  await requireUser();
  const idCheck = UUID.safeParse(periodizationId);
  if (!idCheck.success) return [];

  const supabase = await createClient();

  // DEFENSIVO pre-deploy (mismo patrón que fetchPeriodizationById con
  // generated_status): intenta traer coach_block_objective (columna nueva,
  // 20260720130000_mesocycle_block_objective.sql). Si aún no existe en BD
  // (42703), reintenta SIN ella — el picker de modo sigue funcionando y el
  // objetivo cae a null hasta que se aplique la migración.
  const MODE_PICKER_SELECT_BASE =
    "id, order_index, start_date, end_date, coach_block_mode, coach_limiter_discipline, training_phases ( name, color_hex )";

  let data: unknown[] | null;
  let error: Pick<PostgrestError, "code" | "message"> | null;

  ({ data, error } = await supabase
    .from("mesocycles")
    .select(`${MODE_PICKER_SELECT_BASE}, coach_block_objective`)
    .eq("periodization_id", periodizationId)
    .order("order_index", { ascending: true }));

  if (error && isMissingColumnError(error)) {
    ({ data, error } = await supabase
      .from("mesocycles")
      .select(MODE_PICKER_SELECT_BASE)
      .eq("periodization_id", periodizationId)
      .order("order_index", { ascending: true }));
  }

  type Row = {
    id: string;
    order_index: number;
    start_date: string;
    end_date: string;
    coach_block_mode: string | null;
    coach_block_objective?: string | null;
    coach_limiter_discipline: string | null;
    training_phases: { name: string; color_hex: string } | null;
  };

  return ((data ?? []) as unknown as Row[]).map((m) => ({
    id: m.id,
    order_index: m.order_index,
    start_date: m.start_date,
    end_date: m.end_date,
    phase_name: m.training_phases?.name ?? "Fase",
    phase_color_hex: m.training_phases?.color_hex ?? "#94A3B8",
    coach_block_mode: (m.coach_block_mode ?? null) as BlockMode | null,
    coach_block_objective: (m.coach_block_objective ?? null) as string | null,
    coach_limiter_discipline: (m.coach_limiter_discipline ?? null) as LimiterDisciplineOption | null,
  }));
}

export interface MesocycleModeZoneDelta {
  zone_code: string;
  before: number;
  after: number;
}

export interface MesocycleModePreviewResult {
  ok: true;
  /** Delta agregado por zona, promediado sobre las semanas recalculadas de ESTE mesociclo. */
  deltas: MesocycleModeZoneDelta[];
  microcyclesRecomputed: number;
  microcyclesLocked: number;
  microcyclesWithObjective: number;
  /** true si la periodizacion inversa esta activa (Fase 6): el panel debe avisar/bloquear en vez de aplicar. */
  inverseActive: boolean;
}
export type MesocycleModePreviewError = { ok: false; error: string };

function aggregateMesoDeltas(diffs: MicrocycleZoneTargetDiff[]): MesocycleModeZoneDelta[] {
  const recomputed = diffs.filter((d) => d.after !== null);
  if (recomputed.length === 0) return [];
  const sums = new Map<string, { before: number; after: number }>();
  for (const d of recomputed) {
    const beforeByZone = new Map(d.before.map((z) => [z.zone_code, z.target_pct]));
    const afterByZone = new Map((d.after ?? []).map((z) => [z.zone_code, z.target_pct]));
    const zones = new Set([...beforeByZone.keys(), ...afterByZone.keys()]);
    for (const zone of zones) {
      const entry = sums.get(zone) ?? { before: 0, after: 0 };
      entry.before += beforeByZone.get(zone) ?? 0;
      entry.after += afterByZone.get(zone) ?? 0;
      sums.set(zone, entry);
    }
  }
  const n = recomputed.length;
  return [...sums.entries()]
    .map(([zone_code, v]) => ({
      zone_code,
      before: Math.round(v.before / n),
      after: Math.round(v.after / n),
    }))
    .sort((a, b) => a.zone_code.localeCompare(b.zone_code));
}

/**
 * Calcula el impacto de un modo/prioridad HIPOTETICO para UN mesociclo, SIN
 * escribir nada (Modo B). Recalcula TODO el plan con el MISMO motor que los
 * diales (recomputeZoneTargetsForDials) pasando el mesociclo como
 * `mesocycleOverride`, y filtra el resultado a las semanas de ESE mesociclo
 * (MicrocycleZoneTargetDiff.mesocycleId) para el preview.
 */
export async function previewMesocycleBlockMode(input: {
  periodizationId: string;
  mesocycleId: string;
  mode: BlockMode | null;
  limiterDiscipline: LimiterDisciplineOption | null;
}): Promise<MesocycleModePreviewResult | MesocycleModePreviewError> {
  await requireUser();

  const periodizationIdCheck = UUID.safeParse(input.periodizationId);
  if (!periodizationIdCheck.success) return { ok: false, error: periodizationIdCheck.error.message };
  const mesocycleIdCheck = UUID.safeParse(input.mesocycleId);
  if (!mesocycleIdCheck.success) return { ok: false, error: mesocycleIdCheck.error.message };
  const modeCheck = blockModeSchema.safeParse(input.mode);
  if (!modeCheck.success) return { ok: false, error: modeCheck.error.message };
  const limiterCheck = limiterDisciplineSchema.safeParse(input.limiterDiscipline);
  if (!limiterCheck.success) return { ok: false, error: limiterCheck.error.message };

  const supabase = await createClient();
  const dials = await fetchCoachDials(input.periodizationId);
  const result = await recomputeZoneTargetsForDials(supabase, input.periodizationId, dials, {
    mesocycleId: input.mesocycleId,
    blockMode: modeCheck.data,
    limiterDiscipline: limiterCheck.data,
  });
  if (!result.ok) return { ok: false, error: result.error };

  const scoped = result.diffs.filter((d) => d.mesocycleId === input.mesocycleId);

  return {
    ok: true,
    deltas: aggregateMesoDeltas(scoped),
    microcyclesRecomputed: scoped.filter((d) => d.after !== null).length,
    microcyclesLocked: scoped.filter((d) => d.skippedReason === "manual_override").length,
    microcyclesWithObjective: scoped.filter((d) => d.skippedReason === "period_objective").length,
    inverseActive: result.inverseActive,
  };
}

/**
 * Acepta la propuesta Modo B: persiste mesocycles.coach_block_mode +
 * coach_limiter_discipline (+ coach_block_objective si el caller pasa
 * objectiveText, G7 Fase 1), RE-LEE de BD (recomputeZoneTargetsForDials SIN
 * override -- el calculo sale 100% del estado persistido) y recalcula
 * microcycle_zone_targets de todo el plan (mismo motor que los diales:
 * respeta is_manual_override / objetivos aceptados / inversa). Re-renderiza
 * la foto igual que saveCoachDials.
 */
export async function saveMesocycleBlockMode(input: {
  periodizationId: string;
  mesocycleId: string;
  mode: BlockMode | null;
  limiterDiscipline: LimiterDisciplineOption | null;
  /**
   * G7 Fase 1 (paso "Objetivos de los bloques"): frase de objetivo libre del
   * coach para ESTE mesociclo. OPCIONAL a propósito — cuando el caller NO la
   * pasa (undefined; p.ej. el editor de modo de coach-dials-panel), la columna
   * coach_block_objective NO se toca. `null`/"" la borra; un string la fija.
   */
  objectiveText?: string | null;
}): Promise<MesocycleModeActionResult> {
  const { id: coachId } = await requireUser();

  const periodizationIdCheck = UUID.safeParse(input.periodizationId);
  if (!periodizationIdCheck.success) return { ok: false, error: periodizationIdCheck.error.message };
  const mesocycleIdCheck = UUID.safeParse(input.mesocycleId);
  if (!mesocycleIdCheck.success) return { ok: false, error: mesocycleIdCheck.error.message };
  const modeCheck = blockModeSchema.safeParse(input.mode);
  if (!modeCheck.success) return { ok: false, error: modeCheck.error.message };
  const limiterCheck = limiterDisciplineSchema.safeParse(input.limiterDiscipline);
  if (!limiterCheck.success) return { ok: false, error: limiterCheck.error.message };

  // Objetivo: solo se persiste cuando el caller lo pasa explícitamente
  // (undefined = "no tocar la columna"). Vacío/espacios se normaliza a null.
  const includeObjective = input.objectiveText !== undefined;
  let objectiveValue: string | null = null;
  if (includeObjective) {
    const objectiveCheck = objectiveTextSchema.safeParse(input.objectiveText);
    if (!objectiveCheck.success) return { ok: false, error: objectiveCheck.error.message };
    objectiveValue =
      objectiveCheck.data && objectiveCheck.data.trim().length > 0
        ? objectiveCheck.data.trim()
        : null;
  }

  const supabase = await createClient();

  // 0. Mismo guard que saveCoachDials: con periodizacion inversa activa el
  //    recompute se saltaria TODOS los microciclos y persistiria un modo sin
  //    efecto visible, en silencio.
  const { data: perioInverse } = await supabase
    .from("periodizations")
    .select("is_inverse_active")
    .eq("id", input.periodizationId)
    .maybeSingle();
  if ((perioInverse as { is_inverse_active: boolean | null } | null)?.is_inverse_active) {
    return {
      ok: false,
      error:
        "La periodización inversa está activa: desactívala antes de fijar el modo de un bloque (ambos mecanismos reponderan el mismo gradiente y no se combinan en V1).",
    };
  }

  // 1. Persistir el modo + el limitador-por-bloque (+ objetivo, si el caller lo
  //    pasó) en el mesociclo.
  const updatePayload: {
    coach_block_mode: BlockMode | null;
    coach_limiter_discipline: LimiterDisciplineOption | null;
    coach_block_objective?: string | null;
  } = {
    coach_block_mode: modeCheck.data,
    coach_limiter_discipline: limiterCheck.data,
  };
  if (includeObjective) {
    updatePayload.coach_block_objective = objectiveValue;
  }

  const upd1 = await supabase
    .from("mesocycles")
    .update(updatePayload)
    .eq("id", input.mesocycleId)
    .eq("periodization_id", input.periodizationId);
  let updateErr = upd1.error;

  // DEFENSIVO pre-deploy: si coach_block_objective aún no existe en BD (42703),
  // reintenta SIN esa columna para que modo+limitador se persistan igual (el
  // objetivo se guardará cuando se aplique 20260720130000_mesocycle_block_objective.sql).
  if (updateErr && includeObjective && isMissingColumnError(updateErr)) {
    console.warn(
      "[saveMesocycleBlockMode] columna coach_block_objective no existe todavía (migración sin aplicar) — persistiendo modo+limitador sin el objetivo",
    );
    const upd2 = await supabase
      .from("mesocycles")
      .update({
        coach_block_mode: modeCheck.data,
        coach_limiter_discipline: limiterCheck.data,
      })
      .eq("id", input.mesocycleId)
      .eq("periodization_id", input.periodizationId);
    updateErr = upd2.error;
  }

  if (updateErr) {
    console.error("[saveMesocycleBlockMode] update mesocycles", updateErr);
    return { ok: false, error: updateErr.message };
  }

  // 2. Recomputar con los diales guardados y el modo/limitador RECIEN
  //    persistidos -- se leen de BD dentro de recomputeZoneTargetsForDials
  //    (sin mesocycleOverride), no del valor que acabamos de escribir.
  const dials = await fetchCoachDials(input.periodizationId);
  const recompute = await recomputeZoneTargetsForDials(supabase, input.periodizationId, dials);
  if (!recompute.ok) {
    return { ok: false, error: `Modo guardado pero falló el recálculo: ${recompute.error}` };
  }

  // 3. Escribir SOLO las filas recalculadas (after != null), SIN marcar
  //    is_manual_override (siguen siendo derivadas del motor, recomputables).
  const now = new Date().toISOString();
  const rowsToWrite = recompute.diffs
    .filter((d) => d.after !== null)
    .flatMap((d) =>
      (d.after ?? []).map((z) => ({
        microcycle_id: d.microcycleId,
        zone_code: z.zone_code,
        target_pct: z.target_pct,
        is_manual_override: false,
        updated_at: now,
      })),
    );

  if (rowsToWrite.length > 0) {
    const { error: upsertErr } = await supabase
      .from("microcycle_zone_targets")
      .upsert(rowsToWrite, { onConflict: "microcycle_id,zone_code" });
    if (upsertErr) {
      console.error("[saveMesocycleBlockMode] upsert microcycle_zone_targets", upsertErr);
      return { ok: false, error: `Modo guardado pero falló al escribir los targets: ${upsertErr.message}` };
    }
  }

  // 4. Re-renderizar la foto (sesiones por zona x disciplina) desde los % nuevos.
  const fillResult = await fillFotoGridCore(supabase, input.periodizationId, "overwrite", coachId);
  if (!fillResult.ok) {
    return { ok: false, error: `Targets actualizados pero falló el re-render de la foto: ${fillResult.error}` };
  }

  revalidatePath(`/periodization/${input.periodizationId}`, "page");
  return { ok: true };
}
