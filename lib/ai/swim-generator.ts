/**
 * Núcleo PURO de generación IA de sesiones de NATACIÓN (sin "use server", sin
 * auth). Estilo OpenSwim: el coach define objetivo + parámetros → la IA genera
 * una sesión completa y VARIADA (calentamiento + técnica + serie principal +
 * vuelta a la calma).
 *
 * Decisiones de diseño (ver chat de diseño):
 * - El LLM emite cada SEGMENTO como notación de texto (que `parser.ts` ya
 *   domina: anidados, c/, r=, R=) + metadatos ESTRUCTURADOS (stroke/mode/
 *   equipment) que la notación no captura. Aquí parseamos cada segmento y le
 *   inyectamos esos campos sobre los pasos hoja. Así reutilizamos el parser
 *   probado contra 2374 entrenos y a la vez poblamos los nuevos ejes de
 *   variedad del modelo de datos (structure.ts).
 * - Variedad = ejemplos reales y diversos del catálogo + anti-repetición
 *   (firmas de mains recientes a evitar), igual que hacen las escaleras.
 *
 * Lo usan tanto la tool del chat (lib/ai/tools.ts) como el harness de eval.
 * Recibe un cliente Supabase ya construido (server con cookies o service-role).
 */

import { generateObject } from "ai";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";

import { claveDeModelo, modelFor, modeloPorId, type EsfuerzoClaude } from "@/lib/ai/model-config";
import { recordAiUsage, type CosteDeLlamada } from "@/lib/ai/usage-recorder";
import { SCAFFOLD_OBJECTIVES } from "@/lib/library/catalog-scaffold";
import type { Database } from "@/lib/database.types";
import { searchKnowledge } from "@/lib/knowledge/search";
import { buildCitations, type Citation } from "@/lib/knowledge/citation";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { GRANO_DE_SALIDA_S } from "@/lib/workouts/grano";
import { alinearEstructuraAPiscina } from "@/lib/workouts/piscina";
import { isHighIntensityZone, zoneNumber } from "@/lib/zones";
import { continuousCapFor } from "@/lib/workouts/tope-continuo";
import { summarizeWorkload } from "@/lib/workouts/progression";
import {
  avoidFromSignatures,
  mainPatternForLevel,
  mainVolumeForLevel,
  volumenDeLaPrincipalParaLaSesion,
} from "@/lib/ai/swim/main-patterns";
import {
  CALENTAMIENTO_MAXIMO_DE_LA_SESION,
  condicionesDeLaSerie,
  conElDescansoEscrito,
  juntarElRelleno,
  motivoDeOtrosEstilos,
  MAXIMO_SEGUIDOS_CON_DESCANSO_CORTO,
  materialConSentido,
  motivoDeZonaYDescanso,
  motivoDelCalentamiento,
  motivoDelMaterial,
  motivoDelMinimo,
  motivoDeLaProgresion,
  motivoDeLaZonaMedia,
  motivoDelPeso,
  OTROS_ESTILOS_EN_LA_PRINCIPAL_MAXIMO,
  sinElMaterialQueSobra,
} from "@/lib/ai/swim/main-quality";
import {
  drillIdsInSegments,
  enforceRepertoireDrills,
  isTechniqueSegment,
  keepTechniqueOutOfMain,
  techniqueMenuFor,
  techniqueMenuPromptSection,
} from "@/lib/ai/swim/session-drills";
import type { SwimCarenciaCode, SwimDrill } from "@/lib/ai/swim/technique-drills";
import { carenciaConGuardadas, type TecnicaNatacion } from "@/lib/athletes/tecnica-natacion";
import { instruccionDeSeries } from "@/lib/ai/swim/warmup-series";
import {
  WARMUP_VOLUME_FLOOR_M,
  WARMUP_VOLUME_SHARE_CEILING,
  COOLDOWN_RATIONALE_HONEST,
  TRIATHLETE_TECHNICAL_EMPHASIS,
  restSecondsForRep,
  defaultVolumeForLevel,
  mentionsAlternativeVariant,
  stripAlternativeVariantMentions,
} from "@/lib/ai/swim/session-validity";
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

type Db = SupabaseClient<Database>;

/** Tipo del argumento `model` de `generateObject` (LanguageModel del SDK). */
type LanguageModelArg = Parameters<typeof generateObject>[0]["model"];
/** Tipo de `usage` que devuelve `generateObject` (para pasarlo a recordAiUsage). */
type GenerateObjectUsage = Awaited<ReturnType<typeof generateObject>>["usage"];

/**
 * Código de deporte de la base de conocimiento para NATACIÓN. El RAG indexa la
 * doctrina por deporte en inglés (running|cycling|swimming|triathlon|duathlon,
 * ver knowledge_documents.sport_code). Anclamos TODAS las búsquedas de los
 * generadores de natación a este código: así afloran los chunks transversales
 * (sport_code IS NULL) MÁS la doctrina específica de natación, y NUNCA se cuela
 * doctrina de otro deporte (contaminación doctrinal).
 */
const SWIM_SPORT_CODE = "swimming";

/* ========================================================================== */
/* Cota dura de latencia del generador (anti-cuelgue)                          */
/* ========================================================================== */

/**
 * Presupuesto de tiempo (ms) por defecto para UNA llamada al modelo. QA en vivo
 * vio `generate_swim_session` ">7 min pensando" sin renderizar la card: gpt-5
 * con razonamiento por defecto (medium) sobre un schema grande de structured
 * output es el motor de esa latencia, y el agente reintentaba la tool en bucle.
 * Esta cota + `SWIM_MODEL_MAX_RETRIES` + `SWIM_REASONING_EFFORT` garantizan que
 * una sola invocación NUNCA se quede colgada indefinidamente: aborta a los 75 s
 * y degrada con un error claro (que el llamador puede mostrar, no reintentar a
 * ciegas). Configurable: si el coach recalibra, cámbialo aquí, no en cada call.
 * En `generateSwimSession` es el tope de CADA llamada dentro del presupuesto de
 * la sesión (`SWIM_SESSION_BUDGET_MS`, vuelta 5 del bucle).
 */
export const SWIM_MODEL_TIMEOUT_MS = 75_000;

/**
 * Reintentos internos del AI SDK (`generateObject`). El default del SDK es 2
 * (⇒ 3 intentos) CON backoff que respeta `retry-after` de OpenAI hasta 60 s por
 * reintento: en un 429 de gpt-5 eso apila hasta ~2 min de espera muerta bajo el
 * mismo AbortController. Lo bajamos a 1 (⇒ 2 intentos): tolera un fallo
 * transitorio sin dejar que el backoff devore el presupuesto de tiempo.
 */
export const SWIM_MODEL_MAX_RETRIES = 1;

/**
 * Esfuerzo (`effort` de Claude; hasta el 14-dic, el razonamiento de gpt-5)
 * para el structured output de natación. `low` recorta el tiempo de
 * "thinking" (la causa raíz de la latencia). Si el coach observa pérdida de
 * calidad, subir a `medium` aquí es el dial.
 *
 * Sobreescribible por env: `SWIM_REASONING_EFFORT=medium` (para A/B de calidad
 * sin tocar el código). Solo acepta los valores de Claude: "low" | "medium" |
 * "high" (el "minimal" de OpenAI ya no existe: Opus 5.5 no apaga el pensamiento).
 * Es el de las Alternativas y los bloques; la sesión usa `SWIM_SESSION_REASONING_EFFORT`.
 */
export const SWIM_REASONING_EFFORT: SwimReasoningEffort =
  (process.env.SWIM_REASONING_EFFORT as SwimReasoningEffort | undefined) ?? "low";

/** Los esfuerzos de Claude que usan los generadores de natación. */
export type SwimReasoningEffort = Extract<EsfuerzoClaude, "low" | "medium" | "high">;

/**
 * ⚠️ PARÁMETRO — esfuerzo de razonamiento de `generateSwimSession` («Pide un
 * entreno», el copiloto, el motor). Medido en vivo el 30-oct-2026 (6 sesiones
 * del arnés `scripts/eval/swim-pro-bucle.ts`, 4 a la vez, por el AI Gateway):
 * con `low`, CADA llamada tardaba 50-139 s (2.000-5.500 tokens de
 * razonamiento) — también con el código de HEAD, antes del bucle (51-104 s):
 * el presupuesto de 75 s ya no daba ni para una llamada. Con `minimal`, 5-9 s
 * (0 tokens de razonamiento) para la misma salida visible (~500 tokens). Aquí
 * el razonamiento compra poco: la PRINCIPAL la construye el sistema
 * (`applyMainPattern`) y el marco lo reparan y comprueban funciones
 * deterministas (`ajustarAlObjetivo`, `juntarElRelleno`…); el modelo escribe
 * el calentamiento, la técnica y la vuelta. El nado de las Alternativas, que
 * escribe la sesión ENTERA en su notación, sigue en `SWIM_REASONING_EFFORT`.
 * `SWIM_REASONING_EFFORT` por entorno lo sobreescribe todo (A/B).
 * Con Claude Opus 5.5 (14-dic) es `low`: el pensamiento no se apaga y `low` es
 * su mínimo. SIN MEDIR en Claude: si la sesión no cabe en
 * `SWIM_SESSION_BUDGET_MS`, es lo primero que mirar.
 */
export const SWIM_SESSION_REASONING_EFFORT: SwimReasoningEffort = "low";

/**
 * Cota dura de intentos de generación del PROPIO generador (auto-reparación).
 * Cuando el ensamblado sale inválido (0 m en la zona principal: el main no
 * parseó), en vez de lanzar y confiar en que el AGENTE reintente la tool (bucle
 * que QA vio como ">7 min"), el generador reintenta él mismo hasta esta cota y,
 * si no converge, devuelve un error claro. Una sola invocación de tool = como
 * máximo `SWIM_GEN_MAX_ATTEMPTS` llamadas al modelo, nunca un bucle sin fin.
 */
export const SWIM_GEN_MAX_ATTEMPTS = 2;

/**
 * ⚠️ PARÁMETRO — presupuesto de tiempo de UNA sesión de `generateSwimSession`
 * (todas sus llamadas al modelo juntas). Vuelta 5 del bucle de swim-pro
 * (30-oct-2026): `SWIM_MODEL_TIMEOUT_MS` era por llamada y con el reintento
 * una sesión podía irse a 150 s (medido: 141-175 s en 4 de 6). Con
 * `SWIM_SESSION_REASONING_EFFORT` una llamada tarda 5-15 s: 90 s dan para el
 * reintento con holgura y cortan antes que el `maxDuration` de la ruta.
 */
export const SWIM_SESSION_BUDGET_MS = 90_000;

/**
 * ⚠️ PARÁMETRO — el reintento de `generateSwimSession` solo sale si quedan al
 * menos estos ms del presupuesto de la sesión: menos no da para una llamada
 * (p95 medido con `minimal`, ~15 s, más el margen) y se entrega la primera.
 */
export const SWIM_RETRY_MIN_REMAINING_MS = 20_000;

/**
 * Envoltorio ÚNICO de `generateObject` para los generadores de natación: aplica
 * la cota de tiempo (AbortController), el tope de reintentos del SDK y el
 * esfuerzo de Claude. Centraliza el anti-cuelgue: ningún call
 * site debe volver a cablear su propio timeout a mano (evita divergencias como
 * el 90 s/120 s que había suelto). En timeout, lanza un error CLARO y rápido.
 *
 * EXPORTADA (audit/motores-duplicados, 2026-08-11): antes era privada de este
 * fichero y `lib/ai/swim/technique-block.ts` no podía importarla — así que
 * reimplementó su propia llamada a `generateObject`, copiando a mano los
 * valores (`SWIM_MODEL_MAX_RETRIES`/`SWIM_REASONING_EFFORT`) pero SIN el catch
 * de timeout de aquí abajo: un abort se colaba como error crudo del SDK en vez
 * de este mensaje claro. Exportarla permite que technique-block.ts (y
 * cualquier otro generador de natación futuro) delegue en el mismo sitio en
 * vez de mantener una copia. Los 5 call sites internos de este fichero no
 * cambian de comportamiento — siguen llamándola igual.
 */
export async function generateSwimObject<S extends z.ZodType>(args: {
  model: LanguageModelArg;
  schema: S;
  system: string;
  prompt: string;
  timeoutMs?: number;
  /** El esfuerzo de esta llamada (por defecto `SWIM_REASONING_EFFORT`); el de entorno manda. */
  effort?: SwimReasoningEffort;
}): Promise<{ object: z.infer<S>; usage: GenerateObjectUsage }> {
  const controller = new AbortController();
  const timeoutMs = args.timeoutMs ?? SWIM_MODEL_TIMEOUT_MS;
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    const { object, usage } = await generateObject({
      model: args.model,
      schema: args.schema,
      system: args.system,
      prompt: args.prompt,
      abortSignal: controller.signal,
      maxRetries: SWIM_MODEL_MAX_RETRIES,
      providerOptions: {
        anthropic: {
          // Lee el env en TIEMPO DE LLAMADA (no de carga): así `SWIM_REASONING_EFFORT`
          // puede sobreescribirse entre llamadas en el mismo proceso (p.ej. A/B de eval).
          effort:
            (process.env.SWIM_REASONING_EFFORT as SwimReasoningEffort | undefined) ??
            args.effort ??
            SWIM_REASONING_EFFORT,
        },
      },
    });
    return { object: object as z.infer<S>, usage };
  } catch (err) {
    if (timedOut || controller.signal.aborted) {
      throw new Error(
        `swim-pro no ha contestado en ${Math.round(timeoutMs / 1000)} s (presupuesto de ${Math.round(
          timeoutMs / 1000,
        )} s) y he cortado la espera para no dejarte colgado. Vuelve a pedirla: suele ser el servicio de IA, no la sesión.`,
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

const objectiveName = (code: string) =>
  SCAFFOLD_OBJECTIVES.find((o) => o.code === code)?.name ?? code;

/* ========================================================================== */
/* Parámetros y resultado                                                      */
/* ========================================================================== */

/**
 * Entreno SEMILLA/PLANTILLA: el coach quiere PARTIR DE un entreno existente para
 * generar uno NUEVO e independiente (no modificarlo). Se inyecta como ejemplo
 * PRIORITARIO en el prompt; el LLM genera una pieza nueva inspirada en él,
 * respetando los parámetros pedidos (zona/nivel/objetivo PUEDEN cambiar). NO ata
 * la salida al original (a diferencia de las variaciones `vary`).
 */
export interface SwimSeed {
  /** Notación/descripción del entreno semilla (lo que el LLM imita como base). */
  description: string;
  /** Estructura del entreno semilla (opcional; sirve para derivar la notación). */
  structure?: WorkoutStructure;
}

/**
 * Construye la sección de prompt del entreno SEMILLA (plantilla prioritaria).
 * Devuelve cadena vacía si no hay semilla. Se inserta ANTES de los ejemplos del
 * catálogo para que el LLM lo trate como la referencia principal a imitar, sin
 * copiarlo literal: debe generar uno NUEVO respetando los parámetros pedidos.
 */
export function buildSeedSection(seed: SwimSeed | undefined): string {
  const text = seed?.description?.trim();
  if (!text) return "";
  return `\n\n## Entreno PLANTILLA del coach (úsalo como BASE prioritaria)
Parte de este entreno como plantilla/semilla, NO lo copies literal: genera uno NUEVO inspirado en su estructura y estilo, RESPETANDO los parámetros pedidos arriba (zona/nivel/objetivo/volumen pueden cambiar respecto a la plantilla). Mantén el espíritu del coach.
- Plantilla: ${text}`;
}

export interface SwimGenParams {
  /** Objetivo/foco de la sesión (código del catálogo). */
  objective_code: string;
  /** Zona principal de la serie main ("Z2".."Z7"). NO se cambia. */
  zone_code: string;
  /** Nivel del atleta N1..N10 (calibra volumen y send-off). */
  level_n: number;
  /** Longitud de piscina en metros (25 o 50). Default 25. */
  pool_length_m?: number;
  /** Volumen total objetivo en metros. Si se omite, se deriva del nivel. */
  total_volume_m?: number;
  /** Material disponible (restringe lo que la IA puede usar). */
  equipment_available?: SwimEquipment[];
  /** Énfasis de estilo (si el coach quiere centrar la sesión en uno). */
  stroke_focus?: SwimStroke;
  /** Incluir calentamiento. Default true. */
  include_warmup?: boolean;
  /** Incluir vuelta a la calma. Default true. */
  include_cooldown?: boolean;
  /** Anti-repetición: firmas de mains recientes a evitar (variedad). */
  avoid_signatures?: string[];
  /** Instrucciones libres del coach. */
  notes?: string;
  /** Código de la metodología activa del atleta (ancla el RAG; sin valor =
   * solo conocimiento agnóstico a la metodología). */
  methodologyCode?: string;
  /** Entreno semilla/plantilla: genera uno NUEVO inspirado en él (no lo ata). */
  seed?: SwimSeed;
  /** Semilla de la VARIEDAD (forma del main y menú de técnica). Sin ella: la
   *  forma por defecto de nivel+objetivo salvo lo que haya que evitar. */
  variety_seed?: number | string;
  /** Técnica GUARDADA del atleta o del grupo/mesociclo del turno: la técnica
   *  de la sesión va dirigida a sus carencias si el coach no nombra otras. */
  tecnica_guardada?: TecnicaNatacion | null;
  /** De quién es lo guardado («Ana», «el grupo Máster»), para el aviso. */
  tecnica_de?: string | null;
  /** Memoria: ids de ejercicios de técnica usados hace poco (se evitan). */
  avoid_drill_ids?: string[];
}

export interface SwimSegmentMeta {
  role: SwimSegmentRole;
  text: string;
  stroke?: SwimStroke;
  mode?: string;
  equipment?: SwimEquipment[];
  note?: string;
  /** Solo en el main construido: id de la FORMA (`MainPattern.formId`). Va en la firma. */
  main_form?: string;
}

export interface SwimSessionProposal {
  /** Estructura ensamblada lista para guardar en workouts.structure. */
  structure: WorkoutStructure;
  /** Segmentos tal cual los propuso la IA (para mostrar/editar). */
  segments: SwimSegmentMeta[];
  rationale: string;
  /** Volumen total efectivo (m) de la estructura ensamblada. */
  total_volume_m: number;
  /** Volumen (m) en la zona principal. */
  main_zone_volume_m: number;
  /** Firma del main (para alimentar anti-repetición en la siguiente llamada). */
  main_signature: string;
  /** Ids de los ejercicios de técnica del repertorio que lleva (memoria para la
   *  siguiente). Opcional: las propuestas que no salen de `generateSwimSession`
   *  (transformar, editar una parte, tests) no lo dan. */
  drill_ids?: string[];
  /** Avisos no bloqueantes (volumen fuera de rango, segmento sin parsear...). */
  warnings: string[];
  examples_used: number;
  /** Citas verificables del RAG que respaldan la generación (Fuentes). */
  citations: Citation[];
}

/* ========================================================================== */
/* Schema de salida del LLM (plano: segmentos, NO recursivo)                   */
/* ========================================================================== */

const SWIM_SEGMENT_ROLES = [
  "warmup", // calentamiento
  "drill", // técnica
  "preset", // pre-serie / activación
  "main", // serie principal
  "pull", // brazos
  "kick", // piernas
  "cooldown", // vuelta a la calma
] as const;

export type SwimSegmentRole = (typeof SWIM_SEGMENT_ROLES)[number];

// OpenAI structured outputs (modo estricto) exige que TODOS los campos estén en
// `required`: por eso usamos `.nullable()` (presente, puede ser null) en vez de
// `.optional()`. Normalizamos null→undefined al leer.
const SwimSegmentSchema = z.object({
  role: z.enum(SWIM_SEGMENT_ROLES),
  /** Notación NUMÉRICA del coach, sin palabras de estilo/material. */
  text: z.string().min(1).max(300),
  stroke: z.enum(SWIM_STROKES).nullable(),
  mode: z.enum(SWIM_MODES).nullable(),
  equipment: z.array(z.enum(SWIM_EQUIPMENT)).nullable(),
  /** Detalle técnico libre (nombre del drill, matiz). */
  note: z.string().max(200).nullable(),
});

const SwimSessionOutputSchema = z.object({
  pool_length_m: z.number().int().positive(),
  segments: z.array(SwimSegmentSchema).min(1),
  rationale: z.string().min(1),
});

/**
 * Entrada laxa de los ensambladores: lo que necesitan de la salida del LLM. La
 * salida estricta de `generateObject` (campos nullable) es asignable a esto, y
 * los tests pueden pasar segmentos parciales.
 */
interface SwimAssembleInput {
  pool_length_m: number;
  segments: Array<{
    role: SwimSegmentRole;
    text: string;
    stroke?: SwimStroke | null;
    mode?: SwimMode | null;
    equipment?: SwimEquipment[] | null;
    note?: string | null;
    main_form?: string | null;
  }>;
}

/* ========================================================================== */
/* Volumen derivado del nivel (cuando el coach no fija total_volume_m)          */
/* ========================================================================== */

// Re-exportado para compatibilidad: `defaultVolumeForLevel` vive ahora en
// `session-validity.ts` (módulo hoja compartido con el juez, `expert-checks.ts`,
// mismo patrón que `restSecondsForRep` vía `main-patterns.ts`), pero este
// fichero y sus tests/importadores existentes lo siguen consumiendo desde aquí.
export { defaultVolumeForLevel } from "@/lib/ai/swim/session-validity";

/* ========================================================================== */
/* Guía por zona / objetivo (nits de calidad del entrenador-juez P2)            */
/* ========================================================================== */

/**
 * Zona de ALTA intensidad (Z4+). Tras una serie principal así, la vuelta a la
 * calma debe ser más larga para limpiar lactato. Acepta "Z4", "z4", "Z4-Z5"…
 *
 * Reexportada desde `@/lib/zones` (fuente única). Antes tenía copia propia que
 * leía el PRIMER número del código, así que `"Z3-Z5"` le salía Z3 → NO alta
 * intensidad, mientras la copia de `warmup-ramp.ts` decía Z5 → SÍ. Ningún test
 * cubría ese caso y las dos convivían desde hacía meses.
 */
export { isHighIntensityZone };

/**
 * Requisito de vuelta a la calma ESCALADO a la intensidad de la serie principal.
 * En `vary` el main es intocable y puede ser Z4+: el cooldown debe escalar al
 * pico, no quedarse en un fijo de 150-200 m. (Nit P2 del entrenador-juez.)
 *
 * Rationale HONESTO (`estructura-sesion-validez.md` §1.3, Van Hooren & Peake
 * 2018): el único beneficio con soporte consistente es el aclarado de
 * lactato — NUNCA vender esto como "previene lesiones" o "evita agujetas"
 * (evidencia baja/muy baja para eso). Texto compartido con `SWIM_SYSTEM` vía
 * `COOLDOWN_RATIONALE_HONEST` (`session-validity.ts`) para no divergir.
 */
export function cooldownRequirementForZone(zone: string | null | undefined): string {
  if (!isHighIntensityZone(zone)) return `≥150-200 m suave (Z1) — ${COOLDOWN_RATIONALE_HONEST}`;
  // Vuelta 4 del bucle: tras Z6+ son 400 (`VUELTA_TRAS_VELOCIDAD_M`), tras Z4-Z5 de 300 a 400.
  const desde = vueltaMinimaTras(zone);
  const cifra = desde >= VUELTA_MAXIMA_M ? `≥${desde} m` : `≥${desde}-${VUELTA_MAXIMA_M} m`;
  return `${cifra} muy suave (Z1) — ${COOLDOWN_RATIONALE_HONEST}; la serie principal es de alta intensidad (Z4+)`;
}

/**
 * Guía de CALENTAMIENTO escalada al NIVEL del atleta, para el prompt por sesión.
 * Un nadador de nivel bajo necesita un calentamiento CORTO y simple (soltar + un
 * drill); uno de nivel alto, uno COMPLETO y progresivo (soltar → técnica →
 * activación ascendente). Evita el "400Z1" plano y mantiene el calentamiento
 * proporcional al volumen. Fundamento: warm-up general + drills + build-up
 * progresivo antes de la serie principal (Maglischo, "Swimming Fastest"; el
 * "build through the gears" de Swim Smooth). El detalle de las 3 fases vive en
 * SWIM_SYSTEM; aquí solo se calibra el ALCANCE al nivel.
 *
 * TECHO (nuevo, `estructura-sesion-validez.md` §1.1/§7.2, Neiva et al. 2015):
 * calentar de MÁS también perjudica, no solo de menos — antes solo había piso
 * (`≥400-700 m`, doctrina Z4 §5). `WARMUP_VOLUME_SHARE_CEILING`
 * (`session-validity.ts`) formaliza el 25% como techo DURO para todos los
 * niveles; se lo recuerda al LLM explícitamente en cada banda para que no lo
 * trate como "más seguridad".
 */
export function activationForMainZone(zone: string | null | undefined): string | null {
  const m = zone ? /(\d+)/.exec(zone.trim()) : null;
  const z = m ? Number(m[1]) : null;
  if (z == null) return null;

  // Bandas de la doctrina Cejuela ya fijada en `z1-base-clasificacion.md` §3
  // (VT1 = techo de Z2, VT2 = techo de Z4). No es taxonomía nueva.
  if (z <= 2) {
    // Por debajo de VT1 los primeros largos YA son la rampa: añadir activación
    // aquí es meter carga que nadie pidió.
    return null;
  }
  if (z <= 4) {
    // TENSIÓN ABIERTA, no resuelta (documentada 2026-08-11 en
    // estructura-sesion-validez.md §1.1bis, NO cambiado aquí): esta banda mete
    // Z3 y Z4 en el mismo texto de activación, pero el histórico real del
    // coach mide que Z3 lleva activación en solo 10,5% de sus sesiones —
    // similar a las zonas SIN activación (Z1-Z2, RT 8,3%) — mientras Z4 la
    // lleva en 62,5%. Si se revisa esta banda, es una decisión de umbral que
    // le toca calibrar al coach, no una corrección automática de este comentario.
    return "ACTIVACIÓN (entre umbrales): unos progresivos cortos que toquen el ritmo del main. Solo hay que encontrar el ritmo, no potenciar.";
  }
  if (z <= 6) {
    return "ACTIVACIÓN (por encima de VT2): rampa + toques REALES a la intensidad del main (p.ej. 4x50 fuertes con descanso amplio). La cinética del VO2 es lenta: sin esto se pierde la primera repetición entera.";
  }
  return "ACTIVACIÓN (neuromuscular): primers a velocidad máxima con recuperación COMPLETA, sin acumular lactato. Aquí no se calienta, se enciende el sistema nervioso — llegar «calentado y cansado» arruina la sesión.";
}

export function warmupGuidanceForLevel(
  levelN: number,
  /**
   * Zona del bloque PRINCIPAL. Sin ella, esta función daba la misma entrada
   * para un Z2 continuo que para un 8x200 Z4 del mismo atleta — el nivel
   * calibra la COMPLEJIDAD, pero quien decide la activación es el main.
   */
  mainZone?: string | null,
): string {
  const n = Math.max(1, Math.min(10, Math.round(levelN)));
  const ceilingPct = Math.round(WARMUP_VOLUME_SHARE_CEILING * 100);
  const activation = activationForMainZone(mainZone);
  const activationNote = activation ? ` ${activation}` : "";
  const ceilingNote = `TECHO DURO: nunca superes el ${ceilingPct}% del volumen TOTAL de la sesión — calentar de MÁS también perjudica el rendimiento (Neiva et al. 2015: 1800 m de calentamiento rindió peor que 600-1200 m antes de un 100 libre); no te pases "por seguridad".`;
  if (n <= 3) {
    return `CORTO y simple (~15% del volumen): soltar fácil Z1-Z2 + un bloque de técnica suave, con una pincelada de activación (p.ej. 4x25 algo más vivos). No lo alargues ni metas material de carga.${activationNote} ${ceilingNote}`;
  }
  if (n <= 6) {
    return `COMPLETO (~15-20% del volumen), 3 fases: soltar Z1-Z2 → técnica/drills → activación ASCENDENTE (builds/progresivos por zonas intermedias) que prepare el cuerpo sin fatigarlo.${activationNote} ${ceilingNote}`;
  }
  return `COMPLETO y amplio (~20-25% del volumen), 3 fases: soltar Z1-Z2 (mezcla estilos) → técnica con material ligero → activación ASCENDENTE con varios builds/descendentes hasta Z3 y hacia la zona del main. VARÍA la forma respecto a otras sesiones.${activationNote} ${ceilingNote}`;
}

/**
 * Guía específica de la SERIE PRINCIPAL según el objetivo del catálogo. Cubre
 * dos nits P2: el objetivo de progresión debe progresar de verdad, y el de
 * mantenimiento no debe salir monótono. Devuelve null si el objetivo no aporta
 * matiz especial (la guía genérica del sistema basta).
 */
export function objectiveMainGuidance(objectiveCode: string): string | null {
  switch (objectiveCode) {
    case "desarrollo_progresion":
      return "PROGRESIÓN REAL: la serie principal debe CONSTRUIR hacia el máximo volumen/intensidad de la zona, no repetir el mismo bloque idéntico. Usa series que crecen (p.ej. 200→300→400), ritmo negativo (cada repe algo más rápida) o ascendente dentro de la serie. Que se note la progresión.";
    case "mantenimiento":
      return "VARIEDAD (mantenimiento): NO hagas la sesión monótona toda a crol. Alterna estilos (estilos/espalda/braza además de crol), combina patada y brazada, y varía el material para sostener el estímulo sin fatiga acumulada. Mantén el volumen pero cambia la forma respecto a mains recientes.";
    default:
      return null;
  }
}

/* ========================================================================== */
/* Ensamblador PURO (testeable sin LLM ni DB)                                   */
/* ========================================================================== */

/**
 * Normaliza la notación que emite el LLM antes de parsear: arregla fragilidades
 * de formato que harían RECHAZAR un segmento sin cambiar su significado. El
 * cuello de botella de calidad #1 (A/B entrenador-juez) era esta fragilidad, no
 * el modelo: gpt-5 emitía variantes válidas para un humano que el parser
 * determinista no tragaba (p.ej. `C/` en mayúscula, espacios sobrantes).
 *
 * Qué normaliza (SIN alterar el significado):
 * - Comilla de segundos escapada (`r=20\"`) → `r=20"`.
 * - Comillas tipográficas unicode (`’ ′ ” ″`) → rectas (`' "`).
 * - Send-off `C/` mayúscula → `c/` (canónico; el parser ya acepta ambas, pero
 *   dejamos una sola forma para firmas/anti-repetición estables).
 * - Espacios sobrantes alrededor de la zona `Z\d`, de `c/`, de `r=`/`R=`, del
 *   separador de reps `x`, y dentro de los paréntesis `( … )` de `Nx(A+B)`.
 *
 * Lo que NO toca (cambiaría el significado): la MAYÚSCULA de `R=` (recuperación
 * de SERIE) frente a `r=` (recuperación INTRA) — son cláusulas distintas para
 * el parser; aquí solo se ajusta el espaciado, nunca el caso de la r/R.
 */
export function normalizeNotation(text: string): string {
  return text
    .replace(/\\(["'])/g, "$1") // r=20\" → r=20"
    .replace(/[‘’′]/g, "'") // ‘ ’ ′ → '
    .replace(/[“”″]/g, '"') // " " ″ → "
    .replace(/[Cc]\s*\/\s*/g, "c/") // C / 1'10 / C/ … → c/ (send-off canónico)
    .replace(/([rR])\s*=\s*/g, "$1=") // r = 20" / R = 100 → r=/R= (sin tocar el caso)
    .replace(/\s*([+;])\s*/g, "$1") // 25 + 25 → 25+25 ; sub-series ;
    .replace(/(\d)\s*[xX×]\s*(?=[\d(])/g, "$1x") // 4 x ( / 8 X 50 → 4x( / 8x50
    .replace(/\s*\(\s*/g, "(") // 4x ( 25 → 4x(25
    .replace(/\s*\)\s*/g, ")") // 25 ) Z1 → 25)Z1
    .replace(/(\d)\s+(p?z\s*[1-8])\b/gi, "$1$2") // 100 Z3 / 50 PZ6 → 100Z3 (zona pegada)
    .replace(/(z\s*[1-8])\s+(?=c\/)/gi, "$1 ") // colapsa espacios múltiples antes de c/
    // NATACIÓN: los DESCANSOS y send-offs van en MÚLTIPLOS DE 5 s (reloj de
    // pileta; un coach jamás escribe r=12"). Redondea r=/R= en segundos y los
    // send-offs c/M'SS al múltiplo de 5 más cercano (mínimo 5"). NO toca
    // R=100Z1 (recuperación por DISTANCIA, sin comilla → no casa la regex).
    // La rejilla de la SALIDA es la suya medida (`GRANO_DE_SALIDA_S`: sus 820
    // `c/` de nado, el 100% múltiplo de 5"), no un 5 escrito aquí.
    .replace(/([rR]=)(\d+)"/g, (_m, p, n) => `${p}${Math.max(5, Math.round(Number(n) / 5) * 5)}"`)
    .replace(/(c\/)(\d+)'(\d{1,2})/g, (_m, p, mm, ss) => {
      const g = GRANO_DE_SALIDA_S;
      const total = Math.max(g, Math.round((Number(mm) * 60 + Number(ss)) / g) * g);
      return `${p}${Math.floor(total / 60)}'${String(total % 60).padStart(2, "0")}`;
    })
    .replace(/\s{2,}/g, " ") // espacios duplicados restantes
    .trim();
}

/**
 * REPARA notación que el parser rechaza, SIN cambiar el entrenamiento. Cubre los
 * dos fallos más comunes del LLM (A/B entrenador-juez, eje 2 natación) que hacían
 * DESCARTAR el segmento entero (incl. el main → sesión sin serie principal):
 *  (a) palabras de MATERIAL/MODO/técnica dentro del `text` ("4x50Z2 tabla r=20"",
 *      "4x50Z2 pull_buoy c/1'05") — no son notación; se quitan del texto (el
 *      material real ya viaja en el campo estructurado `equipment` del segmento).
 *  (b) sub-series CONCATENADAS sin `+` ("R=100Z1 2x300Z4", "r=20" 4x50Z3") — se
 *      inserta el `+` que separa una serie de la siguiente.
 * SOLO se usa como FALLBACK cuando el parse normal falla (cero riesgo para la
 * notación que ya parsea): un segmento que ya entra no pasa por aquí.
 */
const NON_NOTATION_WORDS =
  /\b(pull[_\s-]?buoy|pullbuoy|tabla|kickboard|palas|paddles|aletas|fins|snorkel|tempo[_\s-]?trainer|bandas?|bands|nado|swim|pull|kick|patada|drill|tecnica|técnica|scull|catch[_\s-]?up|progresivos?|descendentes?|negativos?)\b/gi;

function repairNotation(text: string): string {
  return text
    .replace(NON_NOTATION_WORDS, " ") // (a) fuera palabras que no son notación
    // (b) `+` entre serie completa (fin en R=/rest/send-off/distancia) y la
    //     siguiente (Nx…). El orden importa: R= primero (deja `+` que bloquea el
    //     lookahead de la regla de distancia, evitando doble inserción).
    .replace(/([Rr]=\d+\s*[Zz][1-8])\s+(?=\d+\s*[xX])/g, "$1 + ")
    .replace(/(["”″])\s+(?=\d+\s*[xX])/g, "$1 + ")
    .replace(/(c\/\s*[\d'"′″]+)\s+(?=\d+\s*[xX])/gi, "$1 + ")
    .replace(/(\d\s*[Zz][1-8])\s+(?=\d+\s*[xX])/g, "$1 + ") // "400Z1 4x50Z2" → "400Z1 + 4x50Z2"
    .replace(/\s{2,}/g, " ")
    .trim();
}

/**
 * Detecta la cola rota `Zn r=R` / `Zn R=R` tras un grupo `Nx(A+B[+...])`: zona
 * del grupo y descanso COMPARTIENDO la cola tras el paréntesis. Solo dispara
 * cuando el contenido de los paréntesis es una suma de NÚMEROS DESNUDOS (sin
 * zona/r=/paréntesis propios) — la firma exacta del bug (ver
 * `repairBrokenGroupNotation`, debajo). No asume que `normalizeNotation` ya
 * corrió: tolera espacios sueltos alrededor de x/paréntesis/zona/r=/=.
 */
const BROKEN_GROUP_TAIL_RE =
  /(\d+)\s*[xX]\s*\(\s*(\d+(?:\s*\+\s*\d+)+)\s*\)\s*([Zz][1-8])\s*([rR])\s*=\s*([^\s+;()]+)/g;

/**
 * REPARA el patrón de set ROTO mal formado que emite el LLM: `Nx(A+B[+C...])Zn
 * r=R` (o `R=R`) — zona del grupo y descanso COMPARTIENDO la cola tras el
 * paréntesis. Bug real (P0 `segmento_no_parseable`, confirmado en 3/5
 * sesiones de nado juzgadas por la misma causa: `4x(25+25)Z2 r=10"`,
 * `4x(25+25)Z5 r=20"`, `4x(25+25)Z2 r=15"`) que aparece en los bloques que el
 * LLM redacta LIBRE (calentamiento/técnica/pre-serie) — el "main" no lo sufre
 * porque `main-patterns.ts` lo CONSTRUYE ya en forma segura.
 *
 * Por qué rompe (mismo gotcha ya documentado en la cabecera de
 * `main-patterns.ts`, aquí generalizado a CUALQUIER segmento, no solo el
 * main): `parser.ts::parseSegment` solo propaga la zona del grupo a sus hojas
 * cuando la cola tras el paréntesis es EXCLUSIVAMENTE la zona (`bareZoneM`,
 * anclado con `^...$`). `extractSendOff` desnuda un `c/…` de esa cola ANTES
 * de ese chequeo (por eso `Nx(A+B)Zn c/T` SÍ parsea limpio), pero NO desnuda
 * `r=…`/`R=…` — así que "Zn r=R" nunca es `bareZoneM`: el grupo se queda SIN
 * zona, y lo que sobra de la cola tras extraer el r=/R= (la zona sola, "Z2")
 * no es un leaf válido → degrada a `status:"partial"` (y si el fallback
 * tampoco la recupera, el segmento entero se descarta como no parseable).
 *
 * Semántica asumida (validada con el coach): `4x(25+25)Z2 r=10"` = 4 RONDAS
 * de (25+25) en Z2 con 10" de descanso ENTRE RONDAS — el r=/R= de la cola
 * rota es descanso DE RONDA (recuperación de serie), el mismo rol que el
 * `R=` de cola que ya emite `buildBrokenSet`; nunca una micro-pausa
 * intra-bloque (esa NO estaba en el texto original — ver INNER debajo).
 *
 * Reescritura a la forma SEGURA (misma forma que `buildBrokenSet`: zona
 * pegada a CADA tramo, cola solo para `R=`):
 *   `Nx(A+B[+C...])Zn [rR]=VALOR`
 *   → `Nx(AZn r=INNER"+BZn r=INNER"+...+ÚLTIMOZn)R=VALOR`
 * - VALOR (el r=/R= original) se preserva TAL CUAL y pasa a ser el `R=`
 *   (mayúscula, cola): el dato del coach nunca se pierde ni se reinventa.
 * - INNER (micro-descanso DENTRO de cada tramo) NO estaba en el texto
 *   original — por eso rompía. Se sintetiza reutilizando
 *   `restSecondsForRep(primerTramoM, zona)` — LA MISMA función que usa
 *   `buildBrokenSet` para su propio `innerRest` (ver `main-patterns.ts`) —
 *   así el valor sintetizado es "de coach" (escala con zona/distancia,
 *   redondeado a múltiplo de 5 s) en vez de un número inventado a mano. Para
 *   los tramos de 25-50 m típicos del LLM esto da 8-20 s. Se usa SIEMPRE el
 *   PRIMER tramo (orden tal cual lo escribió el LLM) como referencia de
 *   distancia — elección simple y determinista; para los 3 casos reales del
 *   bug (simétricos, "25+25") es irrelevante cuál tramo se use.
 *
 * Solo dispara sobre la firma EXACTA del bug (paréntesis = suma de números
 * desnudos, sin zona/r=/anidado propios): un grupo que YA trae zona por
 * tramo, o paréntesis anidados, se deja intacto (no es este patrón) — y es
 * un no-op para cualquier texto que no matchee. Seguro de aplicar SIEMPRE
 * (no solo como fallback tras un fallo de parseo): no existe una notación
 * "que ya funcionaba" con esta firma exacta — "Zn r=R" en la cola de un
 * grupo rompe HOY con certeza (ver arriba), así que reescribirla nunca
 * cambia un resultado que antes fuera válido.
 */
export function repairBrokenGroupNotation(text: string): string {
  return text.replace(
    BROKEN_GROUP_TAIL_RE,
    (_match: string, reps: string, sumBody: string, zoneRaw: string, _rOrR: string, tailValue: string) => {
      const zone = `Z${zoneRaw.slice(-1)}`;
      const legs = sumBody.split("+").map((leg) => leg.trim());
      const innerRestS = restSecondsForRep(Number(legs[0]), zone);
      const legsText = legs
        .map((leg, i) => (i < legs.length - 1 ? `${leg}${zone} r=${innerRestS}"` : `${leg}${zone}`))
        .join("+");
      return `${reps}x(${legsText})R=${tailValue}`;
    },
  );
}

/** Camina el árbol e inyecta stroke/mode/equipment en los `interval` hoja. */
function injectSwimMeta(
  steps: Step[],
  meta: { stroke?: SwimStroke; mode?: string; equipment?: SwimEquipment[] },
): void {
  for (const step of steps) {
    if (step.type === "repeat" && step.children) {
      injectSwimMeta(step.children, meta);
    } else if (step.type === "interval") {
      if (meta.stroke && step.stroke === undefined) step.stroke = meta.stroke;
      if (meta.mode && step.mode === undefined) {
        step.mode = meta.mode as Step["mode"];
      }
      if (meta.equipment && meta.equipment.length > 0 && step.equipment === undefined) {
        step.equipment = meta.equipment;
      }
    }
  }
}

/** Suma de distancia (m) cuyos `interval` están en `zoneCode`. */
function zoneVolume(structure: WorkoutStructure, zoneCode: string): number {
  let total = 0;
  const visit = (steps: Step[], mult: number) => {
    for (const step of steps) {
      if (step.type === "repeat" && step.children) {
        visit(step.children, mult * (step.reps ?? 1));
      } else if (step.type === "interval" && step.distance_m) {
        if (step.target?.zone === zoneCode) total += step.distance_m * mult;
      }
    }
  };
  visit(structure.steps, 1);
  return total;
}

/** Firma normalizada del/los segmentos main (anti-repetición). */
export function mainSignature(segments: SwimSegmentMeta[]): string {
  return segments
    .filter((s) => s.role === "main")
    .map((s) => segmentSignature(s))
    .join("+");
}

/**
 * Firma de un segmento: notación normalizada | estilo | modo | forma. La
 * `forma=<id>` (solo en el main construido) es lo que deja EVITAR la misma
 * forma en la siguiente petición aunque cambien los metros
 * (`avoidFromSignatures` en `main-patterns.ts`).
 */
function segmentSignature(s: SwimSegmentMeta): string {
  return [s.text.replace(/\s+/g, "").toLowerCase(), s.stroke ?? "", s.mode ?? "", s.main_form ? `forma=${s.main_form}` : ""]
    .filter(Boolean)
    .join("|");
}

export interface AssembledSwim {
  structure: WorkoutStructure;
  warnings: string[];
  /**
   * Segmentos que el ensamblador ACEPTÓ (notación parseada y volcada en la
   * estructura). NO incluye los que generaron warning (no parseables) ni los
   * descartados por rol. Es la fuente de verdad de lo que se pinta en la card:
   * así el coach nunca ve trabajo que no está en la estructura real.
   */
  accepted: SwimSegmentMeta[];
  /**
   * Los pasos de PRIMER NIVEL que vienen del segmento `main` (las mismas
   * referencias que hay en `structure.steps`). Vuelta 2 del bucle de swim-pro
   * (30-oct-2026): la principal se localiza por lo que ES, no por «lo que toca
   * su zona» — en un día de Z1 el calentamiento también es Z1 y la principal
   * salía al 100 % de la sesión (S03), y en Z2 un «100 Z2» de calentamiento
   * contaba como principal (S10, 77 %).
   */
  mainSteps: Step[];
}

/** Normaliza un segmento crudo del LLM (null→undefined) a `SwimSegmentMeta`. */
function toSegmentMeta(seg: SwimAssembleInput["segments"][number]): SwimSegmentMeta {
  return {
    role: seg.role,
    text: seg.text.trim(),
    stroke: seg.stroke ?? undefined,
    mode: seg.mode ?? undefined,
    equipment: seg.equipment ?? undefined,
    note: seg.note ?? undefined,
    ...(seg.main_form ? { main_form: seg.main_form } : {}),
  };
}

/**
 * ¿La estructura contiene algún `interval` HOJA con `distance_m <= 10`? Es el
 * marcador de colapso basura del parser (una palabra suelta sin notación
 * numérica real, p.ej. "crol" a secas, cae a un placeholder de 1 m — ver
 * `parser.ts`) o un residuo de parseo mal interpretado (p.ej. un "5" que el
 * LLM quiso decir como nota y el parser lee como 5 metros). Ni 1 m ni 10 m son
 * una distancia nadable real (el mínimo es 25 m de piscina): tratamos el
 * segmento entero como NO parseable en vez de ensamblar/pintar basura.
 */
function hasDegenerateInterval(steps: Step[]): boolean {
  for (const step of steps) {
    if (step.type === "repeat" && step.children) {
      if (hasDegenerateInterval(step.children)) return true;
    } else if (step.type === "interval" && step.distance_m !== undefined && step.distance_m <= 10) {
      return true;
    }
  }
  return false;
}

/**
 * Convierte la salida del LLM en una `WorkoutStructure` válida: parsea la
 * notación de cada segmento, le inyecta los metadatos de natación y concatena
 * los pasos. Devuelve avisos por segmentos que no parsean (no bloquea) y la
 * lista de segmentos ACEPTADOS (los que entraron en la estructura).
 */
export function assembleSwimStructure(out: SwimAssembleInput): AssembledSwim {
  const steps: Step[] = [];
  const warnings: string[] = [];
  const accepted: SwimSegmentMeta[] = [];
  const mainSteps: Step[] = [];
  const poolLen = out.pool_length_m;
  const piscina = poolLen === 50 ? 50 : 25;

  const parsedOk = (x: ReturnType<typeof parseWorkoutDescription>) =>
    x.status === "parsed" &&
    !!x.structure &&
    isValidStructure(x.structure) &&
    x.structure.steps.length > 0 &&
    !hasDegenerateInterval(x.structure.steps);

  for (const seg of out.segments) {
    // Exigimos parseo COMPLETO: la notación debe ser numérica limpia.
    // "partial"/"unparsed" colapsa a un paso basura (distance_m:1 + note); un
    // "parsed" con algún interval degenerado (<=10 m) se trata igual de mal
    // (hasDegenerateInterval, arriba). roundSwimDistancesToPool ANTES de
    // parsear: TODA sesión/bloque de nado debe tener distancias nadables
    // (múltiplo de la piscina del coach), no solo la escalera de peldaños.
    // repairBrokenGroupNotation ANTES de normalizar: arregla el Nx(A+B)Zn
    // r=R roto (zona+descanso compartiendo cola, ver su cabecera) — se aplica
    // a TODOS los roles, no solo al main (P0 confirmado en calentamiento/
    // técnica/pre-serie generados libres por el LLM). No-op si no matchea.
    let r = parseWorkoutDescription(
      roundSwimDistancesToPool(normalizeNotation(repairBrokenGroupNotation(seg.text)), poolLen),
      "natacion",
    );
    if (!parsedOk(r)) {
      // FALLBACK: repara los dos fallos comunes del LLM (material inline, sub-series
      // sin `+`) y reintenta. Solo aquí (el que ya parseó no se toca).
      const repaired = parseWorkoutDescription(
        roundSwimDistancesToPool(normalizeNotation(repairNotation(repairBrokenGroupNotation(seg.text))), poolLen),
        "natacion",
      );
      if (parsedOk(repaired)) r = repaired;
    }
    if (!parsedOk(r) || !r.structure) {
      warnings.push(`Parte "${seg.role}" no parseable: "${seg.text}" (revisa la notación).`);
      continue;
    }
    // PISCINA DE 50 (17-oct): TODA distancia del segmento —calentamiento,
    // técnica, principal, vuelta a la calma— de 50 en 50. El texto solo se
    // redondea si lleva zona (`roundSwimDistancesToPool`); esto cierra el resto.
    const segSteps = alinearEstructuraAPiscina(r.structure.steps, piscina).steps;
    injectSwimMeta(segSteps, {
      stroke: seg.stroke ?? undefined,
      mode: seg.mode ?? undefined,
      equipment: seg.equipment ?? undefined,
    });
    // Adjunta el detalle técnico libre al primer paso del segmento.
    if (seg.note) {
      const first = segSteps[0];
      first.note = first.note ? `${first.note} · ${seg.note}` : seg.note;
    }
    steps.push(...segSteps);
    if (seg.role === "main" && mainSteps.length === 0) mainSteps.push(...segSteps);
    accepted.push(toSegmentMeta(seg));
  }

  const structure: WorkoutStructure = {
    version: 1,
    steps,
    pool_length_m: out.pool_length_m,
  };
  return { structure, warnings, accepted, mainSteps };
}

/* ========================================================================== */
/* Variación por foco: preserva el MAIN, reescribe el trabajo alrededor         */
/* ========================================================================== */

/** Zona dominante (la que acumula más distancia) de una estructura. */
export function dominantZone(structure: WorkoutStructure): string | null {
  const byZone = new Map<string, number>();
  const visit = (steps: Step[], mult: number) => {
    for (const step of steps) {
      if (step.type === "repeat" && step.children) {
        visit(step.children, mult * (step.reps ?? 1));
      } else if (step.type === "interval" && step.distance_m && step.target?.zone) {
        byZone.set(step.target.zone, (byZone.get(step.target.zone) ?? 0) + step.distance_m * mult);
      }
    }
  };
  visit(structure.steps, 1);
  let best: string | null = null;
  let bestVol = 0;
  for (const [z, v] of byZone) {
    if (v > bestVol) {
      bestVol = v;
      best = z;
    }
  }
  return best;
}

/** Distancia total (m) de una estructura (incluye descansos con distancia). */
function totalDistance(structure: WorkoutStructure): number {
  return summarizeWorkload(structure).total_distance_m;
}

export interface AssembledSwimVariation {
  structure: WorkoutStructure;
  warnings: string[];
  preserved_main: { zone: string | null; volume_m: number };
  /**
   * Segmentos correctivos ACEPTADOS (parseados y volcados alrededor del main).
   * NO incluye los mains generados (los ignora el base) ni los no parseables.
   */
  accepted: SwimSegmentMeta[];
}

/**
 * Ensambla una variación: los segmentos generados son el trabajo CORRECTIVO
 * alrededor; el MAIN del entreno base se inserta verbatim (sin re-parsear) para
 * preservar su zona y volumen exactos. Orden: pre (warmup/drill/preset) → MAIN
 * base → correctivo (pull/kick) → cooldown.
 */
export function assembleSwimVariation(
  out: SwimAssembleInput,
  baseMain: WorkoutStructure,
): AssembledSwimVariation {
  const warnings: string[] = [];
  const accepted: SwimSegmentMeta[] = [];
  const PRE: SwimSegmentRole[] = ["warmup", "drill", "preset"];
  const POST_BEFORE_COOLDOWN: SwimSegmentRole[] = ["pull", "kick"];

  const preSteps: Step[] = [];
  const correctiveSteps: Step[] = [];
  const cooldownSteps: Step[] = [];

  for (const seg of out.segments) {
    if (seg.role === "main") {
      // El main lo aporta el entreno base; ignoramos cualquier main generado.
      continue;
    }
    // roundSwimDistancesToPool ANTES de parsear (misma dureza que assembleSwimStructure):
    // el trabajo correctivo también debe tener distancias nadables.
    // repairBrokenGroupNotation ANTES de normalizar: mismo Nx(A+B)Zn r=R roto
    // que puede emitir el LLM en el trabajo correctivo (warmup/drill/preset/
    // pull/kick/cooldown) — ver cabecera de la función. No-op si no matchea.
    const r = parseWorkoutDescription(
      roundSwimDistancesToPool(normalizeNotation(repairBrokenGroupNotation(seg.text)), out.pool_length_m),
      "natacion",
    );
    if (r.status !== "parsed" || !r.structure || !isValidStructure(r.structure) || r.structure.steps.length === 0) {
      warnings.push(`Parte "${seg.role}" no parseable: "${seg.text}" (revisa la notación).`);
      continue;
    }
    const segSteps = alinearEstructuraAPiscina(r.structure.steps, out.pool_length_m === 50 ? 50 : 25).steps;
    injectSwimMeta(segSteps, {
      stroke: seg.stroke ?? undefined,
      mode: seg.mode ?? undefined,
      equipment: seg.equipment ?? undefined,
    });
    if (seg.note) {
      const first = segSteps[0];
      first.note = first.note ? `${first.note} · ${seg.note}` : seg.note;
    }
    if (PRE.includes(seg.role)) preSteps.push(...segSteps);
    else if (seg.role === "cooldown") cooldownSteps.push(...segSteps);
    else if (POST_BEFORE_COOLDOWN.includes(seg.role)) correctiveSteps.push(...segSteps);
    else preSteps.push(...segSteps);
    accepted.push(toSegmentMeta(seg));
  }

  const baseZone = dominantZone(baseMain);
  // Si la base no tiene zonas parseables (texto libre), medimos por distancia
  // total para no reportar volumen 0 (el main se inserta verbatim igualmente).
  const baseVol = baseZone ? zoneVolume(baseMain, baseZone) : totalDistance(baseMain);

  const structure: WorkoutStructure = {
    version: 1,
    steps: [...preSteps, ...baseMain.steps, ...correctiveSteps, ...cooldownSteps],
    pool_length_m: out.pool_length_m,
  };

  // Verificación de identidad: el main del base debe seguir intacto.
  if (baseZone && zoneVolume(structure, baseZone) < baseVol) {
    warnings.push(`El volumen del main (${baseZone}) no se preservó como se esperaba.`);
  }

  return {
    structure,
    warnings,
    preserved_main: { zone: baseZone, volume_m: baseVol },
    accepted,
  };
}

/* ========================================================================== */
/* Tope de CONTINUO en Z4+ (el umbral se entrena FRACCIONADO, doctrina §4)      */
/* ========================================================================== */

/**
 * El tope de tramo continuo de nado en una zona Z4+, en metros: el de la ley
 * dura (`continuousCapFor`, `tope-continuo.ts`: Z4 800 · Z5 400 · Z6-Z7 100 ·
 * Z8 75), nunca una cifra propia. Un rango se juzga por su extremo alto, como
 * `isHighIntensityZone`. `null` en Z1-Z3: aquí no se trocea lo suave. Hasta el
 * 16-oct este generador usaba 800 para TODA zona Z4+.
 */
export function topeContinuoDeNado(zone: string | null | undefined): number | null {
  if (!isHighIntensityZone(zone)) return null;
  return continuousCapFor("natacion", `Z${zoneNumber(zone)}`, "m")?.cap ?? null;
}

/**
 * Descanso (s) para un tramo fraccionado de umbral, según su distancia (m).
 * Punto medio de los rangos de docs/metodologias/umbral-natacion-z4.md §4:
 * 400→25-35"→30" · 300→20-30"(interpolado)→25" · 200→15-25"→20".
 */
function restForFragment(perRepM: number): number {
  if (perRepM >= 400) return 30;
  if (perRepM >= 300) return 25;
  return 20;
}

/**
 * Reparte una distancia CONTINUA (m) en repeticiones nadables de 200-400 m (el
 * rango de §4) — o, si el tope de la zona es menor (`cap`: Z6 100), de su tope
 * —, preservando el volumen total con la mayor fidelidad posible. Prioriza un
 * divisor EXACTO (p.ej. 1600 → 4x400); si no existe, aproxima al tramo más
 * largo y reajusta reps hasta caer dentro del rango, redondeando cada tramo al
 * múltiplo de piscina.
 */
function fractionContinuousDistance(
  distanceM: number,
  poolLen: number,
  cap: number,
): { reps: number; perRepM: number; restS: number } {
  const unit = poolLen === 50 ? 50 : 25;
  const max = Math.max(unit, Math.floor(Math.min(400, cap) / unit) * unit);
  const min = Math.min(200, max);
  for (const perRep of [400, 300, 200, 100, 75, 50]) {
    if (perRep > max || perRep < min || perRep % unit !== 0) continue;
    if (distanceM % perRep === 0) {
      const reps = distanceM / perRep;
      if (reps >= 2) return { reps, perRepM: perRep, restS: restForFragment(perRep) };
    }
  }
  // Sin divisor exacto: aproxima al tramo más largo y reajusta a la piscina.
  let reps = Math.max(2, Math.round(distanceM / max));
  let perRepM = Math.max(unit, Math.round(distanceM / reps / unit) * unit);
  while (perRepM > max && reps < 40) {
    reps += 1;
    perRepM = Math.max(unit, Math.round(distanceM / reps / unit) * unit);
  }
  while (perRepM < min && reps > 2) {
    reps -= 1;
    perRepM = Math.max(unit, Math.round(distanceM / reps / unit) * unit);
  }
  return { reps, perRepM: Math.min(perRepM, max), restS: restForFragment(Math.min(perRepM, max)) };
}

/**
 * Tope DURO de continuo en zona de umbral+ (Z4 o superior): un `interval` HOJA
 * que representa un tramo CONTINUO — no está dentro de un `repeat` con
 * reps>1; un `repeat` con reps<=1 (p.ej. lo que genera parsear "1x1600Z4") NO
 * fracciona nada, sigue siendo un tirón único — por encima del tope de su zona
 * (`topeContinuoDeNado`: 800 en Z4, 400 en Z5, 100 en Z6) se
 * REESCRIBE como un `repeat` fraccionado en tramos nadables de 200-400 m (con
 * descanso según distancia). El coach validó que un continuo de Z4 >800 m es
 * demasiado (docs/metodologias/umbral-natacion-z4.md §4; Nikitakis 2019: el
 * fraccionado mantiene el lactato en estado estable ≈MLSS, el continuo largo
 * acumula más y ~30-40% no completa 30 min). NO toca reps YA dentro de un
 * repeat con reps>1 (2x800 está bien, ya fraccionado) ni zonas suaves (un
 * continuo Z1-Z3 se deja intacto).
 */
export function capContinuousUmbral(
  structure: WorkoutStructure,
  poolLen = 25,
): { structure: WorkoutStructure; warnings: string[] } {
  const warnings: string[] = [];

  // Devuelve los steps reescritos + si hubo ALGÚN cambio dentro. Solo tocamos
  // (y aplanamos) un `repeat` con reps<=1 cuando de verdad envolvía un
  // continuo que hubo que fraccionar; si no, se devuelve intacto (misma
  // referencia) — así una rama sin problema NUNCA cambia de forma.
  const rewrite = (steps: Step[], insideRepeat: boolean): { steps: Step[]; changed: boolean } => {
    let changed = false;
    const out: Step[] = [];
    for (const step of steps) {
      if (step.type === "repeat" && step.children) {
        // reps<=1 (p.ej. "1x1600Z4") NO fracciona nada: sigue siendo un tirón
        // único, así que es TRANSPARENTE para esta regla (se mira a través).
        const transparent = !insideRepeat && (step.reps === undefined || step.reps <= 1);
        const inner = rewrite(step.children, transparent ? false : true);
        if (!inner.changed) {
          out.push(step);
          continue;
        }
        changed = true;
        // Si era transparente, aplana en vez de anidar (evita un "1x(4x400…)"
        // redundante: el resultado queda como "4x400Z4 r=30\"" limpio).
        if (transparent) out.push(...inner.steps);
        else out.push({ ...step, children: inner.steps });
        continue;
      }
      const tope = step.type === "interval" ? topeContinuoDeNado(step.target?.zone) : null;
      if (
        !insideRepeat &&
        step.type === "interval" &&
        typeof step.distance_m === "number" &&
        tope != null &&
        step.distance_m > tope
      ) {
        const { reps, perRepM, restS } = fractionContinuousDistance(step.distance_m, poolLen, tope);
        const { distance_m: _drop, send_off_s: _dropSendOff, ...leafRest } = step;
        warnings.push(
          `Continuo de ${step.distance_m} m en ${step.target?.zone} fraccionado a ${reps}x${perRepM}m r=${restS}" ` +
            `(el umbral se entrena fraccionado; no se genera un tirón >${tope} m).`,
        );
        out.push({
          type: "repeat",
          reps,
          children: [
            { ...leafRest, type: "interval", distance_m: perRepM },
            { type: "rest", duration_s: restS },
          ],
        });
        changed = true;
        continue;
      }
      out.push(step);
    }
    return { steps: out, changed };
  };

  const result = rewrite(structure.steps, false);
  return {
    structure: result.changed ? { ...structure, steps: result.steps } : structure,
    warnings,
  };
}

/* ========================================================================== */
/* Imponer volumen-en-rango y piso de calentamiento (post-ensamblado, IGUAL    */
/* que `capContinuousUmbral`: guardas deterministas, no sugerencias de prompt) */
/* ========================================================================== */

/**
 * Redondea UNA distancia (m) al múltiplo de piscina más cercano — REUSA
 * `roundSwimDistancesToPool` en vez de duplicar su aritmética: sintetiza el
 * token mínimo que esa función reconoce (`"{d}Z1"`; la zona es irrelevante
 * para su regex de redondeo, solo hace falta UNA zona `Z1-8` detrás del
 * número) y lee el número redondeado de vuelta. Mismo suelo de 1 unidad de
 * piscina que la función que envuelve.
 */
function roundDistanceToPool(distanceM: number, poolLen: number): number {
  const token = roundSwimDistancesToPool(`${Math.max(0, Math.round(distanceM))}Z1`, poolLen);
  const match = /^(\d+)/.exec(token);
  return match ? Number(match[1]) : Math.round(distanceM);
}

/**
 * Volumen (m) previo a la primera aparición de `zone` en la estructura —
 * MISMO criterio/denominador que `leadingWarmupVolume` de
 * `lib/ai/swim/expert-checks.ts` (F1b §1.1/§1.4: calentamiento = soltar +
 * técnica + priming combinados, "mismo denominador que warmupGuidanceForLevel"
 * según el encargo): solo cuentan los `interval` (los `rest` son invisibles a
 * este recorrido — ni suman ni interrumpen la cuenta), hasta el primer
 * `interval` cuya `target.zone === zone`. NO se puede importar esa función
 * aquí (dependencia circular: `expert-checks.ts` YA importa de este fichero,
 * ver su cabecera) — se replica, documentado, para que ambas copias no
 * diverjan si una cambia.
 */
function volumeBeforeZone(structure: WorkoutStructure, zone: string): number {
  const leaves: Array<{ zone: string | null; dist: number }> = [];
  const visit = (steps: Step[], mult: number) => {
    for (const s of steps) {
      if (s.type === "repeat" && s.children) visit(s.children, mult * (s.reps ?? 1));
      else if (s.type === "interval" && s.distance_m) {
        leaves.push({ zone: s.target?.zone ?? null, dist: s.distance_m * mult });
      }
    }
  };
  visit(structure.steps, 1);
  let vol = 0;
  for (const leaf of leaves) {
    if (leaf.zone === zone) break;
    vol += leaf.dist;
  }
  return vol;
}

/** ¿`step` (o algún descendiente) toca `zone`? Mismo criterio que `stepTouchesZone` de `lib/ai/swim/session-quality-rubric.ts` (no importable aquí por la misma razón de capas). */
function stepTouchesZone(step: Step, zone: string): boolean {
  if (step.type === "interval") return step.target?.zone === zone;
  if (step.type === "repeat" && step.children) return step.children.some((c) => stepTouchesZone(c, zone));
  return false;
}

// Re-exportado para compatibilidad: esta fórmula (±20% sobre
// `defaultVolumeForLevel`) vivía duplicada aquí y en `expert-checks.ts`
// (`volumeRangeForLevel`) porque ese fichero ya importa de este y no se podía
// cerrar el ciclo en el otro sentido. Ahora vive UNA sola vez en
// `session-validity.ts` (módulo hoja, sin dependencias); ambos ficheros
// re-exportan bajo su nombre histórico para no romper tests/importadores.
export { sessionVolumeRangeForLevel } from "@/lib/ai/swim/session-validity";

/**
 * PISO de calentamiento (encargo §2; doctrina Z4 §5 + F1b §1.1). Si el
 * calentamiento (todo lo previo a la primera aparición de `mainZone` — soltar
 * + técnica + priming combinados, MISMO denominador que
 * `warmupGuidanceForLevel`/`leadingWarmupVolume`) queda por debajo de
 * `WARMUP_VOLUME_FLOOR_M`, se EXTIENDE con el volumen suave (Z1) MÍNIMO
 * necesario para tocar el piso —nunca de más— insertado justo antes del
 * primer paso que toca `mainZone`. Nunca reescribe lo ya generado, solo añade
 * (no rompe estructura ni formas: el resto de la sesión queda intacto).
 *
 * Sobre "respeta el techo del 25%" (`WARMUP_VOLUME_SHARE_CEILING`): el techo
 * es una PROPORCIÓN del volumen total, mientras que el piso es un metraje
 * ABSOLUTO — para niveles bajos (N1-N3, volumen típico de sesión ~1400-1900m)
 * 400 m absolutos ya rondan o superan ese 25% por sí solos, incluso en una
 * sesión perfectamente dimensionada (tensión YA presente en la doctrina entre
 * el piso absoluto de `umbral-natacion-z4.md` §5 y el techo relativo de Neiva
 * et al. 2015 — ninguno de los dos se introduce aquí, ni se resuelve aquí: es
 * un problema de las DOS constantes, no de esta función). Se "respeta" el
 * techo añadiendo SIEMPRE el mínimo estrictamente necesario para tocar el
 * piso (nunca un buffer de más): este ticket elimina `calentamiento_insuficiente`
 * (el piso), no `calentamiento_excesivo` (el techo) — no se sacrifica el
 * primero por el segundo cuando son matemáticamente incompatibles.
 */
export function enforceWarmupFloor(
  structure: WorkoutStructure,
  mainZone: string | null | undefined,
  poolLen: number,
  /** Los pasos de la principal (`AssembledSwim.mainSteps`): con ellos, el calentamiento es lo de antes de la principal. */
  principal?: ReadonlySet<Step> | null,
): { structure: WorkoutStructure; warnings: string[] } {
  const warnings: string[] = [];
  if (!mainZone) return { structure, warnings };

  const rango = rangoDeLaPrincipal(structure.steps, principal ?? null, mainZone);
  const current = rango ? metrosDeLosPasos(structure.steps.slice(0, rango.inicio)) : volumeBeforeZone(structure, mainZone);
  if (current >= WARMUP_VOLUME_FLOOR_M) return { structure, warnings };

  const missing = roundDistanceToPool(WARMUP_VOLUME_FLOOR_M - current, poolLen);
  const nextSteps = [...structure.steps];
  const idx = rango ? rango.inicio : nextSteps.findIndex((s) => stepTouchesZone(s, mainZone));
  const previo = idx > 0 ? nextSteps[idx - 1] : undefined;
  // Vuelta 2 (30-oct-2026): si lo de justo antes ya es nado suave, se ALARGA en
  // vez de poner otro igual detrás («200 Z1» + «200 Z1», S10).
  if (previo && esSuaveSuelto(previo) && !principal?.has(previo)) {
    nextSteps[idx - 1] = { ...previo, distance_m: (previo.distance_m ?? 0) + missing };
  } else {
    const extraLeg: Step = { type: "interval", distance_m: missing, target: { zone: "Z1" }, stroke: "crol" };
    if (idx === -1) nextSteps.push(extraLeg);
    else nextSteps.splice(idx, 0, extraLeg);
  }

  warnings.push(
    `Calentamiento de ${current} m por debajo del piso de ${WARMUP_VOLUME_FLOOR_M} m: extendido +${missing} m suaves (Z1) antes del main.`,
  );
  return { structure: { ...structure, steps: nextSteps }, warnings };
}

/** Metros (con repeticiones) de unos pasos. */
function metrosDeLosPasos(steps: readonly Step[]): number {
  return summarizeWorkload({ version: 1, steps: [...steps] }).total_distance_m;
}

/** ¿Un trozo suelto de nado suave (Z1-Z2 a crol, sin material, ni nota, ni salida) que se puede alargar sin cambiarle el sentido? */
function esSuaveSuelto(s: Step): boolean {
  return (
    s.type === "interval" &&
    typeof s.distance_m === "number" &&
    esSuave(s) &&
    !s.note &&
    s.send_off_s == null &&
    (s.equipment ?? []).length === 0 &&
    (s.mode ?? "nado") === "nado" &&
    (s.stroke ?? "crol") === "crol"
  );
}

/**
 * Dónde está la principal en los pasos de primer nivel ({inicio, fin}, los
 * dos incluidos): por los pasos del segmento `main` si se tienen; si no, de la
 * primera a la última pieza que toca `zone` (lo de antes de la vuelta 2). null
 * = no hay principal. PURA.
 */
export function rangoDeLaPrincipal(
  steps: readonly Step[],
  principal: ReadonlySet<Step> | null,
  zone: string,
): { inicio: number; fin: number } | null {
  const toca = principal && principal.size > 0 ? (s: Step) => principal.has(s) : (s: Step) => stepTouchesZone(s, zone);
  const inicio = steps.findIndex(toca);
  if (inicio === -1) return null;
  let fin = steps.length - 1;
  while (fin > inicio && !toca(steps[fin]!)) fin--;
  return { inicio, fin };
}

/**
 * Lleva la principal de unos pasos a los que salen de una transformación que
 * los cambia UNO A UNO (mismo número de pasos de primer nivel: el capado de
 * continuo sin aplanar, la piscina de 50, el descanso escrito). Si cambió el
 * número de pasos, null: quien llama cae al criterio de la zona. PURA.
 */
export function seguirLaPrincipal(
  antes: readonly Step[],
  despues: readonly Step[],
  principal: ReadonlySet<Step> | null,
): Set<Step> | null {
  if (!principal || antes.length !== despues.length) return null;
  const out = new Set<Step>();
  antes.forEach((s, i) => {
    if (principal.has(s)) out.add(despues[i]!);
  });
  return out.size > 0 ? out : null;
}

/**
 * ⚠️ PARÁMETRO — cuánto puede apartarse el volumen total de la sesión de los
 * metros pedidos. Procedencia: backlog del juez de la vuelta 1 del bucle de
 * swim-pro (30-oct-2026): «exigir ±7 % de metrosObjetivo» (las generadas iban
 * de −26 % a +10 %; antes solo se avisaba a ±20 %); la vuelta 2 lo aprieta a
 * ±5 % (S03: 2900 m para 2500, +16 %).
 */
export const VOLUMEN_TOLERANCIA_SOBRE_EL_OBJETIVO = 0.03;

/**
 * ⚠️ PARÁMETRO — con un EXCESO mayor que este que el marco no puede recortar,
 * la sesión se regenera con el motivo. Es la tolerancia de la vuelta 2 (±5 %):
 * la vuelta 3 (30-oct-2026, backlog P2 del juez: «a ±3 % de metrosObjetivo»,
 * S02 2400 m para 2500) aprieta el AJUSTE (que es determinista: añadir o quitar
 * suave del marco) pero no la regeneración, que cuesta una llamada más al
 * modelo y ya hay sesiones que se pasan del presupuesto de tiempo.
 */
export const EXCESO_PARA_REGENERAR = 0.05;

/**
 * ⚠️ PARÁMETRO — con un déficit mayor que este, la sesión se REGENERA (con el
 * motivo) en vez de rellenar: más relleno es Z1 sin función. Procedencia:
 * backlog del juez de la vuelta 1 («que regenere si el déficit supera el 15 %»).
 */
export const DEFICIT_PARA_REGENERAR = 0.15;

/** ⚠️ PARÁMETRO — grano del ajuste del marco: múltiplos de 50 m (backlog del juez de la vuelta 1; vale en piscina de 25 y de 50). */
export const GRANO_DEL_AJUSTE_M = 50;

/**
 * ⚠️ PARÁMETRO — por debajo de estos metros de sesión, la vuelta a la calma
 * tras Z4+ puede quedarse en 200 m. Procedencia: backlog P0 del juez de la
 * vuelta 3 del bucle (30-oct-2026): «300-400 m en Z1 (200 m como mínimo
 * absoluto solo si la sesión baja de 2000 m)».
 */
export const SESION_CORTA_PARA_LA_VUELTA_M = 2000;

/**
 * Vuelta a la calma mínima tras la principal (m): 400 tras Z6 o más, 300 tras
 * Z4-Z5 (un escalón menos si la sesión baja de `SESION_CORTA_PARA_LA_VUELTA_M`),
 * 200 en lo demás — la misma
 * cifra que el prompt (`cooldownRequirementForZone`) y el juez
 * (`expert-checks.ts`, `cdMin = 300` tras Z4+). `zone` es la zona más alta
 * que TOCA la principal (vuelta 3: una principal de Z3 con picos de Z4 también
 * pide la suya, S04).
 */
export function vueltaMinimaTras(zone: string | null | undefined, sesionM?: number | null): number {
  if (!isHighIntensityZone(zone)) return 200;
  const corta = sesionM != null && sesionM > 0 && sesionM < SESION_CORTA_PARA_LA_VUELTA_M;
  if ((zoneNumber(zone ?? null) ?? 0) >= ZONA_DE_LA_VUELTA_LARGA) return corta ? VUELTA_TRAS_ZONA_DURA_M : VUELTA_TRAS_VELOCIDAD_M;
  return corta ? 200 : VUELTA_TRAS_ZONA_DURA_M;
}

/**
 * ⚠️ PARÁMETROS — la vuelta a la calma tras Z4-Z5 (300 m) y tras Z6 o más
 * (400 m), y la zona desde la que manda la larga. Procedencia: backlog P0 del
 * juez de la vuelta 4 del bucle (30-oct-2026, S04 y S05: «200 m después de
 * Z4 + Z8»; pedía «≥ 300 m, ≥ 400 m tras Z6+»). En una sesión corta
 * (`SESION_CORTA_PARA_LA_VUELTA_M`) cada una baja un escalón (200 y 300).
 * 400 es también el techo (`VUELTA_MAXIMA_M`): tras Z6+ la vuelta es justo esa.
 *
 * El juez pedía además que la vuelta lleve «un estilo o material suave (ESP,
 * BR Z1)» y que se rechace si no: NO se aplica como regla dura. Sus vueltas
 * son «200Z1» y «200/20" 75Z1-25ESP»; rechazar cuesta otra llamada al modelo
 * (la vuelta 4 perdió 4 de 8 sesiones por el presupuesto de tiempo) y la
 * espalda suave ya la pide el prompt y la escribe el modelo (S06, S07).
 */
export const VUELTA_TRAS_ZONA_DURA_M = 300;
export const VUELTA_TRAS_VELOCIDAD_M = 400;
export const ZONA_DE_LA_VUELTA_LARGA = 6;

/**
 * ¿Es este paso de primer nivel VUELTA A LA CALMA? Nado suave (Z1-Z2) a nado y
 * sin material, en cualquier estilo (la espalda suave suelta), suelto o en
 * repeticiones. Una complementaria de pull o patada, o «2x50 PN 4 pos.», no lo
 * es (vuelta 3 del bucle: se contaba como vuelta todo lo de después de la
 * principal, S06). PURA.
 */
export function esDeVueltaALaCalma(s: Step): boolean {
  if (s.type === "rest") return true;
  if (s.type === "repeat") return (s.children ?? []).every(esDeVueltaALaCalma) && (s.children ?? []).some((c) => c.type !== "rest");
  return (
    s.type === "interval" &&
    typeof s.distance_m === "number" &&
    esSuave(s) &&
    s.target?.zone != null &&
    (s.equipment ?? []).length === 0 &&
    (s.mode ?? "nado") === "nado"
  );
}

/** Metros de la vuelta a la calma: lo de `esDeVueltaALaCalma` seguido al FINAL de los pasos, tras `desde`. PURA. */
export function metrosDeLaVueltaALaCalma(steps: readonly Step[], desde = -1): number {
  let m = 0;
  for (let i = steps.length - 1; i > desde && esDeVueltaALaCalma(steps[i]!); i--) {
    m += summarizeWorkload({ steps: [steps[i]!] } as WorkoutStructure).total_distance_m;
  }
  return m;
}

/** La zona más alta que toca una lista de pasos («Z1» si ninguna). PURA. */
function zonaMasAltaQueToca(steps: readonly Step[]): string {
  let n = 1;
  const visitar = (ss: readonly Step[]) => {
    for (const s of ss) {
      if (s.type === "repeat") visitar(s.children ?? []);
      else if (s.type === "interval") n = Math.max(n, zoneNumber(s.target?.zone ?? null) ?? 1);
    }
  };
  visitar(steps);
  return `Z${n}`;
}

/**
 * ⚠️ PARÁMETRO — la vuelta a la calma (el nado suave del final) no pasa de
 * estos metros. Procedencia: backlog P0 del juez de la vuelta 2 del bucle
 * («vuelta a la calma obligatoria de 200-400 m en Z1»; S02 acababa en
 * «650 Z1»). Lo que sobre va al calentamiento o, mejor, a una serie
 * complementaria que escribe el modelo.
 */
export const VUELTA_MAXIMA_M = 400;

function esSuave(s: Step): boolean {
  const z = zoneNumber(s.target?.zone ?? null);
  return z == null || z <= 2;
}

/**
 * EL VOLUMEN DE LA SESIÓN A LOS METROS PEDIDOS, SIN TOCAR LA PRINCIPAL (vuelta
 * 1 del bucle de swim-pro, 30-oct-2026). Sustituye al reescalado proporcional
 * de antes (`enforceVolumeRange`), que multiplicaba TODAS las distancias por el
 * mismo factor: la escalera 100-200-300 de la forma salía 75-150-200, la nota
 * seguía diciendo 100-200-300 y aparecían trozos de 175, 275 y 325 (juicio
 * S04, S08). Ahora:
 *  1. la vuelta a la calma llega a su mínimo (`vueltaMinimaTras`) y el nado
 *     suave del final no pasa de `VUELTA_MAXIMA_M` (vuelta 2);
 *  2. si el total se aparta más de `VOLUMEN_TOLERANCIA_SOBRE_EL_OBJETIVO` de
 *     `targetM`, se ajusta SOLO lo de antes de la principal (calentamiento y
 *     técnica) y lo de después (vuelta a la calma), en múltiplos de
 *     `GRANO_DEL_AJUSTE_M`: al sobrar, se recorta primero lo de después (o lo
 *     de antes si el calentamiento ya pasa de `CALENTAMIENTO_MAXIMO_DE_LA_SESION`)
 *     —trozos suaves sueltos y repeticiones de las series del marco— sin bajar
 *     del piso de calentamiento ni de la vuelta mínima; al faltar, se añade
 *     nado suave a la vuelta (hasta `VUELTA_MAXIMA_M`) y lo demás al soltar.
 * La principal es la de `principalDeEntrada` (los pasos del segmento `main`;
 * vuelta 2: en un día de Z1 todo toca Z1 y no se podía recortar nada, S03) o,
 * sin ella, lo que va de la primera a la última pieza en `mainZone`.
 * `motivo` (no null) = el ajuste no basta o el déficit supera
 * `DEFICIT_PARA_REGENERAR`: quien llama regenera con él. `principal` de la
 * salida = los pasos de la principal en la estructura NUEVA. PURA.
 */
export function ajustarAlObjetivo(
  structure: WorkoutStructure,
  targetM: number,
  mainZone: string,
  principalDeEntrada?: ReadonlySet<Step> | null,
  opciones: { equipmentAvailable?: readonly SwimEquipment[] | null } = {},
): { structure: WorkoutStructure; warnings: string[]; motivo: string | null; principal: Set<Step> | null } {
  const warnings: string[] = [];
  const total0 = summarizeWorkload(structure).total_distance_m;
  const rango0 = rangoDeLaPrincipal(structure.steps, principalDeEntrada ?? null, mainZone);
  if (targetM <= 0 || total0 <= 0 || !rango0) {
    return { structure, warnings, motivo: null, principal: principalDeEntrada ? new Set(principalDeEntrada) : null };
  }
  const working: WorkoutStructure = JSON.parse(JSON.stringify(structure));
  const steps = working.steps;
  const g = GRANO_DEL_AJUSTE_M;
  const vol = (ss: readonly Step[]) => summarizeWorkload({ ...working, steps: [...ss] }).total_distance_m;
  let f = rango0.inicio;
  let l = rango0.fin;
  const antes = () => vol(steps.slice(0, f));
  const despues = () => vol(steps.slice(l + 1));
  const total = () => summarizeWorkload(working).total_distance_m;
  const suaveDelFinal = () => {
    let m = 0;
    for (let i = steps.length - 1; i > l && esSuaveSuelto(steps[i]!); i--) m += steps[i]!.distance_m ?? 0;
    return m;
  };
  const anadirAlFinal = (m: number) => {
    const s = steps[steps.length - 1];
    if (s && steps.length - 1 > l && esSuaveSuelto(s)) s.distance_m = (s.distance_m ?? 0) + m;
    else steps.push({ type: "interval", distance_m: m, target: { zone: "Z1" }, stroke: "crol" });
  };
  const anadirAlPrincipio = (m: number) => {
    const s = steps[0];
    if (s && f > 0 && esSuaveSuelto(s)) s.distance_m = (s.distance_m ?? 0) + m;
    else {
      steps.unshift({ type: "interval", distance_m: m, target: { zone: "Z1" }, stroke: "crol" });
      f++;
      l++;
    }
  };

  // La serie complementaria aeróbica (la de `repartoParaElPrompt`), DESPUÉS
  // de la principal: adonde va lo que sobra del calentamiento y lo que falta
  // para los metros pedidos cuando la vuelta ya está en su máximo. Si ya la
  // puso, crece en repeticiones.
  let complementaria: Step | null = null;
  const anadirComplementaria = (m: number) => {
    const trozo = complementaria?.children?.[0]?.distance_m;
    if (complementaria && trozo && m % trozo === 0) {
      complementaria.reps = (complementaria.reps ?? 1) + m / trozo;
      return;
    }
    const c = serieComplementaria(m, mainZone, opciones.equipmentAvailable);
    if (!c) return anadirAlFinal(m);
    steps.splice(l + 1, 0, c);
    complementaria = c;
  };

  // 1 · La vuelta a la calma: su mínimo y su máximo. El mínimo, por la zona
  // más alta que toca la principal, y medido sobre el nado suave del FINAL
  // (vuelta 3: lo de después de la principal no es todo vuelta a la calma).
  const zonaDeLaVuelta = [mainZone, zonaMasAltaQueToca(steps.slice(f, l + 1))].sort((a, b) => (zoneNumber(b) ?? 0) - (zoneNumber(a) ?? 0))[0]!;
  const vueltaMin = vueltaMinimaTras(zonaDeLaVuelta, targetM);
  const falta = vueltaMin - metrosDeLaVueltaALaCalma(steps, l);
  if (falta > 0) {
    const m = Math.ceil(falta / g) * g;
    anadirAlFinal(m);
    warnings.push(`Vuelta a la calma por debajo de ${vueltaMin} m tras ${zonaDeLaVuelta}: +${m} m suaves (Z1).`);
  }
  const suave0 = suaveDelFinal();
  if (suave0 > VUELTA_MAXIMA_M) {
    let quitar = Math.floor((suave0 - VUELTA_MAXIMA_M) / g) * g;
    for (let i = steps.length - 1; i > l && quitar > 0 && esSuaveSuelto(steps[i]!); i--) {
      const s = steps[i]!;
      const q = Math.min(Math.max(0, Math.floor(((s.distance_m ?? 0) - 100) / g) * g), quitar);
      s.distance_m = (s.distance_m ?? 0) - q;
      quitar -= q;
    }
    const suave1 = suaveDelFinal();
    if (suave1 < suave0) warnings.push(`Vuelta a la calma de ${suave0} m: recortada a ${suave1} m (como mucho ${VUELTA_MAXIMA_M}).`);
  }

  // 2 · El total, a los metros pedidos (solo el marco).
  const tol = VOLUMEN_TOLERANCIA_SOBRE_EL_OBJETIVO * targetM;
  const t1 = total();
  let motivo: string | null = null;
  if (Math.abs(t1 - targetM) > tol) {
    if (t1 < targetM) {
      const deficit = targetM - t1;
      if (deficit / targetM > DEFICIT_PARA_REGENERAR) {
        motivo = `la sesión suma ${t1} m y son ${Math.round(targetM)}: le faltan ${Math.round(deficit)} m; dale el volumen pedido con calentamiento, técnica, una serie complementaria aeróbica y vuelta a la calma con función`;
      }
      const m = Math.round(deficit / g) * g;
      const cabeEnLaVuelta = Math.max(0, Math.floor((VUELTA_MAXIMA_M - suaveDelFinal()) / g) * g);
      const alFinal = Math.min(Math.floor(m / 2 / g) * g, cabeEnLaVuelta);
      // Delante, solo hasta el techo del calentamiento (vuelta 5: el relleno
      // delante lo llevaba al 36-38 % y eso costaba otra llamada al modelo).
      const cabeDelante = Math.max(0, Math.floor((CALENTAMIENTO_MAXIMO_DE_LA_SESION * targetM - antes()) / g) * g);
      const delante = Math.min(m - alFinal, cabeDelante);
      if (delante > 0) anadirAlPrincipio(delante);
      if (alFinal > 0) anadirAlFinal(alFinal);
      if (m - alFinal - delante > 0) anadirComplementaria(m - alFinal - delante);
    } else {
      // Recortar del marco hasta entrar en el margen: primero lo de después
      // (salvo que el calentamiento ya se pase de su peso) y, a igualdad, el
      // corte más grande que no se pase.
      for (let guard = 0; guard < 200 && total() - targetM > tol; guard++) {
        const margenAntes = antes() - WARMUP_VOLUME_FLOOR_M;
        const margenDespues = despues() - vueltaMin;
        // Lo que es vuelta a la calma no baja de su mínimo (vuelta 3: el margen
        // de lo de después ya no es solo la vuelta, también la complementaria).
        const vueltaDesde = steps.length - 1 - [...steps.slice(l + 1)].reverse().findIndex((x) => !esDeVueltaALaCalma(x));
        const margenDeLaVuelta = metrosDeLaVueltaALaCalma(steps, l) - vueltaMin;
        const sobra = total() - targetM;
        const antesPrimero = antes() / total() > CALENTAMIENTO_MAXIMO_DE_LA_SESION;
        const cortes: Array<{ quita: number; antes: boolean; hacer: () => void }> = [];
        steps.forEach((s, i) => {
          if (i >= f && i <= l) return;
          const esAntes = i < f;
          const enLaVuelta = !esAntes && (vueltaDesde > steps.length - 1 || i > vueltaDesde);
          const margen = esAntes ? margenAntes : enLaVuelta ? Math.min(margenDespues, margenDeLaVuelta) : margenDespues;
          if (s.type === "interval" && esSuave(s) && (s.distance_m ?? 0) - g >= 100 && g <= margen) {
            cortes.push({ quita: g, antes: esAntes, hacer: () => void (s.distance_m = (s.distance_m ?? 0) - g) });
          } else if (s.type === "repeat" && (s.reps ?? 1) > 2) {
            const porRep = vol(s.children ?? []);
            if (porRep > 0 && porRep <= margen) cortes.push({ quita: porRep, antes: esAntes, hacer: () => void (s.reps = (s.reps ?? 1) - 1) });
          }
        });
        const preferido = (c: { antes: boolean }) => (c.antes === antesPrimero ? 0 : 1);
        const corte = cortes.filter((c) => c.quita <= sobra + tol).sort((a, b) => preferido(a) - preferido(b) || b.quita - a.quita)[0];
        if (!corte) break;
        corte.hacer();
      }
      if (total() - targetM > EXCESO_PARA_REGENERAR * targetM) {
        motivo = `la sesión suma ${total()} m y son ${Math.round(targetM)}: sobran ${Math.round(total() - targetM)} m que no salen del calentamiento ni de la vuelta a la calma; ajusta el marco al volumen pedido`;
      }
    }
    warnings.push(`Volumen ${t1} m frente a los ${Math.round(targetM)} pedidos: ajustado a ${total()} m en el calentamiento y la vuelta a la calma (la principal no se toca).`);
  }

  // 3 · El calentamiento, como mucho `CALENTAMIENTO_MAXIMO_DE_LA_SESION` de la
  // sesión (vuelta 5, 30-oct-2026: era la regla que más reintentos disparaba
  // —4 de 6 sesiones, 35-38 %— y el reintento no lo arregló en ninguna). Se
  // recorta en lo suave suelto y en repeticiones del calentamiento, sin bajar
  // del piso, y esos metros van a la vuelta (hasta su máximo) y a la serie
  // complementaria: el total no cambia.
  const antesDelRecorte = antes();
  for (let guard = 0; guard < 200 && antes() / total() > CALENTAMIENTO_MAXIMO_DE_LA_SESION + 1e-9; guard++) {
    const exceso = antes() - CALENTAMIENTO_MAXIMO_DE_LA_SESION * total();
    const margen = antes() - WARMUP_VOLUME_FLOOR_M;
    const cortes: Array<{ quita: number; hacer: () => void }> = [];
    for (const s of steps.slice(0, f)) {
      if (s.type === "interval" && esSuave(s) && (s.distance_m ?? 0) - g >= 100 && g <= margen) {
        cortes.push({ quita: g, hacer: () => void (s.distance_m = (s.distance_m ?? 0) - g) });
      } else if (s.type === "repeat" && (s.reps ?? 1) > 2) {
        const porRep = vol(s.children ?? []);
        if (porRep > 0 && porRep <= margen) cortes.push({ quita: porRep, hacer: () => void (s.reps = (s.reps ?? 1) - 1) });
      }
    }
    // El corte más pequeño que basta; si ninguno basta, el más grande (y se sigue).
    const basta = cortes.filter((c) => c.quita >= exceso).sort((a, b) => a.quita - b.quita)[0];
    const corte = basta ?? cortes.sort((a, b) => b.quita - a.quita)[0];
    if (!corte) break;
    corte.hacer();
  }
  const quitado = antesDelRecorte - antes();
  if (quitado > 0) {
    const cabeEnLaVuelta = Math.max(0, Math.floor((VUELTA_MAXIMA_M - suaveDelFinal()) / g) * g);
    const aLaVuelta = Math.min(cabeEnLaVuelta, Math.floor(quitado / 2 / g) * g);
    if (aLaVuelta > 0) anadirAlFinal(aLaVuelta);
    if (quitado - aLaVuelta > 0) anadirComplementaria(quitado - aLaVuelta);
    warnings.push(
      `Calentamiento de ${antesDelRecorte} m (más del ${Math.round(CALENTAMIENTO_MAXIMO_DE_LA_SESION * 100)} % de la sesión): recortado a ${antes()} m; los ${quitado} m van detrás de la principal.`,
    );
  }
  return { structure: working, warnings, motivo, principal: principalDeEntrada ? new Set(steps.slice(f, l + 1)) : null };
}

/** ⚠️ PARÁMETRO — descanso de la serie complementaria aeróbica: el de un 100 en Z2 de la tabla (10-20″ en 100, «INTENSIDAD Y DESCANSO» del prompt). */
export const DESCANSO_DE_LA_COMPLEMENTARIA_S = 15;

/**
 * La SERIE COMPLEMENTARIA aeróbica que pide el reparto (`repartoParaElPrompt`)
 * cuando la pone el sistema (vuelta 5 del bucle, 30-oct-2026: en vez de otra
 * llamada al modelo): `N x 100` (o `N x 50` si los metros no van de 100 en
 * 100) en Z2 —Z1 en un día de Z1: en suave, Z1 es la sesión— con
 * `DESCANSO_DE_LA_COMPLEMENTARIA_S`, a brazada con pull si hay pull (el «pull»
 * de su reparto), si no a nado. null si no llega a 2 repeticiones (quien
 * llama lo pone en la vuelta). PURA.
 */
export function serieComplementaria(
  metros: number,
  mainZone: string,
  equipmentAvailable?: readonly SwimEquipment[] | null,
): Step | null {
  const trozo = metros % 100 === 0 ? 100 : 50;
  const reps = Math.round(metros / trozo);
  if (reps < 2) return null;
  const conPull = !equipmentAvailable || equipmentAvailable.includes("pull_buoy");
  const zona = (zoneNumber(mainZone) ?? 0) <= 1 ? "Z1" : "Z2";
  return {
    type: "repeat",
    reps,
    children: [
      {
        type: "interval",
        distance_m: trozo,
        target: { zone: zona },
        stroke: "crol",
        ...(conPull ? { mode: "brazada" as const, equipment: ["pull_buoy" as const] } : { mode: "nado" as const }),
      },
      { type: "rest", duration_s: DESCANSO_DE_LA_COMPLEMENTARIA_S },
    ],
  };
}

/**
 * UNA SOLA PRINCIPAL (vuelta 1 del bucle de swim-pro, 30-oct-2026). El modelo
 * añadía, detrás de la serie construida, más bloques en la misma zona sin
 * rótulo: 1300 m de Z6 en un N5 con «6x(50Z6+50Z1)» + «2x(6x50Z6…)» +
 * «4x75Z6…» (juicio S08), o una segunda escalera en Z3 que llevaba la
 * principal al 77 % (S04). Se queda el PRIMER segmento `main` (el que
 * sustituye `applyMainPattern`); fuera los demás `main` y, cuando la zona del
 * main es Z3 o más, todo bloque POSTERIOR que escriba esa zona o una más alta
 * (lo de después es vuelta a la calma). En un día de Z1, lo que el modelo
 * escribe por encima pasa a Z1: en suave, Z1 es la sesión (su doctrina; juicio
 * S02, «mete Z2-Z3 en un día de Z1»). Y en los demás días, lo de ANTES de la
 * principal no pasa de su zona + `PRIMING_POR_ENCIMA_DE_LA_PRINCIPAL_MAXIMO`
 * (vuelta 4). PURA.
 */
export function unaSolaPrincipal<T extends { role: SwimSegmentRole; text: string }>(
  segments: T[],
  zone: string,
): { segments: T[]; warnings: string[] } {
  const warnings: string[] = [];
  const idx = segments.findIndex((s) => s.role === "main");
  if (idx === -1) return { segments, warnings };
  const zn = zoneNumber(zone) ?? 0;
  const zonaMaxima = (t: string) => Math.max(0, ...[...t.matchAll(/Z(\d)/gi)].map((m) => Number(m[1])));
  const fuera: string[] = [];
  let out = segments.filter((s, j) => {
    if (j === idx) return true;
    const quitar = s.role === "main" || (j > idx && zn >= 3 && zonaMaxima(s.text) >= zn);
    if (quitar) fuera.push(s.text);
    return !quitar;
  });
  if (fuera.length > 0) {
    warnings.push(
      `Una sola serie principal: fuera ${fuera.length === 1 ? "el bloque" : "los bloques"} en ${zone} o más añadido${fuera.length === 1 ? "" : "s"} junto a ella (${fuera.join(" · ")}).`,
    );
  }
  if (zn === 1) {
    let cambiados = 0;
    out = out.map((s) => {
      if (!/Z[2-8]/i.test(s.text)) return s;
      cambiados++;
      return { ...s, text: s.text.replace(/Z[2-8]/gi, "Z1") };
    });
    if (cambiados > 0) {
      warnings.push(`Día de Z1: ${cambiados} bloque${cambiados === 1 ? "" : "s"} escrito${cambiados === 1 ? "" : "s"} por encima de Z1 pasa${cambiados === 1 ? "" : "n"} a Z1.`);
    }
  }
  if (zn >= 2 && zn + PRIMING_POR_ENCIMA_DE_LA_PRINCIPAL_MAXIMO < 8) {
    // Vuelta 4 (P1 del juez, S05: «8x50 prog 1-4 Z3-Z7» antes de una principal
    // de Z3): lo de ANTES de la principal no pasa de su zona + 1.
    const techo = zn + PRIMING_POR_ENCIMA_DE_LA_PRINCIPAL_MAXIMO;
    const principal = out.findIndex((s) => s.role === "main");
    let bajados = 0;
    out = out.map((s, j) => {
      if (j >= principal) return s;
      const text = s.text.replace(/Z([2-8])/gi, (m, d: string) => (Number(d) > techo ? `Z${techo}` : m));
      if (text === s.text) return s;
      bajados++;
      return { ...s, text };
    });
    if (bajados > 0) {
      warnings.push(`Antes de la principal en ${zone}, como mucho Z${techo}: ${bajados} bloque${bajados === 1 ? "" : "s"} bajado${bajados === 1 ? "" : "s"} a Z${techo}.`);
    }
  }
  return { segments: out, warnings };
}

/**
 * ⚠️ PARÁMETRO — cuántas zonas por encima de la principal puede llegar lo de
 * antes (calentamiento, activación, pre-serie). Procedencia: backlog P1 del
 * juez de la vuelta 4 del bucle (30-oct-2026, S05: un «Z3-Z7» antes de una
 * principal de Z3; pedía «el pico del priming ≤ zona de la principal + 1»).
 * El prompt ya pedía la activación «hasta Z3, acercándose a la zona del main».
 */
export const PRIMING_POR_ENCIMA_DE_LA_PRINCIPAL_MAXIMO = 1;

/**
 * El control de una principal que NO sale de una forma del catálogo (el
 * modelo no emitió `main` y su serie se quedó, o `SWIM_USE_MAIN_PATTERNS`
 * apagado): el mínimo estructural y la zona y el descanso
 * (`lib/ai/swim/main-quality.ts`). null = vale. Las formas ya lo cumplen al
 * construirse (`motivoDeLaForma`). PURA.
 */
export function motivoDeLaPrincipalEscrita(text: string, zone: string, levelN: number): string | null {
  const parsed = parseWorkoutDescription(normalizeNotation(text), "natacion");
  const steps = parsed.structure?.steps ?? [];
  if (steps.length === 0) return null;
  const sinDescanso = conElDescansoEscrito(steps).puestos;
  const condiciones = condicionesDeLaSerie(steps, zone);
  return (
    motivoDelMinimo(condiciones, zone) ??
    // Vuelta 4: en Z3-Z5 no vale el mismo trozo repetido, y la zona media es la pedida ±1.
    motivoDeLaProgresion(condiciones, zone) ??
    motivoDeLaZonaMedia(steps, zone) ??
    motivoDeZonaYDescanso(steps, zone, { dosisM: mainVolumeForLevel(levelN, zone), nivel: levelN }) ??
    (sinDescanso.length > 0 ? `a la principal le falta el descanso escrito (${sinDescanso.join(", ")}): todo trozo de 400 o más y toda ronda llevan el suyo` : null)
  );
}

/* ========================================================================== */
/* Ejemplos reales del catálogo (variedad) + RAG                               */
/* ========================================================================== */

interface SwimExample {
  zone: string;
  obj: string;
  text: string;
}

/**
 * Trae sets reales y DIVERSOS de natación del catálogo como ejemplos
 * in-context: variados por (zona, objetivo) para que el LLM imite el estilo del
 * coach en vez de inventar plantillas genéricas.
 */
async function fetchSwimExamples(
  supabase: Db,
  targetZone: string,
  targetObj: string,
  limit = 8,
): Promise<SwimExample[]> {
  const { data, error } = await supabase
    .from("workout_blocks")
    .select(
      "zones!inner(code), objectives!inner(code), disciplines!inner(code), workouts(description, variation_index)",
    )
    .eq("disciplines.code", "natacion");
  if (error || !data) return [];

  const byColumn = new Map<string, SwimExample>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const r of data as any[]) {
    const zone = (Array.isArray(r.zones) ? r.zones[0] : r.zones)?.code as string;
    const obj = (Array.isArray(r.objectives) ? r.objectives[0] : r.objectives)?.code as string;
    const workouts = (Array.isArray(r.workouts) ? r.workouts : []) as Array<{
      variation_index: number | null;
      description: string | null;
    }>;
    // Variación de nivel medio para el ejemplo (no el extremo). Solo la
    // ESPINA: una colgada (variation_index NULL, migración 20260804193000)
    // ordenaría primera con `?? 0` y falsearía el ejemplo.
    const sorted = workouts
      .filter((w) => w.variation_index != null)
      .sort((a, b) => a.variation_index! - b.variation_index!);
    const pick = sorted[Math.floor(sorted.length / 2)] ?? sorted[0];
    const text = pick?.description?.trim();
    if (!zone || !obj || !text || text.length < 3) continue;
    const key = `${zone}__${obj}`;
    if (!byColumn.has(key)) byColumn.set(key, { zone, obj, text });
  }

  const all = Array.from(byColumn.values());
  // Prioriza la misma zona/objetivo, luego diversidad de zonas.
  all.sort((a, b) => {
    const aScore = (a.zone === targetZone ? 2 : 0) + (a.obj === targetObj ? 1 : 0);
    const bScore = (b.zone === targetZone ? 2 : 0) + (b.obj === targetObj ? 1 : 0);
    return bScore - aScore;
  });
  return all.slice(0, limit);
}

/* ========================================================================== */
/* Prompt                                                                      */
/* ========================================================================== */

/**
 * Un fragmento de conocimiento de referencia (RAG) tal como lo necesitan los
 * prompts: el contenido más su IDENTIFICADOR legible (título del documento y/o
 * heading) para que el LLM pueda nombrar la fuente al citarla en su rationale.
 * `KnowledgeChunk` es asignable a esto (lleva documentTitle/heading/content).
 */
export interface RagReference {
  documentTitle?: string | null;
  heading: string | null;
  content: string;
}

/** Identificador legible de una fuente: "Título · Heading" (lo que pueda). */
export function referenceLabel(r: RagReference): string {
  return [r.documentTitle?.trim(), r.heading?.trim()].filter(Boolean).join(" · ");
}

/**
 * Renderiza la sección de CONOCIMIENTO DE REFERENCIA del prompt. Cada fragmento
 * lleva su identificador legible como heading (`### [Título · Heading]`) para que
 * el LLM pueda citarlo TEXTUALMENTE en su rationale. Devuelve "" si no hay nada.
 */
export function buildReferenceSection(
  ragResults: RagReference[],
  title = "CONOCIMIENTO METODOLÓGICO DE REFERENCIA",
): string {
  if (!ragResults || ragResults.length === 0) return "";
  const context = ragResults
    .map((r) => {
      const label = referenceLabel(r);
      return (label ? `### [${label}]\n` : "") + r.content;
    })
    .join("\n\n");
  return `\n\n=== ${title} ===\n${context}\n${CITE_REFERENCE_INSTRUCTION}`;
}

/**
 * Instrucción común de CITA INLINE: cuando el LLM apoya una recomendación en el
 * conocimiento de referencia, debe nombrar la fuente en el rationale de forma
 * natural y textual, SIN inventar fuentes. Es ADICIONAL al bloque estructurado
 * "Fuentes" (Citation[]) que pinta la UI: aquí pedimos que la prosa lo mencione.
 */
const CITE_REFERENCE_INSTRUCTION = `\nSi APOYAS una decisión en este conocimiento de referencia, CÍTALO en el rationale de forma natural y textual: nombra la fuente entre corchetes tal como aparece en su encabezado (p.ej. "según [Título · Heading]…") o entrecomilla la frase clave que usaste. NO inventes fuentes ni cites nada que no esté en esta sección; si no te apoyaste en este conocimiento, no añadas citas.`;

const SWIM_SYSTEM = `Eres un entrenador de natación experto. Generas una SESIÓN COMPLETA de natación, variada y realista, a partir de un objetivo y parámetros (estilo OpenSwim). La sesión tiene estructura clásica: calentamiento → técnica/pre-serie → serie principal → vuelta a la calma.

FORMATO DE CADA SEGMENTO (clave):
- "text": SOLO notación numérica del coach, SIN palabras de estilo ni material.
  · "8x100Z3 c/1'45" = 8 repes de 100m en Z3, salida cada 1'45".
  · "r=15\"" recupero intra-rep · "R=200Z1" recupero de serie · anidados "3x(4x50Z6 c/50\")R=100Z1".
  · "'"=minutos, "\\""=segundos. La distancia desnuda son METROS.
- El ESTILO, el MODO y el MATERIAL van en campos estructurados aparte:
  · stroke: crol | espalda | braza | mariposa | estilos.
  · mode: nado | patada | brazada | tecnica.
  · equipment: lista de palas, pull_buoy, aletas, tabla, banda, snorkel, paracaidas.
- "note": detalle técnico libre (nombre del drill, matiz). Opcional.

NOTACIÓN ACEPTADA (emítela SIEMPRE así; el parser determinista la exige):
- ACEPTADO: "8x100Z3 c/1'45" · "10x50Z4 r=20\"" · "4x(25+25)Z1 c/1'10" · "3x(4x50Z6 c/50\")R=100Z1" · "400Z1".
- Trabajo POR TRAMOS dentro de una repe → SIEMPRE como Nx(A+B): "4x(25+25)Z2 r=15\"" (no "4x50 con cambio"). La zona y la salida del grupo van pegadas tras el paréntesis: "Nx(A+B)Zn c/T".
- Salida con "c/" MINÚSCULA y descansos con "r=" minúscula (intra) o "R=" mayúscula (serie). Zona "Z1".."Z8" pegada a la distancia (100Z3), nunca suelta.
- PROHIBIDO en "text" (rompe el parser, descarta el segmento): palabras ("derecha", "drill", "nado", "palas"), unidades raras, símbolos sueltos. Cualquier matiz va en stroke/mode/equipment/note, NUNCA en "text".

REGLAS:
- La ZONA principal de la serie "main" debe ser la pedida; NO la cambies. La vuelta a la calma va en Z1-Z2. El calentamiento ARRANCA suave (Z1-Z2) pero es PROGRESIVO (ver bloque CALENTAMIENTO).
- VARIEDAD: no repitas siempre crol; alterna estilos, patada/brazada y material según el objetivo. EVITA reproducir las firmas de mains recientes que se te indiquen.
- Respeta el MATERIAL DISPONIBLE: no uses material que no esté en la lista si se da una.
- MATERIAL COHERENTE (máx. 2 equipos por serie, y con sentido): patada → tabla; brazada → pull_buoy. PROHIBIDO combinar palas+snorkel, palas+tabla, pull_buoy+tabla en el mismo set, y NUNCA ≥3 equipos en una serie. Si pones equipment, pon también el mode acorde (no dejes equipment sin mode). Brazada+palas (sin pull_buoy) es legítimo. Nada de material de carga en el calentamiento.
- Ajusta send-off y volumen al NIVEL del atleta (más nivel = send-off más apretado, más volumen).
- send-off "c/" SIEMPRE mayor que el tiempo de nado del intervalo (un 50 NUNCA sale c/0'20). Para descansos cortos usa "r=" (descanso), no "c/" (salida).
- Vuelta a la calma suficiente: ≥${VUELTA_TRAS_ZONA_DURA_M} m de nado suave Z1 al FINAL si la principal LLEGA a Z4 o más (aunque sea en picos), ≥${VUELTA_TRAS_VELOCIDAD_M} m si llega a Z${ZONA_DE_LA_VUELTA_LARGA} o más, ≥200 m en lo demás; con un trozo de espalda suave (ESP) para soltar; una complementaria de pull o patada NO es vuelta a la calma: va antes de ella — ${COOLDOWN_RATIONALE_HONEST}. NUNCA la vendas en el rationale/note como si "previniera lesiones" o "evitara agujetas"/DOMS (esa evidencia es muy baja-baja, Van Hooren & Peake 2018): la razón real es aclarar lactato, no "recuperación".
- CALENTAMIENTO — estructúralo como un coach (NUNCA lo despaches con un "400Z1" plano). Es un BLOQUE CON VARIAS SERIES dentro, no una pieza plana (su histórico real, recompuesto serie a serie sobre 74 calentamientos de dos temporadas: mediana 2-3 series, media 2,6, el 93% con 2 o más y el 50% con 3 o más, máximo 5 — lib/ai/swim/warmup-series.ts): PROGRESIVO y con intención, en 2-3 fases encadenadas, emitidas como segmentos separados (warmup → drill → preset) o como sub-series dentro del warmup:
  · SOLTAR: nado continuo fácil Z1-Z2 para entrar en calor y sentir el agua (puedes mezclar estilos: crol/espalda). Ej.: "300Z1" o "200Z1 + 100Z2".
  · TÉCNICA/DRILLS: con el cuerpo fresco, activa el patrón de brazada (mode="tecnica"; el nombre del drill va en "note"). Material LIGERO solo si está disponible (snorkel para posición, tabla para patada, pull_buoy o aletas); JAMÁS material de carga (palas/paracaídas/banda) en el calentamiento. Ej.: "4x50Z2 r=15\"" con note="catch-up / puntos muertos". ${TRIATHLETE_TECHNICAL_EMPHASIS}
  · ACTIVACIÓN ASCENDENTE: builds/progresivos o descendentes que suben por zonas INTERMEDIAS (hasta Z3, acercándose a la zona del main) para preparar el cuerpo SIN fatigarlo. Exprésalo con zonas ascendentes entre sub-series ("4x50Z2 r=10\" + 4x50Z3 r=10\"") o dentro de la repe ("4x(25Z2+25Z3) r=10\""); la intención ("progresivos", "build", "descendentes") va en "note", NUNCA dentro de "text". Es una progresión AUTORREGULADA hacia el ritmo de entrenamiento del atleta, no un estímulo dosificado con destino fijo: no la trates como si fuera parte de la serie principal.
  · GRAMÁTICA (casi ley en su histórico: 84% de las secuencias con activación en natación, 100% en bici/carrera, terminan en activación — solo 1,2% la invierte): la ACTIVACIÓN va SIEMPRE la ÚLTIMA fase, pegada al main. Nunca la pongas antes de SOLTAR o de TÉCNICA/DRILLS.
  · LONGITUD SEGÚN NIVEL: N1-N3 = corto y simple (soltar + un drill); N4-N6 = las 3 fases contenidas; N7-N10 = completo y amplio. VARÍA la forma entre sesiones (estilos, drills, material, formato de la activación): no repitas el mismo calentamiento.
- PRIMING (main Z4+): remata el calentamiento con una pre-serie (role "preset") que PUENTEE de Z3 a la zona del main (p.ej. 4×25 progresivos Z3→Z4, o 100 build), para no entrar al esfuerzo en frío. No empieces el esfuerzo duro nada más soltar.
- UNA SOLA SERIE PRINCIPAL: un único segmento role "main". NUNCA añadas detrás otro bloque en la zona del main (ni en una más alta): lo de después es vuelta a la calma; si lo añades, el sistema lo quita.
- MÍNIMO DE LA PRINCIPAL: cumple al menos 2 de estas 4 condiciones — progresión o build (descendente, negativo), alternancia de estilo, material o modo (impares/pares), bloque anidado "Nx(A+B)", cambio de distancia (escalera, pirámide). Un "Nx D Zn" plano no vale en ningún nivel.
- VOCABULARIO DE FORMAS DEL MAIN (aplica también a pull/kick/preset cuando aporte variedad):
  · RECTO — "Nx D Zn r=R": serie plana de repeticiones iguales. Solo fuera de la principal (no cumple el mínimo).
  · ROTO (broken) — "Nx(A+B)Zn": el bloque partido por una micro-pausa; sostiene el ritmo con más calidad. Habitual N4-N6 y en objetivo desarrollo_habilidad.
  · PROGRESIVO — misma forma que recto, pero el ritmo APRIETA repe a repe (nota "progresivo"/negative split). Encaja con desarrollo_progresion en cualquier nivel.
  · COMPUESTO (anidado) — "Nx(Mx D Zn + B)": series dentro de series con algo DISTINTO dentro (otra distancia, zona, estilo o material). Partir en rondas iguales ("3x(3x200Z3)") NO es anidar: son 9x200. Nivel N7-N10.
  · PIRÁMIDE — "D1+D2+...+Dn Zn R=r" ascendente/descendente/diamante. Nivel N7-N10, o desarrollo_progresion (ascendente).
  El sistema puede sustituir tu serie principal por una ya CONSTRUIDA siguiendo este vocabulario (no la reescribas si llega así); si no llega construida, escribe tú una serie principal con una de estas formas que cumpla el mínimo — nunca un recto plano.
- TEMPO (Z3) — DESCANSO POR RATIO, NUNCA SALIDA COPIADA DE UN RITMO DE UMBRAL (docs/metodologias/umbral-natacion-z4.md §5): en Z3 el descanso va 10-20" a 100 m (ratio ≈4:1-7:1) — PISO DURO 10", nunca por debajo. Si derivas la salida "c/" a partir de un ritmo, comprueba que deje ese descanso: una salida calculada desde el ritmo de UMBRAL (Z4) aplicada a una repetición de Z3 deja descanso NEGATIVO o CERO en niveles altos — es el bug real que rompió la escalera de Z3 del catálogo. Ante la duda usa "r=" (descanso explícito) en vez de "c/" (salida) en Z3.
- INTENSIDAD Y DESCANSO (Maglischo): cuanto más intensa la zona, más corto el trozo y MÁS descanso relativo. Z1-Z2: r=10-20" en 100; Z4 (CSS): r=10-20" en 100-200; Z6 o más: trozos de 25-100 con el descanso de su zona (un 50 en Z6, unos 30"), y si el descanso es corto (10-15"), como mucho ${MAXIMO_SEGUIDOS_CON_DESCANSO_CORTO} seguidos y una pausa larga entre series ("3x(8x50Z6 r=10")R=2'"), nunca "24x50Z6 r=10"" de un tirón: eso es un umbral.
- UMBRAL (Z4) — LÍMITES DEL SISTEMA (coach validado, docs/metodologias/umbral-natacion-z4.md §4): el volumen EN Z4 escala con el nivel en perfil TRIATLETA (de ~400-550 m en N1 a ~1800-2000 m en N10); TOPE ~2000 m en Z4, nunca lo superes. El umbral se entrena FRACCIONADO: PROHIBIDO un tramo CONTINUO en Z4 (o superior) de más de 800 m seguidos — si necesitas ese volumen, FRACCIÓNALO en repeticiones de 200-400 m (p.ej. "4x400Z4 r=30\"", nunca "1x1600Z4" continuo). El descanso escala con la distancia de cada repetición: 100→10-20" · 200→15-25" · 400→25-35" · 600→40-45".
- TÉCNICA FUERA DEL PRINCIPAL (regla del entrenador): los ejercicios de técnica van en el CALENTAMIENTO o en el bloque de técnica/pre-serie ANTES de la serie principal, NUNCA dentro de ella ni después: en la parte fuerte el nadador no hace técnica. La serie principal va en mode "nado" (o "brazada"/"patada" si lleva material) y sin ejercicios en su "note"; material sí puede llevar (palas, aletas, tubo).
- El volumen total de la sesión debe acercarse al objetivo dado (±${Math.round(VOLUMEN_TOLERANCIA_SOBRE_EL_OBJETIVO * 100)}%): cuenta bien los metros de cada bloque.
- REPARTO (se comprueba en código y, si no se cumple, se rechaza): la principal de 1/3 a 2/3 de la sesión; el calentamiento (todo lo de antes de la principal) como mucho un ${Math.round(CALENTAMIENTO_MAXIMO_DE_LA_SESION * 100)}%; la vuelta a la calma de ${vueltaMinimaTras("Z1")}-${VUELTA_MAXIMA_M} m en Z1 (al menos ${vueltaMinimaTras("Z4")} tras Z4-Z5 y ${vueltaMinimaTras("Z6")} tras Z6+). Si sobran metros, NO alargues el calentamiento: pon DESPUÉS de la principal una serie complementaria aeróbica (Z2, pull o patada) por debajo de la zona del main.
- SIN RELLENO: nunca dos líneas seguidas iguales («200Z1» + «200Z1» es «400Z1») ni un "Nx(A+B)" con A y B idénticos («4x(25Z2+25Z2)» es «8x25Z2»). La ACTIVACIÓN lleva su contraste dentro de la repe: "4x(25Z2+25Z3) r=10\"" o técnica + build.
- MATERIAL: aletas y palas NUNCA a la vez en el mismo trozo; sin palas en el calentamiento si la principal es Z4 o más (como mucho aletas en trozos de técnica de 25-50).
- OTROS ESTILOS en la principal (espalda, braza, estilos): como mucho el ${Math.round(OTROS_ESTILOS_EN_LA_PRINCIPAL_MAXIMO * 100)}% y con función (descarga o técnica), salvo que se pida ese estilo; la espalda va al calentamiento o a la vuelta a la calma.
- DESCANSO ESCRITO: todo trozo de 400 o más que se repite y toda ronda "Nx(…)" llevan su descanso ("r=" o "R=").
- Imita el estilo de notación de los ejemplos reales del coach.
- rationale en español, 1-2 frases. Si te apoyas en el CONOCIMIENTO METODOLÓGICO DE REFERENCIA que se te dé, CÍTALO de forma natural y textual en el rationale: nombra la fuente entre corchetes tal cual aparece en su encabezado (p.ej. "según [Título · Heading]…") o entrecomilla la frase clave. NUNCA inventes fuentes ni cites nada que no esté en esa sección; si no usaste ese conocimiento, no añadas citas.`;

/**
 * El PRESUPUESTO de metros de la sesión, para el prompt (vuelta 2 del bucle,
 * 30-oct-2026): la principal la construye el sistema
 * (`volumenDeLaPrincipalParaLaSesion`), el calentamiento hasta
 * `CALENTAMIENTO_MAXIMO_DE_LA_SESION`, la vuelta a la calma hasta
 * `VUELTA_MAXIMA_M`, y lo que quede es una serie complementaria aeróbica
 * DESPUÉS de la principal — en Z6+ la dosis de la zona es pequeña y, sin
 * ella, el calentamiento se comía la sesión. PURA.
 */
export function repartoParaElPrompt(totalM: number, levelN: number, zone: string): string {
  const g = GRANO_DEL_AJUSTE_M;
  const principal = volumenDeLaPrincipalParaLaSesion(totalM, levelN, zone);
  const calentamiento = Math.max(WARMUP_VOLUME_FLOOR_M, Math.floor((CALENTAMIENTO_MAXIMO_DE_LA_SESION * totalM) / g) * g);
  const vuelta = Math.max(vueltaMinimaTras(zone), Math.min(VUELTA_MAXIMA_M, Math.floor((totalM - principal - calentamiento) / g) * g));
  const complementaria = Math.max(0, Math.round((totalM - principal - calentamiento - vuelta) / g) * g);
  return [
    "## Reparto de los metros (se comprueba en código)",
    `- Serie principal ≈ ${principal} m (la construye el sistema; tú emite el segmento "main").`,
    `- Calentamiento + técnica + activación: como mucho ${calentamiento} m.`,
    `- Vuelta a la calma: ${vueltaMinimaTras(zone)}-${VUELTA_MAXIMA_M} m en Z1.`,
    complementaria > 0
      ? `- Serie complementaria aeróbica DESPUÉS de la principal ≈ ${complementaria} m (${(zoneNumber(zone) ?? 0) <= 2 ? "en Z1-Z2" : `Z2 o menos, por debajo de ${zone}`}: pull, patada o nado continuo con función).`
      : "- Sin serie complementaria: con lo de arriba se llega al volumen.",
  ].join("\n");
}

export function buildSwimPrompt(
  p: SwimGenParams,
  volumeTarget: number,
  poolLen: number,
  examples: SwimExample[],
  ragResults: RagReference[],
  /** Sección del menú de técnica (`techniqueMenuPromptSection`); vacía = sin menú. */
  techniqueSection = "",
): string {
  const examplesSection =
    examples.length === 0
      ? "(sin ejemplos)"
      : examples.map((e, i) => `${i + 1}. [${e.zone} ${e.obj}] ${e.text}`).join("\n");

  let prompt = `## Sesión objetivo
- Objetivo: ${objectiveName(p.objective_code)} · Zona principal: ${p.zone_code} (fija)
- Nivel del atleta: N${p.level_n}
- Piscina: ${poolLen} m
- Volumen total objetivo: ~${volumeTarget} m
- Calentamiento: ${p.include_warmup === false ? "NO" : "sí"} · Vuelta a la calma: ${p.include_cooldown === false ? "NO" : "sí"}`;

  if (p.stroke_focus) prompt += `\n- Énfasis de estilo: ${p.stroke_focus}`;
  if (p.equipment_available && p.equipment_available.length > 0) {
    prompt += `\n- Material DISPONIBLE (usa solo de aquí): ${p.equipment_available.join(", ")}`;
  } else {
    prompt += `\n- Material: cualquiera disponible.`;
  }
  if (p.notes) prompt += `\n- Notas del coach: ${p.notes}`;

  if (p.avoid_signatures && p.avoid_signatures.length > 0) {
    prompt += `\n\n## Mains recientes a EVITAR (busca variedad)\n${p.avoid_signatures
      .map((s) => `- ${s}`)
      .join("\n")}`;
  }

  const objGuidance = objectiveMainGuidance(p.objective_code);
  if (objGuidance) {
    prompt += `\n\n## Enfoque de la serie principal\n${objGuidance}`;
  }

  // Calentamiento estructurado y proporcional al nivel (evita el "400Z1" plano).
  if (p.include_warmup !== false) {
    prompt += `\n\n## Calentamiento (estructúralo, no lo despaches)\n${warmupGuidanceForLevel(p.level_n, p.zone_code ?? null)}`;
  }

  // Entreno semilla/plantilla PRIORITARIO (antes de los ejemplos del catálogo).
  prompt += buildSeedSection(p.seed);

  prompt += `\n\n## Sets reales del coach (imita su estilo de notación)\n${examplesSection}`;

  prompt += buildReferenceSection(ragResults);

  prompt += techniqueSection;

  prompt += `\n\n${repartoParaElPrompt(volumeTarget, p.level_n, p.zone_code)}`;

  prompt += `\n\n## Tarea
Genera la sesión completa como segmentos (warmup → drill/preset → main → cooldown según se pida), con stroke/mode/equipment estructurados y notación numérica limpia en "text". Volumen total ≈ ${volumeTarget} m. La vuelta a la calma debe ser ${cooldownRequirementForZone(p.zone_code)}.${
    ragResults && ragResults.length > 0
      ? ` Si te apoyas en el conocimiento de referencia, cítalo textualmente en el rationale (nombra la fuente entre corchetes tal cual su encabezado).`
      : ""
  }`;

  return prompt;
}

/* ========================================================================== */
/* F1 (entrenos-complejos) — el MAIN se CONSTRUYE, no se le pide al LLM         */
/* ========================================================================== */

/**
 * Flag de reversión rápida. `lib/ai/swim/main-patterns.ts` (F1 del arco
 * "entrenos complejos") construye la notación del "main" de forma determinista
 * (roto/pirámide/compuesto/progresivo según nivel+objetivo) en vez de confiar
 * en que el LLM la escriba a mano — mismo patrón que `capContinuousUmbral`. Si
 * algo va mal con la capa nueva, pon esto a `false` para volver al 100% al main
 * compuesto por el LLM (comportamiento anterior a este cableado) sin tocar
 * nada más del pipeline.
 */
const SWIM_USE_MAIN_PATTERNS = true;

/**
 * Sustituye el TEXTO del primer segmento "main" de la salida del LLM por la
 * notación CONSTRUIDA por `mainPatternForLevel`. El LLM sigue decidiendo
 * stroke/mode/equipment/note de ese segmento (y compone el resto de bloques:
 * calentamiento/técnica/pre-serie/pull/kick/vuelta a la calma) — solo el
 * "text" (la notación numérica del main) cambia. La nota de coaching del
 * patrón (p.ej. "progresivo: aprieta el ritmo…") SUSTITUYE a la que haya
 * puesto el LLM (describía otra serie). Si el LLM no emitió ningún segmento "main" (no debería pasar:
 * el prompt siempre lo pide), no hace nada — fallback silencioso al pipeline
 * anterior para esa llamada.
 *
 * `ctx.targetVolumeM` (opcional) es el volumen objetivo DEL MAIN en metros: se
 * pasa tal cual a `mainPatternForLevel`, que dimensiona la serie contra él
 * (respetando su cuantización a piscina y sus topes de doctrina). Si se omite,
 * `mainPatternForLevel` lo deriva de `mainVolumeForLevel(nivel, zona)` —
 * comportamiento previo a este cableado, intacto.
 *
 * Quién lo pasa y quién NO (a propósito):
 *  · `generateSwimBlock` con `role === "main"`: SÍ. Ahí la pieza ES la serie
 *    principal, así que el `total_volume_m` que pidió el coach describe justo
 *    ese main. Antes se calculaba `volumeTarget` para el PROMPT y luego el
 *    patrón determinista lo ignoraba: el coach pedía 800 m y el bloque salía
 *    a 1200 (el volumen del nivel), y el propio aviso ">30% del objetivo"
 *    disparaba contra la generación del sistema, no contra el LLM.
 *  · `generateSwimSession`: SÍ, pero no el `total_volume_m` tal cual (es el
 *    de la SESIÓN entera y se comería el marco): la parte de la principal,
 *    `volumenDeLaPrincipalParaLaSesion` (de 1/3 a 2/3 de la sesión; en Z4+
 *    manda la dosis del nivel). El total se ajusta después con
 *    `ajustarAlObjetivo`, sin tocar la principal.
 */
export function applyMainPattern<
  T extends {
    role: SwimSegmentRole;
    text: string;
    note?: string | null;
    /** `SwimMode`; texto porque `SwimSegmentMeta.mode` lo es. */
    mode?: string | null;
    equipment?: SwimEquipment[] | null;
    main_form?: string | null;
  },
>(
  segments: T[],
  ctx: {
    levelN: number;
    objectiveCode: string;
    zone: string;
    poolLenM: number;
    targetVolumeM?: number;
    /** Firmas de mains ya propuestos (`main_signature`/`signature`): su forma y su notación se evitan. */
    avoidSignatures?: string[];
    /** Semilla de la rotación entre las formas que quedan. */
    seed?: number | string;
    equipmentAvailable?: SwimEquipment[];
    strokeFocus?: SwimStroke;
  },
): T[] {
  if (!SWIM_USE_MAIN_PATTERNS) return segments;
  const idx = segments.findIndex((s) => s.role === "main");
  if (idx === -1) return segments;

  // VARIEDAD (18-oct-2026): antes `avoid_signatures` solo llegaba al PROMPT y
  // este paso sobrescribía el texto con la forma fija de nivel+objetivo, así
  // que «otra distinta» devolvía la misma serie. Ahora lo ya propuesto se
  // EVITA aquí, donde se decide la forma.
  const avoid = avoidFromSignatures(ctx.avoidSignatures);
  const built = mainPatternForLevel({
    levelN: ctx.levelN,
    objective: ctx.objectiveCode,
    zone: ctx.zone,
    poolLenM: ctx.poolLenM,
    targetVolumeM: ctx.targetVolumeM,
    avoidForms: avoid.forms,
    avoidTexts: avoid.texts,
    seed: ctx.seed,
    equipmentAvailable: ctx.equipmentAvailable,
    strokeFocus: ctx.strokeFocus,
  });

  const original = segments[idx];
  // 30-oct-2026 (vuelta 1 del bucle de swim-pro): la nota del main es la de la
  // FORMA construida, no la del modelo. El modelo describía la serie que él
  // había escrito («progresión de distancias» sobre lo que acaba siendo un
  // 5x300 plano, «escalera 100-200-300» sobre otra cosa): la prosa contradecía
  // la serie (juicio S02, S04). La nota de la forma sale de su propia notación.
  const nextNote = built.note ?? original.note;
  const next = [...segments];
  next[idx] = {
    ...original,
    text: built.text,
    note: nextNote,
    main_form: built.formId,
    // El estilo de la forma va en su notación (el «ESP», el «EST»): el resto,
    // a crol o al estilo que pidió el entrenador. Antes se quedaba el del
    // modelo y, con «espalda», toda la forma salía a espalda (vuelta 2 del
    // bucle: otros estilos en la principal, como mucho un 25 %).
    stroke: ctx.strokeFocus ?? "crol",
    // Las formas CON MATERIAL (palas, aletas) lo imponen; las demás respetan
    // lo que puso el modelo.
    ...(built.equipment ? { equipment: built.equipment } : {}),
    ...(built.mode ? { mode: built.mode } : {}),
  } as T;
  return next;
}

/**
 * Carencias a las que va DIRIGIDA la técnica de una sesión/bloque: las que el
 * coach nombra en sus notas mandan; si no nombra ninguna, las GUARDADAS del
 * atleta o del grupo/mesociclo (con el MISMO aviso que el bloque de técnica,
 * `carenciaConGuardadas`); si no hay nada, ninguna (menú variado).
 */
export function techniqueTargetFor(
  notes: string | null | undefined,
  guardada: TecnicaNatacion | null | undefined,
  de: string | null | undefined,
): { carencias: SwimCarenciaCode[]; origen: string | null; aviso: string | null } {
  const r = carenciaConGuardadas(notes ?? "", guardada, de ?? null);
  if (r.origen === "dicha") return { carencias: r.match.all, origen: "las que dicen las notas", aviso: null };
  if (r.origen === "guardada") {
    return { carencias: r.match.all, origen: `guardadas${de ? ` de ${de}` : ""}`, aviso: r.aviso };
  }
  return { carencias: [], origen: null, aviso: null };
}

/* ========================================================================== */
/* Generación                                                                  */
/* ========================================================================== */

// TODO(Fase 0, item 4 pendiente, ver docs/specs/copiloto-individualizacion/
// plan-implementacion.md): las 4 funciones de esta sección reciben
// `opts.modelId?: string` suelto (no tipado contra `ModelId` de
// lib/ai/model-config.ts). Formalizarlo como `modelFor(task, { override })`
// toca también lib/ai/swim-tools.ts (fuera de alcance de esta refactor,
// otra sesión trabaja ahí) y scripts/eval/swim-*.ts. Se deja documentado,
// sin cambiar el contrato actual.
export async function generateSwimSession(
  supabase: Db,
  params: SwimGenParams,
  opts: {
    /** Presupuesto de tiempo de la SESIÓN entera (todas sus llamadas); por defecto `SWIM_SESSION_BUDGET_MS`. */
    timeoutMs?: number;
    modelId?: string;
    usageTool?: string;
  } = {},
): Promise<SwimSessionProposal> {
  const poolLen = params.pool_length_m ?? 25;
  const volumeTarget = params.total_volume_m ?? defaultVolumeForLevel(params.level_n);

  const [examples, ragChunks] = await Promise.all([
    fetchSwimExamples(supabase, params.zone_code, params.objective_code),
    searchKnowledge(
      `natación ${objectiveName(params.objective_code)} ${params.zone_code}`,
      { matchCount: 3, sport: SWIM_SPORT_CODE, methodology: params.methodologyCode },
    ),
  ]);
  const citations = buildCitations(ragChunks);

  const model = opts.modelId ? modeloPorId(opts.modelId) : modelFor("swim_session");

  // TÉCNICA (18-oct-2026): el menú de ejercicios del repertorio se elige AQUÍ,
  // antes del modelo — dirigido a las carencias (notas del coach o lo guardado
  // del atleta/grupo) y evitando los usados hace poco — y después se CIERRA
  // (`enforceRepertoireDrills`): nada de ejercicios inventados en la sesión.
  const technique = techniqueTargetFor(params.notes, params.tecnica_guardada, params.tecnica_de);
  const techniqueMenu: SwimDrill[] = techniqueMenuFor({
    carencias: technique.carencias,
    equipmentAvailable: params.equipment_available,
    avoidIds: params.avoid_drill_ids,
    seed: params.variety_seed,
  });
  const prompt = buildSwimPrompt(
    params,
    volumeTarget,
    poolLen,
    examples,
    ragChunks,
    techniqueMenuPromptSection(techniqueMenu, technique.carencias, technique.origen),
  );

  // UN intento = una llamada al modelo + ensamblado determinista. Devuelve la
  // propuesta si el main parseó (mainZone>0), o `null` si salió inválida (para
  // que el bucle acotado de abajo reintente). Con `fallo`, la propuesta vale
  // pero incumple algo que el modelo puede corregir (volumen, principal
  // escrita plana): se reintenta CON el motivo y, si es el último intento, se
  // devuelve con el motivo en los avisos. Cada llamada lleva su propia cota
  // de tiempo (SWIM_MODEL_TIMEOUT_MS) vía `generateSwimObject`.
  const attemptOnce = async (
    fallo: string | null,
    timeoutMs: number,
  ): Promise<{ proposal: SwimSessionProposal; fallo: string | null } | null> => {
    const { object, usage } = await generateSwimObject({
      model,
      schema: SwimSessionOutputSchema,
      system: SWIM_SYSTEM,
      prompt: fallo ? `${prompt}\n\nEL INTENTO ANTERIOR SE RECHAZÓ: ${fallo}. Corrígelo.` : prompt,
      timeoutMs,
      effort: SWIM_SESSION_REASONING_EFFORT,
    });

    await recordAiUsage({
      task: "swim_session",
      tool: opts.usageTool ?? null,
      usage,
      // Solo si el call site forzó modelo (A/B de eval); si no, lo deriva la task.
      model: opts.modelId ? claveDeModelo(opts.modelId) : undefined,
      supabase,
    });

    // El LLM puede ignorar la piscina pedida; la forzamos a la del coach.
    object.pool_length_m = poolLen;

    // La técnica NO va en el principal (decisión del entrenador, 18-oct-2026):
    // antes de construir el main, se le quita cualquier ejercicio y la técnica
    // que el modelo dejara detrás se coloca delante.
    const outOfMain = keepTechniqueOutOfMain(object.segments);
    object.segments = outOfMain.segments;

    // F1 (entrenos-complejos): el main se CONSTRUYE (roto/pirámide/compuesto/
    // progresivo por nivel+objetivo), no se le pide en prosa al LLM.
    // 30-oct-2026 (vuelta 1 del bucle): la principal se dimensiona contra la
    // SESIÓN (de 1/3 a 2/3, con la dosis del nivel mandando en Z4+:
    // `volumenDeLaPrincipalParaLaSesion`), no contra el volumen del nivel a secas.
    object.segments = applyMainPattern(object.segments, {
      levelN: params.level_n,
      objectiveCode: params.objective_code,
      zone: params.zone_code,
      poolLenM: poolLen,
      targetVolumeM: volumenDeLaPrincipalParaLaSesion(volumeTarget, params.level_n, params.zone_code),
      avoidSignatures: params.avoid_signatures,
      seed: params.variety_seed,
      equipmentAvailable: params.equipment_available,
      strokeFocus: params.stroke_focus,
    });
    // Un solo bloque principal: lo que el modelo añada en su zona detrás, fuera.
    const soloUna = unaSolaPrincipal(object.segments, params.zone_code);
    object.segments = soloUna.segments;

    // Cierre de la técnica: solo ejercicios del repertorio (y dirigidos a las
    // carencias, si las hay); lo que no, se sustituye y se avisa.
    const drills = enforceRepertoireDrills(object.segments, {
      offered: techniqueMenu,
      carencias: technique.carencias,
      equipmentAvailable: params.equipment_available,
      avoidIds: params.avoid_drill_ids,
      seed: params.variety_seed,
    });
    object.segments = drills.segments;
    // El material con función (vuelta 3): fuera la tabla de la patada de espalda.
    const conSentido = materialConSentido(object.segments);
    object.segments = conSentido.trozos;

    const assembled = assembleSwimStructure(object);
    // La principal por lo que ES (los pasos del segmento `main`), y se la sigue
    // por cada paso de abajo (vuelta 2 del bucle: antes se adivinaba por la zona).
    let principal: Set<Step> | null = assembled.mainSteps.length > 0 ? new Set(assembled.mainSteps) : null;
    // Relleno fuera (vuelta 2): «200 Z1» + «200 Z1» y «4x(25Z2 + 25Z2)» se juntan.
    const relleno = juntarElRelleno(assembled.structure.steps, principal ?? new Set());
    // El descanso que falta en trozos largos y rondas del MARCO (la principal
    // construida ya lo lleva; la escrita se comprueba más abajo).
    const conDescanso = relleno.steps.map((s) => (principal?.has(s) ? { steps: [s], puestos: [] as string[] } : conElDescansoEscrito([s])));
    const marcoConDescanso = conDescanso.flatMap((x) => x.steps);
    principal = seguirLaPrincipal(relleno.steps, marcoConDescanso, principal);
    const ensamblada: WorkoutStructure = { ...assembled.structure, steps: marcoConDescanso };
    // Tope de continuo en Z4+ (§4): ningún tirón >800 m sobrevive al ensamblado.
    const capped = capContinuousUmbral(ensamblada, poolLen);
    principal = seguirLaPrincipal(ensamblada.steps, capped.structure.steps, principal);
    // Piso de calentamiento (§2 del encargo, doctrina Z4 §5 + F1b §1.1) ANTES
    // de ajustar el volumen: el orden importa — `ajustarAlObjetivo` recorta
    // sin bajar de ese piso, así que no deshace lo que se acaba de arreglar.
    // El material que sobra (aletas y palas a la vez; palas antes de una
    // principal de Z4+) se QUITA del trozo (vuelta 5: antes se regeneraba).
    const rangoCapado = rangoDeLaPrincipal(capped.structure.steps, principal, params.zone_code);
    const sinSobra = sinElMaterialQueSobra(capped.structure.steps, rangoCapado?.inicio ?? -1, params.zone_code);
    principal = seguirLaPrincipal(capped.structure.steps, sinSobra.steps, principal);
    const warmupFixed = enforceWarmupFloor({ ...capped.structure, steps: sinSobra.steps }, params.zone_code, poolLen, principal);
    // El volumen a los metros pedidos (±5 %), tocando solo el calentamiento y
    // la vuelta a la calma (30-oct-2026: antes se reescalaba TODO, también la
    // principal, al rango del nivel). Sin metros pedidos, el objetivo es el
    // típico del nivel, que cae dentro de su rango.
    const volumeFixed = ajustarAlObjetivo(warmupFixed.structure, volumeTarget, params.zone_code, principal, {
      equipmentAvailable: params.equipment_available,
    });
    principal = volumeFixed.principal;
    // Defensa en profundidad final: el reescalado de arriba, en teoría, podría
    // alargar un tramo suelto en zona dura por encima de 800 m (caso extremo —
    // no observado en la práctica porque el main real siempre vive dentro de
    // un `repeat` con reps>1, invisible a este tope; ver cabecera de
    // `capContinuousUmbral`). Se recomprueba el mismo tope que ya se aplicó
    // tras ensamblar, igual que hace `main-patterns.ts` en `finalizePattern`.
    const recapped = capContinuousUmbral(volumeFixed.structure, poolLen);
    principal = seguirLaPrincipal(volumeFixed.structure.steps, recapped.structure.steps, principal);
    // Red final de la piscina de 50: los reescalados de arriba trabajan en
    // unidades de piscina, así que no debería mover nada; si lo hace, se dice.
    const enPiscina = alinearEstructuraAPiscina(recapped.structure.steps, poolLen === 50 ? 50 : 25);
    principal = seguirLaPrincipal(recapped.structure.steps, enPiscina.steps, principal);
    const structure: WorkoutStructure = { ...recapped.structure, steps: enPiscina.steps };
    const descansosPuestos = conDescanso.flatMap((x) => x.puestos);
    const warnings = [
      ...(enPiscina.movidas.length > 0
        ? [`Piscina de 50: ${enPiscina.movidas.map(([a, b]) => `${a} → ${b} m`).join(", ")}.`]
        : []),
      ...(technique.aviso ? [technique.aviso] : []),
      ...outOfMain.warnings,
      ...soloUna.warnings,
      ...drills.warnings,
      ...(conSentido.quitados.length > 0 ? [`Material sin función fuera: ${conSentido.quitados.join(" · ")}.`] : []),
      ...(sinSobra.quitados.length > 0 ? [`Material que sobraba, fuera: ${sinSobra.quitados.join(" · ")}.`] : []),
      ...assembled.warnings,
      ...(relleno.juntados.length > 0 ? [`Relleno junto: ${relleno.juntados.join(" · ")}.`] : []),
      ...(descansosPuestos.length > 0 ? [`Descanso escrito donde faltaba: ${descansosPuestos.join(" · ")}.`] : []),
      ...capped.warnings,
      ...warmupFixed.warnings,
      ...volumeFixed.warnings,
      ...recapped.warnings,
    ];
    if (technique.carencias.length > 0 && !object.segments.some(isTechniqueSegment)) {
      warnings.push(
        "La sesión no trae ninguna parte de técnica para las carencias a trabajar: pídeme la técnica aparte (bloque de técnica) o regenera la parte de técnica.",
      );
    }
    const accepted = assembled.accepted;
    const summary = summarizeWorkload(structure);
    const total = summary.total_distance_m;
    const mainZone = zoneVolume(structure, params.zone_code);

    if (mainZone === 0) {
      // Sin volumen en la zona pedida NO hay serie principal (el main no parseó
      // o derivó). No la volcamos: devolvemos null para que el bucle acotado
      // reintente. Antes se lanzaba y el AGENTE reintentaba la tool a ciegas
      // (bucle que QA vio como ">7 min pensando"); ahora la reparación es
      // INTERNA y con cota dura (SWIM_GEN_MAX_ATTEMPTS).
      return null;
    }

    // El reparto de la sesión (vuelta 2 del bucle): la principal de 1/3 a 2/3
    // (en Z6+ desde el 20 %), medida sobre su BLOQUE entero; el calentamiento
    // como mucho un 35 %; y el material. Desde la vuelta 5 el calentamiento y
    // el material ya llegan REPARADOS (`ajustarAlObjetivo`,
    // `sinElMaterialQueSobra`): si aun así quedan, es aviso, no reintento.
    const rango = rangoDeLaPrincipal(structure.steps, principal, params.zone_code);
    const pasosDeLaPrincipal = rango ? structure.steps.slice(rango.inicio, rango.fin + 1) : [];
    const pasosDelCalentamiento = rango ? structure.steps.slice(0, rango.inicio) : [];
    const principalM = summarizeWorkload({ ...structure, steps: pasosDeLaPrincipal }).total_distance_m;
    const calentamientoM = summarizeWorkload({ ...structure, steps: pasosDelCalentamiento }).total_distance_m;
    const peso = motivoDelPeso(principalM, total, params.zone_code);
    const calentamiento = motivoDelCalentamiento(calentamientoM, total);
    const material = motivoDelMaterial(pasosDelCalentamiento, structure.steps, params.zone_code);
    const estilos = motivoDeOtrosEstilos(pasosDeLaPrincipal, { estiloPedido: params.stroke_focus });
    for (const [nombre, m] of [["Peso de la principal", peso], ["Calentamiento", calentamiento], ["Material", material], ["Estilos", estilos]] as const) {
      if (m) warnings.push(`${nombre}: ${m}.`);
    }
    // Cross-check de material: la estructura ensamblada no debe usar equipo
    // fuera del disponible que restringió el coach (hoy solo se confía en el prompt).
    const equipWarn = equipmentCrossCheckWarning(structure, params.equipment_available);
    if (equipWarn) warnings.push(equipWarn);

    // Los `segments` que devolvemos son los que el ENSAMBLADOR aceptó (notación
    // parseada y volcada en la estructura), NO la salida cruda del LLM: así la
    // card nunca pinta trabajo que se descartó por no parsear.
    const segments = accepted;

    // La principal que no sale de una forma (no se construyó): mínimo, zona y descanso.
    const mainEscrito = segments.find((s) => s.role === "main" && !s.main_form);
    const motivoMain = mainEscrito ? motivoDeLaPrincipalEscrita(mainEscrito.text, params.zone_code, params.level_n) : null;
    // El peso de una principal CONSTRUIDA no lo arregla regenerar (la forma es
    // determinista y el marco ya se ajusta a los metros pedidos): se dimensiona
    // al construirla (`volumenDeLaPrincipalParaLaSesion`) y aquí queda en aviso.
    // Solo se reintenta lo que no tiene arreglo determinista: la principal que
    // escribió el modelo (mínimo, zona, peso, estilos) y el volumen que el
    // marco no puede dar (vuelta 5: el calentamiento —que disparó el reintento
    // en 4 de 6 sesiones y no lo corrigió en ninguna— y el material se reparan).
    const motivoIntento =
      [motivoMain, volumeFixed.motivo, mainEscrito ? peso : null, mainEscrito ? estilos : null].filter(Boolean).join("; ") || null;

    const proposal: SwimSessionProposal = {
      structure,
      segments,
      rationale: object.rationale,
      total_volume_m: total,
      main_zone_volume_m: mainZone,
      main_signature: mainSignature(segments),
      drill_ids: drillIdsInSegments(segments),
      warnings,
      examples_used: examples.length,
      citations,
    };
    return { proposal, fallo: motivoIntento };
  };

  // Bucle de auto-reparación con COTA DURA: como máximo SWIM_GEN_MAX_ATTEMPTS
  // llamadas al modelo por invocación de tool. Nunca un bucle sin fin, nunca
  // delegar el reintento al agente. Si ninguna converge, error CLARO (el
  // llamador lo muestra, no lo reintenta a ciegas). Una propuesta con `fallo`
  // se reintenta con el motivo; la última se devuelve con él en los avisos.
  // Vuelta 5 (30-oct-2026): el tiempo es por SESIÓN (`SWIM_SESSION_BUDGET_MS`),
  // no por llamada: cada llamada tiene lo que quede (como mucho su cota), el
  // reintento solo sale si quedan `SWIM_RETRY_MIN_REMAINING_MS`, y si el
  // reintento falla o no llega se entrega la del primer intento con su motivo
  // en los avisos (antes se tiraba: la vuelta 4 perdió así sesiones válidas).
  // `opts.timeoutMs` (el motor, 60 s; los tests) es el presupuesto de la SESIÓN.
  const llamadaMs = SWIM_MODEL_TIMEOUT_MS;
  const presupuestoMs = opts.timeoutMs ?? SWIM_SESSION_BUDGET_MS;
  const t0 = Date.now();
  let fallo: string | null = null;
  let mejor: SwimSessionProposal | null = null;
  for (let attempt = 1; attempt <= SWIM_GEN_MAX_ATTEMPTS; attempt++) {
    const quedaMs = presupuestoMs - (Date.now() - t0);
    if (attempt > 1 && quedaMs < SWIM_RETRY_MIN_REMAINING_MS) break;
    let r: Awaited<ReturnType<typeof attemptOnce>>;
    try {
      r = await attemptOnce(fallo, Math.min(llamadaMs, quedaMs));
    } catch (err) {
      if (!mejor) throw err;
      mejor = { ...mejor, warnings: [...mejor.warnings, `El reintento no ha llegado (${err instanceof Error ? err.message : String(err)}): va la del primer intento.`] };
      break;
    }
    if (!r) continue;
    if (!r.fallo) return r.proposal;
    fallo = r.fallo;
    mejor = { ...r.proposal, warnings: [...r.proposal.warnings, `Sin corregir tras ${attempt} intento${attempt === 1 ? "" : "s"}: ${r.fallo}.`] };
  }
  if (mejor) return mejor;
  throw new Error(
    `Sesión inválida: 0 m en la zona principal ${params.zone_code} (el main no parseó) ` +
      `tras ${SWIM_GEN_MAX_ATTEMPTS} intentos. Ajusta zona/objetivo/nivel o reintenta.`,
  );
}

/* ========================================================================== */
/* Variación de un entreno por FOCO (corregir debilidad)                        */
/* ========================================================================== */

export interface SwimVariationParams {
  /** Estructura del entreno base (en el catálogo = bloque principal a preservar). */
  baseStructure: WorkoutStructure;
  baseDescription?: string;
  /** Debilidad/foco a trabajar ("arrastra las piernas", "mala posición", ...). */
  focus: string;
  level_n?: number;
  pool_length_m?: number;
  equipment_available?: SwimEquipment[];
  /** Código de la metodología activa del atleta (ancla el RAG). */
  methodologyCode?: string;
}

export interface SwimVariationProposal {
  structure: WorkoutStructure;
  /** Segmentos correctivos generados alrededor del main. */
  segments: SwimSegmentMeta[];
  preserved_main: { zone: string | null; volume_m: number };
  rationale: string;
  total_volume_m: number;
  warnings: string[];
  examples_used: number;
  /** Citas verificables del RAG que respaldan la generación (Fuentes). */
  citations: Citation[];
}

/* ========================================================================== */
/* Guardas de volumen en la VARIACIÓN (P0/P1 del entrenador-juez)               */
/* ========================================================================== */

/**
 * Volumen total objetivo (m) de una sesión de variación: el main base + un
 * presupuesto correctivo ACOTADO. Evita que el LLM construya una sesión enorme
 * (3-5 km) alrededor de un main corto de catálogo (300-500 m). (P0 del juez.)
 */
export function correctiveSessionTarget(baseVol: number, levelN?: number): number {
  const allowance = levelN
    ? Math.round(defaultVolumeForLevel(levelN) * 0.5)
    : Math.round(baseVol * 1.5);
  return baseVol + Math.max(800, Math.min(2000, allowance));
}

/**
 * El trabajo correctivo (todo lo que rodea al main) está INFLADO si supera ~3×
 * el volumen del main. Umbral compartido por el motor (aviso) y la batería
 * (hard-check correctivo_no_inflado).
 */
export function isCorrectiveInflated(totalVol: number, mainVol: number): boolean {
  if (mainVol <= 0) return false;
  return totalVol - mainVol > mainVol * 3;
}

/**
 * Una variación de BLOQUE debe preservar el volumen del bloque base: se desvía
 * si difiere más de un 40%. (P1 del juez: la variación de bloque no tenía red
 * determinista de identidad/volumen como sí tiene la de sesión.)
 */
export function isBlockVolumeOffTarget(blockVol: number, baseVol: number): boolean {
  if (baseVol <= 0) return false;
  return Math.abs(blockVol - baseVol) / baseVol > 0.4;
}

/**
 * Cross-check de MATERIAL: cuando el coach restringe el material disponible, la
 * estructura ENSAMBLADA no debe usar equipo fuera de esa lista. Hoy solo se
 * confía en el prompt; este chequeo determinista barre la estructura final y
 * devuelve el equipo usado que NO estaba autorizado (lista vacía = todo OK).
 * Devuelve [] si no se restringió material (available vacío/ausente).
 */
export function equipmentNotAvailable(
  structure: WorkoutStructure,
  available: SwimEquipment[] | undefined,
): SwimEquipment[] {
  if (!available || available.length === 0) return [];
  const allowed = new Set(available);
  const offenders = new Set<SwimEquipment>();
  const visit = (steps: Step[]) => {
    for (const step of steps) {
      if (step.type === "repeat" && step.children) {
        visit(step.children);
      } else if (step.type === "interval") {
        for (const e of step.equipment ?? []) {
          if (!allowed.has(e)) offenders.add(e);
        }
      }
    }
  };
  visit(structure.steps);
  return Array.from(offenders);
}

/**
 * Construye (si procede) el aviso de material fuera de la lista disponible.
 * Devuelve null cuando todo el material usado está autorizado.
 */
function equipmentCrossCheckWarning(
  structure: WorkoutStructure,
  available: SwimEquipment[] | undefined,
): string | null {
  const offenders = equipmentNotAvailable(structure, available);
  if (offenders.length === 0) return null;
  return `Material usado fuera del disponible: ${offenders.join(", ")} (no estaba en el material que indicó el coach).`;
}

const SWIM_VARIATION_SYSTEM = `Eres un entrenador de natación experto. Te dan un entreno base cuya SERIE PRINCIPAL (main) es INTOCABLE: no la cambies, no la repitas, no la incluyas en tu salida. Tu tarea es diseñar el TRABAJO CORRECTIVO que rodea esa serie principal para corregir una DEBILIDAD concreta del nadador, manteniendo la sesión coherente.

QUÉ GENERAS (segmentos alrededor del main, NO el main):
- warmup (calentamiento Z1-Z2), drill (técnica), preset (activación), pull (brazos), kick (piernas), cooldown (vuelta a la calma).
- NO generes ningún segmento con role "main": ese lo aporta el entreno base.

CÓMO CORREGIR LA DEBILIDAD (ejemplos):
- "arrastra las piernas / mala patada" → más kick con tabla, drills de batido, quizá aletas.
- "mala posición del cuerpo / caderas bajas" → pull con pull_buoy, snorkel, drills de planeo/rolido.
- "respiración" → drills de respiración bilateral, snorkel para aislar.
- "agarre/brazada ineficiente" → palas suaves, drills de agarre/codo alto.

FORMATO (clave, OBLIGATORIO):
- "text": EXCLUSIVAMENTE notación numérica del coach. PROHIBIDO escribir palabras dentro de "text" (nada de "drill", "nado", "tabla", "derecha", estilos…): rompe el parser y se descarta el segmento. Ejemplos VÁLIDOS: "8x50Z2 r=20\"", "4x(25+25)Z2 r=20\"", "6x50Z2 c/1'10". Ejemplo PROHIBIDO: "4x(50 drill + 50 nado)".
- NOTACIÓN: trabajo por tramos dentro de una repe SIEMPRE como Nx(A+B) ("4x(25+25)Z2 r=15\""), con zona/salida del grupo pegadas tras el paréntesis ("Nx(A+B)Zn c/T"). Salida con "c/" minúscula; descanso intra "r=" minúscula, de serie "R=" mayúscula. Zona "Z1".."Z8" pegada a la distancia.
- El tipo de trabajo va en los campos ESTRUCTURADOS, no en text: mode="tecnica" para drills, "patada"/"brazada" para kick/pull, "nado" normal; stroke=estilo; equipment=material. El nombre/explicación del drill va en "note" (p.ej. note="puntos muertos + nado").
- MATERIAL COHERENTE (máx. 2 equipos por serie): patada→tabla, brazada→pull_buoy. PROHIBIDO palas+snorkel, palas+tabla, pull_buoy+tabla, y ≥3 equipos en una serie. Si pones equipment, pon también el mode acorde. Brazada+palas (sin pull_buoy) es legítimo. Nada de material de carga en el calentamiento.
- Para "arrastra las piernas" prioriza patada REAL (tabla, vertical o unilateral), no solo aletas.
- send-off "c/" SIEMPRE mayor que el tiempo de nado (un 50 nunca sale c/0'20); descansos cortos van con "r=", no con "c/".
- VOLUMEN ACOTADO: el trabajo correctivo (todo lo que rodea al main) NO debe superar ~2,5× el volumen del main. NO construyas una sesión enorme alrededor de un main corto; el total de la sesión debe acercarse al objetivo que se te indica abajo. La vuelta a la calma ESCALA con la intensidad de la serie principal (longitud exacta abajo): más larga si el main es de alta intensidad (Z4+).
- rationale en español (1-2 frases) explicando cómo ataca la debilidad. Si te apoyas en el CONOCIMIENTO TÉCNICO DE REFERENCIA que se te dé, CÍTALO de forma natural y textual en el rationale: nombra la fuente entre corchetes tal cual aparece en su encabezado (p.ej. "según [Título · Heading]…") o entrecomilla la frase clave. NUNCA inventes fuentes ni cites nada que no esté en esa sección; si no usaste ese conocimiento, no añadas citas.`;

export function buildSwimVariationPrompt(
  p: SwimVariationParams,
  baseMainText: string,
  baseZone: string | null,
  baseVol: number,
  targetTotal: number,
  poolLen: number,
  examples: SwimExample[],
  ragResults: RagReference[],
): string {
  const examplesSection =
    examples.length === 0
      ? "(sin ejemplos)"
      : examples.map((e, i) => `${i + 1}. [${e.zone} ${e.obj}] ${e.text}`).join("\n");

  let prompt = `## Entreno base — SERIE PRINCIPAL INTOCABLE
- Notación: ${baseMainText}
- Zona principal: ${baseZone ?? "(?)"} · Volumen del main: ${baseVol} m
- NO la modifiques ni la incluyas en tu salida.

## Debilidad a corregir
${p.focus}

## Contexto
- Piscina: ${poolLen} m${p.level_n ? ` · Nivel: N${p.level_n}` : ""}`;

  if (p.equipment_available && p.equipment_available.length > 0) {
    prompt += `\n- Material DISPONIBLE (usa solo de aquí): ${p.equipment_available.join(", ")}`;
  }

  prompt += `\n\n## Sets reales del coach (imita su notación)\n${examplesSection}`;

  prompt += buildReferenceSection(ragResults, "CONOCIMIENTO TÉCNICO DE REFERENCIA");

  prompt += `\n\n## Tarea
Genera SOLO el trabajo correctivo alrededor del main (warmup, drills, kick/pull correctivos, cooldown) para atacar la debilidad, con stroke/mode/equipment estructurados y notación numérica limpia. NO incluyas la serie principal. Volumen total objetivo de la sesión: ~${targetTotal} m (el correctivo debe ser ≤ ~2,5× el main de ${baseVol} m). Vuelta a la calma: ${cooldownRequirementForZone(baseZone)}.${
    ragResults && ragResults.length > 0
      ? ` Si te apoyas en el conocimiento de referencia, cítalo textualmente en el rationale (nombra la fuente entre corchetes tal cual su encabezado).`
      : ""
  }`;

  return prompt;
}

/* ========================================================================== */
/* Granularidad de BLOQUE: una sola pieza reutilizable (no una sesión)          */
/* ========================================================================== */

/**
 * Volumen típico (m) de UN bloque suelto según su rol, calibrado por nivel. Un
 * bloque NO es una sesión: es una pieza (calentamiento, drill, serie principal,
 * pull, kick, vuelta a la calma). El main escala con el nivel; el resto es más
 * acotado. Sirve de objetivo blando cuando el coach no fija total_volume_m.
 */
export function defaultBlockVolume(role: SwimSegmentRole, levelN: number): number {
  const n = Math.max(1, Math.min(10, Math.round(levelN)));
  switch (role) {
    case "main":
      return 600 + (n - 1) * 200; // N1 600 … N10 2400
    case "warmup":
      return 300 + (n - 1) * 50; // N1 300 … N10 750
    case "cooldown":
      return 150 + (n - 1) * 30; // N1 150 … N10 420
    case "pull":
    case "kick":
      return 300 + (n - 1) * 80; // N1 300 … N10 1020
    case "drill":
    case "preset":
    default:
      return 200 + (n - 1) * 50; // N1 200 … N10 650
  }
}

/** Etiqueta legible del rol del bloque (para prompts en español). */
export function blockRoleLabel(role: SwimSegmentRole): string {
  switch (role) {
    case "warmup":
      return "calentamiento";
    case "drill":
      return "técnica / drill";
    case "preset":
      return "pre-serie / activación";
    case "main":
      return "serie principal";
    case "pull":
      return "brazada (pull)";
    case "kick":
      return "patada (kick)";
    case "cooldown":
      return "vuelta a la calma";
  }
}

/** ¿El rol implica intensidad real (Z3+)? Calentamiento/cooldown van suaves. */
function blockIsEasyRole(role: SwimSegmentRole): boolean {
  return role === "warmup" || role === "cooldown";
}

export interface SwimBlockParams {
  /** Rol/pieza a generar (warmup, drill, main, pull, kick, cooldown, preset). */
  role: SwimSegmentRole;
  /** Zona del bloque ("Z1".."Z8"). Para warmup/cooldown se fuerza suave. */
  zone_code: string;
  /** Objetivo/foco del catálogo (calibra el carácter del bloque). */
  objective_code: string;
  /** Nivel del atleta N1..N10 (calibra volumen y send-off). */
  level_n: number;
  /** Longitud de piscina (25 o 50). Default 25. */
  pool_length_m?: number;
  /** Volumen objetivo del bloque (m). Si se omite, se deriva de rol+nivel. */
  total_volume_m?: number;
  /** Material disponible (restringe lo que la IA puede usar). */
  equipment_available?: SwimEquipment[];
  /** Énfasis de estilo. */
  stroke_focus?: SwimStroke;
  /** Anti-repetición: firmas de bloques recientes a evitar (variedad). */
  avoid_signatures?: string[];
  /** Instrucciones libres del coach. */
  notes?: string;
  /** Código de la metodología activa del atleta (ancla el RAG). */
  methodologyCode?: string;
  /** Entreno semilla/plantilla: genera uno NUEVO inspirado en él (no lo ata). */
  seed?: SwimSeed;
  /** Semilla de la VARIEDAD (forma del main, menú de técnica). Ver `SwimGenParams`. */
  variety_seed?: number | string;
  /** Técnica GUARDADA del atleta o del grupo/mesociclo del turno. Ver `SwimGenParams`. */
  tecnica_guardada?: TecnicaNatacion | null;
  tecnica_de?: string | null;
  /** Memoria: ids de ejercicios de técnica usados hace poco (se evitan). */
  avoid_drill_ids?: string[];
}

export interface SwimBlockProposal {
  /** Rol de la pieza generada. */
  role: SwimSegmentRole;
  /** Estructura ensamblada (1-2 segmentos como mucho). */
  structure: WorkoutStructure;
  /** Segmentos tal cual (normalmente 1, 2 si el rol lo implica). */
  segments: SwimSegmentMeta[];
  rationale: string;
  total_volume_m: number;
  /** Firma del bloque (alimenta anti-repetición de la siguiente llamada). */
  signature: string;
  /** Ids de los ejercicios de técnica del repertorio que lleva (memoria). Opcional: los generadores inyectados en tests no lo dan. */
  drill_ids?: string[];
  warnings: string[];
  examples_used: number;
  /** Citas verificables del RAG que respaldan la generación (Fuentes). */
  citations: Citation[];
  /**
   * Lo que costó ESTA generación, para que el llamante lo pueda enseñar.
   * Opcional a propósito: un generador inyectado en tests no llama al modelo y
   * no tiene coste que declarar — y ahí `undefined` significa «no se sabe»,
   * que no es lo mismo que 0.
   */
  coste?: CosteDeLlamada | null;
}

/**
 * Firma normalizada de un bloque suelto (anti-repetición). A diferencia de
 * `mainSignature`, usa TODOS los segmentos del bloque (no filtra por rol main).
 */
export function blockSignature(segments: SwimSegmentMeta[]): string {
  return segments.map((s) => segmentSignature(s)).join("+");
}

/* -------------------------------------------------------------------------- */
/* REGLA DURA: una PIEZA = UNA serie (nunca dos alternativas apiladas)          */
/* -------------------------------------------------------------------------- */

/** Lo mínimo que necesita `enforceSingleSeriesPerBlock` de un segmento. */
interface SingleSeriesSegment {
  role: SwimSegmentRole;
  text: string;
  note?: string | null;
  equipment?: SwimEquipment[] | null;
}

/** ¿Este segmento se ofrece como UNA OPCIÓN entre varias (nota o notación)? */
function isAlternativeSegment(seg: SingleSeriesSegment): boolean {
  return mentionsAlternativeVariant(seg.note) || mentionsAlternativeVariant(seg.text);
}

/** ¿El segmento depende de material extra (palas, snorkel, aletas…)? */
function needsExtraEquipment(seg: SingleSeriesSegment): boolean {
  return (seg.equipment?.length ?? 0) > 0;
}

/**
 * Elige QUÉ alternativa sobrevive, en este orden de criterios:
 *  1. Las que tienen el ROL del bloque pedido (si alguna lo tiene): una pieza
 *     "main" debe quedarse con una serie principal, nunca con el drill que el
 *     LLM ofrecía como alternativa suelta.
 *  2. De entre esas, la PRIMERA que NO dependa de material extra.
 *  3. Si todas llevan material, la PRIMERA a secas.
 *
 * Por qué el material decide (criterio documentado a propósito, ver cabecera
 * de `enforceSingleSeriesPerBlock`): una pieza de biblioteca la ejecuta
 * cualquier atleta de ese nivel, y el material (snorkel/palas/aletas)
 * RESTRINGE esa reutilización — mientras que volver a añadirlo es trivial y ya
 * está soportado (`vary_swim_block`, "este bloque con snorkel"). Quedarse con
 * la variante sin material es por tanto la elección que menos información
 * destruye. El empate se rompe por ORDEN de emisión: la primera es la
 * propuesta principal del LLM.
 */
function pickSurvivingAlternative(
  segments: SingleSeriesSegment[],
  candidates: number[],
  blockRole: SwimSegmentRole,
): number {
  const sameRole = candidates.filter((i) => segments[i].role === blockRole);
  const pool = sameRole.length > 0 ? sameRole : candidates;
  return pool.find((i) => !needsExtraEquipment(segments[i])) ?? pool[0];
}

/** Deja el segmento sin las frases que ofrecían la disyuntiva ya resuelta. */
function withoutAlternativeMentions<T extends SingleSeriesSegment>(seg: T): T {
  const cleaned = stripAlternativeVariantMentions(seg.note);
  return { ...seg, note: cleaned.length > 0 ? cleaned : null } as T;
}

/**
 * REGLA DURA (determinista, NO una sugerencia del prompt): una pieza guardable
 * de tipo BLOQUE contiene UNA sola serie — nunca dos SERIES ALTERNATIVAS
 * apiladas como pasos secuenciales.
 *
 * Bug real que cierra (bloque `workout_blocks` #514, natación Z4 ·
 * desarrollo_progresion · N5): el LLM emitió `12x100Z4` con snorkel Y
 * `16x50Z4` sin material como DOS `repeat` de primer nivel, con la disyuntiva
 * escrita solo en las notas ("elige UNA de las dos variantes"). Esa nota es
 * TEXTO: para `summarizeWorkload` (y por tanto para ECO/TSS, el reparto de la
 * foto y lo que ve el atleta) la pieza son 12x100 + 16x50 = 2000 m de Z4,
 * **dosis doble silenciosa**. El validador de volumen lo OLIÓ (aviso "2000 m
 * se aleja >30% del objetivo (800 m)") pero no lo impidió: era un aviso, no
 * una guarda. Mismo espíritu que `capContinuousUmbral`/`ajustarAlObjetivo` —
 * el sistema IMPONE, no confía en que el LLM se porte bien.
 *
 * Dos detecciones complementarias (una semántica, otra estructural):
 *  R1 — ALTERNATIVAS MARCADAS (cualquier rol): ≥2 segmentos cuyo `note`/`text`
 *       usa fórmulas de elección (`mentionsAlternativeVariant`,
 *       `session-validity.ts` §6). Sobrevive UNA (`pickSurvivingAlternative`:
 *       rol del bloque → sin material → primera) y se le limpia la nota; el
 *       resto se descarta con aviso. Con <2 marcados NO hace nada (un único
 *       "variante con aletas" describe esa pieza, no una disyuntiva).
 *  R2 — DOS SERIES PRINCIPALES (estructural, sin depender de cómo lo redacte
 *       el LLM): ≥2 segmentos con `role === "main"`. Sobrevive el PRIMERO
 *       (aquí no hay señal de "variante de material" que interpretar: son dos
 *       mains apilados, y el primero es la propuesta principal — además es el
 *       que `applyMainPattern` reconstruye de forma determinista, ya
 *       dimensionado ÉL SOLO al volumen objetivo, con lo que cualquier main
 *       extra es sobredosis por construcción). Complementa la regla que ya
 *       existía en `assembleSwimBlock` (para roles que NO son main se
 *       descartan TODOS los "main"): faltaba justo el caso del bloque que SÍ
 *       es main.
 *
 * FUERA DE ALCANCE a propósito, DOS casos — y por la MISMA razón: varios
 * segmentos son ahí la forma normal, no una dosis doble.
 *
 *  (a) Las SESIONES completas (`assembleSwimStructure`): calentamiento +
 *      técnica + main + vuelta a la calma, con el volumen ya ajustado a lo
 *      pedido por `ajustarAlObjetivo`.
 *  (b) Los BLOQUES DE CALENTAMIENTO. Un calentamiento suyo son varias SERIES
 *      ENCADENADAS —se hacen TODAS, y el volumen es su suma—, que NO es lo
 *      mismo que dos alternativas apiladas. Medido en su histórico: el 93% de
 *      sus calentamientos llevan 2 o más series, mediana 2-3 (procedencia
 *      completa en `lib/ai/swim/warmup-series.ts`). Encadenar es su forma
 *      normal; apilar la misma serie en dos versiones es el bug.
 *
 * OJO: (b) exime del CONTRATO DE FORMA ("una pieza = una serie"), NO de R1.
 * Las alternativas apiladas siguen prohibidas también en un calentamiento, y
 * R1 sigue corriendo para todos los papeles: si el LLM emite dos series con
 * "elige una de las dos", una se descarta aunque el bloque sea un
 * calentamiento. Lo que cambia con (b) es lo que se le PIDE al modelo
 * (`buildSwimBlockPrompt`), no lo que esta guarda impone.
 *
 * PURA e IDEMPOTENTE: una segunda pasada sobre su propia salida es un no-op
 * (por eso puede aplicarse en el generador y otra vez en el ensamblador).
 */
export function enforceSingleSeriesPerBlock<T extends SingleSeriesSegment>(
  segments: T[],
  blockRole: SwimSegmentRole,
): { segments: T[]; warnings: string[] } {
  const warnings: string[] = [];
  let current = segments;

  // R1 — alternativas marcadas en la nota/notación.
  const alternatives = current.flatMap((seg, i) => (isAlternativeSegment(seg) ? [i] : []));
  if (alternatives.length >= 2) {
    const keep = pickSurvivingAlternative(current, alternatives, blockRole);
    const drop = new Set(alternatives.filter((i) => i !== keep));
    for (const i of drop) {
      warnings.push(
        `Alternativa apilada descartada: "${current[i].text}". Un bloque es UNA pieza con UNA serie: ` +
          `apilarlas las SUMA como dosis doble (la disyuntiva solo vivía en la nota). ` +
          `Si quieres ofrecer la otra opción, cuéntala en el chat o genera otra pieza aparte.`,
      );
    }
    current = current
      .map((seg, i) => (i === keep ? withoutAlternativeMentions(seg) : seg))
      .filter((_, i) => !drop.has(i));
  }

  // R2 — dos series principales apiladas (detección estructural).
  const mains = current.flatMap((seg, i) => (seg.role === "main" ? [i] : []));
  if (mains.length >= 2) {
    const drop = new Set(mains.slice(1));
    for (const i of drop) {
      warnings.push(
        `Segunda serie principal descartada: "${current[i].text}". Un bloque "${blockRole}" tiene UNA sola ` +
          `serie principal; dos se sumarían como dosis doble.`,
      );
    }
    current = current.filter((_, i) => !drop.has(i));
  }

  return { segments: current, warnings };
}

/**
 * Ensambla un BLOQUE suelto a partir de la salida del LLM. Reusa la misma
 * lógica que `assembleSwimStructure` (parseo + inyección de metadatos) pero
 * valida que la pieza no se desborde a una sesión: para roles que NO son main
 * NO debe aparecer un segmento "main", y en ningún caso sobreviven dos series
 * alternativas apiladas (`enforceSingleSeriesPerBlock`). Devuelve avisos no
 * bloqueantes.
 */
export function assembleSwimBlock(
  out: SwimAssembleInput,
  role: SwimSegmentRole,
): AssembledSwim {
  // Para piezas que no son la serie principal, descartamos cualquier "main"
  // que el LLM intente colar (eso convertiría el bloque en media sesión).
  const roleFiltered =
    role === "main"
      ? out.segments
      : out.segments.filter((s) => s.role !== "main");
  const dropped = out.segments.length - roleFiltered.length;
  // REGLA DURA: una pieza = UNA serie. Aquí actúa como red para TODOS los
  // llamadores del ensamblador (variación de bloque, evals, tests); en
  // `generateSwimBlock` se aplica ANTES de `applyMainPattern` (ver allí) y
  // esta segunda pasada es entonces un no-op (la función es idempotente).
  const single = enforceSingleSeriesPerBlock(roleFiltered, role);
  const { structure, warnings, accepted, mainSteps } = assembleSwimStructure({
    pool_length_m: out.pool_length_m,
    segments: single.segments,
  });
  warnings.push(...single.warnings);
  if (dropped > 0) {
    warnings.push(
      `Se ignoró ${dropped} parte(s) "main": un bloque "${role}" es una pieza suelta, no una sesión.`,
    );
  }
  return { structure, warnings, accepted, mainSteps };
}

const SWIM_BLOCK_SYSTEM = `Eres un entrenador de natación experto. Generas UN SOLO BLOQUE reutilizable de natación (una "pieza"), NO una sesión completa. Una pieza es: calentamiento, técnica/drill, pre-serie, serie principal, pull (brazada), kick (patada) o vuelta a la calma. El coach la guardará como bloque reutilizable y la compondrá con otras.

REGLA CLAVE DE ALCANCE:
- Genera SOLO el bloque del rol pedido, autocontenido y reutilizable. NADA de añadir calentamiento + main + cooldown: eso es una sesión, no un bloque.
- CUÁNTAS SERIES depende del PAPEL, y son dos casos DISTINTOS:
  · CALENTAMIENTO ("warmup"): es un BLOQUE COMPLETO con VARIAS SERIES ENCADENADAS (soltar → técnica/material → progresivos), emitidas como segmentos separados. Un calentamiento de UNA sola serie plana NO es lo que escribe este entrenador: el 93% de los suyos llevan 2 o más, y su típico son 2-3. La tarea te dirá cuántas.
  · CUALQUIER OTRO PAPEL (main, pull, kick, drill, preset, cooldown): es UNA pieza, UNA serie. Como mucho 2 segmentos, y solo si el propio rol lo implica.
- Nunca un main acompañado de cooldown salvo que el rol sea "main".
- Si el rol NO es "main", NO emitas ningún segmento con role "main".

NUNCA DOS VERSIONES DE LA MISMA SERIE (regla DURA, el sistema la impone, para TODOS los papeles — también el calentamiento):
- Los segmentos que emitas se EJECUTAN TODOS, uno detrás de otro: son trabajo SUMADO, no un menú. Todo lo que emitas cuenta en el volumen, en la carga (ECO/TSS) y en lo que hará el atleta. Por eso ENCADENAR series distintas está bien (se hacen todas, y el volumen es su suma) y APILAR la misma serie dos veces no.
- PROHIBIDO apilar DOS versiones del mismo trabajo (con material / sin material, corta / larga, "opción A" / "opción B") y dejar la elección en la nota: escribir "elige UNA de las dos variantes" NO evita que el motor las sume — es DOSIS DOBLE. El sistema descarta la sobrante automáticamente, así que la pierdes.
- Si quieres ofrecer una alternativa: elige TÚ una para la pieza (por defecto, la que NO dependa de material extra: es la reutilizable por cualquier atleta) y menciona la otra en UNA frase del "rationale". El coach puede pedir esa otra versión después como pieza aparte.

FORMATO DE CADA SEGMENTO (igual que el catálogo del coach):
- "text": SOLO notación numérica, SIN palabras de estilo ni material.
  · "8x100Z3 c/1'45" = 8 repes de 100m en Z3, salida cada 1'45".
  · "r=15\"" recupero intra-rep · "R=200Z1" recupero de serie · anidados "3x(4x50Z6 c/50\")R=100Z1".
  · "'"=minutos, "\\""=segundos. La distancia desnuda son METROS.
- El ESTILO, el MODO y el MATERIAL van en campos estructurados aparte:
  · stroke: crol | espalda | braza | mariposa | estilos.
  · mode: nado | patada | brazada | tecnica.
  · equipment: lista de palas, pull_buoy, aletas, tabla, banda, snorkel, paracaidas.
- "note": detalle técnico libre (nombre del drill, matiz). Opcional.

NOTACIÓN ACEPTADA (emítela SIEMPRE así; el parser la exige):
- ACEPTADO: "8x100Z3 c/1'45" · "10x50Z4 r=20\"" · "4x(25+25)Z1 c/1'10" · "400Z1".
- Trabajo por tramos dentro de una repe → SIEMPRE Nx(A+B): "4x(25+25)Z2 r=15\""; zona/salida del grupo pegadas tras el paréntesis ("Nx(A+B)Zn c/T"). Salida "c/" minúscula; "r=" intra, "R=" serie. Zona pegada a la distancia (100Z3).
- PROHIBIDO en "text": palabras ("derecha", "drill", "palas"…) o símbolos sueltos: rompen el parser y descartan el bloque. Todo matiz va en stroke/mode/equipment/note.

REGLAS DE CALIDAD:
- Calentamiento y vuelta a la calma SIEMPRE suaves (Z1-Z2), sin material de carga (nada de palas/paracaídas).
- Si la pieza es la SERIE PRINCIPAL (main): NADA de ejercicios de técnica dentro (regla del entrenador: en la parte fuerte no se hace técnica). mode "nado" (o "brazada"/"patada" con su material) y la "note" sin ejercicios; la técnica va en un bloque de técnica o en el calentamiento.
- MATERIAL COHERENTE (máx. 2 equipos por serie): kick → tabla; pull → pull_buoy. PROHIBIDO palas+snorkel, palas+tabla, pull_buoy+tabla, y ≥3 equipos. Si pones equipment, pon el mode acorde (no equipment sin mode). Brazada+palas (sin pull_buoy) es legítimo.
- Respeta el MATERIAL DISPONIBLE: no uses material fuera de la lista si se da una.
- send-off "c/" SIEMPRE mayor que el tiempo de nado del intervalo (un 50 NUNCA sale c/0'20). Descansos cortos van con "r=" (descanso), no con "c/" (salida). PISO POR ZONA — nunca lo cruces (docs/metodologias/umbral-natacion-z4.md §5): Z3 no baja de 10" reales de descanso, Z4 no baja de ~10-15" según la distancia de la repe. Prescribe el descanso primero y DERIVA "c/" de él, no al revés: una salida copiada de un ritmo de umbral (Z4) y aplicada a una repetición de Z3 es exactamente el bug que dejó descanso negativo en una escalera real del catálogo.
- Ajusta send-off y volumen al NIVEL del atleta. Acércate al volumen objetivo del bloque (±15%).
- VARIEDAD: evita reproducir las firmas de bloques recientes que se te indiquen.
- Imita el estilo de notación de los ejemplos reales del coach.
- rationale en español, 1 frase. Si te apoyas en el CONOCIMIENTO METODOLÓGICO DE REFERENCIA que se te dé, CÍTALO de forma natural y textual en el rationale: nombra la fuente entre corchetes tal cual aparece en su encabezado (p.ej. "según [Título · Heading]…") o entrecomilla la frase clave. NUNCA inventes fuentes ni cites nada que no esté en esa sección.`;

export function buildSwimBlockPrompt(
  p: SwimBlockParams,
  volumeTarget: number,
  poolLen: number,
  examples: SwimExample[],
  ragResults: RagReference[],
  /** Sección del menú de técnica (`techniqueMenuPromptSection`); vacía = sin menú. */
  techniqueSection = "",
): string {
  const examplesSection =
    examples.length === 0
      ? "(sin ejemplos)"
      : examples.map((e, i) => `${i + 1}. [${e.zone} ${e.obj}] ${e.text}`).join("\n");

  const easy = blockIsEasyRole(p.role);
  const zoneLine = easy
    ? `Z1-Z2 (es ${blockRoleLabel(p.role)}: siempre suave)`
    : `${p.zone_code} (fija)`;

  let prompt = `## Bloque objetivo (UNA pieza reutilizable, NO una sesión)
- Rol/pieza: ${blockRoleLabel(p.role)} (role="${p.role}")
- Zona: ${zoneLine}
- Objetivo/foco: ${objectiveName(p.objective_code)}
- Nivel del atleta: N${p.level_n}
- Piscina: ${poolLen} m
- Volumen objetivo del bloque: ~${volumeTarget} m`;

  if (p.stroke_focus) prompt += `\n- Énfasis de estilo: ${p.stroke_focus}`;
  if (p.equipment_available && p.equipment_available.length > 0) {
    prompt += `\n- Material DISPONIBLE (usa solo de aquí): ${p.equipment_available.join(", ")}`;
  } else {
    prompt += `\n- Material: cualquiera disponible.`;
  }
  if (p.notes) prompt += `\n- Notas del coach: ${p.notes}`;

  if (p.avoid_signatures && p.avoid_signatures.length > 0) {
    prompt += `\n\n## Bloques recientes a EVITAR (busca variedad)\n${p.avoid_signatures
      .map((s) => `- ${s}`)
      .join("\n")}`;
  }

  // Entreno semilla/plantilla PRIORITARIO (antes de los ejemplos del catálogo).
  prompt += buildSeedSection(p.seed);

  prompt += `\n\n## Sets reales del coach (imita su estilo de notación)\n${examplesSection}`;

  prompt += buildReferenceSection(ragResults);

  prompt += techniqueSection;

  // La FORMA depende del PAPEL. Un calentamiento suyo son varias series
  // ENCADENADAS (medido: 93% llevan 2+, mediana 2-3 — ver `warmup-series.ts`);
  // el resto de papeles siguen siendo UNA pieza. Antes esta línea pedía
  // "1-2 segmentos … UNA sola serie" para todos por igual, y ese contrato es
  // el que dejaba los calentamientos planos ("no es nada complejo", él).
  // La prohibición de APILAR ALTERNATIVAS se mantiene en los dos casos.
  const forma =
    p.role === "warmup"
      ? instruccionDeSeries(volumeTarget)
      : `Emítelo como 1-2 segmentos. UNA sola serie: no apiles dos versiones alternativas del mismo trabajo (se SUMARÍAN); si tienes una alternativa, dila en una frase del rationale.`;

  prompt += `\n\n## Tarea
Genera SOLO el bloque "${p.role}" (${blockRoleLabel(p.role)}), autocontenido y reutilizable, con stroke/mode/equipment estructurados y notación numérica limpia en "text". ${forma} ${
    p.role === "main"
      ? `Zona principal ${p.zone_code} (fija).`
      : easy
        ? "Zona suave Z1-Z2."
        : `Trabaja en ${p.zone_code}.`
  } NO generes una sesión completa.${
    ragResults && ragResults.length > 0
      ? ` Si te apoyas en el conocimiento de referencia, cítalo textualmente en el rationale (nombra la fuente entre corchetes tal cual su encabezado).`
      : ""
  }`;

  return prompt;
}

export async function generateSwimBlock(
  supabase: Db,
  params: SwimBlockParams,
  opts: {
    timeoutMs?: number;
    modelId?: string;
    usageTool?: string;
    /**
     * Usuario al que imputar el gasto. SOLO hace falta desde los harnesses de
     * `scripts/eval/`: `recordAiUsage` resuelve el usuario del contexto de
     * request y, fuera de él, se rinde EN SILENCIO — así que toda generación
     * lanzada desde un script quedaba sin registrar y su coste, invisible.
     * Mismo parámetro y misma razón que en `generateColumnProposal`.
     */
    usageUserId?: string | null;
    /** Metadatos mezclados en `ai_usage.metadata` (p.ej. `{ run_id }`). */
    usageMetadata?: Record<string, unknown> | null;
  } = {},
): Promise<SwimBlockProposal> {
  const poolLen = params.pool_length_m ?? 25;
  const volumeTarget =
    params.total_volume_m ?? defaultBlockVolume(params.role, params.level_n);
  // Para warmup/cooldown la zona efectiva de búsqueda de ejemplos es suave.
  const exampleZone = blockIsEasyRole(params.role) ? "Z1" : params.zone_code;

  const [examples, ragChunks] = await Promise.all([
    fetchSwimExamples(supabase, exampleZone, params.objective_code),
    searchKnowledge(
      `natación ${blockRoleLabel(params.role)} ${objectiveName(params.objective_code)} ${params.zone_code}`,
      { matchCount: 3, sport: SWIM_SPORT_CODE, methodology: params.methodologyCode },
    ),
  ]);
  const citations = buildCitations(ragChunks);

  // TÉCNICA: mismo menú + cierre que la sesión (ver `generateSwimSession`). El
  // menú solo va al prompt en las piezas que llevan técnica (técnica y
  // calentamiento); el cierre se aplica a cualquier segmento técnico.
  const technique = techniqueTargetFor(params.notes, params.tecnica_guardada, params.tecnica_de);
  const techniqueMenu: SwimDrill[] = techniqueMenuFor({
    carencias: technique.carencias,
    equipmentAvailable: params.equipment_available,
    avoidIds: params.avoid_drill_ids,
    seed: params.variety_seed,
  });
  const withTechnique = params.role === "drill" || params.role === "warmup";

  {
    const { object, usage } = await generateSwimObject({
      model: opts.modelId ? modeloPorId(opts.modelId) : modelFor("swim_session"),
      schema: SwimSessionOutputSchema,
      system: SWIM_BLOCK_SYSTEM,
      prompt: buildSwimBlockPrompt(
        params,
        volumeTarget,
        poolLen,
        examples,
        ragChunks,
        withTechnique ? techniqueMenuPromptSection(techniqueMenu, technique.carencias, technique.origen) : "",
      ),
      timeoutMs: opts.timeoutMs,
    });

    const coste = await recordAiUsage({
      task: "swim_session",
      tool: opts.usageTool ?? null,
      usage,
      model: opts.modelId ? claveDeModelo(opts.modelId) : undefined,
      supabase,
      userId: opts.usageUserId ?? undefined,
      metadata: opts.usageMetadata ?? undefined,
    });

    object.pool_length_m = poolLen;

    // REGLA DURA: una pieza = UNA serie (nunca dos alternativas apiladas). Va
    // ANTES de `applyMainPattern` a propósito: así la notación determinista
    // aterriza sobre la variante que SOBREVIVE (si no, se reconstruiría el
    // main de una alternativa que luego se descarta, y el bloque acabaría con
    // la notación libre del LLM). Ver `enforceSingleSeriesPerBlock`.
    const singleSeries = enforceSingleSeriesPerBlock(object.segments, params.role);
    object.segments = singleSeries.segments;
    // La técnica NO va en el principal (ver `generateSwimSession`).
    const outOfMain = keepTechniqueOutOfMain(object.segments);
    object.segments = outOfMain.segments;

    // F1 (entrenos-complejos): si el bloque pedido ES la serie principal, se
    // CONSTRUYE (roto/pirámide/compuesto/progresivo por nivel+objetivo) en vez
    // de dejarla en prosa libre del LLM. Para el resto de roles no aplica.
    if (params.role === "main") {
      object.segments = applyMainPattern(object.segments, {
        levelN: params.level_n,
        objectiveCode: params.objective_code,
        zone: params.zone_code,
        poolLenM: poolLen,
        // El bloque ES el main: el volumen que pidió el COACH dimensiona la
        // serie que se construye, no solo el prompt (si no, el patrón cae al
        // volumen del nivel y el aviso de abajo dispara contra nosotros
        // mismos). Se pasa `params.total_volume_m` CRUDO, no `volumeTarget`:
        // sin objetivo del coach queda `undefined` y `mainPatternForLevel`
        // sigue derivándolo de `mainVolumeForLevel` (comportamiento previo).
        targetVolumeM: params.total_volume_m,
        avoidSignatures: params.avoid_signatures,
        seed: params.variety_seed,
        equipmentAvailable: params.equipment_available,
        strokeFocus: params.stroke_focus,
      });
    }

    const drills = enforceRepertoireDrills(object.segments, {
      offered: techniqueMenu,
      carencias: technique.carencias,
      equipmentAvailable: params.equipment_available,
      avoidIds: params.avoid_drill_ids,
      seed: params.variety_seed,
    });
    object.segments = drills.segments;

    const assembled = assembleSwimBlock(object, params.role);
    // Tope de continuo en Z4+ (§4): ningún tirón >800 m sobrevive al ensamblado.
    const capped = capContinuousUmbral(assembled.structure, poolLen);
    const structure = capped.structure;
    const warnings = [
      ...(technique.aviso && withTechnique ? [technique.aviso] : []),
      ...singleSeries.warnings,
      ...outOfMain.warnings,
      ...drills.warnings,
      ...assembled.warnings,
      ...capped.warnings,
    ];
    const accepted = assembled.accepted;
    const total = summarizeWorkload(structure).total_distance_m;

    if (total > 0 && Math.abs(total - volumeTarget) / volumeTarget > 0.3) {
      warnings.push(
        `Volumen del bloque ${total} m se aleja >30% del objetivo (${volumeTarget} m).`,
      );
    }
    const equipWarn = equipmentCrossCheckWarning(structure, params.equipment_available);
    if (equipWarn) warnings.push(equipWarn);

    // Segmentos = los que el ensamblador aceptó (no la salida cruda del LLM).
    const segments = accepted;

    return {
      role: params.role,
      structure,
      segments,
      rationale: object.rationale,
      total_volume_m: total,
      signature: blockSignature(segments),
      drill_ids: drillIdsInSegments(segments),
      warnings,
      examples_used: examples.length,
      citations,
      coste,
    };
  }
}

/* ========================================================================== */
/* Variación de UN bloque suelto (cambio de foco/material, mismo rol/intención)  */
/* ========================================================================== */

export interface SwimBlockVariationParams {
  /** Estructura del bloque base (pieza a variar). */
  baseStructure: WorkoutStructure;
  baseDescription?: string;
  /** Rol del bloque (se preserva: un warmup sigue siendo warmup). */
  role: SwimSegmentRole;
  /** Cambio pedido: foco/material ("con aletas", "enfocado a respiración"). */
  focus: string;
  level_n?: number;
  pool_length_m?: number;
  equipment_available?: SwimEquipment[];
  /** Código de la metodología activa del atleta (ancla el RAG). */
  methodologyCode?: string;
}

export interface SwimBlockVariationProposal {
  role: SwimSegmentRole;
  structure: WorkoutStructure;
  segments: SwimSegmentMeta[];
  rationale: string;
  total_volume_m: number;
  signature: string;
  warnings: string[];
  examples_used: number;
  /** Citas verificables del RAG que respaldan la generación (Fuentes). */
  citations: Citation[];
}

const SWIM_BLOCK_VARIATION_SYSTEM = `Eres un entrenador de natación experto. Te dan UN BLOQUE base (una pieza: calentamiento, drill, serie principal, pull, kick o vuelta a la calma) y un CAMBIO pedido por el coach (foco técnico o material, p.ej. "este calentamiento con aletas", "este cooldown enfocado a respiración"). Tu tarea es producir UNA VARIANTE del MISMO bloque, preservando su ROL y su INTENCIÓN (mismo tipo de pieza, volumen y zona parecidos), aplicando el cambio.

REGLAS:
- El resultado sigue siendo UN bloque del mismo rol, NO una sesión. Genera SOLO ese bloque (1-2 segmentos). Si el rol NO es "main", no emitas segmentos "main".
- UNA SOLA SERIE POR PIEZA: todo lo que emitas se EJECUTA y SE SUMA (volumen, ECO/TSS). PROHIBIDO apilar dos versiones del mismo trabajo (con/sin material, corta/larga) dejando la elección en la nota — es dosis doble y el sistema descarta la sobrante. Si tienes una alternativa, elige una (por defecto la que NO dependa de material extra) y menciona la otra en una frase del "rationale".
- Mantén el carácter del bloque: un calentamiento sigue suave (Z1-Z2), un main mantiene su zona, un kick sigue siendo patada. Cambia lo que pide el coach (material, estilo, matiz técnico), no el rol.
- "text": EXCLUSIVAMENTE notación numérica (PROHIBIDO escribir palabras dentro de "text": rompe el parser y se descarta). Formas válidas: "8x50Z2 r=20\"", "4x(25+25)Z2 r=15\"", "6x50Z2 c/1'10". Trabajo por tramos dentro de una repe SIEMPRE como Nx(A+B), con zona/salida del grupo tras el paréntesis ("Nx(A+B)Zn c/T"); "c/" minúscula, "r=" intra / "R=" serie, zona pegada a la distancia. El estilo/modo/material va en campos estructurados (stroke/mode/equipment); el nombre del drill va en "note".
- MATERIAL COHERENTE (máx. 2 equipos por serie): kick→tabla, pull→pull_buoy. PROHIBIDO palas+snorkel, palas+tabla, pull_buoy+tabla, ≥3 equipos; si pones equipment pon el mode acorde. Brazada+palas (sin pull_buoy) es legítimo. Respeta el material disponible si se da. send-off "c/" siempre mayor que el tiempo de nado; descansos cortos con "r=".
- rationale en español, 1 frase, explicando el cambio aplicado. Si te apoyas en el CONOCIMIENTO TÉCNICO DE REFERENCIA que se te dé, CÍTALO de forma natural y textual en el rationale: nombra la fuente entre corchetes tal cual aparece en su encabezado (p.ej. "según [Título · Heading]…") o entrecomilla la frase clave. NUNCA inventes fuentes ni cites nada que no esté en esa sección.`;

export function buildSwimBlockVariationPrompt(
  p: SwimBlockVariationParams,
  baseText: string,
  baseZone: string | null,
  baseVol: number,
  poolLen: number,
  examples: SwimExample[],
  ragResults: RagReference[],
): string {
  const examplesSection =
    examples.length === 0
      ? "(sin ejemplos)"
      : examples.map((e, i) => `${i + 1}. [${e.zone} ${e.obj}] ${e.text}`).join("\n");

  let prompt = `## Bloque base — MISMO rol e intención
- Rol/pieza: ${blockRoleLabel(p.role)} (role="${p.role}")
- Notación base: ${baseText}
- Zona dominante: ${baseZone ?? "(?)"} · Volumen base: ${baseVol} m

## Cambio pedido por el coach
${p.focus}

## Contexto
- Piscina: ${poolLen} m${p.level_n ? ` · Nivel: N${p.level_n}` : ""}`;

  if (p.equipment_available && p.equipment_available.length > 0) {
    prompt += `\n- Material DISPONIBLE (usa solo de aquí): ${p.equipment_available.join(", ")}`;
  }

  prompt += `\n\n## Sets reales del coach (imita su notación)\n${examplesSection}`;

  prompt += buildReferenceSection(ragResults, "CONOCIMIENTO TÉCNICO DE REFERENCIA");

  prompt += `\n\n## Tarea
Genera UNA variante del bloque "${p.role}" (${blockRoleLabel(p.role)}) aplicando el cambio pedido, preservando rol e intención (volumen y zona parecidos: ~${baseVol} m${baseZone ? `, ${baseZone}` : ""}). 1-2 segmentos, notación numérica limpia, stroke/mode/equipment estructurados. NO generes una sesión.${
    ragResults && ragResults.length > 0
      ? ` Si te apoyas en el conocimiento de referencia, cítalo textualmente en el rationale (nombra la fuente entre corchetes tal cual su encabezado).`
      : ""
  }`;

  return prompt;
}

export async function generateSwimBlockVariation(
  supabase: Db,
  params: SwimBlockVariationParams,
  opts: { timeoutMs?: number; modelId?: string; usageTool?: string } = {},
): Promise<SwimBlockVariationProposal> {
  const poolLen = params.pool_length_m ?? params.baseStructure.pool_length_m ?? 25;
  const baseZone = dominantZone(params.baseStructure);
  const baseVol = baseZone
    ? zoneVolume(params.baseStructure, baseZone)
    : totalDistance(params.baseStructure);
  const baseText =
    params.baseDescription?.trim() ||
    `${baseZone ?? ""} ${baseVol} m (bloque base)`.trim();

  const exampleZone = blockIsEasyRole(params.role) ? "Z1" : baseZone ?? "Z2";
  const [examples, ragChunks] = await Promise.all([
    fetchSwimExamples(supabase, exampleZone, ""),
    searchKnowledge(
      `natación ${blockRoleLabel(params.role)} ${params.focus}`,
      { matchCount: 3, sport: SWIM_SPORT_CODE, methodology: params.methodologyCode },
    ),
  ]);
  const citations = buildCitations(ragChunks);

  {
    const { object, usage } = await generateSwimObject({
      model: opts.modelId ? modeloPorId(opts.modelId) : modelFor("swim_session"),
      schema: SwimSessionOutputSchema,
      system: SWIM_BLOCK_VARIATION_SYSTEM,
      prompt: buildSwimBlockVariationPrompt(
        params,
        baseText,
        baseZone,
        baseVol,
        poolLen,
        examples,
        ragChunks,
      ),
      timeoutMs: opts.timeoutMs,
    });

    await recordAiUsage({
      task: "swim_session",
      tool: opts.usageTool ?? null,
      usage,
      model: opts.modelId ? claveDeModelo(opts.modelId) : undefined,
      supabase,
    });

    object.pool_length_m = poolLen;

    const { structure, warnings, accepted } = assembleSwimBlock(object, params.role);
    const total = summarizeWorkload(structure).total_distance_m;
    if (isBlockVolumeOffTarget(total, baseVol)) {
      warnings.push(
        `La variación del bloque se desvió del volumen base (${total} m vs ~${baseVol} m): preserva el tamaño de la pieza.`,
      );
    }
    const equipWarn = equipmentCrossCheckWarning(structure, params.equipment_available);
    if (equipWarn) warnings.push(equipWarn);

    // Segmentos = los que el ensamblador aceptó (no la salida cruda del LLM).
    const segments = accepted;

    return {
      role: params.role,
      structure,
      segments,
      rationale: object.rationale,
      total_volume_m: total,
      signature: blockSignature(segments),
      warnings,
      examples_used: examples.length,
      citations,
    };
  }
}

/* ========================================================================== */
/* ESCALERA de peldaños de NATACIÓN (fraccionado → continuo), robusta           */
/* ========================================================================== */

export interface SwimLadderParams {
  /** Zona del esfuerzo principal ("Z1".."Z8"), fija en todos los peldaños. */
  zone_code: string;
  objective_code: string;
  level_n: number;
  /** Peldaño 1 de referencia (el MAIN más fraccionado). Define el volumen objetivo. */
  target_text: string;
  /** Nº de peldaños (por defecto 10). */
  count?: number;
  pool_length_m?: number;
  /** Código de la metodología activa del atleta (ancla el RAG). */
  methodologyCode?: string;
}

export interface SwimLadderStep {
  peldano: number;
  text: string;
  /** Volumen (m) del peldaño tras normalizar y redondear a piscina. */
  volume_m: number;
}

export interface SwimLadderProposal {
  peldanos: SwimLadderStep[];
  rationale: string;
  /** Volumen objetivo (m) derivado del peldaño de referencia. */
  target_volume_m: number;
  examples_used: number;
  citations: Citation[];
  warnings: string[];
}

/**
 * Redondea TODA distancia de la notación de nado a un múltiplo de piscina
 * (25/50): un `20x115Z6` es IN-NADABLE (115 no cabe en pileta). Redondea solo
 * los números que preceden a una zona `Z\d` (las distancias, incluida la
 * recuperación por distancia `R=100Z1`); NO toca reps (antes de `x`), tiempos
 * (`r=45"`, `c/1'30`) ni la zona. Es la salvaguarda que le FALTABA a la escalera
 * de natación: el generador genérico colaba distancias no-nadables (115, 230,
 * 571…), el parser las aceptaba a medias y la escalera reventaba.
 */
export function roundSwimDistancesToPool(text: string, poolLen = 25): string {
  const unit = poolLen === 50 ? 50 : 25;
  return text.replace(
    /(\d+)(\s*[Zz][1-8])/g,
    (_m, d, z) => `${Math.max(unit, Math.round(Number(d) / unit) * unit)}${z}`,
  );
}

/** Normaliza + redondea a piscina + parsea un peldaño; devuelve texto saneado y volumen. */
function sanitizeSwimPeldano(
  raw: string,
  poolLen: number,
): { text: string; volume_m: number; parsed: boolean } {
  const parsedOk = (x: ReturnType<typeof parseWorkoutDescription>) =>
    x.status === "parsed" && !!x.structure && isValidStructure(x.structure) && x.structure.steps.length > 0;

  // repairBrokenGroupNotation ANTES de normalizar: un peldaño es notación LLM
  // libre igual que un segmento de sesión — misma vulnerabilidad al Nx(A+B)Zn
  // r=R roto (ver cabecera de la función). No-op si no matchea.
  let text = roundSwimDistancesToPool(normalizeNotation(repairBrokenGroupNotation(raw)), poolLen);
  let r = parseWorkoutDescription(text, "natacion");
  if (!parsedOk(r)) {
    // FALLBACK: repara (material inline, sub-series sin `+`) y reintenta.
    const repaired = roundSwimDistancesToPool(
      normalizeNotation(repairNotation(repairBrokenGroupNotation(raw))),
      poolLen,
    );
    const r2 = parseWorkoutDescription(repaired, "natacion");
    if (parsedOk(r2)) {
      text = repaired;
      r = r2;
    }
  }
  const parsed = parsedOk(r);
  const volume_m = parsed && r.structure ? summarizeWorkload(r.structure).total_distance_m : 0;
  return { text, volume_m, parsed };
}

const SwimLadderStepSchema = z.object({
  peldano: z.number().int(),
  text: z.string().min(1).max(400),
});
const SwimLadderOutputSchema = z.object({
  peldanos: z.array(SwimLadderStepSchema).min(1),
  rationale: z.string().min(1),
});

const SWIM_LADDER_SYSTEM = `Eres un entrenador de NATACIÓN experto. Generas la ESCALERA de peldaños (1..N) de una SERIE PRINCIPAL de natación: N versiones del MISMO trabajo (mismo volumen total en la misma zona) ordenadas de FRACCIONADO (peldaño 1) a CONTINUO (peldaño N).

REGLA 1 — DISTANCIAS DE PISCINA (lo más importante):
- TODA distancia debe ser NADABLE: múltiplo del largo de piscina. Usa SOLO: 25, 50, 75, 100, 150, 200, 300, 400, 500, 600, 800, 1000, 1500, 2000…
- PROHIBIDO distancias que no caben en pileta (115, 230, 460, 571, 1150, 1600, 3200…). Un nadador no puede parar a mitad de pileta.

REGLA 2 — MISMO VOLUMEN, MISMA ZONA:
- Cada peldaño acumula ~el MISMO volumen total en la zona de esfuerzo (el del peldaño de referencia). Ajusta reps × distancia para cuadrarlo CON distancias nadables (una diferencia pequeña por redondeo de pileta es aceptable).
- La ZONA del esfuerzo es FIJA (la de referencia). No la cambies.

REGLA 3 — PROGRESIÓN FRACCIONADO → CONTINUO:
- Peldaño 1 = MÁS fraccionado (muchas repes cortas, más descanso). Peldaño N = MÁS continuo (bloque(s) largo(s), menos descanso).
- Al subir de peldaño: la distancia por repetición NO decrece y el nº de repes NO crece. Si dos peldaños comparten estructura, el posterior BAJA el descanso — pero NUNCA por debajo del PISO ejecutable de la zona (docs/metodologias/umbral-natacion-z4.md §5: Z3 no baja de 10" reales, Z4 no baja de ~10-15" según distancia). Si bajar más el descanso lo dejaría en cero, negativo, o bajo ese piso, sube la dificultad del peldaño siguiente por la OTRA vía (menos repes, más continuidad) en vez de forzar el descanso — un peldaño con descanso imposible no es "el más difícil", es INEJECUTABLE.
- Usa formas de natación variadas (NO solo "Nx100"): sets compuestos "3x(200Z4 + 8x50Z4 c/1')", "2x(400Z4 r=20\" + 4x100Z4 r=15\")", pirámides "400+300+200+100", bloques con recuperación "R=100Z1" entre series.

NOTACIÓN (natación):
- SOLO notación numérica en "text" (PROHIBIDO palabras: rompe el parser). El estilo/material va aparte.
- Descansos "r=NN\"" (intra) / "R=NNN" (serie), send-off "c/M'SS", zona pegada a la distancia ("200Z4"). Descansos y send-offs en MÚLTIPLOS DE 5 s.
- SOLO la serie principal (bloque principal), sin calentamiento ni vuelta a la calma.

Devuelve un rationale en español (1-2 frases) explicando la estrategia de progresión.`;

function buildSwimLadderPrompt(
  p: SwimLadderParams,
  targetVol: number,
  poolLen: number,
  count: number,
  examples: SwimExample[],
  ragResults: RagReference[],
): string {
  const examplesSection =
    examples.length === 0
      ? "(sin ejemplos)"
      : examples.map((e, i) => `${i + 1}. [${e.zone} ${e.obj}] ${e.text}`).join("\n");

  let prompt = `## Serie principal objetivo
- Zona: ${p.zone_code} (fija) · Objetivo: ${objectiveName(p.objective_code)} · Nivel: N${p.level_n} · Piscina: ${poolLen} m
- Peldaño 1 (referencia, el más fraccionado): ${p.target_text}
- Volumen objetivo en zona: ~${targetVol} m (cada peldaño debe acumular ~esto, con distancias nadables)

## Sets reales del coach (imita su notación de natación)
${examplesSection}`;

  prompt += buildReferenceSection(ragResults, "CONOCIMIENTO METODOLÓGICO DE REFERENCIA");

  prompt += `\n\n## Tarea
Genera ${count} peldaños (1 = más fraccionado, ${count} = continuo) de la MISMA serie principal, mismo volumen (~${targetVol} m) en ${p.zone_code}, con distancias SIEMPRE nadables (múltiplos de ${poolLen === 50 ? "50" : "25"}). Progresión fraccionado→continuo. Añade un rationale de 1-2 frases.`;

  return prompt;
}

/**
 * Genera la ESCALERA de peldaños de una serie principal de NATACIÓN, reutilizando
 * la maquinaria endurecida del generador de nado (normalización + reparación +
 * parser de natación) y AÑADIENDO redondeo de distancias a piscina. A diferencia
 * del antiguo generador genérico de escaleras (retirado el 2026-10-14; rechazaba
 * vía schema estricto y rompía
 * en natación por las distancias in-nadables), aquí el schema es LAXO y la
 * validación es POSTERIOR y TOLERANTE (sanea y avisa, no rechaza), evitando el
 * timeout / "response did not match schema" que sufría el genérico con nado.
 */
export async function generateSwimLadder(
  supabase: Db,
  params: SwimLadderParams,
  opts: { timeoutMs?: number; modelId?: string; usageTool?: string } = {},
): Promise<SwimLadderProposal> {
  const poolLen = params.pool_length_m ?? 25;
  const count = params.count ?? 10;

  // Volumen objetivo = volumen del peldaño de referencia (en su zona si la lleva).
  const refParsed = parseWorkoutDescription(
    roundSwimDistancesToPool(normalizeNotation(params.target_text), poolLen),
    "natacion",
  );
  const refStructure =
    refParsed.status === "parsed" && refParsed.structure ? refParsed.structure : null;
  const refVol = refStructure
    ? zoneVolume(refStructure, params.zone_code) || summarizeWorkload(refStructure).total_distance_m
    : 0;
  const targetVol = refVol > 0 ? refVol : defaultBlockVolume("main", params.level_n);

  const [examples, ragChunks] = await Promise.all([
    fetchSwimExamples(supabase, params.zone_code, params.objective_code),
    searchKnowledge(
      `natación escalera peldaños ${objectiveName(params.objective_code)} ${params.zone_code}`,
      { matchCount: 3, sport: SWIM_SPORT_CODE, methodology: params.methodologyCode },
    ),
  ]);
  const citations = buildCitations(ragChunks);

  {
    // La escalera genera `count` peldaños de una vez: presupuesto de tiempo algo
    // mayor (120 s) que el resto, pero igual de acotado por el wrapper.
    const { object, usage } = await generateSwimObject({
      model: opts.modelId ? modeloPorId(opts.modelId) : modelFor("swim_session"),
      schema: SwimLadderOutputSchema,
      system: SWIM_LADDER_SYSTEM,
      prompt: buildSwimLadderPrompt(params, targetVol, poolLen, count, examples, ragChunks),
      timeoutMs: opts.timeoutMs ?? 120_000,
    });

    await recordAiUsage({
      task: "swim_session",
      tool: opts.usageTool ?? null,
      usage,
      model: opts.modelId ? claveDeModelo(opts.modelId) : undefined,
      supabase,
    });

    const warnings: string[] = [];
    const seen = new Set<number>();
    const peldanos: SwimLadderStep[] = [];
    for (const p of object.peldanos) {
      if (p.peldano < 1 || p.peldano > count || seen.has(p.peldano)) continue;
      const { text, volume_m, parsed } = sanitizeSwimPeldano(p.text, poolLen);
      if (!parsed) {
        warnings.push(`Peldaño ${p.peldano} no parseable tras saneado: "${p.text}".`);
        continue;
      }
      seen.add(p.peldano);
      peldanos.push({ peldano: p.peldano, text, volume_m });
    }
    peldanos.sort((a, b) => a.peldano - b.peldano);

    // Aviso NO bloqueante si un peldaño se desvía del volumen objetivo (tras redondeo).
    if (targetVol > 0) {
      for (const p of peldanos) {
        if (Math.abs(p.volume_m - targetVol) / targetVol > 0.15) {
          warnings.push(
            `Peldaño ${p.peldano}: ${p.volume_m} m se desvía >15% del objetivo (${targetVol} m).`,
          );
        }
      }
    }

    return {
      peldanos,
      rationale: object.rationale,
      target_volume_m: targetVol,
      examples_used: examples.length,
      citations,
      warnings,
    };
  }
}

export async function generateSwimVariation(
  supabase: Db,
  params: SwimVariationParams,
  opts: { timeoutMs?: number; modelId?: string; usageTool?: string } = {},
): Promise<SwimVariationProposal> {
  const poolLen = params.pool_length_m ?? params.baseStructure.pool_length_m ?? 25;
  const baseZone = dominantZone(params.baseStructure);
  const baseVol = baseZone ? zoneVolume(params.baseStructure, baseZone) : totalDistance(params.baseStructure);
  const targetTotal = correctiveSessionTarget(baseVol, params.level_n);
  const baseMainText =
    params.baseDescription?.trim() ||
    `${baseZone ?? ""} ${baseVol} m (estructura base)`.trim();

  const [examples, ragChunks] = await Promise.all([
    fetchSwimExamples(supabase, baseZone ?? "Z2", ""),
    searchKnowledge(`natación técnica corregir ${params.focus}`, {
      matchCount: 3,
      sport: SWIM_SPORT_CODE,
      methodology: params.methodologyCode,
    }),
  ]);
  const citations = buildCitations(ragChunks);

  {
    const { object, usage } = await generateSwimObject({
      model: opts.modelId ? modeloPorId(opts.modelId) : modelFor("swim_session"),
      schema: SwimSessionOutputSchema,
      system: SWIM_VARIATION_SYSTEM,
      prompt: buildSwimVariationPrompt(params, baseMainText, baseZone, baseVol, targetTotal, poolLen, examples, ragChunks),
      timeoutMs: opts.timeoutMs,
    });

    await recordAiUsage({
      task: "swim_session",
      tool: opts.usageTool ?? null,
      usage,
      model: opts.modelId ? claveDeModelo(opts.modelId) : undefined,
      supabase,
    });

    object.pool_length_m = poolLen;

    const assembled = assembleSwimVariation(object, params.baseStructure);
    // Tope de continuo en Z4+ (§4): ningún tirón >800 m sobrevive al ensamblado.
    const capped = capContinuousUmbral(assembled.structure, poolLen);
    const structure = capped.structure;
    const warnings = [...assembled.warnings, ...capped.warnings];
    const preserved_main = assembled.preserved_main;
    const accepted = assembled.accepted;
    const total = totalDistance(structure);
    if (isCorrectiveInflated(total, preserved_main.volume_m)) {
      warnings.push(
        `El trabajo correctivo infló el volumen (${total} m sobre un main de ${preserved_main.volume_m} m): recórtalo a ≤ ~2,5× el main.`,
      );
    }
    const equipWarn = equipmentCrossCheckWarning(structure, params.equipment_available);
    if (equipWarn) warnings.push(equipWarn);

    // Segmentos correctivos = los que el ensamblador aceptó (no la salida cruda
    // del LLM); el main del base no es un segmento generado.
    const segments = accepted;

    return {
      structure,
      segments,
      preserved_main,
      rationale: object.rationale,
      total_volume_m: total,
      warnings,
      examples_used: examples.length,
      citations,
    };
  }
}
