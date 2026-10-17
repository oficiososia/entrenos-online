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
 *   ENTRADA 0.82 — semana de ENTRADA (17-oct-2026): la primera semana del
 *                  ciclo siguiente, CARGA SUAVE. NO es descarga
 *                  (`isDeloadMicrocycleType` → false). Solo la pone el
 *                  entrenador a mano en la fila «Tipo» del mapa de temporada.
 *                  Ver `FACTOR_SEMANA_DE_ENTRADA`.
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
/**
 * PARÁMETRO DE DOCTRINA · factor de horas de una semana de ENTRADA — A
 * CALIBRAR POR EL ENTRENADOR. Por defecto 0,82: el escalón más bajo de la
 * rampa de carga del bloque de pico único (`singlePeakBlockSlots`, LO = 0,82,
 * mesocycle-progression.ts), es decir, la primera semana de carga de un bloque
 * nuevo. [heuristica] Es carga suave: menos que una CARGA (1,0), más que una
 * descarga (REC 0,67).
 */
export const FACTOR_SEMANA_DE_ENTRADA = 0.82;

export const MICROCYCLE_TYPE_FACTORS: Record<string, number> = {
  AJUSTE: 0.8,
  CARGA: 1.0,
  IMPACTO: 1.1,
  REC: 0.67,
  RECU: 0.4,
  ENTRADA: FACTOR_SEMANA_DE_ENTRADA,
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

/**
 * Tipos de microciclo que son DESCARGA/reducción de volumen A PROPÓSITO —
 * "esta semana el volumen baja a propósito" (REC/RECU son descarga real,
 * AJUSTE es la semana recortada del taper). CARGA/IMPACTO nunca lo son, ni
 * ENTRADA (carga suave: la primera semana del ciclo siguiente, no descarga).
 *
 * FUENTE ÚNICA (audit motores-duplicados, 2026-08-11): antes había 4 copias
 * de este mismo criterio — `assign-catalog-workouts.ts::isDeloadWeekType`,
 * `compose-mesocycle.ts` (inline), `strength-volume.ts::DISCHARGE_MICRO_TYPES`
 * (las tres coincidían por CASUALIDAD: los 3 valores en MAYÚSCULA, porque hoy
 * es lo único que escribe la BD — ver el contrato del orquestador,
 * supabase/migrations/20260611120000_orchestrate_procs.sql:88, "CARGA |
 * IMPACTO | REC", y `MICROCYCLE_TYPE_FACTORS`/`mesocycleWeekPlan` arriba, que
 * solo emiten mayúscula) — y `lib/coaching/principles.ts::DELOAD_WEEK_TYPES`,
 * con 7 sinónimos en minúscula ("rec", "recu", "ajuste", "descarga",
 * "recupera", "recuperacion", "recuperación") que verificamos MUERTOS: nada
 * escribe `microcycle_type` en minúscula ni con esas etiquetas — ni la BD
 * (contrato de arriba) ni la UI (`MICROCYCLE_TYPE_META` en
 * periodization-foto.tsx usa el MISMO código en mayúscula como label, p.ej.
 * "CARGA", no la palabra española). Se retiran esos 4 sinónimos por ser
 * código muerto confirmado; se conserva la tolerancia a mayúscula/minúscula
 * de REC/RECU/AJUSTE como red de seguridad barata (mismo espíritu defensivo
 * que tenía principles.ts, sin inventar synonyms nuevos). Este módulo ya se
 * autodeclaraba FUENTE ÚNICA de constantes de tipo de microciclo — es pura
 * (sin DB, sin "server-only"), así que tanto `principles.ts` como
 * `compose-mesocycle.ts` (ambos puros) pueden importar de aquí sin arrastrar
 * Supabase.
 */
export function isDeloadMicrocycleType(
  microcycleType: string | null | undefined,
): boolean {
  if (microcycleType == null) return false;
  const t = microcycleType.trim().toUpperCase();
  return t === "REC" || t === "RECU" || t === "AJUSTE";
}

/**
 * ¿Es una semana de ENTRADA? (la primera semana del ciclo siguiente, carga
 * suave, puesta a mano en el mapa de temporada). Para quien tenga que decidir
 * algo propio de ella —«Duplicar y progresar» arranca la escalera en ella
 * (`pasosRelativosDesdeLaBase`, duplicate-week.ts)—; para todo lo demás es una
 * semana de carga. Tolerante a mayúsculas, como `isDeloadMicrocycleType`.
 */
export function esSemanaDeEntrada(microcycleType: string | null | undefined): boolean {
  return microcycleType != null && microcycleType.trim().toUpperCase() === "ENTRADA";
}
