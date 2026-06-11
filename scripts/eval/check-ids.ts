import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import { runMacroPipeline } from "@/lib/orchestrator/macro-pipeline";

async function main() {
  const sb = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );

  const ATHLETE_ID = "f9c80290-70b2-4c30-8bfd-158a38746fd5";
  const COACH_ID = "9388b85d-83e4-49c9-8627-af64c789cb37";
  const METHODOLOGY_ID = "e1b3fd6a-52bc-4507-863d-072e5ad45412";

  // Test callMacroCommit directly with the exact payload shape the pipeline sends
  const { callMacroCommit } = await import("@/lib/orchestrator/db-helpers");

  // Query phases first
  const { data: phases, error: phErr } = await sb.from("training_phases").select("id, code, name").order("id");
  console.log("training_phases:", JSON.stringify(phases), "error:", JSON.stringify(phErr));

  const phaseMap: Record<string, number> = {};
  for (const p of (phases ?? []) as unknown as Array<{ id: number; label: string }>) {
    phaseMap[p.label] = p.id;
  }

  // Simulate a 12-week plan
  const payload = [
    { phase_id: phaseMap["base"] ?? 1, start_date: "2027-02-01", end_date: "2027-03-14", order_index: 0, loading_pattern: "3+1" },
    { phase_id: phaseMap["build"] ?? 2, start_date: "2027-03-15", end_date: "2027-04-25", order_index: 1, loading_pattern: "3+1" },
    { phase_id: phaseMap["peak"] ?? 3, start_date: "2027-04-26", end_date: "2027-05-09", order_index: 2, loading_pattern: "2+1" },
  ];

  console.log("payload:", JSON.stringify(payload));

  const result = await callMacroCommit(sb, {
    p_coach_id: COACH_ID,
    p_athlete_id: ATHLETE_ID,
    p_name: "TEST-MACRO-COMMIT-DEBUG",
    p_start_date: "2027-02-01",
    p_end_date: "2027-05-09",
    p_mesocycles: payload,
  });
  console.log("commit result:", JSON.stringify(result));

  // Verify mesocycles
  if (result.mesocycle_ids.length > 0) {
    const { data } = await sb.from("mesocycles").select("id, start_date").in("id", result.mesocycle_ids);
    console.log("mesocycles in DB:", JSON.stringify(data));
  }

  // Cleanup
  if (result.periodization_id) {
    await sb.from("periodizations").delete().eq("id", result.periodization_id);
    console.log("cleaned up");
  }
}

main().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
