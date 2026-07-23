/**
 * discipline-intent.ts — vocabulario PURO de la intención por disciplina
 * (Fase 2a, docs/specs/intencion-mesociclo/fase2-disciplinas-y-fuerza.md §3.1).
 *
 * Tabla `mesocycle_discipline_intent`
 * (supabase/migrations/20260722120000_mesocycle_discipline_intent.sql): por cada
 * mesociclo, el coach elige 1..4 disciplinas y, en cada una, escribe su
 * intención y su énfasis de calidad. La EXISTENCIA de la fila es el dato
 * ("esta disciplina participa en este bloque").
 *
 * Este módulo NO lleva `"use client"` ni `"server-only"` A PROPÓSITO (mismo
 * criterio que validation-queue.ts, con su P0 documentado): lo importan tanto
 * el Client Component del paso de objetivos
 * (components/periodization/block-objective-editor.tsx) como la server action
 * `saveBlockIntents` (app/(app)/periodization/[id]/mesocycle-mode-actions.ts).
 * Si viviera dentro de un módulo `"use client"`, Next trataría estos helpers
 * como client references y la action crashearía en render de servidor —
 * `tsc --noEmit` no lo detectaría.
 *
 * LA FUERZA ES UNA DISCIPLINA MÁS **AQUÍ** (§3.3): `gimnasio` entra en
 * INTENT_DISCIPLINES junto a las tres de resistencia. Deliberadamente NO entra
 * en `ENDURANCE_DISCIPLINES` (discipline-volume.ts) ni en la rejilla de zonas:
 * una sesión de fuerza no tiene zona aeróbica, su dosis es series x reps x
 * %1RM. Esta es la capa de INTENCIÓN, no la de reparto.
 */

/**
 * Las 4 disciplinas que el coach puede activar por bloque, en el orden en que
 * se pintan los chips (las tres del triatlón + la fuerza al final). Debe
 * coincidir con el CHECK `mdi_discipline_check` de la migración.
 */
export const INTENT_DISCIPLINES = ["natacion", "ciclismo", "carrera", "gimnasio"] as const;

export type IntentDisciplineCode = (typeof INTENT_DISCIPLINES)[number];

/** Banda de calidad declarada por el coach. `null` = sin especificar. */
export const QUALITY_BANDS = ["mid", "high"] as const;
export type QualityBand = (typeof QUALITY_BANDS)[number];

/** Límites del énfasis de calidad (calzan con `mdi_emphasis_check`). */
export const QUALITY_EMPHASIS_MIN = -2;
export const QUALITY_EMPHASIS_MAX = 2;

/** Longitud máxima de la frase de intención (calza con `mdi_intent_len_check`). */
export const INTENT_TEXT_MAX_LENGTH = 500;

/** Una fila de `mesocycle_discipline_intent`, en forma de dominio. */
export interface BlockDisciplineIntent {
  disciplineCode: IntentDisciplineCode;
  /** Frase libre del coach. `null` = disciplina activa pero sin frase. */
  intentText: string | null;
  /** -2..+2. 0 = doctrina por defecto. */
  qualityEmphasis: number;
  /** `null` = sin especificar (la sentinela `__none__` de la UI, ver abajo). */
  qualityBand: QualityBand | null;
}

export interface IntentDisciplineMeta {
  /** Etiqueta del chip. */
  label: string;
  /** Placeholder del Textarea: ejemplo concreto para esa disciplina. */
  placeholder: string;
  /**
   * `false` solo para `gimnasio`: la fuerza NO entra en la rejilla de zonas, así
   * que su énfasis significa otra cosa (sesiones/semana, Fase 2b) y su banda de
   * calidad no aplica. La UI lo usa para no ofrecer un selector que no mueve
   * nada.
   */
  isEndurance: boolean;
}

export const INTENT_DISCIPLINE_META: Record<IntentDisciplineCode, IntentDisciplineMeta> = {
  natacion: {
    label: "Natación",
    placeholder: "p. ej. Técnica y sensaciones; una serie de umbral por semana.",
    isEndurance: true,
  },
  ciclismo: {
    label: "Bici",
    placeholder: "p. ej. Acumular volumen en Z2 con una salida larga los domingos.",
    isEndurance: true,
  },
  carrera: {
    label: "Carrera",
    placeholder: "p. ej. Subir el umbral sin aumentar el kilometraje semanal.",
    isEndurance: true,
  },
  gimnasio: {
    label: "Fuerza",
    placeholder: "p. ej. Fuerza máxima en tren inferior, lejos de los días duros.",
    isEndurance: false,
  },
};

/**
 * Etiquetas del énfasis (-2..+2). Deliberadamente descriptivas y NO numéricas:
 * §8.1 avisa de que el eje "cuánta calidad" sí se mueve, pero el eje "de qué
 * tipo" queda casi mudo en build/peak — la UI no debe prometer precisión que el
 * motor no entrega.
 *
 * Cada etiqueta se lee SOLA (es el `title` y el `aria-label` de su escalón), así
 * que dice "calidad" en vez de componer una frase con el texto de ayuda. Ese
 * acoplamiento —"Mucho menos" + "calidad que la doctrina por defecto de este
 * bloque"— era justo lo que hacía que la UI prometiera un grado de precisión
 * (un % concreto sobre la doctrina) que el motor no entrega: lo que mueve el
 * énfasis es el NÚMERO de sesiones de calidad, y el número es entero.
 *
 * ESTADO DEL CABLEADO (Fase 2c, cerrada): `quality_emphasis` SÍ llega al motor
 * para las tres disciplinas de resistencia. La cadena es
 * `mesocycle_discipline_intent` -> `fillFotoGridCore` paso 5b ->
 * `composeDisciplineIntentHooks` (discipline-intent-bias.ts) ->
 * `disciplineQualityFreq` -> `microcycle_zone_distribution`. Lo que NO mueve:
 * `microcycle_zone_targets` (el % de TIEMPO), que sigue siendo territorio de
 * `coach_block_mode`. Y la rama de FUERZA sigue siendo un stub comentado
 * (strength-volume.ts:92, "PUNTO DE ENGANCHE (preparado, NO cableado)"): el
 * enfasis de `gimnasio` todavia no mueve sesiones/semana.
 *
 * POR QUÉ EL -2 SIGUE SIN DECIR "SIN CALIDAD" NI "BLOQUE AERÓBICO PURO":
 * porque no es verdad. El mapeo de fase2-disciplinas-y-fuerza.md §2.4
 * (-2 -> x0.35) NO garantiza cero, y la propia spec lo advierte — "con 6
 * sesiones/sem el -2 ya no llega a cero: correcto, no debe". Verificado contra
 * el motor real en discipline-intent-bias.test.ts ("con 6 sesiones/sem el -2 NO
 * llega a cero"): a 4 sesiones/semana en `build` el -2 sí deja una disciplina en
 * 0 duras, pero a 6 no. La etiqueta tiene que ser verdad en AMBOS casos.
 */
export const QUALITY_EMPHASIS_LABELS: Record<number, string> = {
  [-2]: "Mucha menos calidad",
  [-1]: "Menos calidad",
  0: "Calidad normal del bloque",
  1: "Más calidad",
  2: "Mucha más calidad",
};

export const QUALITY_BAND_LABELS: Record<QualityBand, string> = {
  mid: "Umbral (Z3-Z4)",
  high: "VO2 / neuromuscular (Z5+)",
};

/**
 * Sentinela de "sin valor" para los `<Select>` de @base-ui, que NO aceptan
 * `value=""` (docs/specs/…/fase2-disciplinas-y-fuerza.md §7, commit 095bcf8).
 * Vive aquí, junto al vocabulario, para que la UI y la conversión a dominio
 * usen literalmente la misma constante.
 *
 * RECORDATORIO para quien pinte el selector: además de la sentinela hace falta
 * `<SelectValue>` CON children explícitos, o el trigger pintará el valor CRUDO
 * ("__none__", "mid") en el estado cerrado.
 */
export const NO_QUALITY_BAND = "__none__";

export function isIntentDisciplineCode(code: string): code is IntentDisciplineCode {
  return (INTENT_DISCIPLINES as readonly string[]).includes(code);
}

export function isQualityBand(value: string): value is QualityBand {
  return (QUALITY_BANDS as readonly string[]).includes(value);
}

/**
 * "" / "   " / null / undefined son el MISMO estado: sin frase. Se normalizan a
 * `null` para que abrir un chip y no escribir nada no cuente como cambio (mismo
 * criterio que `coach_block_objective` en saveMesocycleBlockMode).
 */
export function normalizeIntentText(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Recorta el énfasis al rango del CHECK y lo redondea (defensa ante inputs raros). */
export function clampQualityEmphasis(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(QUALITY_EMPHASIS_MAX, Math.max(QUALITY_EMPHASIS_MIN, Math.round(value)));
}

/** Fila por defecto al activar un chip: participa, sin frase, doctrina intacta. */
export function emptyDisciplineIntent(code: IntentDisciplineCode): BlockDisciplineIntent {
  return { disciplineCode: code, intentText: null, qualityEmphasis: 0, qualityBand: null };
}

function sameIntent(a: BlockDisciplineIntent, b: BlockDisciplineIntent): boolean {
  return (
    normalizeIntentText(a.intentText) === normalizeIntentText(b.intentText) &&
    clampQualityEmphasis(a.qualityEmphasis) === clampQualityEmphasis(b.qualityEmphasis) &&
    (a.qualityBand ?? null) === (b.qualityBand ?? null)
  );
}

/**
 * true si dos conjuntos de intención describen lo MISMO (mismas disciplinas
 * activas y mismos valores). El orden no importa: la clave es `discipline_code`.
 * Lo usa la UI para decidir si hay cambios pendientes sin disparar guardados
 * vacíos.
 */
export function sameDisciplineIntents(
  a: readonly BlockDisciplineIntent[],
  b: readonly BlockDisciplineIntent[],
): boolean {
  if (a.length !== b.length) return false;
  const byCode = new Map(b.map((r) => [r.disciplineCode, r]));
  for (const rowA of a) {
    const rowB = byCode.get(rowA.disciplineCode);
    if (!rowB) return false;
    if (!sameIntent(rowA, rowB)) return false;
  }
  return true;
}

/** Ordena por INTENT_DISCIPLINES para que la UI y los tests vean un orden estable. */
export function sortDisciplineIntents(
  rows: readonly BlockDisciplineIntent[],
): BlockDisciplineIntent[] {
  const order = new Map(INTENT_DISCIPLINES.map((code, i) => [code, i]));
  return [...rows].sort(
    (x, y) => (order.get(x.disciplineCode) ?? 99) - (order.get(y.disciplineCode) ?? 99),
  );
}
