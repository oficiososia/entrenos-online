/**
 * POST /api/ai/propose-progression
 *
 * Dado un `workout_blocks.id`, devuelve una propuesta de `progression_rules`
 * generada por LLM:
 *   1. Lee el block + la estructura REAL del canónico de su familia (N10) —
 *      ver `fetchCanonicalStructure` — más zone + discipline + tags.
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
 *   (la longitud real de la piscina) SALVO en `mode: "relative"` (ver más abajo).
 *   Ver `buildOutputSchema`.
 * - `mode`: el LLM puede proponer `"relative"` (factores sobre la medida real de
 *   la semilla — preferido) o `"absolute"` (valor final dictado). Si este campo
 *   no sobrevive el parseo de Zod, TODA regla nueva cae a "absoluto" en
 *   silencio — ver `lib/library/block-resolver.ts::resolveWithRule`.
 */

import { generateObject } from "ai";
import { z } from "zod";

import { coachDeLaRuta } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { respuestaSiCuotaAgotada } from "@/lib/ai/cuota";
import { mensajeDeFormulario } from "@/lib/errores";
import { modelFor } from "@/lib/ai/model-config";
import { recordAiUsage } from "@/lib/ai/usage-recorder";
import { checkRateLimit } from "@/lib/rate-limit";
import { findSimilarBlocks } from "@/lib/library/find-similar-blocks";

// Rate-limit por usuario+ruta. Ruta de IA cara (LLM); tope 10/min.
// NOTA: `lib/rate-limit.ts` es SOLO-MEMORIA (per-instance) — no sirve en
// multi-instancia; para v1 (un entrenador) basta. Migrar a Vercel KV / Upstash
// si se llega a multiusuario: el hook queda listo (cambiar checkRateLimit).
const AI_RATE_MAX = 10;
const AI_RATE_WINDOW_MS = 60_000;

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
    .describe(
      "Valor base en semana 1 para este nivel. Su significado depende de `mode` " +
        '(campo hermano en ProgressionRules): en "absolute" es el valor FINAL ' +
        '(reps, segundos o metros); en "relative" es un FACTOR adimensional ' +
        "(N10 = 1.00) que el motor multiplica por la medida real de la semilla.",
    ),
  increment: z
    .number()
    .min(0)
    .max(1000)
    .describe(
      "Incremento semanal: semana W aplica base + (W-1)*increment. 0 = volumen " +
        "(o factor, en modo relative) constante. Mismo `mode` que `base`.",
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
  // P0 fix: sin este campo, Zod lo descartaba silenciosamente al parsear (un
  // z.object sin .passthrough() elimina claves no declaradas) y
  // `resolveWithRule` trataba TODA regla nueva como "absolute" — ver
  // `lib/library/block-resolver.ts:184` (`rule.mode === "relative" ? ... :
  // "absolute"`). El default ausente SIGUE siendo "absolute" (retrocompat con
  // las reglas ya calibradas); este campo solo permite que las reglas NUEVAS
  // puedan ser "relative" explícitamente.
  mode: z
    .enum(["relative", "absolute"])
    .optional()
    .describe(
      'Cómo leer `base`/`increment` de `by_level`. "relative" (PREFIERE este ' +
        "por defecto): son factores adimensionales (N10 = 1.00) que el motor " +
        'multiplica por la medida real de la semilla — la semilla manda siempre. ' +
        '"absolute": son el valor final que TÚ fijas, sin derivarlo de la ' +
        "semilla — solo cuando el coach dicta un número concreto. Si no se " +
        'envía, se trata como "absolute" por retrocompatibilidad.',
    ),
  by_level: ByLevelSchema,
});

const OutputSchema = z.object({
  proposed: ProgressionRulesSchema,
  rationale: z
    .string()
    .min(1)
    .describe(
      "1-2 frases en español explicando la elección de dimensión, el `mode` (relative/absolute), el anclaje en N10 y la curva de progresión.",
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
    // Modo relativo: `base`/`increment` son FACTORES (p.ej. 0.364), no metros.
    // La piscina se respeta DESPUÉS, cuando el resolver multiplica el factor
    // por la medida real de la semilla y cuantiza a 25 m
    // (`quantizeForDimension` en block-resolver.ts) — exigir aquí que el
    // FACTOR sea múltiplo de 25 rechazaría CUALQUIER propuesta relativa en
    // natación. La restricción dura solo aplica a valores ya absolutos
    // (ausente o "absolute").
    if (value.proposed.mode === "relative") return;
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
  // 1. Auth (workout_blocks son catálogo, sin coach_id; solo requerimos sesión).
  //    Guardamos el usuario para imputarle el gasto de IA.
  // Solo entrenadores (auditoría oct-2026, A3): 403 a una cuenta de atleta.
  const puerta = await coachDeLaRuta({ sinSesion: "login" });
  if (puerta.respuesta) return puerta.respuesta;
  const user = puerta.user;

  // 1b. Rate-limit por usuario+ruta (ver nota sobre solo-memoria arriba).
  const rl = checkRateLimit(
    `${user.id}:propose-progression`,
    AI_RATE_MAX,
    AI_RATE_WINDOW_MS,
  );
  if (!rl.ok) {
    const retryAfterSec = Math.max(1, Math.ceil((rl.retryAfterMs ?? 1000) / 1000));
    return new Response("Demasiadas propuestas seguidas. Prueba en un momento.", {
      status: 429,
      headers: { "Retry-After": String(retryAfterSec) },
    });
  }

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

  const { block_id, meso_weeks } = parsed.data;

  const supabase = await createClient();

  // 3. Fetch the target block
  const { data: block, error: blockError } = await supabase
    .from("workout_blocks")
    .select("id, discipline_id, zone_id, level_id, family_id, structure, notes")
    .eq("id", block_id)
    .single();

  if (blockError || !block) {
    return new Response("Block no encontrado.", { status: 404 });
  }

  // 3.5. Resolve the REAL structure for the prompt. `workout_blocks.structure`
  // can be a collapsed parse for multi-peldaño families (a placeholder
  // `interval` + the real text in `note` — ver `lib/workouts/parser.ts`); la
  // fuente fiable es `workouts.structure` del canónico (N10) de la familia.
  // Degrada a `block.structure` si el block no tiene familia o algo falla.
  const realStructure = await fetchCanonicalStructure(supabase, block);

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
      structure: realStructure,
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
    const { object, usage } = await generateObject({
      // En natación el schema exige múltiplos de piscina (ver buildOutputSchema).
      schema: buildOutputSchema(disciplineCode),
      model: modelFor("workout_variation"),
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

/**
 * Devuelve la estructura REAL del entreno canónico para alimentar al LLM, en
 * vez de `workout_blocks.structure`.
 *
 * Por qué: `workout_blocks.structure` es una foto puntual (ver
 * `supabase/migrations/20260608150000_backfill_workout_blocks_structure.sql`)
 * y, para familias multi-peldaño, puede ser un parse colapsado — un único
 * `interval` placeholder (p.ej. "1 metro") con el texto real del entreno en
 * `note` (ver el modo de fallo de `lib/workouts/parser.ts`). La estructura
 * fiable — los peldaños/variaciones reales — vive en `workouts.structure`.
 *
 * Resolución:
 * 1. Si el block pertenece a una familia (`family_id`), busca el
 *    `canonical_block_id` (N10) de esa familia: el coach define el workout en
 *    su versión máxima ahí, sea cual sea el nivel del `block_id` recibido.
 * 2. Lee los peldaños (`workouts`) de ese block canónico (o del propio
 *    `block_id` si no hay familia — block de catálogo standalone), ordenados
 *    por `variation_index`, y usa el primero con `structure` no nula — mismo
 *    criterio que usaba `propagateFamily` (retirado el 16-oct) para el peldaño
 *    "base" al calcular targets del block-nivel.
 * 3. Si cualquier paso falla o no hay peldaños con estructura, degrada a
 *    `block.structure` (comportamiento histórico) — nunca lanza.
 */
async function fetchCanonicalStructure(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  block: { id: number; family_id: string | null; structure: unknown },
): Promise<unknown> {
  try {
    let canonicalBlockId: number = block.id;

    if (block.family_id) {
      const { data: familyRow } = await supabase
        .from("workout_families")
        .select("canonical_block_id")
        .eq("id", block.family_id)
        .maybeSingle();
      if (familyRow?.canonical_block_id) {
        canonicalBlockId = familyRow.canonical_block_id;
      }
    }

    const { data: peldanos, error } = await supabase
      .from("workouts")
      .select("structure, variation_index")
      .eq("block_id", canonicalBlockId)
      .order("variation_index", { ascending: true });

    if (error || !peldanos) return block.structure ?? null;

    const withStructure = (peldanos as Array<{ structure: unknown }>).find(
      (p) => p.structure != null,
    );

    return withStructure?.structure ?? block.structure ?? null;
  } catch (err) {
    console.warn(
      "[propose-progression] real structure fetch error (non-fatal, using workout_blocks.structure):",
      err,
    );
    return block.structure ?? null;
  }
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
- Elige \`mode\` según cómo obtuviste el valor de cada nivel:
  · \`"relative"\` (PREFIÉRELO por defecto) — \`base\`/\`increment\` son FACTORES
    adimensionales (N10 = 1.00): el motor los multiplica por la medida REAL de
    la estructura del block de arriba, así que la semilla manda siempre. Es el
    modo que ya usa el motor determinista del sistema (\`defaultScalingRule\`).
  · \`"absolute"\` — SOLO cuando fijas tú el valor final (reps, segundos o
    metros) sin derivarlo de la semilla, p.ej. porque el coach dicta un número
    concreto que no es una fracción de N10. Si dudas, usa \`"relative"\`.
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
2. Qué \`mode\` elegiste (relative/absolute) y por qué.
3. Cómo escalaste de N1 a N10 (anclando N10 en el volumen del coach).
4. Qué \`deload_pct\` aplicaste y por qué.

Recuerda: \`weeks\` debe ser ${mesoWeeks} y \`deload_week\` típicamente también ${mesoWeeks}.

Para inferir los valores de N10, MIRA la \`structure\` del block: los campos relevantes según dimension son \`reps\` de los \`repeat\`, o \`duration_s\` / \`distance_m\` de los \`interval\`. Anclate ahí y baja la curva hasta N1. Si eliges \`mode: "relative"\`, N10 vale 1.00 (factor neutro: la semilla intacta, tal cual la definió el coach) y el resto de niveles son fracciones de esa medida real — no inventes un valor absoluto.`;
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
