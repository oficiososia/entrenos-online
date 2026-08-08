/**
 * Eval de CALIDAD de diseño del copiloto.
 *
 * Para varias peticiones "generales" del coach (sin estructura, solo intención),
 * pide a gpt-5 que diseñe el entreno canónico (N10) igual que haría la tool
 * `propose_family`, y luego previsualiza algunos niveles por propagación
 * determinista (las mismas funciones puras que usa previewFamilyLevels).
 *
 * ── A/B DE MODELO `chat` (gpt-5 vs gpt-5-mini) ────────────────────────────
 * QUÉ COMPARA: la calidad del diseño del N10 (y su propagación) con el modelo
 * actual de la task `chat` (gpt-5) vs un candidato más barato. El modelo del
 * agente se toma de la env `CHAT_MODEL` (default gpt-5); NO toca prod. Salida
 * a consola para lectura del coach / entrenador-juez.
 *
 * Uso:
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/copilot-design-quality.ts
 *   CHAT_MODEL=gpt-5-mini npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/copilot-design-quality.ts
 */

import "dotenv/config";
import { generateText, tool } from "ai";
import { openai } from "@ai-sdk/openai";
import { z } from "zod";

import { LIBRARY_AGENT_SYSTEM_PROMPT } from "@/lib/ai/library-agent-prompt";

/**
 * Modelo del agente bajo prueba. Override del A/B de la task `chat` vía env
 * `CHAT_MODEL`; sin ella, el default de prod (gpt-5). NO cambia prod.
 */
const CHAT_MODEL = process.env.CHAT_MODEL?.trim() || "gpt-5";

const REQUESTS = [
  "Crea un entreno para desarrollo de Z6 de carrera, para todos los niveles.",
  "Diséñame un bloque de Z4 de natación, desarrollo de umbral, para todos los niveles.",
  "Crea un entreno de Z2 de ciclismo, base aeróbica, para todos los niveles.",
  "Quiero un bloque de Z5 de carrera, VO2max, para todos los niveles.",
  "Crea un entreno de Z1 de natación, técnica suave, para todos los niveles.",
];

// Schema = input de la tool propose_family (Opción A: la IA diseña los 10 niveles).
const proposeFamilySchema = z.object({
  name: z.string().describe("Nombre del entreno."),
  discipline_code: z.enum(["natacion", "ciclismo", "carrera"]),
  zone_code: z.string().describe("Z1..Z8"),
  objective_code: z
    .string()
    .describe(
      "mantenimiento | desarrollo_activar | desarrollo_habilidad | desarrollo_progresion | desarrollo_generico",
    ),
  levels: z
    .array(
      z.object({
        level_n: z.number().int().min(1).max(10),
        peldanos: z.array(z.string()).min(1),
      }),
    )
    .length(10)
    .describe(
      "Los 10 niveles N1..N10 como progresión coherente fácil→difícil: mismo " +
        "ejercicio escalado, mismo nº de peldaños por nivel, N1 el más fácil y " +
        "N10 el más exigente. Peldaños en notación de texto (\"8x800Z5 r=2'\").",
    ),
});

async function main() {
  console.log(`Modelo del agente: ${CHAT_MODEL}`);
  for (const request of REQUESTS) {
    console.log("\n" + "=".repeat(78));
    console.log("PETICIÓN:", request);
    console.log("=".repeat(78));
    try {
      const proposeFamily = tool({
        description:
          "Propone un entreno canónico (N10) como familia para todos los niveles.",
        inputSchema: proposeFamilySchema,
      });

      const result = await generateText({
        model: openai(CHAT_MODEL),
        system: LIBRARY_AGENT_SYSTEM_PROMPT,
        prompt:
          request +
          "\n\nDiseña el entreno canónico (nivel 10, el más exigente) y propónlo con la herramienta propose_family.",
        tools: { propose_family: proposeFamily },
        toolChoice: { type: "tool", toolName: "propose_family" },
        providerOptions: { openai: { reasoningEffort: "minimal" } },
      });

      const call = result.toolCalls.find((c) => c.toolName === "propose_family");
      if (!call) {
        console.error("  ERROR: el modelo no llamó a propose_family.");
        continue;
      }
      const object = call.input as z.infer<typeof proposeFamilySchema>;
      const byLevel = (n: number) =>
        object.levels.find((l) => l.level_n === n)?.peldanos ?? [];

      console.log(`\n  NOMBRE:    ${object.name}`);
      console.log(
        `  COORD:     ${object.discipline_code} · ${object.zone_code} · ${object.objective_code}`,
      );
      for (const n of [10, 5, 1]) {
        const label =
          n === 10 ? "N10 (más difícil)" : n === 1 ? "N1 (más fácil)" : `N${n}`;
        console.log(`\n  ${label}:`);
        byLevel(n).forEach((p, i) => console.log(`    P${i + 1}: ${p}`));
      }
    } catch (err) {
      console.error("  ERROR:", err instanceof Error ? err.message : err);
    }
  }
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
