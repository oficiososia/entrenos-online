/**
 * Lógica pura de la pantalla de catálogo `/metodologias`: QUÉ fases se le
 * enseñan al coach y de qué plantilla de zona sale cada una.
 *
 * Vive aquí (y no en la server action) porque es la parte que hay que poder
 * probar: es exactamente donde la pantalla se desacoplaba del motor.
 *
 * DOS VOCABULARIOS DE FASE conviven en la base de datos:
 *   - `methodology_phase_guidance.phase_code`: las 6 fases reales
 *     (`training_phases.code`) + 3 legacy (build/peak/race) que la migración
 *     20260620200000 conservó por compatibilidad.
 *   - `methodology_zone_templates.phase_code`: SOLO las 4 del motor
 *     (base/build/peak/race).
 * El puente entre ambas es `toMethodologyPhaseCode` (phase-mapping.ts), la
 * misma función que usa el sembrado real (`seed-zone-targets.ts`).
 */

/** Las 6 fases reales, en orden cronológico (= `training_phases.code`). */
export const REAL_PHASE_ORDER = [
  "base",
  "especifico",
  "pico",
  "descarga",
  "transicion",
  "mantenimiento",
] as const;

/** Fases legacy que la migración 20260620200000 dejó vivas por compatibilidad. */
export const LEGACY_PHASE_ORDER = ["build", "peak", "race"] as const;

/** Lo mínimo que necesita esta lógica de una fila de guidance. */
export interface CatalogPhaseLike {
  phase_code: string;
  /** Fase de `methodology_zone_templates` de la que salen sus zonas. */
  zone_template_phase: string;
  /** Otras fases que leen esa misma plantilla (lo rellena `annotateSharedZoneTemplates`). */
  zone_shared_with: string[];
}

/**
 * QUÉ FASES VE EL COACH.
 *
 * Replica EXACTAMENTE la regla de `buildMethodologyPromptSection`
 * (lib/ai/methodology-prompt.ts): cuando existen fases reales más allá de
 * `base`, las legacy se descartan; si solo hay datos legacy (base de datos sin
 * la migración aplicada), se enseñan esas. Así la pantalla muestra el mismo
 * conjunto de fases que el motor inyecta en el prompt — antes pintaba tarjetas
 * "Build/Peak/Race" que no existen en `training_phases` y que nadie lee.
 */
export function selectAndSortCatalogPhases<T extends { phase_code: string }>(
  phases: readonly T[],
): T[] {
  const present = new Set(phases.map((p) => p.phase_code));
  const hasRealBeyondBase = REAL_PHASE_ORDER.some(
    (code) => code !== "base" && present.has(code),
  );

  const order: readonly string[] = hasRealBeyondBase
    ? REAL_PHASE_ORDER
    : ["base", ...LEGACY_PHASE_ORDER];
  const orderMap = new Map(order.map((code, idx) => [code, idx]));

  return phases
    .filter((p) => orderMap.has(p.phase_code))
    .sort((a, b) => orderMap.get(a.phase_code)! - orderMap.get(b.phase_code)!);
}

/**
 * Marca qué fases COMPARTEN plantilla de zona.
 *
 * El mapeo a las 4 fases del motor no es 1:1: transición y mantenimiento caen
 * ambas en `base`, igual que la propia base. Es decir, tocar las zonas de
 * "Mantenimiento" cambia también las de "Base" y "Transición". Callarlo sería
 * el mismo tipo de mentira que arregla este módulo, así que se anota y la UI
 * lo avisa antes de editar.
 */
export function annotateSharedZoneTemplates<T extends CatalogPhaseLike>(
  phases: readonly T[],
): T[] {
  const byTemplate = new Map<string, string[]>();
  for (const p of phases) {
    const list = byTemplate.get(p.zone_template_phase) ?? [];
    list.push(p.phase_code);
    byTemplate.set(p.zone_template_phase, list);
  }
  return phases.map((p) => ({
    ...p,
    zone_shared_with: (byTemplate.get(p.zone_template_phase) ?? []).filter(
      (code) => code !== p.phase_code,
    ),
  }));
}
