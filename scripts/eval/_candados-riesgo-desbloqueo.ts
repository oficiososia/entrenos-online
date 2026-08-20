/**
 * CANDADOS — ¿qué se PIERDE si se quitan? **SOLO LECTURA**.
 *
 * `propagate-family.ts:789` hace un `.delete()` real sobre `workouts`. Un
 * peldaño de un nivel derivado se BORRA cuando se cumplen las tres:
 *   a) su nivel NO tiene candado de nivel   (con candado, el nivel entero se salta)
 *   b) su `variation_index` NO existe en el ancla
 *   c) el peldaño NO tiene `peldano_locked`  (la única salvaguarda que de verdad protege)
 *
 * Hoy (a) es falsa en 219 niveles: el candado los está tapando. Si se quitan
 * los candados, (a) pasa a ser cierta en todos. Esto mide EXACTAMENTE cuántos
 * peldaños quedarían expuestos, replicando la lógica de
 * `previewPropagationDeletions` sobre toda la base de golpe.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_candados-riesgo-desbloqueo.ts
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

async function pageAll<T>(table: string, cols: string, order = "id"): Promise<T[]> {
  const out: T[] = [];
  for (let f = 0; ; f += 1000) {
    const { data, error } = await db.from(table).select(cols).order(order).range(f, f + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...((data ?? []) as unknown as T[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

interface Block {
  id: number; discipline_id: number; zone_id: number; objective_id: number;
  level_id: number; family_id: string | null; level_locked: boolean;
}
interface Family {
  id: string; discipline_id: number; zone_id: number; objective_id: number;
  scaling_rule: unknown | null; canonical_block_id: number | null;
}
interface Workout {
  id: number; block_id: number; variation_index: number | null;
  parent_workout_id: number | null; peldano_locked: boolean; description: string | null;
}

async function main() {
  const [blocks, families, levels, disciplines, zones, objectives, workouts] = await Promise.all([
    pageAll<Block>("workout_blocks", "id,discipline_id,zone_id,objective_id,level_id,family_id,level_locked"),
    pageAll<Family>("workout_families", "id,discipline_id,zone_id,objective_id,scaling_rule,canonical_block_id", "id"),
    pageAll<{ id: number; n: number }>("athlete_levels", "id,n"),
    pageAll<{ id: number; name: string }>("disciplines", "id,name"),
    pageAll<{ id: number; code: string }>("zones", "id,code"),
    pageAll<{ id: number; name: string }>("objectives", "id,name"),
    pageAll<Workout>("workouts", "id,block_id,variation_index,parent_workout_id,peldano_locked,description"),
  ]);

  const nOf = new Map(levels.map((l) => [l.id, l.n]));
  const dOf = new Map(disciplines.map((d) => [d.id, d.name]));
  const zOf = new Map(zones.map((z) => [z.id, z.code]));
  const oOf = new Map(objectives.map((o) => [o.id, o.name]));
  const blockById = new Map(blocks.map((b) => [b.id, b]));
  const lab = (x: { discipline_id: number; zone_id: number; objective_id: number }) =>
    `${dOf.get(x.discipline_id)} · ${zOf.get(x.zone_id)} · ${oOf.get(x.objective_id)}`;

  /** ESPINA: variation_index no nulo (el mismo filtro que usa la propagación). */
  const espina = new Map<number, Workout[]>();
  for (const w of workouts) {
    if (w.variation_index == null) continue;
    if (!espina.has(w.block_id)) espina.set(w.block_id, []);
    espina.get(w.block_id)!.push(w);
  }
  const byFamily = new Map<string, Block[]>();
  for (const b of blocks) if (b.family_id) {
    if (!byFamily.has(b.family_id)) byFamily.set(b.family_id, []);
    byFamily.get(b.family_id)!.push(b);
  }

  console.log("═".repeat(92));
  console.log("RIESGO DE DESBLOQUEAR — peldaños que la propagación borraría");
  console.log(`población: ${families.length} familias · ${blocks.length} bloques · ${workouts.length} peldaños`);
  console.log("═".repeat(92));
  console.log(`peldaños con peldano_locked (la salvaguarda real) ........ ${workouts.filter((w) => w.peldano_locked).length}`);

  let expuestosHoy = 0;
  let expuestosSiSeDesbloquea = 0;
  const detalle: { fam: string; nivel: number; n: number; ejemplos: string[] }[] = [];

  for (const f of families) {
    const canon = f.canonical_block_id != null ? blockById.get(f.canonical_block_id) : undefined;
    if (!canon) continue;
    const anchorN = nOf.get(canon.level_id)!;
    const anchorVIs = new Set((espina.get(canon.id) ?? []).map((w) => w.variation_index));
    const derivados = (byFamily.get(f.id) ?? []).filter((b) => nOf.get(b.level_id) !== anchorN);

    for (const b of derivados) {
      const suyos = espina.get(b.id) ?? [];
      const fuera = suyos.filter((w) => !anchorVIs.has(w.variation_index) && !w.peldano_locked);
      if (fuera.length === 0) continue;
      expuestosSiSeDesbloquea += fuera.length;
      if (!b.level_locked) expuestosHoy += fuera.length;
      else {
        detalle.push({
          fam: lab(f),
          nivel: b.id,
          n: nOf.get(b.level_id)!,
          ejemplos: fuera.slice(0, 2).map((w) => (w.description ?? "(sin texto)").slice(0, 58)),
        });
      }
    }
  }

  console.log(`\npeldaños expuestos a borrado HOY (niveles sin candado) .... ${expuestosHoy}`);
  console.log(`peldaños que quedarían expuestos SI se quitan los candados  ${expuestosSiSeDesbloquea}`);
  console.log(`  → el candado está tapando ............................... ${expuestosSiSeDesbloquea - expuestosHoy} peldaños`);
  console.log(`niveles derivados con peldaños que se perderían ........... ${detalle.length}`);

  const porFamilia = new Map<string, number>();
  for (const d of detalle) porFamilia.set(d.fam, (porFamilia.get(d.fam) ?? 0) + 1);
  console.log("\n  Familias donde el candado está tapando peldaños que no están en el N10:");
  for (const [k, v] of [...porFamilia].sort((a, b) => b[1] - a[1])) {
    console.log(`     ${String(v).padStart(2)} niveles   ${k}`);
  }
  console.log("\n  Muestra de peldaños que se perderían (texto real del entrenador):");
  for (const d of detalle.slice(0, 12)) {
    console.log(`     ${d.fam} · N${d.n}`);
    for (const e of d.ejemplos) console.log(`        «${e}»`);
  }

  // ¿Cuántos de esos niveles tienen MÁS peldaños que el ancla?
  console.log("\n" + "─".repeat(92));
  console.log("COMPARACIÓN DE TAMAÑO — ¿el nivel derivado tiene más escalera que el ancla?");
  console.log("─".repeat(92));
  let masQueElAncla = 0, igual = 0, menos = 0;
  for (const f of families) {
    const canon = f.canonical_block_id != null ? blockById.get(f.canonical_block_id) : undefined;
    if (!canon) continue;
    const anchorN = nOf.get(canon.level_id)!;
    const nAncla = (espina.get(canon.id) ?? []).length;
    for (const b of (byFamily.get(f.id) ?? []).filter((x) => nOf.get(x.level_id) !== anchorN)) {
      const k = (espina.get(b.id) ?? []).length;
      if (k > nAncla) masQueElAncla++;
      else if (k === nAncla) igual++;
      else menos++;
    }
  }
  console.log(`niveles derivados con MÁS peldaños que el ancla ... ${masQueElAncla}  (perderían la diferencia)`);
  console.log(`niveles derivados con los MISMOS ................. ${igual}`);
  console.log(`niveles derivados con MENOS ...................... ${menos}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
