/**
 * SOLO LECTURA — RECONOCIMIENTO de las dos celdas etiquetadas por él.
 *
 * Vuelca a `scripts/eval/_escalado-corpus.json` los 200 peldaños de
 *   · ciclismo · Z6 · desarrollo_activar   (D.A)
 *   · ciclismo · Z6 · desarrollo_habilidad (D.MA)
 * con nivel (N1..N10) y peldaño (variation_index) — la coordenada que ÉL puso
 * en el título del export de TrainingPeaks (`10N.TOP-Z6.D.A`).
 *
 * También responde: ¿tienen estas familias `scaling_rule`? Sin ella
 * `propagateFamily` ABORTA (`code: "no_scaling_rule"`).
 *
 * PostgREST corta en 1.000 filas y `.limit()` no lo levanta: todo con `.range()`.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_escalado-recon.ts
 */
import { writeFileSync } from "node:fs";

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

const CELDAS = [
  { disciplina: "ciclismo", zona: "Z6", objetivo: "desarrollo_activar" },
  { disciplina: "ciclismo", zona: "Z6", objetivo: "desarrollo_habilidad" },
  { disciplina: "ciclismo", zona: "Z6", objetivo: "mantenimiento" },
];

async function main() {
  const D = (await db.from("disciplines").select("id,code")).data!;
  // OJO: `zones` es POR DISCIPLINA (24 filas, no 8). Buscar por `code` a secas
  // devuelve la Z6 de natación aunque pidas ciclismo — y la consulta sale vacía.
  const Z = (await db.from("zones").select("id,code,discipline_id")).data!;
  const O = (await db.from("objectives").select("id,code")).data!;
  const L = (await db.from("athlete_levels").select("id,n")).data!;
  const nivelDe = Object.fromEntries(L.map((x) => [x.id as number, x.n as number]));

  const salida: Record<string, unknown> = { generado: new Date().toISOString(), celdas: [] };

  for (const c of CELDAS) {
    const did = D.find((d) => d.code === c.disciplina)!.id;
    const zid = Z.find((z) => z.code === c.zona && z.discipline_id === did)!.id;
    const oid = O.find((o) => o.code === c.objetivo)!.id;

    const bloques = await pagina<Record<string, unknown>>((a, b) =>
      db
        .from("workout_blocks")
        .select("id,level_id,progression_mechanic,level_locked,owner_user_id")
        .eq("discipline_id", did)
        .eq("zone_id", zid)
        .eq("objective_id", oid)
        .order("id")
        .range(a, b),
    );

    const fams = await pagina<Record<string, unknown>>((a, b) =>
      db
        .from("workout_families")
        .select("id,name,canonical_block_id,scaling_rule,owner_user_id,notes")
        .eq("discipline_id", did)
        .eq("zone_id", zid)
        .eq("objective_id", oid)
        .range(a, b),
    );

    const ids = bloques.map((b) => b.id as number);
    const ws = ids.length
      ? await pagina<Record<string, unknown>>((a, b) =>
          db
            .from("workouts")
            .select(
              "id,block_id,description,variation_index,source,hardness,zone_amount,pieces,longest_bout,recovery_amount,density,continuity,measure_unit,peldano_locked,structure",
            )
            .in("block_id", ids)
            .order("id")
            .range(a, b),
        )
      : [];

    console.log(`\n=== ${c.disciplina} · ${c.zona} · ${c.objetivo}`);
    console.log(`  bloques (niveles): ${bloques.length} → N${bloques.map((b) => nivelDe[b.level_id as number]).sort((x, y) => x - y).join(", N")}`);
    console.log(`  familias: ${fams.length}`);
    for (const f of fams) {
      console.log(
        `    familia ${f.id} · name=${JSON.stringify(f.name)} · canonical_block_id=${f.canonical_block_id} · ` +
          `scaling_rule=${f.scaling_rule === null ? "NULL  ← la propagación ABORTA" : JSON.stringify(f.scaling_rule)}`,
      );
    }
    const porNivel = new Map<number, number>();
    for (const w of ws) {
      const b = bloques.find((x) => x.id === w.block_id)!;
      const n = nivelDe[b.level_id as number]!;
      porNivel.set(n, (porNivel.get(n) ?? 0) + 1);
    }
    console.log(`  peldaños: ${ws.length} → ` + [...porNivel.entries()].sort((a, b) => a[0] - b[0]).map(([n, k]) => `N${n}:${k}`).join(" "));
    const fuentes = new Map<string, number>();
    for (const w of ws) fuentes.set(String(w.source), (fuentes.get(String(w.source)) ?? 0) + 1);
    console.log(`  source: ` + [...fuentes.entries()].map(([s, k]) => `${s}=${k}`).join(" "));

    (salida.celdas as unknown[]).push({
      ...c,
      familias: fams,
      bloques: bloques.map((b) => ({ ...b, n: nivelDe[b.level_id as number] })),
      peldanos: ws.map((w) => ({
        ...w,
        n: nivelDe[bloques.find((x) => x.id === w.block_id)!.level_id as number],
      })),
    });
  }

  writeFileSync("scripts/eval/_escalado-corpus.json", JSON.stringify(salida, null, 1), "utf8");
  console.log("\nvolcado → scripts/eval/_escalado-corpus.json");
}

void main();
