/**
 * propose-block-objectives.ts — el copiloto PROPONE los objetivos de cada
 * bloque al CREAR el plan, de forma DETERMINISTA y SIN IA (fiable, reproducible
 * y gratis). Compone piezas que ya existen — `suggestBlockModeByPhase` +
 * `distanceQualityBand` (block-modes.ts) y el vocabulario de intencion
 * (discipline-intent.ts) — en un unico punto de decision que
 * `createPeriodization` (app/(app)/periodization/actions.ts) llama para
 * rellenar los NULL de la pantalla "Objetivos de los bloques".
 *
 * QUE PROPONE, por cada mesociclo:
 *   - `coach_block_mode`         = suggestBlockModeByPhase(fase, distancia) —
 *                                  el caracter del bloque segun su fase.
 *   - `coach_limiter_discipline` = NADA (NULL = hereda el de la ficha). El
 *                                  limitador del atleta es el valor por
 *                                  defecto y el del bloque solo su override;
 *                                  copiarlo aquí lo CONGELABA: hasta el 12-oct
 *                                  cambiar la ficha ya no movía el sesgo de
 *                                  zona de los planes existentes.
 *   - intencion por disciplina   = las disciplinas que el atleta PRACTICA
 *                                  (segun su modalidad + fuerza si la incluye),
 *                                  con enfasis NEUTRO (0) y banda de calidad
 *                                  sensata por distancia (larga->mid, corta/
 *                                  generico->high) para las de resistencia.
 *
 * IDEMPOTENCIA Y RESPETO (el requisito clave): la propuesta es un PUNTO DE
 * PARTIDA, no un candado. `proposeBlockObjectives` NUNCA pisa un valor que el
 * coach ya fijo — solo rellena lo que esta vacio (modo NULL, o el bloque sin
 * filas de intencion) y conserva el limitador que el bloque ya tuviera. Al CREAR el plan todo llega vacio, asi que se
 * propone todo; si algun dia se re-propone sobre un plan ya editado, lo editado
 * se conserva. Es una propiedad PURA y por eso testeable sin BD.
 *
 * La FRASE del bloque (`coach_block_objective`) NO se propone aqui a proposito:
 * hoy NADIE la lee en el motor (es inerte), asi que proponerla solo generaria
 * ruido que el coach tendria que borrar. Se deja NULL hasta que el motor la use.
 *
 * Modulo PURO (sin BD, sin IA): el caller resuelve el contexto del atleta
 * (modalidad, distancia, includes_gym) y se lo pasa ya resuelto.
 */

import { suggestBlockModeByPhase, distanceQualityBand, type BlockMode } from "./block-modes";
import type { DistanceBand } from "./zone-emphasis";
import type { Discipline, Modality } from "./discipline-volume";
import {
  INTENT_DISCIPLINES,
  type BlockDisciplineIntent,
  type IntentDisciplineCode,
} from "./discipline-intent";

/**
 * Las disciplinas de RESISTENCIA que el atleta entrena, derivadas de la
 * modalidad de su evento objetivo. Solo estas entran en la rejilla de zonas; la
 * fuerza se añade aparte (es un flag `includes_gym`, no una modalidad).
 */
export function enduranceDisciplinesForModality(modality: Modality): IntentDisciplineCode[] {
  switch (modality) {
    case "triathlon":
      return ["natacion", "ciclismo", "carrera"];
    case "duathlon":
      return ["ciclismo", "carrera"];
    case "running":
      return ["carrera"];
    case "cycling":
      return ["ciclismo"];
    case "swimming":
      return ["natacion"];
    default:
      return ["natacion", "ciclismo", "carrera"];
  }
}

/**
 * Las disciplinas que el atleta PRACTICA (para activar sus chips de intencion
 * en cada bloque): las de resistencia de su modalidad + la fuerza si el atleta
 * la incluye. Ordenadas por INTENT_DISCIPLINES para estabilidad de UI y tests.
 */
export function practicedDisciplines(
  modality: Modality,
  includesGym: boolean,
): IntentDisciplineCode[] {
  const codes = new Set<IntentDisciplineCode>(enduranceDisciplinesForModality(modality));
  if (includesGym) codes.add("gimnasio");
  return INTENT_DISCIPLINES.filter((c) => codes.has(c));
}

/**
 * Fila de intencion PROPUESTA para una disciplina: participa, sin frase, con
 * enfasis NEUTRO (0 = doctrina por defecto) y banda de calidad sensata por
 * distancia SOLO para las de resistencia (larga->mid, corta/generico->high).
 * La fuerza (`gimnasio`) no tiene banda de zona -> null.
 */
export function proposeDisciplineIntent(
  code: IntentDisciplineCode,
  distanceBand: DistanceBand,
): BlockDisciplineIntent {
  const isEndurance = code !== "gimnasio";
  return {
    disciplineCode: code,
    intentText: null,
    qualityEmphasis: 0,
    qualityBand: isEndurance ? distanceQualityBand(distanceBand) : null,
  };
}

/**
 * El conjunto COMPLETO de filas de intencion propuestas para un bloque: una por
 * disciplina practicada. Mismas filas para todos los bloques del plan al crear
 * — un arranque neutro y coherente; el coach diferencia cada bloque despues.
 */
export function proposeDisciplineIntents(
  modality: Modality,
  distanceBand: DistanceBand,
  includesGym: boolean,
): BlockDisciplineIntent[] {
  return practicedDisciplines(modality, includesGym).map((c) =>
    proposeDisciplineIntent(c, distanceBand),
  );
}

/** Estado ACTUAL de un bloque (lo que ya hay en BD) para no pisarlo. */
export interface ExistingBlockState<K = string> {
  /** Identificador del bloque (mesocycle_id, o el indice al crear). */
  key: K;
  /** training_phases.code del mesociclo. */
  phaseCode: string;
  /** El bloque es una descarga/recuperacion (fuerza modo `descarga`). Opcional. */
  isDeload?: boolean;
  /** Modo ya fijado por el coach (NULL = sin fijar -> se propone). */
  existingMode?: BlockMode | null;
  /** Limitador ya fijado por el coach (NULL = sin fijar -> se propone). */
  existingLimiter?: Discipline | null;
  /** true si el bloque YA tiene filas de intencion (-> no se re-proponen). */
  hasDisciplineIntents?: boolean;
}

/** Contexto del atleta (resuelto por el caller) para la propuesta. */
export interface ProposeContext {
  distanceBand: DistanceBand;
  modality: Modality;
  includesGym: boolean;
}

/** Lo que el copiloto propone PERSISTIR para un bloque. */
export interface ProposedBlockObjective<K = string> {
  key: K;
  /** Modo a persistir: el que el coach ya fijo si existe, si no el propuesto por fase. */
  mode: BlockMode;
  /**
   * Limitador a persistir: el que el bloque ya tuviera, o NULL — que significa
   * «hereda el de la ficha» (resolveEffectiveLimiterDiscipline). Nunca se copia
   * el del atleta.
   */
  limiter: Discipline | null;
  /**
   * Filas de intencion a INSERTAR, o `null` cuando el bloque ya tenia intencion
   * (no se re-propone: se respeta lo que el coach declaro).
   */
  disciplineIntents: BlockDisciplineIntent[] | null;
}

/**
 * Resuelve la propuesta de objetivos para TODOS los bloques del plan,
 * respetando los valores que el coach ya haya fijado (idempotente). Puro y
 * determinista: mismo input -> mismo output, sin BD ni IA.
 */
export function proposeBlockObjectives<K = string>(
  blocks: ReadonlyArray<ExistingBlockState<K>>,
  ctx: ProposeContext,
): ProposedBlockObjective<K>[] {
  const proposedIntents = proposeDisciplineIntents(ctx.modality, ctx.distanceBand, ctx.includesGym);

  return blocks.map((b) => ({
    key: b.key,
    mode: b.existingMode ?? suggestBlockModeByPhase(b.phaseCode, ctx.distanceBand, b.isDeload),
    // El limitador NO se propone: NULL en BD significa "hereda el limitador
    // declarado del atleta" (resolveEffectiveLimiterDiscipline), y la pantalla
    // de objetivos ya lo dice («El del perfil del atleta»). Copiarlo lo
    // congelaba frente a cambios posteriores de la ficha.
    limiter: b.existingLimiter ?? null,
    disciplineIntents: b.hasDisciplineIntents ? null : proposedIntents,
  }));
}
