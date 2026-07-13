/**
 * coach-dial-recompute.ts - Fase 5: recompute de microcycle_zone_targets (%)
 * cuando el coach mueve uno de los 3 diales (coach_dial_overrides).
 *
 * Contrato SAVED_WEEKS (plan-implementacion.md Fase 4/§1.1): el recompute
 * SIEMPRE respeta `is_manual_override = true` (nunca reescribe una celda que
 * el coach edito a mano) y NUNCA re-marca las filas que si toca como
 * is_manual_override (son derivadas del motor, deben seguir siendo
 * recomputables por un cambio de dial futuro o por "Revertir diales").
 *
 * Reconstruye el % desde el TEMPLATE base (methodology_zone_templates, ya
 * filtrado por distance_band) en vez de partir del % actualmente guardado,
 * para que el resultado sea determinista y estable (mismo criterio que
 * seedMicrocycleZoneTargets en creacion de plan): base_template x
 * phase_sequence_factor x dial_modifier + limiter_zone_bias. Un objetivo de
 * periodo aceptado (period_objectives) para esa disciplina/semana tiene
 * precedencia sobre el dial (plan-implementacion.md §1.1); como
 * microcycle_zone_targets no distingue disciplina hoy (ver nota en
 * seed-zone-targets.ts), un objetivo aceptado en CUALQUIER disciplina para una
 * semana excluye esa semana del recompute de diales (gana el escalon superior
 * de precedencia sin arriesgar sobreescribirlo).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { toMethodologyPhaseCode } from "@/lib/methodologies/phase-mapping";
import {
  applyZoneEmphasis,
  computeLimiterZoneBias,
  distanceToBand,
  type MethodologyPhaseCode,
  type ZoneTargetRow,
  type DialValues,
  type DialName,
} from "@/lib/periodization/zone-emphasis";
import {
  DEFAULT_LIMITER_K,
  type Discipline,
} from "@/lib/periodization/discipline-volume";
import {
  resolveDeclaredLimiter,
  resolveDisciplineLevels,
} from "@/lib/periodization/seed-plan-volume-core";
import { computeGapNormalizado } from "@/lib/periodization/discipline-volume";
import { dialScaledLimiterK } from "@/lib/methodologies/seed-zone-targets";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SupabaseLike = SupabaseClient<any, any, any> | any;

const VALID_METHODOLOGY_PHASES = new Set(["base", "build", "peak", "race"]);
function isMethodologyPhaseCode(v: string): v is MethodologyPhaseCode {
  return VALID_METHODOLOGY_PHASES.has(v);
}

export interface MicrocycleZoneTargetDiff {
  microcycleId: string;
  /** null si el microciclo esta bloqueado (override manual, objetivo aceptado o inversa activa) y no se toca. */
  before: ZoneTargetRow[];
  after: ZoneTargetRow[] | null;
  /** Motivo por el que NO se recalculo este microciclo (para mostrar en el preview). */
  skippedReason?: "manual_override" | "period_objective" | "no_template" | "inverse_active";
}

export interface RecomputeDialsResult {
  ok: true;
  diffs: MicrocycleZoneTargetDiff[];
  /** Microciclos con al menos una zona con is_manual_override=true (excluidos del recompute). */
  microcyclesLocked: number;
  /** Microciclos con un objetivo de periodo aceptado que se solapa (excluidos del recompute). */
  microcyclesWithObjective: number;
  /** true si el plan tiene periodizacion inversa activa (Fase 6): el recompute de diales se salta ENTERO para no deshacer silenciosamente invertIntensityArc. */
  inverseActive: boolean;
}

export type RecomputeDialsError = { ok: false; error: string };

/**
 * Recalcula (sin escribir) el % de zona de TODOS los microciclos de un plan
 * bajo un conjunto hipotetico de diales. Usado tanto para el preview (Modo B,
 * antes de aceptar) como para el apply real (mismo calculo, luego se
 * persisten solo los `after` no-null).
 */
export async function recomputeZoneTargetsForDials(
  supabase: SupabaseLike,
  periodizationId: string,
  dials: DialValues,
): Promise<RecomputeDialsResult | RecomputeDialsError> {
  const { data: perio, error: perioErr } = await supabase
    .from("periodizations")
    .select(
      `id, athlete_id, methodology_id, is_inverse_active,
       mesocycles ( id, training_phases ( code ), microcycles ( id, week_start ) )`,
    )
    .eq("id", periodizationId)
    .maybeSingle();

  if (perioErr || !perio) {
    return { ok: false, error: "Periodizacion no encontrada." };
  }
  const methodologyId = (perio as { methodology_id: string | null }).methodology_id;
  const athleteId = (perio as { athlete_id: string }).athlete_id;
  if (!methodologyId) {
    return { ok: false, error: "La periodizacion no tiene metodologia asignada; los diales no tienen plantilla base sobre la que operar." };
  }
  // Fase 6: si la periodizacion inversa esta activa, el template base x
  // phase_sequence_factor (lo que este recompute reconstruye) es EXACTAMENTE
  // el gradiente que invertIntensityArc invirtio. Recalcular diales desde el
  // template deshacria la inversion en silencio (set_inverse escribe targets
  // directos, sin is_manual_override, para poder seguir siendo recomputable
  // por objetivos de periodo). Hasta que la inversion entre en la formula de
  // enfasis como un termino mas (V2), el recompute de diales se salta ENTERO
  // mientras is_inverse_active=true; el panel debe avisar y bloquear el
  // slider o pedir desactivar la inversa primero.
  const inverseActive = Boolean((perio as { is_inverse_active: boolean | null }).is_inverse_active);

  type MesoRow = {
    id: string;
    training_phases: { code: string | null } | null;
    microcycles: Array<{ id: string; week_start: string }>;
  };
  const mesos = ((perio as unknown as { mesocycles: MesoRow[] }).mesocycles ?? []);

  const mesoIdToPhaseCode = new Map<string, string>();
  const allMicroIds: string[] = [];
  const microToMeso = new Map<string, string>();
  for (const m of mesos) {
    mesoIdToPhaseCode.set(m.id, m.training_phases?.code ?? "base");
    for (const mc of m.microcycles ?? []) {
      allMicroIds.push(mc.id);
      microToMeso.set(mc.id, m.id);
    }
  }
  if (allMicroIds.length === 0) {
    return { ok: false, error: "La periodizacion no tiene microciclos todavia." };
  }

  // --- distance band del evento vinculado (mismo criterio que createPeriodization) ---
  const { data: evRows } = await supabase
    .from("athlete_goal_events")
    .select("distance, periodization_id")
    .eq("athlete_id", athleteId);
  const evs = (evRows ?? []) as Array<{ distance: string | null; periodization_id: string | null }>;
  const linked = evs.find((e) => e.periodization_id === periodizationId) ?? evs[0] ?? null;
  const distanceBand = distanceToBand(linked?.distance ?? null);

  // --- limitador declarado + gap (mismo camino que Fase 2/3) ---
  const declaredLimiter = await resolveDeclaredLimiter(supabase, athleteId);
  const disciplineLevels = await resolveDisciplineLevels(supabase, athleteId);
  const { gapNormalizado } = computeGapNormalizado(
    declaredLimiter as Discipline | "none",
    disciplineLevels,
  );
  const limiterActive = declaredLimiter !== "none";
  const scaledLimiterK = dialScaledLimiterK(DEFAULT_LIMITER_K, dials.limiter_emphasis);

  // --- plantillas de zona por fase, filtradas por banda (fallback 'all') ---
  const { data: zoneTemplates, error: ztErr } = await supabase
    .from("methodology_zone_templates")
    .select("phase_code, zone_code, target_pct, distance_band")
    .eq("methodology_id", methodologyId);
  if (ztErr) return { ok: false, error: `zone_templates: ${ztErr.message}` };

  type TemplateRow = { phase_code: string; zone_code: string; target_pct: number; distance_band?: string | null };
  const allTemplates = (zoneTemplates ?? []) as TemplateRow[];
  const bandFiltered =
    distanceBand === "all"
      ? allTemplates.filter((t) => (t.distance_band ?? "all") === "all")
      : (() => {
          const forBand = allTemplates.filter((t) => t.distance_band === distanceBand);
          return forBand.length > 0
            ? forBand
            : allTemplates.filter((t) => (t.distance_band ?? "all") === "all");
        })();

  const templatesByPhase = new Map<string, ZoneTargetRow[]>();
  for (const t of bandFiltered) {
    const arr = templatesByPhase.get(t.phase_code) ?? [];
    arr.push({ zone_code: t.zone_code, target_pct: Number(t.target_pct) });
    templatesByPhase.set(t.phase_code, arr);
  }

  // --- estado guardado actual (SAVED_WEEKS): para saber que esta bloqueado ---
  const { data: currentRows } = await supabase
    .from("microcycle_zone_targets")
    .select("microcycle_id, zone_code, target_pct, is_manual_override")
    .in("microcycle_id", allMicroIds);
  type CurrentRow = { microcycle_id: string; zone_code: string; target_pct: number; is_manual_override: boolean };
  const currentByMicro = new Map<string, CurrentRow[]>();
  for (const r of (currentRows ?? []) as CurrentRow[]) {
    const arr = currentByMicro.get(r.microcycle_id) ?? [];
    arr.push(r);
    currentByMicro.set(r.microcycle_id, arr);
  }

  // --- objetivos de periodo ACEPTADOS que se solapan con cada semana ---
  // week_from/week_to son indices 1-based sobre el orden cronologico de
  // microciclos del plan (mismo criterio que la UI de seleccion de rango).
  const weekStartByMicro = new Map<string, string>();
  for (const m of mesos) {
    for (const mc of m.microcycles ?? []) weekStartByMicro.set(mc.id, mc.week_start);
  }
  const sortedMicroIds = [...allMicroIds].sort((a, b) =>
    (weekStartByMicro.get(a) ?? "").localeCompare(weekStartByMicro.get(b) ?? ""),
  );
  const weekIndexByMicro = new Map<string, number>();
  sortedMicroIds.forEach((id, idx) => weekIndexByMicro.set(id, idx + 1));

  const { data: objectiveRows } = await supabase
    .from("period_objectives")
    .select("week_from, week_to, status")
    .eq("plan_id", periodizationId)
    .eq("status", "accepted");
  const acceptedRanges = (objectiveRows ?? []) as Array<{ week_from: number; week_to: number }>;

  function hasAcceptedObjective(microId: string): boolean {
    const weekIdx = weekIndexByMicro.get(microId);
    if (weekIdx == null) return false;
    return acceptedRanges.some((r) => weekIdx >= r.week_from && weekIdx <= r.week_to);
  }

  const diffs: MicrocycleZoneTargetDiff[] = [];
  let microcyclesLocked = 0;
  let microcyclesWithObjective = 0;

  for (const microId of allMicroIds) {
    const mesoId = microToMeso.get(microId)!;
    const rawPhaseCode = mesoIdToPhaseCode.get(mesoId) ?? "base";
    const methodologyPhaseRaw = toMethodologyPhaseCode(rawPhaseCode);
    const methodologyPhase: MethodologyPhaseCode = isMethodologyPhaseCode(methodologyPhaseRaw)
      ? methodologyPhaseRaw
      : "base";

    const current = currentByMicro.get(microId) ?? [];
    const before: ZoneTargetRow[] = current.map((r) => ({ zone_code: r.zone_code, target_pct: r.target_pct }));

    const isLocked = current.some((r) => r.is_manual_override);
    if (isLocked) {
      microcyclesLocked += 1;
      diffs.push({ microcycleId: microId, before, after: null, skippedReason: "manual_override" });
      continue;
    }
    if (inverseActive) {
      diffs.push({ microcycleId: microId, before, after: null, skippedReason: "inverse_active" });
      continue;
    }
    if (hasAcceptedObjective(microId)) {
      microcyclesWithObjective += 1;
      diffs.push({ microcycleId: microId, before, after: null, skippedReason: "period_objective" });
      continue;
    }

    const templates = templatesByPhase.get(methodologyPhase) ?? [];
    if (templates.length === 0) {
      diffs.push({ microcycleId: microId, before, after: null, skippedReason: "no_template" });
      continue;
    }

    const limiterBias = limiterActive
      ? computeLimiterZoneBias(templates, true, gapNormalizado, scaledLimiterK)
      : null;
    const emphasized = applyZoneEmphasis({
      baseZoneTargets: templates,
      phase: methodologyPhase,
      limiterBias,
      dials,
      distanceBand,
    });

    diffs.push({ microcycleId: microId, before, after: emphasized.zoneTargets });
  }

  return { ok: true, diffs, microcyclesLocked, microcyclesWithObjective, inverseActive };
}

/** Nombre legible de un dial para UI/rationale. */
export const DIAL_LABELS: Record<DialName, string> = {
  volume_vs_intensity: "Volumen vs. intensidad",
  progresion_base_vs_especifico: "Progresion base vs. especifico",
  limiter_emphasis: "Enfasis en el limitador",
};
