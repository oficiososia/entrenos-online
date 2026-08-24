/**
 * PROCEDENCIA: ¿la columna que cruza niveles la escribió ÉL, o la generó el
 * escalado? SOLO LECTURA. Es la comprobación que decide si el titular vale.
 *
 * La pantalla de la celda dice, literal: «N10 es el nivel de referencia: al
 * guardarlo, los de debajo se copian de él, salvo los que hayas escrito tú a
 * mano.» Si los niveles de abajo son copia generada, entonces «su progresión
 * cruza niveles» sería un artefacto del motor y no doctrina suya.
 *
 * Señales en la base:
 *   - `workout_blocks.derived_from_canonical_at`  -> derivado del canónico
 *   - `workout_blocks.level_locked`               -> tocado a mano / congelado
 *   - `workouts.peldano_locked`                   -> peldaño escrito a mano
 *   - `workouts.source`                           -> de dónde salió
 *   - `workout_families.scaling_rule`             -> la regla de escalado
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_prog-procedencia.ts
 */
import { createClient } from "@supabase/supabase-js";

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});

async function pagina<T>(f: (a: number, b: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await f(i, i + 999);
    if (error) throw error;
    if (!data?.length) break;
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}
const pc = (n: number, d: number) => `${((100 * n) / Math.max(1, d)).toFixed(1)}%`;

interface B { id: number; discipline_id: number; zone_id: number; objective_id: number; level_id: number; family_id: string | null; level_locked: boolean | null; derived_from_canonical_at: string | null }
interface W { id: number; block_id: number; variation_index: number | null; description: string | null; source: string | null; peldano_locked: boolean | null; created_at: string | null; zone_amount: number | null }

async function main() {
  const blocks = await pagina<B>((a, b) => db.from("workout_blocks").select("id,discipline_id,zone_id,objective_id,level_id,family_id,level_locked,derived_from_canonical_at").order("id").range(a, b));
  const ws = await pagina<W>((a, b) => db.from("workouts").select("id,block_id,variation_index,description,source,peldano_locked,created_at,zone_amount").order("id").range(a, b));
  const { count: cB } = await db.from("workout_blocks").select("*", { count: "exact", head: true });
  const { count: cW } = await db.from("workouts").select("*", { count: "exact", head: true });
  if (blocks.length !== cB || ws.length !== cW) throw new Error(`PAGINACIÓN CORTADA ${blocks.length}/${cB} ${ws.length}/${cW}`);
  const D = Object.fromEntries((await db.from("disciplines").select("id,code")).data!.map((x) => [x.id as number, x.code as string]));
  const Z = Object.fromEntries((await db.from("zones").select("id,code")).data!.map((x) => [x.id as number, x.code as string]));
  const O = Object.fromEntries((await db.from("objectives").select("id,code")).data!.map((x) => [x.id as number, x.code as string]));

  console.log("=== ¿CUÁNTO DEL CATÁLOGO ESTÁ DERIVADO? ===");
  const derivados = blocks.filter((b) => b.derived_from_canonical_at != null);
  const bloqueados = blocks.filter((b) => b.level_locked === true);
  console.log(`  casillas-nivel derivadas del canónico: ${derivados.length}/${blocks.length} (${pc(derivados.length, blocks.length)})`);
  console.log(`  casillas-nivel con level_locked:       ${bloqueados.length}/${blocks.length} (${pc(bloqueados.length, blocks.length)})`);
  const conFamilia = blocks.filter((b) => b.family_id != null);
  console.log(`  casillas-nivel con familia asignada:   ${conFamilia.length}/${blocks.length} (${pc(conFamilia.length, blocks.length)})`);

  const src = new Map<string, number>();
  for (const w of ws) src.set(String(w.source), (src.get(String(w.source)) ?? 0) + 1);
  console.log(`  peldaños por 'source': ${[...src].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}=${v}`).join(" · ")}`);
  const lock = ws.filter((w) => w.peldano_locked === true);
  console.log(`  peldaños con peldano_locked: ${lock.length}/${ws.length} (${pc(lock.length, ws.length)})`);

  /* --- la coordenada de SU ejemplo, nivel a nivel, con procedencia --- */
  for (const objetivo of ["desarrollo_habilidad", "mantenimiento"]) {
    const coord = blocks.filter((b) => D[b.discipline_id] === "natacion" && Z[b.zone_id] === "Z6" && O[b.objective_id] === objetivo).sort((a, b) => a.level_id - b.level_id);
    console.log(`\n=== natación · Z6 · ${objetivo} — procedencia nivel a nivel ===`);
    for (const b of coord) {
      const ps = ws.filter((w) => w.block_id === b.id);
      const v1 = ps.find((w) => w.variation_index === 1);
      const fechas = [...new Set(ps.map((w) => (w.created_at ?? "").slice(0, 10)))].sort();
      console.log(`  N${String(b.level_id).padStart(2)} bloque ${b.id} · derivado=${b.derived_from_canonical_at ? b.derived_from_canonical_at.slice(0, 10) : "NO"} · level_locked=${b.level_locked} · familia=${b.family_id ? "sí" : "no"} · peldaños ${ps.length} · locked ${ps.filter((w) => w.peldano_locked).length} · creados ${fechas.join(",")}`);
      if (v1) console.log(`        v1 (${v1.zone_amount}) src=${v1.source} lock=${v1.peldano_locked} :: ${v1.description}`);
    }
  }

  /* --- las reglas de escalado que existen --- */
  const fams = await pagina<{ id: string; discipline_id: number; zone_id: number; objective_id: number; scaling_rule: unknown; canonical_block_id: number | null; name: string | null }>(
    (a, b) => db.from("workout_families").select("id,discipline_id,zone_id,objective_id,scaling_rule,canonical_block_id,name").order("id").range(a, b));
  console.log(`\n=== FAMILIAS (${fams.length}) ===`);
  const conRegla = fams.filter((f) => f.scaling_rule != null);
  console.log(`  con scaling_rule: ${conRegla.length}/${fams.length} · con canonical_block_id: ${fams.filter((f) => f.canonical_block_id != null).length}`);
  for (const f of conRegla.slice(0, 5)) {
    console.log(`  ${D[f.discipline_id]}|${Z[f.zone_id]}|${O[f.objective_id]} -> ${JSON.stringify(f.scaling_rule).slice(0, 300)}`);
  }

  /* --- ¿cuántas COLUMNAS son 100% derivadas y cuántas tienen algo a mano? --- */
  const porCoord = new Map<string, B[]>();
  for (const b of blocks) { const k = `${D[b.discipline_id]}|${Z[b.zone_id]}|${O[b.objective_id]}`; porCoord.set(k, [...(porCoord.get(k) ?? []), b]); }
  let coordTodoDerivado = 0, coordAlgoAMano = 0, coordNadaDerivado = 0;
  for (const bs of porCoord.values()) {
    const d = bs.filter((b) => b.derived_from_canonical_at != null).length;
    if (d === 0) coordNadaDerivado++;
    else if (d === bs.length) coordTodoDerivado++;
    else coordAlgoAMano++;
  }
  console.log(`\n=== COORDENADAS (${porCoord.size}) por procedencia de sus niveles ===`);
  console.log(`  ninguna casilla derivada (todo a mano/importado): ${coordNadaDerivado} (${pc(coordNadaDerivado, porCoord.size)})`);
  console.log(`  todas derivadas:                                  ${coordTodoDerivado} (${pc(coordTodoDerivado, porCoord.size)})`);
  console.log(`  mezcla:                                           ${coordAlgoAMano} (${pc(coordAlgoAMano, porCoord.size)})`);
}
main().catch((e) => { console.error("FALLO:", e); process.exit(1); });
