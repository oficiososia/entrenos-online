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

import { FACTOR_DESCARGA_POR_DEFECTO } from "./factor-de-descarga";

/**
 * Per-week load factor by microcycle type.
 *
 *   AJUSTE  0.8  — adjust week (slight unload before a race/test)
 *   CARGA   1.0  — reference load week
 *   IMPACTO 1.1  — overload/peak week
 *   REC     0.70 — recovery/deload week: el de un 3+1, LEÍDO de
 *                  `factor-de-descarga.ts` (FACTOR_DESCARGA_POR_DEFECTO)
 *   RECU    0.4  — deep recovery week (descarga TOTAL, la excepción)
 *   ENTRADA 0.82 — semana de ENTRADA (17-oct-2026): la primera semana del
 *                  ciclo siguiente, CARGA SUAVE. NO es descarga
 *                  (`isDeloadMicrocycleType` → false). Solo la pone el
 *                  entrenador a mano en la fila «Tipo» del mapa de temporada.
 *                  Ver `FACTOR_SEMANA_DE_ENTRADA`.
 *
 * REC = `FACTOR_DESCARGA_POR_DEFECTO` (0,70, 17-oct-2026): la descarga por
 * defecto del motor (un 3+1) sale de UN sitio, `factor-de-descarga.ts`, que
 * es también el que usa `mesocycleWeekPlan` para las horas; así la Foto, el
 * TSS objetivo y el sembrador sin plan semanal no descargan distinto que el
 * mapa. Hasta entonces valía 0,67, su dato MEDIDO (P8,
 * docs/specs/importacion-historico-coach/metodologia-destilada.md: sus 11
 * descargas de 2 años, volumen ×0,67), que sigue aquí como
 * `VOLUMEN_DESCARGA_MEDIDO_P8` para quien hable de su historia (no del
 * motor). Este factor es SOLO la MAGNITUD del recorte; DÓNDE cae lo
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
 * CALIBRAR POR EL ENTRENADOR. Por defecto 0,82. [heuristica] Es carga suave:
 * menos que una CARGA (1,0), más que una descarga (REC 0,70). Hasta el
 * 22-oct-2026 era el escalón más bajo de la rampa del bloque de pico único
 * (0,82→1,18); esa rampa ya es casi plana (`rampa-del-ciclo.ts`, +4 % por semana de carga), así
 * que el 0,82 ya no sale de ella: queda como valor propio, pendiente de que
 * él lo confirme.
 */
export const FACTOR_SEMANA_DE_ENTRADA = 0.82;

/**
 * [evidencia — dato del entrenador destinatario] Volumen de SUS semanas de
 * descarga medido sobre 2 temporadas (P8): ×0,67. Es un HECHO de su historia
 * (lo cita el corpus, `lib/corpus/reglas-de-lectura.ts`, y lo usan como factor
 * de «solo rodajes» y de la transición tras una carrera, `mapa-temporada/parametros.ts`),
 * no el factor de descarga del motor, que vive en `factor-de-descarga.ts`.
 */
export const VOLUMEN_DESCARGA_MEDIDO_P8 = 0.67;

export const MICROCYCLE_TYPE_FACTORS: Record<string, number> = {
  AJUSTE: 0.8,
  CARGA: 1.0,
  IMPACTO: 1.1,
  REC: FACTOR_DESCARGA_POR_DEFECTO,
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

/**
 * ¿Es una semana de IMPACTO? (el pico de carga del bloque, la última de carga
 * antes de su descarga). Para quien decida algo propio de ella —«Duplicar y
 * progresar» sube también la calidad de los textos en ella (decisión del
 * entrenador, 29-oct-2026; `progresarTexto`, progresar-texto.ts)—; para todo
 * lo demás es una semana de carga. Tolerante a mayúsculas, como las de arriba.
 */
export function esSemanaDeImpacto(microcycleType: string | null | undefined): boolean {
  return microcycleType != null && microcycleType.trim().toUpperCase() === "IMPACTO";
}
