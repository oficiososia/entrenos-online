/**
 * POST /api/ai/regenerate-block-structure
 *
 * Dado un `workout_blocks.id` cuyo `structure` ES NULL, genera una propuesta de
 * estructura en shape `steps:` v1 unificado, basándose en:
 *   1. Contexto del bloque (disciplina, zona Friel, nivel N, objetivo, notas, tags).
 *   2. Few-shot: 3 bloques similares con structure y progression_rules YA validados.
 *   3. Métrica primaria determinista según disciplina/zona (natación → distance_m,
 *      ciclismo → duration_s, carrera Z1-Z2 → duration_s, carrera Z3+ → distance_m).
 *
 * NO PERSISTE: devuelve la propuesta para que el usuario la revise en la UI
 * (Stage 7E). Esta ruta SOLO regenera bloques vacíos (structure IS NULL); si el
 * bloque ya tiene structure, responde 422.
 *
 * Pattern: mirror exacto de `/api/ai/propose-progression`.
 */

import { generateObject } from "ai";
import { z } from "zod";

import { coachDeLaRuta } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { respuestaSiCuotaAgotada } from "@/lib/ai/cuota";
import { mensajeDeFormulario } from "@/lib/errores";
import { modelFor } from "@/lib/ai/model-config";
import { recordAiUsage } from "@/lib/ai/usage-recorder";
import { findSimilarBlocks } from "@/lib/library/find-similar-blocks";

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

const ZONE_CODES = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"] as const;

const InputSchema = z.object({
  block_id: z.number().int().positive(),
});

// Step union: interval | repeat (recursivo)
// Zod requiere `z.lazy()` para tipos recursivos.
interface IntervalStepShape {
  type: "interval";
  target: { zone: (typeof ZONE_CODES)[number] };
  duration_s?: number;
  distance_m?: number;
  notes?: string;
  intensity_hint?: string;
}
interface RepeatStepShape {
  type: "repeat";
  reps: number;
  children: StepShape[];
}
type StepShape = IntervalStepShape | RepeatStepShape;

const IntervalStepSchema: z.ZodType<IntervalStepShape> = z.object({
  type: z.literal("interval"),
  target: z.object({
    zone: z.enum(ZONE_CODES),
  }),
  duration_s: z.number().positive().max(36_000).optional(),
  distance_m: z.number().positive().max(100_000).optional(),
  notes: z.string().max(500).optional(),
  intensity_hint: z.string().max(200).optional(),
});

const RepeatStepSchema: z.ZodType<RepeatStepShape> = z.lazy(() =>
  z.object({
    type: z.literal("repeat"),
    reps: z.number().int().positive().max(50),
    children: z.array(StepSchema).min(1),
  }),
);

const StepSchema: z.ZodType<StepShape> = z.lazy(() =>
  z.union([IntervalStepSchema, RepeatStepSchema]),
);

const ModernStepsStructureSchema = z.object({
  version: z.literal(1),
  steps: z.array(StepSchema).min(1),
});

const OutputSchema = z.object({
  proposed_structure: ModernStepsStructureSchema,
  rationale: z
    .string()
    .min(1)
    .describe(
      "1-2 frases en español explicando la elección de la estructura y métrica.",
    ),
  primary_metric: z.enum(["distance_m", "duration_s"]),
});

export type RegenerateBlockStructureOutput = z.infer<typeof OutputSchema> & {
  examples_used: number;
};

// ---------------------------------------------------------------------------
// Helpers: primary metric resolver
// ---------------------------------------------------------------------------

/**
 * Decide la métrica primaria de cada bloque según disciplina + zona.
 *
 * Reglas:
 *   - natacion → siempre distance_m (la piscina se mide en metros).
 *   - ciclismo → siempre duration_s (intervalos/zonas se prescriben por tiempo).
 *   - carrera Z1-Z2 → duration_s (rodajes largos por tiempo).
 *   - carrera Z3-Z8 → distance_m (intervalos de pista por distancia).
 *   - gimnasio → lanza error: este endpoint NO aplica a fuerza/calistenia.
 */
function resolvePrimaryMetric(
  disciplineCode: string,
  zoneCode: string,
): "distance_m" | "duration_s" {
  const disc = disciplineCode.toLowerCase();
  if (disc === "natacion" || disc === "natación") return "distance_m";
  if (disc === "ciclismo") return "duration_s";
  if (disc === "carrera") {
    // Z1, Z2 → tiempo; Z3+ → distancia.
    if (zoneCode === "Z1" || zoneCode === "Z2") return "duration_s";
    return "distance_m";
  }
  if (disc === "gimnasio" || disc === "gym") {
    throw new GymNotSupportedError();
  }
  // Fallback razonable para disciplinas desconocidas: tiempo.
  return "duration_s";
}

class GymNotSupportedError extends Error {
  constructor() {
    super(
      "El endpoint de regeneración no aplica a bloques de gimnasio. Crea la estructura manualmente.",
    );
    this.name = "GymNotSupportedError";
  }
}

// ---------------------------------------------------------------------------
// POST handler
// ---------------------------------------------------------------------------

export async function POST(req: Request) {
  // 1. Auth (guardamos el usuario para imputarle el gasto de IA)
  // Solo entrenadores (auditoría oct-2026, A3): 403 a una cuenta de atleta.
  const puerta = await coachDeLaRuta({ sinSesion: "login" });
  if (puerta.respuesta) return puerta.respuesta;
  const user = puerta.user;

  // Cuota PERSISTENTE por entrenador, leída de `ai_usage` (auditoría 13-dic, M1).
  const cuotaAgotada = await respuestaSiCuotaAgotada(await createClient(), user.id);
  if (cuotaAgotada) return cuotaAgotada;

  // 2. Parse + validate body
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return new Response("JSON inválido.", { status: 400 });
  }

  const parsed = InputSchema.safeParse(body);
  if (!parsed.success) {
    return new Response(mensajeDeFormulario(parsed.error), { status: 400 });
  }

  const { block_id } = parsed.data;

  const supabase = await createClient();

  // 3. Fetch the target block
  const { data: block, error: blockError } = await supabase
    .from("workout_blocks")
    .select(
      "id, discipline_id, zone_id, level_id, objective_id, notes, structure",
    )
    .eq("id", block_id)
    .single();

  if (blockError || !block) {
    return new Response("Block no encontrado.", { status: 404 });
  }

  // 4. Sanidad: SOLO regenera bloques vacíos (structure IS NULL).
  if (block.structure !== null && block.structure !== undefined) {
    return new Response(
      "Este bloque ya tiene structure. Usa /api/ai/propose-progression u otro endpoint para modificarla — este endpoint sólo regenera bloques vacíos.",
      { status: 422 },
    );
  }

  // 5. Fetch metadata (discipline code/name, zone code/name, objective code/name, level n)
  //    Queries planas para evitar el gotcha de PostgREST inner-join silencioso.
  const [{ data: discRow }, { data: zoneRow }, { data: objRow }, { data: lvlRow }] =
    await Promise.all([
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
      block.objective_id !== null
        ? supabase
            .from("objectives")
            .select("code, name")
            .eq("id", block.objective_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      block.level_id !== null
        ? supabase
            .from("athlete_levels")
            .select("n")
            .eq("id", block.level_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

  const disciplineCode = discRow?.code ?? "";
  const disciplineName = discRow?.name ?? disciplineCode;
  const zoneCode = zoneRow?.code ?? "";
  const zoneName = zoneRow?.name ?? zoneCode;
  const objectiveCode = objRow?.code ?? "";
  const objectiveName = objRow?.name ?? objectiveCode;
  const levelN: number | null = (lvlRow as { n?: number } | null)?.n ?? null;

  // 6. Compute primary_metric (determinista — rechazamos gimnasio aquí).
  let primaryMetric: "distance_m" | "duration_s";
  try {
    primaryMetric = resolvePrimaryMetric(disciplineCode, zoneCode);
  } catch (err) {
    if (err instanceof GymNotSupportedError) {
      return new Response(err.message, { status: 422 });
    }
    throw err;
  }

  // 7. Fetch tags del bloque (pueden estar vacíos para bloques sin structure).
  const tagCodes = await fetchTagCodesForBlock(supabase, block_id);

  // 8. RAG: find 3 similar blocks con structure + progression_rules ya en producción.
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

  // 9. Build prompts
  const systemPrompt = buildSystemPrompt();
  const userPrompt = buildUserPrompt({
    block: {
      id: block.id,
      notes: block.notes,
      discipline_code: disciplineCode,
      discipline_name: disciplineName,
      zone_code: zoneCode,
      zone_name: zoneName,
      objective_code: objectiveCode,
      objective_name: objectiveName,
      level_n: levelN,
      tag_codes: tagCodes,
    },
    similar,
    primaryMetric,
  });

  // 10. Call AI with 30s timeout (mirror de refine-mesocycles)
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);

  let aiOutput: z.infer<typeof OutputSchema>;
  try {
    const { object, usage } = await generateObject({
      model: modelFor("workout_variation"),
      schema: OutputSchema,
      system: systemPrompt,
      prompt: userPrompt,
      abortSignal: controller.signal,
    });
    aiOutput = object;
    await recordAiUsage({
      task: "workout_variation",
      usage,
      metadata: { block_id },
      // Cast: la interfaz mínima del helper no admite el cliente tipado.
      supabase: supabase,
      userId: user.id,
    });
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
    console.error("[regenerate-block-structure] generateObject error:", err);
    return new Response("Error generando propuesta de estructura.", {
      status: 502,
    });
  } finally {
    clearTimeout(timeout);
  }

  // 11. Validar que el primary_metric devuelto coincida con el calculado.
  //     Si la IA cambió la métrica, rechazamos en lugar de fix silencioso.
  if (aiOutput.primary_metric !== primaryMetric) {
    return new Response(
      `La IA devolvió primary_metric "${aiOutput.primary_metric}" pero esta combinación disciplina/zona requiere "${primaryMetric}". Reintenta.`,
      { status: 422 },
    );
  }

  return Response.json({
    proposed_structure: aiOutput.proposed_structure,
    rationale: aiOutput.rationale,
    examples_used: similar.length,
    primary_metric: primaryMetric,
  });
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Devuelve los `code`s de los tags asociados a un block. Degrada elegante:
 * si la query falla, devuelve [] (bloques sin structure pueden estar sin tags).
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
    console.warn(
      "[regenerate-block-structure] tag fetch error (non-fatal):",
      error,
    );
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
  return `Eres experto en periodización de triatlón. Generas la estructura JSON de un entreno modelo basándote en su contexto (disciplina, zona Friel, nivel N, objetivo) y ejemplos de entrenos similares ya validados en producción.

OUTPUT SCHEMA (ÚNICO permitido):
\`\`\`json
{
  "proposed_structure": {
    "version": 1,
    "steps": [
      { "type": "interval", "target": { "zone": "Z3" }, "duration_s": 60, "notes": "...", "intensity_hint": "..." },
      { "type": "repeat", "reps": 8, "children": [ <steps> ] }
    ]
  },
  "rationale": "1-2 frases en español",
  "primary_metric": "distance_m" | "duration_s"
}
\`\`\`

REGLAS DURAS (no negociables):
- SOLO existen dos tipos de step: \`interval\` y \`repeat\`. NO inventes \`rest\`, \`ramp\`, \`brick\`, etc.
- \`target.zone\` debe ser uno de Z1, Z2, Z3, Z4, Z5, Z6, Z7, Z8.
- NO uses el shape antiguo con clave top-level \`blocks:\`. SOLO \`steps:\` v1.
- Cada \`interval\` debe llevar O BIEN \`duration_s\` O BIEN \`distance_m\`, no ambos a la vez en el mismo step.
- Natación: SOLO \`distance_m\` en intervals (la piscina se mide en metros).
- Carrera zonas Z3-Z8: SOLO \`distance_m\` (intervalos de pista por distancia).
- Carrera Z1-Z2 y todo el ciclismo: SOLO \`duration_s\`.
- Warmup: el PRIMER step debe ser un interval en Z1 (calentar siempre suave), excepto si la zona del bloque es Z1.
- Cooldown: el ÚLTIMO step debe ser un interval en Z1 (vuelta a la calma), excepto si la zona del bloque es Z1.
- Series con recuperación: usa \`type: "repeat"\` envolviendo dos intervals (work + rest) como children.
- Volumen total razonable según nivel: N1 ≈ 30-40% del volumen de N10, escala lineal. El bloque se define al nivel N del coach (el que viene en el contexto).
- \`rationale\`: 1-2 frases en español explicando elección de métrica + cómo escalaste el volumen al nivel del bloque.

Genera una estructura completa que un coach humano firmaría como válida.`;
}

interface PromptBlockInput {
  id: number;
  notes: string | null;
  discipline_code: string;
  discipline_name: string;
  zone_code: string;
  zone_name: string;
  objective_code: string;
  objective_name: string;
  level_n: number | null;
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
  primaryMetric: "distance_m" | "duration_s";
}): string {
  const { block, similar, primaryMetric } = args;

  const tagLine =
    block.tag_codes.length > 0 ? block.tag_codes.join(", ") : "sin tags";

  const levelLine = block.level_n !== null ? `N${block.level_n}` : "N?";

  const examplesSection =
    similar.length === 0
      ? "Sin ejemplos previos en el catálogo — propón basándote en buenas prácticas generales y en las reglas del system prompt."
      : similar
          .map((s, i) => {
            return `### Ejemplo ${i + 1}: block #${s.id}${
              s.name ? ` "${s.name}"` : ""
            }
- Disciplina: ${s.discipline_code} · Zona: ${s.zone_code} · Tags compartidos: ${s.shared_tag_count}
- Structure (shape \`steps:\` v1):
\`\`\`json
${JSON.stringify(s.structure ?? null, null, 2)}
\`\`\`
- progression_rules de referencia:
\`\`\`json
${JSON.stringify(s.progression_rules, null, 2)}
\`\`\``;
          })
          .join("\n\n");

  return `## Bloque a regenerar (structure IS NULL)
- ID: ${block.id}
- Disciplina: ${block.discipline_name} (${block.discipline_code})
- Zona Friel: ${block.zone_name} (${block.zone_code})
- Nivel: ${levelLine}
- Objetivo: ${block.objective_name} (${block.objective_code})
- Métrica principal (determinista): ${primaryMetric}
- Notas previas del coach: ${block.notes ?? "ninguna"}
- Tags: ${tagLine}

## Ejemplos similares (mismo contexto, ya en producción)
${examplesSection}

## Tarea
Genera el JSON \`proposed_structure\` para este bloque en shape \`steps:\` v1 unificado, respetando las reglas duras del system prompt. Devuelve también:
- \`rationale\` (1-2 frases en español)
- \`primary_metric\` (debe ser exactamente "${primaryMetric}" — viene determinado por la disciplina y la zona, NO lo cambies).

Recuerda anclar el volumen al nivel ${levelLine} del bloque. Si no había ejemplos previos, indícalo brevemente en el rationale.`;
}

// Re-export schemas + helpers for tests
export const __testing = {
  InputSchema,
  OutputSchema,
  ModernStepsStructureSchema,
  StepSchema,
  IntervalStepSchema,
  RepeatStepSchema,
  ZONE_CODES,
  resolvePrimaryMetric,
  GymNotSupportedError,
};
