/**
 * EN VIVO — ¿sale ya el calentamiento como BLOQUE COMPLETO CON SERIES?
 *
 * Llama al camino REAL (`proposeSwimWarmups`, la tool `propose_swim_warmups`)
 * en tres coordenadas de natación, y pega al lado un calentamiento REAL suyo
 * de la MISMA zona principal, sacado de su histórico. Él juzga leyendo.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_series-cal-vivo.ts
 *
 * ── QUÉ ESCRIBE ──────────────────────────────────────────────────────────────
 * En BD: **NADA** salvo `ai_usage` (el registro de coste, por el camino que ya
 * existe). En disco: el markdown para él.
 *
 * ── POR QUÉ `usageUserId` Y `run_id` ─────────────────────────────────────────
 * `recordAiUsage` resuelve el usuario del contexto de request y, fuera de él,
 * se rinde EN SILENCIO: sin `usageUserId` esto gastaría dinero real sin dejar
 * rastro en la pantalla de consumo. El `run_id` permite volver y leer cuánto
 * costó ESTA tanda. Mismo patrón que `scripts/eval/variantes-agente.ts`.
 */

import "dotenv/config";
import { readFileSync, writeFileSync } from "node:fs";

import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { proposeSwimWarmups } from "@/lib/ai/swim/warmup-proposals";
import { seriesDeCalentamiento } from "@/lib/ai/swim/warmup-series";
import { stringifyStructure } from "@/lib/workouts/stringify";
import { summarizeWorkload } from "@/lib/workouts/progression";

/** El coach. El gasto se le imputa a él porque es su catálogo. */
const COACH = "9388b85d-83e4-49c9-8627-af64c789cb37";
const RUN_ID =
  process.env.WARMUP_RUN_ID ?? `cal-series-${Math.floor(Math.random() * 90000) + 10000}`;
const SALIDA = "scripts/eval/_series-cal-vivo.md";

const HISTORICO = "C:/Users/migue/Desktop/historico-tp";
const PARES = `${HISTORICO}/analisis-zona-calentamiento/natacion/pares.json`;
const RECOMPUESTOS = "scripts/tmp-calentamientos-recompuestos.json";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

/* ========================================================================== */
/* Las coordenadas — las tres zonas con más calentamientos suyos comparables   */
/* ========================================================================== */

interface Caso {
  zona: string;
  /** Metros del calentamiento. Su banda medida es 1.300-2.100, objetivo 1.600. */
  metros: number;
  nivel: number;
  volumenPrincipalM: number;
}

const CASOS: Caso[] = [
  { zona: "Z3", metros: 1600, nivel: 5, volumenPrincipalM: 2400 },
  { zona: "Z4", metros: 1600, nivel: 5, volumenPrincipalM: 2400 },
  { zona: "Z6", metros: 2000, nivel: 8, volumenPrincipalM: 3000 },
];

/* ========================================================================== */
/* El suyo, de la misma zona                                                   */
/* ========================================================================== */

interface Par {
  fecha: string;
  zona_principal: string;
  literal_principal: string;
  preparacion: string[];
  activacion: string[];
}
interface Forma {
  fechas: string[];
  metros_total: number;
  n_series: number;
  series: Array<{ pos: number; texto: string; metros: number; rol: string }>;
}

/**
 * Un calentamiento REAL suyo para esa zona. Se cruza por FECHA: `pares.json`
 * sabe la zona del principal, y los recompuestos saben las series. Se prefiere
 * el que más se acerque en metros al caso, para que la comparación sea justa.
 */
function suyoDeLaZona(zona: string, metrosObjetivo: number) {
  const pares: Par[] = JSON.parse(readFileSync(PARES, "utf8"));
  const recompuestos: { formas: Forma[] } = JSON.parse(readFileSync(RECOMPUESTOS, "utf8"));
  const fechasDeLaZona = new Set(
    pares.filter((p) => p.zona_principal === zona).map((p) => p.fecha),
  );
  const candidatas = recompuestos.formas.filter((f) =>
    f.fechas.some((d) => fechasDeLaZona.has(d)),
  );
  if (candidatas.length === 0) return null;
  candidatas.sort(
    (a, b) =>
      Math.abs(a.metros_total - metrosObjetivo) - Math.abs(b.metros_total - metrosObjetivo) ||
      b.n_series - a.n_series,
  );
  const forma = candidatas[0];
  const fecha = forma.fechas.find((d) => fechasDeLaZona.has(d))!;
  const par = pares.find((p) => p.fecha === fecha && p.zona_principal === zona)!;
  return { forma, fecha, principal: par.literal_principal };
}

/* ========================================================================== */

async function main() {
  const soloCaso = process.argv.find((a) => a.startsWith("--zona="))?.split("=")[1];
  const casos = soloCaso ? CASOS.filter((c) => c.zona === soloCaso) : CASOS;

  const lineas: string[] = [];
  lineas.push("# Calentamientos de natación EN VIVO — ¿bloques con series?\n");
  lineas.push(
    `> Generado por el camino real (\`propose_swim_warmups\` → \`generateSwimBlock\`), ` +
      `modelo por defecto de \`swim_session\`. \`run_id\` = \`${RUN_ID}\`.\n`,
  );
  lineas.push(
    "> Al lado de cada propuesta, un calentamiento REAL suyo de la MISMA zona principal " +
      "(cruce por fecha entre `analisis-zona-calentamiento/natacion/pares.json` y los " +
      "recompuestos del histórico). **El corte entre series de los suyos lo puso la " +
      "importación, no él.**\n",
  );

  let costeTotal = 0;
  let llamadas = 0;
  const resumen: Array<{ zona: string; metros: number; series: number[]; suyas: number }> = [];

  for (const caso of casos) {
    const esperado = seriesDeCalentamiento(caso.metros);
    const suyo = suyoDeLaZona(caso.zona, caso.metros);

    console.error(`→ ${caso.zona} · ${caso.metros} m · N${caso.nivel} …`);
    const t0 = Date.now();
    const res = await proposeSwimWarmups(
      db,
      {
        kind: "warmup",
        meters_m: caso.metros,
        mainZone: caso.zona,
        mainVolumeM: caso.volumenPrincipalM,
        level_n: caso.nivel,
        pool_length_m: 25,
        count: 2, // el mínimo que admite la función
      },
      {
        usageTool: "propose_swim_warmups",
        usageUserId: COACH,
        usageMetadata: { run_id: RUN_ID, eval: "series-calentamiento" },
      },
    );
    const segs = Math.round((Date.now() - t0) / 1000);

    lineas.push(`\n---\n\n## ${caso.zona} · ${caso.metros} m · N${caso.nivel}\n`);
    lineas.push(
      `Doctrina pedida: **${esperado.objetivo}-${esperado.maximo} series** de ~${esperado.metrosPorSerie} m ` +
        `(\`lib/ai/swim/warmup-series.ts\`). Generado en ${segs} s.\n`,
    );

    const nSeries: number[] = [];
    for (const p of res.proposals) {
      const total = summarizeWorkload(p.structure).total_distance_m;
      const texto = stringifyStructure(p.structure, "natacion");
      const series = texto
        .split(/\n+/)
        .map((l) => l.trim())
        .filter(Boolean);
      nSeries.push(p.segments.length);
      lineas.push(`\n### GENERADO — ${p.variantLabel} · ${total} m · ${p.segments.length} series\n`);
      lineas.push("```");
      p.segments.forEach((s, i) => {
        const extra = [
          s.stroke ?? null,
          s.mode ?? null,
          (s.equipment ?? []).length > 0 ? (s.equipment ?? []).join("+") : null,
        ]
          .filter(Boolean)
          .join(" · ");
        lineas.push(`${i + 1}. ${s.text}${extra ? `   [${extra}]` : ""}`);
        if (s.note) lineas.push(`   nota: ${s.note}`);
      });
      lineas.push("```");
      lineas.push(`\nParseado (lo que ve el motor):\n`);
      lineas.push("```");
      lineas.push(...series);
      lineas.push("```");
      if (p.rationale) lineas.push(`\n*Razonamiento:* ${p.rationale}\n`);
      const fallos = p.comprobaciones.filter((c) => c.estado === "aviso");
      if (fallos.length > 0) {
        lineas.push(`
Comprobaciones con AVISO:
`);
        for (const c of fallos) lineas.push(`- **${c.titulo}** — ${c.detalle}`);
        lineas.push("");
      }
      if (p.warnings.length > 0) {
        lineas.push(`\nAvisos: ${p.warnings.map((w) => `\`${w}\``).join(" · ")}\n`);
      }
    }

    if (res.warnings.length > 0) {
      lineas.push(`\nAvisos de la tanda: ${res.warnings.join(" · ")}\n`);
    }

    if (suyo) {
      lineas.push(
        `\n### SUYO, misma zona — ${suyo.fecha} · ${suyo.forma.metros_total} m · ${suyo.forma.n_series} series\n`,
      );
      lineas.push("```");
      for (const s of suyo.forma.series) {
        lineas.push(`${s.pos}. ${s.texto}   [${s.metros} m · ${s.rol}]`);
      }
      lineas.push("```");
      lineas.push(`\n*Su principal ese día:* \`${suyo.principal}\`\n`);
    } else {
      lineas.push(`\n### SUYO, misma zona\n\nNo hay ninguno cruzable para ${caso.zona}.\n`);
    }

    costeTotal += res.coste?.costUsd ?? 0;
    llamadas += res.coste?.llamadas ?? res.proposals.length;
    if ((res.coste?.sinRegistrar ?? 0) > 0) {
      console.error(
        `   ⚠ ${res.coste?.sinRegistrar} llamada(s) NO quedaron apuntadas en ai_usage`,
      );
    }
    resumen.push({
      zona: caso.zona,
      metros: caso.metros,
      series: nSeries,
      suyas: suyo?.forma.n_series ?? 0,
    });
  }

  lineas.push("\n---\n\n## Resumen\n");
  lineas.push("| zona | metros | series generadas | series suyas (misma zona) |");
  lineas.push("|---|---|---|---|");
  for (const r of resumen) {
    lineas.push(`| ${r.zona} | ${r.metros} | ${r.series.join(", ")} | ${r.suyas || "—"} |`);
  }
  lineas.push(
    `\n**Coste**: ${llamadas} llamadas, ${costeTotal.toFixed(4)} USD. ` +
      `Registrado en \`ai_usage\` con \`run_id = ${RUN_ID}\`.\n`,
  );

  writeFileSync(SALIDA, lineas.join("\n"), "utf8");
  console.error(`\nEscrito ${SALIDA} — ${llamadas} llamadas, ${costeTotal.toFixed(4)} USD`);
  console.log(lineas.join("\n"));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
