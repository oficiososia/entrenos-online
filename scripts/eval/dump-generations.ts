/**
 * Vuelca generaciones REALES (config de prod) junto a la versión del coach, para
 * JUICIO MANUAL (yo, Claude) — sin ruido de LLM-judge (el juez es el humano/Claude).
 *
 * A/B de modelo: genera la MISMA columna + escaleras con cada modelo de MODELS
 * (def: gpt-5-mini vs gpt-5 vs gpt-5.6-terra) para decidir si "gpt-5 sin mini"
 * (o 5.6) mejora el contenido de catálogo. Vuelca markdown para lectura.
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/dump-generations.ts
 *   MODELS=gpt-5-mini,gpt-5 (opcional) para acotar.
 */

import "dotenv/config";
import { writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { generateColumnProposal, generateLadderProposal } from "@/lib/ai/catalog-generators";
import type { DisciplineCode } from "@/lib/workouts/parser";

const MODELS = (process.env.MODELS ?? "gpt-5-mini,gpt-5,gpt-5.6-terra")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

function sb(): SupabaseClient<Database> {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );
}

async function fetchColumn(c: SupabaseClient<Database>, disc: string, zone: string, obj: string) {
  const { data } = await c
    .from("workout_blocks")
    .select(
      "athlete_levels!inner(n), disciplines!inner(code), zones!inner(code), objectives!inner(code), workouts(description, variation_index)",
    )
    .eq("disciplines.code", disc)
    .eq("zones.code", zone)
    .eq("objectives.code", obj);
  const byLevel = new Map<number, { base: string; ladder: Array<{ idx: number; text: string }> }>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const r of (data ?? []) as any[]) {
    const n = (Array.isArray(r.athlete_levels) ? r.athlete_levels[0] : r.athlete_levels)?.n;
    const ws = (Array.isArray(r.workouts) ? r.workouts : [])
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .map((w: any) => ({ idx: w.variation_index, text: (w.description ?? "").trim() }))
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .filter((w: any) => w.text)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .sort((a: any, b: any) => a.idx - b.idx);
    if (n) byLevel.set(n, { base: ws[0]?.text ?? "", ladder: ws });
  }
  return byLevel;
}

async function main() {
  const c = sb();
  const out: string[] = [];
  const log = (s = "") => {
    console.log(s);
    out.push(s);
  };

  log(`# A/B de modelo — generadores de CATÁLOGO (columna + escalera) · para juicio de Claude`);
  log(`> Modelos: ${MODELS.join(", ")}. Misma ancla/coach como referencia. NADA sembrado.`);

  // ---- COLUMNA: carrera Z4 desarrollo_habilidad ----
  const colDisc = "carrera",
    colZone = "Z4",
    colObj = "desarrollo_habilidad";
  const col = await fetchColumn(c, colDisc, colZone, colObj);
  const max = col.get(10)?.base ?? "";
  log(`\n## COLUMNA · ${colDisc} ${colZone} ${colObj}`);
  log(`N10 (ancla dada): ${max}`);
  log(`\n### REAL coach (N1..N9)`);
  for (let n = 1; n <= 9; n++) log(`N${n}: ${col.get(n)?.base ?? "(vacío)"}`);
  for (const model of MODELS) {
    const t0 = Date.now();
    try {
      const gen = await generateColumnProposal(
        c,
        { discipline_code: colDisc, zone_code: colZone, objective_code: colObj, max_text: max },
        { modelId: model, timeoutMs: 150_000 },
      );
      const secs = ((Date.now() - t0) / 1000).toFixed(0);
      const byLevel = new Map(gen.levels.map((l) => [l.level_n, l.text]));
      log(`\n### ${model} (${secs}s)`);
      for (let n = 1; n <= 9; n++) log(`N${n}: ${byLevel.get(n) ?? "(falta)"}`);
      log(`_rationale:_ ${gen.rationale}`);
    } catch (e) {
      log(`\n### ${model} — ✗ ERROR: ${(e as Error).message}`);
    }
  }

  // ---- ESCALERAS ----
  const ladders: Array<[DisciplineCode, string, string, number]> = [
    ["carrera", "Z4", "desarrollo_habilidad", 10],
    ["natacion", "Z6", "desarrollo_habilidad", 10],
  ];
  for (const [disc, zone, obj, level] of process.env.COLUMN_ONLY ? [] : ladders) {
    const column = await fetchColumn(c, disc, zone, obj);
    const cell = column.get(level);
    log(`\n## ESCALERA · ${disc} ${zone} ${obj} N${level}`);
    if (!cell) {
      log("(celda sin datos)");
      continue;
    }
    const target = cell.ladder[0]?.text ?? cell.base;
    log(`Referencia (peldaño 1): ${target}`);
    log(`\n### REAL coach (peldaños)`);
    for (const w of cell.ladder) log(`P${w.idx}: ${w.text}`);
    for (const model of MODELS) {
      const t0 = Date.now();
      try {
        const gen = await generateLadderProposal(
          c,
          { discipline_code: disc, zone_code: zone, objective_code: obj, level_n: level, target_text: target },
          { modelId: model, timeoutMs: 150_000 },
        );
        const secs = ((Date.now() - t0) / 1000).toFixed(0);
        log(`\n### ${model} (${secs}s)`);
        for (const p of gen.peldanos) log(`P${p.peldano}: ${p.text}`);
        log(`_rationale:_ ${gen.rationale}`);
      } catch (e) {
        log(`\n### ${model} — ✗ ERROR: ${(e as Error).message}`);
      }
    }
  }

  const outDir = resolve(process.cwd(), "docs/specs/eje2-contenido");
  mkdirSync(outDir, { recursive: true });
  const outPath = resolve(outDir, "ab-mini-vs-gpt5.md");
  writeFileSync(outPath, out.join("\n"), "utf8");
  console.log(`\nDump completado → ${outPath}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
