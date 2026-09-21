/**
 * TRANSFORMACIÓN de un entreno de natación: el coach PEGA un entreno (el suyo,
 * el de otra app, el de un club) + una INSTRUCCIÓN acotada, y el sistema
 * devuelve el MISMO entreno con ese cambio aplicado.
 *
 *   "me vas a cambiar este entreno para hacerlo con pull y palas
 *    manteniendo el objetivo"
 *
 * Lo que distingue esto de una generación o de una variación:
 *  · `generate_swim_*` inventa contenido nuevo (el volumen y la forma los
 *    decide el sistema a partir del nivel).
 *  · `vary_swim_session` PRESERVA la serie principal y REESCRIBE lo de
 *    alrededor.
 *  · TRANSFORMAR preserva TODO —volumen, zona objetivo, arquitectura de sets—
 *    y solo cambia el eje que pidió el coach (material, estilo, modo). Es la
 *    operación con el contrato más estrecho de las tres, y por eso es la única
 *    que VERIFICA ese contrato en código tras la respuesta del modelo
 *    (`transform-invariants.ts`) y REINTENTA con el error concreto.
 *
 * GUARDAS que se aplican (las mismas del generador, reutilizadas, no copiadas):
 *  · `assembleSwimStructure` — parseo duro de la notación por segmento, repair
 *    de los fallos conocidos del LLM, anti-degenerado y redondeo a piscina.
 *  · `capContinuousUmbral` — tope de continuo >800 m en Z4+.
 *  · `equipmentNotAvailable` — cross-check del material disponible.
 *  · `runExpertChecks` — los checks deterministas del entrenador experto; un P0
 *    (estructura inválida / segmento no parseable) cuenta como violación y
 *    dispara reintento.
 *  · `reviewSwimSession` — el crítico experto completo (opcional, por defecto
 *    ON): puntúa el rubric y devuelve issues. NO bloquea: informa.
 *
 * GUARDAS que NO se aplican, a propósito (y por qué):
 *  · `enforceVolumeRange` — reescala el total al rango TÍPICO DEL NIVEL. Aquí
 *    el contrato es el volumen DEL ENTRENO DEL COACH, no el del nivel:
 *    aplicarlo pelearía contra el invariante de volumen y reescribiría el
 *    entreno que el coach acaba de pegar.
 *  · `enforceWarmupFloor` — AÑADE metros suaves hasta el piso de calentamiento.
 *    Añadir volumen que el coach no pegó rompe el invariante de volumen. Si el
 *    entreno original venía con poco calentamiento, eso se REPORTA (el
 *    expert-review lo detecta), no se corrige por la espalda.
 *
 * Este módulo NO persiste nada: devuelve una PROPUESTA para la card del
 * copiloto (el coach acepta / edita / descarta).
 */

import { generateObject } from "ai";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";

import { modelFor } from "@/lib/ai/model-config";
import { recordAiUsage } from "@/lib/ai/usage-recorder";
import type { Database } from "@/lib/database.types";
import { mensajeYRegistro } from "@/lib/errores-registro";
import { searchKnowledge } from "@/lib/knowledge/search";
import { buildCitations, type Citation } from "@/lib/knowledge/citation";
import { summarizeWorkload } from "@/lib/workouts/progression";
import { stringifyStructure } from "@/lib/workouts/stringify";
import {
  assembleSwimStructure,
  capContinuousUmbral,
  equipmentNotAvailable,
  buildReferenceSection,
  mainSignature,
  type RagReference,
  type SwimSegmentMeta,
  type SwimSegmentRole,
  type SwimSessionProposal,
} from "@/lib/ai/swim-generator";
import { runExpertChecks } from "@/lib/ai/swim/expert-checks";
import {
  reviewSwimSession,
  type ExpertReviewResult,
} from "@/lib/ai/swim/expert-review";
import {
  architectureSignature,
  checkTransformInvariants,
  equipmentLabel,
  parseTransformIntent,
  zoneVolumeM,
  type InvariantCheck,
  type TransformIntent,
} from "@/lib/ai/swim/transform-invariants";
import {
  SWIM_EQUIPMENT,
  SWIM_MODES,
  SWIM_STROKES,
  type SwimEquipment,
  type SwimMode,
  type WorkoutStructure,
} from "@/lib/workouts/structure";

type Db = SupabaseClient<Database>;

const SWIM_SPORT_CODE = "swimming";

/* ========================================================================== */
/* Schema de salida del LLM                                                    */
/* ========================================================================== */

const TRANSFORM_SEGMENT_ROLES = [
  "warmup",
  "drill",
  "preset",
  "main",
  "pull",
  "kick",
  "cooldown",
] as const;

// Mismo shape que el schema del generador (no exportado allí). Structured
// outputs en modo estricto exige TODOS los campos en `required`: `.nullable()`
// en vez de `.optional()`, y se normaliza null→undefined al leer.
const TransformSegmentSchema = z.object({
  role: z.enum(TRANSFORM_SEGMENT_ROLES),
  text: z.string().min(1).max(300),
  stroke: z.enum(SWIM_STROKES).nullable(),
  mode: z.enum(SWIM_MODES).nullable(),
  equipment: z.array(z.enum(SWIM_EQUIPMENT)).nullable(),
  note: z.string().max(200).nullable(),
});

const TransformOutputSchema = z.object({
  segments: z.array(TransformSegmentSchema).min(1),
  rationale: z.string().min(1),
});

export type TransformLlmOutput = z.infer<typeof TransformOutputSchema>;

/**
 * Llamada al LLM, inyectable para tests (evita red y SDK en unit tests).
 */
export type GenerateTransformFn = (args: {
  system: string;
  prompt: string;
  abortSignal?: AbortSignal;
}) => Promise<TransformLlmOutput>;

/* ========================================================================== */
/* Parámetros y resultado                                                      */
/* ========================================================================== */

export interface SwimTransformParams {
  /** Segmentos del entreno BASE (los que devolvió el parseo del pegado). */
  baseSegments: SwimSegmentMeta[];
  /** Estructura ensamblada del entreno base. Es el contrato a preservar. */
  baseStructure: WorkoutStructure;
  /** Zona de la serie principal del base (el "objetivo"). */
  baseMainZone: string | null;
  /** La instrucción literal del coach. */
  instruction: string;
  pool_length_m?: number;
  level_n?: number;
  /** Material disponible (restringe lo que la IA puede usar). */
  equipment_available?: SwimEquipment[];
  methodologyCode?: string;
  /** Intentos máximos (1 + reintentos con el error concreto). Default 2. */
  maxAttempts?: number;
  /** Correr el crítico experto (LLM) sobre el resultado. Default true. */
  expertReview?: boolean;
}

export interface SwimTransformProposal
  extends Omit<SwimSessionProposal, "examples_used"> {
  /** La instrucción del coach, tal cual (la card la pinta como "foco"). */
  instruction: string;
  /** `false` si algún invariante exigible quedó sin cumplir tras los reintentos. */
  achieved: boolean;
  /** Invariantes NO conseguidos (vacío si `achieved`). NUNCA en silencio. */
  unmet: string[];
  /** Informe completo de los 4 invariantes (para la card y el informe). */
  invariants: InvariantCheck[];
  /** Qué relajó la instrucción del coach. */
  intent: TransformIntent;
  /** Nº de llamadas al modelo que hicieron falta (1 = a la primera). */
  attempts: number;
  base_total_volume_m: number;
  base_main_zone: string | null;
  base_architecture: string;
  /** Revisión del entrenador experto (si se pidió). NO bloquea: informa. */
  expert_review?: ExpertReviewResult;
}

/* ========================================================================== */
/* Prompt                                                                      */
/* ========================================================================== */

const TRANSFORM_SYSTEM = `Eres un entrenador de natación experto. El entrenador te da un entreno YA ESCRITO (suyo o de otra app) y un CAMBIO concreto. Tu trabajo es devolver EL MISMO ENTRENO con ese cambio aplicado. NO es una sesión nueva, NO es una variación libre: es una TRANSFORMACIÓN.

CONTRATO (el sistema lo VERIFICA en código después de tu respuesta y te devolverá los errores concretos si fallas):
1. MISMO VOLUMEN TOTAL. No recortes ni alargues por tu cuenta. Si el original suma 3000 m, el resultado suma 3000 m (solo se admite el redondeo a la piscina).
2. MISMA ZONA OBJETIVO. La serie principal mantiene su zona y sus metros en esa zona. Cambiar Z4 por Z3 es OTRO entreno.
3. MISMA ARQUITECTURA DE SETS. Mismas series, mismas repeticiones, mismas distancias. "8x100Z4" NO se convierte en "4x200Z4" salvo que el coach lo pida EXPLÍCITAMENTE.
4. Solo cambias el EJE QUE PIDE EL COACH: material, estilo (stroke), modo (nado/patada/brazada/técnica) y, si acaso, el send-off/descanso —que sí puede ajustarse a la nueva velocidad—.

MATERIAL — LA REGLA QUE MÁS SE INCUMPLE:
- El material va SIEMPRE en el campo estructurado "equipment" DE CADA SEGMENTO al que se aplica. Una lista por segmento: ["pull_buoy","palas"].
- PROHIBIDO escribirlo como palabra dentro de "text" ("8x100 con palas") o dejarlo como nota general del entreno: el parser descarta el segmento y ningún consumidor (visor, TrainingPeaks, cálculo de carga) se entera.
- Si el coach pide el material para TODO el entreno, ponlo en TODOS los segmentos donde tenga sentido; si lo pide para una parte, solo ahí.
- Cuando pongas "equipment", pon también el "mode" acorde: pull_buoy → brazada; tabla → patada; palas sin pull_buoy → brazada o nado según el original.
- MATERIAL COHERENTE (máx. 2 equipos por serie): PROHIBIDO palas+snorkel, palas+tabla, pull_buoy+tabla, y NUNCA ≥3 equipos en la misma serie. Nada de material de carga (palas/paracaídas/banda) en el calentamiento.

FORMATO DE CADA SEGMENTO:
- "text": SOLO notación numérica, SIN palabras.
  · "8x100Z3 c/1'45" = 8 repes de 100m en Z3, salida cada 1'45".
  · "r=15\\"" recupero intra-rep · "R=200Z1" recupero de serie · anidados "3x(4x50Z6 c/50\\")R=100Z1".
  · Trabajo por tramos dentro de una repe SIEMPRE como Nx(A+B): "4x(25+25)Z2 r=15\\"", con zona/salida del grupo pegadas tras el paréntesis.
  · Salida "c/" minúscula; descanso intra "r=" minúscula, de serie "R=" mayúscula. Zona "Z1".."Z8" pegada a la distancia (100Z3).
  · "'"=minutos, "\\""=segundos. La distancia desnuda son METROS.
- "role": warmup | drill | preset | main | pull | kick | cooldown — CONSERVA el rol de cada segmento del original.
- "stroke" / "mode" / "equipment": los ejes estructurados.
- "note": el matiz técnico (nombre del drill, cue). Opcional.

DEVUELVE TODOS LOS SEGMENTOS del entreno original, en el MISMO ORDEN, aunque a alguno no le afecte el cambio: la salida es el entreno COMPLETO transformado, no solo la parte que cambia.

"rationale" en español, 1-2 frases: qué has cambiado y por qué el objetivo se mantiene. Si te apoyas en el CONOCIMIENTO DE REFERENCIA que se te dé, CÍTALO textualmente entre corchetes tal cual su encabezado. NUNCA inventes fuentes.`;

/** Renderiza los segmentos del base tal cual, para que el LLM los reescriba. */
function baseSegmentsMd(segments: SwimSegmentMeta[]): string {
  return segments
    .map((s, i) => {
      const meta = [
        s.stroke ? `stroke=${s.stroke}` : null,
        s.mode ? `mode=${s.mode}` : null,
        s.equipment && s.equipment.length > 0
          ? `equipment=[${s.equipment.join(", ")}]`
          : null,
      ]
        .filter(Boolean)
        .join(" · ");
      return `${i + 1}. [${s.role}] "${s.text}"${meta ? ` — ${meta}` : ""}${
        s.note ? ` — nota: ${s.note}` : ""
      }`;
    })
    .join("\n");
}

/** Traduce la intención detectada a instrucciones explícitas para el modelo. */
function intentBrief(intent: TransformIntent): string {
  const lines: string[] = [];
  if (intent.addsEquipment.length > 0) {
    lines.push(
      `- Material a APLICAR (en equipment[] de los segmentos que corresponda): ${intent.addsEquipment
        .map(equipmentLabel)
        .join(", ")} → códigos exactos: ${intent.addsEquipment.join(", ")}.`,
    );
  }
  if (intent.removesEquipment) {
    lines.push("- El coach pide SIN MATERIAL: ningún segmento puede llevar equipment.");
  }
  if (intent.changesStroke) {
    lines.push(`- Estilo pedido: stroke="${intent.changesStroke}" donde aplique.`);
  }
  if (intent.wantsPull) {
    lines.push('- Trabajo de BRAZADA: mode="brazada" en los segmentos afectados.');
  }
  if (intent.wantsKick) {
    lines.push('- Trabajo de PATADA: mode="patada" en los segmentos afectados.');
  }
  lines.push(
    intent.changesVolume
      ? "- El coach SÍ pide cambiar el volumen: ajústalo a lo que pide."
      : "- El volumen total NO se toca.",
  );
  lines.push(
    intent.changesZone
      ? "- El coach SÍ pide cambiar la intensidad/zona."
      : "- La zona objetivo NO se toca.",
  );
  lines.push(
    intent.changesArchitecture
      ? "- El coach SÍ pide cambiar la estructura de las series."
      : "- La arquitectura de sets NO se toca (mismas repeticiones y distancias).",
  );
  return lines.join("\n");
}

export function buildTransformPrompt(
  p: SwimTransformParams,
  intent: TransformIntent,
  baseVolumeM: number,
  baseZoneVolumeM: number,
  poolLen: number,
  ragResults: RagReference[],
  previousViolations: string[],
): string {
  let prompt = `## Entreno PEGADO por el entrenador (base a transformar)
${baseSegmentsMd(p.baseSegments)}

## Números del base (los tienes que respetar)
- Volumen total: ${baseVolumeM} m
- Zona objetivo: ${p.baseMainZone ?? "(sin zona declarada)"}${
    p.baseMainZone ? ` · ${baseZoneVolumeM} m en esa zona` : ""
  }
- Piscina: ${poolLen} m${p.level_n ? ` · Nivel del atleta: N${p.level_n}` : ""}

## Cambio que pide el entrenador (literal)
"${p.instruction.trim()}"

## Qué implica ese cambio
${intentBrief(intent)}`;

  if (p.equipment_available && p.equipment_available.length > 0) {
    prompt += `\n\n## Material DISPONIBLE (no uses nada fuera de aquí)\n${p.equipment_available.join(", ")}`;
  }

  prompt += buildReferenceSection(ragResults, "CONOCIMIENTO TÉCNICO DE REFERENCIA");

  if (previousViolations.length > 0) {
    // Reintento: el feedback es el error CONCRETO que midió el verificador, no
    // un "inténtalo mejor". Es la diferencia entre un reintento y una tirada.
    prompt += `\n\n## ⚠️ TU INTENTO ANTERIOR ROMPIÓ EL CONTRATO — corrígelo
${previousViolations.map((v) => `- ${v}`).join("\n")}

Vuelve a emitir el entreno COMPLETO corrigiendo EXACTAMENTE eso y sin romper el resto del contrato.`;
  }

  prompt += `\n\n## Tarea
Devuelve el entreno COMPLETO transformado: todos los segmentos, en el mismo orden y con el mismo rol, con la notación numérica limpia en "text" y el material/estilo/modo en los campos estructurados. Volumen total ≈ ${baseVolumeM} m${
    p.baseMainZone ? `, con ~${baseZoneVolumeM} m en ${p.baseMainZone}` : ""
  }.`;

  return prompt;
}

/* ========================================================================== */
/* Motor                                                                       */
/* ========================================================================== */

/** Convierte la salida cruda del LLM al input del ensamblador del generador. */
function toAssembleInput(out: TransformLlmOutput, poolLen: number) {
  return {
    pool_length_m: poolLen,
    segments: out.segments.map((s) => ({
      role: s.role as SwimSegmentRole,
      text: s.text,
      stroke: s.stroke,
      mode: s.mode as SwimMode | null,
      equipment: s.equipment,
      note: s.note,
    })),
  };
}

/**
 * Transforma un entreno de natación preservando su contrato. Ver doc del módulo.
 *
 * `deps.generate` es inyectable: los tests verifican el bucle de invariantes y
 * el reintento SIN tocar la red.
 */
export async function transformSwimWorkout(
  supabase: Db,
  params: SwimTransformParams,
  opts: {
    timeoutMs?: number;
    /** Inyectable en tests: sustituye la llamada real a `generateObject`. */
    generate?: GenerateTransformFn;
    /** Inyectable en tests: sustituye el crítico experto. */
    review?: typeof reviewSwimSession;
  } = {},
): Promise<SwimTransformProposal> {
  const poolLen = params.pool_length_m ?? params.baseStructure.pool_length_m ?? 25;
  const maxAttempts = Math.max(1, Math.min(3, params.maxAttempts ?? 2));
  const intent = parseTransformIntent(params.instruction);

  const baseVolumeM = summarizeWorkload(params.baseStructure).total_distance_m;
  const baseZoneVolumeM = params.baseMainZone
    ? zoneVolumeM(params.baseStructure, params.baseMainZone)
    : 0;
  const baseArchitecture = architectureSignature(params.baseStructure);

  const ragChunks = await searchKnowledge(
    `natación ${params.instruction} ${params.baseMainZone ?? ""}`.trim(),
    { matchCount: 3, sport: SWIM_SPORT_CODE, methodology: params.methodologyCode },
  );
  const citations = buildCitations(ragChunks);

  const generate: GenerateTransformFn =
    opts.generate ??
    (async ({ system, prompt, abortSignal }) => {
      const { object, usage } = await generateObject({
        model: modelFor("swim_session"),
        schema: TransformOutputSchema,
        system,
        prompt,
        abortSignal,
      });
      await recordAiUsage({
        task: "swim_session",
        tool: "transform_swim_workout",
        usage,
        supabase,
      });
      return object;
    });

  let previousViolations: string[] = [];
  let attempts = 0;
  let best: {
    structure: WorkoutStructure;
    segments: SwimSegmentMeta[];
    rationale: string;
    warnings: string[];
    invariants: InvariantCheck[];
    violations: string[];
  } | null = null;

  while (attempts < maxAttempts) {
    attempts += 1;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 90_000);
    let out: TransformLlmOutput;
    try {
      out = await generate({
        system: TRANSFORM_SYSTEM,
        prompt: buildTransformPrompt(
          params,
          intent,
          baseVolumeM,
          baseZoneVolumeM,
          poolLen,
          ragChunks,
          previousViolations,
        ),
        abortSignal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    // ── Guardas del generador (reutilizadas, no reimplementadas) ────────────
    const assembled = assembleSwimStructure(toAssembleInput(out, poolLen));
    const capped = capContinuousUmbral(assembled.structure, poolLen);
    const structure = capped.structure;
    const warnings = [...assembled.warnings, ...capped.warnings];

    const offenders = equipmentNotAvailable(structure, params.equipment_available);
    if (offenders.length > 0) {
      warnings.push(
        `Material usado fuera del disponible: ${offenders.join(", ")} (no estaba en el material que indicó el coach).`,
      );
    }

    // ── Checks deterministas del entrenador experto ─────────────────────────
    // Un P0 (estructura inválida / segmento no parseable) es una violación
    // igual de dura que romper un invariante: se reintenta con ese mensaje.
    const expertIssues = runExpertChecks(
      { structure, warnings, rationale: out.rationale, segments: assembled.accepted },
      {
        declaredZone: params.baseMainZone ?? undefined,
        equipmentAvailable: params.equipment_available,
      },
    );
    const blocking = expertIssues.filter((i) => i.severity === "P0");

    // ── Invariantes de la transformación ────────────────────────────────────
    const report = checkTransformInvariants({
      baseStructure: params.baseStructure,
      nextStructure: structure,
      baseMainZone: params.baseMainZone,
      poolLengthM: poolLen,
      intent,
      nextSegmentTexts: assembled.accepted.map((s) => s.text),
    });

    const violations = [
      ...blocking.map((i) => `${i.message} ${i.suggestedFix ?? ""}`.trim()),
      ...report.violations,
    ];

    // Nos quedamos SIEMPRE con el último intento: si el reintento tampoco
    // cumple, es el que incorporó el feedback (y su informe es el que se
    // entrega marcado como no conseguido).
    best = {
      structure,
      segments: assembled.accepted,
      rationale: out.rationale,
      warnings,
      invariants: report.checks,
      violations,
    };

    if (violations.length === 0) break;
    previousViolations = violations;
  }

  // `best` no puede ser null: el bucle corre al menos una vez o lanza.
  const result = best!;
  const totalVolume = summarizeWorkload(result.structure).total_distance_m;
  const mainZoneVolume = params.baseMainZone
    ? zoneVolumeM(result.structure, params.baseMainZone)
    : 0;
  const achieved = result.violations.length === 0;

  const warnings = [...result.warnings];
  if (!achieved) {
    // NUNCA en silencio: el aviso viaja en `warnings` (que la card ya pinta en
    // amarillo) además de en `unmet`.
    warnings.push(
      `TRANSFORMACIÓN NO CONSEGUIDA tras ${attempts} intento(s): ${result.violations.join(" | ")}`,
    );
  }

  // ── Crítico experto (LLM). No bloquea: informa. ─────────────────────────────
  let expertReview: ExpertReviewResult | undefined;
  if (params.expertReview !== false && result.structure.steps.length > 0) {
    const reviewer = opts.review ?? reviewSwimSession;
    try {
      expertReview = await reviewer(
        {
          structure: result.structure,
          segments: result.segments,
          rationale: result.rationale,
          total_volume_m: totalVolume,
          main_zone_volume_m: mainZoneVolume,
          main_signature: mainSignature(result.segments),
          warnings,
          examples_used: 0,
          citations,
        },
        {
          declaredZone: params.baseMainZone ?? undefined,
          levelN: params.level_n,
          equipmentAvailable: params.equipment_available,
          methodologyCode: params.methodologyCode,
        },
      );
    } catch (err) {
      // El crítico experto es otra llamada al modelo: cuando la cuenta se queda
      // sin saldo, éste es uno de los avisos que se llenaban de inglés aunque
      // la transformación en sí hubiera salido bien.
      warnings.push(
        mensajeYRegistro("swim.transform_workout_critico", err, {
          queIntentaba: "El crítico experto no pudo revisar la transformación",
          contexto: { nivel: params.level_n, metodologia: params.methodologyCode ?? null },
        }),
      );
    }
  }

  return {
    structure: result.structure,
    segments: result.segments,
    rationale: result.rationale,
    total_volume_m: totalVolume,
    main_zone_volume_m: mainZoneVolume,
    main_signature: mainSignature(result.segments),
    warnings,
    citations,
    instruction: params.instruction,
    achieved,
    unmet: result.violations,
    invariants: result.invariants,
    intent,
    attempts,
    base_total_volume_m: baseVolumeM,
    base_main_zone: params.baseMainZone,
    base_architecture: baseArchitecture,
    expert_review: expertReview,
  };
}

/** Notación legible de la propuesta (lo que se guarda como `description`). */
export function transformProposalText(proposal: SwimTransformProposal): string {
  return stringifyStructure(proposal.structure, "natacion");
}

export type { Citation };
