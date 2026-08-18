import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const P = 1000;
async function main() {
  const filas: any[] = [];
  for (let d = 0; ; d += P) {
    const { data, error } = await db.from("workouts").select("id, block_id, structure_status, source, parent_workout_id").not("variation_index", "is", null).order("id").range(d, d + P - 1);
    if (error) throw error;
    filas.push(...(data ?? []));
    if (!data || data.length < P) break;
  }
  console.log("peldaños:", filas.length);
  const cnt = (k: string) => { const m = new Map<string, number>(); for (const f of filas) m.set(String(f[k]), (m.get(String(f[k])) ?? 0) + 1); return [...m].sort((a,b)=>b[1]-a[1]); };
  console.log("\nstructure_status:", cnt("structure_status"));
  console.log("\nsource:", cnt("source"));
  // ¿cuántas escaleras muestran AL MENOS un badge de aviso? ¿y cuántas TODAS?
  const porBloque = new Map<number, any[]>();
  for (const f of filas) { if (f.block_id == null) continue; const a = porBloque.get(f.block_id) ?? []; a.push(f); porBloque.set(f.block_id, a); }
  let multi=0, alguno=0, todos=0;
  for (const [, rs] of porBloque) { if (rs.length < 2) continue; multi++;
    const avisa = (r: any) => r.structure_status && r.structure_status !== "parsed" && r.structure_status !== "manual";
    if (rs.some(avisa)) alguno++;
    if (rs.every(avisa)) todos++;
  }
  console.log(`\nescaleras 2+: ${multi} · con ALGÚN aviso: ${alguno} (${(100*alguno/multi).toFixed(1)}%) · con aviso en TODAS: ${todos} (${(100*todos/multi).toFixed(1)}%)`);
}
main().catch(e=>{console.error(e);process.exit(1)});
