/**
 * BLOQUES POR COORDENADA — LA VÁLVULA. SOLO LECTURA.
 *
 * Dos cabos sueltos de la sonda anterior:
 *
 *  (1) FALSO POSITIVO A DESCARTAR. En `natacion|Z7|*` la heurística del nombre
 *      contó 7 y 5 "conceptos" por coordenada. Pero esos nombres ("+-300metros",
 *      "+-400metros"…) no llevan sufijo ' N<d>', así que la heurística no los
 *      recortó: pueden ser UN concepto con el nombre puesto por nivel. Se
 *      comprueba imprimiendo nivel por nivel.
 *
 *  (2) Si el esquema impide dos bloques en la misma coordenada, ¿dónde mete hoy
 *      el entrenador la variedad? En los PELDAÑOS (varios `workouts` por bloque)
 *      y en las COLGADAS (variation_index NULL). Se mide el reparto — es la
 *      válvula de escape que ya existe, y dice cuánta presión aguanta.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_bloques-por-coordenada-valvula.ts
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

async function pageAll<T>(table: string, cols: string, orderCol = "id"): Promise<T[]> {
  const out: T[] = [];
  for (let f = 0; ; f += 1000) {
    const { data, error } = await db.from(table).select(cols).order(orderCol).range(f, f + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...((data ?? []) as unknown as T[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

interface B {
  id: number;
  discipline_id: number;
  zone_id: number;
  objective_id: number;
  level_id: number;
  family_id: string | null;
  name: string | null;
}
interface W {
  id: number;
  block_id: number;
  variation_index: number | null;
  parent_workout_id: number | null;
  description: string | null;
}

async function main() {
  const blocks = await pageAll<B>(
    "workout_blocks",
    "id,discipline_id,zone_id,objective_id,level_id,family_id,name",
  );
  const workouts = await pageAll<W>(
    "workouts",
    "id,block_id,variation_index,parent_workout_id,description",
  );
  const discs = await pageAll<{ id: number; code: string }>("disciplines", "id,code");
  const zs = await pageAll<{ id: number; code: string }>("zones", "id,code");
  const os = await pageAll<{ id: number; code: string }>("objectives", "id,code");
  const ls = await pageAll<{ id: number; n: number }>("athlete_levels", "id,n");
  const dC = new Map(discs.map((d) => [d.id, d.code]));
  const zC = new Map(zs.map((z) => [z.id, z.code]));
  const oC = new Map(os.map((o) => [o.id, o.code]));
  const lN = new Map(ls.map((l) => [l.id, l.n]));

  console.log("═".repeat(78));
  console.log("(1) natacion · Z7 — ¿un concepto por nivel, o varios conceptos?");
  console.log("═".repeat(78));
  console.log(`Población: los ${blocks.length} workout_blocks; se filtra natacion+Z7.`);
  for (const objetivo of ["desarrollo_generico", "mantenimiento"]) {
    const v = blocks
      .filter(
        (b) =>
          dC.get(b.discipline_id) === "natacion" &&
          zC.get(b.zone_id) === "Z7" &&
          oC.get(b.objective_id) === objetivo,
      )
      .sort((a, b) => (lN.get(a.level_id) ?? 0) - (lN.get(b.level_id) ?? 0));
    console.log(`\n  natacion · Z7 · ${objetivo} — ${v.length} bloques, familias: ${new Set(v.map((b) => b.family_id ?? "—")).size}`);
    for (const b of v) {
      console.log(`    N${String(lN.get(b.level_id)).padStart(2)} · block ${b.id} · ${JSON.stringify(b.name)} · fam=${b.family_id ? b.family_id.slice(0, 8) : "—"}`);
    }
  }

  console.log("\n" + "═".repeat(78));
  console.log("(2) LA VÁLVULA — dónde vive hoy la variedad, si no puede haber 2 bloques");
  console.log("═".repeat(78));
  const conTexto = workouts.filter((w) => (w.description ?? "").trim().length > 0);
  console.log(`Población: ${workouts.length} workouts (${conTexto.length} con texto no vacío) sobre ${blocks.length} bloques.`);

  const porBloque = new Map<number, W[]>();
  for (const w of conTexto) {
    const a = porBloque.get(w.block_id) ?? [];
    a.push(w);
    porBloque.set(w.block_id, a);
  }
  const repEspina = new Map<number, number>();
  const repColg = new Map<number, number>();
  let huerfanos = 0;
  for (const b of blocks) {
    const ws = porBloque.get(b.id) ?? [];
    const espina = ws.filter((w) => w.variation_index !== null).length;
    const colg = ws.filter((w) => w.variation_index === null).length;
    if (ws.length === 0) huerfanos++;
    repEspina.set(espina, (repEspina.get(espina) ?? 0) + 1);
    repColg.set(colg, (repColg.get(colg) ?? 0) + 1);
  }
  console.log(`\nBloques SIN ningún entreno con texto: ${huerfanos}`);
  console.log("\nPeldaños (espina, variation_index no nulo) por bloque:");
  for (const [k, v] of [...repEspina].sort((a, b) => a[0] - b[0])) {
    console.log(`  ${String(k).padStart(3)} peldaño(s): ${String(v).padStart(4)} bloques`);
  }
  console.log("\nColgadas (variation_index NULL) por bloque:");
  for (const [k, v] of [...repColg].sort((a, b) => a[0] - b[0])) {
    console.log(`  ${String(k).padStart(3)} colgada(s): ${String(v).padStart(4)} bloques`);
  }

  const totEspina = conTexto.filter((w) => w.variation_index !== null).length;
  const totColg = conTexto.filter((w) => w.variation_index === null).length;
  console.log(`\nTotales: ${totEspina} peldaños de espina + ${totColg} colgadas = ${totEspina + totColg}`);

  // Cuántos peldaños ve la pantalla de la celda: `peldanos[0]` es la SEMILLA de
  // la matriz — el resto siguen listados, pero la rejilla parte solo del primero.
  const conVariosPeldanos = [...porBloque.values()].filter(
    (ws) => ws.filter((w) => w.variation_index !== null).length > 1,
  ).length;
  console.log(
    `\nBloques con MÁS DE UN peldaño (la rejilla siembra solo de peldanos[0]): ${conVariosPeldanos}`,
  );

  console.log("\n" + "═".repeat(78));
  console.log("FIN — ninguna escritura ejecutada.");
  console.log("═".repeat(78));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
