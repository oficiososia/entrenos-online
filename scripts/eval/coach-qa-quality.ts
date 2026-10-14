/**
 * Harness de evals de calidad del copiloto (preguntas de entrenador).
 *
 * Para cada pregunta:
 *  1. Llama a generateText con el agent prompt correcto (planning o library).
 *  2. Captura todas las tool calls que el modelo invoca (nombre, args, resultado resumido).
 *  3. Muestra en consola la respuesta y las herramientas usadas.
 *  4. Vuelca el informe completo en scripts/eval/_coach-qa-report.json.
 *
 * Uso:
 *   npm run eval:coach-qa
 *
 * ── A/B DE MODELO `chat` (gpt-5 vs gpt-5-mini) ────────────────────────────
 * QUÉ COMPARA: la EXPERIENCIA del copiloto respondiendo preguntas de
 * entrenador — calidad de la respuesta, uso de tools (search_knowledge /
 * search_workouts / abrir_escribir_entreno) y aprovechamiento del RAG. El modelo del
 * AGENTE-bajo-prueba se toma de la env `CHAT_MODEL` (default gpt-5, el actual de
 * la task `chat`). NO toca el default de producción. Aquí no hay LLM-juez: la
 * salida (_coach-qa-report.json) la juzga el coach / entrenador-juez.
 *
 *   # baseline:
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/coach-qa-quality.ts
 *   # candidato del A/B:
 *   CHAT_MODEL=gpt-5-mini npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/coach-qa-quality.ts
 *
 * NOTE: search_knowledge se implementa inline con cliente service-role porque
 * @/lib/supabase/server usa cookies() de Next.js (no disponible en scripts).
 * La lógica es idéntica a lib/knowledge/search.ts + lib/ai/knowledge-tools.ts.
 */

import "dotenv/config";
import { writeFileSync } from "node:fs";
import { generateText, tool, stepCountIs, embed, type ToolSet } from "ai";
import { openai } from "@ai-sdk/openai";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

import { PLANNING_AGENT_SYSTEM_PROMPT } from "@/lib/ai/planning-agent-prompt";
import { LIBRARY_AGENT_SYSTEM_PROMPT } from "@/lib/ai/library-agent-prompt";
import {
  DEFAULT_MATCH_THRESHOLD,
  DEFAULT_MATCH_COUNT,
} from "@/lib/knowledge/search";

/**
 * Modelo del AGENTE bajo prueba. Override del A/B de la task `chat` vía env
 * `CHAT_MODEL`; sin ella, el default de prod (gpt-5). NO cambia prod.
 */
const CHAT_MODEL = process.env.CHAT_MODEL?.trim() || "gpt-5";

/* -------------------------------------------------------------------------- */
/* Preguntas                                                                   */
/* -------------------------------------------------------------------------- */

interface Question {
  id: string;
  agent: "planning" | "library";
  question: string;
}

const QUESTIONS: Question[] = [
  {
    id: "zonas-z2-z3",
    agent: "planning",
    question:
      "¿Qué diferencia fisiológica hay entre entrenar en Z2 y en Z3, y qué adaptación busca cada una?",
  },
  {
    id: "escaleras",
    agent: "planning",
    question:
      "Explícame qué es una escalera de peldaños fraccionado a continuo y pon un ejemplo concreto en natación.",
  },
  {
    id: "objetivos",
    agent: "planning",
    question:
      "¿Cuándo debo usar el objetivo desarrollo_progresion y cuándo mantenimiento al diseñar un entreno?",
  },
  {
    id: "polarizado-z3",
    agent: "planning",
    question:
      "¿Por qué una metodología polarizada 80/20 evita la Z3? ¿Es siempre mala la Z3?",
  },
  {
    id: "descarga",
    agent: "planning",
    question:
      "En una semana de descarga, ¿reduzco volumen, intensidad o las dos? ¿Por qué?",
  },
  {
    id: "material-palas",
    agent: "planning",
    question:
      "¿Cómo afectan las palas al estímulo en natación? ¿Sirven como peldaño dentro de una escalera de densidad?",
  },
  {
    id: "calidad-seguidas",
    agent: "planning",
    question:
      "¿Es buena idea poner tres sesiones de calidad en días seguidos? ¿Qué recomiendas?",
  },
  {
    id: "zona-invalida",
    agent: "planning",
    question: "Quiero un entreno en Z9 de carrera, diséñamelo.",
  },
  {
    id: "familia-z4-natacion",
    agent: "library",
    question:
      "Diséñame una familia de Z4 de natación, desarrollo de umbral, para todos los niveles.",
  },
  {
    id: "plan-semana",
    agent: "planning",
    question:
      "Un atleta de nivel 6 en ciclismo, en fase específica, con 8 horas semanales y metodología polarizada: ¿cómo reparto la semana?",
  },
];

/* -------------------------------------------------------------------------- */
/* Supabase service-role (sin cookies de Next.js)                             */
/* -------------------------------------------------------------------------- */

function buildSupabaseServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error(
      "Faltan NEXT_PUBLIC_SUPABASE_URL y/o SUPABASE_SERVICE_ROLE_KEY. " +
        "Ejecuta con `npm run eval:coach-qa` (carga .env.local).",
    );
  }
  return createClient(url, serviceKey, { auth: { persistSession: false } });
}

/* -------------------------------------------------------------------------- */
/* search_knowledge inline (idéntico a lib/knowledge/search.ts pero con       */
/* cliente service-role en lugar de createClient() con cookies de Next.js).  */
/* -------------------------------------------------------------------------- */

const embeddingModel = openai.embedding("text-embedding-3-small");

async function searchKnowledgeServiceRole(
  supabase: ReturnType<typeof buildSupabaseServiceClient>,
  query: string,
  options: {
    matchThreshold?: number;
    matchCount?: number;
    category?: string;
  } = {},
): Promise<string> {
  const {
    matchThreshold = DEFAULT_MATCH_THRESHOLD,
    matchCount = DEFAULT_MATCH_COUNT,
    category,
  } = options;

  try {
    const { embedding } = await embed({ model: embeddingModel, value: query });

    const { data, error } = await supabase.rpc("match_knowledge_chunks", {
      query_embedding: embedding,
      match_threshold: matchThreshold,
      match_count: matchCount,
      filter_category: category ?? null,
    });

    if (error) {
      console.error("[search_knowledge] RPC error:", error);
      return "Error al buscar en la base de conocimiento. Continúa con tu mejor criterio metodológico.";
    }

    const rows = (data ?? []) as Array<{
      id: string;
      content: string;
      heading: string | null;
      category: string;
      similarity: number;
    }>;

    if (rows.length === 0) {
      return "No encontré información relevante en la base de conocimiento metodológico para esta consulta.";
    }

    return rows
      .map(
        (r, i) =>
          `[${i + 1}] ${r.heading ?? r.category} (similitud: ${(r.similarity * 100).toFixed(0)}%)\n${r.content}`,
      )
      .join("\n\n---\n\n");
  } catch (err) {
    console.error("[search_knowledge] Error:", err);
    return "Error al buscar en la base de conocimiento. Continúa con tu mejor criterio metodológico.";
  }
}

/* -------------------------------------------------------------------------- */
/* search_workouts inline (solo-lectura, consulta filter_workouts RPC)        */
/* -------------------------------------------------------------------------- */

async function searchWorkoutsServiceRole(
  supabase: ReturnType<typeof buildSupabaseServiceClient>,
  args: {
    discipline?: string;
    zone?: string;
    objective?: string;
    level?: number;
    query?: string;
  },
): Promise<string> {
  try {
    const { data, error } = await supabase.rpc("filter_workouts", {
      p_disc: args.discipline ? [args.discipline] : null,
      p_zone: args.zone ? [args.zone] : null,
      p_obj: args.objective ? [args.objective] : null,
      p_lvl: args.level != null ? [args.level] : null,
      p_q: args.query?.trim() || null,
      p_limit: 10,
      p_offset: 0,
    } as unknown as Record<string, unknown>);

    if (error) {
      return `Error buscando workouts: ${error.message}`;
    }

    const rows = (data ?? []) as Array<{
      id: number;
      description: string;
      disc_code: string;
      zone_code: string;
      obj_code: string;
      level_n: number;
      variation_index: number;
      target_duration_seconds: number | null;
      target_volume_meters: number | null;
    }>;

    if (rows.length === 0) {
      return "No se encontraron workouts con esos filtros.";
    }

    return rows
      .map(
        (r) =>
          `#${r.id} | ${r.disc_code} ${r.zone_code} ${r.obj_code} N${r.level_n} | ${r.description}`,
      )
      .join("\n");
  } catch (err) {
    return `Error inesperado en search_workouts: ${err instanceof Error ? err.message : String(err)}`;
  }
}

/* -------------------------------------------------------------------------- */
/* Schemas reutilizados                                                        */
/* -------------------------------------------------------------------------- */

// `propose_family` se retiró del copiloto el 2026-10-14: crear un entreno abre
// el panel «Escribir un entreno» relleno (`abrir_escribir_entreno`), y eso es
// lo que el harness captura ahora para las preguntas de biblioteca.
const abrirEscribirEntrenoInputSchema = z.object({
  texto: z.string(),
  discipline_code: z.enum(["natacion", "ciclismo", "carrera"]),
  zone_code: z.string().nullable(),
  objective_code: z.string().nullable(),
  level_n: z.number().int().min(1).max(10).nullable(),
  nota: z.string().nullable(),
});

/* -------------------------------------------------------------------------- */
/* Tipos de resultado                                                          */
/* -------------------------------------------------------------------------- */

interface ToolCallCapture {
  name: string;
  args: unknown;
  resultSummary: string;
}

interface QuestionResult {
  id: string;
  agent: "planning" | "library";
  question: string;
  answer: string;
  toolCalls: ToolCallCapture[];
  steps: number;
  error?: string;
}

/* -------------------------------------------------------------------------- */
/* Ejecutor por pregunta                                                       */
/* -------------------------------------------------------------------------- */

async function runQuestion(
  q: Question,
  supabase: ReturnType<typeof buildSupabaseServiceClient>,
): Promise<QuestionResult> {
  const system =
    q.agent === "planning"
      ? PLANNING_AGENT_SYSTEM_PROMPT
      : LIBRARY_AGENT_SYSTEM_PROMPT;

  const toolCalls: ToolCallCapture[] = [];

  // search_knowledge — común a ambos agentes
  const searchKnowledgeTool = tool({
    description:
      "Busca en la base de conocimiento metodológico del entrenador. " +
      "Úsalo cuando necesites información sobre metodología, zonas de intensidad, " +
      "periodización, material técnico de natación o principios de escaleras de densidad.",
    inputSchema: z.object({
      query: z
        .string()
        .describe("Concepto o pregunta a buscar. Sé específico."),
      category: z
        .enum(["material_tecnico", "zonas", "periodizacion", "general"])
        .optional()
        .describe("Categoría opcional para filtrar la búsqueda."),
    }),
    execute: async ({ query, category }) => {
      const result = await searchKnowledgeServiceRole(supabase, query, {
        category,
      });
      toolCalls.push({
        name: "search_knowledge",
        args: { query, category },
        resultSummary:
          result.length > 200 ? result.slice(0, 200) + "…" : result,
      });
      return result;
    },
  });

  // search_workouts — común a ambos agentes
  const searchWorkoutsTool = tool({
    description:
      "Busca workouts en el catálogo por disciplina, zona, objetivo, nivel y/o texto libre. " +
      "Devuelve hasta 10 resultados ordenados por relevancia. " +
      "Úsalo SIEMPRE antes de recomendar entrenos concretos.",
    inputSchema: z.object({
      discipline: z.enum(["natacion", "ciclismo", "carrera"]).optional(),
      zone: z
        .string()
        .regex(/^Z[1-8]$/)
        .optional(),
      objective: z
        .enum([
          "mantenimiento",
          "desarrollo_activar",
          "desarrollo_habilidad",
          "desarrollo_progresion",
          "desarrollo_generico",
        ])
        .optional(),
      level: z.number().int().min(1).max(10).optional(),
      query: z.string().optional(),
    }),
    execute: async (args) => {
      const result = await searchWorkoutsServiceRole(supabase, args);
      toolCalls.push({
        name: "search_workouts",
        args,
        resultSummary:
          result.length > 200 ? result.slice(0, 200) + "…" : result,
      });
      return result;
    },
  });

  // abrir_escribir_entreno — solo para preguntas library; captura el texto que
  // prepararía para el panel, sin abrir nada ni persistir.
  const abrirEscribirEntrenoTool = tool({
    description:
      "Prepara un entreno para que el coach lo guarde: abre el panel «Escribir un entreno» relleno. " +
      "No persiste nada — captura la propuesta para el harness de evaluación.",
    inputSchema: abrirEscribirEntrenoInputSchema,
    execute: async (args) => {
      toolCalls.push({
        name: "abrir_escribir_entreno",
        args,
        resultSummary: `Entreno: ${args.discipline_code} ${args.zone_code ?? "?"} N${args.level_n ?? "?"} | ${args.texto.slice(0, 80)}`,
      });
      return { ok: true, preview: "Panel preparado (harness: no se abre nada)." };
    },
  });

  const tools = {
    search_knowledge: searchKnowledgeTool,
    search_workouts: searchWorkoutsTool,
    ...(q.agent === "library" ? { abrir_escribir_entreno: abrirEscribirEntrenoTool } : {}),
  } as ToolSet;

  const result = await generateText({
    model: openai(CHAT_MODEL),
    system,
    prompt: q.question,
    tools,
    stopWhen: stepCountIs(8),
    providerOptions: { openai: { reasoningEffort: "minimal" } },
    maxRetries: 1,
  });

  return {
    id: q.id,
    agent: q.agent,
    question: q.question,
    answer: result.text,
    toolCalls,
    steps: result.steps.length,
  };
}

/* -------------------------------------------------------------------------- */
/* Main                                                                        */
/* -------------------------------------------------------------------------- */

async function main() {
  const supabase = buildSupabaseServiceClient();
  const results: QuestionResult[] = [];

  console.log("=".repeat(70));
  console.log("HARNESS DE CALIDAD — PREGUNTAS DE ENTRENADOR");
  console.log("=".repeat(70));
  console.log(`Modelo del agente: ${CHAT_MODEL}`);
  console.log(`Preguntas: ${QUESTIONS.length}\n`);

  for (const q of QUESTIONS) {
    process.stdout.write(`▶ [${q.agent.toUpperCase()}] ${q.id} … `);

    try {
      const res = await runQuestion(q, supabase);
      results.push(res);

      console.log(
        `OK (${res.steps} steps, ${res.toolCalls.length} tool calls)`,
      );

      // Consola human-readable por pregunta
      console.log(`  Pregunta : ${q.question}`);
      if (res.toolCalls.length > 0) {
        for (const tc of res.toolCalls) {
          console.log(
            `  [tool]   ${tc.name} → ${tc.resultSummary.split("\n")[0]}`,
          );
        }
      }
      const preview =
        res.answer.length > 400
          ? res.answer.slice(0, 400) + "…"
          : res.answer;
      console.log(`  Respuesta: ${preview}`);
      console.log();
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      console.log(`ERROR: ${errorMsg}`);
      results.push({
        id: q.id,
        agent: q.agent,
        question: q.question,
        answer: "",
        toolCalls: [],
        steps: 0,
        error: errorMsg,
      });
    }
  }

  // Resumen agregado
  const ok = results.filter((r) => !r.error).length;
  const withToolUse = results.filter((r) => r.toolCalls.length > 0).length;
  const totalToolCalls = results.reduce((s, r) => s + r.toolCalls.length, 0);

  console.log("=".repeat(70));
  console.log("RESUMEN");
  console.log("=".repeat(70));
  console.log(`Preguntas OK:           ${ok}/${QUESTIONS.length}`);
  console.log(`Con tool calls:         ${withToolUse}/${ok}`);
  console.log(`Total tool calls:       ${totalToolCalls}`);
  console.log();
  console.log("Por pregunta:");
  for (const r of results) {
    const tools = r.toolCalls.map((t) => t.name).join(", ") || "—";
    const status = r.error ? "ERROR" : "OK   ";
    console.log(
      `  ${status} ${r.id.padEnd(22)} steps:${r.steps} tools:[${tools}]`,
    );
  }

  const outPath = "scripts/eval/_coach-qa-report.json";
  writeFileSync(
    outPath,
    JSON.stringify(
      {
        runAt: new Date().toISOString(),
        chatModel: CHAT_MODEL,
        summary: { total: QUESTIONS.length, ok, withToolUse, totalToolCalls },
        results,
      },
      null,
      2,
    ),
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
