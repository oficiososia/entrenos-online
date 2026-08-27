/**
 * FORMAS DISTINTAS POR FAMILIA — SOLO LECTURA. Ver cabecera de
 * `_titulos-chequeo-perfil.ts`.
 *
 * > [!WARNING]
 * > **La «forma» BORRA los números, y eso miente sobre las dosis.** `10x2’Z4` y
 * > `11x5’Z4` son la MISMA forma (`#x#’z# r=#’z#`), así que esta salida dice «1
 * > forma, 100 peldaños» de una familia cuyo N1 es de 2 minutos y cuyo N10 es de
 * > 5. Durante el chequeo del 2026-08-27 eso hizo dar por bueno un «todos los
 * > peldaños son iguales» que era falso.
 * >
 * > Sirve para ver CUÁNTAS formas conviven en una familia. **No sirve para
 * > juzgar un título que nombra una cifra** («de 5'», «de 40"», «de 200»): para
 * > eso hay que buscar el literal — `_titulos-chequeo-afirmaciones.ts`.
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
async function pageAll<T>(t: string, c: string, o = "id") {
  const out: T[] = [];
  for (let f = 0; ; f += 1000) {
    const { data, error } = await db.from(t).select(c).order(o).range(f, f + 999);
    if (error) throw new Error(`${t}: ${error.message}`);
    out.push(...((data ?? []) as unknown as T[]));
    if (!data || data.length < 1000) break;
  } return out;
}
const forma = (s: string) => s.replace(/\d+/g, "#").replace(/\s+/g, " ").trim();
async function main() {
  const discs = await pageAll<{ id: number; code: string }>("disciplines", "id,code");
  const zones = await pageAll<{ id: number; code: string }>("zones", "id,code");
  const objs = await pageAll<{ id: number; code: string }>("objectives", "id,code");
  const levels = await pageAll<{ id: number; n: number }>("athlete_levels", "id,n");
  const blocks = await pageAll<{ id: number; discipline_id: number; zone_id: number; objective_id: number; level_id: number }>("workout_blocks", "id,discipline_id,zone_id,objective_id,level_id");
  const workouts = await pageAll<{ id: number; block_id: number; variation_index: number | null; description: string | null }>("workouts", "id,block_id,variation_index,description");
  const dC = new Map(discs.map(d => [d.id, d.code])), zC = new Map(zones.map(z => [z.id, z.code])), oC = new Map(objs.map(o => [o.id, o.code])), lN = new Map(levels.map(l => [l.id, l.n]));
  const bk = new Map(blocks.map(b => [b.id, `${dC.get(b.discipline_id)}|${zC.get(b.zone_id)}|${oC.get(b.objective_id)}`]));
  const bl = new Map(blocks.map(b => [b.id, lN.get(b.level_id) ?? 0]));
  const porCoord = new Map<string, { txt: string; n: number; vi: number }[]>();
  for (const w of workouts) { const t = (w.description ?? "").trim(); if (!t) continue; const k = bk.get(w.block_id); if (!k) continue;
    const a = porCoord.get(k) ?? []; a.push({ txt: t, n: bl.get(w.block_id) ?? 0, vi: w.variation_index ?? 0 }); porCoord.set(k, a); }
  const orden = ["ciclismo", "natacion", "carrera"];
  const claves = [...porCoord.keys()].sort((a, b) => { const [da,za,oa]=a.split("|"),[dbb,zb,ob]=b.split("|");
    return orden.indexOf(da)-orden.indexOf(dbb) || za.localeCompare(zb) || oa.localeCompare(ob); });
  for (const k of claves) {
    const ws = porCoord.get(k)!;
    const g = new Map<string, { n: number; ej: string; nivs: Set<number>; vis: Set<number> }>();
    for (const w of ws) { const f = forma(w.txt); const e = g.get(f) ?? { n: 0, ej: w.txt, nivs: new Set<number>(), vis: new Set<number>() };
      e.n++; e.nivs.add(w.n); e.vis.add(w.vi); g.set(f, e); }
    console.log(`\n${"=".repeat(110)}\n### ${k}   (${ws.length} peldaños, ${g.size} formas)\n${"=".repeat(110)}`);
    for (const [, e] of [...g.entries()].sort((a, b) => b[1].n - a[1].n))
      console.log(`  ${String(e.n).padStart(3)}  N[${[...e.nivs].sort((x,y)=>x-y).join(",")}] v[${[...e.vis].sort((x,y)=>x-y).join(",")}]  ${e.ej.replace(/\n/g, " ⏎ ")}`);
  }
}
main().catch(e => { console.error(e); process.exit(1); });
