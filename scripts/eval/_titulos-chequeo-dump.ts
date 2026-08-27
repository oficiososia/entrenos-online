/**
 * CHEQUEO DE LOS 44 TÍTULOS — VOLCADO DE SOLO LECTURA. Ni un UPDATE ni un INSERT.
 *
 * Vuelca, para cada coordenada (disciplina × zona × objetivo), la notación REAL
 * de los DIEZ niveles, para poder juzgar si el título propuesto en
 * `supabase/migrations/PROPUESTA_NO_APLICADA_titulos_por_familia.sql` describe
 * lo que ahí está escrito — en los diez, no en uno.
 *
 * PostgREST corta en 1.000 filas y `.limit()` NO lo levanta: todo paginado con
 * `.range()` y contrastado contra `count: "exact"`.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_titulos-chequeo-dump.ts
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

async function pageAll<T>(table: string, cols: string, orderCol = "id") {
  const { count, error: cErr } = await db.from(table).select("*", { count: "exact", head: true });
  if (cErr) throw new Error(`${table} (count): ${cErr.message}`);
  const out: T[] = [];
  for (let f = 0; ; f += 1000) {
    const { data, error } = await db.from(table).select(cols).order(orderCol).range(f, f + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...((data ?? []) as unknown as T[]));
    if (!data || data.length < 1000) break;
  }
  if (count !== null && count !== out.length) console.error(`¡DESCUADRE! ${table}: leídas ${out.length} vs exact ${count}`);
  return out;
}

interface Block { id: number; discipline_id: number; zone_id: number; objective_id: number; level_id: number; family_id: string | null; name: string | null; notes: string | null; }
interface Workout { id: number; block_id: number; variation_index: number | null; parent_workout_id: number | null; description: string | null; }

async function main() {
  const discs = await pageAll<{ id: number; code: string }>("disciplines", "id,code");
  const zones = await pageAll<{ id: number; code: string; discipline_id: number }>("zones", "id,code,discipline_id");
  const objs = await pageAll<{ id: number; code: string }>("objectives", "id,code");
  const levels = await pageAll<{ id: number; n: number }>("athlete_levels", "id,n");
  const blocks = await pageAll<Block>("workout_blocks", "id,discipline_id,zone_id,objective_id,level_id,family_id,name,notes");
  const workouts = await pageAll<Workout>("workouts", "id,block_id,variation_index,parent_workout_id,description");
  const fams = await pageAll<{ id: string; discipline_id: number; zone_id: number; objective_id: number; name: string | null; canonical_block_id: number | null }>(
    "workout_families", "id,discipline_id,zone_id,objective_id,name,canonical_block_id", "created_at");

  const dC = new Map(discs.map((d) => [d.id, d.code]));
  const zC = new Map(zones.map((z) => [z.id, z.code]));
  const oC = new Map(objs.map((o) => [o.id, o.code]));
  const lN = new Map(levels.map((l) => [l.id, l.n]));

  const woByBlock = new Map<number, Workout[]>();
  for (const w of workouts) { const a = woByBlock.get(w.block_id) ?? []; a.push(w); woByBlock.set(w.block_id, a); }

  const famByCoord = new Map<string, typeof fams[number]>();
  for (const f of fams) famByCoord.set(`${dC.get(f.discipline_id)}|${zC.get(f.zone_id)}|${oC.get(f.objective_id)}`, f);

  const byCoord = new Map<string, Block[]>();
  for (const b of blocks) {
    const k = `${dC.get(b.discipline_id)}|${zC.get(b.zone_id)}|${oC.get(b.objective_id)}`;
    const a = byCoord.get(k) ?? []; a.push(b); byCoord.set(k, a);
  }

  console.log(`POBLACIÓN: ${blocks.length} bloques · ${workouts.length} workouts · ${fams.length} familias · ${byCoord.size} coordenadas ocupadas`);
  const ordenDisc = ["ciclismo", "natacion", "carrera"];
  const claves = [...new Set([...byCoord.keys(), ...famByCoord.keys()])].sort((a, b) => {
    const [da, za, oa] = a.split("|"); const [dbb, zb, ob] = b.split("|");
    return ordenDisc.indexOf(da) - ordenDisc.indexOf(dbb) || za.localeCompare(zb) || oa.localeCompare(ob);
  });

  for (const k of claves) {
    const [d, z, o] = k.split("|");
    const fam = famByCoord.get(k);
    const bs = (byCoord.get(k) ?? []).sort((x, y) => (lN.get(x.level_id) ?? 0) - (lN.get(y.level_id) ?? 0));
    console.log("\n" + "=".repeat(100));
    console.log(`### ${d} · ${z} · ${o}   ${fam ? `[familia ${fam.id.slice(0, 8)} name=${JSON.stringify(fam.name)} canon=${fam.canonical_block_id}]` : "[SIN FILA DE FAMILIA — implícita]"}`);
    console.log("=".repeat(100));
    for (const b of bs) {
      const n = lN.get(b.level_id);
      const ws = (woByBlock.get(b.id) ?? []).sort((x, y) => (x.variation_index ?? 0) - (y.variation_index ?? 0) || x.id - y.id);
      const textos = ws.map((w) => (w.description ?? "").trim()).filter((t) => t.length > 0);
      console.log(`N${String(n).padEnd(2)} blk=${String(b.id).padEnd(4)} name=${JSON.stringify(b.name)}`);
      if (textos.length === 0) console.log(`      (SIN NOTACIÓN)`);
      else textos.forEach((t, i) => console.log(`      [${i}] ${t.replace(/\n/g, " ⏎ ")}`));
    }
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
