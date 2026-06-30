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

import { computeTargetTss, tssGuidancePhaseCandidates } from "./target-tss";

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
    .select("id, mesocycle_id, microcycle_type, target_tss")
    .in("mesocycle_id", mesoIds);
  if (microErr) return { ok: false, error: microErr.message };
  const microRows = (micros ?? []) as Array<{
    id: string;
    mesocycle_id: string;
    microcycle_type: string | null;
    target_tss: number | null;
  }>;
  if (microRows.length === 0) return { ok: true, rows: 0 };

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
    const phaseCode = phaseCodeByMeso.get(mc.mesocycle_id) ?? null;
    const range = resolveRange(phaseCode);
    if (!range) continue;
    const value = computeTargetTss(range.min, range.max, mc.microcycle_type);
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
