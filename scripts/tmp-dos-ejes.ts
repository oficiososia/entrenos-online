/** Contraste EJE VARIACION vs EJE NIVEL. Solo lectura. */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const T = new Set(["2026-05-24", "2026-08-03"]);
type R = { d: number; z: number; o: number; lv: number; vi: number; za: number; pieces: number };
const rows: R[] = [];
async function main() {
const { data: blocks } = await db.from("workout_blocks").select("id, discipline_id, zone_id, objective_id, level_id");
const by = new Map((blocks ?? []).map((b) => [b.id, b]));
const ids = [...by.keys()];
for (let i = 0; i < ids.length; i += 60) {
  const { data } = await db.from("workouts").select("block_id, variation_index, zone_amount, pieces, created_at").in("block_id", ids.slice(i, i + 60));
  for (const w of data ?? []) {
    if (!T.has(String(w.created_at).slice(0, 10))) continue;
    const b = by.get(w.block_id)!;
    if (!w.zone_amount) continue;
    rows.push({ d: b.discipline_id, z: b.zone_id, o: b.objective_id, lv: b.level_id ?? 0, vi: w.variation_index ?? 0, za: Number(w.zone_amount), pieces: w.pieces ?? 0 });
  }
}
const corr = (xs: number[], ys: number[]) => {
  const n = xs.length, mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i++) { num += (xs[i] - mx) * (ys[i] - my); dx += (xs[i] - mx) ** 2; dy += (ys[i] - my) ** 2; }
  return dx && dy ? num / Math.sqrt(dx * dy) : NaN;
};
const group = (key: (r: R) => string, x: (r: R) => number, y: (r: R) => number) => {
  const m = new Map<string, R[]>();
  for (const r of rows) { const k = key(r); if (!m.has(k)) m.set(k, []); m.get(k)!.push(r); }
  const sp: number[] = [], cs: number[] = [];
  for (const [, g] of m) {
    if (g.length < 8) continue;
    const za = g.map((r) => r.za);
    sp.push(Math.max(...za) / Math.min(...za));
    const c = corr(g.map(x), g.map(y));
    if (Number.isFinite(c)) cs.push(c);
  }
  const avg = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
  return { n: sp.length, spread: avg(sp), corr: avg(cs) };
};
// eje VARIACION: dentro de un NIVEL, recorriendo variation_index
const v = group((r) => `${r.d}|${r.z}|${r.o}|L${r.lv}`, (r) => r.vi, (r) => r.pieces);
const vv = group((r) => `${r.d}|${r.z}|${r.o}|L${r.lv}`, (r) => r.vi, (r) => r.za);
// eje NIVEL: misma variacion, recorriendo level_id
const n = group((r) => `${r.d}|${r.z}|${r.o}|v${r.vi}`, (r) => r.lv, (r) => r.za);
console.log(`EJE VARIACION (dentro de un nivel): n=${v.n} grupos · spread de volumen medio ×${v.spread.toFixed(2)} · corr(variacion, piezas)=${v.corr.toFixed(2)} · corr(variacion, volumen)=${vv.corr.toFixed(2)}`);
console.log(`EJE NIVEL (misma variacion):        n=${n.n} grupos · spread de volumen medio ×${n.spread.toFixed(2)} · corr(nivel, volumen)=${n.corr.toFixed(2)}`);
}
main().catch((e)=>{console.error(e);process.exit(1);});
