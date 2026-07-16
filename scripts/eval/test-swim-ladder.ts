/**
 * test-swim-ladder.ts — Verifica `generateSwimLadder` (nuevo generador robusto de
 * escaleras de NATACIÓN): (1) unit-test del redondeo a piscina SIN LLM, (2) genera
 * de verdad las escaleras que FALLABAN con el genérico (Z6 y Z4) y comprueba que
 * TODA distancia es nadable (múltiplo de 25). Imprime los peldaños para juicio.
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/test-swim-ladder.ts
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { generateSwimLadder, roundSwimDistancesToPool } from "@/lib/ai/swim-generator";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import type { Step } from "@/lib/workouts/structure";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("Faltan env vars de Supabase");
const supa = createClient<Database>(url, key, { auth: { persistSession: false } });

/* ── 1. Unit-test del redondeo (sin LLM) ─────────────────────────────────── */
function unitTests(): boolean {
  const cases: Array<[string, string]> = [
    ["20x115Z6", "20x125Z6"],
    ['10x230Z6 r=45"', '10x225Z6 r=45"'],
    ["5x460Z4", "5x450Z4"],
    ["2x(200Z6 r=100Z1 + 8x50Z6)", "2x(200Z6 r=100Z1 + 8x50Z6)"], // ya válido
    ["16x1000Z4", "16x1000Z4"], // ya válido
  ];
  let ok = true;
  console.log("── Unit-test roundSwimDistancesToPool (piscina 25) ──");
  for (const [inp, exp] of cases) {
    const got = roundSwimDistancesToPool(inp, 25);
    const pass = got === exp;
    ok = ok && pass;
    console.log(`  ${pass ? "✓" : "✗"} "${inp}" → "${got}"${pass ? "" : `  (esperado "${exp}")`}`);
  }
  return ok;
}

/* ── 2. Comprobación de nadabilidad de un peldaño (determinista) ──────────── */
function badDistances(text: string, poolLen: number): number[] {
  const r = parseWorkoutDescription(text, "natacion");
  if (r.status !== "parsed" || !r.structure) return [-1]; // no parsea
  const bad: number[] = [];
  const visit = (steps: Step[]) => {
    for (const s of steps) {
      if (s.type === "repeat" && s.children) visit(s.children);
      else if (s.type === "interval" && s.distance_m && s.distance_m % poolLen !== 0) bad.push(s.distance_m);
    }
  };
  visit(r.structure.steps);
  return bad;
}

async function testLadder(label: string, params: Parameters<typeof generateSwimLadder>[1]) {
  const poolLen = params.pool_length_m ?? 25;
  console.log("\n" + "=".repeat(74));
  console.log(`▶ ${label}  (piscina ${poolLen}m)`);
  console.log(`  ref P1: ${params.target_text}`);
  console.log("=".repeat(74));
  const t0 = Date.now();
  try {
    const res = await generateSwimLadder(supa, params, { timeoutMs: 180000 });
    const secs = ((Date.now() - t0) / 1000).toFixed(0);
    let allSwimmable = true;
    for (const p of res.peldanos) {
      const bad = badDistances(p.text, poolLen);
      const flag = bad.length ? `  ✗ IN-NADABLE: ${bad.join(",")}` : "";
      if (bad.length) allSwimmable = false;
      console.log(`  P${String(p.peldano).padEnd(2)} [${String(p.volume_m).padStart(5)}m] ${p.text}${flag}`);
    }
    console.log(`  ── ${secs}s · objetivo ${res.target_volume_m}m · avisos ${res.warnings.length}`);
    if (res.warnings.length) for (const w of res.warnings) console.log(`     ⚠ ${w}`);
    console.log(`  ${allSwimmable ? "✅ TODAS las distancias son nadables (múltiplos de piscina)" : "❌ hay distancias in-nadables"}`);
    console.log(`  rationale: ${res.rationale}`);
  } catch (e) {
    console.log(`  ✗ ERROR: ${(e as Error).message}`);
  }
}

async function main() {
  const unitOk = unitTests();
  if (!unitOk) {
    console.log("\n✗ Unit-tests del redondeo FALLARON — abortando antes de gastar LLM.");
    process.exit(1);
  }
  console.log("✓ Unit-tests OK\n");

  // La que FALLÓ en el A/B (mini→in-nadable, gpt-5→timeout, terra→schema roto):
  await testLadder("natación · Z6 · desarrollo_habilidad · N10", {
    zone_code: "Z6",
    objective_code: "desarrollo_habilidad",
    level_n: 10,
    target_text: "3x(200Z6 r=100Z1 + 8x50Z6 c/1') R=200Z1",
    pool_length_m: 25,
    methodologyCode: "cejuela",
  });

  // Una Z4 de umbral (banda del eje 2):
  await testLadder("natación · Z4 · desarrollo_habilidad · N7", {
    zone_code: "Z4",
    objective_code: "desarrollo_habilidad",
    level_n: 7,
    target_text: "16x100Z4 r=15\"",
    pool_length_m: 25,
    methodologyCode: "cejuela",
  });

  console.log("\n(test de escalera de nado — nada sembrado)");
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
