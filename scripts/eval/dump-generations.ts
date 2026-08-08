/**
 * Vuelca generaciones REALES (config de prod) junto a la versión del coach, para
 * JUICIO MANUAL (el coach / entrenador-juez) — sin ruido de LLM-judge.
 *
 * ── A/B DE MODELO `workout_variation` (mini vs nano) ──────────────────────
 * QUÉ COMPARA: la MISMA columna (carrera Z4 desarrollo_habilidad, N1..N9) + las
 * MISMAS escaleras generadas con cada modelo de `MODELS`. El default de esta
 * batería es el A/B pedido por el coach: `gpt-5-mini` (modelo actual de la task
 * `workout_variation`, ver lib/ai/model-config.ts) vs `gpt-5-nano` (candidato
 * más barato). Ambos generadores (`generateColumnProposal` = task
 * workout_variation, `generateLadderProposal` = task workout_ladder) reciben el
 * modelo por `opts.modelId` → `openai(modelId)`, SIN tocar el default de prod.
 *
 * Para cada peldaño GENERADO se imprime su dureza MEDIDA (measureHardness sobre
 * el parseo) al lado del texto, de modo que la salida sea directamente
 * comparable en dureza entre modelos y contra la escalera real del coach —
 * la misma medida que usa scripts/eval/hardness-validate.ts sobre la BD.
 *
 * CÓMO SE CORRE (A/B mini vs nano, el default):
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/dump-generations.ts
 *   MODELS=gpt-5-mini,gpt-5-nano   (explícito; es el default)
 *   MODELS=gpt-5-mini,gpt-5        (opcional, otra comparación de modelo)
 *   COLUMN_ONLY=1                  (solo la columna, sin escaleras)
 *
 * SALIDA: docs/specs/eje2-contenido/ab-variation-mini-vs-nano.md — lista para
 * pasar al entrenador-juez (ver cabecera del A/B).
 */

import "dotenv/config";
import { writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { generateColumnProposal, generateLadderProposal } from "@/lib/ai/catalog-generators";
import { measureHardness } from "@/lib/workouts/hardness";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { isValidStructure, type WorkoutStructure } from "@/lib/workouts/structure";

const MODELS = (process.env.MODELS ?? "gpt-5-mini,gpt-5-nano")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

/**
 * Dureza MEDIDA de un texto de entreno (misma medida que hardness-validate.ts).
 * Devuelve un sufijo legible `[dureza X.XX · d X.XX · c X.XX]` o `[no medible]`
 * para colgarlo junto al peldaño en el markdown del juez.
 */
function hardnessTag(text: string, disc: DisciplineCode, zone: string): string {
  const parsed = parseWorkoutDescription(text, disc);
  if (parsed.status !== "parsed" || !parsed.structure || !isValidStructure(parsed.structure)) {
    return "[no parseable]";
  }
  const m = measureHardness(parsed.structure as WorkoutStructure, { targetZone: zone });
  if (!m.measurable) return "[no medible]";
  return `[dureza ${m.hardness.toFixed(2)} · d ${m.density.toFixed(2)} · c ${m.continuity.toFixed(2)}]`;
}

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

  log(`# A/B de modelo \`workout_variation\` — CATÁLOGO (columna + escalera) · para el entrenador-juez`);
  log(`> Modelos: ${MODELS.join(", ")}. Misma ancla/coach como referencia. NADA sembrado.`);
  log(`> Cada peldaño lleva su dureza MEDIDA \`[dureza · d(ensidad) · c(ontinuidad)]\` (misma medida que hardness-validate.ts).`);

  // ---- COLUMNA: carrera Z4 desarrollo_habilidad ----
  const colDisc = "carrera",
    colZone = "Z4",
    colObj = "desarrollo_habilidad";
  const col = await fetchColumn(c, colDisc, colZone, colObj);
  const max = col.get(10)?.base ?? "";
  log(`\n## COLUMNA · ${colDisc} ${colZone} ${colObj}`);
  log(`N10 (ancla dada): ${max} ${hardnessTag(max, colDisc as DisciplineCode, colZone)}`);
  log(`\n### REAL coach (N1..N9)`);
  for (let n = 1; n <= 9; n++) {
    const t = col.get(n)?.base ?? "";
    log(`N${n}: ${t || "(vacío)"}${t ? ` ${hardnessTag(t, colDisc as DisciplineCode, colZone)}` : ""}`);
  }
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
      for (let n = 1; n <= 9; n++) {
        const t = byLevel.get(n);
        log(`N${n}: ${t ?? "(falta)"}${t ? ` ${hardnessTag(t, colDisc as DisciplineCode, colZone)}` : ""}`);
      }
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
    log(`Referencia (peldaño 1): ${target} ${hardnessTag(target, disc, zone)}`);
    log(`\n### REAL coach (peldaños)`);
    for (const w of cell.ladder) log(`P${w.idx}: ${w.text} ${hardnessTag(w.text, disc, zone)}`);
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
        for (const p of gen.peldanos) log(`P${p.peldano}: ${p.text} ${hardnessTag(p.text, disc, zone)}`);
        log(`_rationale:_ ${gen.rationale}`);
      } catch (e) {
        log(`\n### ${model} — ✗ ERROR: ${(e as Error).message}`);
      }
    }
  }

  const outDir = resolve(process.cwd(), "docs/specs/eje2-contenido");
  mkdirSync(outDir, { recursive: true });
  const outPath = resolve(outDir, "ab-variation-mini-vs-nano.md");
  writeFileSync(outPath, out.join("\n"), "utf8");
  console.log(`\nDump completado → ${outPath}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
