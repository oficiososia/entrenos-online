/**
 * analisis-del-plan.ts — LO QUE SE LEE DEBAJO DE LA FOTO de un plan, en el lado
 * «Foto» de `/athletes/[id]/temporada?vista=foto`: sus PROGRESIONES (la
 * escalera de cada celda con el peldaño de cada semana, `construirTrayectoriaDelPlan`)
 * y su CUMPLIMIENTO de zonas por metodología, semana a semana
 * (`computeMicrocycleCompliance`). Las dos son de solo lectura.
 *
 * Vivían en las pestañas «Progresiones» y «Cumplimiento» de `/periodization/[id]`
 * hasta el 15-oct-2026, cuando esa pantalla desapareció (la temporada vive en
 * Atletas).
 *
 * El plan NO se vuelve a leer: sale del mapa del atleta que la página ya leyó
 * (`leerMapaDelAtleta`): sus bloques (`plan.guardado`), su metodología y sus
 * asignaciones (`asignacionesDelPlan`, las mismas con las que el mapa contó lo
 * puesto y la Foto cuenta el suyo). Solo si el mapa no las trae se leen, con
 * la lectura ÚNICA de asignaciones (`fetchAsignacionesDeSemanas`). Aparte se
 * lee solo lo que usa el análisis: las escaleras de las celdas
 * (`fetchEscalerasDeCeldas`, una consulta por plan), los objetivos de zona
 * por semana (`fetchMicrocycleZoneTargets`) y las etiquetas fisiológicas de
 * los bloques (`workout_tag_assignments`).
 *
 * El cumplimiento solo existe con metodología (`resolveComplianceGate`): sin
 * ella no hay objetivos con los que comparar y la sección no se pinta.
 *
 * Estados explícitos: `ok`, `no_existe` y `error` (un fallo de lectura no se
 * pinta como «no hay nada»: unas asignaciones que no se pudieron leer son
 * `error`, nunca cero entrenos). Nunca lanza. Lo llama la página de la
 * temporada del atleta; lo pintan `TrayectoriaDelPlanView` y
 * `MethodologyCompliancePanel`.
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
import { fetchAsignacionesDeSemanas, type SemanaConAsignaciones } from "./asignaciones-de-semanas-queries";
import { fetchEscalerasDeCeldas } from "./fetch-escaleras";
import type { MapaDelAtletaLeido, PlanDelAtletaEnElMapa } from "./mapa-temporada/fuente-del-atleta";
import { isTrainingPhaseCode, TRAINING_PHASE_LABELS } from "./phase-map";
import type { AssignmentRow, MicrocycleRow } from "./queries";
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

/** Un bloque del plan para el análisis: el nombre de su fase y sus semanas, por fecha. */
export interface BloqueDelAnalisis {
  fase: string;
  microcycles: MicrocycleRow[];
}

/**
 * Los bloques del plan (por fecha) con sus semanas leídas. El nombre de la
 * fase es el de `TRAINING_PHASE_LABELS` (el mismo que `training_phases.name`
 * y que pinta el mapa). PURA.
 */
export function bloquesDelAnalisis(
  guardado: PlanDelAtletaEnElMapa["guardado"],
  semanas: readonly SemanaConAsignaciones[],
): BloqueDelAnalisis[] {
  const porBloque = new Map<string, MicrocycleRow[]>();
  for (const { mesocycle_id: bloqueId, ...semana } of [...semanas].sort((a, b) => a.week_start.localeCompare(b.week_start))) {
    (porBloque.get(bloqueId) ?? porBloque.set(bloqueId, []).get(bloqueId)!).push(semana);
  }
  return [...guardado.bloques]
    .sort((a, b) => a.inicio.localeCompare(b.inicio))
    .map((b, i) => ({
      fase: isTrainingPhaseCode(b.phase_code) ? TRAINING_PHASE_LABELS[b.phase_code] : (b.phase_code ?? `Bloque ${i + 1}`),
      microcycles: porBloque.get(b.id) ?? [],
    }));
}

/** Las semanas del plan con sus asignaciones: las del mapa o, si no las trae, la lectura única. */
async function semanasDelPlanAbierto(
  plan: PlanDelAtletaEnElMapa,
  delMapa: SemanaConAsignaciones[] | null | undefined,
): Promise<{ ok: true; semanas: SemanaConAsignaciones[] } | { ok: false; error: string }> {
  if (delMapa === null) return { ok: false, error: "No se pudieron leer los entrenos del plan." };
  if (delMapa !== undefined) return { ok: true, semanas: delMapa };
  const leidas = await fetchAsignacionesDeSemanas(
    plan.id,
    plan.guardado.bloques.map((b) => b.id),
  );
  if (leidas.dataIssues.length > 0) return { ok: false, error: leidas.dataIssues.map((i) => i.message).join(" · ") };
  return { ok: true, semanas: leidas.semanas };
}

async function cumplimientoDelPlan(
  bloques: readonly BloqueDelAnalisis[],
  conMetodologia: boolean,
): Promise<SemanaDeCumplimiento[] | null> {
  const semanas = bloques.flatMap((m) => m.microcycles);
  const puerta = resolveComplianceGate({ hasMethodology: conMetodologia, hasMicrocycles: semanas.length > 0 });
  if (!puerta.showPanels) return null;
  const [objetivos, etiquetas] = await Promise.all([
    fetchMicrocycleZoneTargets(semanas.map((s) => s.id)),
    etiquetasFisiologicas(bloquesDeLasAsignaciones(semanas.flatMap((s) => s.assignments))),
  ]);
  return bloques.flatMap((bloque) =>
    bloque.microcycles.map((mc, i) => ({
      microcycleId: mc.id,
      etiqueta: `${bloque.fase} — Sem. ${formatShortDate(mc.week_start)} (${i + 1}/${bloque.microcycles.length})`,
      // Sobre la pieza que el atleta VA A HACER (override de calentamiento /
      // vuelta a la calma incluido), no sobre la de catálogo sustituida.
      compliance: computeMicrocycleCompliance(mc.id, objetivos.get(mc.id) ?? [], assignmentsToComplianceInput(mc.assignments)),
      tiposDeSesion: tiposDeSesionDeLaSemana(mc.assignments, etiquetas),
    })),
  );
}

/**
 * Progresiones y cumplimiento del plan abierto en `mapa` (el mapa del atleta
 * que la página ya leyó: el plan no se vuelve a leer).
 */
export async function cargarAnalisisDelPlan(mapa: MapaDelAtletaLeido): Promise<AnalisisDelPlanLeido> {
  if (mapa.estado === "error") return { estado: "error", mensaje: mapa.mensaje };
  if (mapa.estado === "no_existe" || !mapa.plan) return { estado: "no_existe" };
  const plan = mapa.plan;
  try {
    const leidas = await semanasDelPlanAbierto(plan, mapa.asignacionesDelPlan);
    if (!leidas.ok) return { estado: "error", mensaje: leidas.error };
    const bloques = bloquesDelAnalisis(plan.guardado, leidas.semanas);
    const [escaleras, cumplimiento] = await Promise.all([
      fetchEscalerasDeCeldas(celdasDelPlan(bloques)),
      cumplimientoDelPlan(bloques, plan.metodologiaId != null),
    ]);
    const trayectoria = construirTrayectoriaDelPlan({ mesocycles: bloques, escaleras: escaleras.escaleras });
    return { estado: "ok", trayectoria, cumplimiento };
  } catch (err) {
    console.error("[cargarAnalisisDelPlan]", err);
    return { estado: "error", mensaje: err instanceof Error ? err.message : "Error de lectura" };
  }
}
