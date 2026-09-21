/**
 * Parseo de un entreno de natación PEGADO por el coach (texto libre).
 *
 * El coach copia un entreno de donde sea —su propia notación, TrainingPeaks,
 * MySwimPro, un PDF de un club, un WhatsApp— y lo pega en el copiloto para
 * transformarlo ("hazlo con pull y palas manteniendo el objetivo"). Antes de
 * transformar hay que ENTENDERLO: partirlo en segmentos con rol
 * (calentamiento / técnica / serie principal / pull / kick / vuelta a la calma),
 * notación numérica limpia y los ejes de natación estructurados
 * (stroke/mode/equipment).
 *
 * Estrategia (misma que `voice-workout-split.ts`, de barato a caro):
 *  1. DETERMINISTA (sin modelo): se trocea por líneas/separadores, se infiere
 *     el ROL de cada trozo por léxico, se extraen las palabras de
 *     estilo/modo/material a los campos estructurados y lo que queda —la
 *     notación numérica— se parsea con `parseWorkoutDescription`, el parser
 *     probado contra 2374 entrenos reales.
 *  2. LLM (opcional, INYECTABLE): solo si el camino determinista no reconoce
 *     nada utilizable. Emite el MISMO shape de segmentos que el generador
 *     (`role` + `text` + stroke/mode/equipment/note) y su notación se vuelve a
 *     pasar por el parser determinista — el LLM nunca produce estructura, solo
 *     traduce a la notación del coach.
 *
 * PURO cuando no se le pasa `llm`: unit-testable sin red. NO persiste nada.
 */

import { z } from "zod";

import { mensajeYRegistro } from "@/lib/errores-registro";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import {
  normalizeNotation,
  repairBrokenGroupNotation,
  assembleSwimStructure,
  dominantZone,
  type SwimSegmentMeta,
  type SwimSegmentRole,
} from "@/lib/ai/swim-generator";
import { summarizeWorkload } from "@/lib/workouts/progression";
import {
  isValidStructure,
  SWIM_STROKES,
  SWIM_MODES,
  SWIM_EQUIPMENT,
  type SwimEquipment,
  type SwimMode,
  type SwimStroke,
  type WorkoutStructure,
} from "@/lib/workouts/structure";

/* ========================================================================== */
/* Tipos públicos                                                              */
/* ========================================================================== */

/** Estado del reconocimiento del pegado (alineado con `ParseResult.status`). */
export type PasteStatus = "parsed" | "partial" | "unparsed";

export interface PastedSwimWorkout {
  /** Segmentos reconocidos, en el orden del pegado. */
  segments: SwimSegmentMeta[];
  /** Estructura ensamblada (null si no se reconoció nada). */
  structure: WorkoutStructure | null;
  status: PasteStatus;
  poolLengthM: number;
  /** Volumen total (m) de lo reconocido. 0 si no hay estructura. */
  totalVolumeM: number;
  /**
   * Zona de la SERIE PRINCIPAL: la del segmento con role "main" si lo hay; si
   * no, la zona dominante de la estructura. Es el "objetivo" que la
   * transformación tiene que preservar.
   */
  mainZone: string | null;
  /** Volumen (m) en `mainZone`. */
  mainZoneVolumeM: number;
  warnings: string[];
  /** Qué camino lo reconoció (útil para depurar y para el informe). */
  source: "parse" | "llm";
}

/**
 * Modelo del LLM del fallback, inyectable. Igual que `SplitLlm` de
 * `voice-workout-split.ts`: el camino determinista NO requiere modelo.
 */
export interface PasteLlm {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  model: any;
}

export interface PasteParseOptions {
  /** Longitud de piscina (25 o 50). Default 25. */
  poolLengthM?: number;
  /** LLM opcional para el fallback. Sin él, solo camino determinista. */
  llm?: PasteLlm;
  /** Timeout del LLM (ms). Default 60_000. */
  timeoutMs?: number;
  /** Inyectable solo para tests: sustituye la llamada real a `generateObject`. */
  generate?: GeneratePasteFn;
}

/* ========================================================================== */
/* Léxico: rol, estilo, modo y material                                        */
/* ========================================================================== */

/**
 * Pistas léxicas del ROL de un trozo. El ORDEN importa: se evalúan de arriba
 * abajo y gana la primera. `cooldown` va antes que `warmup` porque "vuelta a la
 * calma" y "calentamiento" no colisionan, pero "soltar" sí aparece en ambos
 * contextos y queremos que "soltar final" caiga en cooldown.
 */
const ROLE_HINTS: ReadonlyArray<readonly [SwimSegmentRole, RegExp]> = [
  [
    "cooldown",
    /\b(vuelta\s+a\s+la\s+calma|enfriamiento|cool[\s-]?down|\bcd\b|soltar\s+(?:final|al\s+final)|recuperaci[oó]n\s+final|aflojar)\b/i,
  ],
  ["warmup", /\b(calentamiento|calentar|calienta|warm[\s-]?up|\bwu\b|\bcal\b)\b/i],
  ["preset", /\b(pre[\s-]?serie|pre[\s-]?set|activaci[oó]n|priming|aproximaci[oó]n)\b/i],
  ["drill", /\b(t[eé]cnica|t[eé]cnico|drills?|ejercicios?|educativos?)\b/i],
  ["kick", /\b(patada|piernas|kick|batido)\b/i],
  ["pull", /\b(brazada|brazos|pull\b)\b/i],
  ["main", /\b(serie\s+principal|serie\s+central|principal|main\s*set|\bmain\b|cuerpo\s+principal)\b/i],
];

/**
 * Material: sinónimos que el coach escribe → código canónico de
 * `SWIM_EQUIPMENT`. Se extraen ANTES de inferir el rol porque "pull-buoy" es
 * material y "pull" a secas es rol: si no se quitara primero, todo segmento con
 * pull-buoy se etiquetaría como pull aunque fuese el calentamiento.
 */
const EQUIPMENT_LEXICON: ReadonlyArray<readonly [SwimEquipment, RegExp]> = [
  ["pull_buoy", /\b(pull[\s-]?buoys?|pullbuoys?|flotadores?\s+de\s+piernas)\b/gi],
  ["palas", /\b(palas?|paddles?|manoplas)\b/gi],
  ["aletas", /\b(aletas?|fins?)\b/gi],
  ["tabla", /\b(tablas?|kickboards?|board)\b/gi],
  ["banda", /\b(bandas?|goma\s+de\s+tobillos?|ankle\s+bands?)\b/gi],
  ["snorkel", /\b(snorkels?|tubo\s+frontal)\b/gi],
  ["paracaidas", /\b(paraca[ií]das|parachutes?|drag\s+socks?)\b/gi],
];

const STROKE_LEXICON: ReadonlyArray<readonly [SwimStroke, RegExp]> = [
  ["crol", /\b(crol|croll|libre|free(?:style)?|\bfr\b)\b/gi],
  ["espalda", /\b(espalda|back(?:stroke)?|\bbk\b)\b/gi],
  ["braza", /\b(braza|pecho|breast(?:stroke)?|\bbr\b)\b/gi],
  ["mariposa", /\b(mariposa|butterfly|\bfly\b|\bmp\b)\b/gi],
  ["estilos", /\b(estilos|individual\s+medley|\bim\b|\bsc\b)\b/gi],
];

/**
 * Modo. `patada`/`brazada` comparten léxico con los roles kick/pull a
 * propósito: un segmento "4x50 patada con tabla" es a la vez role=kick y
 * mode=patada — la misma palabra alimenta los dos ejes, que son ortogonales.
 */
const MODE_LEXICON: ReadonlyArray<readonly [SwimMode, RegExp]> = [
  ["patada", /\b(patada|piernas|kick|batido)\b/gi],
  ["brazada", /\b(brazada|brazos|pull)\b/gi],
  ["tecnica", /\b(t[eé]cnica|t[eé]cnico|drills?|educativos?)\b/gi],
  ["nado", /\b(nado|nadando|swim)\b/gi],
];

/**
 * INTENSIDAD EN PALABRAS → zona. Un entreno pegado casi nunca trae "Z1": trae
 * "suave", "a ritmo", "a umbral", "fuerte". Si esas palabras se tiran como
 * relleno (que es lo que son a efectos de notación) el segmento se queda SIN
 * zona, y sin zona no hay objetivo que preservar: el invariante de zona no
 * puede vigilar nada y la revisión experta mide un cooldown de "0 m".
 *
 * El mapeo es el del sistema Z1-Z8 del proyecto y se aplica SOLO cuando el
 * segmento no declara ya una zona explícita: lo que escribió el coach manda
 * siempre sobre lo que deducimos de un adjetivo.
 */
const INTENSITY_TO_ZONE: ReadonlyArray<readonly [string, RegExp]> = [
  ["Z1", /\b(suave|suaves|f[aá]cil|f[aá]ciles|soltar|regenerativ[oa]|easy|recuperaci[oó]n)\b/i],
  ["Z2", /\b(aer[oó]bic[oa]|c[oó]modo|fondo|continuo\s+suave|moderad[oa])\b/i],
  ["Z3", /\b(ritmo|tempo|medio|steady)\b/i],
  ["Z4", /\b(umbral|threshold|t[\s-]?pace|fuerte\s+sostenid[oa])\b/i],
  ["Z5", /\b(vo2|vo2max|muy\s+fuerte|dur[oa]s?)\b/i],
  ["Z6", /\b(sprints?|m[aá]xim[oa]|all[\s-]?out|a\s+tope)\b/i],
];

/**
 * Palabras que NO son notación y que, si se dejan en el `text`, hacen que el
 * parser descarte el segmento. Se retiran tras haber capturado lo que
 * significan en los campos estructurados. Complementa —no sustituye— a la
 * limpieza que ya hace el ensamblador del generador.
 */
const FILLER_WORDS =
  /\b(suaves?|suave|fuerte|fuertes?|f[aá]cil|progresivos?|progresivo|descendentes?|ascendentes?|r[ií]tmo|ritmo|con|sin|de|del|la|el|los|las|y|a|en|por|para|cada|descanso|rec(?:uperaci[oó]n)?|resto|serie|series|metros?|\bm\b|yardas?|\byd\b|alternando|mezclando|opcional|aprox\.?|aproximadamente)\b/gi;

/** Prefijos de lista/viñeta/numeración que el coach pega desde otra app. */
const BULLET_PREFIX = /^\s*(?:[-*•·–—]|\d+[.)]|[a-z][.)])\s+/i;

/**
 * Etiqueta de rol al inicio de la línea ("Calentamiento:", "Main set:"). Sin
 * dígitos a propósito: un send-off escrito con dos puntos ("8x100 c/1:40") no
 * puede confundirse con una etiqueta y perder medio set.
 *
 * EXPORTADA porque el importador de TrainingPeaks la necesita igual, y tener
 * dos gramáticas de etiqueta era justamente el fallo: aquel lector no quitaba
 * la etiqueta antes de parsear y una serie perfectamente legible
 * (`Principal: 3x(100Z6 …)`) salía como "no se entiende". Si cambia el límite
 * de 40 caracteres, cambia para los dos lectores a la vez.
 */
export const ROLE_LABEL_PREFIX = /^[^:\d]{0,40}:\s*/;

/* ========================================================================== */
/* Extracción de metadatos y limpieza de notación                              */
/* ========================================================================== */

export interface ExtractedSwimMeta {
  /** Notación numérica limpia (lo que se le pasa al parser). */
  notation: string;
  stroke?: SwimStroke;
  mode?: SwimMode;
  equipment?: SwimEquipment[];
  /** Prosa que sobró (nombre del drill, matiz) — va a `note`. */
  note?: string;
  /** Zona DEDUCIDA de una palabra de intensidad ("suave" → Z1). */
  zoneHint?: string;
}

/**
 * Escribe la zona en la notación cuando el coach la dijo con palabras. Solo
 * toca los tokens que son DISTANCIA (`400`, `4x50`, `4x(25+25)`); deja intactos
 * los de descanso (`r=15"`), salida (`c/1'40`) y cualquiera que ya lleve zona.
 * No-op si la notación ya declara alguna `Z1..Z8`: lo explícito manda.
 */
export function applyZoneHint(notation: string, zone: string | undefined): string {
  if (!zone || /\bZ[1-8]\b/i.test(notation)) return notation;
  return notation
    .split(/\s+/)
    .map((tok) => {
      if (/^[+;()]$/.test(tok) || /^[x×]$/i.test(tok)) return tok;
      // "4x(25+25)" o "(25+25)" → la zona va tras el paréntesis de cierre.
      if (/^(?:\d+\s*[x×]\s*)?\(.*\)$/.test(tok)) return `${tok}${zone}`;
      // "400" o "4x50" → la zona va pegada a la distancia.
      if (/^(?:\d+[x×])?\d+$/.test(tok)) return `${tok}${zone}`;
      return tok;
    })
    .join(" ");
}

/**
 * Separa un trozo pegado en (notación numérica limpia, ejes estructurados,
 * prosa sobrante). PURA.
 *
 * Orden deliberado: material → estilo → modo. El material se extrae PRIMERO
 * porque sus sinónimos ("pull-buoy", "tabla") solapan con los del modo
 * ("pull", "tabla" nunca es modo pero "pull" sí) y con los del rol; una vez
 * retirado del texto, ya no puede confundir a los detectores siguientes.
 */
export function extractSwimMeta(chunk: string): ExtractedSwimMeta {
  let rest = ` ${chunk} `;
  const equipment: SwimEquipment[] = [];
  let stroke: SwimStroke | undefined;
  let mode: SwimMode | undefined;

  // La intensidad en palabras se lee ANTES de tirar el relleno ("suave" es a la
  // vez una palabra de relleno para el parser y el único dato de zona que hay).
  let zoneHint: string | undefined;
  for (const [zone, re] of INTENSITY_TO_ZONE) {
    if (re.test(rest)) {
      zoneHint = zone;
      break;
    }
  }

  for (const [code, re] of EQUIPMENT_LEXICON) {
    re.lastIndex = 0;
    if (re.test(rest)) {
      equipment.push(code);
      rest = rest.replace(new RegExp(re.source, re.flags), " ");
    }
  }
  for (const [code, re] of STROKE_LEXICON) {
    re.lastIndex = 0;
    if (!stroke && re.test(rest)) stroke = code;
    rest = rest.replace(new RegExp(re.source, re.flags), " ");
  }
  for (const [code, re] of MODE_LEXICON) {
    re.lastIndex = 0;
    if (!mode && re.test(rest)) mode = code;
    rest = rest.replace(new RegExp(re.source, re.flags), " ");
  }

  // Lo que queda: notación numérica + relleno. Separamos ambos.
  const withoutFiller = rest.replace(FILLER_WORDS, " ");
  // La NOTACIÓN es todo lo que no sea una palabra alfabética suelta (salvo la
  // zona Zn y los operadores x/c//r=/R=, que el parser sí entiende).
  const proseLeft: string[] = [];
  const notationTokens = withoutFiller
    .split(/\s+/)
    .filter(Boolean)
    .filter((tok) => {
      // Zona, distancia, reps, send-off, descanso, paréntesis, +: notación.
      if (/^[()+;]$/.test(tok)) return true;
      // Separador de repeticiones suelto ("10 x 50"): sin él, `normalizeNotation`
      // no puede volver a pegar el set y se perdería la serie entera.
      if (/^[x×]$/i.test(tok)) return true;
      if (/\d/.test(tok)) return true;
      proseLeft.push(tok);
      return false;
    });

  const rawNotation = notationTokens.join(" ").replace(/\s+/g, " ").trim();
  const notation = applyZoneHint(rawNotation, zoneHint);
  const note = proseLeft.join(" ").replace(/[·,;]+/g, " ").replace(/\s+/g, " ").trim();

  return {
    notation,
    stroke,
    mode,
    equipment: equipment.length > 0 ? equipment : undefined,
    note: note.length > 1 ? note : undefined,
    zoneHint,
  };
}

/**
 * Infiere el ROL de un trozo por léxico. Devuelve null si no hay pista alguna
 * (el caller lo resuelve luego por POSICIÓN + zona, ver `assignFallbackRoles`).
 */
export function inferSegmentRole(chunk: string): SwimSegmentRole | null {
  // Material fuera antes de mirar el rol: "pull-buoy" no convierte un
  // calentamiento en un bloque de pull.
  let text = ` ${chunk} `;
  for (const [, re] of EQUIPMENT_LEXICON) {
    text = text.replace(new RegExp(re.source, re.flags), " ");
  }
  for (const [role, re] of ROLE_HINTS) {
    if (re.test(text)) return role;
  }
  return null;
}

/**
 * Trocea el pegado en líneas lógicas. Un entreno pegado casi siempre trae una
 * serie por línea; cuando viene todo en una, se corta también por ` + ` y por
 * los conectores del habla más comunes.
 */
export function splitPastedLines(text: string): string[] {
  return (text ?? "")
    .split(/\r?\n/)
    .flatMap((line) => line.split(/\s+\/\/\s+|\s+;\s+/))
    .map((line) => line.replace(BULLET_PREFIX, "").trim())
    .filter((line) => line.length > 0);
}

/**
 * Asigna rol a los trozos que no lo declararon, por POSICIÓN e INTENSIDAD:
 * el primero es calentamiento, el último es vuelta a la calma si va suave
 * (Z1-Z2), y el de mayor "carga" (volumen × dureza de zona) es la serie
 * principal. El resto, técnica. Heurística explícita y determinista: el coach
 * ve el resultado en la card y puede corregirlo antes de aceptar.
 */
export function assignFallbackRoles(
  parsed: Array<{ role: SwimSegmentRole | null; zone: string | null; volumeM: number }>,
): SwimSegmentRole[] {
  const roles: Array<SwimSegmentRole | null> = parsed.map((p) => p.role);
  const zoneHardness = (z: string | null): number => {
    const m = /^Z([1-8])$/i.exec(z ?? "");
    return m ? Number(m[1]) : 1;
  };

  if (roles.length > 0 && roles[0] === null) roles[0] = "warmup";
  const last = roles.length - 1;
  if (last > 0 && roles[last] === null && zoneHardness(parsed[last].zone) <= 2) {
    roles[last] = "cooldown";
  }

  if (!roles.includes("main")) {
    let bestIdx = -1;
    let bestScore = -1;
    for (let i = 0; i < parsed.length; i++) {
      if (roles[i] === "warmup" || roles[i] === "cooldown") continue;
      const score = parsed[i].volumeM * zoneHardness(parsed[i].zone);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0) roles[bestIdx] = "main";
  }

  return roles.map((r) => r ?? "drill");
}

/* ========================================================================== */
/* Camino LLM (fallback, inyectable)                                           */
/* ========================================================================== */

const PASTE_SEGMENT_ROLES = [
  "warmup",
  "drill",
  "preset",
  "main",
  "pull",
  "kick",
  "cooldown",
] as const;

// Mismo shape que el schema del generador (`swim-generator.ts`), replicado aquí
// porque aquel no se exporta: OpenAI structured outputs exige `.nullable()` en
// vez de `.optional()` (todos los campos en `required`).
const PasteSegmentSchema = z.object({
  role: z.enum(PASTE_SEGMENT_ROLES),
  text: z.string().min(1).max(300),
  stroke: z.enum(SWIM_STROKES).nullable(),
  mode: z.enum(SWIM_MODES).nullable(),
  equipment: z.array(z.enum(SWIM_EQUIPMENT)).nullable(),
  note: z.string().max(200).nullable(),
});

const PasteOutputSchema = z.object({
  pool_length_m: z.number().int().positive().nullable(),
  segments: z.array(PasteSegmentSchema),
});

export type PasteLlmOutput = z.infer<typeof PasteOutputSchema>;

export type GeneratePasteFn = (args: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  model: any;
  system: string;
  prompt: string;
  abortSignal?: AbortSignal;
}) => Promise<PasteLlmOutput>;

const defaultGenerate: GeneratePasteFn = async ({ model, system, prompt, abortSignal }) => {
  const { generateObject } = await import("ai");
  const { recordAiUsage } = await import("@/lib/ai/usage-recorder");
  const { object, usage } = await generateObject({
    model,
    schema: PasteOutputSchema,
    system,
    prompt,
    abortSignal,
  });
  await recordAiUsage({ task: "workout_parse", usage });
  return object;
};

const PASTE_SYSTEM = `Eres el ayudante que LEE un entreno de natación que el entrenador ha PEGADO (puede venir de su libreta, de TrainingPeaks, de MySwimPro, de un club o de un WhatsApp) y lo traduce a la notación del coach de este sistema, SIN cambiar el entreno.

REGLA DE ORO: NO inventes, NO añadas, NO quites trabajo. Traduces lo que hay. Si algo no se entiende, déjalo en "note" en vez de inventar números.

SALIDA: una lista de SEGMENTOS en el ORDEN del original. Cada segmento:
- "role": warmup (calentamiento) | drill (técnica) | preset (pre-serie/activación) | main (serie principal) | pull (brazada) | kick (patada) | cooldown (vuelta a la calma).
- "text": SOLO notación numérica, SIN palabras de estilo ni material.
  · "8x100Z3 c/1'45" = 8 repes de 100m en Z3, salida cada 1'45".
  · "r=15\\"" recupero intra-rep · "R=200Z1" recupero de serie · anidados "3x(4x50Z6 c/50\\")R=100Z1".
  · Trabajo por tramos dentro de una repe SIEMPRE como Nx(A+B): "4x(25+25)Z2 r=15\\"".
  · "'"=minutos, "\\""=segundos. La distancia desnuda son METROS.
- El ESTILO/MODO/MATERIAL van en campos aparte: stroke (crol|espalda|braza|mariposa|estilos), mode (nado|patada|brazada|tecnica), equipment (palas, pull_buoy, aletas, tabla, banda, snorkel, paracaidas).
- "note": el detalle que la notación no captura (nombre del drill, cue técnico).

ZONAS: si el original trae zonas (Z1..Z8) úsalas TAL CUAL. Si trae intensidades en palabras, tradúcelas al equivalente más cercano y dilo en "note": suave/aeróbico=Z1-Z2, ritmo/tempo=Z3, umbral/threshold=Z4, VO2/fuerte=Z5, sprint=Z6-Z7. PROGRESIÓN SIN ZONA DESTINO en un calentamiento ("prog", "prog 1-4", "PROG 1-N"): NO es una rampa entre dos zonas fijas, es AUTORREGULADA hasta el ritmo de entrenamiento del propio atleta (doctrina del coach). NO le inventes una zona de llegada ni la fuerces a Z2 "porque no hay pista": dilo tal cual en "note" ("progresión autorregulada, sin zona fija") y deja el segmento sin zona si esa es su única pista de intensidad. Para el resto de casos, si no hay NINGUNA pista de intensidad, usa Z2 y avísalo en "note".

DISTANCIAS: si el original viene en YARDAS, conviértelas a metros redondeando al múltiplo de piscina y dilo en "note". Si viene en metros, no toques los números.

"pool_length_m": la piscina que declare el original (25 o 50); null si no lo dice.`;

function buildPastePrompt(pasted: string, poolLengthM: number): string {
  return `## Piscina del coach
${poolLengthM} m (úsala si el original no declara otra)

## Entreno PEGADO por el entrenador (tal cual)
${pasted.trim()}

## Tarea
Devuelve los segmentos en orden, con notación numérica limpia en "text" y los ejes de natación estructurados. No añadas ni quites trabajo.`;
}

/* ========================================================================== */
/* API pública                                                                 */
/* ========================================================================== */

/** Parsea la notación de UN segmento con la misma dureza que el generador. */
function parseSegmentNotation(notation: string) {
  return parseWorkoutDescription(
    normalizeNotation(repairBrokenGroupNotation(notation)),
    "natacion",
  );
}

/** Zona dominante de UNA estructura de segmento (para las heurísticas de rol). */
function segmentZone(structure: WorkoutStructure | null): string | null {
  return structure ? dominantZone(structure) : null;
}

/** Volumen (m) de una estructura de segmento. */
function segmentVolume(structure: WorkoutStructure | null): number {
  return structure ? summarizeWorkload(structure).total_distance_m : 0;
}

/** Volumen (m) de una estructura en una zona concreta. */
export function volumeInZone(structure: WorkoutStructure, zone: string): number {
  let total = 0;
  const visit = (steps: WorkoutStructure["steps"], mult: number) => {
    for (const s of steps) {
      if (s.type === "repeat" && s.children) visit(s.children, mult * (s.reps ?? 1));
      else if (s.type === "interval" && s.distance_m && s.target?.zone === zone) {
        total += s.distance_m * mult;
      }
    }
  };
  visit(structure.steps, 1);
  return total;
}

/** Ensambla los segmentos reconocidos y calcula los agregados del pegado. */
function finalize(
  segments: SwimSegmentMeta[],
  poolLengthM: number,
  warnings: string[],
  source: "parse" | "llm",
  status: PasteStatus,
): PastedSwimWorkout {
  if (segments.length === 0) {
    return {
      segments: [],
      structure: null,
      status: "unparsed",
      poolLengthM,
      totalVolumeM: 0,
      mainZone: null,
      mainZoneVolumeM: 0,
      warnings,
      source,
    };
  }

  const assembled = assembleSwimStructure({
    pool_length_m: poolLengthM,
    segments: segments.map((s) => ({
      role: s.role,
      text: s.text,
      stroke: s.stroke ?? null,
      mode: (s.mode as SwimMode | undefined) ?? null,
      equipment: s.equipment ?? null,
      note: s.note ?? null,
    })),
  });

  const structure = assembled.structure.steps.length > 0 ? assembled.structure : null;
  const mainSeg = segments.find((s) => s.role === "main");
  let mainZone: string | null = null;
  if (structure) {
    if (mainSeg) {
      const r = parseSegmentNotation(mainSeg.text);
      mainZone =
        r.structure && isValidStructure(r.structure) ? dominantZone(r.structure) : null;
    }
    mainZone = mainZone ?? dominantZone(structure);
  }

  return {
    segments: assembled.accepted,
    structure,
    status: assembled.warnings.length > 0 && structure ? "partial" : status,
    poolLengthM,
    totalVolumeM: structure ? summarizeWorkload(structure).total_distance_m : 0,
    mainZone,
    mainZoneVolumeM: structure && mainZone ? volumeInZone(structure, mainZone) : 0,
    warnings: [...warnings, ...assembled.warnings],
    source,
  };
}

/**
 * Lee un entreno de natación PEGADO. Ver doc del módulo.
 *
 * PURA sin `opts.llm` (solo camino determinista). Con `llm`, cae al modelo solo
 * cuando el determinista no reconoce NADA utilizable — no cuando reconoce parte
 * (ahí el resultado honesto es `status:"partial"` + warnings, no una segunda
 * opinión que podría reinventar el entreno del coach).
 */
export async function parsePastedSwimWorkout(
  pasted: string,
  opts: PasteParseOptions = {},
): Promise<PastedSwimWorkout> {
  const poolLengthM = opts.poolLengthM ?? 25;
  const raw = (pasted ?? "").trim();
  const warnings: string[] = [];

  if (!raw) {
    return finalize([], poolLengthM, ["El pegado está vacío."], "parse", "unparsed");
  }

  // ── 1) Camino determinista ────────────────────────────────────────────────
  const lines = splitPastedLines(raw);
  const candidates: Array<{
    role: SwimSegmentRole | null;
    meta: ExtractedSwimMeta;
    zone: string | null;
    volumeM: number;
    ok: boolean;
    original: string;
  }> = [];

  for (const line of lines) {
    const role = inferSegmentRole(line);
    // La etiqueta de rol ("Calentamiento:") ya cumplió su función: fuera, para
    // que no contamine la notación.
    const body = role ? line.replace(ROLE_LABEL_PREFIX, "") : line;
    const meta = extractSwimMeta(body);
    if (!meta.notation) {
      candidates.push({ role, meta, zone: null, volumeM: 0, ok: false, original: line });
      continue;
    }
    const r = parseSegmentNotation(meta.notation);
    const ok =
      r.status === "parsed" &&
      !!r.structure &&
      isValidStructure(r.structure) &&
      r.structure.steps.length > 0;
    candidates.push({
      role,
      meta,
      zone: ok ? segmentZone(r.structure) : null,
      volumeM: ok ? segmentVolume(r.structure) : 0,
      ok,
      original: line,
    });
  }

  const usable = candidates.filter((c) => c.ok);
  if (usable.length > 0) {
    const roles = assignFallbackRoles(
      usable.map((c) => ({ role: c.role, zone: c.zone, volumeM: c.volumeM })),
    );
    const segments: SwimSegmentMeta[] = usable.map((c, i) => ({
      role: roles[i],
      text: c.meta.notation,
      stroke: c.meta.stroke,
      mode: c.meta.mode,
      equipment: c.meta.equipment,
      note: c.meta.note,
    }));
    const rejected = candidates.filter((c) => !c.ok);
    for (const r of rejected) {
      warnings.push(`Línea no reconocida como notación: "${r.original}".`);
    }
    return finalize(
      segments,
      poolLengthM,
      warnings,
      "parse",
      rejected.length > 0 ? "partial" : "parsed",
    );
  }

  // ── 2) Fallback LLM (solo si hay modelo inyectado) ────────────────────────
  if (opts.llm) {
    const generate = opts.generate ?? defaultGenerate;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 60_000);
    try {
      const out = await generate({
        model: opts.llm.model,
        system: PASTE_SYSTEM,
        prompt: buildPastePrompt(raw, poolLengthM),
        abortSignal: controller.signal,
      });
      const segments: SwimSegmentMeta[] = (out.segments ?? []).map((s) => ({
        role: s.role,
        text: s.text.trim(),
        stroke: s.stroke ?? undefined,
        mode: s.mode ?? undefined,
        equipment: s.equipment ?? undefined,
        note: s.note ?? undefined,
      }));
      return finalize(
        segments,
        out.pool_length_m ?? poolLengthM,
        [...warnings, "El pegado se interpretó con ayuda del modelo (no era notación reconocible)."],
        "llm",
        "parsed",
      );
    } catch (err) {
      // Éste es el camino que más se cruza con la cuenta sin saldo: el pegado
      // que la notación no entiende cae en el modelo, y si el modelo no
      // responde el aviso se lo lleva el coach. Iba con el error del proveedor
      // en inglés pegado detrás; ahora le dice de quién es la pelota.
      warnings.push(
        mensajeYRegistro("swim.paste_parse", err, {
          queIntentaba: "El modelo no pudo interpretar el pegado",
        }),
      );
    } finally {
      clearTimeout(timer);
    }
  }

  warnings.push(
    "No se reconoció ningún set en el texto pegado: revisa que sea un entreno (distancias, repeticiones o zonas).",
  );
  return finalize([], poolLengthM, warnings, "parse", "unparsed");
}
