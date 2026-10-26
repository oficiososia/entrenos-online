/**
 * seed-target-tss-core.ts — Seeds microcycles.target_tss (the PLANNED TSS row of
 * the foto) for every week of a periodization, deterministically.
 *
 * The foto reads microcycles.target_tss directly (fetch-foto-core.ts). The macro
 * commit can set it, but the conversational alta never did → the row was empty.
 * This seeder fills it from the methodology's per-phase TSS range
 * (methodology_phase_guidance.tss_weekly_min/max), modulated by the microcycle
 * type, reusing the same engine the foto's "Rellenar/Regenerar foto" already runs.
 *
 * mode:
 *   - "fill-empty": only writes microcycles whose target_tss IS NULL — never
 *     clobbers a value the macro commit already wrote.
 *   - "overwrite": recomputes target_tss for every microcycle.
 *
 * No `server-only`, no revalidate: takes a Supabase-like client so the SSR client
 * (server action) and the service-role client (integration harness) both drive
 * it. Pure math lives in target-tss.ts; this module only reads + persists.
 *
 * Idempotent and non-fatal by contract: the caller (fillFotoGridCore) wraps it in
 * try/catch so a TSS failure never blocks the hours/zones the coach asked for.
 */

import { computeTargetTss, computeZoneWeightedTss, tssGuidancePhaseCandidates } from "./target-tss";
import { fetchCicloDeRecuperacion } from "./ciclo-de-recuperacion";
import { planPhaseFromTrainingPhaseCode } from "./discipline-volume";
import { resolveWeekPlansByMicrocycle } from "./mesocycle-progression";
import { conFactoresDeDescarga } from "./factor-de-descarga-queries";
import { leerSubidaDelPlan } from "./subida-del-plan-queries";
import { leerHorasAMano } from "./horas-a-mano-queries";
import { modulateZoneTargetsByType } from "./foto-fill";

export interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

export type SeedTargetTssResult =
  | { ok: true; rows: number }
  | { ok: false; error: string };

/** Seeds microcycles.target_tss for every week of the periodization. */
export async function seedTargetTssCore(
  supabase: SupabaseLike,
  periodizationId: string,
  mode: "fill-empty" | "overwrite" = "fill-empty",
): Promise<SeedTargetTssResult> {
  // 1. Periodization → methodology. No methodology → nothing to compute (leave as is).
  const { data: perio, error: perioErr } = await supabase
    .from("periodizations")
    .select("id, methodology_id")
    .eq("id", periodizationId)
    .maybeSingle();
  if (perioErr) return { ok: false, error: perioErr.message };
  const methodologyId = (perio as { methodology_id: string | null } | null)?.methodology_id ?? null;
  if (!methodologyId) return { ok: true, rows: 0 };

  // 2. Methodology per-phase TSS ranges. Keyed by phase_code (the table carries
  //    both the Spanish training codes and the legacy motor codes).
  const { data: guidance, error: guidanceErr } = await supabase
    .from("methodology_phase_guidance")
    .select("phase_code, tss_weekly_min, tss_weekly_max")
    .eq("methodology_id", methodologyId);
  if (guidanceErr) return { ok: false, error: guidanceErr.message };
  const rangeByPhase = new Map<string, { min: number | null; max: number | null }>();
  for (const g of (guidance ?? []) as Array<{
    phase_code: string;
    tss_weekly_min: number | null;
    tss_weekly_max: number | null;
  }>) {
    rangeByPhase.set(g.phase_code, { min: g.tss_weekly_min, max: g.tss_weekly_max });
  }
  if (rangeByPhase.size === 0) return { ok: true, rows: 0 };

  // 3. Mesocycles (phase) → microcycles (type + current target_tss).
  const { data: mesos, error: mesoErr } = await supabase
    .from("mesocycles")
    .select("id, phase_id")
    .eq("periodization_id", periodizationId);
  if (mesoErr) return { ok: false, error: mesoErr.message };
  const mesoRows = (mesos ?? []) as Array<{ id: string; phase_id: number }>;
  if (mesoRows.length === 0) return { ok: true, rows: 0 };
  const mesoIds = mesoRows.map((m) => m.id);

  const { data: phases } = await supabase.from("training_phases").select("id, code");
  const phaseCodeById = new Map<number, string>(
    ((phases ?? []) as Array<{ id: number; code: string }>).map((p) => [p.id, p.code]),
  );
  const phaseCodeByMeso = new Map<string, string | null>(
    mesoRows.map((m) => [m.id, phaseCodeById.get(m.phase_id) ?? null] as const),
  );

  const { data: micros, error: microErr } = await supabase
    .from("microcycles")
    .select("id, mesocycle_id, microcycle_type, target_tss, week_start")
    .in("mesocycle_id", mesoIds);
  if (microErr) return { ok: false, error: microErr.message };
  const microRows = (micros ?? []) as Array<{
    id: string;
    mesocycle_id: string;
    microcycle_type: string | null;
    target_tss: number | null;
    week_start: string | null;
  }>;
  if (microRows.length === 0) return { ok: true, rows: 0 };

  // RAMPA PROGRESIVA: el TSS por semana sigue la MISMA rampa que las horas
  // (posición en el mesociclo), no un factor plano por tipo — así "TSS PLANEADO"
  // deja de ser idéntico en todas las semanas de carga. Fuente única:
  // mesocycle-progression.ts (misma que seed-plan-volume-core.ts).
  // La profundidad de la descarga, con el ajuste del entrenador por bloque
  // (`mesocycles.deload_factor`, fail-soft): la MISMA que siembra las horas.
  const cicloDeRecuperacion = await fetchCicloDeRecuperacion(supabase, periodizationId);
  const [mesosConFactor, subidaDelPlan] = await Promise.all([
    conFactoresDeDescarga(supabase, mesoRows),
    // La subida por semana de carga del plan: la MISMA que siembra las horas.
    leerSubidaDelPlan(supabase, periodizationId),
  ]);
  const weekPlans = resolveWeekPlansByMicrocycle(
    mesosConFactor.map((m) => ({
      id: m.id,
      phase: planPhaseFromTrainingPhaseCode(phaseCodeById.get(m.phase_id)),
      factorDescarga: m.factorDescarga,
    })),
    microRows,
    { cicloSemanasDeCarga: cicloDeRecuperacion?.semanasDeCarga ?? null, subidaPorSemana: subidaDelPlan },
  );

  // ESCALA POR ATLETA (vía principal, P1 it01): horas reales sembradas de la
  // semana (microcycle_plan_volume, ya moduladas por rampa/tipo/nivel) × mix de
  // zonas (% tiempo) → computeZoneWeightedTss. El midpoint de la metodología
  // (idéntico para 6h y 17h) queda SOLO como fallback sin horas/zonas.
  const microIds = microRows.map((m) => m.id);
  const hoursByMicro = new Map<string, number>();
  const { data: pvRows } = await supabase
    .from("microcycle_plan_volume")
    .select("microcycle_id, planned_duration_s")
    .in("microcycle_id", microIds);
  for (const r of (pvRows ?? []) as Array<{ microcycle_id: string; planned_duration_s: number | null }>) {
    hoursByMicro.set(
      r.microcycle_id,
      (hoursByMicro.get(r.microcycle_id) ?? 0) + (r.planned_duration_s ?? 0) / 3600,
    );
  }
  // Horas puestas a mano en una semana (`planned_hours_override`): mandan sobre
  // las sembradas (que pueden ser de antes, porque la siembra no pisa). Fail-soft.
  const horasAManoPorMicro = (await leerHorasAMano(supabase, microIds)).porSemana;
  const zonesByMicro = new Map<
    string,
    Array<{ zone_code: string; target_pct: number; is_manual_override: boolean }>
  >();
  const { data: ztRows } = await supabase
    .from("microcycle_zone_targets")
    .select("microcycle_id, zone_code, target_pct, is_manual_override")
    .in("microcycle_id", microIds);
  for (const r of (ztRows ?? []) as Array<{ microcycle_id: string; zone_code: string; target_pct: number; is_manual_override: boolean | null }>) {
    const arr = zonesByMicro.get(r.microcycle_id) ?? [];
    arr.push({ zone_code: r.zone_code, target_pct: Number(r.target_pct), is_manual_override: Boolean(r.is_manual_override) });
    zonesByMicro.set(r.microcycle_id, arr);
  }

  // 4. Compute target_tss per microcycle. Resolve the range by the meso's phase
  //    code (Spanish first, then the mapped motor code as fallback). fill-empty
  //    skips microcycles that already carry a value.
  function resolveRange(phaseCode: string | null): { min: number | null; max: number | null } | null {
    for (const candidate of tssGuidancePhaseCandidates(phaseCode)) {
      const r = rangeByPhase.get(candidate);
      if (r) return r;
    }
    return null;
  }

  // Group microcycle ids by the integer TSS value to write, so each distinct
  // value is one UPDATE ... IN (...) instead of one round-trip per microcycle.
  const idsByValue = new Map<number, string[]>();
  for (const mc of microRows) {
    if (mode === "fill-empty" && mc.target_tss != null) continue;
    // Vía principal: horas reales de la semana × mix de zonas (escala por atleta;
    // la rampa ya viene dentro de las horas sembradas). El mix se modula por
    // TIPO de semana (REC/AJUSTE fácil) → el TSS de una descarga refleja su
    // intensidad real, coherente con la fila de zonas de la foto (P2 it02).
    const mix = modulateZoneTargetsByType(zonesByMicro.get(mc.id) ?? [], mc.microcycle_type);
    let value = computeZoneWeightedTss(horasAManoPorMicro.get(mc.id) ?? hoursByMicro.get(mc.id), mix);
    if (value == null) {
      // Fallback (sin horas/zonas sembradas): midpoint de la metodología con la
      // rampa por semana — comportamiento previo.
      const phaseCode = phaseCodeByMeso.get(mc.mesocycle_id) ?? null;
      const range = resolveRange(phaseCode);
      if (!range) continue;
      const wp = weekPlans.get(mc.id);
      value = computeTargetTss(range.min, range.max, mc.microcycle_type, wp?.hoursFactor);
    }
    if (value == null) continue;
    const arr = idsByValue.get(value) ?? [];
    arr.push(mc.id);
    idsByValue.set(value, arr);
  }

  if (idsByValue.size === 0) return { ok: true, rows: 0 };

  // 5. Persist. RLS gates each write to the owning coach (microcycles_owner
  //    policy, cmd ALL). fill-empty re-asserts target_tss IS NULL in the WHERE so
  //    a concurrent write can never be clobbered. (microcycles has no updated_at
  //    column, so the payload is just target_tss.)
  let written = 0;
  for (const [value, ids] of idsByValue) {
    let query = supabase
      .from("microcycles")
      .update({ target_tss: value })
      .in("id", ids);
    if (mode === "fill-empty") query = query.is("target_tss", null);
    const { error: updErr } = await query;
    if (updErr) return { ok: false, error: updErr.message };
    written += ids.length;
  }

  return { ok: true, rows: written };
}
