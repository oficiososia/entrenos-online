/**
 * BLOQUE DE TÉCNICA a partir de una CARENCIA que el entrenador ha detectado.
 *
 *   "a este atleta se le cae el codo en el agarre, hazme un bloque de técnica"
 *   "necesita respiración bilateral" · "patada floja" · "se le va la cadera"
 *
 * El encargo del coach, literal: que Swim Pro nos ayude a hacer planes de
 * natación "de más calidad, con más técnicas y demás". Y su queja concreta:
 * "4x50 técnica" a secas no es un bloque de técnica, es una casilla rellenada.
 * Lo que sale de aquí nombra el ejercicio, dice a qué hay que mirar y por qué:
 *
 *   4x50 con snorkel, 6-1-6 alternando — foco en codo alto y rolido
 *
 * CÓMO SE REPARTE EL TRABAJO (y por qué así)
 * ---------------------------------------------------------------------------
 *  · QUÉ EJERCICIOS EXISTEN → `technique-drills.ts`, repertorio cerrado en
 *    código. Ver la cabecera de ese módulo: el RAG del proyecto tiene doctrina
 *    de MATERIAL pero NO tiene drills nombrados, así que pedirle al modelo que
 *    los "cite" habría producido nombres inventados con pinta de reales.
 *  · POR QUÉ ESE MATERIAL Y A QUÉ ZONA → el RAG de verdad, con `buildCitations`
 *    como el resto de la familia (`transform-workout.ts`, `generateSwimBlock`).
 *  · CÓMO SE MONTA EN UNA PIEZA NADABLE → el modelo, y VERIFICADO en código.
 *
 * INVARIANTES verificados tras la respuesta del modelo (no prometidos por el
 * prompt), con reintento alimentado por la violación concreta:
 *  · T1 · Metros. El bloque suma lo que pidió el coach ± tolerancia de piscina.
 *  · T2 · Intensidad suave. Técnica es Z1-Z2. Un drill en Z4 no es un drill.
 *  · T3 · Ejercicios del repertorio. Cada segmento técnico nombra un ejercicio
 *    que EXISTE en `SWIM_DRILL_REPERTOIRE`. Este es *el* invariante del encargo:
 *    es lo que hace imposible inventarse un drill.
 *  · T4 · Nada de "técnica" a secas. Ningún segmento técnico se queda sin foco.
 *
 * REGLA DE LOS METROS (la del coach, ya vigente en los calentamientos): si dice
 * los metros, esos metros; si no los dice, se PREGUNTA. Se corta ANTES de
 * llamar al modelo — no se paga una generación para devolver una pregunta.
 *
 * NO persiste nada: devuelve una propuesta para la card del copiloto.
 */

import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";

import { modelFor } from "@/lib/ai/model-config";
import { recordAiUsage } from "@/lib/ai/usage-recorder";
import type { Database } from "@/lib/database.types";
import { mensajeYRegistro } from "@/lib/errores-registro";
import { searchKnowledge } from "@/lib/knowledge/search";
import { zoneNumber as zoneCodeNumber } from "@/lib/zones";
import { buildCitations, type Citation } from "@/lib/knowledge/citation";
import { summarizeWorkload } from "@/lib/workouts/progression";
import { stringifyStructure } from "@/lib/workouts/stringify";
import {
  assembleSwimStructure,
  blockSignature,
  buildReferenceSection,
  equipmentNotAvailable,
  generateSwimObject,
  SWIM_MODEL_TIMEOUT_MS,
  type SwimSegmentMeta,
  type SwimSegmentRole,
} from "@/lib/ai/swim-generator";
import { runExpertChecks } from "@/lib/ai/swim/expert-checks";
import { carenciaConGuardadas, type TecnicaNatacion } from "@/lib/athletes/tecnica-natacion";
import { metersToleranceM, extractMetersFromText } from "@/lib/ai/swim/warmup-proposals";
import {
  SWIM_CARENCIAS,
  drillById,
  knownCarenciasLabel,
  matchDrillsInText,
  metersFromDuration,
  missingTechniqueMetersQuestion,
  noteNamesADrill,
  pickDrills,
  type SwimCarenciaCode,
  type SwimDrill,
} from "@/lib/ai/swim/technique-drills";
import {
  SWIM_EQUIPMENT,
  SWIM_MODES,
  SWIM_STROKES,
  type Step,
  type SwimEquipment,
  type SwimMode,
  type WorkoutStructure,
} from "@/lib/workouts/structure";

type Db = SupabaseClient<Database>;

const SWIM_SPORT_CODE = "swimming";

/** Zonas admisibles en un bloque de técnica. Por encima, deja de serlo. */
const TECHNIQUE_MAX_ZONE_N = 2;

/* ========================================================================== */
/* Schema de salida del LLM                                                    */
/* ========================================================================== */

const TechniqueSegmentSchema = z.object({
  /** `drill` para el trabajo técnico; `warmup`/`cooldown` para el marco mínimo. */
  role: z.enum(["warmup", "drill", "cooldown"]),
  text: z.string().min(1).max(300),
  stroke: z.enum(SWIM_STROKES).nullable(),
  mode: z.enum(SWIM_MODES).nullable(),
  equipment: z.array(z.enum(SWIM_EQUIPMENT)).nullable(),
  /** El ejercicio NOMBRADO y su foco. Es el campo que da valor al bloque. */
  note: z.string().min(1).max(220),
  /** Id del ejercicio del repertorio que se está usando. */
  drill_id: z.string().nullable(),
});

const TechniqueOutputSchema = z.object({
  segments: z.array(TechniqueSegmentSchema).min(1),
  rationale: z.string().min(1),
});

export type TechniqueLlmOutput = z.infer<typeof TechniqueOutputSchema>;

/** Llamada al LLM, inyectable en tests (sin red, sin SDK). */
export type GenerateTechniqueFn = (args: {
  system: string;
  prompt: string;
  abortSignal?: AbortSignal;
}) => Promise<TechniqueLlmOutput>;

/* ========================================================================== */
/* Parámetros y resultado                                                      */
/* ========================================================================== */

export interface SwimTechniqueParams {
  /** La carencia EN PALABRAS DEL COACH. Literal, sin reformular. */
  carencia_text: string;
  /** Metros que ha dicho el coach. Sin esto (ni duración) → se PREGUNTA. */
  meters_m?: number | null;
  /** Minutos que ha dicho el coach. Se convierten a metros CON AVISO. */
  duration_min?: number | null;
  level_n?: number;
  pool_length_m?: number;
  equipment_available?: SwimEquipment[];
  methodologyCode?: string;
  /** Cuántos ejercicios distintos como mucho (1-5). Default 3. */
  drill_count?: number;
  /** Zona de la serie principal de la sesión donde encaja, si la hay. */
  sessionMainZone?: string | null;
  /** Volumen (m) de la sesión donde encaja, para situar el bloque. */
  sessionVolumeM?: number;
  /** Intentos máximos (1 + reintentos con la violación concreta). Default 2. */
  maxAttempts?: number;
  /**
   * Lo GUARDADO del atleta o del grupo del turno (`lib/athletes/tecnica-natacion.ts`).
   * Solo se usa si el coach pide técnica SIN nombrar la carencia: lo que dice manda.
   */
  tecnica_guardada?: TecnicaNatacion | null;
  /** De quién es lo guardado («Ana», «el grupo Máster»), para el aviso. */
  tecnica_de?: string | null;
  /** Memoria: ids de ejercicios usados hace poco (conversación, sesión anterior); se evitan si hay otros. */
  avoid_drill_ids?: string[];
  /** Semilla de la rotación del repertorio (determinista). `deps.rng` manda sobre ella. */
  variety_seed?: number | string;
}

export interface TechniqueCheck {
  id: "metros" | "intensidad_suave" | "drills_del_repertorio" | "foco_nombrado";
  ok: boolean;
  detail: string;
}

/** Ejercicio tal y como se le devuelve al coach (para la card). */
export interface TechniqueDrillUsed {
  id: string;
  name: string;
  focus: string;
  cues: string[];
  equipment: SwimEquipment[];
  why: string;
}

export type TechniqueBlockStatus = "ok" | "faltan_metros";

export interface SwimTechniqueBlockResult {
  status: TechniqueBlockStatus;
  /** Solo si `faltan_metros`: lo que el agente debe preguntarle al coach. */
  question?: string;
  /** La carencia leída, tal cual la dijo el coach. */
  carencia_text: string;
  /** Código de la carencia detectada. `null` si no se reconoció. */
  carencia_code: SwimCarenciaCode | null;
  carencia_label: string | null;
  /** Todas las carencias detectadas (un coach puede nombrar dos). */
  carencias_detected: SwimCarenciaCode[];
  metersM: number | null;
  poolLengthM: number;
  /** Ejercicios del repertorio que se han usado, con su foco y sus cues. */
  drills: TechniqueDrillUsed[];
  structure: WorkoutStructure;
  segments: SwimSegmentMeta[];
  /** Notación legible (lo que se guarda como `custom_description`). */
  text: string;
  total_volume_m: number;
  rationale: string;
  signature: string;
  /** `false` si algún invariante quedó sin cumplir tras los reintentos. */
  achieved: boolean;
  /** Invariantes NO conseguidos. NUNCA en silencio. */
  unmet: string[];
  invariants: TechniqueCheck[];
  attempts: number;
  warnings: string[];
  citations: Citation[];
}

/* ========================================================================== */
/* Prompt                                                                      */
/* ========================================================================== */

const TECHNIQUE_SYSTEM = `Eres un entrenador de natación experto montando un BLOQUE DE TÉCNICA para corregir una carencia CONCRETA que otro entrenador ha visto en el agua.

LO QUE TE DAN Y LO QUE NO PUEDES HACER:
- Te damos un REPERTORIO CERRADO de ejercicios, con su nombre exacto, su foco, sus cues y su material. Solo puedes usar ESOS.
- PROHIBIDO inventarte ejercicios, aunque te suenen correctos. Si un ejercicio no está en el repertorio que te damos, no existe para esta tarea. El sistema lo VERIFICA en código y te devolverá el error concreto.
- PROHIBIDO escribir "técnica" a secas. Cada segmento técnico nombra SU ejercicio y SU foco en el campo "note". "4x50 técnica" es exactamente lo que el entrenador NO quiere.

FORMATO DE CADA SEGMENTO:
- "text": SOLO notación numérica, SIN palabras.
  · "4x50Z1 r=20\\"" = 4 repes de 50 m en Z1 con 20" de descanso.
  · "r=15\\"" recupero intra-rep · "R=100Z1" recupero de serie · anidados "3x(4x25Z1 r=10\\")R=50Z1".
  · Trabajo por tramos dentro de una repe SIEMPRE como Nx(A+B): "4x(25+25)Z1 r=15\\"".
  · Salida "c/" minúscula; descanso intra "r=" minúscula, de serie "R=" mayúscula. Zona "Z1"/"Z2" pegada a la distancia (50Z1).
  · "'"=minutos, "\\""=segundos. La distancia desnuda son METROS.
- "note": EL EJERCICIO NOMBRADO + EL FOCO, en una línea. Usa el nombre EXACTO del repertorio.
  · BIEN: "6-1-6 alternando — foco en codo alto y en que el giro salga de la cadera"
  · MAL: "técnica variada", "drills de brazada", "ejercicios de codo alto"
- "drill_id": el id del ejercicio del repertorio que has usado en ese segmento. Obligatorio en los segmentos de técnica.
- "role": "drill" para el trabajo técnico. Usa "warmup"/"cooldown" SOLO si el entrenador ha pedido que el bloque los incluya.
- "mode": "tecnica" en los segmentos de técnica ("patada" si el ejercicio es de patada, "brazada" si es de brazada).
- "equipment": el material del ejercicio, en el campo estructurado. NUNCA como palabra dentro de "text".
- "stroke": el estilo cuando el ejercicio lo fija.

INTENSIDAD — REGLA DURA:
La técnica va en Z1 o Z2. NUNCA Z3 o más. Un ejercicio técnico a intensidad alta deja de corregir el gesto y pasa a reforzar el error bajo fatiga. Respeta el tope de zona que trae cada ejercicio.

DESCANSOS:
Generosos y explícitos. Un drill sin pausa para procesar el cue no enseña nada: 15-25" entre repeticiones cortas.

METROS:
El metraje TOTAL del bloque es el que ha pedido el entrenador. Reparte ESE metraje entre los ejercicios. Solo se admite el redondeo a la piscina.

"rationale" en español, 1-2 frases: qué corrige este bloque y por qué esos ejercicios. Si te apoyas en el CONOCIMIENTO DE REFERENCIA, CÍTALO textualmente entre corchetes tal cual su encabezado. NUNCA inventes fuentes.`;

/** Renderiza el repertorio disponible para esta petición. */
export function drillMenuMd(drills: readonly SwimDrill[]): string {
  return drills
    .map((d) => {
      const material =
        d.equipment.length > 0
          ? `${d.equipment.join(", ")}${d.equipmentOptional ? " (opcional)" : ""}`
          : "sin material";
      return [
        `### ${d.name}  (drill_id: "${d.id}")`,
        `- foco: ${d.focus}`,
        ...(d.cues.length > 0 ? [`- cues: ${d.cues.join(" · ")}`] : []),
        `- material: ${material}`,
        `- mode: ${d.mode}${d.stroke ? ` · stroke: ${d.stroke}` : ""}`,
        `- distancia típica de repe: ${d.repHintM} m · tope de zona: ${d.zoneMax}`,
        `- por qué sirve: ${d.why}`,
      ].join("\n");
    })
    .join("\n\n");
}

export function buildTechniquePrompt(args: {
  carenciaText: string;
  carencia: SwimCarenciaCode | null;
  drills: readonly SwimDrill[];
  metersM: number;
  poolLen: number;
  levelN: number;
  equipmentAvailable?: SwimEquipment[];
  sessionMainZone?: string | null;
  sessionVolumeM?: number;
  ragSection: string;
  previousViolations: string[];
}): string {
  const c = args.carencia ? SWIM_CARENCIAS[args.carencia] : null;

  let prompt = `## Lo que el entrenador ha visto en el agua (literal)
"${args.carenciaText.trim()}"

## Qué carencia es
${
    c
      ? `${c.label}. Síntoma: ${c.sintoma}.\nObjetivo del bloque: ${c.objetivo}.`
      : `No encaja con ninguna carencia catalogada. Monta un bloque de técnica TRANSVERSAL con los ejercicios de abajo y no te inventes un diagnóstico.`
  }

## Repertorio de ejercicios DISPONIBLES (los únicos que puedes usar)
${drillMenuMd(args.drills)}

## Números del bloque
- Metraje TOTAL: ${args.metersM} m (el que ha pedido el entrenador — respétalo)
- Piscina: ${args.poolLen} m · Nivel del atleta: N${args.levelN}
- Zona: Z1-Z2 y nada más`;

  if (args.sessionMainZone) {
    prompt += `

## Dónde encaja
Este bloque va en una sesión cuya serie principal es de ${args.sessionMainZone}${
      args.sessionVolumeM ? ` (${args.sessionVolumeM} m en total)` : ""
    }. El bloque de técnica va ANTES del esfuerzo principal y NO debe fatigar: sigue siendo Z1-Z2.`;
  }

  if (args.equipmentAvailable && args.equipmentAvailable.length > 0) {
    prompt += `\n\n## Material DISPONIBLE (no uses nada fuera de aquí)\n${args.equipmentAvailable.join(", ")}`;
  }

  prompt += args.ragSection;

  if (args.previousViolations.length > 0) {
    prompt += `\n\n## ⚠️ TU INTENTO ANTERIOR ROMPIÓ EL CONTRATO — corrígelo
${args.previousViolations.map((v) => `- ${v}`).join("\n")}

Vuelve a emitir el bloque COMPLETO corrigiendo EXACTAMENTE eso.`;
  }

  prompt += `\n\n## Tarea
Devuelve el bloque de técnica completo: los segmentos con su notación numérica limpia, cada uno con SU ejercicio nombrado y SU foco en "note", su "drill_id" y su material en "equipment". Total ≈ ${args.metersM} m, todo en Z1-Z2.`;

  return prompt;
}

/* ========================================================================== */
/* Verificación                                                                */
/* ========================================================================== */

/**
 * Zona numérica de un código "Z4" → 4. `null` si no es una zona reconocible.
 * Lectura única en `@/lib/zones`: la copia local usaba `^z(\d)$`, que devolvía
 * `null` para un rango "Z3-Z5" (así que un tramo que llega a Z5 NO se contaba
 * como que supera el tope de técnica) y tampoco sabía leer zonas de dos
 * dígitos.
 */
const zoneNumber = zoneCodeNumber;

/** Zonas presentes en la estructura que superan el tope de la técnica. */
export function zonesAboveTechniqueCap(structure: WorkoutStructure): string[] {
  const offenders = new Set<string>();
  const visit = (steps: Step[]) => {
    for (const step of steps) {
      if (step.type === "repeat" && step.children) visit(step.children);
      const z = step.target?.zone;
      const n = zoneNumber(z);
      if (z && n !== null && n > TECHNIQUE_MAX_ZONE_N) offenders.add(z);
    }
  };
  visit(structure.steps);
  return [...offenders];
}

export interface TechniqueVerifyInput {
  structure: WorkoutStructure;
  segments: SwimSegmentMeta[];
  /** Ejercicios que se le ofrecieron al modelo. */
  offered: readonly SwimDrill[];
  metersM: number;
  poolLengthM: number;
}

export interface TechniqueVerifyResult {
  checks: TechniqueCheck[];
  violations: string[];
  /** Ejercicios del repertorio efectivamente nombrados en la salida. */
  used: SwimDrill[];
}

/**
 * Los cuatro invariantes, medidos sobre la salida ya ensamblada. PURA: es la
 * función que los tests atacan sin tocar red.
 */
export function verifyTechniqueBlock(input: TechniqueVerifyInput): TechniqueVerifyResult {
  const checks: TechniqueCheck[] = [];
  const violations: string[] = [];

  /* T1 · Metros */
  const total = summarizeWorkload(input.structure).total_distance_m;
  const tol = metersToleranceM(input.metersM, input.poolLengthM);
  const metersOk = Math.abs(total - input.metersM) <= tol;
  checks.push({
    id: "metros",
    ok: metersOk,
    detail: metersOk
      ? `${total} m frente a los ${input.metersM} m pedidos (tolerancia ±${tol} m).`
      : `El bloque suma ${total} m y el entrenador pidió ${input.metersM} m (tolerancia ±${tol} m).`,
  });
  if (!metersOk) {
    violations.push(
      `METROS: el bloque suma ${total} m y tiene que sumar ${input.metersM} m (±${tol} m). Reparte de nuevo el metraje entre los ejercicios.`,
    );
  }

  /* T2 · Intensidad suave */
  const hotZones = zonesAboveTechniqueCap(input.structure);
  const zoneOk = hotZones.length === 0;
  checks.push({
    id: "intensidad_suave",
    ok: zoneOk,
    detail: zoneOk
      ? "Todo el bloque va en Z1-Z2, como corresponde a la técnica."
      : `Hay trabajo en ${hotZones.join(", ")}: la técnica no pasa de Z2.`,
  });
  if (!zoneOk) {
    violations.push(
      `INTENSIDAD: hay segmentos en ${hotZones.join(", ")}. Un bloque de técnica va en Z1-Z2 y nada más: bájalos.`,
    );
  }

  /* T3 · Ejercicios del repertorio (el invariante del encargo) */
  const technical = input.segments.filter((s) => s.role === "drill" || s.mode === "tecnica");
  const used = new Map<string, SwimDrill>();
  const orphanSegments: string[] = [];
  for (const seg of technical) {
    const named = matchDrillsInText(`${seg.note ?? ""} ${seg.text}`);
    if (named.length === 0) {
      orphanSegments.push(seg.note?.trim() || seg.text);
      continue;
    }
    for (const d of named) used.set(d.id, d);
  }
  const repertoireOk = technical.length > 0 && orphanSegments.length === 0;
  checks.push({
    id: "drills_del_repertorio",
    ok: repertoireOk,
    detail: repertoireOk
      ? `Los ${technical.length} segmento(s) técnico(s) usan ejercicios del repertorio: ${[...used.values()]
          .map((d) => d.name)
          .join(", ")}.`
      : technical.length === 0
        ? "No hay ningún segmento de técnica en el bloque."
        : `Hay ${orphanSegments.length} segmento(s) cuyo ejercicio no está en el repertorio: "${orphanSegments.join('", "')}".`,
  });
  if (!repertoireOk) {
    violations.push(
      technical.length === 0
        ? "REPERTORIO: no has emitido ningún segmento de técnica (role=\"drill\")."
        : `REPERTORIO: estos segmentos no nombran un ejercicio del repertorio que te dimos: "${orphanSegments.join(
            '", "',
          )}". Usa el NOMBRE EXACTO de uno de los ejercicios ofrecidos y no inventes ninguno.`,
    );
  }

  /* T4 · Nada de "técnica" a secas */
  const vague = technical.filter((s) => !noteNamesADrill(s.note));
  const focusOk = vague.length === 0;
  checks.push({
    id: "foco_nombrado",
    ok: focusOk,
    detail: focusOk
      ? "Cada segmento técnico dice su ejercicio y su foco."
      : `${vague.length} segmento(s) se quedan en una vaguedad tipo "técnica variada".`,
  });
  if (!focusOk) {
    violations.push(
      `FOCO: ${vague.length} segmento(s) no dicen a qué hay que mirar ("${vague
        .map((s) => s.note ?? "")
        .join('", "')}"). Cada segmento técnico lleva su ejercicio nombrado y su foco.`,
    );
  }

  return { checks, violations, used: [...used.values()] };
}

/* ========================================================================== */
/* Motor                                                                       */
/* ========================================================================== */

// El presupuesto de tiempo/reintentos/esfuerzo de razonamiento es el MISMO que
// el resto de generadores de natación (swim-generator.ts `generateSwimObject`):
// no se cablea un valor propio aquí. Ese wrapper documenta por qué (QA vio
// `generate_swim_session` ">7 min pensando" con gpt-5 en razonamiento por
// defecto + reintentos del SDK sin capar) y por qué un timeout suelto y
// divergente (esto usaba 120 s) es justo el antipatrón a evitar.
const TECHNIQUE_TIMEOUT_MS = SWIM_MODEL_TIMEOUT_MS;

/** Convierte la salida cruda del LLM al input del ensamblador del generador. */
function toAssembleInput(out: TechniqueLlmOutput, poolLen: number) {
  return {
    pool_length_m: poolLen,
    segments: out.segments.map((s) => ({
      role: s.role as SwimSegmentRole,
      text: s.text,
      stroke: s.stroke,
      mode: (s.mode ?? "tecnica") as SwimMode,
      equipment: s.equipment,
      note: s.note,
    })),
  };
}

export interface TechniqueBlockDeps {
  /** Inyectable en tests: sustituye la llamada real a `generateObject`. */
  generate?: GenerateTechniqueFn;
  /** Inyectable en tests: sustituye la búsqueda del RAG. */
  search?: typeof searchKnowledge;
  /** Inyectable en tests: rotación del repertorio. */
  rng?: () => number;
  /** Tool que originó la llamada, para el registro de gasto. */
  usageTool?: string;
  timeoutMs?: number;
}

/**
 * Genera un bloque de técnica para una carencia. Ver doc del módulo.
 *
 * Si el coach no ha dicho ni metros ni minutos → `status:"faltan_metros"` +
 * `question`, SIN llamar al modelo.
 */
export async function generateSwimTechniqueBlock(
  supabase: Db,
  params: SwimTechniqueParams,
  deps: TechniqueBlockDeps = {},
): Promise<SwimTechniqueBlockResult> {
  const poolLengthM = params.pool_length_m === 50 ? 50 : 25;
  const levelN = params.level_n ?? 5;
  const warnings: string[] = [];

  /* ── 1. Leer la carencia en las palabras del coach ─────────────────────── */
  // Si no nombra ninguna y hay carencias GUARDADAS (del atleta, o del grupo
  // en un turno del grupo), se usan ésas y se dice.
  const resuelta = carenciaConGuardadas(params.carencia_text, params.tecnica_guardada, params.tecnica_de ?? null);
  const match = resuelta.match;
  const carenciaLabel = match.code ? SWIM_CARENCIAS[match.code].label : null;
  if (resuelta.aviso) warnings.push(resuelta.aviso);
  if (!match.code) {
    warnings.push(
      `No he sabido identificar la carencia en "${params.carencia_text.trim()}", así que el bloque sale transversal (posición, agarre y rolido). Las carencias que sé atacar de forma específica son: ${knownCarenciasLabel()}.`,
    );
  }

  /* ── 2. Metros: los dice el coach, o se preguntan ──────────────────────── */
  // Mismo mecanismo que `proposeSwimWarmups` y por la misma razón: el metraje
  // de un bloque depende del atleta y de dónde encaja. Adivinarlo es fabricar
  // una decisión del entrenador.
  let metersM: number | null =
    params.meters_m && params.meters_m > 0
      ? params.meters_m
      : extractMetersFromText(params.carencia_text);

  if (!metersM && params.duration_min && params.duration_min > 0) {
    metersM = metersFromDuration(params.duration_min, levelN, poolLengthM);
    warnings.push(
      `Has dicho ${params.duration_min} min, no metros: he calculado ${metersM} m a ritmo de técnica para N${levelN}. Si prefieres otro metraje, dímelo y lo cambio.`,
    );
  }

  if (!metersM) {
    return {
      status: "faltan_metros",
      question: missingTechniqueMetersQuestion(carenciaLabel),
      carencia_text: params.carencia_text,
      carencia_code: match.code,
      carencia_label: carenciaLabel,
      carencias_detected: match.all,
      metersM: null,
      poolLengthM,
      drills: [],
      structure: { version: 1, pool_length_m: poolLengthM, steps: [] },
      segments: [],
      text: "",
      total_volume_m: 0,
      rationale: "",
      signature: "",
      achieved: false,
      unmet: [],
      invariants: [],
      attempts: 0,
      warnings,
      citations: [],
    };
  }

  /* ── 3. Elegir los ejercicios del repertorio ───────────────────────────── */
  const offered = pickDrills(match.all, {
    equipmentAvailable: params.equipment_available,
    count: params.drill_count ?? 3,
    rng: deps.rng,
    seed: params.variety_seed,
    avoidIds: params.avoid_drill_ids,
  });

  /* ── 4. RAG: la doctrina de material que respalda esos ejercicios ──────── */
  // La consulta se ancla en el MATERIAL de los ejercicios elegidos (que es de
  // lo que sí hay doctrina ingestada) más el objetivo de la carencia.
  const materials = [...new Set(offered.flatMap((d) => d.equipment))];
  const anchors = [...new Set(offered.map((d) => d.ragAnchor).filter(Boolean))];
  const ragQuery = [
    "natación técnica",
    match.code ? SWIM_CARENCIAS[match.code].objetivo : "posición, agarre y rolido",
    materials.join(" "),
    anchors.join(" "),
  ]
    .filter(Boolean)
    .join(" ")
    .slice(0, 600);

  const search = deps.search ?? searchKnowledge;
  let ragChunks: Awaited<ReturnType<typeof searchKnowledge>> = [];
  try {
    ragChunks = await search(ragQuery, {
      matchCount: 4,
      sport: SWIM_SPORT_CODE,
      methodology: params.methodologyCode,
    });
  } catch (err) {
    // La consecuencia —el bloque sale igual, sin citas— se dice al final y no
    // entre paréntesis: la frase de la puerta son varias oraciones y metida en
    // un inciso quedaba ilegible. El motivo crudo iba aquí en inglés (la
    // búsqueda pide un embedding al proveedor, así que era el mismo error de
    // saldo) y ahora va al registro.
    warnings.push(
      `${mensajeYRegistro("swim.technique_block_rag", err, {
        queIntentaba: "El conocimiento de referencia no respondió",
        contexto: { metodologia: params.methodologyCode ?? null },
      })} El bloque sale igual, pero sin citas.`,
    );
  }
  const citations = buildCitations(ragChunks);
  if (citations.length === 0) {
    warnings.push(
      "No he encontrado conocimiento de referencia que citar para este bloque: los ejercicios salen del repertorio, pero el porqué del material no va respaldado.",
    );
  }
  const ragSection = buildReferenceSection(ragChunks, "CONOCIMIENTO TÉCNICO DE REFERENCIA");

  /* ── 5. Generar, verificar, reintentar con la violación concreta ───────── */
  const generate: GenerateTechniqueFn =
    deps.generate ??
    (async ({ system, prompt }) => {
      // UNIFICADO (audit/motores-duplicados): esto reimplementaba su propia
      // llamada a `generateObject`, copiando a mano los valores de
      // `generateSwimObject` (maxRetries/reasoningEffort) pero SIN su catch de
      // timeout — un abort se colaba como error crudo del SDK en vez de un
      // mensaje claro. Ahora delega en el envoltorio compartido (ya exportado
      // para esto), que trae su PROPIO AbortController/timeout con el mismo
      // presupuesto (`TECHNIQUE_TIMEOUT_MS` = `SWIM_MODEL_TIMEOUT_MS`) y su
      // mensaje en español al abortar. El `abortSignal` que arma el bucle de
      // reintentos de más abajo (controller/timer, uno por intento) se
      // mantiene por compatibilidad con `GenerateTechniqueFn` — lo siguen
      // usando los `deps.generate` inyectados en tests — pero ya no hace falta
      // reenviarlo aquí: `generateSwimObject` no acepta una señal externa,
      // gestiona la suya con el mismo presupuesto de tiempo.
      const { object, usage } = await generateSwimObject({
        model: modelFor("swim_session"),
        schema: TechniqueOutputSchema,
        system,
        prompt,
        timeoutMs: deps.timeoutMs ?? TECHNIQUE_TIMEOUT_MS,
      });
      await recordAiUsage({
        task: "swim_session",
        tool: deps.usageTool ?? "generate_swim_technique_block",
        usage,
        supabase,
      });
      return object;
    });

  const maxAttempts = Math.max(1, Math.min(3, params.maxAttempts ?? 2));
  let previousViolations: string[] = [];
  let attempts = 0;
  let best: {
    structure: WorkoutStructure;
    segments: SwimSegmentMeta[];
    rationale: string;
    warnings: string[];
    checks: TechniqueCheck[];
    violations: string[];
    used: SwimDrill[];
    declaredIds: string[];
  } | null = null;

  while (attempts < maxAttempts) {
    attempts += 1;
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      deps.timeoutMs ?? TECHNIQUE_TIMEOUT_MS,
    );
    let out: TechniqueLlmOutput;
    try {
      out = await generate({
        system: TECHNIQUE_SYSTEM,
        prompt: buildTechniquePrompt({
          carenciaText: resuelta.textoParaPrompt,
          carencia: match.code,
          drills: offered,
          metersM,
          poolLen: poolLengthM,
          levelN,
          equipmentAvailable: params.equipment_available,
          sessionMainZone: params.sessionMainZone,
          sessionVolumeM: params.sessionVolumeM,
          ragSection,
          previousViolations,
        }),
        abortSignal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    // Guardas del generador, reutilizadas (parseo duro, repair, redondeo a
    // piscina, anti-degenerado). `capContinuousUmbral` no aplica: aquí el tope
    // de zona ya es Z2 y lo verifica T2.
    const assembled = assembleSwimStructure(toAssembleInput(out, poolLengthM));
    const attemptWarnings = [...assembled.warnings];

    const offenders = equipmentNotAvailable(assembled.structure, params.equipment_available);
    if (offenders.length > 0) {
      attemptWarnings.push(
        `Material usado fuera del disponible: ${offenders.join(", ")}.`,
      );
    }

    const expertIssues = runExpertChecks(
      {
        structure: assembled.structure,
        warnings: attemptWarnings,
        rationale: out.rationale,
        segments: assembled.accepted,
      },
      { equipmentAvailable: params.equipment_available },
    );
    const blocking = expertIssues.filter((i) => i.severity === "P0");

    const verified = verifyTechniqueBlock({
      structure: assembled.structure,
      segments: assembled.accepted,
      offered,
      metersM,
      poolLengthM,
    });

    best = {
      structure: assembled.structure,
      segments: assembled.accepted,
      rationale: out.rationale,
      warnings: attemptWarnings,
      checks: verified.checks,
      violations: [
        ...blocking.map((i) => `${i.message} ${i.suggestedFix ?? ""}`.trim()),
        ...verified.violations,
      ],
      used: verified.used,
      declaredIds: out.segments.map((s) => s.drill_id).filter((x): x is string => !!x),
    };

    if (best.violations.length === 0) break;
    previousViolations = best.violations;
  }

  const result = best!;
  const achieved = result.violations.length === 0;
  const allWarnings = [...warnings, ...result.warnings];
  if (!achieved) {
    allWarnings.push(
      `BLOQUE DE TÉCNICA NO CONSEGUIDO tras ${attempts} intento(s): ${result.violations.join(" | ")}`,
    );
  }

  // Los ejercicios que se le devuelven al coach: los que de verdad aparecen en
  // la salida, más los que el modelo declaró por id y sí existen.
  const usedById = new Map(result.used.map((d) => [d.id, d]));
  for (const id of result.declaredIds) {
    const d = drillById(id);
    if (d && !usedById.has(d.id)) usedById.set(d.id, d);
  }

  return {
    status: "ok",
    carencia_text: params.carencia_text,
    carencia_code: match.code,
    carencia_label: carenciaLabel,
    carencias_detected: match.all,
    metersM,
    poolLengthM,
    drills: [...usedById.values()].map((d) => ({
      id: d.id,
      name: d.name,
      focus: d.focus,
      cues: [...d.cues],
      equipment: [...d.equipment],
      why: d.why,
    })),
    structure: result.structure,
    segments: result.segments,
    text: stringifyStructure(result.structure, "natacion"),
    total_volume_m: summarizeWorkload(result.structure).total_distance_m,
    rationale: result.rationale,
    signature: blockSignature(result.segments),
    achieved,
    unmet: result.violations,
    invariants: result.checks,
    attempts,
    warnings: allWarnings,
    citations,
  };
}
