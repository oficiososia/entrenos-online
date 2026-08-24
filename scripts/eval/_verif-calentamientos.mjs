import { createClient } from "@supabase/supabase-js";
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth:{persistSession:false} });
const desde = new Date(Date.now() - 3*3600*1000).toISOString();

for (const [t, col] of [["workout_sessions","created_at"],["workouts","created_at"],["session_segments","created_at"]]) {
  const { count, error } = await db.from(t).select("*", { count: "exact", head: true }).gte(col, desde);
  console.log(`${t}: ${error ? "sin columna "+col+" ("+error.code+")" : count + " filas creadas en las ultimas 3 h"}`);
}
const { data } = await db.from("ai_usage")
  .select("model, task, tool, cost_usd, metadata, created_at")
  .gte("created_at", desde).order("created_at",{ascending:false}).limit(50);
const mias = (data??[]).filter(r => String(r.metadata?.origen||"")==="poblar-calentamientos");
const porRun = {};
for (const r of mias) { const k = r.metadata.run_id; porRun[k] = porRun[k]||{n:0,c:0}; porRun[k].n++; porRun[k].c += Number(r.cost_usd); }
console.log("\nai_usage de POBLAR CALENTAMIENTOS:");
let tot=0, n=0;
for (const [k,v] of Object.entries(porRun)) { console.log(`  ${k}: ${v.n} llamadas · $${v.c.toFixed(4)}`); tot+=v.c; n+=v.n; }
console.log(`  TOTAL: ${n} llamadas · $${tot.toFixed(4)}`);
