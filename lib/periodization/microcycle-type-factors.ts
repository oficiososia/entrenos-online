/**
 * microcycle-type-factors.ts — Factor de carga por tipo de microciclo.
 *
 * FUENTE ÚNICA de los factores que modulan el volumen/intensidad semanal
 * según el tipo de microciclo. Usada por:
 *   - target-tss.ts       (TSS planificado de la foto)
 *   - seed-plan-volume-core.ts  (sesiones + horas del motor de volumen)
 *
 * Mantener aquí y solo aquí: cualquier ajuste de un factor se propaga
 * automáticamente a ambos módulos.
 *
 * Pura (sin DB, sin server-only) — reutilizable en cliente, servidor y tests.
 */

/**
 * Per-week load factor by microcycle type.
 *
 *   AJUSTE  0.8  — adjust week (slight unload before a race/test)
 *   CARGA   1.0  — reference load week
 *   IMPACTO 1.1  — overload/peak week
 *   REC     0.67 — recovery/deload week   [MEDIDO — ver P8 abajo]
 *   RECU    0.4  — deep recovery week (descarga TOTAL, la excepción)
 *
 * REC = 0.67 [evidencia — dato del entrenador destinatario, no heurística]:
 * medido sobre sus 11 semanas de descarga de 2 años, el volumen total cae
 * ×0,67 (antes teníamos 0,5, una descarga bastante más profunda que la suya).
 * Fuente: docs/specs/importacion-historico-coach/metodologia-destilada.md,
 * principio P8. Este factor es SOLO la MAGNITUD del recorte; DÓNDE cae lo
 * decide la composición por zonas (`ZONE_TYPE_SHIFT` en foto-fill.ts), y la
 * doctrina es tajante: cae en el aeróbico, no en la calidad.
 *
 * RECU = 0.4 se mantiene deliberadamente por debajo: es la vía de DESCARGA
 * TOTAL (la única semana de las 11 que sí bajó también la intensidad fue la de
 * Navidad, contextual). Es la excepción explícita, no el comportamiento por
 * defecto de una descarga.
 *
 * Null/unknown types should fall back to 1.0 — no modulation.
 */
export const MICROCYCLE_TYPE_FACTORS: Record<string, number> = {
  AJUSTE: 0.8,
  CARGA: 1.0,
  IMPACTO: 1.1,
  REC: 0.67,
  RECU: 0.4,
};

/**
 * Resolves the load factor for a microcycle type.
 * Returns 1.0 for null/undefined/unknown types (no modulation).
 */
export function microcycleTypeFactor(
  microcycleType: string | null | undefined,
): number {
  if (microcycleType == null) return 1;
  const f = MICROCYCLE_TYPE_FACTORS[microcycleType];
  return f != null && Number.isFinite(f) && f > 0 ? f : 1;
}
