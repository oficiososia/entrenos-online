/** SOLO LECTURA. ¿Cuántas escaleras suyas terminan con freno (el último peldaño baja)? */
import { createClient } from "@supabase/supabase-js";
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
async function pagina<T>(f: (a: number, b: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const out: T[] = []; for (let i = 0; ; i += 1000) { const { data, error } = await f(i, i + 999); if (error) throw error; if (!data?.length) break; out.push(...data); if (data.length < 1000) break; } return out;
}
async function main() {
  const ws = await pagina<Record<string, unknown>>((a, b) => db.from("workouts").select("block_id,variation_index,hardness,zone_amount,source").order("id").range(a, b));
  const m = new Map<number, Record<string, unknown>[]>();
  for (const w of ws) { if (w.variation_index == null || w.source === "llm_variation" || w.hardness == null) continue; const a = m.get(w.block_id as number) ?? []; a.push(w); m.set(w.block_id as number, a); }
  let n = 0, freno = 0, frenoVol = 0, planoFinal = 0;
  for (const a of m.values()) {
    if (a.length < 3) continue;
    a.sort((x, y) => (x.variation_index as number) - (y.variation_index as number));
    n++;
    const ult = Number(a[a.length - 1]!.hardness), pen = Number(a[a.length - 2]!.hardness);
    if (ult < pen - 0.02) freno++; else if (Math.abs(ult - pen) <= 0.02) planoFinal++;
    const vu = a[a.length - 1]!.zone_amount, vp = a[a.length - 2]!.zone_amount;
    if (vu != null && vp != null && Number(vu) < Number(vp) * 0.999) frenoVol++;
  }
  console.log(`escaleras con >=3 peldaños suyos: ${n}`);
  console.log(`  el ÚLTIMO peldaño BAJA en dureza:  ${freno} (${((100*freno)/n).toFixed(1)}%)`);
  console.log(`  el último se queda PLANO:          ${planoFinal} (${((100*planoFinal)/n).toFixed(1)}%)`);
  console.log(`  el último BAJA en volumen de zona: ${frenoVol} (${((100*frenoVol)/n).toFixed(1)}%)`);
}
void main();
