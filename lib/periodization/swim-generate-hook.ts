/**
 * swim-generate-hook.ts — ADAPTADOR entre el resolver PURO de coordenadas
 * (resolve-catalog-workout.ts) y el GENERADOR REAL de natación
 * (lib/ai/swim-generator.ts). Construye un `GenerateOnMissHook` que, ante un
 * hueco de NATACIÓN Z4+ (p.ej. umbral, del que el catálogo tiene 0 bloques —
 * docs/metodologias/umbral-natacion-z4.md), llama al generador con la coordenada
 * CORRECTA y devuelve una sesión PROVISIONAL, en vez de degradar a la zona
 * adyacente (PATH B, eje 2).
 *
 * POR QUÉ AQUÍ Y NO EN EL RESOLVER: resolve-catalog-workout.ts es PURO (sin LLM
 * ni Supabase). Este adaptador aísla las impurezas: (1) traducir la coordenada de
 * IDs → códigos (lo que espera SwimGenParams), (2) llamar al generador, (3) mapear
 * la SwimSessionProposal → GeneratedSession con la zona CORRECTA. El propio
 * generador se INYECTA (`generate`), así este módulo NO arrastra @ai-sdk/openai en
 * tiempo de ejecución (solo TIPOS) y es testeable con un fake sin LLM. En
 * producción se envuelve `generateSwimSession`:
 *
 *     const hook = makeSwimGenerateOnMissHook({
 *       generate: (params) => generateSwimSession(supabase, params, { timeoutMs }),
 *       disciplineCodeById, objectiveCodeById, levelNById,
 *       poolLengthM, methodologyCode,
 *     });
 *     const res = await resolveOrGenerateAsync(index, discId, zoneId, zoneCode,
 *       levelId, objectiveId, seed, { generateOnMiss: hook });
 *
 * GATE: solo genera para la disciplina de natación (default "natacion"); para
 * cualquier otra DECLINA (devuelve null) y el resolver degrada como siempre. La
 * mecánica del resolver es genérica: cablear bici/carrera es añadir su generador
 * en un hook, no tocar el resolver.
 *
 * SEGURIDAD: el hook NUNCA lanza. Un fallo del LLM/timeout, o una sesión sin
 * volumen REAL en la zona pedida, DECLINAN (null) → el pipeline degrada con
 * seguridad, nunca se rompe ni se entrega una sesión vacía en la zona.
 */

import type { SwimGenParams, SwimSessionProposal } from "@/lib/ai/swim-generator";
import type {
  GeneratedSession,
  GenerateOnMissCoord,
  GenerateOnMissHook,
} from "./resolve-catalog-workout";

/**
 * Función que llama al GENERADOR REAL de natación. En producción:
 * `(params) => generateSwimSession(supabase, params, opts)`. En test, un fake
 * que devuelve una `SwimSessionProposal` canónica sin tocar el LLM.
 */
export type SwimGenerateFn = (params: SwimGenParams) => Promise<SwimSessionProposal>;

export interface SwimGenerateHookDeps {
  /** Generador inyectado (real en producción, fake en test). */
  generate: SwimGenerateFn;
  /** id→código de disciplina (para el gate de natación). */
  disciplineCodeById: ReadonlyMap<number, string>;
  /** id→código de objetivo del catálogo (→ SwimGenParams.objective_code). */
  objectiveCodeById: ReadonlyMap<number, string>;
  /** levelId→N del atleta (→ SwimGenParams.level_n). */
  levelNById: ReadonlyMap<number, number>;
  /** Longitud de piscina (m). Ausente ⇒ el generador usa su default (25). */
  poolLengthM?: number;
  /** Metodología activa del atleta (ancla el RAG del generador). */
  methodologyCode?: string;
  /** Código de disciplina que SÍ se genera on-demand (default "natacion"). */
  disciplineCode?: string;
  /** Objetivo por defecto si la coordenada no trae uno (default "desarrollo_progresion"). */
  defaultObjectiveCode?: string;
  /** Nivel por defecto si la coordenada no trae uno (default 6). */
  defaultLevelN?: number;
}

/**
 * Mapea la propuesta del generador → `GeneratedSession` con la zona CORRECTA de
 * la coordenada (NO la degradada). Puro y testeable en aislamiento.
 */
export function proposalToGeneratedSession(
  proposal: SwimSessionProposal,
  coord: GenerateOnMissCoord,
): GeneratedSession {
  return {
    structure: proposal.structure,
    zoneCode: coord.zoneCode, // zona CORRECTA pedida (Z4…), no la degradada
    objectiveId: coord.objectiveId,
    levelId: coord.levelId,
    // El generador no emite TSS directo; la carga por sesión se pondera aguas
    // abajo por la zona ENTREGADA (que aquí es la CORRECTA), así que null es
    // honesto (el número de carga no depende de un TSS inventado).
    estimatedTss: null,
    meta: {
      rationale: proposal.rationale,
      warnings: proposal.warnings,
      totalVolumeM: proposal.total_volume_m,
      mainZoneVolumeM: proposal.main_zone_volume_m,
      mainSignature: proposal.main_signature,
    },
  };
}

/**
 * Construye el `GenerateOnMissHook` de natación. Devuelve `null` (DECLINA → el
 * resolver degrada) cuando: la disciplina no es natación, el generador falla/
 * aborta, o la sesión sale SIN volumen real en la zona pedida (guarda: nunca se
 * entrega una sesión "vacía" en la zona). Nunca lanza.
 */
export function makeSwimGenerateOnMissHook(deps: SwimGenerateHookDeps): GenerateOnMissHook {
  const swimDiscipline = deps.disciplineCode ?? "natacion";
  return async (coord: GenerateOnMissCoord): Promise<GeneratedSession | null> => {
    // GATE: solo natación. Otra disciplina → declina (el resolver degrada).
    if (deps.disciplineCodeById.get(coord.disciplineId) !== swimDiscipline) return null;

    const objective_code =
      (coord.objectiveId != null ? deps.objectiveCodeById.get(coord.objectiveId) : undefined) ??
      deps.defaultObjectiveCode ??
      "desarrollo_progresion";
    const level_n =
      (coord.levelId != null ? deps.levelNById.get(coord.levelId) : undefined) ??
      deps.defaultLevelN ??
      6;

    const params: SwimGenParams = {
      objective_code,
      zone_code: coord.zoneCode,
      level_n,
      // Omitimos las opcionales si no hay valor (compatible con
      // exactOptionalPropertyTypes: no fijamos `undefined`).
      ...(deps.poolLengthM != null ? { pool_length_m: deps.poolLengthM } : {}),
      ...(deps.methodologyCode ? { methodologyCode: deps.methodologyCode } : {}),
    };

    try {
      const proposal = await deps.generate(params);
      // Guarda: sin volumen en la zona pedida NO hay estímulo de umbral → declina
      // (degrada). El generador real ya lanza en ese caso, pero lo defendemos aquí
      // también por si el fake/otra implementación no lo hace.
      if (!proposal || proposal.main_zone_volume_m <= 0) return null;
      return proposalToGeneratedSession(proposal, coord);
    } catch {
      // Fallo del generador (LLM/timeout): degrada con seguridad, no rompe el pipeline.
      return null;
    }
  };
}
