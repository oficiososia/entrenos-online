/**
 * analisis-del-plan.ts — LO QUE SE LEE DEBAJO DE LA FOTO de un plan, en el lado
 * «Foto» de `/athletes/[id]/temporada?vista=foto`: sus PROGRESIONES (la
 * escalera de cada celda con el peldaño de cada semana, `construirTrayectoriaDelPlan`)
 * y su CUMPLIMIENTO de zonas por metodología, semana a semana
 * (`computeMicrocycleCompliance`). Las dos son de solo lectura.
 *
 * Vivían en las pestañas «Progresiones» y «Cumplimiento» de `/periodization/[id]`
 * hasta el 15-oct-2026, cuando esa pantalla desapareció (la temporada vive en
 * Atletas). Se leen con las MISMAS fuentes que entonces: el plan con sus
 * semanas y asignaciones (`fetchPeriodizationById`), las escaleras de las
 * celdas que usa (`fetchEscalerasDeCeldas`, una consulta por plan), los
 * objetivos de zona por semana (`fetchMicrocycleZoneTargets`) y las etiquetas
 * fisiológicas de los bloques (`workout_tag_assignments`).
 *
 * El cumplimiento solo existe con metodología (`resolveComplianceGate`): sin
 * ella no hay objetivos con los que comparar y la sección no se pinta.
 *
 * Estados explícitos: `ok`, `no_existe` y `error` (un fallo de lectura no se
 * pinta como «no hay nada»). Nunca lanza. Lo llama la página de la temporada
 * del atleta; lo pintan `TrayectoriaDelPlanView` y `MethodologyCompliancePanel`.
 */

import "server-only";

import { createClient } from "@/lib/supabase/server";
import { fetchMicrocycleZoneTargets } from "@/lib/methodologies/queries";
import {
  assignmentsToComplianceInput,
  computeMicrocycleCompliance,
  type MicrocycleCompliance,
} from "@/lib/methodologies/compliance";
import { resolveComplianceGate } from "@/lib/methodologies/compliance-gate";
import { assignmentEffectiveSegments } from "@/lib/workouts/assignment-segments";
import { fetchEscalerasDeCeldas } from "./fetch-escaleras";
import { fetchPeriodizationById, type AssignmentRow, type MesocycleRow } from "./queries";
import { celdasDelPlan, construirTrayectoriaDelPlan, type TrayectoriaDelPlan } from "./trayectoria-escalera";
import { formatShortDate } from "./utils";

/** Sesiones de una semana por etiqueta fisiológica (la línea de la tarjeta de cumplimiento). */
export interface ConteoDeTipoDeSesion {
  tagCode: string;
  tagLabel: string;
  count: number;
}

export interface SemanaDeCumplimiento {
  microcycleId: string;
  etiqueta: string;
  compliance: MicrocycleCompliance;
  tiposDeSesion?: ConteoDeTipoDeSesion[];
}

export type AnalisisDelPlanLeido =
  | {
      estado: "ok";
      trayectoria: TrayectoriaDelPlan;
      /** `null` = el plan no tiene metodología (o no tiene semanas): no hay cumplimiento que enseñar. */
      cumplimiento: SemanaDeCumplimiento[] | null;
    }
  | { estado: "no_existe" }
  | { estado: "error"; mensaje: string };

/** Bloques que usan las asignaciones de un plan (la directa y la de cada segmento efectivo). */
function bloquesDeLasAsignaciones(asignaciones: readonly AssignmentRow[]): number[] {
  const ids = new Set<number>();
  for (const a of asignaciones) {
    if (a.workout?.block?.id) ids.add(a.workout.block.id);
    for (const seg of assignmentEffectiveSegments(a)) {
      if (seg.workout?.block?.id) ids.add(seg.workout.block.id);
    }
  }
  return [...ids];
}

/** Las etiquetas fisiológicas de cada bloque. Un fallo deja la línea sin pintar, no rompe. */
async function etiquetasFisiologicas(blockIds: readonly number[]): Promise<Map<number, Array<{ code: string; label: string }>>> {
  const porBloque = new Map<number, Array<{ code: string; label: string }>>();
  if (blockIds.length === 0) return porBloque;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("workout_tag_assignments")
    .select("block_id, workout_tags(code, label, dimension)")
    .in("block_id", [...blockIds])
    .eq("workout_tags.dimension", "fisiologico");
  if (error) {
    console.error("[cargarAnalisisDelPlan] workout_tag_assignments", error);
    return porBloque;
  }
  type Fila = { block_id: number; workout_tags: { code: string; label: string; dimension: string } | null };
  for (const fila of (data ?? []) as unknown as Fila[]) {
    if (!fila.workout_tags || fila.workout_tags.dimension !== "fisiologico") continue;
    const lista = porBloque.get(fila.block_id) ?? [];
    lista.push({ code: fila.workout_tags.code, label: fila.workout_tags.label });
    porBloque.set(fila.block_id, lista);
  }
  return porBloque;
}

function tiposDeSesionDeLaSemana(
  asignaciones: readonly AssignmentRow[],
  etiquetas: Map<number, Array<{ code: string; label: string }>>,
): ConteoDeTipoDeSesion[] | undefined {
  const cuenta = new Map<string, { label: string; count: number }>();
  for (const a of asignaciones) {
    for (const bloque of bloquesDeLasAsignaciones([a])) {
      for (const t of etiquetas.get(bloque) ?? []) {
        const e = cuenta.get(t.code) ?? { label: t.label, count: 0 };
        e.count += 1;
        cuenta.set(t.code, e);
      }
    }
  }
  if (cuenta.size === 0) return undefined;
  return [...cuenta.entries()]
    .map(([tagCode, v]) => ({ tagCode, tagLabel: v.label, count: v.count }))
    .sort((x, y) => y.count - x.count);
}

async function cumplimientoDelPlan(
  mesocycles: readonly MesocycleRow[],
  conMetodologia: boolean,
): Promise<SemanaDeCumplimiento[] | null> {
  const semanas = mesocycles.flatMap((m) => m.microcycles);
  const puerta = resolveComplianceGate({ hasMethodology: conMetodologia, hasMicrocycles: semanas.length > 0 });
  if (!puerta.showPanels) return null;
  const [objetivos, etiquetas] = await Promise.all([
    fetchMicrocycleZoneTargets(semanas.map((s) => s.id)),
    etiquetasFisiologicas(bloquesDeLasAsignaciones(semanas.flatMap((s) => s.assignments))),
  ]);
  return mesocycles.flatMap((meso) =>
    meso.microcycles.map((mc, i) => ({
      microcycleId: mc.id,
      etiqueta: `${meso.phase.name} — Sem. ${formatShortDate(mc.week_start)} (${i + 1}/${meso.microcycles.length})`,
      // Sobre la pieza que el atleta VA A HACER (override de calentamiento /
      // vuelta a la calma incluido), no sobre la de catálogo sustituida.
      compliance: computeMicrocycleCompliance(mc.id, objetivos.get(mc.id) ?? [], assignmentsToComplianceInput(mc.assignments)),
      tiposDeSesion: tiposDeSesionDeLaSemana(mc.assignments, etiquetas),
    })),
  );
}

/** Progresiones y cumplimiento del plan `planId`. */
export async function cargarAnalisisDelPlan(planId: string): Promise<AnalisisDelPlanLeido> {
  try {
    const plan = await fetchPeriodizationById(planId);
    if (!plan) return { estado: "no_existe" };
    const [escaleras, cumplimiento] = await Promise.all([
      fetchEscalerasDeCeldas(celdasDelPlan(plan.mesocycles)),
      cumplimientoDelPlan(plan.mesocycles, plan.methodology_id != null),
    ]);
    const trayectoria = construirTrayectoriaDelPlan({ mesocycles: plan.mesocycles, escaleras: escaleras.escaleras });
    return { estado: "ok", trayectoria, cumplimiento };
  } catch (err) {
    console.error("[cargarAnalisisDelPlan]", err);
    return { estado: "error", mensaje: err instanceof Error ? err.message : "Error de lectura" };
  }
}
