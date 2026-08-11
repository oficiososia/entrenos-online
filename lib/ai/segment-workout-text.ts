/**
 * Segmentación IA de un entreno en (estructura, ejecución), DETRÁS del parser
 * determinista — no delante.
 *
 * La idea del coach: "usar IA para separar los bloques de entreno y luego las
 * descripciones por otro lado". Hoy 161 entrenos reales se quedan en `partial`
 * no porque estén mal medidos, sino porque la notación estructurada viene
 * MEZCLADA en la misma frase que prosa de ejecución:
 *
 *   5x4' progresivo PZ5 a PZ6   cuesta 5-7%   r= bajada
 *   └──── estructura ────────┘  └─ ejecución ─┘
 *
 * El parser determinista (`lib/workouts/parser.ts`) ya sabe separar MUCHA
 * prosa con regex (`extractModifiers`), pero no toda: hay frases que solo un
 * modelo con contexto puede reconocer como "esto no se mide". Este módulo
 * cierra ese hueco con dos pasos:
 *
 *   1. LA IA CORTA — clasifica tramos del texto como "estructura" o
 *      "ejecucion". Clasificación con contexto: lo que un modelo hace bien.
 *   2. EL PARSER CUENTA — el texto ya limpio (sin los tramos de ejecución)
 *      vuelve a pasar por `parseWorkoutDescription`, el mismo parser
 *      determinista de siempre. Nunca es la IA quien mide.
 *
 * ## LA REGLA QUE LO HACE SEGURO (innegociable)
 *
 * La IA nunca produce ni modifica un número: solo devuelve tramos que deben
 * ser SUBCADENAS LITERALES del texto original. `verifySegments` verifica
 * carácter por carácter contra el original; cualquier tramo que el modelo
 * "recuerde mal" (alucine, corrija una errata, traduzca, redondee) se
 * RECHAZA sin más — no se usa para nada, ni para medir ni para la nota. En el
 * peor caso la IA corta mal y el parser dice que no entiende ese trozo, que
 * es exactamente lo que ya pasa hoy sin esta capa.
 *
 * ## NUNCA EMPEORA (garantía por construcción, no por esperanza)
 *
 * `parseWorkoutDescriptionWithAiAssist` SIEMPRE calcula primero el resultado
 * determinista puro (gratis, sin red) y solo lo sustituye por el resultado
 * asistido por IA si `isAtLeastAsGood` confirma que (a) el status no empeora
 * (parsed > partial > unparsed) y (b) el volumen medido total
 * (`summarizeWorkload`: distancia Y duración) no es menor que el del
 * determinista solo. Si la IA "ayuda" pero mide menos, se descarta y se
 * devuelve el resultado de siempre — la comparación es del propio código, no
 * un criterio que dependa de que el modelo se porte bien.
 *
 * ## Dónde va la prosa
 *
 * Los tramos "ejecucion" (terreno, postura, sensación, material, contexto —
 * "cuesta 5-7%", "de pie", "remadas/técnica/nado", "subiendo puerto") NO se
 * tiran: se conservan LITERALES y se anexan a `executionNotes`, el mismo
 * canal que ya usa `parser.ts` para su propia prosa inline (columna real
 * `workouts.execution_notes`, ver ARQUITECTURA-copiloto.md §2). Es el destino
 * correcto: estos tramos no pertenecen a NINGÚN paso concreto de la
 * estructura (son intención/contexto de la sesión, no de un paso), así que
 * anexarlos a un `Step.note` arbitrario sería inventar una asociación que el
 * texto no da. Los `Step.note` que el parser determinista YA deja colgando en
 * pasos concretos (drills de pie/sentado, alternativas " o ") se conservan
 * intactos: esta capa no los toca.
 *
 * ## Coste cero para lo que ya funciona
 *
 * Si `parseWorkoutDescription` ya da `status:"parsed"`, o si no se inyecta
 * `opts.llm`, esta función NUNCA llama al modelo — mismo patrón que
 * `voice-workout-split.ts` / `swim/paste-parse.ts`: el LLM es un fallback
 * INYECTABLE, así que el camino puro es testeable sin red y los 3113 entrenos
 * que ya parsean bien no pagan ni latencia ni coste ni variabilidad.
 *
 * Modelo: `modelFor("workout_parse")` (gpt-5-nano, el más barato del
 * catálogo) — misma tarea/bucket de coste que `voice-workout-split.ts` y
 * `swim/paste-parse.ts` ya usan para "entender notación del coach con
 * ayuda de IA", así que el desglose de `/usage` no se fragmenta más.
 * Timeout + `maxRetries` acotados desde el principio (ver el gotcha de
 * `lib/knowledge/embedder.ts` `EMBED_TIMEOUT_MS`: una llamada sin tope puede
 * colgar el pipeline entero si el proveedor se cuelga).
 */

import { z } from "zod";

import {
  parseWorkoutDescription,
  normalizeNotation,
  type DisciplineCode,
  type ParseResult,
} from "@/lib/workouts/parser";
import { summarizeWorkload, type WorkloadSummary } from "@/lib/workouts/progression";

/* -------------------------------------------------------------------------- */
/* Tipos de segmentación                                                      */
/* -------------------------------------------------------------------------- */

export type SegmentKind = "estructura" | "ejecucion";

/** Tramo tal y como lo devuelve el modelo, SIN verificar todavía. */
export interface RawTextSegment {
  text: string;
  kind: SegmentKind;
}

/** Tramo YA verificado como subcadena literal del original, con su offset. */
export interface TextSegment extends RawTextSegment {
  /** Offset (inclusive) en el texto original normalizado. */
  start: number;
  /** Offset (exclusivo) en el texto original normalizado. */
  end: number;
}

export interface SegmentationOutcome {
  /** Tramos verificados, en el ORDEN del texto original, sin solape. */
  segments: TextSegment[];
  /**
   * Tramos que el modelo devolvió pero que NO son subcadena literal del
   * original (alucinados, corregidos, traducidos…). Se descartan sin más: no
   * se usan para medir ni para la nota. Es la prueba viviente de la regla de
   * seguridad — ver `segment-workout-text.test.ts`.
   */
  rejected: string[];
  /**
   * Huecos del original que ningún tramo verificado cubre (normalmente
   * separadores sueltos). Diagnóstico only: se dejan TAL CUAL en el texto
   * limpio (nunca se descartan por no estar etiquetados).
   */
  uncovered: string[];
}

/* -------------------------------------------------------------------------- */
/* Verificación: la propiedad de seguridad, en código                         */
/* -------------------------------------------------------------------------- */

/**
 * Marcador de zona (`Z1`.."Z8", `PZ4`) en cualquier posición del tramo. Por
 * la propia definición del prompt, una zona SIEMPRE es "estructura" — nunca
 * "ejecucion". Un tramo "ejecucion" que contenga una de estas es indicio de
 * que el modelo etiquetó de más (se llevó por delante contenido medible
 * junto con la prosa, típicamente al agrupar en un tramo demasiado ancho).
 * Ver `segment-workout-text.test.ts` para el caso real que lo motivó: un
 * tramo "ejecucion" que se tragó "400 … Z1" junto con "remadas/técnica/nado"
 * —cada substring seguía siendo literal (no hay alucinación), pero excindir
 * ese tramo entero le quitaba a la estructura una zona real y cambiaba el
 * volumen medido. Mismo patrón que `looksLikeNotation` de
 * `voice-workout-split.ts`.
 */
const ZONE_MARKER_RE = /\bp?z\s*[1-8]\b/i;

/**
 * Verifica cada tramo crudo contra el texto ORIGINAL: debe aparecer como
 * subcadena literal, EN ORDEN (búsqueda desde el final del tramo anterior, no
 * desde el principio) para que dos tramos no puedan reclamar el mismo trozo
 * de texto ni un tramo "adelantarse" a otro que en realidad va antes.
 *
 * Un tramo que no verifica (falso, fuera de orden, o simplemente no está) se
 * RECHAZA — no se busca con más flexibilidad (sin trim, sin normalizar
 * espacios, sin ignorar mayúsculas): cualquier margen de maniobra aquí es
 * exactamente el hueco por el que se colaría una alucinación numérica.
 * También se rechaza una "ejecucion" que contenga zona (`ZONE_MARKER_RE`).
 */
export function verifySegments(
  original: string,
  raw: readonly RawTextSegment[],
): SegmentationOutcome {
  const segments: TextSegment[] = [];
  const rejected: string[] = [];
  let cursor = 0;

  for (const r of raw) {
    const text = r.text;
    if (!text) continue;
    const idx = original.indexOf(text, cursor);
    if (idx === -1) {
      rejected.push(text);
      continue;
    }
    // Guarda de coherencia (ver ZONA_MARKER_RE arriba): una "ejecucion" con
    // zona dentro no se fía — se rechaza y el hueco queda SIN excindir (el
    // texto se conserva tal cual, el camino más conservador posible).
    if (r.kind === "ejecucion" && ZONE_MARKER_RE.test(text)) {
      rejected.push(text);
      continue;
    }
    segments.push({ text, kind: r.kind, start: idx, end: idx + text.length });
    cursor = idx + text.length;
  }

  const uncovered: string[] = [];
  let prevEnd = 0;
  for (const seg of segments) {
    const gap = original.slice(prevEnd, seg.start).trim();
    if (gap) uncovered.push(gap);
    prevEnd = seg.end;
  }
  const tailGap = original.slice(prevEnd).trim();
  if (tailGap) uncovered.push(tailGap);

  return { segments, rejected, uncovered };
}

/* -------------------------------------------------------------------------- */
/* Reconstrucción: excisión de los tramos de ejecución                        */
/* -------------------------------------------------------------------------- */

/**
 * Reconstruye el texto "solo estructura" quitando cada tramo `ejecucion`
 * verificado y dejando un ÚNICO espacio en su lugar (nunca pega dos tokens
 * que quedaban separados por prosa). Todo lo demás —tramos `estructura` Y los
 * huecos que ningún tramo cubrió— se conserva EXACTO y en su sitio: esta
 * función nunca reordena, solo excinde. Es deliberado: la gramática del
 * parser depende de que ciertos tramos se lean SEGUIDOS (`5x4' progresivo
 * PZ5 a PZ6` es una sola unidad — reps + rampa), así que unir tramos de
 * estructura con "+" o reordenarlos rompería justo lo que se quiere arreglar.
 */
export function exciseExecutionSpans(
  original: string,
  segments: readonly TextSegment[],
): { cleanedText: string; prose: string } {
  let cleaned = "";
  let cursor = 0;
  const proseParts: string[] = [];

  for (const seg of segments) {
    cleaned += original.slice(cursor, seg.start); // hueco previo, intacto
    if (seg.kind === "ejecucion") {
      proseParts.push(seg.text);
      cleaned += " ";
    } else {
      cleaned += seg.text;
    }
    cursor = seg.end;
  }
  cleaned += original.slice(cursor);

  return {
    cleanedText: cleaned.replace(/\s+/g, " ").trim(),
    prose: proseParts.join(" · ").replace(/\s+/g, " ").trim(),
  };
}

/* -------------------------------------------------------------------------- */
/* Llamada al modelo (inyectable, igual que voice-workout-split / paste-parse) */
/* -------------------------------------------------------------------------- */

const SegmentKindSchema = z.enum(["estructura", "ejecucion"]);

const RawSegmentSchema = z.object({
  text: z.string().min(1).max(400),
  kind: SegmentKindSchema,
});

const SegmentationOutputSchema = z.object({
  segments: z.array(RawSegmentSchema).min(1).max(60),
});

export type SegmentationLlmOutput = z.infer<typeof SegmentationOutputSchema>;

/** Modelo del Vercel AI SDK, inyectable — en runtime `modelFor("workout_parse")`. */
export interface SegmentLlm {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  model: any;
}

/**
 * Cota dura de latencia (mismo motivo que `EMBED_TIMEOUT_MS` de
 * `lib/knowledge/embedder.ts`): esta llamada corre DETRÁS del parser
 * determinista, así que ya estamos en el camino lento — no puede además
 * colgarse sin límite.
 *
 * MEDIDO en vivo (no supuesto): con `reasoningEffort:"low"` (ver
 * `defaultGenerate`) gpt-5-nano tarda 5-12 s reales por llamada en esta
 * tarea; sin el dial de esfuerzo se fueron a 15-40 s (razonamiento oculto de
 * 2.000-6.000 tokens para una clasificación mecánica). 30 s deja margen ~3×
 * sobre lo peor medido sin ser una espera eterna.
 */
const SEGMENT_TIMEOUT_MS_DEFAULT = 30_000;

export type GenerateSegmentFn = (args: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  model: any;
  system: string;
  prompt: string;
  abortSignal?: AbortSignal;
}) => Promise<SegmentationLlmOutput>;

const SEGMENT_SYSTEM = `Eres el ayudante que separa un entreno escrito por un entrenador de triatlón en DOS capas, para que un parser determinista pueda medirlo.

1) "estructura" — todo lo MEDIBLE: repeticiones ("8x100"), distancias/tiempos ("100", "4'", "30\\""), zonas ("Z1".."Z8", "PZ4"), descansos ("r=15\\"", "R=200Z1", "R'=3'"), salidas de natación ("c/1'40"), rampas de progresión CON zonas ("progresivo PZ5 a PZ6"), símbolos de agrupación ("+", ";", paréntesis).

2) "ejecucion" — todo lo que NO se mide en metros/segundos/zona: terreno y postura ("cuesta 5-7%", "de pie", "sentado", "en llano"), intensidad dicha en palabras ("suave", "fuerte", "cómodo"), técnica y material ("remadas/técnica/nado", "con palas"), contexto narrativo ("subiendo puerto", "alcanzando 95%fcmax en el último minuto"), alternativas ("o 200Z1"), matices de carácter del descanso ("activo").

REGLA DE ORO, INNEGOCIABLE: cada "text" que devuelvas debe ser una COPIA LITERAL, carácter por carácter, de un fragmento del texto original — mismos acentos, mayúsculas, comillas y espacios exactos. NO corrijas erratas, NO traduzcas, NO parafrasees, NO redondees ni completes NADA que no esté ya escrito. Si dudas si algo es medible, clasifícalo como "ejecucion": nunca inventes una medida.

Corta en tantos tramos como haga falta — un tramo puede ser una sola palabra. Devuélvelos EN EL ORDEN en que aparecen en el texto original, sin saltarte ninguno hacia atrás. No hace falta cubrir el 100% del texto (puedes dejar fuera separadores sueltos como comas o guiones), pero cualquier palabra con contenido debe caer en algún tramo.`;

function buildSegmentPrompt(text: string, disciplineCode: DisciplineCode): string {
  return `## Disciplina
${disciplineCode}

## Entreno (texto exacto — cópialo tal cual al citarlo, no lo alteres)
${text}

## Tarea
Devuelve los tramos de "estructura" y "ejecucion", en orden, copiados LITERALMENTE del texto de arriba.`;
}

const defaultGenerate: GenerateSegmentFn = async ({ model, system, prompt, abortSignal }) => {
  const { generateObject } = await import("ai");
  const { recordAiUsage } = await import("@/lib/ai/usage-recorder");
  const { object, usage } = await generateObject({
    model,
    schema: SegmentationOutputSchema,
    system,
    prompt,
    abortSignal,
    // Cota dura de reintentos: sin esto el SDK reintenta 2 veces por defecto,
    // multiplicando la espera de un proveedor lento justo en el camino que ya
    // es el fallback caro. Ver la nota de cabecera sobre el gotcha de embedText.
    maxRetries: 1,
    providerOptions: {
      openai: {
        // MEDIDO en vivo (verificación de esta tarea, ver el informe): sin
        // esto gpt-5-nano gasta 2.000-6.000 tokens de razonamiento OCULTO en
        // una clasificación mecánica de tramos — 15 a 40 s por llamada.
        // Mismo síntoma que ya arregló `swim-generator.ts`
        // (SWIM_REASONING_EFFORT) y `app/api/chat/route.ts`. Se probaron los
        // dos diales bajos: "minimal" recorta a ~1.5 s pero la calidad cae
        // (el modelo deja de separar tramos, a veces clasifica al revés);
        // "low" se queda en 5-12 s y clasifica bien en la muestra real
        // probada — el mismo valor por defecto que ya eligió
        // SWIM_REASONING_EFFORT para gpt-5. Es el punto de la curva
        // coste/calidad que corresponde a "modelo barato" del encargo: más
        // barato que esto ya no clasifica, más caro no hace falta.
        reasoningEffort: "low",
      },
    },
  });
  await recordAiUsage({ task: "workout_parse", usage });
  return object;
};

/**
 * Llama al modelo para segmentar `text` y verifica cada tramo devuelto contra
 * el propio `text` (ver `verifySegments`). Lanza si el modelo falla o si se
 * supera el timeout — el llamante (`parseWorkoutDescriptionWithAiAssist`)
 * decide cómo degradar; esta función no oculta el error.
 */
export async function segmentWorkoutText(
  text: string,
  disciplineCode: DisciplineCode,
  opts: { llm: SegmentLlm; timeoutMs?: number; generate?: GenerateSegmentFn },
): Promise<SegmentationOutcome> {
  const generate = opts.generate ?? defaultGenerate;
  const timeoutMs = opts.timeoutMs ?? SEGMENT_TIMEOUT_MS_DEFAULT;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const out = await generate({
      model: opts.llm.model,
      system: SEGMENT_SYSTEM,
      prompt: buildSegmentPrompt(text, disciplineCode),
      abortSignal: controller.signal,
    });
    return verifySegments(text, out.segments);
  } catch (err) {
    if (controller.signal.aborted) {
      throw new Error(
        `La segmentación IA superó el presupuesto de ${timeoutMs / 1000} s y se abortó (evita colgar el parseo).`,
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/* -------------------------------------------------------------------------- */
/* Comparación "no empeora" (status + volumen medido)                         */
/* -------------------------------------------------------------------------- */

const STATUS_RANK: Record<ParseResult["status"], number> = {
  parsed: 3,
  partial: 2,
  unparsed: 1,
};

const ZERO_WORKLOAD: WorkloadSummary = { total_distance_m: 0, total_duration_s: 0, total_reps: 0 };

/**
 * ¿`candidate` es al menos tan bueno como `baseline`? Dos condiciones, las
 * DOS tienen que cumplirse:
 *   1. El status no empeora (parsed > partial > unparsed).
 *   2. El volumen medido (`summarizeWorkload`: distancia Y duración, incluye
 *      rests) no es MENOR en ninguna de las dos dimensiones.
 *
 * (2) es la guarda que importa de verdad: un status igual con MENOS volumen
 * medido sería exactamente el "fantasma del metro" que este proyecto lleva
 * meses cazando (un tramo mal etiquetado como "ejecucion" que se excinde y se
 * lleva por delante metros/segundos reales). Sin ella, "no empeora" solo
 * miraría la etiqueta, no el número.
 */
export function isAtLeastAsGood(baseline: ParseResult, candidate: ParseResult): boolean {
  if (STATUS_RANK[candidate.status] < STATUS_RANK[baseline.status]) return false;
  const base = baseline.structure ? summarizeWorkload(baseline.structure) : ZERO_WORKLOAD;
  const cand = candidate.structure ? summarizeWorkload(candidate.structure) : ZERO_WORKLOAD;
  if (cand.total_distance_m < base.total_distance_m) return false;
  if (cand.total_duration_s < base.total_duration_s) return false;
  return true;
}

/* -------------------------------------------------------------------------- */
/* API pública: parser determinista + reintento asistido por IA               */
/* -------------------------------------------------------------------------- */

export type AiAssistSource =
  /** El determinista bastó (o no hay modelo inyectado): coste cero, sin tocar la IA. */
  | "parse"
  /** La IA re-segmentó y el resultado mejoró (o igualó) al determinista: se usa. */
  | "ai_segmented"
  /** Se intentó la IA pero el resultado no mejoró sobre el determinista: se descarta. */
  | "ai_no_improvement"
  /** La llamada a la IA falló (timeout, red, modelo): se cae al determinista. */
  | "ai_error";

export interface SegmentCoverage {
  /** Nº de tramos "estructura" verificados que la IA identificó. */
  structureSegments: number;
  /** Nº de tramos "ejecucion" verificados. */
  executionSegments: number;
  /** Nº de tramos que el modelo devolvió y NO verificaron (alucinados/alterados) — descartados. */
  rejectedSegments: number;
  /**
   * Avisos que el parser determinista SIGUE dejando sobre el texto ya
   * limpiado — la señal de "esto necesita tu ojo" a nivel de fragmento. Cada
   * aviso es un trozo concreto que ni la IA (al no marcarlo bien) ni el
   * parser (al no reconocerlo) resolvieron del todo.
   */
  unresolvedWarnings: string[];
}

export interface AiAssistedParseResult extends ParseResult {
  source: AiAssistSource;
  /** Presente siempre que se intentó la IA (con éxito o no), para diagnóstico. */
  segmentation?: SegmentationOutcome;
  segmentCoverage?: SegmentCoverage;
}

/** Concatena notas sin duplicar vacíos, mismo criterio que `voice-workout-split.ts`. */
function joinNotes(...parts: Array<string | undefined | null>): string | undefined {
  const joined = parts
    .map((p) => (p ?? "").trim())
    .filter(Boolean)
    .join(" · ")
    .replace(/\s+/g, " ")
    .trim();
  return joined || undefined;
}

/**
 * Parsea `description` con el parser determinista y, SOLO si se queda en
 * `partial`/`unparsed` y hay un modelo inyectado, reintenta tras separar
 * estructura de ejecución con IA. Ver la doc de cabecera del módulo para las
 * garantías (nunca inventa números, nunca empeora, coste cero cuando no hace
 * falta).
 *
 * PURA cuando no se pasa `opts.llm` (o cuando el determinista ya basta):
 * mismo patrón que `splitDictatedWorkout` / `parsePastedSwimWorkout` — el
 * modelo es un fallback inyectable, así que el camino principal (los 3113
 * entrenos que ya parsean) es testeable sin red y no paga nada de esto.
 */
export async function parseWorkoutDescriptionWithAiAssist(
  description: string,
  disciplineCode: DisciplineCode,
  opts: { llm?: SegmentLlm; timeoutMs?: number; generate?: GenerateSegmentFn } = {},
): Promise<AiAssistedParseResult> {
  const baseline = parseWorkoutDescription(description, disciplineCode);

  if (baseline.status === "parsed" || !opts.llm) {
    return { ...baseline, source: "parse" };
  }

  const normalized = normalizeNotation((description ?? "").trim());
  if (!normalized) {
    return { ...baseline, source: "parse" };
  }

  let segmentation: SegmentationOutcome;
  try {
    segmentation = await segmentWorkoutText(normalized, disciplineCode, {
      llm: opts.llm,
      timeoutMs: opts.timeoutMs,
      generate: opts.generate,
    });
  } catch (err) {
    return {
      ...baseline,
      source: "ai_error",
      warnings: [
        ...baseline.warnings,
        `Segmentación IA no disponible: ${err instanceof Error ? err.message : String(err)}`,
      ],
    };
  }

  const structureSegments = segmentation.segments.filter((s) => s.kind === "estructura");
  if (structureSegments.length === 0) {
    // Nada que reintentar: o la IA no vio estructura, o todos sus tramos se
    // rechazaron por no verificar. El determinista de siempre manda.
    return { ...baseline, source: "ai_no_improvement", segmentation };
  }

  const { cleanedText, prose } = exciseExecutionSpans(normalized, segmentation.segments);
  const candidate = parseWorkoutDescription(cleanedText, disciplineCode);
  const candidateWithNotes: ParseResult = {
    ...candidate,
    executionNotes: joinNotes(candidate.executionNotes, prose),
  };

  const segmentCoverage: SegmentCoverage = {
    structureSegments: structureSegments.length,
    executionSegments: segmentation.segments.length - structureSegments.length,
    rejectedSegments: segmentation.rejected.length,
    unresolvedWarnings: candidate.warnings,
  };

  if (!isAtLeastAsGood(baseline, candidateWithNotes)) {
    return { ...baseline, source: "ai_no_improvement", segmentation, segmentCoverage };
  }

  return { ...candidateWithNotes, source: "ai_segmented", segmentation, segmentCoverage };
}
