/**
 * cleanup-demo-account.ts — Remove ONLY test garbage polluting the demo account.
 *
 * Two categories, each with a CONSERVATIVE, explicit criterion:
 *
 *   1. Test periodization plans (the plan-quality / macro-quality battery leftovers)
 *      over the REAL athlete. Matched by NAME PATTERN only (see TEST_NAME_PATTERNS).
 *      Plans whose name is "normal" but whose dates fall in synthetic years
 *      (2029/2030) are NOT auto-deleted — they are reported separately as SUSPECT
 *      so a human can decide. Better to leave a doubtful row than delete a real one.
 *
 *   2. Empty conversations: ai_conversations threads with ZERO ai_messages.
 *      Identified by message count == 0, NOT by title.
 *
 * Usage (DRY-RUN, default — reads only, deletes nothing):
 *   npx --yes @dotenvx/dotenvx run -f .env.local -- \
 *     npx tsx --tsconfig scripts/eval/tsconfig.json scripts/cleanup-demo-account.ts
 *
 * Apply (ACTUALLY deletes — run only after reviewing the dry-run):
 *   npx --yes @dotenvx/dotenvx run -f .env.local -- \
 *     npx tsx --tsconfig scripts/eval/tsconfig.json scripts/cleanup-demo-account.ts --apply
 *
 * Deletion is explicit child-first (does NOT rely on ON DELETE CASCADE), and the
 * script is idempotent: re-running finds fewer/zero rows and deletes what remains.
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

// ─── Config ─────────────────────────────────────────────────────────────────

const APPLY = process.argv.includes("--apply");

/**
 * Optional guard: exclude empty conversations created within the last N days from
 * deletion (a just-opened thread has 0 messages too). Default 0 = delete all empty
 * threads regardless of age, which matches the "0 messages" criterion literally.
 * Example: --keep-recent-days=3
 */
const KEEP_RECENT_DAYS = (() => {
  const arg = process.argv.find((a) => a.startsWith("--keep-recent-days="));
  return arg ? Math.max(0, Number(arg.split("=")[1]) || 0) : 0;
})();

/**
 * Test-plan NAME patterns. A periodization is a deletion candidate ONLY if its
 * name matches one of these (case-insensitive prefix / substring). These are the
 * literal prefixes emitted by the eval batteries; see scripts/eval/*battery*.ts.
 */
const TEST_NAME_PATTERNS: RegExp[] = [
  /^EVAL-PQ-BAT/i, // plan-quality-battery
  /^EVAL-MQ-BAT/i, // macro-quality-battery (guessed sibling; verified at runtime)
  /^EVAL-/i, // any eval-harness plan (run.ts / fixtures prefix "EVAL-")
  /plan-quality-battery/i,
  /macro-quality-battery/i,
];

/** Synthetic years that flag a plan as SUSPECT (reported, NOT auto-deleted). */
const SYNTHETIC_YEARS = ["2029", "2030"];

// ─── Client ─────────────────────────────────────────────────────────────────

function buildClient(): SupabaseClient<Database> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL and/or SUPABASE_SERVICE_ROLE_KEY. " +
        "Run via: npx @dotenvx/dotenvx run -f .env.local -- ...",
    );
  }
  return createClient<Database>(url, key, { auth: { persistSession: false } });
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function chunk<T>(arr: T[], size = 200): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/** Fetch ALL rows for a select, paginating past the 1000-row cap. */
async function fetchAll<T>(
  build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>,
): Promise<T[]> {
  const page = 1000;
  let from = 0;
  const all: T[] = [];
  for (;;) {
    const { data, error } = await build(from, from + page - 1);
    if (error) throw new Error(error.message);
    const rows = data ?? [];
    all.push(...rows);
    if (rows.length < page) break;
    from += page;
  }
  return all;
}

function matchesTestName(name: string): boolean {
  return TEST_NAME_PATTERNS.some((re) => re.test(name));
}

function isSyntheticYear(startDate: string, endDate: string): boolean {
  return SYNTHETIC_YEARS.some(
    (y) => startDate?.startsWith(y) || endDate?.startsWith(y),
  );
}

// ─── Inspection ─────────────────────────────────────────────────────────────

interface PeriodizationRow {
  id: string;
  name: string;
  athlete_id: string;
  start_date: string;
  end_date: string;
  created_at: string;
}

async function main() {
  const sb = buildClient();

  console.log("=".repeat(78));
  console.log(`cleanup-demo-account — mode: ${APPLY ? "APPLY (WILL DELETE)" : "DRY-RUN (read-only)"}`);
  console.log("=".repeat(78));

  // ── Load all periodizations ──────────────────────────────────────────────
  const periodizations = await fetchAll<PeriodizationRow>((from, to) =>
    sb
      .from("periodizations")
      .select("id,name,athlete_id,start_date,end_date,created_at")
      .order("created_at", { ascending: true })
      .range(from, to),
  );

  console.log(`\nTotal periodizations in DB: ${periodizations.length}`);

  const testPlans = periodizations.filter((p) => matchesTestName(p.name));
  const suspectByYearOnly = periodizations.filter(
    (p) => !matchesTestName(p.name) && isSyntheticYear(p.start_date, p.end_date),
  );
  const realPlans = periodizations.filter(
    (p) => !matchesTestName(p.name) && !isSyntheticYear(p.start_date, p.end_date),
  );

  // Show which athlete(s) each bucket touches, to prove we're not nuking real data.
  const athleteIds = new Set(testPlans.map((p) => p.athlete_id));
  console.log(
    `\n[TEST PLANS]  matched by name pattern: ${testPlans.length}` +
      `  (across ${athleteIds.size} athlete(s))`,
  );
  console.log("  criterion: name matches one of " + TEST_NAME_PATTERNS.map(String).join(", "));
  for (const p of testPlans.slice(0, 12)) {
    console.log(
      `   - ${p.id}  "${p.name}"  ${p.start_date}→${p.end_date}  athlete=${p.athlete_id}`,
    );
  }
  if (testPlans.length > 12) console.log(`   ... and ${testPlans.length - 12} more`);

  console.log(`\n[SUSPECT — NOT deleted] normal name but synthetic year (${SYNTHETIC_YEARS.join("/")}): ${suspectByYearOnly.length}`);
  for (const p of suspectByYearOnly.slice(0, 12)) {
    console.log(
      `   - ${p.id}  "${p.name}"  ${p.start_date}→${p.end_date}  athlete=${p.athlete_id}`,
    );
  }
  if (suspectByYearOnly.length > 12) console.log(`   ... and ${suspectByYearOnly.length - 12} more`);

  console.log(`\n[KEPT — presumed real] ${realPlans.length} periodization(s) not matched. Sample:`);
  for (const p of realPlans.slice(0, 10)) {
    console.log(`   - "${p.name}"  ${p.start_date}→${p.end_date}`);
  }

  // ── Count what hangs off the test plans (cascade preview) ────────────────
  const testPlanIds = testPlans.map((p) => p.id);
  let mesoIds: string[] = [];
  let microIds: string[] = [];
  let assignmentIds: string[] = [];
  let proposalCount = 0;
  let goalEventCount = 0;
  let dayPrefCount = 0;
  let mesoIntentCount = 0;
  let microPlanVolCount = 0;
  let microTestsCount = 0;
  let microZoneDistCount = 0;
  let microZoneTargetsCount = 0;
  let workoutProposalCount = 0;

  if (testPlanIds.length > 0) {
    for (const ids of chunk(testPlanIds)) {
      const { data: mesos } = await sb.from("mesocycles").select("id").in("periodization_id", ids);
      mesoIds.push(...(mesos ?? []).map((m) => m.id));
      const { count: pc } = await sb.from("ai_plan_proposals").select("id", { count: "exact", head: true }).in("periodization_id", ids);
      proposalCount += pc ?? 0;
      const { count: gc } = await sb.from("athlete_goal_events").select("id", { count: "exact", head: true }).in("periodization_id", ids);
      goalEventCount += gc ?? 0;
      const { count: dp } = await sb.from("periodization_day_preferences").select("id", { count: "exact", head: true }).in("periodization_id", ids);
      dayPrefCount += dp ?? 0;
    }

    for (const ids of chunk(mesoIds)) {
      if (ids.length === 0) continue;
      const { data: micros } = await sb.from("microcycles").select("id").in("mesocycle_id", ids);
      microIds.push(...(micros ?? []).map((m) => m.id));
      const { count: mi } = await sb.from("mesocycle_discipline_intent").select("id", { count: "exact", head: true }).in("mesocycle_id", ids);
      mesoIntentCount += mi ?? 0;
    }

    for (const ids of chunk(microIds)) {
      if (ids.length === 0) continue;
      const { data: assigns } = await sb.from("workout_assignments").select("id").in("microcycle_id", ids);
      assignmentIds.push(...(assigns ?? []).map((a) => a.id));
      const { count: pv } = await sb.from("microcycle_plan_volume").select("id", { count: "exact", head: true }).in("microcycle_id", ids);
      microPlanVolCount += pv ?? 0;
      const { count: mt } = await sb.from("microcycle_tests").select("id", { count: "exact", head: true }).in("microcycle_id", ids);
      microTestsCount += mt ?? 0;
      const { count: zd } = await sb.from("microcycle_zone_distribution").select("id", { count: "exact", head: true }).in("microcycle_id", ids);
      microZoneDistCount += zd ?? 0;
      const { count: zt } = await sb.from("microcycle_zone_targets").select("id", { count: "exact", head: true }).in("microcycle_id", ids);
      microZoneTargetsCount += zt ?? 0;
    }

    for (const ids of chunk(assignmentIds)) {
      if (ids.length === 0) continue;
      const { count: wp } = await sb.from("ai_workout_proposals").select("id", { count: "exact", head: true }).in("assignment_id", ids);
      workoutProposalCount += wp ?? 0;
    }
  }

  console.log("\n[TEST PLANS — cascade preview] rows that would be deleted:");
  console.log(`   periodizations:                 ${testPlanIds.length}`);
  console.log(`   ├─ mesocycles:                  ${mesoIds.length}`);
  console.log(`   │   ├─ mesocycle_discipline_intent: ${mesoIntentCount}`);
  console.log(`   │   └─ microcycles:             ${microIds.length}`);
  console.log(`   │       ├─ workout_assignments: ${assignmentIds.length}`);
  console.log(`   │       │   └─ ai_workout_proposals: ${workoutProposalCount}`);
  console.log(`   │       ├─ microcycle_plan_volume:      ${microPlanVolCount}`);
  console.log(`   │       ├─ microcycle_tests:            ${microTestsCount}`);
  console.log(`   │       ├─ microcycle_zone_distribution:${microZoneDistCount}`);
  console.log(`   │       └─ microcycle_zone_targets:     ${microZoneTargetsCount}`);
  console.log(`   ├─ ai_plan_proposals:           ${proposalCount}`);
  console.log(`   ├─ athlete_goal_events:         ${goalEventCount}`);
  console.log(`   └─ periodization_day_preferences: ${dayPrefCount}`);

  // ── Empty conversations ──────────────────────────────────────────────────
  const conversations = await fetchAll<{ id: string; title: string | null; created_at: string; user_id: string }>(
    (from, to) =>
      sb
        .from("ai_conversations")
        .select("id,title,created_at,user_id")
        .order("created_at", { ascending: true })
        .range(from, to),
  );

  const allEmpty: { id: string; title: string | null; created_at: string }[] = [];
  let convosWithMessages = 0;
  for (const c of conversations) {
    const { count } = await sb
      .from("ai_messages")
      .select("id", { count: "exact", head: true })
      .eq("conversation_id", c.id);
    if ((count ?? 0) === 0) allEmpty.push(c);
    else convosWithMessages += 1;
  }

  // Apply the recent-age guard, if requested.
  const cutoff = KEEP_RECENT_DAYS > 0 ? Date.now() - KEEP_RECENT_DAYS * 86_400_000 : null;
  const emptyConvos =
    cutoff == null
      ? allEmpty
      : allEmpty.filter((c) => new Date(c.created_at).getTime() < cutoff);
  const keptRecent = allEmpty.length - emptyConvos.length;

  console.log(`\nTotal conversations: ${conversations.length}  (with messages: ${convosWithMessages})`);
  console.log(`[EMPTY CONVERSATIONS] 0 messages (total): ${allEmpty.length}`);
  if (KEEP_RECENT_DAYS > 0) {
    console.log(`  --keep-recent-days=${KEEP_RECENT_DAYS} → excluding ${keptRecent} recent thread(s); deleting ${emptyConvos.length}`);
  }
  console.log(`  will delete: ${emptyConvos.length}`);
  console.log("  criterion: ai_messages count == 0 for the conversation_id (title ignored)");
  for (const c of emptyConvos.slice(0, 10)) {
    console.log(`   - ${c.id}  title="${c.title ?? "(null)"}"  created=${c.created_at}`);
  }
  if (emptyConvos.length > 10) console.log(`   ... and ${emptyConvos.length - 10} more`);

  // Breakdown so a human can confirm these are old test noise, not live threads.
  const dates = emptyConvos.map((c) => c.created_at).sort();
  const byDay: Record<string, number> = {};
  let nonNullTitle = 0;
  for (const c of emptyConvos) {
    byDay[c.created_at.slice(0, 10)] = (byDay[c.created_at.slice(0, 10)] ?? 0) + 1;
    if (c.title != null) nonNullTitle += 1;
  }
  console.log(`  date range: ${dates[0]} → ${dates[dates.length - 1]}`);
  console.log(`  with non-null title: ${nonNullTitle} (rest are "(null)")`);
  console.log(`  by day: ${JSON.stringify(byDay)}`);

  // Sibling rows that reference a conversation (must delete before the parent).
  const emptyConvoIds = emptyConvos.map((c) => c.id);
  let convoUsage = 0;
  let convoVoice = 0;
  let convoWorkoutProp = 0;
  for (const ids of chunk(emptyConvoIds)) {
    if (ids.length === 0) continue;
    const { count: u } = await sb.from("ai_usage").select("id", { count: "exact", head: true }).in("conversation_id", ids);
    convoUsage += u ?? 0;
    const { count: v } = await sb.from("ai_voice_transcripts").select("id", { count: "exact", head: true }).in("conversation_id", ids);
    convoVoice += v ?? 0;
    const { count: w } = await sb.from("ai_workout_proposals").select("id", { count: "exact", head: true }).in("conversation_id", ids);
    convoWorkoutProp += w ?? 0;
  }
  console.log("  child rows on empty conversations (should normally be 0):");
  console.log(`     ai_usage:              ${convoUsage}`);
  console.log(`     ai_voice_transcripts:  ${convoVoice}`);
  console.log(`     ai_workout_proposals:  ${convoWorkoutProp}`);
  console.log(`     ai_messages:           0 (by definition)`);

  // ── Apply ────────────────────────────────────────────────────────────────
  if (!APPLY) {
    console.log("\n" + "=".repeat(78));
    console.log("DRY-RUN complete. Nothing was deleted.");
    console.log("Re-run with --apply to delete the TEST PLANS and EMPTY CONVERSATIONS above.");
    console.log("(SUSPECT-by-year plans are NEVER auto-deleted — decide manually.)");
    console.log("=".repeat(78));
    return;
  }

  console.log("\n" + "=".repeat(78));
  console.log("APPLYING deletions (child-first, explicit — not relying on CASCADE)...");
  console.log("=".repeat(78));

  const del = async (table: string, col: string, ids: string[]) => {
    if (ids.length === 0) return 0;
    let total = 0;
    for (const c of chunk(ids)) {
      const { data, error } = await sb.from(table as any).delete().in(col, c).select("id");
      if (error) throw new Error(`delete ${table}: ${error.message}`);
      total += (data ?? []).length;
    }
    console.log(`   deleted ${total} from ${table}`);
    return total;
  };

  // Test plans: children up the FK chain, deepest first.
  await del("ai_workout_proposals", "assignment_id", assignmentIds);
  await del("workout_assignments", "microcycle_id", microIds);
  await del("microcycle_plan_volume", "microcycle_id", microIds);
  await del("microcycle_tests", "microcycle_id", microIds);
  await del("microcycle_zone_distribution", "microcycle_id", microIds);
  await del("microcycle_zone_targets", "microcycle_id", microIds);
  await del("microcycles", "mesocycle_id", mesoIds);
  await del("mesocycle_discipline_intent", "mesocycle_id", mesoIds);
  await del("mesocycles", "periodization_id", testPlanIds);
  await del("ai_plan_proposals", "periodization_id", testPlanIds);
  await del("athlete_goal_events", "periodization_id", testPlanIds);
  await del("periodization_day_preferences", "periodization_id", testPlanIds);
  await del("periodizations", "id", testPlanIds);

  // Empty conversations: children first, then parent.
  await del("ai_workout_proposals", "conversation_id", emptyConvoIds);
  await del("ai_voice_transcripts", "conversation_id", emptyConvoIds);
  await del("ai_usage", "conversation_id", emptyConvoIds);
  await del("ai_conversations", "id", emptyConvoIds);

  console.log("\nAPPLY complete.");
}

main().catch((e) => {
  console.error("\nFATAL:", e instanceof Error ? e.message : e);
  process.exit(1);
});
