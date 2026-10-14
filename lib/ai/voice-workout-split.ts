/**
 * Split DUAL-MODEL de un entreno DICTADO por voz (estilo TrainingPeaks).
 *
 * Un coach dicta un entreno en lenguaje natural ("8x100 crol Z3 c/1'45, después
 * 4x50 patada con tabla suave"). Esta función lo parte en DOS capas:
 *
 *  - `laps`  → esqueleto ESTRUCTURADO (distancia/tiempo + zona, parseable por
 *              máquina). Es lo que `parser.ts` ya sabe construir.
 *  - `notes` → capa RICA de texto libre (drills, técnica, cues, justificación
 *              del material) que la notación numérica NO captura.
 *
 * Estrategia (de barato a caro, igual que el resto del pipeline E2→E3):
 *  1. PARSE-ONLY (determinista, sin modelo): se separa la NOTACIÓN numérica de
 *     la PROSA con un pre-pass de tokens, se parsea la notación con
 *     `parseWorkoutDescription` y la prosa (más cualquier `note` que el parser
 *     haya dejado colgando) se conserva como `notes`. Esto es PURO y testeable
 *     sin LLM.
 *  2. LLM (opcional, inyectable): si el camino determinista no produce un
 *     esqueleto utilizable y se pasa un `model`, se usa `generateObject` con el
 *     mismo patrón que `swim-generator.ts` (segmentos con stroke/mode/equipment
 *     + un `notes` de prosa). La notación numérica de los segmentos se vuelve a
 *     pasar por `parseWorkoutDescription` para construir `laps`.
 *
 * El LLM es OPCIONAL e INYECTABLE precisamente para que el camino determinista
 * sea unit-testable SIN modelo. Este módulo NO persiste nada: devuelve el split
 * para que la UI de confirmación lo revise y el paso de persistencia del
 * catálogo lo consuma después.
 */

import { z } from "zod";

import { parseWorkoutDescription, normalizeNotation } from "@/lib/workouts/parser";
import {
  isValidStructure,
  SWIM_STROKES,
  SWIM_MODES,
  SWIM_EQUIPMENT,
  type Step,
  type SwimStroke,
  type SwimMode,
  type SwimEquipment,
  type WorkoutStructure,
} from "@/lib/workouts/structure";

/* -------------------------------------------------------------------------- */
/* Tipos públicos                                                              */
/* -------------------------------------------------------------------------- */

export type SplitDisciplineCode = "natacion" | "ciclismo" | "carrera";

/** Estado del esqueleto `laps`, alineado con `parser.ParseResult.status`. */
export type LapsStatus = "parsed" | "partial" | "unparsed";

/**
 * Segmento estructurado (solo se rellena en el camino LLM). Mismo shape que los
 * segmentos de `swim-generator.ts`: notación numérica en `text` + ejes de
 * variedad de natación (stroke/mode/equipment) + `note` de detalle técnico.
 */
export interface SplitSegment {
  text: string;
  stroke?: SwimStroke;
  mode?: SwimMode;
  equipment?: SwimEquipment[];
  note?: string;
}

export interface DictatedWorkoutSplit {
  /** Esqueleto parseable (null si no se pudo construir nada). */
  laps: WorkoutStructure | null;
  /** Estado del parseo del esqueleto. */
  lapsStatus: LapsStatus;
  /** Capa rica de prosa (drills, técnica, cues, material). Puede ir vacía. */
  notes: string;
  /** Segmentos estructurados intermedios (solo camino LLM). Opcional. */
  segments?: SplitSegment[];
  /** Avisos no bloqueantes (notación sin parsear, fallback a LLM, etc.). */
  warnings: string[];
  /** Qué camino produjo el resultado (útil para depurar / telemetría). */
  source: "parse" | "llm";
}

/**
 * Firma del modelo del LLM. La pasamos como dependencia inyectable para que el
 * camino determinista NO requiera modelo (y los tests no toquen la red). En
 * runtime se pasa `modelFor("workout_parse")` o similar; en tests un stub.
 */
export interface SplitLlm {
  /** Modelo del Vercel AI SDK (lo que devuelve `openai("...")` / `modelFor`). */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  model: any;
}

export interface SplitOptions {
  disciplineCode: SplitDisciplineCode;
  /** LLM opcional para el fallback cuando el parse determinista no basta. */
  llm?: SplitLlm;
  /** Timeout del LLM (ms). Default 60_000. */
  timeoutMs?: number;
  /**
   * Inyectable solo para tests: implementación de la llamada LLM. Por defecto
   * usa `generateObject` de `ai`. Permite testear el camino LLM con un stub sin
   * tocar la red ni importar el SDK en el test.
   */
  generate?: GenerateSplitFn;
  /**
   * Ir al modelo AUNQUE el camino determinista haya sacado algo. Es el botón
   * «Que lo lea la IA» del panel de escribir un entreno: él lo pulsa porque ve
   * en ámbar lo que el lector NO ha entendido, y un «a medias» del lector no
   * es motivo para no hacerle caso. Sin esto, cualquier cosa medible se
   * quedaba en el camino determinista y el botón no haría nada.
   */
  forzarModelo?: boolean;
}

/* -------------------------------------------------------------------------- */
/* Separación determinista: NOTACIÓN numérica vs PROSA                          */
/* -------------------------------------------------------------------------- */

/**
 * El dictado mezcla, en una sola frase, notación del coach ("8x100 Z3 c/1'45")
 * con prosa ("crol suave, céntrate en el agarre"). El parser determinista NO
 * entiende prosa (la colapsa a pasos basura o se rinde a `unparsed`). Aquí
 * separamos ambas capas con un pre-pass por "trozos":
 *
 *  - Cortamos el dictado por comas y conectores típicos del habla ("después",
 *    "luego", "y luego", "a continuación", "seguido de").
 *  - Cada trozo se clasifica: si "huele" a notación (contiene NxM, una zona Zn,
 *    `c/`, `r=`, o un literal de tiempo) → va a la cesta NOTACIÓN; si no → PROSA.
 *  - Dentro de un trozo de notación puede colgar prosa ("crol", "suave"): se
 *    extraen las palabras-prosa y se mandan a la cesta PROSA, dejando en la
 *    cesta de notación solo los tokens numéricos.
 *
 * Devuelve la notación re-ensamblada (unida con `+`, que el parser entiende como
 * concatenación de esfuerzos) y la prosa concatenada.
 */

/** Conectores del habla que separan partes de una sesión dictada. */
const SPEECH_CONNECTORS =
  /\s*(?:,|;|\.|\b(?:despu[ée]s|luego|y\s+luego|a\s+continuaci[óo]n|seguido\s+de|para\s+(?:acabar|terminar)|finalmente|por\s+[úu]ltimo|primero|al\s+final)\b)\s*/gi;

/** ¿El trozo contiene marcadores de NOTACIÓN del coach? */
function looksLikeNotation(chunk: string): boolean {
  return (
    /\d+\s*[x×]\s*\d/i.test(chunk) || // NxM (8x100)
    /\bp?z\s*[1-8]\b/i.test(chunk) || // zona Z3 / PZ4
    /[cC]\s*\/\s*\d/.test(chunk) || // send-off c/1'45
    /\br['’]?\s*[=:]\s*\d/i.test(chunk) || // recuperación r=15"
    /\d\s*['"]/.test(chunk) || // literal de tiempo 1'30"
    /\b\d{2,4}\s*m\b/i.test(chunk) // "400 m"
  );
}

/**
 * Tokens NUMÉRICOS / de notación que el parser entiende. Todo lo que no encaje
 * aquí dentro de un trozo de notación se considera prosa.
 *
 * Capturamos: reps `NxM`, grupos `(...)`, zonas `Zn`/`PZn`, send-off `c/…`,
 * recuperaciones `r=…`/`R=…`, literales de tiempo `1'30"`, distancias desnudas y
 * concatenadores `+`/`;`.
 */
const NOTATION_TOKEN =
  /\d+\s*[x×]\s*\d+(?:\s*'(?:\s*\d+)?\s*"?|\s*"|\s*m)?|[()]|p?z\s*[1-8]|[cC]\s*\/\s*[0-9'":]+|[rR]['’]?\s*[=:]\s*[0-9'":]+(?:\s*p?z\s*[1-8])?|\d+\s*'(?:\s*\d+)?\s*"?|\d+\s*"|\d+\s*m\b|\d+|[+;]/gi;

interface NotationProseSplit {
  notation: string;
  prose: string;
}

/**
 * Separa un único trozo (ya sin conectores) en su parte de notación y su prosa.
 * Extrae los tokens de notación en orden; lo que queda (palabras, adjetivos) es
 * prosa.
 */
function splitChunk(chunk: string): NotationProseSplit {
  const trimmed = chunk.trim();
  if (!trimmed) return { notation: "", prose: "" };

  if (!looksLikeNotation(trimmed)) {
    return { notation: "", prose: trimmed };
  }

  const tokens: string[] = [];
  let proseRemainder = trimmed;

  NOTATION_TOKEN.lastIndex = 0;
  let m: RegExpExecArray | null;
  const ranges: Array<[number, number]> = [];
  while ((m = NOTATION_TOKEN.exec(trimmed)) !== null) {
    if (m[0].trim()) {
      tokens.push(m[0].trim());
      ranges.push([m.index, m.index + m[0].length]);
    }
    if (m.index === NOTATION_TOKEN.lastIndex) NOTATION_TOKEN.lastIndex++; // evita bucle infinito
  }

  // Prosa = el trozo con los rangos de notación borrados.
  if (ranges.length > 0) {
    let out = "";
    let last = 0;
    for (const [s, e] of ranges) {
      out += trimmed.slice(last, s);
      last = e;
    }
    out += trimmed.slice(last);
    proseRemainder = out;
  }

  const prose = proseRemainder
    .replace(/[·,;]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Re-ensambla la notación de este trozo. Si hay varios tokens consecutivos los
  // unimos con espacio (forman un esfuerzo: "8x100 Z3 c/1'45"); el parser separa
  // esfuerzos por `+`, que añadimos entre trozos en el caller.
  const notation = tokens.join(" ").replace(/\s+/g, " ").trim();
  return { notation, prose };
}

/**
 * Separación determinista del dictado completo en (notación, prosa). PURA.
 */
export function separateNotationAndProse(transcript: string): NotationProseSplit {
  const normalized = normalizeNotation((transcript ?? "").trim());
  if (!normalized) return { notation: "", prose: "" };

  const chunks = normalized
    .split(SPEECH_CONNECTORS)
    .map((c) => c.trim())
    .filter(Boolean);

  const notationParts: string[] = [];
  const proseParts: string[] = [];

  for (const chunk of chunks) {
    const { notation, prose } = splitChunk(chunk);
    if (notation) notationParts.push(notation);
    if (prose) proseParts.push(prose);
  }

  return {
    // Esfuerzos consecutivos unidos por `+` (concatenación que el parser entiende).
    notation: notationParts.join(" + ").replace(/\s+/g, " ").trim(),
    prose: proseParts.join(". ").replace(/\s+/g, " ").trim(),
  };
}

/* -------------------------------------------------------------------------- */
/* Extracción de notas colgando del esqueleto parseado                         */
/* -------------------------------------------------------------------------- */

/**
 * Recoge TODAS las `note` que el parser haya dejado en los pasos del esqueleto
 * (texto irreductible que no supo descomponer). Esas notas son prosa del coach
 * que debe vivir en la capa `notes`, no enterrada en el árbol.
 */
export function collectStepNotes(structure: WorkoutStructure | null): string[] {
  if (!structure) return [];
  const notes: string[] = [];
  const visit = (steps: Step[]) => {
    for (const step of steps) {
      if (step.note && step.note.trim()) notes.push(step.note.trim());
      if (step.children) visit(step.children);
    }
  };
  visit(structure.steps);
  return notes;
}

/**
 * ¿La estructura tiene contenido REAL o es solo el paso basura que el parser
 * emite cuando se rinde (un `interval` con `distance_m:1` + `note` de texto
 * crudo)? Igual que `swim-generator`, no queremos colar ese placeholder como un
 * esqueleto válido: si todos los pasos son ese basura, no hay laps utilizable.
 */
export function hasMeaningfulStructure(structure: WorkoutStructure | null): boolean {
  if (!structure || structure.steps.length === 0) return false;
  let meaningful = false;
  const visit = (steps: Step[]) => {
    for (const step of steps) {
      if (step.type === "repeat") {
        meaningful = true; // una repetición real ya es estructura
        if (step.children) visit(step.children);
      } else if (step.type === "ramp") {
        meaningful = true;
      } else {
        // interval/rest: basura = distance_m===1 con note y sin más medida.
        const isPlaceholder =
          step.distance_m === 1 && !!step.note && step.duration_s === undefined;
        if (!isPlaceholder) meaningful = true;
      }
    }
  };
  visit(structure.steps);
  return meaningful;
}

/** Une fragmentos de prosa en un único texto limpio, sin duplicados vacíos. */
function joinNotes(...parts: Array<string | undefined | null>): string {
  return parts
    .map((p) => (p ?? "").trim())
    .filter(Boolean)
    .join(". ")
    .replace(/\.\s*\.\s*/g, ". ")
    .replace(/\s+/g, " ")
    .trim();
}

/* -------------------------------------------------------------------------- */
/* Camino LLM (opcional, inyectable)                                           */
/* -------------------------------------------------------------------------- */

const SPLIT_SYSTEM = `Eres el ayudante que estructura entrenos DICTADOS por voz por un entrenador de natación/triatlón. Recibes una transcripción en lenguaje natural y la partes en DOS capas, como en TrainingPeaks:

1) SEGMENTOS estructurados: cada esfuerzo como NOTACIÓN NUMÉRICA del coach en "text", SIN palabras de estilo ni material.
   · "8x100Z3 c/1'45" = 8 repes de 100m en Z3, salida cada 1'45".
   · "r=15\"" recupero intra-rep · "R=200Z1" recupero de serie · anidados "3x(4x50Z6 c/50\")R=100Z1".
   · "'"=minutos, "\\""=segundos. La distancia desnuda son METROS.
   · El ESTILO/MODO/MATERIAL van en campos aparte: stroke (crol|espalda|braza|mariposa|estilos), mode (nado|patada|brazada|tecnica), equipment (palas, pull_buoy, aletas, tabla, banda, snorkel, paracaidas).
   · "note": detalle técnico breve de ESE segmento (nombre del drill, matiz).

2) "notes": TODA la prosa de coaching que la notación NO captura (técnica, cues, sensaciones, justificación del material, instrucciones generales). En español, fiel a lo dictado.

REGLAS:
- NO inventes distancias/zonas que el coach no haya dicho. Si un segmento no tiene zona, déjalo sin zona.
- Mantén el orden del dictado.
- Si la transcripción es puro texto sin notación, deja "segments" vacío y vuelca todo en "notes".`;

// OpenAI structured outputs (modo estricto) exige todos los campos en `required`:
// usamos `.nullable()` en vez de `.optional()` y normalizamos null→undefined.
const SplitSegmentSchema = z.object({
  text: z.string().min(1).max(300),
  stroke: z.enum(SWIM_STROKES).nullable(),
  mode: z.enum(SWIM_MODES).nullable(),
  equipment: z.array(z.enum(SWIM_EQUIPMENT)).nullable(),
  note: z.string().max(200).nullable(),
});

const SplitOutputSchema = z.object({
  segments: z.array(SplitSegmentSchema),
  notes: z.string(),
});

export type SplitLlmOutput = z.infer<typeof SplitOutputSchema>;

/**
 * Firma de la llamada al LLM, inyectable para tests. Por defecto delega en
 * `generateObject` del Vercel AI SDK (import dinámico para no arrastrar el SDK
 * en bundles que solo usan el camino determinista).
 */
export type GenerateSplitFn = (args: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  model: any;
  system: string;
  prompt: string;
  abortSignal?: AbortSignal;
}) => Promise<SplitLlmOutput>;

const defaultGenerate: GenerateSplitFn = async ({
  model,
  system,
  prompt,
  abortSignal,
}) => {
  const { generateObject } = await import("ai");
  const { recordAiUsage } = await import("@/lib/ai/usage-recorder");
  const { object, usage } = await generateObject({
    model,
    schema: SplitOutputSchema,
    system,
    prompt,
    abortSignal,
  });
  await recordAiUsage({ task: "workout_parse", usage });
  return object;
};

function buildSplitPrompt(transcript: string, disciplineCode: string): string {
  return `## Disciplina
${disciplineCode}

## Transcripción dictada por el coach
${transcript.trim()}

## Tarea
Parte la transcripción en "segments" (notación numérica limpia + stroke/mode/equipment) y "notes" (toda la prosa de coaching). No inventes números que el coach no dijo.`;
}

/**
 * Ensambla la `laps` a partir de los segmentos del LLM: parsea la notación de
 * cada segmento y, en natación, inyecta stroke/mode/equipment en los `interval`
 * hoja (mismo patrón que `swim-generator.assembleSwimStructure`). Devuelve el
 * peor estado de parseo encontrado (parsed > partial > unparsed) para reflejar
 * honestamente la calidad del esqueleto.
 */
function assembleLapsFromSegments(
  segments: SplitSegment[],
  disciplineCode: SplitDisciplineCode,
): { laps: WorkoutStructure | null; status: LapsStatus; warnings: string[] } {
  const steps: Step[] = [];
  const warnings: string[] = [];
  let worst: LapsStatus = "parsed";
  const downgrade = (s: LapsStatus) => {
    if (s === "unparsed") worst = "unparsed";
    else if (s === "partial" && worst !== "unparsed") worst = "partial";
  };

  for (const seg of segments) {
    const r = parseWorkoutDescription(normalizeNotation(seg.text), disciplineCode);
    if (!r.structure || !isValidStructure(r.structure) || r.structure.steps.length === 0) {
      warnings.push(`Segmento no parseable: "${seg.text}".`);
      downgrade("unparsed");
      continue;
    }
    if (r.status !== "parsed") downgrade(r.status);
    const segSteps = r.structure.steps;
    if (disciplineCode === "natacion") {
      injectSwimMeta(segSteps, {
        stroke: seg.stroke,
        mode: seg.mode,
        equipment: seg.equipment,
      });
    }
    if (seg.note) {
      const first = segSteps[0];
      first.note = first.note ? `${first.note} · ${seg.note}` : seg.note;
    }
    steps.push(...segSteps);
  }

  if (steps.length === 0) {
    return { laps: null, status: "unparsed", warnings };
  }
  const laps: WorkoutStructure = { version: 1, steps };
  return { laps, status: worst, warnings };
}

/** Camina el árbol e inyecta stroke/mode/equipment en los `interval` hoja. */
function injectSwimMeta(
  steps: Step[],
  meta: { stroke?: SwimStroke; mode?: SwimMode; equipment?: SwimEquipment[] },
): void {
  for (const step of steps) {
    if (step.type === "repeat" && step.children) {
      injectSwimMeta(step.children, meta);
    } else if (step.type === "interval") {
      if (meta.stroke && step.stroke === undefined) step.stroke = meta.stroke;
      if (meta.mode && step.mode === undefined) step.mode = meta.mode;
      if (meta.equipment && meta.equipment.length > 0 && step.equipment === undefined) {
        step.equipment = meta.equipment;
      }
    }
  }
}

/* -------------------------------------------------------------------------- */
/* API pública                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Parte un entreno DICTADO en (laps, notes). Ver doc del módulo.
 *
 * PURA cuando no se pasa `llm`: usa solo el camino determinista (parser + split
 * de prosa), por lo que es unit-testable sin modelo. Con `llm`, cae al LLM solo
 * cuando el camino determinista no produce un esqueleto utilizable.
 */
export async function splitDictatedWorkout(
  transcript: string,
  opts: SplitOptions,
): Promise<DictatedWorkoutSplit> {
  const warnings: string[] = [];
  const raw = (transcript ?? "").trim();

  if (!raw) {
    return {
      laps: null,
      lapsStatus: "unparsed",
      notes: "",
      warnings: ["Transcripción vacía."],
      source: "parse",
    };
  }

  // ── 1) Camino determinista: separa notación de prosa y parsea la notación ──
  const { notation, prose } = separateNotationAndProse(raw);

  let parseResult = notation
    ? parseWorkoutDescription(notation, opts.disciplineCode)
    : null;

  // Si la notación extraída no dio un esqueleto con sustancia, probamos el
  // transcript crudo por si el coach dictó notación "limpia" sin prosa que el
  // split no detectara como tal.
  if (!parseResult || !hasMeaningfulStructure(parseResult.structure)) {
    const fallback = parseWorkoutDescription(raw, opts.disciplineCode);
    if (fallback.structure && hasMeaningfulStructure(fallback.structure)) {
      parseResult = fallback;
    }
  }

  const parsedOk =
    !!parseResult &&
    parseResult.status !== "unparsed" &&
    hasMeaningfulStructure(parseResult.structure);

  if (parsedOk && parseResult && parseResult.structure && !(opts.forzarModelo && opts.llm)) {
    // Notas = prosa separada + notas que el parser dejó colgando en el árbol.
    const stepNotes = collectStepNotes(parseResult.structure);
    const notes = joinNotes(prose, ...stepNotes);
    return {
      laps: parseResult.structure,
      lapsStatus: parseResult.status === "parsed" ? "parsed" : "partial",
      notes,
      warnings: [...warnings, ...parseResult.warnings],
      source: "parse",
    };
  }

  // ── 2) Fallback LLM (solo si hay modelo inyectado) ─────────────────────────
  if (opts.llm) {
    const generate = opts.generate ?? defaultGenerate;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 60_000);
    try {
      const out = await generate({
        model: opts.llm.model,
        system: SPLIT_SYSTEM,
        prompt: buildSplitPrompt(raw, opts.disciplineCode),
        abortSignal: controller.signal,
      });

      const segments: SplitSegment[] = (out.segments ?? []).map((s) => ({
        text: s.text.trim(),
        stroke: s.stroke ?? undefined,
        mode: s.mode ?? undefined,
        equipment: s.equipment ?? undefined,
        note: s.note ?? undefined,
      }));

      const { laps, status, warnings: asmWarnings } = assembleLapsFromSegments(
        segments,
        opts.disciplineCode,
      );

      return {
        laps,
        lapsStatus: laps ? status : "unparsed",
        notes: joinNotes(out.notes, prose),
        segments,
        warnings: [...warnings, ...asmWarnings],
        source: "llm",
      };
    } catch (err) {
      warnings.push(
        `El modelo no pudo estructurar el dictado: ${(err as Error).message}.`,
      );
      // Caemos al retorno degradado de abajo.
    } finally {
      clearTimeout(timer);
    }
  }

  // ── 3) Sin esqueleto utilizable: todo a notas, laps null ───────────────────
  const usableLaps = hasMeaningfulStructure(parseResult?.structure ?? null)
    ? parseResult!.structure
    : null;
  return {
    laps: usableLaps,
    lapsStatus: usableLaps ? "partial" : "unparsed",
    notes: prose || raw,
    warnings: [
      ...warnings,
      ...(parseResult?.warnings ?? []),
      "No se reconoció notación estructurada; revisa el texto manualmente.",
    ],
    source: "parse",
  };
}
