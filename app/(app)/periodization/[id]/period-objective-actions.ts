"use server";

/**
 * period-objective-actions.ts - Fase 5: aceptar/descartar/quitar objetivos de
 * periodo (period_objectives), texto libre por disciplina.
 *
 * Aceptar (§3 objetivos-v2-freetext.md, precedencia): el zone_weight_delta
 * SUSTITUYE (no multiplica) el enfasis por fase de esa disciplina en ese
 * tramo. Como microcycle_zone_targets NO distingue disciplina hoy (ver nota en
 * lib/methodologies/seed-zone-targets.ts), "sustituir el enfasis de esa
 * disciplina" se traduce aqui en: tomar el % de zona actualmente guardado del
 * microciclo (compartido por las 3 disciplinas), sumarle el delta (ya
 * normalizado a suma 0) y renormalizar a 100 -- SIN tocar filas con
 * is_manual_override=true (contrato SAVED_WEEKS). Esto es una aproximacion
 * declarada: el delta se aplica a nivel de SEMANA, no de disciplina, porque el
 * motor no tiene una columna de % por disciplina que mutar. Ver limitacion en
 * el reporte de la Fase 5.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fillFotoGridCore } from "@/lib/periodization/foto-fill-core";
import { renormalizeTo100 } from "@/lib/periodization/foto-copilot-helpers";
import { ZONE_FLOOR_PCT, isAerobicFloorZone } from "@/lib/periodization/zone-emphasis";

const UUID = z.string().uuid({ message: "ID invalido." });

export type PeriodObjectiveActionResult =
  | { ok: true; microcyclesLocked?: number }
  | { ok: false; error: string };

export interface PeriodObjectiveListItem {
  id: string;
  discipline: "swim" | "bike" | "run";
  week_from: number;
  week_to: number;
  free_text: string;
  rationale: string | null;
  confidence: string | null;
  status: "proposed" | "accepted" | "discarded";
  volume_delta_pct: number | null;
}

/** Lista los objetivos ACEPTADOS de un plan (seccion "Objetivos activos" del panel). */
export async function fetchActivePeriodObjectives(
  periodizationId: string,
): Promise<PeriodObjectiveListItem[]> {
  await requireUser();
  const idCheck = UUID.safeParse(periodizationId);
  if (!idCheck.success) return [];

  const supabase = await createClient();
  const { data } = await supabase
    .from("period_objectives")
    .select("id, discipline, week_from, week_to, free_text, rationale, confidence, status, volume_delta_pct")
    .eq("plan_id", periodizationId)
    .eq("status", "accepted")
    .order("week_from", { ascending: true });

  return (data ?? []) as PeriodObjectiveListItem[];
}

/**
 * Acepta una propuesta de objetivo (status=proposed -> accepted) y aplica su
 * zone_weight_delta a los microciclos del tramo, respetando is_manual_override
 * (contrato SAVED_WEEKS). Si otro objetivo aceptado de la MISMA disciplina se
 * solapa, se marca discarded (sustituido, §5 objetivos-v2-freetext.md).
 */
export async function acceptPeriodObjective(input: {
  objectiveId: string;
  periodizationId: string;
}): Promise<PeriodObjectiveActionResult> {
  const { id: coachId } = await requireUser();

  const idCheck = UUID.safeParse(input.objectiveId);
  if (!idCheck.success) return { ok: false, error: idCheck.error.message };
  const planCheck = UUID.safeParse(input.periodizationId);
  if (!planCheck.success) return { ok: false, error: planCheck.error.message };

  const supabase = await createClient();

  const { data: objective, error: fetchErr } = await supabase
    .from("period_objectives")
    .select("id, plan_id, discipline, week_from, week_to, zone_weight_delta")
    .eq("id", input.objectiveId)
    .maybeSingle();
  if (fetchErr || !objective) {
    return { ok: false, error: "Objetivo no encontrado." };
  }
  if (objective.plan_id !== input.periodizationId) {
    return { ok: false, error: "El objetivo no pertenece a esta periodizacion." };
  }

  // --- Resolver microciclos del tramo (mismo orden cronologico que la tool) ---
  const { data: perio } = await supabase
    .from("periodizations")
    .select("mesocycles ( id, order_index, microcycles ( id, week_start ) )")
    .eq("id", input.periodizationId)
    .maybeSingle();
  if (!perio) return { ok: false, error: "Periodizacion no encontrada." };

  type MesoRow = { id: string; order_index: number | null; microcycles: Array<{ id: string; week_start: string }> };
  const mesos = ((perio as unknown as { mesocycles: MesoRow[] }).mesocycles ?? [])
    .slice()
    .sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0));
  const sortedMicroIds = mesos
    .flatMap((m) => m.microcycles ?? [])
    .sort((a, b) => a.week_start.localeCompare(b.week_start))
    .map((mc) => mc.id);

  const weekFrom = objective.week_from as number;
  const weekTo = Math.min(objective.week_to as number, sortedMicroIds.length);
  const microIdsInRange = sortedMicroIds.slice(weekFrom - 1, weekTo);
  if (microIdsInRange.length === 0) {
    return { ok: false, error: "El rango de semanas del objetivo no coincide con microciclos del plan." };
  }

  const delta = (objective.zone_weight_delta ?? {}) as Record<string, number>;

  // --- Descartar cualquier objetivo ACEPTADO previo de la MISMA disciplina que se solape ---
  const { data: overlapping } = await supabase
    .from("period_objectives")
    .select("id, week_from, week_to")
    .eq("plan_id", input.periodizationId)
    .eq("discipline", objective.discipline)
    .eq("status", "accepted")
    .neq("id", input.objectiveId);
  const toDiscard = ((overlapping ?? []) as Array<{ id: string; week_from: number; week_to: number }>).filter(
    (r) => r.week_from <= weekTo && r.week_to >= weekFrom,
  );
  if (toDiscard.length > 0) {
    await supabase
      .from("period_objectives")
      .update({ status: "discarded", updated_at: new Date().toISOString() })
      .in(
        "id",
        toDiscard.map((r) => r.id),
      );
  }

  // --- Aplicar el delta a cada microciclo del tramo, saltando overrides manuales ---
  const { data: currentRows } = await supabase
    .from("microcycle_zone_targets")
    .select("microcycle_id, zone_code, target_pct, is_manual_override")
    .in("microcycle_id", microIdsInRange);
  type CurrentRow = { microcycle_id: string; zone_code: string; target_pct: number; is_manual_override: boolean };
  const byMicro = new Map<string, CurrentRow[]>();
  for (const r of (currentRows ?? []) as CurrentRow[]) {
    const arr = byMicro.get(r.microcycle_id) ?? [];
    arr.push(r);
    byMicro.set(r.microcycle_id, arr);
  }

  const now = new Date().toISOString();
  const rowsToWrite: Array<{ microcycle_id: string; zone_code: string; target_pct: number; is_manual_override: boolean; updated_at: string }> = [];
  let microcyclesLocked = 0;

  for (const microId of microIdsInRange) {
    const rows = byMicro.get(microId) ?? [];
    if (rows.length === 0) continue;
    if (rows.some((r) => r.is_manual_override)) {
      microcyclesLocked += 1;
      continue; // SAVED_WEEKS: nunca pisar una edicion manual (P0.2).
    }
    const asRecord: Record<string, number> = {};
    for (const r of rows) asRecord[r.zone_code] = r.target_pct + (delta[r.zone_code] ?? 0);
    // Suelo del 2% antes de renormalizar, con la MISMA regla que applyZoneEmphasis:
    // solo protege el sustrato aerobico (Z1/Z2). Las de calidad pueden quedar en ~0.
    // Hasta hoy esta copia subia TODAS las zonas al 2% — la regla vieja, anterior a
    // P0-B — y aceptar un objetivo de periodo en una fase base (o en el pico de un
    // Ironman) devolvia Z5-Z8 al 2% cada una: intensidad que nadie prescribio, y
    // encima propagada al calendario por el `fillFotoGridCore` de mas abajo.
    for (const z of Object.keys(asRecord)) {
      if (isAerobicFloorZone(z) && asRecord[z]! < ZONE_FLOOR_PCT && asRecord[z]! > 0) {
        asRecord[z] = ZONE_FLOOR_PCT;
      }
      if (asRecord[z]! < 0) asRecord[z] = 0;
    }
    const normalized = renormalizeTo100(asRecord);
    for (const [zone_code, target_pct] of Object.entries(normalized)) {
      rowsToWrite.push({ microcycle_id: microId, zone_code, target_pct, is_manual_override: false, updated_at: now });
    }
  }

  if (rowsToWrite.length > 0) {
    const { error: upsertErr } = await supabase
      .from("microcycle_zone_targets")
      .upsert(rowsToWrite, { onConflict: "microcycle_id,zone_code" });
    if (upsertErr) {
      console.error("[acceptPeriodObjective] upsert zone_targets", upsertErr);
      return { ok: false, error: upsertErr.message };
    }
  }

  const { error: statusErr } = await supabase
    .from("period_objectives")
    .update({ status: "accepted", updated_at: now })
    .eq("id", input.objectiveId);
  if (statusErr) {
    return { ok: false, error: statusErr.message };
  }

  // El objetivo solo mueve los targets de SU tramo (microIdsInRange, y de esos
  // solo los que no estaban bloqueados por is_manual_override), así que el
  // CALENDARIO se rehace solo ahí. P0: antes, aceptar un objetivo de 3 semanas
  // borraba las asignaciones de todo el plan.
  const touchedMicroIds = [...new Set(rowsToWrite.map((r) => r.microcycle_id))];
  const fillResult = await fillFotoGridCore(supabase, input.periodizationId, "overwrite", coachId, {
    calendarMicrocycleIds: touchedMicroIds,
  });
  if (!fillResult.ok) {
    return { ok: false, error: `Objetivo aceptado pero fallo el re-render de la foto: ${fillResult.error}` };
  }

  revalidatePath(`/periodization/${input.periodizationId}`, "page");
  return { ok: true, microcyclesLocked };
}

/** Descarta una propuesta (proposed -> discarded). El texto queda como nota, no se borra. */
export async function discardPeriodObjective(input: {
  objectiveId: string;
  periodizationId: string;
}): Promise<PeriodObjectiveActionResult> {
  await requireUser();
  const idCheck = UUID.safeParse(input.objectiveId);
  if (!idCheck.success) return { ok: false, error: idCheck.error.message };

  const supabase = await createClient();
  const { error } = await supabase
    .from("period_objectives")
    .update({ status: "discarded", updated_at: new Date().toISOString() })
    .eq("id", input.objectiveId);
  if (error) {
    return { ok: false, error: error.message };
  }
  revalidatePath(`/periodization/${input.periodizationId}`, "page");
  return { ok: true };
}

/**
 * "Quitar" un objetivo ACTIVO desde la seccion "Objetivos activos" del panel:
 * lo marca discarded (el rango vuelve al enfasis base/dial en el proximo
 * recompute de diales; no revierte automaticamente el % ya escrito -- el
 * coach puede "Revertir diales" o editar la celda a mano si quiere el valor
 * exacto de antes).
 */
export async function removePeriodObjective(input: {
  objectiveId: string;
  periodizationId: string;
}): Promise<PeriodObjectiveActionResult> {
  return discardPeriodObjective(input);
}
