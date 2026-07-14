/**
 * swim-model-ab.ts — A/B de MODELO para el generador de natación: la MISMA
 * coordenada de umbral (Z4) generada con gpt-5-mini (actual) vs gpt-5 (razonamiento
 * profundo), para decidir si un modelo más capaz produce sesiones menos
 * formulaicas ("menos tontas"). Mismo prompt/notas en ambos → solo varía el modelo.
 * NO siembra nada. gpt-5 es LENTO (reasoning) → timeout amplio.
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/swim-model-ab.ts
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { generateSwimSession, type SwimGenParams } from "@/lib/ai/swim-generator";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("Faltan env vars de Supabase");
const supa = createClient<Database>(url, key, { auth: { persistSession: false } });

const NOTES = [
  "SERIE DE UMBRAL (Z4 = umbral, ritmo CSS/T-pace). El MAIN acumula ~1350 m en Z4.",
  "Formas válidas: 3-5x400 r=20-30\", 6-8x200 r=15-20\", 8-12x100 r=10-15\".",
  "DESCANSOS en MÚLTIPLOS DE 5\". Todo el main en Z4 (Z1 solo como R= entre bloques).",
  "Pre-serie de activación que toque Z4. Vuelta a la calma >=300 m.",
  "VARÍA de verdad: no repitas siempre el mismo priming ni la misma forma de main.",
].join(" ");

const COORDS: Array<SwimGenParams & { label: string }> = [
  { label: "prog · N5 · 25m", zone_code: "Z4", objective_code: "desarrollo_progresion", level_n: 5, pool_length_m: 25, total_volume_m: 2700, methodologyCode: "cejuela", notes: NOTES },
  { label: "hab · N7 · 25m", zone_code: "Z4", objective_code: "desarrollo_habilidad", level_n: 7, pool_length_m: 25, total_volume_m: 3400, methodologyCode: "cejuela", notes: NOTES },
];

const MODELS = ["gpt-5-mini", "gpt-5"] as const;

async function main() {
  for (const c of COORDS) {
    for (const model of MODELS) {
      console.log("\n" + "=".repeat(74));
      console.log(`▶ ${c.label}  ·  MODELO: ${model}`);
      console.log("=".repeat(74));
      const t0 = Date.now();
      try {
        const p = await generateSwimSession(supa, c, { modelId: model, timeoutMs: 240000 });
        const secs = ((Date.now() - t0) / 1000).toFixed(0);
        for (const s of p.segments) {
          const tags = [s.stroke, s.mode, (s.equipment ?? []).join("+")].filter(Boolean).join(" · ");
          console.log(`  [${s.role}]${tags ? "  (" + tags + ")" : ""}  ${s.text}`);
        }
        console.log(`  ── vol ${p.total_volume_m}m · Z4 ${p.main_zone_volume_m}m · ${secs}s · avisos ${p.warnings.length}`);
        console.log(`  Rationale: ${p.rationale.slice(0, 240)}`);
      } catch (e) {
        console.log(`  ✗ ERROR: ${(e as Error).message}`);
      }
    }
  }
  console.log("\n(A/B de modelo — nada sembrado.)");
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
