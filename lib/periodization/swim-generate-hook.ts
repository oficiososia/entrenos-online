/**
 * swim-generate-hook.ts — MAPEADOR de la propuesta del generador real de
 * natación (lib/ai/swim-generator.ts) a la `GeneratedSession` que consume el
 * resolver de coordenadas (resolve-catalog-workout.ts), conservando la zona
 * CORRECTA pedida en vez de la degradada (PATH B, eje 2).
 *
 * POR QUÉ AQUÍ Y NO EN EL RESOLVER: resolve-catalog-workout.ts es PURO (sin LLM
 * ni Supabase). Este módulo aísla el mapeo y NO arrastra @ai-sdk/openai en
 * tiempo de ejecución (solo TIPOS).
 *
 * ── QUÉ SE FUE DE AQUÍ ──────────────────────────────────────────────────────
 * Aquí vivía también `makeSwimGenerateOnMissHook`, el hook de natación. Lo
 * sustituyó `makeGenerateOnMissHook` (generate-on-miss-hook.ts): MISMO contrato
 * pero con un REGISTRO de generadores por disciplina, timeout
 * (`PATH_B_TIMEOUT_MS`) y telemetría `onDecline`. El cableado de producción
 * (generate-on-miss-production.ts) usa ese, y el de aquí se quedó sin un solo
 * llamante — con los defaults hardcodeados en vez de leer path-b-config.ts, así
 * que era además una copia con riesgo de desincronizarse. Retirado.
 *
 * `proposalToGeneratedSession` SÍ sigue viva: la importa
 * generate-on-miss-production.ts para el generador de natación registrado.
 */

import type { SwimSessionProposal } from "@/lib/ai/swim-generator";
import type {
  GeneratedSession,
  GenerateOnMissCoord,
} from "./resolve-catalog-workout";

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
