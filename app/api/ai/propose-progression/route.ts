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
 * - En natación con `dimension: "distance_m"` el schema exige múltiplos de 25 m
 *   (la longitud real de la piscina). Ver `buildOutputSchema`.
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

/**
 * Longitud mínima de una piscina: en natación TODA distancia prescrita es un
 * múltiplo de 25 m. No es una preferencia estética, es una restricción física
 * ("no existe un 4x180") dictada por el entrenador destinatario de la app —
 * ver `docs/specs/importacion-historico-coach/metodologia-destilada.md`.
 */
const POOL_STEP_M = 25;

/** Códigos con los que puede llegar la natación (BD, fixtures y RAG en inglés). */
const SWIM_DISCIPLINE_CODES = new Set([
  "natacion",
  "natación",
  "swim",
  "swimming",
]);

function isSwimDiscipline(disciplineCode: string): boolean {
  return SWIM_DISCIPLINE_CODES.has(disciplineCode.trim().toLowerCase());
}

/**
 * Schema de salida para la disciplina concreta del block.
 *
 * Fuera de natación devuelve el `OutputSchema` base. En natación, y SOLO cuando
 * el LLM elige `dimension: "distance_m"`, añade la restricción dura de piscina:
 * `base` e `increment` deben ser múltiplos de 25 m. Al serlo ambos, el valor
 * efectivo de cualquier semana (`base + (W-1)*increment`) también lo es.
 *
 * Coherente con la política del fichero: NO clampamos en silencio. Si el LLM
 * propone un `4x180`, Zod lo rechaza y el coach recibe un 502 en vez de una
 * regla que produce distancias innadables.
 *
 * (La semana de descarga sí puede caer fuera del múltiplo, porque multiplica por
 * `deload_pct`; ese redondeo lo hace ya el resolver — `roundTo25` en
 * `lib/library/block-resolver.ts`.)
 */
function buildOutputSchema(disciplineCode: string) {
  if (!isSwimDiscipline(disciplineCode)) return OutputSchema;

  return OutputSchema.superRefine((value, ctx) => {
    if (value.proposed.dimension !== "distance_m") return;
    for (const level of LEVEL_KEYS) {
      const rule = value.proposed.by_level[level];
      for (const field of ["base", "increment"] as const) {
        const n = rule[field];
        if (n % POOL_STEP_M !== 0) {
          ctx.addIssue({
            code: "custom",
            path: ["proposed", "by_level", level, field],
            message: `En natación toda distancia debe ser múltiplo de ${POOL_STEP_M} m (longitud de piscina). ${level}.${field} = ${n} no lo es.`,
          });
        }
      }
    }
  });
}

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
  const systemPrompt = buildSystemPrompt(disciplineCode);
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
      // En natación el schema exige múltiplos de piscina (ver buildOutputSchema).
      schema: buildOutputSchema(disciplineCode),
      model: modelFor("workout_variation"),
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

function buildSystemPrompt(disciplineCode: string): string {
  const swim = isSwimDiscipline(disciplineCode);

  const poolRule = swim
    ? `
- LA PISCINA MANDA (natación — restricción DURA, no negociable). Toda distancia debe ser un
  múltiplo de ${POOL_STEP_M} m, la longitud real de la piscina (50 m si el bloque ya va de 50 en 50).
  NO EXISTE un "4x180". Por eso el recorte proporcional NO conserva la proporción exacta: se
  REDONDEA al múltiplo válido. El 75% de 400 es 300 (cuadra); el 75% de 250 es 187,5 → usa 200
  o 175, JAMÁS 187. Antes una proporción aproximada que una distancia que no se puede nadar.
  Con \`dimension: "distance_m"\`, \`base\` e \`increment\` de TODOS los niveles deben ser múltiplos
  de ${POOL_STEP_M}. El schema los rechaza si no lo son: no hay clamp silencioso, la propuesta se cae.`
    : "";

  return `Eres un experto en periodización de fuerza/resistencia. Tu trabajo es proponer las \`progression_rules\` de un workout_block del catálogo.

CONCEPTO CLAVE:
- El coach define el workout en su versión MÁXIMA (nivel N10). N1 es el principiante absoluto.
- Las \`progression_rules\` definen, para cada nivel N1..N10, un \`base\` (volumen en semana 1) y un \`increment\` semanal.
- En la semana W (1-indexed), el valor efectivo = base + (W - 1) * increment.
- Existe una semana de descarga (\`deload_week\`) en la que el valor base se multiplica por \`deload_pct\` (típico 0.5-0.7).
- La \`dimension\` indica qué se progresa: "reps" (repeticiones), "duration_s" (segundos por intervalo) o "distance_m" (metros).

CÓMO ESCALA POR NIVELES EL ENTRENADOR — DOCTRINA, NO SUGERENCIA.
(Reglas dictadas por el entrenador destinatario de la app y destiladas de dos años de su
histórico real: docs/specs/importacion-historico-coach/metodologia-destilada.md. Prevalecen
sobre cualquier heurística general de periodización que conozcas.)
- ESCALONADO, NUNCA CONTINUO. Los diez niveles NO son diez valores distintos: son unos POCOS
  escalones repetidos. DOS o incluso TRES niveles consecutivos comparten EXACTAMENTE el mismo
  \`base\` (y el mismo \`increment\`), tal cual, sin variación. El valor solo cambia al saltar de
  escalón. Palabras del entrenador: "puede que dos niveles o tres juntos tengan el mismo
  entreno tal cual".
  Forma correcta de \`by_level\` (dimension "reps"): N1=N2=N3=6 · N4=N5=8 · N6=N7=N8=9 · N9=N10=10.
  Forma INCORRECTA: una rampa con un valor distinto en cada nivel (6,7,8,9,10,11,12,13,14,15).
- DOS MECÁNICAS, y SOLO dos, para bajar de escalón. Elige UNA:
  (a) QUITAR una serie/repetición entera → mueve \`dimension: "reps"\` (10x400 → 9x400).
  (b) BAJAR LOS METROS de las series en proporción → mueve \`dimension: "distance_m"\`
      (10x400 → 10x300).
  No inventes una tercera mecánica: el recupero, la zona y el material NO son diales de escalado.
- SALTOS FINOS SOLO EN ALTA INTENSIDAD. Recortar 25 o 75 m es un escalón real únicamente en
  series CORTAS por encima de Z4 (8x50 Z6 → 8x25 Z6). En series largas o suaves (10x400 Z2)
  restar 25 m es ruido, no un escalón: ahí la dimensión correcta es "reps" y se quita una
  repetición entera.${poolRule}

HEURÍSTICA DE INGENIERÍA (nuestra, NO confirmada por el entrenador — cede ante lo anterior):
- N1 ≈ 30-40% del valor de N10, como orden de magnitud para arrancar la curva.

REGLAS OBLIGATORIAS:
- TODOS los niveles N1..N10 deben estar presentes.
- Los \`base\` deben crecer monotónicamente de N1 a N10 (cada nivel ≥ el anterior). La IGUALDAD
  entre niveles consecutivos es lo NORMAL, no la excepción: es lo que produce el escalonado.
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
  POOL_STEP_M,
  isSwimDiscipline,
  buildOutputSchema,
  buildSystemPrompt,
};
