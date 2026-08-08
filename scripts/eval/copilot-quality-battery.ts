/**
 * Batería de evals de CALIDAD del copiloto (propose_family / Opción A).
 *
 * Para una batería de peticiones representativas (disciplina × zona × objetivo):
 *  1. Pide al AGENTE (modelo de la task `chat`, def. gpt-5) que diseñe los 10
 *     niveles (igual que la tool propose_family).
 *  2. Chequeos DETERMINISTAS (estructura: 10 niveles, no vacíos, zona presente,
 *     peldaños paralelos).
 *  3. JUEZ LLM (SIEMPRE gpt-5, fijo): puntúa 1-5 dominio del N10, coherencia de
 *     la progresión, realismo y estructura paralela; lista problemas y veredicto.
 *  4. Informe agregado + JSON en scripts/eval/_copilot-quality-report.json.
 *
 * ── A/B DE MODELO `chat` (gpt-5 vs gpt-5-mini) ────────────────────────────
 * QUÉ COMPARA: la EXPERIENCIA del copiloto (calidad del diseño de familia) con
 * el modelo actual de la task `chat` (gpt-5) frente a un candidato más barato
 * (gpt-5-mini). El modelo del AGENTE-bajo-prueba se toma de la env `CHAT_MODEL`
 * (default gpt-5); el modelo del JUEZ se deja FIJO en gpt-5 para que la vara de
 * medir no cambie entre corridas. NO toca el default de producción de la task.
 *
 * Uso:
 *   # baseline (modelo actual de chat):
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/copilot-quality-battery.ts
 *   # candidato del A/B:
 *   CHAT_MODEL=gpt-5-mini npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/copilot-quality-battery.ts
 */

import "dotenv/config";
import { writeFileSync } from "node:fs";
import { generateText, tool } from "ai";
import { openai } from "@ai-sdk/openai";
import { z } from "zod";

import { LIBRARY_AGENT_SYSTEM_PROMPT } from "@/lib/ai/library-agent-prompt";

/**
 * Modelo del AGENTE bajo prueba (el copiloto). Override del A/B de la task
 * `chat` vía env `CHAT_MODEL`; sin ella, el default de prod (gpt-5). El JUEZ
 * NO usa esta variable: se queda fijo en gpt-5 para no mover la vara.
 */
const CHAT_MODEL = process.env.CHAT_MODEL?.trim() || "gpt-5";

/* -------------------------------------------------------------------------- */
/* Escenarios                                                                  */
/* -------------------------------------------------------------------------- */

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

/* -------------------------------------------------------------------------- */
/* Schemas                                                                     */
/* -------------------------------------------------------------------------- */

const proposeFamilySchema = z.object({
  name: z.string(),
  discipline_code: z.enum(["natacion", "ciclismo", "carrera"]),
  zone_code: z.string(),
  objective_code: z.string(),
  levels: z
    .array(
      z.object({
        level_n: z.number().int().min(1).max(10),
        peldanos: z.array(z.string()).min(1),
      }),
    )
    .length(10),
});
type ProposeFamily = z.infer<typeof proposeFamilySchema>;

const judgeSchema = z.object({
  n10_domain_quality: z.number().int().min(1).max(5),
  progression_coherence: z.number().int().min(1).max(5),
  realism: z.number().int().min(1).max(5),
  parallel_structure: z.number().int().min(1).max(5),
  issues: z.array(z.string()),
  verdict: z.enum(["good", "acceptable", "poor"]),
});
type Judgement = z.infer<typeof judgeSchema>;

/* -------------------------------------------------------------------------- */
/* Llamadas al modelo                                                          */
/* -------------------------------------------------------------------------- */

async function designFamily(scenario: Scenario): Promise<ProposeFamily | null> {
  const proposeFamily = tool({
    description: "Propone una familia de 10 niveles (N1..N10) diseñados como progresión coherente.",
    inputSchema: proposeFamilySchema,
  });
  const result = await generateText({
    model: openai(CHAT_MODEL),
    system: LIBRARY_AGENT_SYSTEM_PROMPT,
    prompt:
      scenario.request +
      "\n\nDiseña los 10 niveles (N1 el más fácil → N10 el más difícil) como progresión coherente del MISMO entreno, y propónlos con propose_family.",
    tools: { propose_family: proposeFamily },
    toolChoice: { type: "tool", toolName: "propose_family" },
    providerOptions: { openai: { reasoningEffort: "minimal" } },
  });
  const call = result.toolCalls.find((c) => c.toolName === "propose_family");
  return call ? (call.input as ProposeFamily) : null;
}

function formatLevels(fam: ProposeFamily): string {
  return [...fam.levels]
    .sort((a, b) => a.level_n - b.level_n)
    .map((l) => `N${l.level_n}: ${l.peldanos.join(" | ")}`)
    .join("\n");
}

async function judge(
  scenario: Scenario,
  fam: ProposeFamily,
): Promise<Judgement | null> {
  const submit = tool({
    description: "Registra la evaluación del entreno propuesto.",
    inputSchema: judgeSchema,
  });
  const result = await generateText({
    model: openai("gpt-5"),
    system:
      "Eres un fisiólogo del ejercicio y entrenador experto de triatlón. Evalúas la " +
      "CALIDAD de una familia de 10 niveles de un entreno propuesta por una IA. " +
      "Puntúa 1-5 (5=excelente): n10_domain_quality (¿el nivel 10 es un entreno " +
      "sensato y correcto para esa zona/objetivo/disciplina?), progression_coherence " +
      "(¿los 10 niveles forman una progresión clara fácil→difícil, sin inversiones?), " +
      "realism (¿volúmenes y recuperaciones realistas, sin disparates?), " +
      "parallel_structure (¿es el MISMO entreno escalado, misma naturaleza en todos " +
      "los niveles?). Lista problemas concretos en issues. verdict: good (≥4 medio), " +
      "acceptable (3), poor (<3 o errores graves). Sé estricto y específico.",
    prompt:
      `Petición del coach: "${scenario.request}"\n` +
      `Zona esperada: ${scenario.zone} · Disciplina: ${scenario.discipline}\n\n` +
      `Niveles propuestos:\n${formatLevels(fam)}\n\n` +
      "Evalúa y registra con submit_judgement.",
    tools: { submit_judgement: submit },
    toolChoice: { type: "tool", toolName: "submit_judgement" },
    providerOptions: { openai: { reasoningEffort: "low" } },
  });
  const call = result.toolCalls.find((c) => c.toolName === "submit_judgement");
  return call ? (call.input as Judgement) : null;
}

/* -------------------------------------------------------------------------- */
/* Chequeos deterministas                                                      */
/* -------------------------------------------------------------------------- */

function deterministicChecks(scenario: Scenario, fam: ProposeFamily) {
  const levelNs = fam.levels.map((l) => l.level_n).sort((a, b) => a - b);
  const has10 = fam.levels.length === 10;
  const levelsComplete =
    has10 && levelNs.every((n, i) => n === i + 1);
  const nonEmpty = fam.levels.every((l) => l.peldanos.length > 0);
  const counts = fam.levels.map((l) => l.peldanos.length);
  const parallel = new Set(counts).size === 1;
  const n10 = fam.levels.find((l) => l.level_n === 10);
  const zoneMentioned =
    !!n10 &&
    n10.peldanos.some((p) =>
      p.toUpperCase().includes(scenario.zone.toUpperCase()),
    );
  const disciplineMatch = fam.discipline_code === scenario.discipline;
  const zoneMatch =
    fam.zone_code.toUpperCase() === scenario.zone.toUpperCase();

  return {
    levelsComplete,
    nonEmpty,
    parallel,
    zoneMentioned,
    disciplineMatch,
    zoneMatch,
    allPass:
      levelsComplete && nonEmpty && disciplineMatch && zoneMatch,
  };
}

/* -------------------------------------------------------------------------- */
/* Main                                                                        */
/* -------------------------------------------------------------------------- */

async function main() {
  const rows: Array<Record<string, unknown>> = [];

  for (const scenario of SCENARIOS) {
    process.stdout.write(`\n▶ ${scenario.id} … `);
    try {
      const fam = await designFamily(scenario);
      if (!fam) {
        console.log("FALLO: no diseñó.");
        rows.push({ id: scenario.id, error: "no_design" });
        continue;
      }
      const checks = deterministicChecks(scenario, fam);
      const j = await judge(scenario, fam);
      const avg = j
        ? (j.n10_domain_quality +
            j.progression_coherence +
            j.realism +
            j.parallel_structure) /
          4
        : 0;
      console.log(
        `det:${checks.allPass ? "OK" : "X"} · juez:${j?.verdict ?? "?"} (${avg.toFixed(2)}/5)`,
      );
      if (j && j.issues.length > 0) {
        j.issues.slice(0, 3).forEach((i) => console.log(`     - ${i}`));
      }
      rows.push({
        id: scenario.id,
        discipline: scenario.discipline,
        zone: scenario.zone,
        det_ok: checks.allPass,
        det: checks,
        judge: j,
        judge_avg: Number(avg.toFixed(2)),
        n10: fam.levels.find((l) => l.level_n === 10)?.peldanos,
        levels: fam.levels,
      });
    } catch (err) {
      console.log("ERROR:", err instanceof Error ? err.message : err);
      rows.push({ id: scenario.id, error: String(err) });
    }
  }

  // Agregados
  const scored = rows.filter((r) => typeof r.judge_avg === "number");
  const avgAll =
    scored.reduce((s, r) => s + (r.judge_avg as number), 0) /
    Math.max(1, scored.length);
  const detPass = rows.filter((r) => r.det_ok === true).length;
  const poor = rows.filter(
    (r) => (r.judge as Judgement | undefined)?.verdict === "poor",
  ).length;

  console.log("\n" + "=".repeat(70));
  console.log("RESUMEN BATERÍA");
  console.log("=".repeat(70));
  console.log(`Escenarios:            ${SCENARIOS.length}`);
  console.log(`Estructura OK (det):   ${detPass}/${SCENARIOS.length}`);
  console.log(`Media juez:            ${avgAll.toFixed(2)}/5`);
  console.log(`Veredicto "poor":      ${poor}`);
  console.log("\nPor escenario:");
  for (const r of rows) {
    const j = r.judge as Judgement | undefined;
    console.log(
      `  ${String(r.id).padEnd(14)} det:${r.det_ok ? "OK" : "X "} ` +
        `juez:${(j?.verdict ?? r.error ?? "?").toString().padEnd(11)} ` +
        `${typeof r.judge_avg === "number" ? r.judge_avg : ""}`,
    );
  }

  console.log(`Modelo del agente:     ${CHAT_MODEL} (juez fijo: gpt-5)`);

  const outPath = "scripts/eval/_copilot-quality-report.json";
  writeFileSync(
    outPath,
    JSON.stringify({ chatModel: CHAT_MODEL, judgeModel: "gpt-5", avgAll, detPass, poor, rows }, null, 2),
    "utf8",
  );
  console.log(`\nInforme detallado → ${outPath}`);
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
