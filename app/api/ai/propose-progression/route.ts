/**
 * POST /api/ai/propose-progression
 *
 * Dado un `workout_blocks.id`, devuelve una propuesta de `progression_rules`
 * generada por LLM:
 *   1. Lee el block (structure + zone + discipline + tags).
 *   2. Recupera 2-3 blocks similares con `findSimilarBlocks()` como few-shot.
 *   3. Llama al LLM (gpt-5-mini vía `modelFor("workout_variation")`) con un
 *      schema zod que define `ProgressionRules` ancladas en N10 (porque el
 *      coach define el workout al nivel 10).
 *   4. NO persiste — la UI/review pane decide si guardar.
 *
 * Notas:
 * - Ownership: `workout_blocks` son catálogo (sin coach_id). Por ahora sólo
 *   exigimos auth. Cuando exista coach_id en blocks o en workouts ligados,
 *   añadir aquí el check.
 * - Timeout: 30s con AbortController (mismo patrón que refine-mesocycles).
 * - Si el LLM devuelve valores fuera de rango, dejamos que Zod los rechace —
 *   NO clampamos en silencio (decisión del coach revisarlo).
 */

import { generateObject } from "ai";
import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { modelFor } from "@/lib/ai/model-config";
import { findSimilarBlocks } from "@/lib/library/find-similar-blocks";

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

const LEVEL_KEYS = [
  "N1",
  "N2",
  "N3",
  "N4",
  "N5",
  "N6",
  "N7",
  "N8",
  "N9",
  "N10",
] as const;

const InputSchema = z.object({
  block_id: z.number().int().positive(),
  meso_weeks: z.number().int().min(1).max(12),
});

const LevelRuleSchema = z.object({
  base: z
    .number()
    .positive()
    .max(1000)
    .describe("Valor base en semana 1 para este nivel (reps, segundos o metros)"),
  increment: z
    .number()
    .min(0)
    .max(1000)
    .describe(
      "Incremento semanal: semana W aplica base + (W-1)*increment. 0 = volumen constante.",
    ),
});

const ByLevelSchema = z.object({
  N1: LevelRuleSchema,
  N2: LevelRuleSchema,
  N3: LevelRuleSchema,
  N4: LevelRuleSchema,
  N5: LevelRuleSchema,
  N6: LevelRuleSchema,
  N7: LevelRuleSchema,
  N8: LevelRuleSchema,
  N9: LevelRuleSchema,
  N10: LevelRuleSchema,
});

const ProgressionRulesSchema = z.object({
  weeks: z.number().int().min(1).max(12),
  deload_week: z.number().int().min(1).max(12),
  deload_pct: z
    .number()
    .min(0.3)
    .max(1)
    .describe(
      "Factor aplicado en la semana de descarga (0.3-1). Típico 0.5-0.7.",
    ),
  dimension: z.enum(["reps", "duration_s", "distance_m"]),
  by_level: ByLevelSchema,
});

const OutputSchema = z.object({
  proposed: ProgressionRulesSchema,
  rationale: z
    .string()
    .min(1)
    .describe(
      "1-2 frases en español explicando la elección de dimensión, el anclaje en N10 y la curva de progresión.",
    ),
});

export type ProposeProgressionOutput = z.infer<typeof OutputSchema>;

// ---------------------------------------------------------------------------
// POST handler
// ---------------------------------------------------------------------------

export async function POST(req: Request) {
  // 1. Auth (workout_blocks son catálogo, sin coach_id; solo requerimos sesión)
  await requireUser();

  // 2. Parse + validate body
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return new Response("JSON inválido.", { status: 400 });
  }

  const parsed = InputSchema.safeParse(body);
  if (!parsed.success) {
    return new Response(parsed.error.message, { status: 400 });
  }

  const { block_id, meso_weeks } = parsed.data;

  const supabase = await createClient();

  // 3. Fetch the target block
  const { data: block, error: blockError } = await supabase
    .from("workout_blocks")
    .select("id, discipline_id, zone_id, level_id, structure, notes")
    .eq("id", block_id)
    .single();

  if (blockError || !block) {
    return new Response("Block no encontrado.", { status: 404 });
  }

  // 4. Fetch discipline + zone codes (for the prompt)
  const [{ data: discRow }, { data: zoneRow }] = await Promise.all([
    supabase
      .from("disciplines")
      .select("code, name")
      .eq("id", block.discipline_id)
      .maybeSingle(),
    block.zone_id !== null
      ? supabase
          .from("zones")
          .select("code, name")
          .eq("id", block.zone_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const disciplineCode = discRow?.code ?? "";
  const disciplineName = discRow?.name ?? disciplineCode;
  const zoneCode = zoneRow?.code ?? "";
  const zoneName = zoneRow?.name ?? zoneCode;

  // 5. Fetch tags for this block (codes only — we don't need labels for prompt)
  //    Inline query: same shape as lib/library/queries.ts::fetchTagsByBlockIds
  //    but only codes.
  const tagCodes = await fetchTagCodesForBlock(supabase, block_id);

  // 6. RAG: find 2-3 similar blocks with existing progression_rules
  const similar = await findSimilarBlocks(
    {
      disciplineId: block.discipline_id,
      zoneId: block.zone_id,
      tagCodes,
      excludeBlockId: block_id,
      limit: 3,
    },
    { client: supabase },
  );

  // 7. Build prompts
  const systemPrompt = buildSystemPrompt();
  const userPrompt = buildUserPrompt({
    block: {
      id: block.id,
      structure: block.structure,
      notes: block.notes,
      discipline_code: disciplineCode,
      discipline_name: disciplineName,
      zone_code: zoneCode,
      zone_name: zoneName,
      tag_codes: tagCodes,
    },
    similar,
    mesoWeeks: meso_weeks,
  });

  // 8. Call AI with 30s timeout
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);

  let aiOutput: ProposeProgressionOutput;
  try {
    const { object } = await generateObject({
      model: modelFor("workout_variation"),
      schema: OutputSchema,
      system: systemPrompt,
      prompt: userPrompt,
      abortSignal: controller.signal,
    });
    aiOutput = object;
  } catch (err: unknown) {
    if (
      typeof err === "object" &&
      err !== null &&
      "name" in err &&
      (err as { name: string }).name === "AbortError"
    ) {
      return new Response("La IA tardó demasiado. Inténtalo de nuevo.", {
        status: 504,
      });
    }
    console.error("[propose-progression] generateObject error:", err);
    return new Response("Error generando propuesta de progresión.", {
      status: 502,
    });
  } finally {
    clearTimeout(timeout);
  }

  return Response.json({
    proposed: aiOutput.proposed,
    rationale: aiOutput.rationale,
    examples_used: similar.length,
  });
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Devuelve los `code`s de los tags asociados a un block. Inline (no usamos el
 * helper privado de `lib/library/queries.ts` para evitar acoplar el AI route
 * a esa estructura de tipos / dependencias del client de cookies).
 *
 * Degrada elegante: si la query falla, devuelve [] y dejamos que el RAG opere
 * sin tags compartidos (similar a findSimilarBlocks).
 */
async function fetchTagCodesForBlock(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  blockId: number,
): Promise<string[]> {
  const { data, error } = await supabase
    .from("workout_tag_assignments")
    .select("workout_tags(code)")
    .eq("block_id", blockId);

  if (error) {
    console.warn("[propose-progression] tag fetch error (non-fatal):", error);
    return [];
  }

  const codes: string[] = [];
  for (const row of (data ?? []) as Array<{
    workout_tags: { code: string } | { code: string }[] | null;
  }>) {
    if (!row.workout_tags) continue;
    const tags = Array.isArray(row.workout_tags)
      ? row.workout_tags
      : [row.workout_tags];
    for (const t of tags) {
      if (t?.code) codes.push(t.code);
    }
  }
  return codes;
}

function buildSystemPrompt(): string {
  return `Eres un experto en periodización de fuerza/resistencia. Tu trabajo es proponer las \`progression_rules\` de un workout_block del catálogo.

CONCEPTO CLAVE:
- El coach define el workout en su versión MÁXIMA (nivel N10). N1 es el principiante absoluto.
- Las \`progression_rules\` definen, para cada nivel N1..N10, un \`base\` (volumen en semana 1) y un \`increment\` semanal.
- En la semana W (1-indexed), el valor efectivo = base + (W - 1) * increment.
- Existe una semana de descarga (\`deload_week\`) en la que el valor base se multiplica por \`deload_pct\` (típico 0.5-0.7).
- La \`dimension\` indica qué se progresa: "reps" (repeticiones), "duration_s" (segundos por intervalo) o "distance_m" (metros).

REGLAS OBLIGATORIAS:
- TODOS los niveles N1..N10 deben estar presentes.
- N1 debe ser aproximadamente 30-40% del valor de N10 (curva razonable para principiantes).
- Los \`base\` deben crecer monotónicamente de N1 a N10 (cada nivel ≥ el anterior).
- Los \`increment\` pueden ser iguales o ligeramente mayores en niveles altos, pero coherentes.
- Elige la \`dimension\` según el tipo de bloque:
  · Si la estructura tiene pasos \`repeat\` con \`reps\` como driver del volumen → "reps".
  · Si la estructura tiene intervalos definidos por tiempo (running, ciclismo de resistencia) → "duration_s".
  · Si es natación, atletismo de pista o ciclismo con boyas/marcas → "distance_m".
- La estructura del workout (zona, modalidad, tipo de pasos) NO cambia entre niveles — SOLO escala la \`dimension\` elegida.
- \`weeks\` = \`deload_week\` para un mesociclo estándar (la última semana es la descarga).
- Responde en español.`;
}

interface PromptBlockInput {
  id: number;
  structure: unknown;
  notes: string | null;
  discipline_code: string;
  discipline_name: string;
  zone_code: string;
  zone_name: string;
  tag_codes: string[];
}

interface PromptSimilarBlock {
  id: number;
  name: string | null;
  discipline_code: string;
  zone_code: string;
  structure: unknown;
  progression_rules: unknown;
  shared_tag_count: number;
}

function buildUserPrompt(args: {
  block: PromptBlockInput;
  similar: PromptSimilarBlock[];
  mesoWeeks: number;
}): string {
  const { block, similar, mesoWeeks } = args;

  const structureJson = JSON.stringify(block.structure ?? null, null, 2);
  const tagLine =
    block.tag_codes.length > 0 ? block.tag_codes.join(", ") : "(sin tags)";

  const examplesSection =
    similar.length === 0
      ? "Sin ejemplos previos — propón basándote en buenas prácticas generales."
      : similar
          .map((s, i) => {
            return `### Ejemplo ${i + 1}: block #${s.id}${s.name ? ` "${s.name}"` : ""}
- Disciplina: ${s.discipline_code} · Zona: ${s.zone_code} · Tags compartidos: ${s.shared_tag_count}
- Structure:
\`\`\`json
${JSON.stringify(s.structure ?? null, null, 2)}
\`\`\`
- progression_rules YA definidas (úsalas como referencia de forma):
\`\`\`json
${JSON.stringify(s.progression_rules, null, 2)}
\`\`\``;
          })
          .join("\n\n");

  return `## Block objetivo
- ID: ${block.id}
- Nombre / notas: ${block.notes ?? "(sin nombre)"}
- Disciplina: ${block.discipline_name} (${block.discipline_code})
- Zona: ${block.zone_name} (${block.zone_code})
- Tags: ${tagLine}
- Mesociclo: ${mesoWeeks} semanas totales (incluida descarga)

## Estructura del block (definida por el coach al nivel N10)
\`\`\`json
${structureJson}
\`\`\`

## Ejemplos few-shot (blocks similares con progression_rules ya definidas)
${examplesSection}

## Tarea
Propón un objeto \`progression_rules\` completo (con todos los niveles N1..N10) más un \`rationale\` de 1-2 frases en español explicando:
1. Qué \`dimension\` elegiste y por qué.
2. Cómo escalaste de N1 a N10 (anclando N10 en el volumen del coach).
3. Qué \`deload_pct\` aplicaste y por qué.

Recuerda: \`weeks\` debe ser ${mesoWeeks} y \`deload_week\` típicamente también ${mesoWeeks}.

Para inferir los valores de N10, MIRA la \`structure\` del block: los campos relevantes según dimension son \`reps\` de los \`repeat\`, o \`duration_s\` / \`distance_m\` de los \`interval\`. Anclate ahí y baja la curva hasta N1.`;
}

// Re-export schemas for tests
export const __testing = {
  InputSchema,
  OutputSchema,
  ProgressionRulesSchema,
  ByLevelSchema,
  LEVEL_KEYS,
};
