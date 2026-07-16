/**
 * swim-model-ab.ts — A/B de MODELO para el generador de natación: la MISMA
 * coordenada de umbral (Z4) generada con gpt-5 (prod actual) vs gpt-5.6-terra
 * (equilibrio, moderno) vs gpt-5.6-sol (frontera), para decidir si un modelo más
 * moderno produce sesiones menos formulaicas ("menos tontas") sin regresiones.
 * Mismo prompt/notas → solo varía el modelo. NO siembra nada.
 * Vuelca markdown a docs/specs/eje2-contenido/ab-modelos-5.6.md para el entrenador-juez.
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/swim-model-ab.ts
 *   MODELS=gpt-5,gpt-5.6-sol (opcional) para acotar.
 */
import "dotenv/config";
import { writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { generateSwimSession, type SwimGenParams, type SwimSessionProposal } from "@/lib/ai/swim-generator";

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

const MODELS = (process.env.MODELS ?? "gpt-5,gpt-5.6-terra,gpt-5.6-sol")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

interface Res {
  coord: string;
  model: string;
  proposal?: SwimSessionProposal;
  secs: number;
  error?: string;
}

function segLines(p: SwimSessionProposal): string {
  return p.segments
    .map((s) => {
      const tags = [s.stroke, s.mode, (s.equipment ?? []).join("+")].filter(Boolean).join(" · ");
      return `  - **[${s.role}]**${tags ? ` _(${tags})_` : ""} \`${s.text}\`${s.note ? ` · ${s.note}` : ""}`;
    })
    .join("\n");
}

async function main() {
  const results: Res[] = [];
  for (const c of COORDS) {
    for (const model of MODELS) {
      console.log("\n" + "=".repeat(74));
      console.log(`▶ ${c.label}  ·  MODELO: ${model}`);
      console.log("=".repeat(74));
      const t0 = Date.now();
      try {
        const p = await generateSwimSession(supa, c, { modelId: model, timeoutMs: 240000 });
        const secs = (Date.now() - t0) / 1000;
        for (const s of p.segments) {
          const tags = [s.stroke, s.mode, (s.equipment ?? []).join("+")].filter(Boolean).join(" · ");
          console.log(`  [${s.role}]${tags ? "  (" + tags + ")" : ""}  ${s.text}`);
        }
        console.log(`  ── vol ${p.total_volume_m}m · Z4 ${p.main_zone_volume_m}m · ${secs.toFixed(0)}s · avisos ${p.warnings.length}`);
        console.log(`  Rationale: ${p.rationale.slice(0, 240)}`);
        results.push({ coord: c.label, model, proposal: p, secs });
      } catch (e) {
        console.log(`  ✗ ERROR: ${(e as Error).message}`);
        results.push({ coord: c.label, model, secs: (Date.now() - t0) / 1000, error: (e as Error).message });
      }
    }
  }

  // Volcado markdown para el entrenador-juez.
  const lines: string[] = [
    `# A/B de modelo — generador de natación (Z4) · gpt-5 vs GPT-5.6`,
    ``,
    `> Misma coordenada/prompt; solo varía el modelo. NADA sembrado. Modelos: ${MODELS.join(", ")}.`,
    ``,
  ];
  for (const c of COORDS) {
    lines.push(`## ${c.label}`, ``);
    for (const model of MODELS) {
      const r = results.find((x) => x.coord === c.label && x.model === model);
      lines.push(`### ${model}`);
      if (!r?.proposal) {
        lines.push(`**ERROR:** ${r?.error ?? "?"}`, ``);
        continue;
      }
      const p = r.proposal;
      lines.push(
        `- vol **${p.total_volume_m}m** · Z4 **${p.main_zone_volume_m}m** · ${r.secs.toFixed(0)}s · avisos ${p.warnings.length}`,
        ``,
        segLines(p),
        ``,
        `**Rationale:** ${p.rationale}`,
        ``,
      );
    }
    lines.push(`---`, ``);
  }
  const outDir = resolve(process.cwd(), "docs/specs/eje2-contenido");
  mkdirSync(outDir, { recursive: true });
  const outPath = resolve(outDir, "ab-modelos-5.6.md");
  writeFileSync(outPath, lines.join("\n"), "utf8");

  console.log("\n" + "=".repeat(74));
  console.log(`A/B de modelo — nada sembrado. Volcado para el juez:\n  ${outPath}`);
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
