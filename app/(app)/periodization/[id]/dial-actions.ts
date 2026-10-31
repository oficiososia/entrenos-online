"use server";

/**
 * dial-actions.ts - Fase 5: server actions de los 3 diales del coach
 * (coach_dial_overrides) + su recompute contra SAVED_WEEKS.
 *
 * Contrato Modo B (plan-implementacion.md §1.3, Fase 5 punto 5): mover un
 * dial NUNCA aplica directo. `previewCoachDials` calcula el impacto (before/
 * after por microciclo) SIN escribir nada; `saveCoachDials` es la aceptacion
 * explicita del coach (persiste el dial + recalcula microcycle_zone_targets +
 * re-renderiza la foto). `revertCoachDials` borra los overrides y vuelve a
 * recalcular con dial=0 en todos -- accion SEPARADA de "descartar ediciones
 * manuales" (esa vive en foto-actions.ts / la propia celda, y nunca la toca
 * un revert de diales: is_manual_override=true no se recalcula ni aqui ni
 * alli).
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { mensajeDeFormulario } from "@/lib/errores";
import { fillFotoGridCore } from "@/lib/periodization/foto-fill-core";
import {
  recomputeZoneTargetsForDials,
  type MicrocycleZoneTargetDiff,
} from "@/lib/periodization/coach-dial-recompute";
import { DIAL_NAMES, type DialName, type DialValues } from "@/lib/periodization/zone-emphasis";

const UUID = z.string().uuid({ message: "ID invalido." });

const dialValueSchema = z.number().min(-1).max(1);
const dialValuesSchema = z.object({
  volume_vs_intensity: dialValueSchema.optional(),
  progresion_base_vs_especifico: dialValueSchema.optional(),
  limiter_emphasis: dialValueSchema.optional(),
});

export type DialActionResult =
  | {
      ok: true;
      /**
       * Semanas que el recálculo NO tocó porque ya tenían entrenos del
       * entrenador (semanas-del-entrenador.ts) — para que el panel lo diga.
       */
      semanasDelEntrenadorExcluidas?: number;
      semanasDelEntrenadorWeekStarts?: string[];
    }
  | { ok: false; error: string };

export interface DialPreviewZoneDelta {
  zone_code: string;
  before: number;
  after: number;
}

export interface DialPreviewMicrocycle {
  microcycleId: string;
  deltas: DialPreviewZoneDelta[];
  skippedReason?: "manual_override" | "period_objective" | "no_template" | "inverse_active";
}

export interface DialPreviewResult {
  ok: true;
  microcycles: DialPreviewMicrocycle[];
  microcyclesRecomputed: number;
  microcyclesLocked: number;
  microcyclesWithObjective: number;
  /** true si el plan tiene periodizacion inversa activa (Fase 6): el recompute de diales se salta ENTERO (ver coach-dial-recompute.ts). El panel debe avisar/bloquear en vez de aplicar. */
  inverseActive: boolean;
  /** Delta agregado por zona (promedio antes/despues sobre los microciclos recalculados), para un resumen rapido en el panel. */
  aggregateDelta: DialPreviewZoneDelta[];
}

export type DialPreviewError = { ok: false; error: string };

function diffToPreview(diffs: MicrocycleZoneTargetDiff[]): DialPreviewMicrocycle[] {
  return diffs.map((d) => {
    if (d.after === null) {
      return { microcycleId: d.microcycleId, deltas: [], skippedReason: d.skippedReason };
    }
    const beforeByZone = new Map(d.before.map((z) => [z.zone_code, z.target_pct]));
    const afterByZone = new Map(d.after.map((z) => [z.zone_code, z.target_pct]));
    const zones = [...new Set([...beforeByZone.keys(), ...afterByZone.keys()])].sort();
    const deltas = zones.map((zone_code) => ({
      zone_code,
      before: Math.round(beforeByZone.get(zone_code) ?? 0),
      after: Math.round(afterByZone.get(zone_code) ?? 0),
    }));
    return { microcycleId: d.microcycleId, deltas };
  });
}

function aggregateDeltas(diffs: MicrocycleZoneTargetDiff[]): DialPreviewZoneDelta[] {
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
 * Calcula el impacto de aplicar `dials` (hipoteticos, no necesariamente
 * persistidos) sobre el plan, SIN escribir nada. Usado por el panel para el
 * preview Modo B antes de que el coach acepte.
 */
export async function previewCoachDials(input: {
  periodizationId: string;
  dials: DialValues;
}): Promise<DialPreviewResult | DialPreviewError> {
  await requireCoach();

  const idCheck = UUID.safeParse(input.periodizationId);
  if (!idCheck.success) return { ok: false, error: mensajeDeFormulario(idCheck.error) };
  const dialsCheck = dialValuesSchema.safeParse(input.dials);
  if (!dialsCheck.success) return { ok: false, error: mensajeDeFormulario(dialsCheck.error) };

  const supabase = await createClient();
  const result = await recomputeZoneTargetsForDials(supabase, input.periodizationId, dialsCheck.data);
  if (!result.ok) return { ok: false, error: result.error };

  return {
    ok: true,
    microcycles: diffToPreview(result.diffs),
    microcyclesRecomputed: result.diffs.filter((d) => d.after !== null).length,
    microcyclesLocked: result.microcyclesLocked,
    microcyclesWithObjective: result.microcyclesWithObjective,
    inverseActive: result.inverseActive,
    aggregateDelta: aggregateDeltas(result.diffs),
  };
}

/**
 * Fetches los valores actuales de coach_dial_overrides para un plan (0 para
 * diales sin fila -- sin mover = sin efecto).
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

/**
 * Acepta la propuesta Modo B: persiste los diales en coach_dial_overrides,
 * recalcula microcycle_zone_targets contra el estado guardado (respetando
 * is_manual_override y objetivos aceptados) y re-renderiza la foto completa.
 */
export async function saveCoachDials(input: {
  periodizationId: string;
  dials: DialValues;
}): Promise<DialActionResult> {
  const { id: coachId } = await requireCoach();

  const idCheck = UUID.safeParse(input.periodizationId);
  if (!idCheck.success) return { ok: false, error: mensajeDeFormulario(idCheck.error) };
  const dialsCheck = dialValuesSchema.safeParse(input.dials);
  if (!dialsCheck.success) return { ok: false, error: mensajeDeFormulario(dialsCheck.error) };

  const supabase = await createClient();

  // 0. Bloqueo: con periodizacion inversa activa el recompute de diales se
  //    saltaria TODOS los microciclos (coach-dial-recompute.ts) y persistiria
  //    diales que no tienen efecto visible, en silencio. Error temprano y
  //    explicito en vez de un no-op confuso.
  const { data: perioInverse } = await supabase
    .from("periodizations")
    .select("is_inverse_active")
    .eq("id", input.periodizationId)
    .maybeSingle();
  if ((perioInverse as { is_inverse_active: boolean | null } | null)?.is_inverse_active) {
    return {
      ok: false,
      error:
        "La periodizacion inversa esta activa: desactivala antes de mover los diales (ambos mecanismos reponderan el mismo gradiente y no se combinan en V1).",
    };
  }

  // 1. Persistir los diales (upsert por (plan_id, dial_name); dial ausente en
  //    el input = sin cambio en su fila existente, no se borra).
  const now = new Date().toISOString();
  const dialRows = DIAL_NAMES.filter((name) => dialsCheck.data[name] !== undefined).map((name) => ({
    plan_id: input.periodizationId,
    dial_name: name,
    value: dialsCheck.data[name]!,
    updated_at: now,
  }));
  if (dialRows.length > 0) {
    const { error: dialErr } = await supabase
      .from("coach_dial_overrides")
      .upsert(dialRows, { onConflict: "plan_id,dial_name" });
    if (dialErr) {
      console.error("[saveCoachDials] upsert coach_dial_overrides", dialErr);
      return { ok: false, error: dialErr.message };
    }
  }

  // 2. Recomputar con el set COMPLETO de diales guardados (no solo los que
  //    cambiaron en esta llamada), para que el resultado sea el mismo que
  //    fetchCoachDials + previewCoachDials mostraria justo despues.
  const { data: allDialRows } = await supabase
    .from("coach_dial_overrides")
    .select("dial_name, value")
    .eq("plan_id", input.periodizationId);
  const effectiveDials: DialValues = {};
  for (const row of (allDialRows ?? []) as Array<{ dial_name: string; value: number }>) {
    if ((DIAL_NAMES as readonly string[]).includes(row.dial_name)) {
      effectiveDials[row.dial_name as DialName] = Number(row.value);
    }
  }

  const recompute = await recomputeZoneTargetsForDials(supabase, input.periodizationId, effectiveDials);
  if (!recompute.ok) {
    return { ok: false, error: `Diales guardados pero fallo el recalculo: ${recompute.error}` };
  }

  // 3. Escribir SOLO las filas recalculadas (after != null), SIN marcar
  //    is_manual_override (siguen siendo derivadas del motor, recomputables).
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
      console.error("[saveCoachDials] upsert microcycle_zone_targets", upsertErr);
      return { ok: false, error: `Diales guardados pero fallo al escribir los targets: ${upsertErr.message}` };
    }
  }

  // 4. Re-renderizar la foto (sesiones por zona x disciplina) desde los % nuevos.
  //    SIN acotar el calendario, a diferencia de los modos de bloque o los
  //    targets de una semana: un dial es PLAN-WIDE de verdad.
  //    `volume_vs_intensity` mueve el presupuesto de horas del plan entero un
  //    +-12% (lib/periodization/seed-plan-volume-core.ts:313-326) y con el el
  //    numero de sesiones de CADA semana, asi que la rejilla y el calendario
  //    cambian en todas. Lo que protege aqui el trabajo del coach y de la IA no
  //    es el alcance sino el propio motor: no borra lo que no es suyo
  //    (`isEngineSeededAssignment`) y deja FUERA entera toda semana con algun
  //    entreno del entrenador (semanas-del-entrenador.ts), que se devuelve
  //    contada para que el panel lo diga.
  const fillResult = await fillFotoGridCore(supabase, input.periodizationId, "overwrite", coachId);
  if (!fillResult.ok) {
    return { ok: false, error: `Targets actualizados pero fallo el re-render de la foto: ${fillResult.error}` };
  }

  revalidatePath(`/periodization/${input.periodizationId}`, "page");
  return {
    ok: true,
    semanasDelEntrenadorExcluidas: fillResult.semanasDelEntrenadorExcluidas,
    semanasDelEntrenadorWeekStarts: fillResult.semanasDelEntrenadorWeekStarts,
  };
}

/**
 * "Revertir diales": borra coach_dial_overrides del plan y recalcula con
 * dial=0 en los 3 (equivalente al default del motor). Accion SEPARADA de
 * descartar ediciones manuales -- las celdas is_manual_override=true NO se
 * tocan (siguen ganando en el recompute, igual que con cualquier dial).
 */
export async function revertCoachDials(periodizationId: string): Promise<DialActionResult> {
  const { id: coachId } = await requireCoach();

  const idCheck = UUID.safeParse(periodizationId);
  if (!idCheck.success) return { ok: false, error: mensajeDeFormulario(idCheck.error) };

  const supabase = await createClient();

  const { error: delErr } = await supabase
    .from("coach_dial_overrides")
    .delete()
    .eq("plan_id", periodizationId);
  if (delErr) {
    console.error("[revertCoachDials] delete", delErr);
    return { ok: false, error: delErr.message };
  }

  const recompute = await recomputeZoneTargetsForDials(supabase, periodizationId, {});
  if (!recompute.ok) {
    return { ok: false, error: `Diales revertidos pero fallo el recalculo: ${recompute.error}` };
  }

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
      return { ok: false, error: `Diales revertidos pero fallo al escribir los targets: ${upsertErr.message}` };
    }
  }

  // Plan-wide a proposito, por el mismo motivo que saveCoachDials (el dial de
  // volumen mueve las horas de TODO el plan). El trabajo del coach lo protege
  // el criterio de propiedad, no el alcance.
  const fillResult = await fillFotoGridCore(supabase, periodizationId, "overwrite", coachId);
  if (!fillResult.ok) {
    return { ok: false, error: `Targets revertidos pero fallo el re-render de la foto: ${fillResult.error}` };
  }

  revalidatePath(`/periodization/${periodizationId}`, "page");
  return {
    ok: true,
    semanasDelEntrenadorExcluidas: fillResult.semanasDelEntrenadorExcluidas,
    semanasDelEntrenadorWeekStarts: fillResult.semanasDelEntrenadorWeekStarts,
  };
}
