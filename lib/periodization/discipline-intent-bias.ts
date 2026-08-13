/**
 * discipline-intent-bias.ts — convierte la INTENCIÓN por disciplina que declara
 * el coach (`mesocycle_discipline_intent`, Fase 2a) en los dos hooks que el
 * motor de la foto ya tenía reservados
 * (`FotoFillOptions.disciplineZoneBias` / `.disciplineQualityFreq`).
 *
 * Fase 2c de docs/specs/intencion-mesociclo/fase2-disciplinas-y-fuerza.md
 * (§2.2, §2.3, §2.4). Hasta aquí el énfasis se persistía y se volvía a pintar,
 * pero NINGÚN camino del motor lo leía: el coach movía el control y no pasaba
 * nada.
 *
 * DOS EJES, Y NO PROMETEN LO MISMO (§2.1):
 *
 *   - `quality_emphasis` (−2..+2) → **CUÁNTA** calidad. Multiplica
 *     `disciplineQualityFreqFactor`, que es lo que decide `nQuality` (cuántas
 *     sesiones de la semana apuntan a Z3+). Es la palanca PRIMARIA: mueve de
 *     verdad.
 *   - `quality_band` (`mid`|`high`) → **DE QUÉ TIPO** es esa calidad. Multiplica
 *     `disciplineZoneBiasFactor` reutilizando `qualityFactorForZone` de
 *     block-modes.ts (misma mecánica que el modo de bloque, sin inventar otra).
 *
 *     CORRECCIÓN (2026-08-13, Fase 3 §0.1). Aquí ponía que este eje "muerde …
 *     **siempre en el eje Z1↔Z2**". **Era falso, y de la peor manera: no es que
 *     mordiera poco, es que no podía morder.** `zoneBand("Z1") = "low"`,
 *     `zoneBand("Z2") = "low"`, y la banda declarable solo valía `mid|high`, así
 *     que `qualityFactorForZone` devolvía 1 para Z1/Z2 SIEMPRE. Sobre el ~69 %
 *     aeróbico del plan, este control tenía exactamente cero influencia.
 *
 *     Lo que es CIERTO hoy, y por qué:
 *       · **Dentro de la bolsa de calidad SÍ muerde**, y ahora de verdad: la
 *         pasada de cobertura que agotaba el presupuesto antes de que corrieran
 *         los pesos ya no existe (los pesos reparten; la cobertura solo repara —
 *         ver `allocateSessionsByZone`). Ese era el motivo real de que el eje
 *         quedara mudo en `build`/`peak`.
 *       · **Sobre el eje Z1↔Z2 NO muerde, y no debe.** Un factor uniforme sobre
 *         la banda baja no puede cambiar el reparto aeróbico —`allocateByWeights`
 *         es invariante a escala— y hacerlo asimétrico sería inventar doctrina
 *         que el coach no ha declarado. Quien mueve aeróbico↔calidad es el
 *         TAMAÑO de la bolsa de calidad: `quality_emphasis` (abajo) y, desde
 *         Fase 3, el % de zona declarado. El eje Z1↔Z2 en sí lo mueven el %
 *         declarado y el factor base por disciplina, no la banda.
 *
 * LO QUE ESTE MÓDULO **NO** HACE, a propósito:
 *   - No toca `microcycle_zone_targets` (el % de TIEMPO de la metodología). Ese
 *     nivel lo mueve `coach_block_mode`; este mueve `microcycle_zone_distribution`
 *     (nº de sesiones, que sí lleva `discipline_id`). §3.2: dos niveles, dos
 *     tablas, sin doble conteo.
 *   - No apaga una disciplina por AUSENCIA de fila. La existencia de la fila
 *     significa "esta disciplina participa en este bloque" (§3.1), pero sacarla
 *     de la rejilla de zonas no es uno de los dos hooks de §2.3 y cambiaría
 *     planes que nunca lo pidieron. Sin fila → factor 1 = doctrina intacta.
 *   - No sabe de `gimnasio`. La fuerza no tiene zona aeróbica y nunca entra en
 *     `ENDURANCE_DISCIPLINES`; su énfasis significa sesiones/semana y vive en
 *     strength-volume.ts (§3.3/§4.3). Una fila de gimnasio aquí no se consulta
 *     jamás porque el motor solo pregunta por las disciplinas de la rejilla.
 */

import { qualityFactorForZone } from "./block-modes";
import type { BlockDisciplineIntent } from "./discipline-intent";
import { disciplineQualityFreqFactor, disciplineZoneBiasFactor } from "./foto-fill";

/**
 * `quality_emphasis` → multiplicador de la FRECUENCIA de calidad (§2.4).
 *
 * [heuristica] Magnitudes de ingeniería, calibradas contra el REDONDEO real de
 * `qualitySessionCount`: con 4 sesiones/semana en `build`, +2 sube la carrera de
 * 1 a 2 duras y −2 baja el ciclismo a 0. Con 6 sesiones/semana el −2 **ya no
 * llega a cero**, y es correcto que no llegue: "menos calidad" no es "ninguna".
 */
export const QUALITY_EMPHASIS_FREQ_FACTOR: Readonly<Record<number, number>> = {
  [-2]: 0.35,
  [-1]: 0.7,
  0: 1.0,
  1: 1.35,
  2: 1.7,
};

/** Multiplicador de frecuencia para un énfasis dado. Fuera de rango / nulo → 1 (neutro). */
export function qualityEmphasisFreqFactor(emphasis: number | null | undefined): number {
  if (emphasis == null || !Number.isFinite(emphasis)) return 1;
  return QUALITY_EMPHASIS_FREQ_FACTOR[Math.round(emphasis)] ?? 1;
}

/** Los dos hooks de `FotoFillOptions`, ya compuestos con la intención del coach. */
export interface DisciplineIntentHooks {
  disciplineZoneBias: (discipline: string, zoneCode: string, microcycleId?: string) => number;
  disciplineQualityFreq: (discipline: string, microcycleId?: string) => number;
}

export interface ComposeDisciplineIntentHooksInput {
  /** `mesocycle_id` → filas de intención de ese bloque (las que el coach declaró). */
  intentsByMesocycle: ReadonlyMap<string, readonly BlockDisciplineIntent[]>;
  /** `microcycle_id` → `mesocycle_id`. Los microciclos ya traen su mesociclo. */
  microcycleToMesocycle: ReadonlyMap<string, string>;
}

/**
 * Compone `doctrina base × factor de intención` (§2.3). Devuelve los DEFAULTS DE
 * DOCTRINA TAL CUAL cuando no hay ninguna intención declarada, para que el
 * camino "plan sin intención" sea idéntico **por construcción**, no por
 * coincidencia numérica (es el contrato que congela
 * foto-fill-regression.test.ts).
 */
export function composeDisciplineIntentHooks(
  input: ComposeDisciplineIntentHooksInput,
): DisciplineIntentHooks {
  const { intentsByMesocycle, microcycleToMesocycle } = input;

  // Índice plano `mesocycleId|disciplineCode` → intención, para no recorrer
  // arrays dentro del bucle del motor (se llama una vez por semana×disciplina×zona).
  const byKey = new Map<string, BlockDisciplineIntent>();
  for (const [mesocycleId, rows] of intentsByMesocycle) {
    for (const row of rows) byKey.set(`${mesocycleId}|${row.disciplineCode}`, row);
  }

  if (byKey.size === 0) {
    return {
      disciplineZoneBias: disciplineZoneBiasFactor,
      disciplineQualityFreq: disciplineQualityFreqFactor,
    };
  }

  const intentFor = (
    discipline: string,
    microcycleId: string | undefined,
  ): BlockDisciplineIntent | undefined => {
    if (!microcycleId) return undefined;
    const mesocycleId = microcycleToMesocycle.get(microcycleId);
    if (!mesocycleId) return undefined;
    return byKey.get(`${mesocycleId}|${discipline}`);
  };

  return {
    disciplineZoneBias: (discipline, zoneCode, microcycleId) => {
      const base = disciplineZoneBiasFactor(discipline, zoneCode);
      const band = intentFor(discipline, microcycleId)?.qualityBand ?? null;
      if (!band) return base;
      // strength = 1 (el coach eligió esa banda, no un grado): mismo contrato y
      // mismos topes que un dial, vía qualityFactorForZone (block-modes.ts).
      return base * qualityFactorForZone(zoneCode, { band, strength: 1 });
    },
    disciplineQualityFreq: (discipline, microcycleId) => {
      const base = disciplineQualityFreqFactor(discipline);
      const intent = intentFor(discipline, microcycleId);
      if (!intent) return base;
      return base * qualityEmphasisFreqFactor(intent.qualityEmphasis);
    },
  };
}
