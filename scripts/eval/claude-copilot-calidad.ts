/**
 * claude-copilot-calidad.ts — la batería de CALIDAD del copiloto (diseñar una
 * familia de 10 niveles) con Claude, 14-dic-2026. Port de la batería retirada
 * (`git show c13b94f9^:scripts/eval/copilot-quality-battery.ts`), con dos
 * cambios forzados por la migración:
 *   · el diseño va por salida estructurada (`generateObjectGuarded`), no por la
 *     herramienta OBLIGADA de antes: Opus/Sonnet 5.5 dan 400 con `tool_choice`
 *     forzado. `propose_family` ya no existe en producción (se retiró); esto
 *     mide la CALIDAD del modelo de `chat` con el mismo prompt del agente de
 *     biblioteca, no una herramienta viva;
 *   · el JUEZ es fijo y de Claude (Opus 5.5) y RE-JUZGA también las salidas
 *     guardadas de gpt-5 y gpt-5-mini (`_copilot-quality-gpt5.json`,
 *     `_copilot-quality-mini.json`), para comparar con la misma vara.
 * Misma rúbrica 1-5 y mismos 12 escenarios. No toca la base.
 *
 *   npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/claude-copilot-calidad.ts
 */

import "./shims/server-only-stub.cjs";

process.loadEnvFile("C:/Users/migue/Desktop/entrenos-online/.env.local");

import { readFileSync } from "node:fs";
import { z } from "zod";

import { generateObjectGuarded } from "@/lib/ai/generate-object-guarded";
import { LIBRARY_AGENT_SYSTEM_PROMPT } from "@/lib/ai/library-agent-prompt";
import { modelFor, modeloPorId } from "@/lib/ai/model-config";

import { esperarApuntes, etiquetar, gastoTotal, guardarLlamadas, instalarContador, LLAMADAS } from "./claude-contador";

instalarContador();

const TOPE = Number(process.env.TOPE ?? "4");
const PREVIOS = "C:/Users/migue/Desktop/entrenos-online/scripts/eval";

interface Scenario {
  id: string;
  request: string;
  discipline: "natacion" | "ciclismo" | "carrera";
  zone: string;
}

const SCENARIOS: Scenario[] = [
  { id: "run-z6-dev", discipline: "carrera", zone: "Z6", request: "Crea un entreno para desarrollo de Z6 de carrera, para todos los niveles." },
  { id: "swim-z4-thr", discipline: "natacion", zone: "Z4", request: "Diséñame un bloque de Z4 de natación, desarrollo de umbral, para todos los niveles." },
  { id: "bike-z2-base", discipline: "ciclismo", zone: "Z2", request: "Crea un entreno de Z2 de ciclismo, base aeróbica, para todos los niveles." },
  { id: "run-z5-vo2", discipline: "carrera", zone: "Z5", request: "Quiero un bloque de Z5 de carrera, VO2max, para todos los niveles." },
  { id: "swim-z1-tech", discipline: "natacion", zone: "Z1", request: "Crea un entreno de Z1 de natación, técnica suave, para todos los niveles." },
  { id: "bike-z4-thr", discipline: "ciclismo", zone: "Z4", request: "Diséñame un bloque de Z4 de ciclismo para umbral, para todos los niveles." },
  { id: "run-z3-tempo", discipline: "carrera", zone: "Z3", request: "Crea un entreno de Z3 de carrera, tempo, para todos los niveles." },
  { id: "swim-z5-vo2", discipline: "natacion", zone: "Z5", request: "Bloque de Z5 de natación, VO2, para todos los niveles." },
  { id: "bike-z6-an", discipline: "ciclismo", zone: "Z6", request: "Entreno de Z6 de ciclismo, capacidad anaeróbica, para todos los niveles." },
  { id: "run-z1-easy", discipline: "carrera", zone: "Z1", request: "Crea un rodaje suave Z1 de carrera para todos los niveles." },
  { id: "swim-z3-aer", discipline: "natacion", zone: "Z3", request: "Bloque aeróbico Z3 de natación, para todos los niveles." },
  { id: "bike-z5-vo2", discipline: "ciclismo", zone: "Z5", request: "Entreno Z5 de ciclismo, VO2max, para todos los niveles." },
];

// Sin `.length(10)` / `.min(1)`: la salida estructurada nativa no admite esas
// cotas en arrays y caería a la herramienta `json`; las comprueban los chequeos.
const proposeFamilySchema = z.object({
  name: z.string(),
  discipline_code: z.enum(["natacion", "ciclismo", "carrera"]),
  zone_code: z.string(),
  objective_code: z.string(),
  levels: z.array(z.object({ level_n: z.number().int(), peldanos: z.array(z.string()) })),
});
type ProposeFamily = z.infer<typeof proposeFamilySchema>;

const judgeSchema = z.object({
  n10_domain_quality: z.number().int(),
  progression_coherence: z.number().int(),
  realism: z.number().int(),
  parallel_structure: z.number().int(),
  issues: z.array(z.string()),
  verdict: z.enum(["good", "acceptable", "poor"]),
});
type Judgement = z.infer<typeof judgeSchema>;

function formatLevels(levels: ProposeFamily["levels"]): string {
  return [...levels]
    .sort((a, b) => a.level_n - b.level_n)
    .map((l) => `N${l.level_n}: ${l.peldanos.join(" | ")}`)
    .join("\n");
}

const SISTEMA_JUEZ =
  "Eres un fisiólogo del ejercicio y entrenador experto de triatlón. Evalúas la " +
  "CALIDAD de una familia de 10 niveles de un entreno propuesta por una IA. " +
  "Puntúa 1-5 (5=excelente): n10_domain_quality (¿el nivel 10 es un entreno " +
  "sensato y correcto para esa zona/objetivo/disciplina?), progression_coherence " +
  "(¿los 10 niveles forman una progresión clara fácil→difícil, sin inversiones?), " +
  "realism (¿volúmenes y recuperaciones realistas, sin disparates?), " +
  "parallel_structure (¿es el MISMO entreno escalado, misma naturaleza en todos " +
  "los niveles?). Lista problemas concretos en issues. verdict: good (≥4 medio), " +
  "acceptable (3), poor (<3 o errores graves). Sé estricto y específico.";

async function juzgar(s: Scenario, levels: ProposeFamily["levels"], etiqueta: string): Promise<Judgement> {
  etiquetar(etiqueta);
  const r = await generateObjectGuarded(
    {
      model: modeloPorId("claude-opus-5-5"),
      schema: judgeSchema,
      system: SISTEMA_JUEZ,
      prompt:
        `Petición del coach: "${s.request}"\nZona esperada: ${s.zone} · Disciplina: ${s.discipline}\n\n` +
        `Niveles propuestos:\n${formatLevels(levels)}\n\nEvalúa.`,
    },
    { timeoutMs: 120_000 },
  );
  return r.object;
}

const media = (j: Judgement) => (j.n10_domain_quality + j.progression_coherence + j.realism + j.parallel_structure) / 4;

async function main() {
  const previos: Record<string, Array<{ id: string; levels?: ProposeFamily["levels"] }>> = {
    "gpt-5": JSON.parse(readFileSync(`${PREVIOS}/_copilot-quality-gpt5.json`, "utf8")).rows,
    "gpt-5-mini": JSON.parse(readFileSync(`${PREVIOS}/_copilot-quality-mini.json`, "utf8")).rows,
  };
  const filas: Array<Record<string, unknown>> = [];
  for (const s of SCENARIOS) {
    if (gastoTotal() > TOPE) {
      console.log(`tope ${TOPE} $`);
      break;
    }
    etiquetar(`diseno-${s.id}`);
    const t0 = Date.now();
    let fam: ProposeFamily | null = null;
    let error: string | null = null;
    try {
      fam = (
        await generateObjectGuarded(
          {
            model: modelFor("chat"),
            schema: proposeFamilySchema,
            system: LIBRARY_AGENT_SYSTEM_PROMPT,
            prompt:
              s.request +
              "\n\nDiseña los 10 niveles (N1 el más fácil → N10 el más difícil) como progresión coherente del MISMO entreno.",
          },
          { timeoutMs: 120_000 },
        )
      ).object;
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
    const ms = Date.now() - t0;
    await esperarApuntes();
    const fila: Record<string, unknown> = { id: s.id, ms, error };
    if (fam) {
      const ns = fam.levels.map((l) => l.level_n).sort((a, b) => a - b);
      fila.det_ok =
        fam.levels.length === 10 &&
        ns.every((n, i) => n === i + 1) &&
        fam.levels.every((l) => l.peldanos.length > 0) &&
        fam.discipline_code === s.discipline &&
        fam.zone_code.toUpperCase() === s.zone.toUpperCase();
      fila.levels = fam.levels;
      const j = await juzgar(s, fam.levels, `juez-claude-${s.id}`);
      fila.claude = { judge: j, avg: media(j) };
    }
    for (const [modelo, rows] of Object.entries(previos)) {
      const p = rows.find((r) => r.id === s.id);
      if (p?.levels) {
        const j = await juzgar(s, p.levels, `juez-${modelo}-${s.id}`);
        fila[modelo] = { judge: j, avg: media(j) };
      }
    }
    await esperarApuntes();
    const v = (k: string) => (fila[k] as { avg: number; judge: Judgement } | undefined);
    console.log(
      `${s.id.padEnd(13)} ${ms} ms det:${fila.det_ok ? "OK" : "X"} · claude ${v("claude")?.avg ?? "-"} (${v("claude")?.judge.verdict ?? error}) · gpt-5 ${v("gpt-5")?.avg ?? "-"} · mini ${v("gpt-5-mini")?.avg ?? "-"} · gasto ${gastoTotal().toFixed(2)}`,
    );
    filas.push(fila);
  }
  const resumen: Record<string, unknown> = {};
  for (const k of ["claude", "gpt-5", "gpt-5-mini"]) {
    const xs = filas.map((f) => f[k] as { avg: number; judge: Judgement } | undefined).filter(Boolean) as Array<{ avg: number; judge: Judgement }>;
    resumen[k] = {
      n: xs.length,
      media: xs.reduce((a, x) => a + x.avg, 0) / Math.max(1, xs.length),
      poor: xs.filter((x) => x.judge.verdict === "poor").length,
      good: xs.filter((x) => x.judge.verdict === "good").length,
    };
  }
  resumen.detOkClaude = filas.filter((f) => f.det_ok).length;
  console.log(resumen);
  guardarLlamadas("scripts/eval/_claude-copilot-calidad.json", { juez: "claude-opus-5-5 (medium)", resumen, filas });
  void LLAMADAS;
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
