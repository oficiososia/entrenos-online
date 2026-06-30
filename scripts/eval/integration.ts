/**
 * integration.ts — D4.3 MATERIALIZE/COMMIT integration harness (deterministic, no-LLM).
 *
 * WHY THIS EXISTS
 * ---------------
 * run.ts (the LLM eval) validates the proposal PAYLOAD but never calls the
 * accept/materialize RPCs. So schema-drift bugs at the app↔DB boundary — stale
 * check constraints, renamed/missing columns, FK violations — ship to production
 * undetected. That is exactly how the Z1-Z5 `microcycle_zone_targets` constraint
 * bug reached prod (fixed 2026-06-14): the eval generated macro proposals but
 * never materialized them, so the seeding INSERT that violated the constraint was
 * never exercised.
 *
 * This harness exercises the REAL write paths end-to-end:
 *   orchestrate_macro_materialize → orchestrate_meso_commit → orchestrate_micro_commit
 * with deterministic synthetic payloads (no OpenAI calls), across:
 *   - every methodology WITH zone templates (asserts Z1-Z8 incl. Z6-Z8 seeding)
 *   - methodologies WITHOUT templates (asserts materialize succeeds, 0 zone targets)
 *   - the no-methodology case
 *   - negative cases (wrong owner → Forbidden; re-accept → not-pending)
 * and asserts the materialized DB state after each RPC.
 *
 * Deterministic + free → safe to run constantly. Cleanup is ID-tracked
 * (createEvalRunContext / runCleanup): it deletes ONLY rows this run created.
 *
 * Usage:
 *   npm run eval:integration
 */

import "dotenv/config";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import {
  callMacroMaterialize,
  callMesoCommit,
  callMicroCommit,
  OrchestrateError,
} from "@/lib/orchestrator/db-helpers";
import { seedMicrocycleZoneTargets } from "@/lib/methodologies/seed-zone-targets";
import { fillFotoGridCore } from "@/lib/periodization/foto-fill-core";
import { seedPlanVolumeCore } from "@/lib/periodization/seed-plan-volume-core";
import { EVAL_FIXTURES } from "./fixtures";
import { createEvalRunContext, runCleanup, type EvalRunContext } from "./cleanup";

// ─── Constants (verified against prod DB 2026-06-14) ───────────────────────────

const ATHLETE_ID = EVAL_FIXTURES.athletes.advanced.athlete_id;
const COACH_ID = EVAL_FIXTURES.athletes.advanced.coach_id;
const WRONG_COACH_ID = "00000000-0000-0000-0000-000000000000";

// training_phases: 1=base, 2=especifico(→build), 3=pico(→peak), 4=descarga, 5=transicion
const PHASE = { base: 1, build: 2, peak: 3, deload: 4 } as const;
const PHASE_CODE_BY_ID: Record<number, string> = {
  1: "base",
  2: "especifico",
  3: "pico",
  4: "descarga",
  5: "transicion",
};

const VALID_ZONES = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"];

const RUN_NONCE = Date.now().toString(36);

interface MethodologyFixture {
  code: string;
  id: string | null;
  hasTemplates: boolean;
}

// All active methodologies. hasTemplates → materialize must seed zone targets
// (incl. Z6-Z8 — the regression). The two running-only ones have no templates.
const METHODOLOGIES: MethodologyFixture[] = [
  { code: "polarized_80_20", id: "e1b3fd6a-52bc-4507-863d-072e5ad45412", hasTemplates: true },
  { code: "threshold_sweet_spot", id: "01c5e90e-5127-4e99-b674-9caba63056cd", hasTemplates: true },
  { code: "pyramidal", id: "e1e212e6-fcfe-4010-805b-bac0d8ce5e2c", hasTemplates: true },
  { code: "friel", id: "53b69b2e-ea2c-4342-8a8c-530258d6314c", hasTemplates: true },
  { code: "block_issurin", id: "6215f96a-c967-42f2-a935-c1a01b3c10e3", hasTemplates: true },
  { code: "linear_matveyev", id: "cdfffc16-6453-4bb2-b265-72a7405f9b46", hasTemplates: true },
  { code: "daniels_vdot", id: "f77e506f-f8d2-40fc-a2a9-8a2710b44edd", hasTemplates: false },
  { code: "pfitzinger", id: "95fa05e9-6a78-4918-8eaa-2431eca65286", hasTemplates: false },
  { code: "(none)", id: null, hasTemplates: false },
];

const WEEKS_CYCLE = [24, 16, 12, 8];
const ANCHOR_MONDAY = "2026-09-07"; // a Monday well in the future

// ─── Date helpers ──────────────────────────────────────────────────────────────

function ymd(d: Date): string {
  return d.toISOString().slice(0, 10);
}
function parseIso(iso: string): Date {
  return new Date(iso + "T00:00:00.000Z");
}
function addDays(iso: string, n: number): string {
  const d = parseIso(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return ymd(d);
}
function isoMonday(iso: string): string {
  const d = parseIso(iso);
  const dow = (d.getUTCDay() + 6) % 7; // 0 = Monday
  d.setUTCDate(d.getUTCDate() - dow);
  return ymd(d);
}
function weeksInRange(startInclusive: string, endInclusive: string): string[] {
  const out: string[] = [];
  let wk = isoMonday(startInclusive);
  while (wk <= endInclusive) {
    out.push(wk);
    wk = addDays(wk, 7);
  }
  return out;
}

// ─── Macro payload builder ─────────────────────────────────────────────────────

interface MesoSpec {
  phase_id: number;
  start_date: string;
  end_date: string;
  order_index: number;
  loading_pattern: string;
}

/** Tiles [startMonday, startMonday + weeks) into 2-5 mesocycles on week boundaries. */
function buildMesocycles(startMonday: string, weeks: number): MesoSpec[] {
  const nMesos = Math.min(5, Math.max(2, Math.round(weeks / 4)));
  const base = Math.floor(weeks / nMesos);
  let remainder = weeks - base * nMesos;
  const specs: MesoSpec[] = [];
  let cursorWeek = 0;
  for (let i = 0; i < nMesos; i++) {
    const chunk = base + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder--;
    const start = addDays(startMonday, cursorWeek * 7);
    const end = addDays(startMonday, (cursorWeek + chunk) * 7 - 1); // inclusive Sunday
    const phase_id =
      i === nMesos - 1 ? PHASE.peak : i === 0 ? PHASE.base : PHASE.build;
    // Valid loading_pattern values (mesocycles_loading_pattern_check): 2+1 | 3+1 | 4+1
    const loading_pattern = (["2+1", "3+1", "4+1"] as const)[i % 3]!;
    specs.push({
      phase_id,
      start_date: start,
      end_date: end,
      order_index: i,
      loading_pattern,
    });
    cursorWeek += chunk;
  }
  return specs;
}

// ─── Report types ──────────────────────────────────────────────────────────────

interface LegResult {
  name: string;
  passed: boolean;
  detail: string;
}
interface ScenarioReport {
  id: string;
  legs: LegResult[];
}

function msg(err: unknown): string {
  if (err instanceof OrchestrateError)
    return `OrchestrateError(${err.httpStatus}, ${err.code}): ${err.detail ?? ""}`;
  return err instanceof Error ? err.message : String(err);
}

// ─── Setup ─────────────────────────────────────────────────────────────────────

function buildSupabaseClient(): SupabaseClient<Database> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL and/or SUPABASE_SERVICE_ROLE_KEY. " +
        "Run via `npm run eval:integration` (loads .env.local).",
    );
  }
  return createClient<Database>(url, serviceKey, {
    auth: { persistSession: false },
  });
}

// ─── DB helpers ────────────────────────────────────────────────────────────────

async function insertPeriodization(
  supabase: SupabaseClient<Database>,
  ctx: EvalRunContext,
  name: string,
  startDate: string,
  endDate: string,
  methodologyId: string | null,
): Promise<string> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sb = supabase as any;
  const { data, error } = await sb
    .from("periodizations")
    .insert({
      athlete_id: ATHLETE_ID,
      name,
      start_date: startDate,
      end_date: endDate,
      methodology_id: methodologyId,
    })
    .select("id")
    .single();
  if (error || !data) throw new Error(`periodization insert: ${error?.message ?? "no row"}`);
  ctx.periodization_ids.add(data.id);
  return data.id;
}

async function insertMacroProposal(
  supabase: SupabaseClient<Database>,
  ctx: EvalRunContext,
  periodizationId: string,
  mesos: MesoSpec[],
): Promise<string> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sb = supabase as any;
  const { data, error } = await sb
    .from("ai_plan_proposals")
    .insert({
      athlete_id: ATHLETE_ID,
      periodization_id: periodizationId,
      input_snapshot: { mode: "macro", periodization_id: periodizationId },
      proposed_assignments: { mesocycles: mesos },
      ai_model: "eval-integration",
      score_breakdown: {},
      quality_score: 91,
      coach_decision: "pending",
    })
    .select("id")
    .single();
  if (error || !data) throw new Error(`proposal insert: ${error?.message ?? "no row"}`);
  ctx.proposal_ids.add(data.id);
  return data.id;
}

interface MaterializedState {
  mesos: string[];
  micros: string[];
  zoneTargets: number;
  z6z8: number;
  badZones: string[];
  accepted: boolean;
}

async function fetchMaterializedState(
  supabase: SupabaseClient<Database>,
  periodizationId: string,
  proposalId: string,
): Promise<MaterializedState> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sb = supabase as any;
  const { data: mesoRows } = await sb
    .from("mesocycles")
    .select("id")
    .eq("periodization_id", periodizationId);
  const mesos = (mesoRows ?? []).map((r: { id: string }) => r.id);

  let micros: string[] = [];
  if (mesos.length > 0) {
    const { data: micRows } = await sb
      .from("microcycles")
      .select("id")
      .in("mesocycle_id", mesos);
    micros = (micRows ?? []).map((r: { id: string }) => r.id);
  }

  let zoneTargets = 0;
  let z6z8 = 0;
  const badZones: string[] = [];
  if (micros.length > 0) {
    const { data: ztRows } = await sb
      .from("microcycle_zone_targets")
      .select("zone_code")
      .in("microcycle_id", micros);
    for (const r of (ztRows ?? []) as Array<{ zone_code: string }>) {
      zoneTargets++;
      if (r.zone_code === "Z6" || r.zone_code === "Z7" || r.zone_code === "Z8") z6z8++;
      if (!VALID_ZONES.includes(r.zone_code)) badZones.push(r.zone_code);
    }
  }

  const { data: prop } = await sb
    .from("ai_plan_proposals")
    .select("coach_decision")
    .eq("id", proposalId)
    .maybeSingle();

  return {
    mesos,
    micros,
    zoneTargets,
    z6z8,
    badZones,
    accepted: prop?.coach_decision === "accepted",
  };
}

// ─── Lifecycle runner ──────────────────────────────────────────────────────────

async function runLifecycle(
  supabase: SupabaseClient<Database>,
  ctx: EvalRunContext,
  methodology: MethodologyFixture,
  weeks: number,
): Promise<ScenarioReport> {
  const id = `${methodology.code}-${weeks}w`;
  const legs: LegResult[] = [];

  const startMonday = isoMonday(ANCHOR_MONDAY);
  const mesos = buildMesocycles(startMonday, weeks);
  const perioStart = mesos[0]!.start_date;
  const perioEnd = mesos[mesos.length - 1]!.end_date;

  // ── Setup ──
  let periodizationId: string;
  let proposalId: string;
  try {
    periodizationId = await insertPeriodization(
      supabase,
      ctx,
      `EVAL-INT-${id}-${RUN_NONCE}`,
      perioStart,
      perioEnd,
      methodology.id,
    );
    proposalId = await insertMacroProposal(supabase, ctx, periodizationId, mesos);
  } catch (err) {
    legs.push({ name: "setup", passed: false, detail: msg(err) });
    return { id, legs };
  }

  // ── Leg 1: macro materialize ──
  let firstMesoId: string | null = null;
  try {
    await callMacroMaterialize(supabase, {
      p_proposal_id: proposalId,
      p_coach_id: COACH_ID,
    });

    const st = await fetchMaterializedState(supabase, periodizationId, proposalId);
    st.mesos.forEach((m) => ctx.mesocycle_ids.add(m));
    st.micros.forEach((m) => ctx.microcycle_ids.add(m));

    const f: string[] = [];
    if (st.mesos.length !== mesos.length)
      f.push(`meso count ${st.mesos.length} != ${mesos.length}`);
    if (st.micros.length !== weeks)
      f.push(`micro count ${st.micros.length} != ${weeks} weeks`);
    if (st.badZones.length > 0)
      f.push(`INVALID zone_codes: [${[...new Set(st.badZones)].join(", ")}]`);
    if (!st.accepted) f.push(`proposal not marked accepted`);
    if (methodology.hasTemplates) {
      if (st.zoneTargets === 0) f.push(`expected zone targets seeded, got 0`);
      if (st.z6z8 === 0) f.push(`REGRESSION: expected Z6-Z8 seeded, got 0`);
    } else if (st.zoneTargets !== 0) {
      f.push(`expected 0 zone targets (no templates), got ${st.zoneTargets}`);
    }

    legs.push({
      name: "macro_materialize",
      passed: f.length === 0,
      detail:
        f.length > 0
          ? f.join("; ")
          : `mesos=${st.mesos.length} micros=${st.micros.length} zones=${st.zoneTargets} (Z6-8=${st.z6z8})`,
    });
  } catch (err) {
    legs.push({ name: "macro_materialize", passed: false, detail: `RPC threw: ${msg(err)}` });
    return { id, legs }; // no structure → cannot run meso/micro legs
  }

  // ── Leg 2: meso commit (replace microcycles of the first mesocycle) ──
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sb = supabase as any;
    const { data: mesoRows } = await sb
      .from("mesocycles")
      .select("id, start_date, end_date")
      .eq("periodization_id", periodizationId)
      .order("order_index", { ascending: true })
      .limit(1);
    const meso = mesoRows?.[0] as { id: string; start_date: string; end_date: string } | undefined;
    if (!meso) throw new Error("no mesocycle to commit");
    firstMesoId = meso.id;

    const wks = weeksInRange(meso.start_date, meso.end_date);
    const slots = wks.map((w, i) => ({
      week_start: w,
      microcycle_type: (i + 1) % 4 === 0 ? "REC" : "CARGA",
      target_tss: (i + 1) % 4 === 0 ? 200 : 420,
      notes: null,
    }));

    const res = await callMesoCommit(supabase, {
      p_coach_id: COACH_ID,
      p_mesocycle_id: meso.id,
      p_microcycles: slots,
    });
    res.microcycle_ids.forEach((mid) => ctx.microcycle_ids.add(mid));

    const { count } = await sb
      .from("microcycles")
      .select("id", { count: "exact", head: true })
      .eq("mesocycle_id", meso.id);

    const f: string[] = [];
    if (res.microcycle_ids.length !== slots.length)
      f.push(`committed ${res.microcycle_ids.length} != ${slots.length} slots`);
    if (count !== slots.length) f.push(`DB microcycles ${count} != ${slots.length}`);

    legs.push({
      name: "meso_commit",
      passed: f.length === 0,
      detail: f.length > 0 ? f.join("; ") : `microcycles=${res.microcycle_ids.length}`,
    });
  } catch (err) {
    legs.push({ name: "meso_commit", passed: false, detail: `RPC threw: ${msg(err)}` });
  }

  // ── Leg 3: micro commit (assign sessions into a fresh microcycle) ──
  try {
    if (!firstMesoId) throw new Error("no mesocycle for micro leg");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sb = supabase as any;
    const { data: micRows } = await sb
      .from("microcycles")
      .select("id, week_start")
      .eq("mesocycle_id", firstMesoId)
      .order("week_start", { ascending: true })
      .limit(1);
    const mic = micRows?.[0] as { id: string; week_start: string } | undefined;
    if (!mic) throw new Error("no microcycle for micro leg");

    const assignments = [0, 2, 4].map((off, i) => ({
      scheduled_date: addDays(mic.week_start, off),
      workout_id: (i % 10) + 1,
      planned_tss: [80, 100, 60][i]!,
    }));

    const res = await callMicroCommit(supabase, {
      p_coach_id: COACH_ID,
      p_microcycle_id: mic.id,
      p_assignments: assignments,
    });
    res.assignment_ids.forEach((aid) => ctx.assignment_ids.add(aid));

    const { count } = await sb
      .from("workout_assignments")
      .select("id", { count: "exact", head: true })
      .eq("microcycle_id", mic.id);

    const f: string[] = [];
    if (res.assignment_ids.length !== assignments.length)
      f.push(`committed ${res.assignment_ids.length} != ${assignments.length}`);
    if (count !== assignments.length) f.push(`DB assignments ${count} != ${assignments.length}`);

    legs.push({
      name: "micro_commit",
      passed: f.length === 0,
      detail: f.length > 0 ? f.join("; ") : `assignments=${res.assignment_ids.length}`,
    });
  } catch (err) {
    legs.push({ name: "micro_commit", passed: false, detail: `RPC threw: ${msg(err)}` });
  }

  return { id, legs };
}

// ─── Negative tests ────────────────────────────────────────────────────────────

async function runNegativeTests(
  supabase: SupabaseClient<Database>,
  ctx: EvalRunContext,
): Promise<ScenarioReport> {
  const legs: LegResult[] = [];
  const startMonday = isoMonday(ANCHOR_MONDAY);
  const mesos = buildMesocycles(startMonday, 8);
  const perioStart = mesos[0]!.start_date;
  const perioEnd = mesos[mesos.length - 1]!.end_date;

  let periodizationId: string;
  let proposalId: string;
  try {
    periodizationId = await insertPeriodization(
      supabase,
      ctx,
      `EVAL-INT-NEG-${RUN_NONCE}`,
      perioStart,
      perioEnd,
      METHODOLOGIES[0]!.id,
    );
    proposalId = await insertMacroProposal(supabase, ctx, periodizationId, mesos);
  } catch (err) {
    legs.push({ name: "neg_setup", passed: false, detail: msg(err) });
    return { id: "negatives", legs };
  }

  // Test A: wrong owner → Forbidden (proposal stays pending)
  try {
    await callMacroMaterialize(supabase, {
      p_proposal_id: proposalId,
      p_coach_id: WRONG_COACH_ID,
    });
    legs.push({ name: "neg_wrong_owner", passed: false, detail: "expected Forbidden, RPC succeeded" });
  } catch (err) {
    const ok = err instanceof OrchestrateError && err.code === "Forbidden";
    legs.push({
      name: "neg_wrong_owner",
      passed: ok,
      detail: ok ? "Forbidden as expected" : `wrong error: ${msg(err)}`,
    });
  }

  // Test B: correct owner materializes once (must succeed)...
  try {
    await callMacroMaterialize(supabase, { p_proposal_id: proposalId, p_coach_id: COACH_ID });
    // track created mesos/micros for cleanup
    const st = await fetchMaterializedState(supabase, periodizationId, proposalId);
    st.mesos.forEach((m) => ctx.mesocycle_ids.add(m));
    st.micros.forEach((m) => ctx.microcycle_ids.add(m));
  } catch (err) {
    legs.push({ name: "neg_double_accept", passed: false, detail: `first materialize failed: ${msg(err)}` });
    return { id: "negatives", legs };
  }

  // ...then a second accept must be rejected ("proposal is not pending").
  try {
    await callMacroMaterialize(supabase, { p_proposal_id: proposalId, p_coach_id: COACH_ID });
    legs.push({
      name: "neg_double_accept",
      passed: false,
      detail: "expected 'not pending' error, RPC succeeded twice",
    });
  } catch (err) {
    const ok = /pending/i.test(msg(err));
    legs.push({
      name: "neg_double_accept",
      passed: ok,
      detail: ok ? "rejected re-accept as expected" : `unexpected: ${msg(err)}`,
    });
  }

  return { id: "negatives", legs };
}

// ─── Dialog path: zone seeding (createPeriodization) ────────────────────────────
//
// Exercises the SAME seedMicrocycleZoneTargets helper that createPeriodization
// (the dialog) uses. Builds a periodization + mesocycles + microcycles the way
// the dialog does, then seeds zone targets and asserts they land (incl. Z6-Z8
// for methodologies with templates). This is the regression guard for the two
// silent dialog bugs: the bogus `source` column and the Z1-Z5 constraint.

async function runDialogSeedScenario(
  supabase: SupabaseClient<Database>,
  ctx: EvalRunContext,
  methodology: MethodologyFixture,
): Promise<ScenarioReport> {
  const id = `dialog-seed-${methodology.code}`;
  const legs: LegResult[] = [];
  if (!methodology.id) {
    legs.push({ name: "dialog_zone_seed", passed: false, detail: "scenario requires a methodology id" });
    return { id, legs };
  }

  const startMonday = isoMonday(ANCHOR_MONDAY);
  const mesos = buildMesocycles(startMonday, 9);
  const perioStart = mesos[0]!.start_date;
  const perioEnd = mesos[mesos.length - 1]!.end_date;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sb = supabase as any;
  const micros: Array<{ id: string; mesocycle_id: string }> = [];
  const mesoIdToPhaseCode = new Map<string, string>();

  try {
    const periodizationId = await insertPeriodization(
      supabase,
      ctx,
      `EVAL-INT-DLG-${methodology.code}-${RUN_NONCE}`,
      perioStart,
      perioEnd,
      methodology.id,
    );

    // Insert mesocycles + microcycles directly, mirroring createPeriodization.
    for (const m of mesos) {
      const { data: meso, error: me } = await sb
        .from("mesocycles")
        .insert({
          periodization_id: periodizationId,
          phase_id: m.phase_id,
          start_date: m.start_date,
          end_date: m.end_date,
          order_index: m.order_index,
          loading_pattern: m.loading_pattern,
        })
        .select("id")
        .single();
      if (me || !meso) throw new Error(`meso insert: ${me?.message ?? "no row"}`);
      ctx.mesocycle_ids.add(meso.id);
      mesoIdToPhaseCode.set(meso.id, PHASE_CODE_BY_ID[m.phase_id] ?? "base");

      for (const w of weeksInRange(m.start_date, m.end_date)) {
        const { data: mic, error: mie } = await sb
          .from("microcycles")
          .insert({ mesocycle_id: meso.id, week_start: w, intensity_target: null })
          .select("id")
          .single();
        if (mie || !mic) throw new Error(`micro insert: ${mie?.message ?? "no row"}`);
        ctx.microcycle_ids.add(mic.id);
        micros.push({ id: mic.id, mesocycle_id: meso.id });
      }
    }
  } catch (err) {
    legs.push({ name: "dialog_structure", passed: false, detail: msg(err) });
    return { id, legs };
  }

  // Seed via the SHARED helper (the exact code createPeriodization runs).
  try {
    const seed = await seedMicrocycleZoneTargets(
      supabase,
      methodology.id,
      micros,
      mesoIdToPhaseCode,
    );
    const { data: ztRows } = await sb
      .from("microcycle_zone_targets")
      .select("zone_code")
      .in("microcycle_id", micros.map((m) => m.id));
    const zt = (ztRows ?? []) as Array<{ zone_code: string }>;
    const z6z8 = zt.filter((r) => r.zone_code === "Z6" || r.zone_code === "Z7" || r.zone_code === "Z8").length;
    const bad = zt.filter((r) => !VALID_ZONES.includes(r.zone_code)).map((r) => r.zone_code);

    const f: string[] = [];
    if (seed.error) f.push(`seed error: ${seed.error}`);
    if (bad.length > 0) f.push(`INVALID zone_codes: [${[...new Set(bad)].join(", ")}]`);
    if (methodology.hasTemplates) {
      if (seed.inserted === 0) f.push("expected zone targets seeded, got 0");
      if (z6z8 === 0) f.push("REGRESSION: expected Z6-Z8 from dialog seed, got 0");
    } else if (seed.inserted !== 0) {
      f.push(`expected 0 (no templates), got ${seed.inserted}`);
    }

    legs.push({
      name: "dialog_zone_seed",
      passed: f.length === 0,
      detail: f.length > 0 ? f.join("; ") : `inserted=${seed.inserted} (Z6-8=${z6z8})`,
    });
  } catch (err) {
    legs.push({ name: "dialog_zone_seed", passed: false, detail: msg(err) });
  }

  return { id, legs };
}

// ─── Foto fill: deterministic zone × discipline grid ────────────────────────────
//
// Materializes a real macro (weeks + zone targets), then runs the REAL
// fillFotoGridCore (the exact code the "Rellenar foto" button calls) and asserts
// the grid lands in microcycle_zone_distribution, incl. Z6-Z8, only endurance
// disciplines, and row count matching what the core reported.

async function runFotoFillScenario(
  supabase: SupabaseClient<Database>,
  ctx: EvalRunContext,
  methodology: MethodologyFixture,
): Promise<ScenarioReport> {
  const id = `foto-fill-${methodology.code}`;
  const legs: LegResult[] = [];
  if (!methodology.id) {
    legs.push({ name: "foto_fill", passed: false, detail: "scenario requires a methodology id" });
    return { id, legs };
  }

  const startMonday = isoMonday(ANCHOR_MONDAY);
  const mesos = buildMesocycles(startMonday, 12);
  const perioStart = mesos[0]!.start_date;
  const perioEnd = mesos[mesos.length - 1]!.end_date;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sb = supabase as any;
  let periodizationId: string;
  try {
    periodizationId = await insertPeriodization(
      supabase,
      ctx,
      `EVAL-INT-FOTO-${methodology.code}-${RUN_NONCE}`,
      perioStart,
      perioEnd,
      methodology.id,
    );
    const proposalId = await insertMacroProposal(supabase, ctx, periodizationId, mesos);
    await callMacroMaterialize(supabase, { p_proposal_id: proposalId, p_coach_id: COACH_ID });
    const st = await fetchMaterializedState(supabase, periodizationId, proposalId);
    st.mesos.forEach((m) => ctx.mesocycle_ids.add(m));
    st.micros.forEach((m) => ctx.microcycle_ids.add(m));
    if (st.micros.length === 0) throw new Error("no microcycles materialized");
  } catch (err) {
    legs.push({ name: "foto_setup", passed: false, detail: msg(err) });
    return { id, legs };
  }

  try {
    const res = await fillFotoGridCore(supabase, periodizationId, "overwrite", COACH_ID);

    // Read back the distribution and map ids → codes for assertions.
    const { data: zonesRows } = await sb.from("zones").select("id, code");
    const zoneCodeById = new Map<number, string>(
      (zonesRows ?? []).map((z: { id: number; code: string }) => [z.id, z.code]),
    );
    const { data: discRows } = await sb.from("disciplines").select("id, code");
    const discCodeById = new Map<number, string>(
      (discRows ?? []).map((d: { id: number; code: string }) => [d.id, d.code]),
    );
    const { data: mesoRows } = await sb
      .from("mesocycles")
      .select("id")
      .eq("periodization_id", periodizationId);
    const mesoIds = (mesoRows ?? []).map((r: { id: string }) => r.id);
    const { data: micRows } = await sb.from("microcycles").select("id").in("mesocycle_id", mesoIds);
    const micIds = (micRows ?? []).map((r: { id: string }) => r.id);
    const { data: dist } = await sb
      .from("microcycle_zone_distribution")
      .select("zone_id, discipline_id, planned_sessions_count")
      .in("microcycle_id", micIds);
    const distRows = (dist ?? []) as Array<{ zone_id: number; discipline_id: number; planned_sessions_count: number }>;

    const z6z8 = distRows.filter((r) => ["Z6", "Z7", "Z8"].includes(zoneCodeById.get(r.zone_id) ?? "")).length;
    const badDisc = distRows.filter(
      (r) => !["natacion", "ciclismo", "carrera"].includes(discCodeById.get(r.discipline_id) ?? ""),
    );
    const negatives = distRows.filter((r) => !(r.planned_sessions_count > 0));

    // HOURS dimension: "Rellenar foto" must ALSO seed microcycle_plan_volume so
    // HORAS PLANEADAS appear. Read it back and assert it lands with positive
    // durations that VARY by phase (base < build per PHASE_VOLUME_FACTOR).
    const { data: pv } = await sb
      .from("microcycle_plan_volume")
      .select("microcycle_id, discipline_id, planned_duration_s, planned_sessions_count")
      .in("microcycle_id", micIds);
    const pvRows = (pv ?? []) as Array<{
      microcycle_id: string;
      discipline_id: number;
      planned_duration_s: number | null;
      planned_sessions_count: number | null;
    }>;
    // Map microcycle → phase code (via mesocycle).
    const { data: micPhaseRows } = await sb
      .from("microcycles")
      .select("id, mesocycles!inner ( phase_id )")
      .in("mesocycle_id", mesoIds);
    const phaseByMicro = new Map<string, string>();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const r of (micPhaseRows ?? []) as any[]) {
      const phaseId = r.mesocycles?.phase_id as number | undefined;
      if (phaseId != null) phaseByMicro.set(r.id, PHASE_CODE_BY_ID[phaseId] ?? "base");
    }
    const hoursByMicro = new Map<string, number>();
    for (const r of pvRows) {
      hoursByMicro.set(
        r.microcycle_id,
        (hoursByMicro.get(r.microcycle_id) ?? 0) + (r.planned_duration_s ?? 0),
      );
    }
    const baseHours: number[] = [];
    const buildHours: number[] = [];
    for (const [mc, secs] of hoursByMicro.entries()) {
      const ph = phaseByMicro.get(mc);
      if (ph === "base") baseHours.push(secs / 3600);
      else if (ph === "especifico" || ph === "build") buildHours.push(secs / 3600);
    }
    const avg = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
    const noDuration = pvRows.filter(
      (r) => !(typeof r.planned_duration_s === "number" && r.planned_duration_s > 0),
    );

    // PLANNED TSS dimension: "Rellenar foto" must ALSO seed microcycles.target_tss
    // (the "TSS PLANEADO" row) from the methodology's per-phase TSS range. Read it
    // back and assert positive integer values land on the materialized weeks.
    const { data: tssMicros } = await sb
      .from("microcycles")
      .select("id, target_tss")
      .in("id", micIds);
    const tssRowsDb = (tssMicros ?? []) as Array<{ id: string; target_tss: number | null }>;
    const withTss = tssRowsDb.filter((r) => typeof r.target_tss === "number" && r.target_tss > 0);

    const f: string[] = [];
    if (!res.ok) f.push(`fill failed: ${res.error}`);
    else {
      if (res.filledMicrocycles === 0) f.push("filled 0 microcycles");
      if (res.cells === 0) f.push("0 cells reported");
      if (res.cells !== distRows.length) f.push(`DB rows ${distRows.length} != reported ${res.cells}`);
      if (res.planVolumeRows === 0) f.push("0 plan_volume rows reported by foto-fill");
      if (res.tssRows === 0) f.push("0 target_tss rows reported by foto-fill");
    }
    // TSS assertions: the methodology has a per-phase range, so every week gets one.
    if (withTss.length === 0) f.push("TSS PLANEADO: 0 microcycles got target_tss");
    if (withTss.length !== tssRowsDb.length) {
      f.push(`TSS PLANEADO: ${tssRowsDb.length - withTss.length} microcycles missing target_tss`);
    }
    if (distRows.length === 0) f.push("DB: 0 distribution rows");
    if (z6z8 === 0) f.push("REGRESSION: no Z6-Z8 in distribution");
    if (badDisc.length > 0) f.push("invalid discipline in distribution");
    if (negatives.length > 0) f.push("non-positive session counts");
    // HOURS assertions: the engine must be connected.
    if (pvRows.length === 0) f.push("HORAS: foto-fill seeded 0 plan_volume rows");
    if (noDuration.length > 0) f.push(`HORAS: ${noDuration.length} rows missing planned_duration_s`);
    if (baseHours.length > 0 && buildHours.length > 0 && !(avg(baseHours) < avg(buildHours))) {
      f.push(`HORAS: base (${avg(baseHours).toFixed(1)}h) not < build (${avg(buildHours).toFixed(1)}h) — phase variation broken`);
    }

    legs.push({
      name: "foto_fill",
      passed: f.length === 0,
      detail:
        f.length > 0
          ? f.join("; ")
          : `cells=${res.ok ? res.cells : 0} rows=${distRows.length} (Z6-8=${z6z8}) pvRows=${pvRows.length} tss=${withTss.length}/${tssRowsDb.length} baseH=${avg(baseHours).toFixed(1)} buildH=${avg(buildHours).toFixed(1)}`,
    });
  } catch (err) {
    legs.push({ name: "foto_fill", passed: false, detail: msg(err) });
  }

  return { id, legs };
}

// ─── Plan-volume seeding: deterministic sessions/discipline at macro accept ─────
//
// Materializes a real macro, then runs the REAL seedPlanVolumeCore (the code the
// macro-accept flow calls) and asserts microcycle_plan_volume fills with sane
// per-discipline session counts (positive integers, swim ≥ 3 in load weeks).

async function runPlanVolumeSeedScenario(
  supabase: SupabaseClient<Database>,
  ctx: EvalRunContext,
  methodology: MethodologyFixture,
): Promise<ScenarioReport> {
  const id = `plan-volume-${methodology.code}`;
  const legs: LegResult[] = [];

  const startMonday = isoMonday(ANCHOR_MONDAY);
  const mesos = buildMesocycles(startMonday, 12);
  const perioStart = mesos[0]!.start_date;
  const perioEnd = mesos[mesos.length - 1]!.end_date;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sb = supabase as any;
  let periodizationId: string;
  try {
    periodizationId = await insertPeriodization(
      supabase,
      ctx,
      `EVAL-INT-PV-${methodology.code}-${RUN_NONCE}`,
      perioStart,
      perioEnd,
      methodology.id,
    );
    const proposalId = await insertMacroProposal(supabase, ctx, periodizationId, mesos);
    await callMacroMaterialize(supabase, { p_proposal_id: proposalId, p_coach_id: COACH_ID });
    const st = await fetchMaterializedState(supabase, periodizationId, proposalId);
    st.mesos.forEach((m) => ctx.mesocycle_ids.add(m));
    st.micros.forEach((m) => ctx.microcycle_ids.add(m));
    if (st.micros.length === 0) throw new Error("no microcycles materialized");
  } catch (err) {
    legs.push({ name: "pv_setup", passed: false, detail: msg(err) });
    return { id, legs };
  }

  try {
    const res = await seedPlanVolumeCore(supabase, periodizationId, COACH_ID);

    const { data: discRows } = await sb.from("disciplines").select("id, code");
    const discCodeById = new Map<number, string>(
      (discRows ?? []).map((d: { id: number; code: string }) => [d.id, d.code]),
    );
    const { data: mesoRows } = await sb
      .from("mesocycles")
      .select("id")
      .eq("periodization_id", periodizationId);
    const mesoIds = (mesoRows ?? []).map((r: { id: string }) => r.id);
    const { data: micRows } = await sb.from("microcycles").select("id").in("mesocycle_id", mesoIds);
    const micIds = (micRows ?? []).map((r: { id: string }) => r.id);
    const { data: pv } = await sb
      .from("microcycle_plan_volume")
      .select("microcycle_id, discipline_id, planned_sessions_count, planned_duration_s")
      .in("microcycle_id", micIds);
    const pvRows = (pv ?? []) as Array<{
      microcycle_id: string;
      discipline_id: number;
      planned_sessions_count: number;
      planned_duration_s: number | null;
    }>;

    const badDisc = pvRows.filter(
      (r) => !["natacion", "ciclismo", "carrera"].includes(discCodeById.get(r.discipline_id) ?? ""),
    );
    const nonPositive = pvRows.filter((r) => !(r.planned_sessions_count > 0));
    const swimMax = Math.max(
      0,
      ...pvRows
        .filter((r) => discCodeById.get(r.discipline_id) === "natacion")
        .map((r) => r.planned_sessions_count),
    );

    // Hours dimension: every seeded row must carry a positive planned_duration_s,
    // and the weekly total (per microcycle) must be physically sane.
    const noDuration = pvRows.filter(
      (r) => !(typeof r.planned_duration_s === "number" && r.planned_duration_s > 0),
    );
    const hoursByMicro = new Map<string, number>();
    for (const r of pvRows) {
      hoursByMicro.set(
        r.microcycle_id,
        (hoursByMicro.get(r.microcycle_id) ?? 0) + (r.planned_duration_s ?? 0),
      );
    }
    const maxWeeklyHours = Math.max(0, ...[...hoursByMicro.values()].map((s) => s / 3600));

    const f: string[] = [];
    if (!res.ok) f.push(`seed failed: ${res.error}`);
    else if (res.seededMicrocycles === 0) f.push("seeded 0 microcycles");
    if (pvRows.length === 0) f.push("DB: 0 plan_volume rows");
    if (badDisc.length > 0) f.push("invalid discipline");
    if (nonPositive.length > 0) f.push("non-positive session counts");
    if (swimMax < 3) f.push(`swim never reaches 3 (max ${swimMax}) — frequency rule broken`);
    if (noDuration.length > 0)
      f.push(`${noDuration.length} rows missing planned_duration_s (hours budget not seeded)`);
    if (!(maxWeeklyHours > 0)) f.push("weekly hours budget is 0");
    if (maxWeeklyHours > 30) f.push(`weekly hours implausibly high (${maxWeeklyHours.toFixed(1)}h)`);

    legs.push({
      name: "plan_volume_seed",
      passed: f.length === 0,
      detail:
        f.length > 0
          ? f.join("; ")
          : `rows=${pvRows.length} micros=${res.ok ? res.seededMicrocycles : 0} swimMax=${swimMax} maxWeekH=${maxWeeklyHours.toFixed(1)}`,
    });
  } catch (err) {
    legs.push({ name: "plan_volume_seed", passed: false, detail: msg(err) });
  }

  return { id, legs };
}

// ─── Output ────────────────────────────────────────────────────────────────────

function printReport(r: ScenarioReport): void {
  for (const l of r.legs) {
    const icon = l.passed ? "✓" : "✗";
    console.log(`  ${icon} ${r.id} :: ${l.name} — ${l.detail}`);
  }
}

// ─── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  console.log("=== D4.3 Integration Harness (materialize/commit, deterministic) ===");
  console.log(`Run nonce: ${RUN_NONCE}\n`);

  const supabase = buildSupabaseClient();
  const ctx = createEvalRunContext();
  const reports: ScenarioReport[] = [];
  const start = Date.now();

  for (let i = 0; i < METHODOLOGIES.length; i++) {
    const m = METHODOLOGIES[i]!;
    const weeks = WEEKS_CYCLE[i % WEEKS_CYCLE.length]!;
    console.log(`\n[scenario] ${m.code} (${weeks}w, templates=${m.hasTemplates})`);
    const report = await runLifecycle(supabase, ctx, m, weeks);
    printReport(report);
    reports.push(report);
  }

  console.log(`\n[scenario] negative tests`);
  const neg = await runNegativeTests(supabase, ctx);
  printReport(neg);
  reports.push(neg);

  // ── Dialog path: zone seeding (createPeriodization) ──
  // One methodology with templates, one without — same helper the dialog uses.
  const dialogMethodologies = [
    METHODOLOGIES.find((m) => m.hasTemplates)!,
    METHODOLOGIES.find((m) => !m.hasTemplates && m.id !== null)!,
  ];
  for (const m of dialogMethodologies) {
    console.log(`\n[scenario] dialog zone-seeding — ${m.code}`);
    const report = await runDialogSeedScenario(supabase, ctx, m);
    printReport(report);
    reports.push(report);
  }

  // ── Foto fill: deterministic zone × discipline grid (the "Rellenar foto" path) ──
  {
    const m = METHODOLOGIES.find((x) => x.hasTemplates)!;
    console.log(`\n[scenario] foto fill — ${m.code}`);
    const report = await runFotoFillScenario(supabase, ctx, m);
    printReport(report);
    reports.push(report);
  }

  // ── Plan-volume seeding: deterministic sessions/discipline at macro accept ──
  {
    const m = METHODOLOGIES.find((x) => x.hasTemplates)!;
    console.log(`\n[scenario] plan-volume seed — ${m.code}`);
    const report = await runPlanVolumeSeedScenario(supabase, ctx, m);
    printReport(report);
    reports.push(report);
  }

  // ── Cleanup (ID-tracked) ──
  console.log("\n[cleanup] removing tracked artifacts...");
  const cleanup = await runCleanup(supabase, ctx);
  console.log(
    `[cleanup] periodizations=${cleanup.periodizations_deleted} mesocycles=${cleanup.mesocycles_deleted} ` +
      `microcycles=${cleanup.microcycles_deleted} assignments=${cleanup.assignments_deleted} ` +
      `proposals=${cleanup.proposals_deleted}`,
  );
  if (cleanup.errors.length > 0) console.error("[cleanup] ERRORS:", cleanup.errors);
  if (cleanup.skipped_unknown_ids.length > 0)
    console.warn("[cleanup] skipped untracked ids:", cleanup.skipped_unknown_ids);

  // ── Summary ──
  const allLegs = reports.flatMap((r) => r.legs);
  const passed = allLegs.filter((l) => l.passed).length;
  const failed = allLegs.length - passed;

  console.log(`\n=== Summary: ${passed}/${allLegs.length} legs passed (${failed} failed) in ${((Date.now() - start) / 1000).toFixed(1)}s ===`);
  if (failed > 0) {
    console.log("\nFAILURES:");
    for (const r of reports) {
      for (const l of r.legs) {
        if (!l.passed) console.log(`  ✗ ${r.id} :: ${l.name} — ${l.detail}`);
      }
    }
    process.exitCode = 1;
  } else {
    console.log("All materialize/commit paths green ✅");
  }
}

main().catch((err) => {
  console.error("Fatal integration error:", err);
  process.exit(1);
});
