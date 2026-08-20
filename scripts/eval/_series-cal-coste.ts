/** SOLO LECTURA: cuánto costó la tanda de evaluación. */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
async function main() {
  const { data, error } = await db
    .from("ai_usage")
    .select("id, task, tool, model, cost_usd, prompt_tokens, completion_tokens, metadata, created_at")
    .eq("tool", "propose_swim_warmups")
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) throw new Error(error.message);
  const mias = (data ?? []).filter((r) => {
    const m = r.metadata as { run_id?: string } | null;
    return typeof m?.run_id === "string" && m.run_id.startsWith("cal-series-");
  });
  console.log(`filas de ESTA evaluación en ai_usage: ${mias.length}`);
  let total = 0;
  for (const r of mias) {
    const m = r.metadata as { run_id?: string };
    total += Number(r.cost_usd ?? 0);
    console.log(
      `  ${r.created_at?.slice(0, 19)} · ${m.run_id} · ${r.model} · ${Number(r.cost_usd ?? 0).toFixed(4)} USD · ${r.prompt_tokens}+${r.completion_tokens} tok`,
    );
  }
  console.log(`TOTAL registrado: ${total.toFixed(4)} USD`);
}
main().catch((e) => { console.error(e); process.exit(1); });
