/**
 * foto-fill-core.ts — Testable core of the deterministic "Rellenar foto" action.
 *
 * No `server-only`, no `revalidatePath`: takes a Supabase-like client so it can
 * be driven by the SSR client (the server action) AND by the service-role client
 * (the integration harness) for real end-to-end verification.
 *
 * The thin server wrapper lives in app/(app)/periodization/[id]/foto-actions.ts
 * (fillFotoGrid) and only adds auth + revalidation.
 */

import {
  computeZoneDistribution,
  getEnduranceDisciplines,
  type FotoFillWeekInput,
} from "./foto-fill";
import { seedPlanVolumeCore, type SupabaseLike as SeedSupabaseLike } from "./seed-plan-volume-core";
import { seedTargetTssCore } from "./seed-target-tss-core";
import { assignMicrocycleTypes } from "@/lib/planning/peak-weeks";

export type FillFotoMode = "fill-empty" | "overwrite";

export type FillFotoResult =
  | {
      ok: true;
      filledMicrocycles: number;
      cells: number;
      /** Rows written to microcycle_plan_volume (hours/sessions). 0 if no coachId. */
      planVolumeRows: number;
      /** Microcycles whose target_tss (PLANNED TSS) was written. 0 when no methodology/range. */
      tssRows: number;
    }
  | { ok: false; error: string };

export interface SupabaseLike extends SeedSupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

/**
 * Deterministically fills `microcycle_zone_distribution` for ALL weeks of a
 * periodization from the per-zone % targets (the coach's methodology) and the
 * per-discipline weekly session counts (coach's plan volume when present, else a
 * tunable baseline).
 */
export async function fillFotoGridCore(
  supabase: SupabaseLike,
  periodizationId: string,
  mode: FillFotoMode,
  /**
   * Coach id (owner). Required to ALSO seed the HOURS dimension
   * (microcycle_plan_volume) via the seed_microcycle_plan_volume RPC, which
   * re-checks ownership. When omitted the zone grid is still filled but no plan
   * volume is written (e.g. callers that cannot supply the owner).
   */
  coachId?: string,
): Promise<FillFotoResult> {
  // 1. Mesocycles → microcycles of this periodization (RLS-restricted for SSR).
  const { data: mesos, error: mesoErr } = await supabase
    .from("mesocycles")
    .select("id, loading_pattern")
    .eq("periodization_id", periodizationId);
  if (mesoErr) return { ok: false, error: mesoErr.message };
  const mesoRows = (mesos ?? []) as Array<{ id: string; loading_pattern: string | null }>;
  const mesoIds = mesoRows.map((m) => m.id);
  if (mesoIds.length === 0) {
    return { ok: false, error: "La periodización no tiene mesociclos. Genera y acepta el macrociclo primero." };
  }
  const loadingPatternByMeso = new Map(mesoRows.map((m) => [m.id, m.loading_pattern] as const));

  const { data: micros, error: microErr } = await supabase
    .from("microcycles")
    .select("id, microcycle_type, mesocycle_id, week_start")
    .in("mesocycle_id", mesoIds);
  if (microErr) return { ok: false, error: microErr.message };
  const microRows = (micros ?? []) as Array<{
    id: string;
    microcycle_type: string | null;
    mesocycle_id: string;
    week_start: string;
  }>;
  if (microRows.length === 0) {
    return { ok: false, error: "La periodización no tiene microciclos todavía." };
  }
  const microIds = microRows.map((m) => m.id);

  // 1b. Resolve the athlete's sport code from the goal event linked to this periodization.
  //     Used to restrict the zone grid to relevant disciplines (e.g. cycling-only → no swim/run).
  const { data: perioRow } = await supabase
    .from("periodizations")
    .select("athlete_id")
    .eq("id", periodizationId)
    .maybeSingle();
  const athleteId = (perioRow as { athlete_id: string } | null)?.athlete_id ?? null;
  let sportCode: string | null = null;
  if (athleteId) {
    const { data: evRows } = await supabase
      .from("athlete_goal_events")
      .select("sport, periodization_id")
      .eq("athlete_id", athleteId);
    const evs = (evRows ?? []) as Array<{ sport: string | null; periodization_id: string | null }>;
    const linked = evs.find((e) => e.periodization_id === periodizationId) ?? evs[0] ?? null;
    sportCode = linked?.sport ?? null;
  }
  const disciplines = getEnduranceDisciplines(sportCode);

  // 2. Per-zone % targets (the methodology).
  const { data: ztRows } = await supabase
    .from("microcycle_zone_targets")
    .select("microcycle_id, zone_code, target_pct")
    .in("microcycle_id", microIds);
  const zoneTargetsByMicro = new Map<string, Array<{ zone_code: string; target_pct: number }>>();
  for (const r of (ztRows ?? []) as Array<{ microcycle_id: string; zone_code: string; target_pct: number }>) {
    const arr = zoneTargetsByMicro.get(r.microcycle_id) ?? [];
    arr.push({ zone_code: r.zone_code, target_pct: Number(r.target_pct) });
    zoneTargetsByMicro.set(r.microcycle_id, arr);
  }
  if (zoneTargetsByMicro.size === 0) {
    return {
      ok: false,
      error: "No hay objetivos de zona (%). La periodización necesita una metodología con plantilla de zonas para poder repartir.",
    };
  }

  // 3. Discipline + zone lookups (zones are per-discipline).
  const { data: discs } = await supabase.from("disciplines").select("id, code");
  const disciplineIdByCode = new Map<string, number>();
  const disciplineCodeById = new Map<number, string>();
  for (const d of (discs ?? []) as Array<{ id: number; code: string }>) {
    disciplineIdByCode.set(d.code, d.id);
    disciplineCodeById.set(d.id, d.code);
  }

  const { data: zonesRows } = await supabase.from("zones").select("id, code, discipline_id");
  const zoneIdByCodeDisc = new Map<string, number>();
  for (const z of (zonesRows ?? []) as Array<{ id: number; code: string; discipline_id: number }>) {
    zoneIdByCodeDisc.set(`${z.code}|${z.discipline_id}`, z.id);
  }

  // 3a. 3:1 PATTERN: assign microcycle_type per mesocycle using assignMicrocycleTypes.
  //     MUST run BEFORE the hours (3b) and TSS (3c) seeds: both modulate volume/TSS
  //     by microcycle_type, so on the FIRST fill (types still NULL) they would use a
  //     flat factor and NOT reflect the 3:1 deload. Assigning the types first lets
  //     3b/3c read the freshly written types and modulate from the very first fill.
  //     fill-empty: only write where microcycle_type IS NULL (preserves macro-pipeline
  //     assignments and manual edits). overwrite: reassigns all microcycles in the plan.
  //     Non-fatal: a failure here must not block zones/hours/TSS.
  try {
    // Group microcycles by mesocycle, sorted by week_start (chronological order within meso).
    const microsSortedByMeso = new Map<string, Array<{ id: string; microcycle_type: string | null; week_start: string }>>();
    for (const mc of microRows) {
      const arr = microsSortedByMeso.get(mc.mesocycle_id) ?? [];
      arr.push(mc);
      microsSortedByMeso.set(mc.mesocycle_id, arr);
    }
    for (const [mesoId, arr] of microsSortedByMeso) {
      arr.sort((a, b) => a.week_start.localeCompare(b.week_start));
      microsSortedByMeso.set(mesoId, arr);
    }

    const typeUpdates: Array<{ id: string; microcycle_type: string }> = [];
    for (const [mesoId, sortedMicros] of microsSortedByMeso) {
      const pattern = loadingPatternByMeso.get(mesoId) ?? null;
      const types = assignMicrocycleTypes(sortedMicros.length, pattern);
      for (let i = 0; i < sortedMicros.length; i++) {
        const mc = sortedMicros[i]!;
        const assignedType = types[i];
        if (!assignedType) continue;
        if (mode === "fill-empty" && mc.microcycle_type != null) continue;
        typeUpdates.push({ id: mc.id, microcycle_type: assignedType });
      }
    }

    if (typeUpdates.length > 0) {
      // Batch update: Supabase requires individual updates or RPC; use Promise.allSettled
      // to avoid blocking the fill on individual row failures.
      await Promise.allSettled(
        typeUpdates.map((u) =>
          supabase
            .from("microcycles")
            .update({ microcycle_type: u.microcycle_type })
            .eq("id", u.id),
        ),
      );
    }
  } catch (err) {
    console.error("[fillFotoGridCore] assignMicrocycleTypes threw", err);
  }

  // 3b. HOURS dimension: seed microcycle_plan_volume (planned_duration_s +
  //     planned_sessions_count) using the SAME deterministic engine the macro
  //     accept uses (seedPlanVolumeCore → seed_microcycle_plan_volume RPC). This
  //     is what makes HORAS PLANEADAS appear in the foto; the zone grid alone
  //     never wrote it. Runs BEFORE step 4 so the freshly seeded session counts
  //     feed the zone distribution (single source of truth). Respects the mode
  //     (fill-empty vs overwrite). Skipped when no coachId is supplied; non-fatal
  //     (a seed failure must not block the zone grid the coach asked for).
  let planVolumeRows = 0;
  if (coachId) {
    try {
      const seed = await seedPlanVolumeCore(supabase, periodizationId, coachId, mode);
      if (seed.ok) planVolumeRows = seed.rows;
      else console.error("[fillFotoGridCore] seedPlanVolume", seed.error);
    } catch (err) {
      console.error("[fillFotoGridCore] seedPlanVolume threw", err);
    }
  }

  // 3c. PLANNED TSS dimension: compute + persist microcycles.target_tss from the
  //     methodology's per-phase TSS range (methodology_phase_guidance), modulated
  //     by the microcycle type. This is what fills the "TSS PLANEADO" row of the
  //     foto (fetch-foto-core reads microcycles.target_tss directly). Respects the
  //     mode (fill-empty only writes NULLs → never clobbers the macro commit's TSS;
  //     overwrite recomputes all). Non-fatal: a failure here must not block the
  //     hours/zones the coach asked for. Skipped silently when the periodization
  //     has no methodology or no TSS range for the phase.
  let tssRows = 0;
  try {
    const tss = await seedTargetTssCore(supabase, periodizationId, mode);
    if (tss.ok) tssRows = tss.rows;
    else console.error("[fillFotoGridCore] seedTargetTss", tss.error);
  } catch (err) {
    console.error("[fillFotoGridCore] seedTargetTss threw", err);
  }

  // 4. Coach-entered planned sessions per discipline (override the baseline).
  const { data: pvRows } = await supabase
    .from("microcycle_plan_volume")
    .select("microcycle_id, discipline_id, planned_sessions_count")
    .in("microcycle_id", microIds);
  const plannedByMicro = new Map<string, Record<string, number>>();
  for (const r of (pvRows ?? []) as Array<{ microcycle_id: string; discipline_id: number; planned_sessions_count: number | null }>) {
    if (r.planned_sessions_count == null) continue;
    const code = disciplineCodeById.get(r.discipline_id);
    if (!code) continue;
    const rec = plannedByMicro.get(r.microcycle_id) ?? {};
    rec[code] = r.planned_sessions_count;
    plannedByMicro.set(r.microcycle_id, rec);
  }

  // 5. fill-empty: skip microcycles that already have any distribution.
  let microIdsToFill = microIds;
  if (mode === "fill-empty") {
    const { data: existing } = await supabase
      .from("microcycle_zone_distribution")
      .select("microcycle_id")
      .in("microcycle_id", microIds);
    const haveDist = new Set((existing ?? []).map((r: { microcycle_id: string }) => r.microcycle_id));
    microIdsToFill = microIds.filter((id) => !haveDist.has(id));
    if (microIdsToFill.length === 0) {
      return { ok: true, filledMicrocycles: 0, cells: 0, planVolumeRows, tssRows };
    }
  }
  const fillSet = new Set(microIdsToFill);

  // 6. Compute the deterministic grid.
  const weeks: FotoFillWeekInput[] = microRows
    .filter((m) => fillSet.has(m.id))
    .map((m) => ({
      microcycle_id: m.id,
      microcycle_type: m.microcycle_type,
      zone_targets: zoneTargetsByMicro.get(m.id) ?? [],
      planned_sessions_by_discipline: plannedByMicro.get(m.id),
    }));
  const cells = computeZoneDistribution(weeks, { disciplines: [...disciplines] });

  // 7. Map cells → rows (resolve discipline-specific zone_id).
  const now = new Date().toISOString();
  const rows: Array<{
    microcycle_id: string;
    zone_id: number;
    discipline_id: number;
    planned_sessions_count: number;
    updated_at: string;
  }> = [];
  for (const c of cells) {
    const discId = disciplineIdByCode.get(c.discipline_code);
    if (discId == null) continue;
    const zoneId = zoneIdByCodeDisc.get(`${c.zone_code}|${discId}`);
    if (zoneId == null) continue;
    rows.push({
      microcycle_id: c.microcycle_id,
      zone_id: zoneId,
      discipline_id: discId,
      planned_sessions_count: c.sessions,
      updated_at: now,
    });
  }

  // 8. overwrite: clear the grid for the target weeks first.
  if (mode === "overwrite") {
    const { error: delErr } = await supabase
      .from("microcycle_zone_distribution")
      .delete()
      .in("microcycle_id", microIdsToFill);
    if (delErr) {
      return { ok: false, error: `No se pudo limpiar la rejilla previa: ${delErr.message}` };
    }
  }

  if (rows.length > 0) {
    const { error: insErr } = await supabase
      .from("microcycle_zone_distribution")
      .upsert(rows, { onConflict: "microcycle_id,zone_id,discipline_id" });
    if (insErr) {
      return { ok: false, error: insErr.message };
    }
  }

  return {
    ok: true,
    filledMicrocycles: microIdsToFill.length,
    cells: rows.length,
    planVolumeRows,
    tssRows,
  };
}
