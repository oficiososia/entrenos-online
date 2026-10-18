/**
 * EDITAR UNA PARTE de una sesión de natación dejando el resto INTACTO.
 *
 *   "cámbiame solo la serie principal" · "este main con otro calentamiento"
 *   "regenera la técnica pero deja lo demás" · "quita el bloque de patada"
 *
 * FASE 1 del Swim Pro por partes: opera sobre la propuesta VIVA de la card (los
 * segmentos que el copiloto acaba de proponer o que el coach acaba de pegar).
 * NO toca persistencia — editar una `session_id` guardada necesita antes que el
 * rol de natación sobreviva al guardado, y eso es la fase 2.
 *
 * EL HUECO QUE CIERRA. Hasta ahora todo era sesión-entera (`generate_swim_session`,
 * `vary_swim_session`, `transform_swim_workout`) o pieza-huérfana
 * (`generate_swim_block`, `propose_swim_warmups`, que no saben qué hay
 * alrededor). Pedir otro main significaba tirar la sesión y rezar para que el
 * calentamiento que te gustaba volviera a salir.
 *
 * CÓMO SE GARANTIZA "DEJA LO DEMÁS". No con el prompt. La sesión se rebana en
 * partes con sus pasos (`sliceSegments`), se sustituye UNA en el array y se
 * vuelve a concatenar: el resto no se re-parsea ni se le enseña al modelo. Y
 * después se COMPRUEBA (`checkVerbatim`), porque un invariante que no se mide
 * es una intención.
 *
 * LAS TRES DECISIONES DEL COACH (2026-08-05), cableadas aquí:
 *  · Warmup obsoleto al cambiar el main → se AVISA y se propone AL LADO. Nunca
 *    cascada: no se pisa trabajo ya aprobado (`detectStaleParts`).
 *  · Volumen fuera del rango del nivel → se AVISA, no se reescala
 *    (`checkSessionVolume`).
 *  · Metros → si los dice, esos; si no, se toman los de la parte que había.
 *    Solo se PREGUNTA cuando no hay ni lo uno ni lo otro (parte nueva).
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { mensajeYRegistro } from "@/lib/errores-registro";
import {
  assembleSwimStructure,
  generateSwimBlock,
  type SwimSegmentMeta,
  type SwimSegmentRole,
} from "@/lib/ai/swim-generator";
import { mainPatternForLevel } from "@/lib/ai/swim/main-patterns";
import { transformSwimWorkout } from "@/lib/ai/swim/transform-workout";
import { proposeSwimWarmups } from "@/lib/ai/swim/warmup-proposals";
import { generateSwimTechniqueBlock } from "@/lib/ai/swim/technique-block";
import {
  checkPartMeters,
  checkSessionVolume,
  checkVerbatim,
  detectStaleParts,
  selectPart,
  sliceSegments,
  staleWarning,
  structureFromSlices,
  toAssembleSegment,
  zoneOfSteps,
  type PartInvariantCheck,
  type PartSelector,
  type PartSlice,
  type StalePart,
} from "@/lib/ai/swim/part-invariants";
import { summarizeWorkload } from "@/lib/workouts/progression";
import { stringifyStructure } from "@/lib/workouts/stringify";
import type { Citation } from "@/lib/knowledge/citation";
import type { SwimEquipment, WorkoutStructure } from "@/lib/workouts/structure";

type Db = SupabaseClient<Database>;

/* ========================================================================== */
/* Contrato                                                                    */
/* ========================================================================== */

export type EditPartAction = "regenerate" | "transform" | "remove";

export interface EditSwimPartParams {
  /** Segmentos de la propuesta VIVA (o del pegado ya leído). */
  baseSegments: SwimSegmentMeta[];
  /** Qué parte se toca: por rol o por posición. */
  part: PartSelector;
  action: EditPartAction;
  /** La instrucción literal del coach ("con palas", "que se le cae el codo"). */
  instruction?: string | null;
  /** Metros pedidos para la parte nueva. Sin esto se usan los de la vieja. */
  meters_m?: number | null;
  /**
   * `false` = el coach quiere CAMBIAR la zona del main al regenerarlo (a
   * `new_zone`). Cuando se omite o es `true`, la parte nueva conserva la zona de
   * la vieja. Solo tiene efecto en el `main` (las demás partes ya heredan su
   * zona). Cambiar la zona del main es lo que dispara `detectStaleParts`: un
   * calentamiento plano deja de preparar un main que ahora es Z4.
   */
  keep_zone?: boolean;
  /**
   * La zona nueva del main pedida por el coach ("Z4"), cuando `keep_zone` es
   * `false`. Sin esto, `keep_zone:false` no tiene a dónde ir y se conserva la
   * vieja (con aviso). Formato "Z1".."Z8".
   */
  new_zone?: string | null;
  level_n?: number;
  pool_length_m?: number;
  equipment_available?: SwimEquipment[];
  methodologyCode?: string;
  /** Objetivo del catálogo, para los roles que lo usan. Default mantenimiento. */
  objective_code?: string;
}

/** Una parte, tal y como se le enseña al coach en el diff de la card. */
export interface PartView {
  position: number;
  role: SwimSegmentRole;
  text: string;
  note: string | null;
  volumeM: number;
  zone: string | null;
  equipment: SwimEquipment[];
}

export type EditPartStatus = "ok" | "faltan_metros" | "parte_no_encontrada";

export interface EditSwimPartResult {
  status: EditPartStatus;
  action: EditPartAction;
  /** Solo si `faltan_metros` / `parte_no_encontrada`: qué preguntar. */
  question?: string;
  /** Posiciones candidatas cuando el rol es ambiguo. */
  candidates?: number[];
  /** La sesión COMPLETA resultante. */
  structure: WorkoutStructure;
  segments: SwimSegmentMeta[];
  text: string;
  total_volume_m: number;
  /** La parte antes y después (la card pinta el diff). `null` si se quitó. */
  part_before: PartView | null;
  part_after: PartView | null;
  /** Partes que NO se han tocado, con su sello de intacto (I1 visible). */
  untouched: PartView[];
  invariants: PartInvariantCheck[];
  /** Partes que el cambio ha dejado obsoletas. Se reportan, NO se corrigen. */
  stale_parts: StalePart[];
  /** `false` si algún invariante exigible quedó sin cumplir. */
  achieved: boolean;
  unmet: string[];
  warnings: string[];
  citations: Citation[];
  /** Alternativas descartadas (p.ej. las otras 2 propuestas de calentamiento). */
  alternatives: { label: string; text: string; volumeM: number }[];
  rationale: string;
}

/* -------------------------------------------------------------------------- */
/* Utilidades                                                                  */
/* -------------------------------------------------------------------------- */

function toView(slice: PartSlice): PartView {
  return {
    position: slice.position,
    role: slice.segment.role,
    text: slice.segment.text,
    note: slice.segment.note ?? null,
    volumeM: slice.volumeM,
    zone: slice.zone,
    equipment: [...(slice.segment.equipment ?? [])],
  };
}

/** Ensambla un segmento suelto y lo convierte en rebanada en `position`. */
function sliceOne(
  segment: SwimSegmentMeta,
  position: number,
  poolLengthM: number,
): { slice: PartSlice | null; warnings: string[] } {
  const assembled = assembleSwimStructure({
    pool_length_m: poolLengthM,
    segments: [toAssembleSegment(segment)],
  });
  if (assembled.structure.steps.length === 0) {
    return {
      slice: null,
      warnings: [
        ...assembled.warnings,
        `La parte nueva no se pudo leer y NO se ha aplicado: "${segment.text}". La sesión se queda como estaba.`,
      ],
    };
  }
  return {
    slice: {
      position,
      segment: assembled.accepted[0] ?? segment,
      steps: assembled.structure.steps,
      volumeM: summarizeWorkload(assembled.structure).total_distance_m,
      zone: zoneOfSteps(assembled.structure.steps),
    },
    warnings: assembled.warnings,
  };
}

/** Respuesta de corte (no se ha tocado nada): la sesión sale tal cual entró. */
function untouchedResult(args: {
  status: EditPartStatus;
  action: EditPartAction;
  slices: PartSlice[];
  poolLengthM: number;
  question: string;
  candidates?: number[];
  warnings: string[];
}): EditSwimPartResult {
  const structure = structureFromSlices(args.slices, args.poolLengthM);
  return {
    status: args.status,
    action: args.action,
    question: args.question,
    candidates: args.candidates,
    structure,
    segments: args.slices.map((s) => s.segment),
    text: stringifyStructure(structure, "natacion"),
    total_volume_m: summarizeWorkload(structure).total_distance_m,
    part_before: null,
    part_after: null,
    untouched: args.slices.map(toView),
    invariants: [],
    stale_parts: [],
    achieved: false,
    unmet: [],
    warnings: args.warnings,
    citations: [],
    alternatives: [],
    rationale: "",
  };
}

/* ========================================================================== */
/* Generadores de la parte nueva, por rol                                      */
/* ========================================================================== */

interface NewPart {
  segment: SwimSegmentMeta;
  rationale: string;
  warnings: string[];
  citations: Citation[];
  alternatives: { label: string; text: string; volumeM: number }[];
  /**
   * `true` cuando la parte la construye un builder DETERMINISTA y sus metros
   * quedan cuantizados por la forma del patrón (un "roto" de 5x(100+50) suma
   * 750, no 800). Entonces un desvío de metros NO es una violación: no hay a
   * quién reintentar —el builder devolvería exactamente lo mismo— y la serie es
   * válida. Se reporta como AVISO y decide el coach. Descubierto en la sonda en
   * vivo: sin esto, "cámbiame el main" salía `achieved:false` siempre.
   */
  metersAreQuantized?: boolean;
}

export interface EditPartDeps {
  proposeWarmups?: typeof proposeSwimWarmups;
  generateBlock?: typeof generateSwimBlock;
  generateTechnique?: typeof generateSwimTechniqueBlock;
  transform?: typeof transformSwimWorkout;
  usageTool?: string;
}

/**
 * Reconstruye la parte. Cada rol va a su especialista, que ya existe: el punto
 * de `edit_swim_part` no es generar mejor, es generar CON ÁMBITO DE PARTE y
 * empalmarlo sin tocar el resto.
 */
async function regeneratePart(
  supabase: Db,
  params: EditSwimPartParams,
  target: PartSlice,
  mainZone: string | null,
  sessionVolumeM: number,
  deps: EditPartDeps,
): Promise<NewPart> {
  const poolLengthM = params.pool_length_m === 50 ? 50 : 25;
  const levelN = params.level_n ?? 5;
  const role = target.segment.role;
  // Los metros: los que pide el coach, o los que YA tenía la parte. Nunca
  // inventados — y por eso aquí no hace falta preguntar: la parte vieja es la
  // referencia que el coach ya aprobó.
  const metersM = params.meters_m && params.meters_m > 0 ? params.meters_m : target.volumeM;

  /* ── Calentamiento / vuelta a la calma → el proponedor que ya existe ───── */
  if (role === "warmup" || role === "cooldown") {
    const propose = deps.proposeWarmups ?? proposeSwimWarmups;
    const res = await propose(
      supabase,
      {
        kind: role,
        meters_m: metersM,
        instruction: params.instruction ?? null,
        mainZone,
        mainVolumeM: sessionVolumeM,
        level_n: levelN,
        pool_length_m: poolLengthM,
        equipment_available: params.equipment_available,
        methodologyCode: params.methodologyCode,
        count: 3,
      },
      { usageTool: deps.usageTool ?? "edit_swim_part" },
    );
    const [first, ...rest] = res.proposals;
    if (!first) {
      throw new Error(
        `No se pudo regenerar ${role === "warmup" ? "el calentamiento" : "la vuelta a la calma"}: ${res.warnings.join(" ")}`.trim(),
      );
    }
    // La propuesta puede traer 2 segmentos (soltar + puente de activación). Se
    // colapsa a uno para que la parte siga siendo UNA parte.
    const text = first.segments.map((s) => s.text).join(" + ");
    return {
      segment: {
        role,
        text,
        stroke: first.segments[0]?.stroke,
        mode: first.segments[0]?.mode,
        equipment: first.segments[0]?.equipment,
        note: first.segments.map((s) => s.note).filter(Boolean).join(" · ") || undefined,
      },
      rationale: first.rationale,
      warnings: [...res.warnings, ...first.warnings],
      citations: first.citations,
      alternatives: rest.map((p) => ({
        label: p.variantLabel,
        text: p.text,
        volumeM: p.totalVolumeM,
      })),
    };
  }

  /* ── Técnica → el generador por carencia (el encargo nuevo del coach) ──── */
  if (role === "drill") {
    const gen = deps.generateTechnique ?? generateSwimTechniqueBlock;
    // La carencia sale de lo que diga el coach ahora; si no dice nada, de la
    // nota que ya tenía la parte (que suele nombrar el foco).
    const carenciaText = params.instruction?.trim() || target.segment.note?.trim() || "técnica general";
    const res = await gen(
      supabase,
      {
        carencia_text: carenciaText,
        meters_m: metersM,
        level_n: levelN,
        pool_length_m: poolLengthM,
        equipment_available: params.equipment_available,
        methodologyCode: params.methodologyCode,
        sessionMainZone: mainZone,
        sessionVolumeM,
      },
      { usageTool: deps.usageTool ?? "edit_swim_part" },
    );
    if (res.status !== "ok" || res.segments.length === 0) {
      throw new Error(`No se pudo regenerar la técnica: ${res.question ?? res.warnings.join(" ")}`.trim());
    }
    return {
      segment: {
        role: "drill",
        text: res.segments.map((s) => s.text).join(" + "),
        stroke: res.segments[0]?.stroke,
        mode: res.segments[0]?.mode ?? "tecnica",
        equipment: res.segments[0]?.equipment,
        note: res.segments.map((s) => s.note).filter(Boolean).join(" · ") || undefined,
      },
      rationale: res.rationale,
      warnings: res.warnings,
      citations: res.citations,
      alternatives: [],
    };
  }

  /* ── Main → determinista. Un main se CONSTRUYE, no se improvisa. ───────── */
  if (role === "main") {
    // `keep_zone:false` = el coach pide CAMBIAR la zona del main. La zona nueva
    // llega en `new_zone` (la intención de zona la trae el agente en la
    // tool-call, no la deducimos de la instrucción libre aquí). Si `keep_zone`
    // es false pero `new_zone` no viene o no es una zona válida, no hay a dónde
    // ir: se conserva la vieja y se avisa — nunca se inventa una zona. En el
    // caso normal (keep_zone true u omitido) se mantiene la zona de la parte.
    const oldZone = target.zone ?? "Z3";
    const requestedZone =
      params.new_zone && /^Z[1-8]$/.test(params.new_zone) ? params.new_zone : null;
    const wantsZoneChange = params.keep_zone === false;
    const zoneChangeWarnings: string[] = [];
    let zone = oldZone;
    if (wantsZoneChange) {
      if (requestedZone) {
        zone = requestedZone;
      } else {
        zoneChangeWarnings.push(
          `Pediste cambiar la zona del main pero no me has dicho a cuál (o no es una zona válida). Conservo ${oldZone}: dime la zona nueva (Z1..Z8) y lo rehago.`,
        );
      }
    }
    const pattern = mainPatternForLevel({
      levelN,
      objective: params.objective_code ?? "mantenimiento",
      zone,
      poolLenM: poolLengthM,
      targetVolumeM: metersM,
      // «Cámbiame el main» tiene que CAMBIARLO: antes el patrón era fijo por
      // nivel+objetivo+zona y, con los mismos metros, devolvía la misma serie.
      // Se evita la notación (y la forma, si la trae) del main que había.
      avoidTexts: [target.segment.text],
      avoidForms: target.segment.main_form ? [target.segment.main_form] : [],
    });
    return {
      segment: {
        role: "main",
        text: pattern.text,
        stroke: target.segment.stroke,
        mode: pattern.mode ?? target.segment.mode,
        equipment: pattern.equipment ?? target.segment.equipment,
        note: pattern.note ?? target.segment.note,
        main_form: pattern.formId,
      },
      rationale:
        wantsZoneChange && requestedZone
          ? `Serie principal reconstruida como patrón "${pattern.pattern}" en ${pattern.zone}, ${pattern.totalVolumeM} m (zona cambiada de ${oldZone} a ${pattern.zone}${
              pattern.totalVolumeM === metersM ? " y los mismos metros" : ""
            }).`
          : `Serie principal reconstruida como patrón "${pattern.pattern}" en ${pattern.zone}, ${pattern.totalVolumeM} m (misma zona que la que había${
              pattern.totalVolumeM === metersM ? " y los mismos metros" : ""
            }).`,
      warnings: [...zoneChangeWarnings, ...pattern.guardWarnings],
      citations: [],
      alternatives: [],
      metersAreQuantized: true,
    };
  }

  /* ── Resto de roles (preset / pull / kick) → el generador de bloques ───── */
  const genBlock = deps.generateBlock ?? generateSwimBlock;
  const block = await genBlock(
    supabase,
    {
      role,
      zone_code: target.zone ?? "Z2",
      objective_code: params.objective_code ?? "mantenimiento",
      level_n: levelN,
      pool_length_m: poolLengthM,
      total_volume_m: metersM,
      equipment_available: params.equipment_available,
      notes: [
        params.instruction ?? "",
        mainZone ? `Esta pieza va en una sesión cuyo main es ${mainZone}.` : "",
        `El metraje de esta pieza es ${metersM} m: respétalo.`,
      ]
        .filter(Boolean)
        .join(" "),
      methodologyCode: params.methodologyCode,
    },
    { usageTool: deps.usageTool ?? "edit_swim_part" },
  );
  return {
    segment: {
      role,
      text: block.segments.map((s) => s.text).join(" + "),
      stroke: block.segments[0]?.stroke,
      mode: block.segments[0]?.mode,
      equipment: block.segments[0]?.equipment,
      note: block.segments.map((s) => s.note).filter(Boolean).join(" · ") || undefined,
    },
    rationale: block.rationale,
    warnings: block.warnings,
    citations: block.citations,
    alternatives: [],
  };
}

/** Transforma la parte con el motor de invariantes, con ámbito de UN segmento. */
async function transformPart(
  supabase: Db,
  params: EditSwimPartParams,
  target: PartSlice,
  deps: EditPartDeps,
): Promise<NewPart> {
  const poolLengthM = params.pool_length_m === 50 ? 50 : 25;
  const transform = deps.transform ?? transformSwimWorkout;
  const res = await transform(supabase, {
    baseSegments: [target.segment],
    baseStructure: { version: 1, pool_length_m: poolLengthM, steps: target.steps },
    baseMainZone: target.zone,
    instruction: params.instruction ?? "",
    pool_length_m: poolLengthM,
    level_n: params.level_n ?? 5,
    equipment_available: params.equipment_available,
    methodologyCode: params.methodologyCode,
    // El crítico experto juzga SESIONES; una parte suelta le parecería siempre
    // incompleta (sin calentamiento, sin vuelta a la calma). Se apaga a
    // propósito: el juez de la sesión entera corre después, sobre el resultado.
    expertReview: false,
  });
  const warnings = [...res.warnings];
  if (!res.achieved) {
    warnings.push(`La transformación de la parte no cumplió: ${res.unmet.join(" | ")}`);
  }
  return {
    segment: {
      role: target.segment.role,
      text: res.segments.map((s) => s.text).join(" + "),
      stroke: res.segments[0]?.stroke,
      mode: res.segments[0]?.mode,
      equipment: res.segments[0]?.equipment,
      note: res.segments.map((s) => s.note).filter(Boolean).join(" · ") || undefined,
    },
    rationale: res.rationale,
    warnings,
    citations: res.citations,
    alternatives: [],
  };
}

/* ========================================================================== */
/* Motor                                                                       */
/* ========================================================================== */

/**
 * Edita UNA parte de la sesión dejando el resto verbatim. Ver doc del módulo.
 */
export async function editSwimPart(
  supabase: Db,
  params: EditSwimPartParams,
  deps: EditPartDeps = {},
): Promise<EditSwimPartResult> {
  const poolLengthM = params.pool_length_m === 50 ? 50 : 25;
  const levelN = params.level_n ?? 5;

  /* ── 1. Rebanar la sesión en partes ────────────────────────────────────── */
  const { slices, warnings: sliceWarnings } = sliceSegments(params.baseSegments, poolLengthM);
  const baseWarnings = [...sliceWarnings];

  if (slices.length === 0) {
    return untouchedResult({
      status: "parte_no_encontrada",
      action: params.action,
      slices,
      poolLengthM,
      question: "No he podido leer ninguna parte de esta sesión: pégamela otra vez o dime la notación.",
      warnings: baseWarnings,
    });
  }

  /* ── 2. Elegir la parte ────────────────────────────────────────────────── */
  const selection = selectPart(slices, params.part);
  if (selection.index == null) {
    return untouchedResult({
      status: "parte_no_encontrada",
      action: params.action,
      slices,
      poolLengthM,
      question: selection.detail,
      candidates: selection.ambiguous,
      warnings: baseWarnings,
    });
  }
  const targetIndex = selection.index;
  const target = slices[targetIndex];
  const partBefore = toView(target);

  // Contexto: zona y volumen de la sesión ANTES del cambio.
  const mainSlice = slices.find((s) => s.segment.role === "main");
  const mainZone = mainSlice?.zone ?? null;
  const baseTotalM = slices.reduce((acc, s) => acc + s.volumeM, 0);

  /* ── 3. QUITAR: el caso más simple, y el que más fácil rompe I1 ────────── */
  if (params.action === "remove") {
    const nextSlices = slices.filter((_, i) => i !== targetIndex);
    const structure = structureFromSlices(nextSlices, poolLengthM);
    const totalM = summarizeWorkload(structure).total_distance_m;
    const verbatim = checkVerbatim(slices, nextSlices, [target.position]);
    const volume = checkSessionVolume({ totalM, levelN });
    const warnings = [...baseWarnings];
    if (volume.warning) warnings.push(volume.warning);
    if (!verbatim.ok) warnings.push(`I1 ROTO: ${verbatim.detail}`);

    return {
      status: "ok",
      action: "remove",
      structure,
      segments: nextSlices.map((s) => s.segment),
      text: stringifyStructure(structure, "natacion"),
      total_volume_m: totalM,
      part_before: partBefore,
      part_after: null,
      untouched: nextSlices.map(toView),
      invariants: [
        { id: "I1_verbatim", ok: verbatim.ok, relaxed: false, detail: verbatim.detail },
        volume.check,
      ],
      stale_parts: [],
      achieved: verbatim.ok,
      unmet: verbatim.ok ? [] : [verbatim.detail],
      warnings,
      citations: [],
      alternatives: [],
      rationale: `He quitado la parte ${target.position + 1} (${target.segment.role}, ${target.volumeM} m). El resto sale intacto.`,
    };
  }

  /* ── 4. Construir la parte nueva ───────────────────────────────────────── */
  // `transform` sin instrucción no tiene nada que hacer: es el único caso donde
  // se corta antes de gastar una llamada.
  if (params.action === "transform" && !params.instruction?.trim()) {
    return untouchedResult({
      status: "parte_no_encontrada",
      action: params.action,
      slices,
      poolLengthM,
      question: `¿Qué le cambio a esa parte (${target.segment.role})? Dime el cambio concreto: material, estilo, modo…`,
      warnings: baseWarnings,
    });
  }

  let built: NewPart;
  try {
    built =
      params.action === "transform"
        ? await transformPart(supabase, params, target, deps)
        : await regeneratePart(supabase, params, target, mainZone, baseTotalM, deps);
  } catch (err) {
    return untouchedResult({
      status: "parte_no_encontrada",
      action: params.action,
      slices,
      poolLengthM,
      // El texto va a `question`, o sea que se lo lee ENTERO en el globo. La
      // segunda frase es la que de verdad le tranquiliza —no ha perdido nada—,
      // así que se conserva; lo que se cae es `err.message`, que aquí venía del
      // generador de natación y por tanto del proveedor de IA (en inglés).
      question: `${mensajeYRegistro("swim.edit_part", err, {
        queIntentaba: "No he podido rehacer esa parte",
        contexto: { accion: params.action, posicion: target.position },
      })} La sesión se queda como estaba.`,
      warnings: baseWarnings,
    });
  }

  const { slice: newSlice, warnings: assembleWarnings } = sliceOne(
    built.segment,
    target.position,
    poolLengthM,
  );
  if (!newSlice) {
    return untouchedResult({
      status: "parte_no_encontrada",
      action: params.action,
      slices,
      poolLengthM,
      question: "La parte nueva no se pudo leer, así que no la he aplicado. ¿Lo intento otra vez?",
      warnings: [...baseWarnings, ...built.warnings, ...assembleWarnings],
    });
  }

  /* ── 5. Empalmar: UNA posición cambia, las demás se copian tal cual ────── */
  const nextSlices = slices.map((s, i) => (i === targetIndex ? newSlice : s));
  const structure = structureFromSlices(nextSlices, poolLengthM);
  const totalM = summarizeWorkload(structure).total_distance_m;

  /* ── 6. Verificar los invariantes ──────────────────────────────────────── */
  const survivors = nextSlices.filter((_, i) => i !== targetIndex);
  const verbatim = checkVerbatim(slices, survivors, [target.position]);
  const meters = checkPartMeters({
    beforeM: target.volumeM,
    afterM: newSlice.volumeM,
    requestedMetersM: params.meters_m,
    poolLengthM,
  });
  const volume = checkSessionVolume({ totalM, levelN });
  const stale = detectStaleParts({
    slices: nextSlices,
    editedIndex: targetIndex,
    previousZone: target.zone,
    nextZone: newSlice.zone,
  });

  const invariants: PartInvariantCheck[] = [
    { id: "I1_verbatim", ok: verbatim.ok, relaxed: false, detail: verbatim.detail },
    meters,
    volume.check,
    {
      id: "I4_coherencia_zonas",
      ok: stale.length === 0,
      relaxed: false,
      detail:
        stale.length === 0
          ? "Ninguna otra parte se ha quedado descolgada por este cambio."
          : `${stale.length} parte(s) se han quedado descolgadas: se avisan, no se tocan.`,
    },
  ];

  // Solo I1 e I2 son EXIGIBLES. I3 avisa (decisión del coach: manda su palabra)
  // e I4 reporta (decisión del coach: avisar y proponer al lado, nunca cascada).
  const unmet: string[] = [];
  if (!verbatim.ok) unmet.push(`I1 · ${verbatim.detail}`);
  if (!meters.ok && !built.metersAreQuantized) unmet.push(`I2 · ${meters.detail}`);

  const warnings = [...baseWarnings, ...built.warnings, ...assembleWarnings];
  if (!meters.ok && built.metersAreQuantized) {
    // Ver `NewPart.metersAreQuantized`: el patrón no cuadra al metro exacto y
    // reintentar daría lo mismo. Se dice y decide él.
    const i = invariants.findIndex((c) => c.id === "I2_metros_parte");
    if (i >= 0) invariants[i] = { ...meters, ok: true, relaxed: true };
    warnings.push(
      `AVISO DE METROS: la serie sale de ${newSlice.volumeM} m en vez de los ${target.volumeM} m que tenía — la forma del patrón no cuadra al metro exacto. No la reescalo por mi cuenta: dime si prefieres otra forma o que ajuste las repeticiones.`,
    );
  }
  if (volume.warning) warnings.push(volume.warning);
  for (const s of stale) warnings.push(staleWarning(s));
  if (unmet.length > 0) warnings.push(`EDICIÓN NO CONSEGUIDA DEL TODO: ${unmet.join(" | ")}`);

  return {
    status: "ok",
    action: params.action,
    structure,
    segments: nextSlices.map((s) => s.segment),
    text: stringifyStructure(structure, "natacion"),
    total_volume_m: totalM,
    part_before: partBefore,
    part_after: toView(newSlice),
    untouched: survivors.map(toView),
    invariants,
    stale_parts: stale,
    achieved: unmet.length === 0,
    unmet,
    warnings,
    citations: built.citations,
    alternatives: built.alternatives,
    rationale: built.rationale,
  };
}
