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
 *
 * Increment 2 de los MODOS DE BLOQUE (mesocycles.coach_block_mode +
 * mesocycles.coach_limiter_discipline, migracion
 * 20260714130000_mesocycle_block_mode.sql): este recompute es tambien el
 * motor de lectura-de-BD para el modo por mesociclo -- cada mesociclo del plan
 * trae su propio `coach_block_mode`/`coach_limiter_discipline` en la MISMA
 * consulta que ya traia `training_phases.code`, y el bucle por microciclo
 * resuelve el modo/limitador EFECTIVOS de SU mesociclo (resolveEffectiveBlockMode
 * / resolveEffectiveLimiterDiscipline) antes de componer con
 * applyBlockMode/applyZoneEmphasis. Asi "mover un dial" (todo el plan) y
 * "cambiar el modo de un bloque" (un mesociclo) comparten el MISMO calculo:
 * no hay dos formulas de reparto de zona que puedan divergir. El parametro
 * opcional `mesocycleOverride` deja previsualizar un modo/limitador
 * HIPOTETICO para un mesociclo antes de persistirlo (Modo B, igual que el
 * preview de diales), sin tocar BD.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { toMethodologyPhaseCode } from "@/lib/methodologies/phase-mapping";
import { selectPlanTargetEvent } from "@/lib/periodization/resolve-target-event";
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
  computeGapNormalizado,
  resolveEffectiveLimiterDiscipline,
  type Discipline,
} from "@/lib/periodization/discipline-volume";
import {
  resolveDeclaredLimiter,
  resolveDisciplineLevels,
} from "@/lib/periodization/seed-plan-volume-core";
import { dialScaledLimiterK } from "@/lib/methodologies/seed-zone-targets";
import { applyBlockMode, resolveEffectiveBlockMode, type BlockMode } from "@/lib/periodization/block-modes";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SupabaseLike = SupabaseClient<any, any, any> | any;

const VALID_METHODOLOGY_PHASES = new Set(["base", "build", "peak", "race"]);
function isMethodologyPhaseCode(v: string): v is MethodologyPhaseCode {
  return VALID_METHODOLOGY_PHASES.has(v);
}

export interface MicrocycleZoneTargetDiff {
  microcycleId: string;
  /** Increment 2: mesociclo padre -- deja a los llamadores (p.ej. previewMesocycleBlockMode) filtrar el diff de TODO el plan a UN mesociclo sin una consulta aparte. */
  mesocycleId: string;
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
 * Override HIPOTETICO de modo/limitador para UN mesociclo, usado solo por el
 * preview del selector de modo (Modo B, antes de persistir en
 * mesocycles.coach_block_mode/coach_limiter_discipline). No afecta a ningun
 * otro mesociclo del plan, que sigue leyendo su modo/limitador de BD.
 */
export interface MesocycleModeOverride {
  mesocycleId: string;
  /** null = sin modo (el mesociclo cae de vuelta a los diales de zona de applyZoneEmphasis). */
  blockMode: BlockMode | null;
  /** null = sin prioridad de bloque (hereda el limitador declarado del atleta). */
  limiterDiscipline: Discipline | null;
}

/**
 * Recalcula (sin escribir) el % de zona de TODOS los microciclos de un plan
 * bajo un conjunto hipotetico de diales. Usado tanto para el preview (Modo B,
 * antes de aceptar) como para el apply real (mismo calculo, luego se
 * persisten solo los `after` no-null).
 *
 * Increment 2: TAMBIEN resuelve el modo de bloque y el limitador-por-bloque
 * de CADA mesociclo (leidos de BD -- coach_block_mode/coach_limiter_discipline),
 * componiendo con applyBlockMode en vez de applyZoneEmphasis cuando el
 * mesociclo declara un modo (mismo criterio que seedMicrocycleZoneTargets).
 * `mesocycleOverride`, si se pasa, sustituye el modo/limitador leido de BD
 * SOLO para ese mesociclo -- para previsualizar un cambio antes de guardarlo
 * (ver previewMesocycleBlockMode en mesocycle-mode-actions.ts). Sin
 * `mesocycleOverride`, el calculo es 100% el estado persistido.
 */
export async function recomputeZoneTargetsForDials(
  supabase: SupabaseLike,
  periodizationId: string,
  dials: DialValues,
  mesocycleOverride?: MesocycleModeOverride | null,
): Promise<RecomputeDialsResult | RecomputeDialsError> {
  const { data: perio, error: perioErr } = await supabase
    .from("periodizations")
    .select(
      `id, athlete_id, methodology_id, is_inverse_active, start_date, end_date,
       mesocycles ( id, training_phases ( code ), coach_block_mode, coach_limiter_discipline, microcycles ( id, week_start ) )`,
    )
    .eq("id", periodizationId)
    .maybeSingle();

  if (perioErr || !perio) {
    return { ok: false, error: "Periodizacion no encontrada." };
  }
  const methodologyId = (perio as { methodology_id: string | null }).methodology_id;
  const athleteId = (perio as { athlete_id: string }).athlete_id;
  // Ventana del plan -- selectPlanTargetEvent (mas abajo) la usa para elegir
  // el evento del atleta por proximidad de fecha en vez de un fallback
  // arbitrario (mismo criterio que createPeriodization/reseedPlanZoneTargets).
  const planStartDate = (perio as { start_date: string }).start_date;
  const planEndDate = (perio as { end_date: string }).end_date;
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
    /** Increment 2: modo de bloque persistido (lib/periodization/block-modes.ts). NULL = sin modo declarado. */
    coach_block_mode: string | null;
    /** Increment 2: override por-mesociclo de la disciplina a priorizar (limitador de zona). NULL = hereda el limitador declarado del atleta. */
    coach_limiter_discipline: string | null;
    microcycles: Array<{ id: string; week_start: string }>;
  };
  const mesos = ((perio as unknown as { mesocycles: MesoRow[] }).mesocycles ?? []);

  const mesoIdToPhaseCode = new Map<string, string>();
  // Increment 2: leidos de BD en la MISMA consulta que training_phases.code
  // (arriba) -- ver resolveEffectiveBlockMode/resolveEffectiveLimiterDiscipline
  // en el bucle principal, mas abajo, para como se componen con
  // `mesocycleOverride` (preview hipotetico) y el limitador declarado.
  const mesoIdToBlockMode = new Map<string, BlockMode | null>();
  const mesoIdToLimiterDiscipline = new Map<string, Discipline | null>();
  const allMicroIds: string[] = [];
  const microToMeso = new Map<string, string>();
  for (const m of mesos) {
    mesoIdToPhaseCode.set(m.id, m.training_phases?.code ?? "base");
    mesoIdToBlockMode.set(m.id, (m.coach_block_mode ?? null) as BlockMode | null);
    mesoIdToLimiterDiscipline.set(m.id, (m.coach_limiter_discipline ?? null) as Discipline | null);
    for (const mc of m.microcycles ?? []) {
      allMicroIds.push(mc.id);
      microToMeso.set(mc.id, m.id);
    }
  }
  if (allMicroIds.length === 0) {
    return { ok: false, error: "La periodizacion no tiene microciclos todavia." };
  }

  // --- distance band del evento vinculado (misma seleccion que createPeriodization,
  // via selectPlanTargetEvent -- lib/periodization/resolve-target-event.ts;
  // antes caia a evs[0] arbitrario, lo que podia re-sembrar la banda de
  // distancia equivocada en cada movimiento de dial) ---
  const { data: evRows } = await supabase
    .from("athlete_goal_events")
    .select("distance, periodization_id, event_date")
    .eq("athlete_id", athleteId);
  const evs = (evRows ?? []) as Array<{ distance: string | null; periodization_id: string | null; event_date: string | null }>;
  const linked = selectPlanTargetEvent(evs, periodizationId, planStartDate, planEndDate);
  const distanceBand = distanceToBand(linked?.distance ?? null);

  // --- limitador declarado + gap (mismo camino que Fase 2/3) ---
  const declaredLimiter = await resolveDeclaredLimiter(supabase, athleteId);
  const disciplineLevels = await resolveDisciplineLevels(supabase, athleteId);
  const { gapNormalizado } = computeGapNormalizado(
    declaredLimiter as Discipline | "none",
    disciplineLevels,
  );
  // Increment 2: `limiterActive`/`gapNormalizado` de arriba son la base para
  // el limitador DECLARADO del atleta; el bucle principal, mas abajo, los
  // recalcula POR MESOCICLO cuando ese mesociclo tiene un
  // coach_limiter_discipline propio (resolveEffectiveLimiterDiscipline).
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
      diffs.push({ microcycleId: microId, mesocycleId: mesoId, before, after: null, skippedReason: "manual_override" });
      continue;
    }
    if (inverseActive) {
      diffs.push({ microcycleId: microId, mesocycleId: mesoId, before, after: null, skippedReason: "inverse_active" });
      continue;
    }
    if (hasAcceptedObjective(microId)) {
      microcyclesWithObjective += 1;
      diffs.push({ microcycleId: microId, mesocycleId: mesoId, before, after: null, skippedReason: "period_objective" });
      continue;
    }

    const templates = templatesByPhase.get(methodologyPhase) ?? [];
    if (templates.length === 0) {
      diffs.push({ microcycleId: microId, mesocycleId: mesoId, before, after: null, skippedReason: "no_template" });
      continue;
    }

    // Increment 2: modo/limitador EFECTIVOS de ESTE mesociclo. `mesocycleOverride`
    // (si su mesocycleId coincide con el de este microciclo) gana sobre lo
    // persistido en BD -- es el preview hipotetico de un cambio aun no
    // guardado; el resto de mesociclos del plan siguen leyendo BD tal cual.
    const isOverrideTarget = mesocycleOverride?.mesocycleId === mesoId;
    const effectiveBlockMode = isOverrideTarget
      ? mesocycleOverride!.blockMode
      : resolveEffectiveBlockMode(mesoId, mesoIdToBlockMode, null);
    const limiterDisciplineOverride = isOverrideTarget
      ? mesocycleOverride!.limiterDiscipline
      : (mesoIdToLimiterDiscipline.get(mesoId) ?? null);
    const effectiveLimiterDiscipline = resolveEffectiveLimiterDiscipline(
      limiterDisciplineOverride,
      declaredLimiter,
    );
    // El gap ya resuelto (gapNormalizado) es el del limitador DECLARADO del
    // atleta; si este mesociclo prioriza una disciplina distinta, el gap se
    // recalcula para ESA disciplina (misma formula D-A, computeGapNormalizado
    // -- no se reimplementa, solo cambia que disciplina se le pasa).
    const effectiveGapNormalizado =
      effectiveLimiterDiscipline === declaredLimiter
        ? gapNormalizado
        : computeGapNormalizado(effectiveLimiterDiscipline, disciplineLevels).gapNormalizado;
    const effectiveLimiterActive = effectiveLimiterDiscipline !== "none";

    const limiterBias = effectiveLimiterActive
      ? computeLimiterZoneBias(templates, true, effectiveGapNormalizado, scaledLimiterK)
      : null;
    // Con un modo de bloque efectivo, componemos via applyBlockMode
    // (qualityBias distance-aware + applyZoneEmphasis) en vez de
    // applyZoneEmphasis a secas -- mismo criterio que seedMicrocycleZoneTargets
    // (creacion de plan). Sin modo, el camino de siempre (diales del plan).
    const emphasized = effectiveBlockMode
      ? applyBlockMode({
          baseZoneTargets: templates,
          phase: methodologyPhase,
          mode: effectiveBlockMode,
          distanceBand,
          limiterBias,
        })
      : applyZoneEmphasis({
          baseZoneTargets: templates,
          phase: methodologyPhase,
          limiterBias,
          dials,
          distanceBand,
        });

    diffs.push({ microcycleId: microId, mesocycleId: mesoId, before, after: emphasized.zoneTargets });
  }

  return { ok: true, diffs, microcyclesLocked, microcyclesWithObjective, inverseActive };
}

/** Nombre legible de un dial para UI/rationale. */
export const DIAL_LABELS: Record<DialName, string> = {
  volume_vs_intensity: "Volumen vs. intensidad",
  progresion_base_vs_especifico: "Progresion base vs. especifico",
  limiter_emphasis: "Enfasis en el limitador",
};
