/**
 * resolve-catalog-workout.ts — Puente COORDENADA → ENTRENO REAL del catálogo.
 *
 * El motor de periodización produce, por sesión, una COORDENADA
 * (disciplina × zona × objetivo × nivel) vía session-objective.ts. Hasta ahora
 * esa coordenada era solo una ETIQUETA: no se enlazaba con un entreno real del
 * catálogo (`workout_blocks`/`workouts`), así que la foto no tenía contenido
 * entrenable y `tss_real`/`eco_real` no eran medibles (D4 del bucle de mejora
 * continua puntuaba etiquetas, no entrenos).
 *
 * Este módulo resuelve, EN MEMORIA (el índice del catálogo se carga una vez),
 * el mejor workout para una coordenada. Puro y determinista → testeable.
 *
 * GOTCHA de cobertura (verificado en BD 2026-07): el catálogo tiene bloques en
 * TODAS las zonas Z1-Z8, pero los objetivos de BASE (recuperacion/base_aerobica/
 * salida_larga/tecnica que produce session-objective para Z1/Z2) NO existen como
 * `objectives` — los bloques Z1/Z2 están tagueados con códigos de calidad. Por
 * eso el match es JERÁRQUICO: intenta objetivo exacto, y si no cae a
 * (disciplina, zona, nivel) — que basta para un entreno REAL de la intensidad
 * correcta. Nunca inventa: si no hay bloque para (disciplina, zona), devuelve null.
 */

export interface CatalogBlockRow {
  /** workouts.id (variación concreta, la que se asigna). */
  workoutId: number;
  disciplineId: number;
  zoneId: number;
  /** Código de zona "Z1".."Z8" (para adaptar desde la zona adyacente en huecos). */
  zoneCode: string;
  objectiveId: number;
  levelId: number;
  /** workout_blocks.estimated_tss (carga PLANEADA real, no estimada). */
  estimatedTss: number | null;
}

export interface ResolvedWorkout {
  block: CatalogBlockRow;
  /**
   * true = GENERADO (adaptado de una zona adyacente porque no había bloque
   * para la coordenada exacta). Es provisional hasta que el coach lo valide;
   * la foto lo marca ≈. false = entreno real del catálogo para la coordenada.
   */
  generated: boolean;
}

/**
 * Elige un workout de la lista por `variationSeed` (rotación determinista):
 * ordena por workoutId y toma el índice `seed % n`. Con seed variando por
 * semana/sesión, la MISMA coordenada NO clona el mismo entreno (P1 it05:
 * "bloques clavados", el mismo rodaje ×36). null si la lista está vacía.
 */
function pickRotating(rows: CatalogBlockRow[], variationSeed: number): CatalogBlockRow | null {
  if (rows.length === 0) return null;
  const sorted = [...rows].sort((a, b) => a.workoutId - b.workoutId);
  const idx = ((Math.trunc(variationSeed) % sorted.length) + sorted.length) % sorted.length;
  return sorted[idx]!;
}

/**
 * Resuelve un workout del catálogo para una coordenada, con VARIEDAD. Prioridad:
 *   1. (disciplina, zona, nivel, objetivo)  — match exacto
 *   2. (disciplina, zona, nivel)            — misma intensidad y nivel
 *   3. (disciplina, zona, objetivo)         — misma intensidad y objetivo
 *   4. (disciplina, zona)                   — al menos la intensidad correcta
 * Dentro del mejor tier con candidatos, ROTA por `variationSeed` (para que la
 * misma coordenada en semanas distintas dé entrenos distintos, no clones).
 * Determinista para un seed dado. null si no hay bloque para (disciplina, zona)
 * — el motor no inventa contenido.
 */
export function resolveCatalogWorkout(
  index: CatalogBlockRow[],
  disciplineId: number,
  zoneId: number,
  levelId: number | null,
  objectiveId: number | null,
  variationSeed = 0,
): CatalogBlockRow | null {
  const inDiscZone = index.filter((r) => r.disciplineId === disciplineId && r.zoneId === zoneId);
  if (inDiscZone.length === 0) return null;
  const tiers: CatalogBlockRow[][] = [
    levelId != null && objectiveId != null
      ? inDiscZone.filter((r) => r.levelId === levelId && r.objectiveId === objectiveId)
      : [],
    levelId != null ? inDiscZone.filter((r) => r.levelId === levelId) : [],
    objectiveId != null ? inDiscZone.filter((r) => r.objectiveId === objectiveId) : [],
    inDiscZone,
  ];
  for (const tier of tiers) {
    const picked = pickRotating(tier, variationSeed);
    if (picked) return picked;
  }
  return null;
}

/** Nº de zona de un código "Z3" → 3; NaN si no aplica. */
function zoneNum(zoneCode: string): number {
  const n = Number(zoneCode.replace(/\D/g, ""));
  return Number.isFinite(n) ? n : NaN;
}

/**
 * Resuelve la coordenada con un entreno REAL del catálogo; si NO existe para esa
 * (disciplina, zona), GENERA uno adaptando el de la ZONA ADYACENTE de la misma
 * disciplina (la más cercana por distancia de zona: Z3 → Z4, Z2, Z5, Z1…). Es
 * el generador de huecos determinista de la Capa 3 (docs/specs/planificacion-
 * 3-capas): la biblioteca no tiene bici Z3 ni natación Z4, así que el plan queda
 * COMPLETO adaptando el vecino más próximo, marcado `generated` (provisional
 * hasta que el coach lo valide). NUNCA inventa de cero — parte de contenido real.
 *
 * @param zoneNeighbors  zonaCode → lista de zonaCodes de la misma disciplina,
 *                        ordenada por cercanía a la zona objetivo (excluida ella).
 * Devuelve null solo si la disciplina no tiene NINGÚN workout.
 */
export function resolveOrGenerate(
  index: CatalogBlockRow[],
  disciplineId: number,
  zoneId: number,
  zoneCode: string,
  levelId: number | null,
  objectiveId: number | null,
  variationSeed = 0,
): ResolvedWorkout | null {
  const exact = resolveCatalogWorkout(index, disciplineId, zoneId, levelId, objectiveId, variationSeed);
  if (exact) return { block: exact, generated: false };

  // Hueco: adapta de la zona adyacente de la misma disciplina, por cercanía.
  // DESEMPATE CONSERVADOR (decisión it11, P1): cuando dos zonas están a la misma
  // distancia de la prescrita (p.ej. Z3 y Z5 para un Z4 sin contenido), gana la
  // MÁS FÁCIL (número menor). Es intencional: un stand-in GENERADO no vetado debe
  // errar hacia MENOS intensidad (menos riesgo de lesión con una sesión dura sin
  // revisar), va marcado provisional, y el coach lo reemplaza por contenido real
  // desde el copiloto de biblioteca. La honestidad la da assign-catalog-workouts:
  // el planned_tss se pondera por la zona ENTREGADA (Z3), no la prescrita (Z4),
  // así el número de carga no miente. No es "hacia arriba" a propósito.
  const target = zoneNum(zoneCode);
  const inDisc = index.filter((r) => r.disciplineId === disciplineId);
  if (inDisc.length === 0) return null;
  const zonesByDistance = [...new Set(inDisc.map((r) => r.zoneCode))]
    .filter((zc) => zc !== zoneCode)
    .sort((a, b) => Math.abs(zoneNum(a) - target) - Math.abs(zoneNum(b) - target) || zoneNum(a) - zoneNum(b));
  for (const zc of zonesByDistance) {
    const zId = inDisc.find((r) => r.zoneCode === zc)?.zoneId;
    if (zId == null) continue;
    const adapted = resolveCatalogWorkout(index, disciplineId, zId, levelId, objectiveId, variationSeed);
    if (adapted) return { block: adapted, generated: true };
  }
  return null;
}
