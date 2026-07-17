/**
 * Rubric del "entrenador experto" — fuente única compartida por:
 * - el prompt del crítico LLM (`expert-review.ts`),
 * - el harness offline (`.claude/agents/entrenador-juez.md`, v2 §7),
 * - los checks deterministas (`expert-checks.ts`), que etiquetan `dimension`
 *   con estos mismos ids.
 *
 * Las 5 dimensiones y su redacción son IDÉNTICAS al rubric del juez
 * (`.claude/agents/entrenador-juez.md`): no lo reinventes, solo lo encodamos
 * como constante estructurada para que el prompt y el offline no diverjan.
 */

export const EXPERT_REVIEW_DIMENSIONS = [
  {
    id: "coherencia",
    label: "Coherencia",
    description:
      "Estructura lógica (calentamiento → técnica/activación → serie principal → vuelta a la calma); transiciones sensatas.",
  },
  {
    id: "progresion_intensidad",
    label: "Progresión de intensidad",
    description:
      "Calentamiento y vuelta a la calma en Z1-Z2 con volumen suficiente; la serie principal en su zona declarada; priming (activación ascendente) antes de un main de alta intensidad (Z4+). Penaliza empezar a tope o cerrar fuerte.",
  },
  {
    id: "ataca_objetivo",
    label: "Ataca el objetivo",
    description:
      "En sesión nueva: respeta objetivo + zona + nivel pedidos. En variación: el trabajo correctivo ataca DE VERDAD la debilidad indicada y RESPETA la serie principal sin tocarla.",
  },
  {
    id: "variedad",
    label: "Variedad",
    description:
      "Estilos/modos/material variados y con sentido; evita una sesión monótona (todo crol a nado).",
  },
  {
    id: "realismo",
    label: "Realismo",
    description:
      "Ejecutable por un nadador real: salidas (c/) realistas para el nivel, descansos claros, volumen y material bien usados y con sentido.",
  },
] as const;

export type ExpertReviewDimensionId = (typeof EXPERT_REVIEW_DIMENSIONS)[number]["id"];

/**
 * Regla de oro de veracidad (idéntica a la del motor de individualización,
 * ver `docs/specs/copiloto-individualizacion/pre-implementacion-gate.md` §2):
 * el rationale del crítico y de la propuesta debe etiquetar SIEMPRE:
 * - `[evidencia]` — SOLO para lo medido con fuente real de este allow-list.
 * - `[heuristica]` — para todo lo demás (magnitudes exactas, elección de
 *   material, longitud de cooldown, número de repeticiones, juicio de
 *   entrenador sin RCT que lo mida con esa precisión).
 *
 * NUNCA inventar fuentes ni citar fuera de este allow-list como `[evidencia]`.
 *
 * Ampliado (F1b, `docs/metodologias/estructura-sesion-validez.md` §7.4 punto 4)
 * con los autores del brief de validez estructural que respaldan los checks
 * NUEVOS de `expert-checks.ts` (techo de calentamiento, descansos Z5-Z8,
 * honestidad de la vuelta a la calma): Van Hooren, McGowan, Zochowski, Neiva,
 * Cuenca-Fernández, Buchheit, Laursen, Bogdanis.
 */
export const EVIDENCE_ALLOW_LIST = [
  "Bosquet",
  "Mujika",
  "Nielsen",
  "Impellizzeri",
  "Buist",
  "Silva Oliveira",
  "Filipas", // solo dirección, no magnitudes exactas
  "Karsten",
  "Joyner", // solo dirección, no magnitudes exactas
  "Van Hooren", // vuelta a la calma / aclarado de lactato (única certeza consistente)
  "McGowan", // decaimiento del calentamiento — dirección alta, magnitudes triangulizadas
  "Zochowski", // réplica en natación del decaimiento del calentamiento
  "Neiva", // techo de calentamiento (calentar de más también perjudica)
  "Cuenca-Fernández", // techo de transición pasiva tras el calentamiento
  "Buchheit", // descansos Z5-Z8 (VO2max/anaeróbico), solo dirección + magnitud moderada
  "Laursen", // co-autor de Buchheit & Laursen 2013 (descansos Z5-Z8)
  "Bogdanis", // resíntesis de PCr — descansos Z7-Z8, extrapolación ciclismo→natación
] as const;

export type EvidenceAllowListAuthor = (typeof EVIDENCE_ALLOW_LIST)[number];

/** Autores del allow-list cuya evidencia solo respalda DIRECCIÓN, nunca magnitudes exactas. */
export const EVIDENCE_DIRECTION_ONLY: readonly EvidenceAllowListAuthor[] = [
  "Filipas",
  "Joyner",
] as const;

/** Marcador de cita medida (fuente real del allow-list). */
export const EVIDENCE_TAG = "[evidencia]";

/** Marcador de juicio de entrenador / heurística (todo lo demás). */
export const HEURISTIC_TAG = "[heuristica]";

/**
 * ¿El texto usa el marcador `[evidencia]` en algún punto? Útil para el guard
 * de tests: cualquier rationale que use `[evidencia]` debe poder justificarse
 * con un autor del allow-list en el mismo texto.
 */
export function containsEvidenceTag(text: string): boolean {
  return text.includes(EVIDENCE_TAG);
}

/** ¿El texto usa el marcador `[heuristica]`? */
export function containsHeuristicTag(text: string): boolean {
  return text.includes(HEURISTIC_TAG);
}

/**
 * ¿El texto cita al menos un autor del allow-list? Guard mínimo para detectar
 * un `[evidencia]` sin respaldo real (rationale que etiqueta como medido algo
 * que no cita ninguna de las fuentes verificadas).
 */
export function citesAllowListAuthor(text: string): boolean {
  return EVIDENCE_ALLOW_LIST.some((author) => text.includes(author));
}
