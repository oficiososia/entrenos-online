/**
 * llm-judge.ts — LLM-based evaluator for orchestrator output quality.
 *
 * Uses the Vercel AI SDK with the OpenAI provider (already installed in this project).
 * Model: gpt-5-mini (matches the project's mesocycle_refinement task model).
 *
 * Returns a structured JudgeResult with scores 1-10 per dimension.
 */

import { generateObject } from "ai";
import { openai } from "@ai-sdk/openai";
import { z } from "zod";

// ─── Schema ───────────────────────────────────────────────────────────────────

const JudgeDimensionSchema = z.object({
  score: z.number().min(1).max(10),
  comentario: z.string(),
});

export const JudgeResultSchema = z.object({
  coherencia: JudgeDimensionSchema,
  metodologia: JudgeDimensionSchema,
  apropiado: JudgeDimensionSchema,
  rationale: JudgeDimensionSchema,
  overall: z.number().min(1).max(10),
  punto_fuerte: z.string(),
  punto_debil: z.string(),
  que_pulir: z.string().describe(
    "Qué prompt o lógica del orquestador habría que ajustar para mejorar este caso específico",
  ),
});

export type JudgeResult = z.infer<typeof JudgeResultSchema>;

// ─── Context types ────────────────────────────────────────────────────────────

export interface JudgeContext {
  scenario_id: string;
  mode: "micro" | "meso" | "macro";
  input: unknown;
  output: unknown;
  athlete: {
    name: string;
    modality: string;
    current_levels: Record<string, number>;
    ctl_actual?: number;
  };
  methodology: {
    code: string;
    name: string;
  };
  hard_check_failures: string[];
}

// ─── System prompt ────────────────────────────────────────────────────────────

const JUDGE_SYSTEM_PROMPT = `Eres un entrenador profesional de triatlón con 20+ años de experiencia y sólidos conocimientos de fisiología del ejercicio y periodización. Vas a evaluar planes de entrenamiento generados por una IA.

Tu juicio debe ser estricto pero justo. Considera siempre el contexto del atleta, la metodología declarada, y si el plan es ejecutable en la práctica.

Evalúa en estas 4 dimensiones, escala 1-10:

1. **coherencia** (1-10): ¿El plan es internamente consistente? ¿Las cargas son progresivas y lógicas? ¿Las fechas y TSS se articulan bien?

2. **metodologia** (1-10): ¿El plan respeta los principios de la metodología declarada (ej. 80/20 polarizado significa ~80% Z1-Z2, ~20% Z3+)? ¿Las distribuciones de zonas son correctas?

3. **apropiado** (1-10): ¿El plan encaja con el nivel del atleta, su CTL actual/objetivo, sus eventos meta, y su modalidad (triatlón, running, etc.)? ¿La progresión es segura y realista?

4. **rationale** (1-10): ¿La justificación del plan es clara, específica y útil para el coach? ¿Menciona el porqué de las decisiones clave?

Criterios de penalización severa (score <= 4):
- Plan vacío o con datos incoherentes
- Metodología flagrantemente ignorada (ej. solo sesiones Z4 con 80/20 polarizado)
- Propuesta imposible para el nivel del atleta
- Rationale genérico o copiado literalmente sin personalización

Devuelve JSON estricto siguiendo exactamente el schema proporcionado.`;

// ─── Judge call ───────────────────────────────────────────────────────────────

/**
 * Evaluates a pipeline output using an LLM judge.
 * Returns null if the judge call fails (timeout, API error, etc.) — the eval
 * harness marks this as "judge_unavailable" in the report rather than failing.
 *
 * Runs by default. A prior version gated this behind `ENABLE_LLM_JUDGE=1`
 * ("Opus judges the report manually") — that flag was never set by `npm run
 * eval` or documented anywhere a runner would see it, so the judge silently
 * returned null on every scenario (eval D4.3, 2026-07-31: "Judge overall
 * promedio: N/A/10 (0 evaluados)" across all 17 scenarios, including PASS
 * ones). A human/Claude read of the report is still valuable, but it is a
 * complement to this score, not a replacement — this judge is the fixed
 * gpt-5-mini control for the model A/B, and a manual read can't backfill a
 * missing numeric series. Opt OUT per-run with SKIP_LLM_JUDGE=1 when the
 * cost/latency genuinely isn't worth it (e.g. an ad hoc structural-only run).
 */
export async function judgePipelineOutput(
  ctx: JudgeContext,
): Promise<JudgeResult | null> {
  if (process.env.SKIP_LLM_JUDGE === "1") {
    return null;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60_000); // 60s timeout

  const userPrompt = buildJudgePrompt(ctx);

  try {
    const { object } = await generateObject({
      model: openai("gpt-5-mini"), // Juez alineado al tier mini del proyecto (sin gpt-4 legacy)
      schema: JudgeResultSchema,
      system: JUDGE_SYSTEM_PROMPT,
      prompt: userPrompt,
      abortSignal: controller.signal,
    });
    return object;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`[llm-judge] S${ctx.scenario_id} judge failed: ${msg}`);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// ─── Prompt builder ───────────────────────────────────────────────────────────

function buildJudgePrompt(ctx: JudgeContext): string {
  const lines: string[] = [];

  lines.push(`## Scenario ${ctx.scenario_id} — Modo: ${ctx.mode.toUpperCase()}`);
  lines.push("");

  lines.push("### Contexto del atleta");
  lines.push(`- Nombre: ${ctx.athlete.name}`);
  lines.push(`- Modalidad: ${ctx.athlete.modality}`);
  lines.push(`- Niveles: ${JSON.stringify(ctx.athlete.current_levels)}`);
  if (ctx.athlete.ctl_actual !== undefined) {
    lines.push(`- CTL actual: ${ctx.athlete.ctl_actual}`);
  }
  lines.push(`- Metodología: ${ctx.methodology.name} (${ctx.methodology.code})`);
  lines.push("");

  lines.push("### Input al pipeline");
  lines.push("```json");
  lines.push(JSON.stringify(ctx.input, null, 2));
  lines.push("```");
  lines.push("");

  lines.push("### Output del pipeline");
  lines.push("```json");
  lines.push(JSON.stringify(ctx.output, null, 2));
  lines.push("```");
  lines.push("");

  if (ctx.hard_check_failures.length > 0) {
    lines.push("### Hard checks fallidos (contexto adicional)");
    for (const f of ctx.hard_check_failures) {
      lines.push(`- ${f}`);
    }
    lines.push("");
    lines.push(
      "_Nota: estos fallos ya detectados por validadores deterministas — tu evaluación complementa el análisis._",
    );
    lines.push("");
  }

  lines.push("### Tu tarea");
  lines.push(
    "Evalúa el output en las 4 dimensiones descritas. " +
      "Sé específico en los comentarios — menciona datos concretos del plan (TSS, fechas, zonas, fases). " +
      "En `que_pulir`, apunta exactamente qué cambiarías en el prompt o la lógica del orquestador para mejorar este caso.",
  );

  return lines.join("\n");
}

// ─── Aggregate helpers ────────────────────────────────────────────────────────

export function averageOverall(results: Array<JudgeResult | null>): number {
  const valid = results.filter((r): r is JudgeResult => r !== null);
  if (valid.length === 0) return 0;
  return valid.reduce((sum, r) => sum + r.overall, 0) / valid.length;
}

export function collectQuePulir(
  results: Array<{ scenario_id: string; judge: JudgeResult | null }>,
): string[] {
  return results
    .filter((r) => r.judge !== null)
    .map((r) => `[${r.scenario_id}] ${r.judge!.que_pulir}`)
    .filter((s) => s.length > 5);
}
