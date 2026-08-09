/**
 * swim-effort-ab.ts — A/B de ESFUERZO de razonamiento para el generador de
 * natación: la MISMA coordenada generada con SWIM_REASONING_EFFORT='low'
 * (default actual, anti-cuelgue) vs 'medium' (default original de gpt-5),
 * para que el coach decida si LOW pierde calidad visible respecto a MEDIUM.
 *
 * NO siembra nada. Vuelca markdown a docs/specs/eje2-contenido/ab-swim-effort.md.
 *
 *   npx --yes @dotenvx/dotenvx run -f .env.local -- \
 *     npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/swim-effort-ab.ts
 *
 * Funciona porque generateSwimObject lee process.env.SWIM_REASONING_EFFORT en
 * TIEMPO DE LLAMADA (no de carga del módulo): basta con setear el env entre
 * las dos invocaciones dentro del mismo proceso.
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

/** Coordenada fija del A/B — misma en ambas ramas. */
const COORD: SwimGenParams = {
  objective_code: "desarrollo_progresion",
  zone_code: "Z4",
  level_n: 5,
  pool_length_m: 25,
  equipment_available: ["palas", "pull_buoy"],
  stroke_focus: "crol",
  methodologyCode: "cejuela",
  notes: [
    'SERIE DE UMBRAL (Z4 = umbral, ritmo CSS/T-pace). El MAIN acumula ~900-1100 m en Z4.',
    'Formas válidas: 4-6x200 r=20", 3-4x300 r=25", 2-3x400 r=30".',
    'PROGRESION REAL: la serie principal debe CONSTRUIR hacia el maximo volumen/intensidad de la zona.',
    'DESCANSOS en MULTIPLES DE 5". Pre-serie de activacion que toque Z4. Vuelta a la calma >=300 m.',
    'Material disponible: palas y pull_buoy — usalos con criterio, no en todo.',
  ].join(' '),
};

const EFFORTS: Array<'low' | 'medium'> = ['low', 'medium'];

interface RunResult {
  effort: 'low' | 'medium';
  proposal?: SwimSessionProposal;
  secs: number;
  error?: string;
}

function segLines(p: SwimSessionProposal): string {
  return p.segments
    .map((s) => {
      const tags = [s.stroke, s.mode, (s.equipment ?? []).join('+')].filter(Boolean).join(' · ');
      return `  - **[${s.role}]**${tags ? ` _(${tags})_` : ''} \`${s.text}\`${s.note ? ` · _${s.note}_` : ''}`;
    })
    .join('\n');
}

async function runWithEffort(effort: 'low' | 'medium'): Promise<RunResult> {
  // generateSwimObject lee process.env.SWIM_REASONING_EFFORT en tiempo de llamada.
  process.env.SWIM_REASONING_EFFORT = effort;

  const t0 = Date.now();
  try {
    const proposal = await generateSwimSession(supa, COORD, { timeoutMs: 180_000 });
    const secs = (Date.now() - t0) / 1000;
    return { effort, proposal, secs };
  } catch (e) {
    return { effort, secs: (Date.now() - t0) / 1000, error: (e as Error).message };
  }
}

async function main() {
  const results: RunResult[] = [];

  for (const effort of EFFORTS) {
    console.log('\n' + '='.repeat(74));
    console.log(`▶ ESFUERZO: ${effort.toUpperCase()}`);
    console.log('='.repeat(74));

    const r = await runWithEffort(effort);
    results.push(r);

    if (r.proposal) {
      const p = r.proposal;
      for (const s of p.segments) {
        const tags = [s.stroke, s.mode, (s.equipment ?? []).join('+')].filter(Boolean).join(' · ');
        console.log(`  [${s.role}]${tags ? '  (' + tags + ')' : ''}  ${s.text}`);
        if (s.note) console.log(`    note: ${s.note}`);
      }
      console.log(
        `  ── vol ${p.total_volume_m}m · Z4 ${p.main_zone_volume_m}m · ${r.secs.toFixed(1)}s · avisos ${p.warnings.length}`,
      );
      if (p.warnings.length > 0) {
        for (const w of p.warnings) console.log(`  ⚠ ${w}`);
      }
      console.log(`  Rationale: ${p.rationale.slice(0, 300)}`);
    } else {
      console.log(`  ✗ ERROR: ${r.error}`);
    }
  }

  // Resumen de tiempos en consola.
  console.log('\n' + '='.repeat(74));
  console.log('RESUMEN TIEMPOS:');
  for (const r of results) {
    const vol = r.proposal
      ? `${r.proposal.total_volume_m}m total, Z4=${r.proposal.main_zone_volume_m}m`
      : 'ERROR';
    console.log(`  ${r.effort.toUpperCase().padEnd(8)} ${r.secs.toFixed(1)}s   ${vol}`);
  }

  // Volcado markdown para el entrenador-juez.
  const lines: string[] = [
    `# A/B esfuerzo de razonamiento — generador de natación`,
    ``,
    `> Coordenada fija: objetivo \`desarrollo_progresion\` · Z4 umbral · N5 · 25m · crol · palas+pull_buoy.`,
    `> Solo varía \`SWIM_REASONING_EFFORT\`: **LOW** (default anti-cuelgue) vs **MEDIUM** (default original gpt-5).`,
    `> Generado: ${new Date().toISOString()}. NADA sembrado.`,
    ``,
    `## Resumen de tiempos`,
    ``,
    `| Effort | Tiempo (s) | Vol total | Z4 (main) | Avisos |`,
    `|--------|-----------|-----------|-----------|--------|`,
  ];

  for (const r of results) {
    const p = r.proposal;
    lines.push(
      `| **${r.effort}** | ${r.secs.toFixed(1)} s | ${p ? p.total_volume_m + ' m' : '—'} | ${p ? p.main_zone_volume_m + ' m' : '—'} | ${p ? p.warnings.length : 'ERROR'} |`,
    );
  }

  lines.push(``, `---`, ``);

  for (const r of results) {
    lines.push(`## ${r.effort.toUpperCase()}`, ``);
    if (!r.proposal) {
      lines.push(`**ERROR:** ${r.error ?? 'desconocido'}`, ``);
      continue;
    }
    const p = r.proposal;
    lines.push(
      `**Tiempo:** ${r.secs.toFixed(1)} s · **Vol total:** ${p.total_volume_m} m · **Z4 (main):** ${p.main_zone_volume_m} m · **Avisos:** ${p.warnings.length}`,
      ``,
      `### Segmentos`,
      ``,
      segLines(p),
      ``,
    );
    if (p.warnings.length > 0) {
      lines.push(`### Avisos`, ``);
      for (const w of p.warnings) lines.push(`- ${w}`);
      lines.push(``);
    }
    lines.push(`### Rationale`, ``, p.rationale, ``, `---`, ``);
  }

  const outDir = resolve(process.cwd(), 'docs/specs/eje2-contenido');
  mkdirSync(outDir, { recursive: true });
  const outPath = resolve(outDir, 'ab-swim-effort.md');
  writeFileSync(outPath, lines.join('\n'), 'utf8');

  console.log(`\nVuelco para el juez: ${outPath}`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
