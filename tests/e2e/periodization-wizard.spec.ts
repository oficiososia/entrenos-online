/**
 * E2E test: Periodization AI Wizard — ACCEPT → MATERIALIZE flow.
 *
 * Tags: @auth-required
 *   - Requires an authenticated coach session (tests/.auth/coach.json or
 *     E2E_USER_EMAIL/E2E_USER_PASSWORD) AND SUPABASE_SERVICE_ROLE_KEY.
 *   - Does NOT call real AI — seeds a deterministic PENDING proposal directly.
 *   - Does NOT require @ai-required (no OpenAI calls, no credits consumed).
 *
 * What it exercises:
 *   1. Seed a throwaway periodization + PENDING macro ai_plan_proposals row via
 *      the Supabase service client (no LLM involved).
 *   2. Navigate to /periodization/<seededId> as an authenticated coach.
 *   3. In the "Plan IA — fases" wizard, click "Revisar propuesta" (macro step),
 *      then "Aceptar" in the review sheet.
 *   4. Assert the UI reflects success ("Aceptado" badge or success toast).
 *   5. Verify via the service client that accept MATERIALIZED:
 *      mesocycles and microcycle_zone_targets rows exist as expected.
 *   6. Cleanup in afterAll (by tracked IDs only — no name-pattern deletes).
 *
 * This test was written to catch the production bug where accepting a macro
 * proposal failed because orchestrate_macro_materialize hit a stale DB
 * constraint (Z1-Z5 zone_code check vs. Z6/Z7/Z8 in templates).
 */

import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { authSetupAvailable } from "../helpers/auth";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnySupabase = any;

// ── Auth + service client gates ───────────────────────────────────────────────

const hasAuth = authSetupAvailable();
const hasServiceClient =
  !!(
    (process.env["NEXT_PUBLIC_SUPABASE_URL"] ?? process.env["SUPABASE_URL"]) &&
    process.env["SUPABASE_SERVICE_ROLE_KEY"]
  );

// ── Constants (verified against prod DB — same IDs used by integration.ts) ───

/** Coach user that owns the seeded periodization. */
const COACH_ID = "9388b85d-83e4-49c9-8627-af64c789cb37";

/** Athlete associated with the periodization. */
const ATHLETE_ID = "f9c80290-70b2-4c30-8bfd-158a38746fd5";

/**
 * Methodology with zone templates (polarized_80_20).
 * Using this ensures mesocycle materialization seeds Z1-Z8 zone targets,
 * which is precisely what the production bug broke.
 */
const METHODOLOGY_ID = "e1b3fd6a-52bc-4507-863d-072e5ad45412";

// ── Date helpers (mirrored from scripts/eval/integration.ts) ─────────────────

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

// ── Macro payload builder (mirrors integration.ts buildMesocycles) ────────────

interface MesoSpec {
  phase_id: number;
  start_date: string;
  end_date: string;
  order_index: number;
  loading_pattern: "2+1" | "3+1" | "4+1";
}

const PHASE = { base: 1, build: 2, peak: 3 } as const;

/**
 * Tiles [startMonday, startMonday + weeks) into mesocycles on week boundaries.
 * Uses 3 mesocycles for a 12-week block (enough to trigger Z6-Z8 seeding).
 * loading_pattern values MUST be in {"2+1","3+1","4+1"} — other values violate
 * the mesocycles_loading_pattern_check constraint.
 */
function buildMesocycles(startMonday: string, weeks: number): MesoSpec[] {
  const nMesos = Math.min(5, Math.max(2, Math.round(weeks / 4)));
  const base = Math.floor(weeks / nMesos);
  let remainder = weeks - base * nMesos;
  const specs: MesoSpec[] = [];
  let cursorWeek = 0;
  const patterns: Array<"2+1" | "3+1" | "4+1"> = ["2+1", "3+1", "4+1"];
  for (let i = 0; i < nMesos; i++) {
    const chunk = base + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder--;
    const start = addDays(startMonday, cursorWeek * 7);
    const end = addDays(startMonday, (cursorWeek + chunk) * 7 - 1); // inclusive Sunday
    const phase_id =
      i === nMesos - 1 ? PHASE.peak : i === 0 ? PHASE.base : PHASE.build;
    specs.push({
      phase_id,
      start_date: start,
      end_date: end,
      order_index: i,
      loading_pattern: patterns[i % 3]!,
    });
    cursorWeek += chunk;
  }
  return specs;
}

// ── Seeded IDs — captured at seed time, used for cleanup ─────────────────────

let seededPeriodizationId: string | null = null;
let seededProposalId: string | null = null;

// ── Service client factory ────────────────────────────────────────────────────

function buildServiceClient(): AnySupabase {
  const url =
    process.env["NEXT_PUBLIC_SUPABASE_URL"] ?? process.env["SUPABASE_URL"] ?? "";
  const key = process.env["SUPABASE_SERVICE_ROLE_KEY"] ?? "";
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

// ── Test suite ────────────────────────────────────────────────────────────────

test.describe("Periodization AI Wizard — accept → materialize @auth-required", () => {
  test.skip(
    !hasAuth || !hasServiceClient,
    "Requires authenticated coach session (tests/.auth/coach.json or " +
      "E2E_USER_EMAIL/PASSWORD) AND SUPABASE_SERVICE_ROLE_KEY.",
  );

  // ── Seed: create periodization + pending macro proposal ─────────────────────
  test.beforeAll(async () => {
    const supabase = buildServiceClient();

    // Use a future Monday well past any real data
    const anchorMonday = isoMonday("2027-03-01");
    const weeks = 12;
    const mesos = buildMesocycles(anchorMonday, weeks);
    const perioStart = mesos[0]!.start_date;
    const perioEnd = mesos[mesos.length - 1]!.end_date;

    // Insert periodization
    const { data: pRow, error: pErr } = await (supabase as AnySupabase)
      .from("periodizations")
      .insert({
        athlete_id: ATHLETE_ID,
        name: `E2E-WIZ-${Date.now()}`,
        start_date: perioStart,
        end_date: perioEnd,
        methodology_id: METHODOLOGY_ID,
      })
      .select("id")
      .single();

    if (pErr || !pRow) {
      throw new Error(
        `[wizard e2e] Failed to seed periodization: ${pErr?.message ?? "no row returned"}`,
      );
    }
    seededPeriodizationId = pRow.id as string;

    // Insert PENDING macro proposal — matches the shape from integration.ts
    const { data: propRow, error: propErr } = await (supabase as AnySupabase)
      .from("ai_plan_proposals")
      .insert({
        athlete_id: ATHLETE_ID,
        periodization_id: seededPeriodizationId,
        input_snapshot: { mode: "macro", periodization_id: seededPeriodizationId },
        proposed_assignments: { mesocycles: mesos },
        ai_model: "e2e-seed",
        score_breakdown: {},
        quality_score: 91,
        coach_decision: "pending",
      })
      .select("id")
      .single();

    if (propErr || !propRow) {
      throw new Error(
        `[wizard e2e] Failed to seed proposal: ${propErr?.message ?? "no row returned"}`,
      );
    }
    seededProposalId = propRow.id as string;
  });

  // ── Cleanup: delete ONLY the seeded IDs (never by name pattern) ─────────────
  test.afterAll(async () => {
    if (!seededPeriodizationId && !seededProposalId) return;
    const supabase = buildServiceClient();

    // Delete proposal first (FK: ai_plan_proposals.periodization_id)
    if (seededProposalId) {
      await (supabase as AnySupabase)
        .from("ai_plan_proposals")
        .delete()
        .eq("id", seededProposalId);
    }

    // Delete periodization (CASCADE removes mesocycles → microcycles → zone_targets)
    if (seededPeriodizationId) {
      await (supabase as AnySupabase)
        .from("periodizations")
        .delete()
        .eq("id", seededPeriodizationId);
    }
  });

  // ── Main test ────────────────────────────────────────────────────────────────
  test(
    "wizard macro accept materializes mesocycles and zone targets",
    async ({ page }) => {
      // Guard: seeding must have succeeded
      if (!seededPeriodizationId || !seededProposalId) {
        test.skip(true, "Seeding failed in beforeAll — skipping test.");
        return;
      }

      // ── 1. Navigate to the seeded periodization detail page ─────────────────
      await page.goto(`/periodization/${seededPeriodizationId}`, {
        waitUntil: "domcontentloaded",
      });

      // ── 2. Find the "Plan IA — fases" wizard heading ────────────────────────
      const wizardHeading = page.getByText(/plan IA — fases/i);
      await expect(wizardHeading).toBeVisible({ timeout: 15_000 });

      // ── 3. Click "Revisar propuesta" on the macro step ──────────────────────
      const revisarBtn = page.getByRole("button", { name: /revisar propuesta/i });
      await expect(revisarBtn).toBeVisible({ timeout: 10_000 });
      await revisarBtn.click();

      // ── 4. Sheet opens — wait for the "Aceptar" button ──────────────────────
      // The Sheet appears as a panel (role="dialog") with the accept/reject buttons.
      const sheet = page.getByRole("dialog").filter({
        has: page.getByRole("button", { name: /^aceptar/i }),
      });
      await expect(sheet).toBeVisible({ timeout: 8_000 });

      const aceptarBtn = sheet.getByRole("button", { name: /^aceptar/i });
      await expect(aceptarBtn).toBeVisible({ timeout: 5_000 });
      await aceptarBtn.click();

      // ── 5. Defensive: handle "Sí, reemplazar" confirmation dialog if it
      //      appears (shouldn't for an empty periodization, but handle it just
      //      in case the server detects pre-existing structure) ─────────────────
      const alertDialog = page.getByRole("alertdialog");
      const hasAlert = await alertDialog.isVisible({ timeout: 2_000 }).catch(() => false);
      if (hasAlert) {
        const reemplazarBtn = alertDialog.getByRole("button", {
          name: /sí,?\s*reemplazar/i,
        });
        if (await reemplazarBtn.isVisible()) {
          await reemplazarBtn.click();
        }
      }

      // ── 6. Assert the UI reflects success ───────────────────────────────────
      //      Either:
      //      (a) The wizard macro step now shows "Aceptado" badge/text, OR
      //      (b) A success toast is visible.
      //      We wait generously (30s) since this involves a server action + rerender.
      const aceptadoBadge = page.getByText(/aceptado/i);
      const successToast = page.getByText(/propuesta de macrociclo aceptada/i);

      await expect(aceptadoBadge.or(successToast).first()).toBeVisible({
        timeout: 30_000,
      });

      // ── 7. Verify materialization via the service client ────────────────────
      const supabase = buildServiceClient();

      // Query mesocycles
      const { data: mesoRows, error: mesoErr } = await (supabase as AnySupabase)
        .from("mesocycles")
        .select("id")
        .eq("periodization_id", seededPeriodizationId);

      expect(mesoErr, `mesocycles query failed: ${mesoErr?.message}`).toBeNull();

      // The seed payload has 3 mesocycles for a 12-week plan
      // (buildMesocycles(anchor, 12) → nMesos = round(12/4) = 3)
      const mesoIds = (mesoRows ?? []).map((r: { id: string }) => r.id);
      expect(mesoIds.length).toBeGreaterThanOrEqual(2);

      // Query microcycles (must exist — materialize creates one per week)
      if (mesoIds.length > 0) {
        const { data: microRows, error: microErr } = await (supabase as AnySupabase)
          .from("microcycles")
          .select("id")
          .in("mesocycle_id", mesoIds);

        expect(microErr, `microcycles query failed: ${microErr?.message}`).toBeNull();
        const microIds = (microRows ?? []).map((r: { id: string }) => r.id);
        expect(microIds.length).toBeGreaterThan(0);

        // Query zone targets — polarized_80_20 has templates so there MUST be rows,
        // including Z6/Z7/Z8 (the zone codes that triggered the production bug)
        const { data: zoneRows, error: zoneErr } = await (supabase as AnySupabase)
          .from("microcycle_zone_targets")
          .select("zone_code")
          .in("microcycle_id", microIds);

        expect(zoneErr, `zone_targets query failed: ${zoneErr?.message}`).toBeNull();

        const zoneCodes = new Set(
          (zoneRows ?? []).map((r: { zone_code: string }) => r.zone_code),
        );

        // The polarized_80_20 methodology has zone templates that include Z6/Z7/Z8.
        // Their presence proves the regression is fixed and materialize completed.
        expect(
          zoneCodes.has("Z6") || zoneCodes.has("Z7") || zoneCodes.has("Z8"),
          `Expected Z6/Z7/Z8 in zone targets for polarized_80_20; got: [${[...zoneCodes].join(", ")}]`,
        ).toBe(true);
      }

      // Verify the proposal is marked accepted in the DB
      const { data: prop } = await (supabase as AnySupabase)
        .from("ai_plan_proposals")
        .select("coach_decision")
        .eq("id", seededProposalId)
        .maybeSingle();

      expect(prop?.coach_decision).toBe("accepted");
    },
  );
});
