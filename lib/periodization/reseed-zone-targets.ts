/**
 * reseed-zone-targets.ts — Re-siembra `microcycle_zone_targets` de un plan YA
 * EXISTENTE con su banda de distancia CORRECTA.
 *
 * CONTEXTO (2026-07-26): `createPeriodization` (app/(app)/periodization/
 * actions.ts) sembraba la banda de distancia del plan a partir de `evs[0]` —
 * un evento ARBITRARIO del atleta. Para un atleta con varios eventos de
 * distinta distancia (p.ej. Ironman + Olímpico), el plan OLÍMPICO podía
 * sembrarse con la banda del Ironman ("long") → el pico salía SIN Z5 (VO2),
 * porque en banda "long" la polarización de fase va hacia Z3/Z4 (ritmo de
 * competición), no hacia la banda alta (ver PHASE_SEQUENCE_FACTOR_LONG en
 * zone-emphasis.ts). El fix elige el evento por proximidad de `event_date` a
 * la ventana del plan (selectPlanTargetEvent, extraído de createPeriodization
 * a lib/periodization/resolve-target-event.ts — ESTE módulo importa esa
 * MISMA función, no la duplica). Los planes YA creados con la banda mala
 * conservan esa siembra — `reseedPlanZoneTargets` es la re-siembra.
 *
 * QUÉ HACE (mismo motor que createPeriodization, no uno nuevo):
 *   1. Carga el plan (methodology_id) + sus mesocycles + microcycles.
 *   2. Resuelve la banda de distancia CORRECTA con selectPlanTargetEvent
 *      (idéntica selección que createPeriodization).
 *   3. Construye el mismo ZoneEmphasisContext (distanceBand + limitador
 *      declarado del atleta + gap_normalizado) y el mismo mapa
 *      mesocycle_id → modo de bloque (coach_block_mode) que createPeriodization
 *      pasa a seedMicrocycleZoneTargets.
 *   4. BORRA los microcycle_zone_targets existentes del plan y vuelve a
 *      sembrarlos con seedMicrocycleZoneTargets (lib/methodologies/
 *      seed-zone-targets.ts) — la MISMA función que usa createPeriodization
 *      y el harness de integración (scripts/eval/integration.ts).
 *
 * LO QUE NO HACE (fuera de alcance de este módulo, deliberado):
 *   - No toca `mesocycle_discipline_intent`, `coach_block_objective` ni
 *     ninguna propuesta del copiloto (proposeBlockObjectives) — eso vive en
 *     la creación del plan, no en su siembra de zona.
 *   - No resuelve un limitador POR MESOCICLO: `mesocycles.coach_limiter_discipline`
 *     se lee (para que el caller pueda inspeccionarlo) pero NO se pasa a
 *     seedMicrocycleZoneTargets, que hoy solo acepta un limitador ÚNICO para
 *     todo el plan (emphasisContext.limiterDiscipline) — exactamente lo que
 *     createPeriodization construye. La ÚNICA ruta que ya resuelve un
 *     limitador efectivo por-mesociclo es lib/periodization/
 *     coach-dial-recompute.ts (recomputeZoneTargetsForDials); extender
 *     seedMicrocycleZoneTargets para aceptar ese mapa es un cambio de la
 *     función compartida, fuera del alcance de esta re-siembra puntual.
 *   - No preserva filas `is_manual_override = true` ni nada derivado de un
 *     recompute de diales posterior a la creación: el DELETE es total. Es
 *     una re-siembra "desde cero", pensada para planes cuya banda salió mal
 *     desde el minuto 0 — no un merge incremental.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { seedMicrocycleZoneTargets, type ZoneEmphasisContext } from "@/lib/methodologies/seed-zone-targets";
import { distanceToBand, type DistanceBand } from "@/lib/periodization/zone-emphasis";
import { computeGapNormalizado, type Discipline } from "@/lib/periodization/discipline-volume";
import { resolveDeclaredLimiter, resolveDisciplineLevels } from "@/lib/periodization/seed-plan-volume-core";
import {
  describeTargetEventAmbiguity,
  selectPlanTargetEvent,
  type GoalEventForTargetSelection,
} from "@/lib/periodization/resolve-target-event";
import type { BlockMode } from "@/lib/periodization/block-modes";

export interface ReseedPlanZoneTargetsResult {
  ok: boolean;
  /** Filas insertadas en microcycle_zone_targets (0 si `ok` es false antes de sembrar). */
  reseeded: number;
  /** Banda de distancia resuelta para este plan ("long" | "short" | "all"). */
  band: DistanceBand;
  /** Presente solo cuando `ok` es false. */
  error?: string;
}

/**
 * Re-siembra `microcycle_zone_targets` de `periodizationId` con la banda de
 * distancia correcta. Idempotente: correrlo dos veces seguidas produce el
 * mismo resultado (DELETE + INSERT determinista, sin depender del estado
 * previo salvo para el ANTES/DESPUÉS que reporta el script de CLI).
 *
 * NO ejecutar contra planes reales sin supervisión — ver nota "LO QUE NO
 * HACE" arriba (el DELETE es total, no preserva overrides manuales).
 */
export async function reseedPlanZoneTargets(
  supabase: SupabaseClient,
  periodizationId: string,
): Promise<ReseedPlanZoneTargetsResult> {
  // 1. Plan.
  const { data: perioRow, error: perioErr } = await supabase
    .from("periodizations")
    .select("id, athlete_id, methodology_id, start_date, end_date")
    .eq("id", periodizationId)
    .maybeSingle();
  if (perioErr) return { ok: false, reseeded: 0, band: "all", error: `periodizations: ${perioErr.message}` };
  if (!perioRow) return { ok: false, reseeded: 0, band: "all", error: "Periodización no encontrada." };

  const plan = perioRow as {
    id: string;
    athlete_id: string;
    methodology_id: string | null;
    start_date: string;
    end_date: string;
  };
  if (!plan.methodology_id) {
    return {
      ok: false,
      reseeded: 0,
      band: "all",
      error: "El plan no tiene metodología asignada; no hay plantilla de zona con la que re-sembrar.",
    };
  }

  // 2. Mesocycles + microcycles del plan.
  const { data: mesoRows, error: mesoErr } = await supabase
    .from("mesocycles")
    .select("id, phase_id, order_index, coach_block_mode, coach_limiter_discipline")
    .eq("periodization_id", periodizationId);
  if (mesoErr) return { ok: false, reseeded: 0, band: "all", error: `mesocycles: ${mesoErr.message}` };
  const mesos = (mesoRows ?? []) as Array<{
    id: string;
    phase_id: number;
    order_index: number;
    coach_block_mode: string | null;
    /** Leído por completitud (ver nota "LO QUE NO HACE" arriba) — no se usa en el cálculo. */
    coach_limiter_discipline: string | null;
  }>;
  if (mesos.length === 0) {
    return { ok: false, reseeded: 0, band: "all", error: "El plan no tiene mesociclos." };
  }
  const mesoIds = mesos.map((m) => m.id);

  const { data: microRows, error: microErr } = await supabase
    .from("microcycles")
    .select("id, mesocycle_id")
    .in("mesocycle_id", mesoIds);
  if (microErr) return { ok: false, reseeded: 0, band: "all", error: `microcycles: ${microErr.message}` };
  const micros = (microRows ?? []) as Array<{ id: string; mesocycle_id: string }>;
  if (micros.length === 0) {
    return { ok: false, reseeded: 0, band: "all", error: "El plan no tiene microciclos." };
  }

  // 3. training_phases.code por phase_id — mismo shape CRUDO (sin convertir)
  //    que createPeriodization pasa a seedMicrocycleZoneTargets; la conversión
  //    a MethodologyPhaseCode (toMethodologyPhaseCode) ocurre DENTRO de
  //    seedMicrocycleZoneTargets, no aquí (ver su JSDoc).
  const { data: phaseRows, error: phaseErr } = await supabase.from("training_phases").select("id, code");
  if (phaseErr) return { ok: false, reseeded: 0, band: "all", error: `training_phases: ${phaseErr.message}` };
  const phaseCodeById = new Map<number, string>(
    ((phaseRows ?? []) as Array<{ id: number; code: string }>).map((p) => [p.id, p.code]),
  );

  const mesoIdToPhaseCode = new Map<string, string>();
  const mesoIdToBlockMode = new Map<string, BlockMode | null>();
  for (const m of mesos) {
    mesoIdToPhaseCode.set(m.id, phaseCodeById.get(m.phase_id) ?? "base");
    mesoIdToBlockMode.set(m.id, (m.coach_block_mode ?? null) as BlockMode | null);
  }

  // 4. Banda de distancia CORRECTA — misma selección que createPeriodization
  //    (selectPlanTargetEvent, fuente única con el fix de 2026-07-26).
  const { data: evRows, error: evErr } = await supabase
    .from("athlete_goal_events")
    .select("distance, periodization_id, sport, event_date, created_at")
    .eq("athlete_id", plan.athlete_id);
  if (evErr) return { ok: false, reseeded: 0, band: "all", error: `athlete_goal_events: ${evErr.message}` };
  const evs = (evRows ?? []) as Array<GoalEventForTargetSelection & { sport: string | null }>;
  const linked = selectPlanTargetEvent(evs, plan.id, plan.start_date, plan.end_date);
  const band = distanceToBand(linked?.distance ?? null);
  // TRAZADO (no silencioso) — mismo criterio que createPeriodization (ver su
  // comentario gemelo en app/(app)/periodization/actions.ts).
  const ambiguity = describeTargetEventAmbiguity(evs, linked);
  if (ambiguity) {
    console.warn(
      `[reseedPlanZoneTargets] selectPlanTargetEvent: ambiguedad real en athlete_id=${plan.athlete_id} — ` +
        `${ambiguity.distances.length} distancias distintas (${ambiguity.distances.join(", ")}) comparten ` +
        `event_date=${ambiguity.event_date}. Elegido por creado-más-reciente: ` +
        `distance=${ambiguity.selected_distance ?? "custom"} (periodization_id=${periodizationId}).`,
    );
  }

  // 5. Limitador declarado del atleta + gap_normalizado (D-A) — mismo camino
  //    que createPeriodization (resolveDeclaredLimiter + resolveDisciplineLevels
  //    + computeGapNormalizado, TODOS ya compartidos, sin duplicar).
  const declaredLimiter: Discipline | "none" = await resolveDeclaredLimiter(supabase, plan.athlete_id);
  const disciplineLevels = await resolveDisciplineLevels(supabase, plan.athlete_id);
  const { gapNormalizado } = computeGapNormalizado(declaredLimiter, disciplineLevels);

  const emphasisContext: ZoneEmphasisContext = {
    distanceBand: band,
    limiterDiscipline: declaredLimiter,
    limiterGapNormalizado: gapNormalizado,
  };

  // 6. Pre-chequeo defensivo ANTES de borrar nada: si la metodología no tiene
  //    NINGUNA plantilla de zona, seedMicrocycleZoneTargets devuelve
  //    `{inserted: 0, error: null}` (contrato de compatibilidad con harnesses
  //    existentes, ver seed-zone-targets.ts) — sin este chequeo, un
  //    methodology_id mal configurado dejaría el plan con CERO zone targets
  //    tras el DELETE, peor que la banda equivocada que tenía antes.
  const { data: templateProbe, error: templateProbeErr } = await supabase
    .from("methodology_zone_templates")
    .select("phase_code")
    .eq("methodology_id", plan.methodology_id)
    .limit(1);
  if (templateProbeErr) {
    return { ok: false, reseeded: 0, band, error: `zone_templates_precheck: ${templateProbeErr.message}` };
  }
  if (!templateProbe || templateProbe.length === 0) {
    return {
      ok: false,
      reseeded: 0,
      band,
      error: "La metodología del plan no tiene plantillas de zona (methodology_zone_templates); no se ha borrado nada.",
    };
  }

  // 7. DELETE + re-seed (idempotente: repetir produce el mismo resultado).
  const microIds = micros.map((m) => m.id);
  const { error: delErr } = await supabase.from("microcycle_zone_targets").delete().in("microcycle_id", microIds);
  if (delErr) return { ok: false, reseeded: 0, band, error: `delete: ${delErr.message}` };

  const seed = await seedMicrocycleZoneTargets(
    supabase,
    plan.methodology_id,
    micros,
    mesoIdToPhaseCode,
    emphasisContext,
    mesoIdToBlockMode,
  );
  if (seed.error) {
    return { ok: false, reseeded: seed.inserted, band, error: seed.error };
  }

  return { ok: true, reseeded: seed.inserted, band };
}
