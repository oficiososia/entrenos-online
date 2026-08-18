/**
 * CONVIVENCIA — censo de poblaciones. SOLO LECTURA.
 *
 * Existe para poder decir SOBRE QUÉ está medida cada cifra del informe: cuántos
 * bloques hay en familia, cuántos están bloqueados (y por tanto fuera del
 * alcance de la propagación), y cuántos peldaños cuelgan de cada ancla.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_convivencia-poblacion.ts
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

async function pageAll<T>(table: string, cols: string): Promise<T[]> {
  const out: T[] = [];
  for (let f = 0; ; f += 1000) {
    const { data, error } = await db.from(table).select(cols).order("id").range(f, f + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...((data ?? []) as unknown as T[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

interface B { id: number; family_id: string | null; level_id: number; level_locked: boolean | null }
interface W { id: number; block_id: number; variation_index: number | null; peldano_locked: boolean }

async function main() {
  const [bl, lv, w] = await Promise.all([
    pageAll<B>("workout_blocks", "id,family_id,level_id,level_locked"),
    pageAll<{ id: number; n: number }>("athlete_levels", "id,n"),
    pageAll<W>("workouts", "id,block_id,variation_index,peldano_locked"),
  ]);
  const n = new Map(lv.map((l) => [l.id, l.n]));
  const fam = bl.filter((b) => b.family_id != null);

  console.log("═".repeat(90));
  console.log("CENSO — sobre qué población está medida cada cifra");
  console.log("═".repeat(90));
  console.log(`bloques totales:                 ${bl.length}`);
  console.log(`  · en alguna familia:           ${fam.length}`);
  console.log(`      level_locked = true:       ${fam.filter((b) => b.level_locked).length}   (la propagación NO los toca)`);
  console.log(`      level_locked = false:      ${fam.filter((b) => !b.level_locked).length}`);
  console.log(`  · sin familia:                 ${bl.length - fam.length}`);

  const byFam = new Map<string, B[]>();
  for (const b of fam) {
    const l = byFam.get(b.family_id!) ?? [];
    l.push(b);
    byFam.set(b.family_id!, l);
  }
  const pel = new Map<number, number>();
  for (const x of w) {
    if (x.variation_index == null) continue;
    pel.set(x.block_id, (pel.get(x.block_id) ?? 0) + 1);
  }
  let conP = 0,
    sinP = 0,
    tot = 0;
  for (const [, bs] of byFam) {
    const a = bs.reduce((p, c) => ((n.get(c.level_id) ?? 0) > (n.get(p.level_id) ?? 0) ? c : p));
    const k = pel.get(a.id) ?? 0;
    if (k > 0) {
      conP++;
      tot += k;
    } else sinP++;
  }
  console.log("");
  console.log(`familias:                        ${byFam.size}`);
  console.log(`  · con peldaños en el ancla:    ${conP}`);
  console.log(`  · ancla VACÍA (nada que propagar): ${sinP}`);
  console.log(`peldaños en las anclas:          ${tot}`);
  console.log("");
  console.log(`peldaños de la espina:           ${w.filter((x) => x.variation_index != null).length}`);
  console.log(`  · peldano_locked = true:       ${w.filter((x) => x.peldano_locked).length}   (la propagación los conserva)`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
