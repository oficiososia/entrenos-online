/**
 * strength-volume.ts — Deterministic gym/fuerza session count per week.
 *
 * Doctrine: la fuerza pesada (>=80% 1RM) mejora la economia de carrera y el
 * rendimiento de resistencia sin acumular masa. Al acercarse a competicion NO
 * se baja la carga, se baja el VOLUMEN/FRECUENCIA (1 sesion pesada/semana
 * mantiene la ganancia). Fuentes: Llanos-Lagos 2024/2025, Vikmoen 2016,
 * Spiering 2021. Ver docs/specs/gym-fuerza/spec.md.
 *
 * La fuerza es TRANSVERSAL (no depende de la metodologia de zonas ni de la
 * distancia del evento). En v1 es un default determinista por meta-fase. No
 * hay dimension de HORAS en v1 (planned_duration_s = null); solo nº de
 * sesiones, que es lo que muestra la fila "GYM Nº ses" de la foto.
 *
 * Pure (no DB, no LLM, deterministic) — unit-tested directly.
 */

import { isHardZone } from "./session-scheduler";
import type { MotorPhase } from "./phase-map";

/**
 * Sesiones de fuerza por defecto segun la meta-fase del motor.
 *
 * DISCREPANCIA CONOCIDA con P12 (metodologia-destilada.md) — NO se corrige aqui
 * a proposito. El entrenador medido hace lo contrario: concentra el 56 % de sus
 * 27 sesiones de fuerza del ano en el mes POSTERIOR a la carrera A y hace CERO
 * durante el bloque de mas volumen de bici. Esta tabla es doctrina de otro
 * origen (Bompa/Friel + Llanos-Lagos/Vikmoen/Spiering, ver cabecera) con sus
 * propias fuentes, asi que recalibrarla es una decision de doctrina aparte
 * (fase 5 de docs/specs/intencion-mesociclo/fase2-disciplinas-y-fuerza.md §6).
 * Lo que la sobrescribira es la INTENCION POR BLOQUE del coach, no un cambio de
 * default — ver el punto de enganche comentado bajo `strengthSessionsForPhase`.
 *
 * base     -> 3: Adaptacion Anatomica + Fuerza Maxima (mayor volumen).
 * build    -> 2: Conversion a potencia; mantiene estimulo pero cede tiempo
 *                al bloque de resistencia especifica.
 * peak     -> 1: Mantenimiento (carga alta, volumen minimo; Spiering 2021).
 * race     -> 1: Igual que peak — mantenimiento en semana de competicion.
 * taper    -> 1: Descarga de resistencia, pero la fuerza se mantiene con 1
 *                sesion para no perder ganancia neuro.
 * recovery -> 1: Fase de transicion post-temporada; regeneracion activa.
 *
 * Fallback ante fase desconocida: 1 (conservador).
 */
const GYM_SESSIONS_BY_PHASE: Record<MotorPhase, number> = {
  base:     3,
  build:    2,
  peak:     1,
  race:     1,
  taper:    1,
  recovery: 1,
};

/**
 * Tipos de microciclo que aplican reduccion de -1 sesion de gym.
 *
 * REC / RECU son semanas de descarga clasica (50-40% de carga). AJUSTE es una
 * semana de regulacion (80%). En todas ellas se reduce la frecuencia de gym
 * en 1 sesion para que la fatiga acumulada pueda disiparse sin que la fuerza
 * interfiera con la recuperacion del sistema neuromuscular.
 *
 * CARGA (factor 1.0) e IMPACTO (factor 1.1) no reducen: son semanas de carga
 * normal o elevada donde la sesion de fuerza es parte del estimulo buscado.
 */
const DISCHARGE_MICRO_TYPES = new Set(["REC", "RECU", "AJUSTE"]);

/**
 * Devuelve el numero de sesiones de fuerza por semana dado:
 *   - la meta-fase del motor (base / build / peak / race / taper / recovery)
 *   - el tipo de microciclo (REC / RECU / AJUSTE → -1 sesion; CARGA / IMPACTO
 *     → sin cambio). null/undefined = semana normal (sin modificador).
 *
 * Minimo siempre 0 (nunca devuelve negativo).
 *
 * @example
 * strengthSessionsForPhase("base")           // 3
 * strengthSessionsForPhase("build")          // 2
 * strengthSessionsForPhase("base", "REC")    // 2  (3 - 1)
 * strengthSessionsForPhase("build", "RECU")  // 1  (2 - 1)
 * strengthSessionsForPhase("peak", "REC")    // 0  (1 - 1, min 0)
 */
export function strengthSessionsForPhase(
  metaPhase: MotorPhase,
  microcycleType?: string | null,
): number {
  const base = GYM_SESSIONS_BY_PHASE[metaPhase] ?? 1;
  const reduction = microcycleType != null && DISCHARGE_MICRO_TYPES.has(microcycleType) ? 1 : 0;
  return Math.max(0, base - reduction);
}

// ---------------------------------------------------------------------------
// PUNTO DE ENGANCHE (preparado, NO cableado) — la intencion por bloque manda
// ---------------------------------------------------------------------------
//
// Fase 2a (en curso en paralelo) crea la tabla `mesocycle_discipline_intent`
// con `(mesocycle_id, discipline_code, quality_emphasis)`. Cuando exista, la
// fila de `gimnasio` SOBRESCRIBE la tabla de arriba y se convierte en el
// interruptor real de la fuerza (`athletes.includes_gym` pasa a ser solo el
// default del plan). Mapeo disenado en fase2-disciplinas-y-fuerza.md §4.3:
//
//   quality_emphasis  -2 -> 0 sesiones   (el coach apaga la fuerza este bloque)
//                     -1 -> tabla - 1
//                      0 -> tabla (GYM_SESSIONS_BY_PHASE)
//                     +1 -> tabla + 1
//                     +2 -> 3 sesiones
//
// export function strengthSessionsForWeek(
//   metaPhase: MotorPhase,
//   microcycleType?: string | null,
//   gymEmphasis?: number | null,   // <- mesocycle_discipline_intent.quality_emphasis
// ): number
//
// NO se implementa en esta fase: depende de una tabla que aun no existe y
// cablearla en falso obligaria a un try/catch 42P01 en el camino caliente. En
// cuanto la migracion este aplicada, este es el UNICO sitio que cambia: el
// resto de la cadena (seed-plan-volume-core -> microcycle_plan_volume ->
// assignStrengthSessions -> calendario) ya lee de aqui.

// ---------------------------------------------------------------------------
// La ESCALERA DE FUERZA — la TERCERA mecanica de peldano (P12)
// ---------------------------------------------------------------------------

/** Un peldano de la escalera de fuerza. */
export interface StrengthRung {
  /** Series. */
  sets: number;
  /** Repeticiones por serie. */
  reps: number;
  /** Intensidad relativa, % de 1RM. */
  pct1rm: number;
  /** Descanso entre series, en segundos. */
  restS: number;
  /**
   * Numero entre parentesis del titulo LITERAL del entrenador (`3 x 8 (20)`,
   * `4 x 6 (12)`, `4 x 5 (10)`). El historico NO documenta que mide, y dos
   * hipotesis quedan descartadas por los propios datos: no son kg (bajarian
   * mientras sube el %1RM, imposible para el mismo ejercicio) ni el total de
   * repeticiones (3x8 = 24, no 20). Se reproduce VERBATIM porque el titulo es
   * del entrenador, no nuestro; cuando se sepa que mide, se le pone nombre.
   * Fuente: docs/specs/importacion-historico-coach/progresiones.md §6.
   */
  titleParen: number;
}

/**
 * P12 — «La fuerza es un bloque de transicion y progresa AL REVES»
 * (docs/specs/importacion-historico-coach/metodologia-destilada.md §P12).
 *
 * Escalera MEDIDA sobre dos anos del historico del entrenador:
 *
 *   3 x 8 ~65 % 1RM  ->  4 x 6 ~75 %  ->  4 x 5 ~80 %
 *
 * Las repeticiones BAJAN mientras el %1RM SUBE. Es la TERCERA mecanica de
 * peldano del motor —tras la de VOLUMEN y la de DENSIDAD (P5)— y la unica que
 * progresa en sentido CONTRARIO a la resistencia. Por eso no cabe en
 * `progression.ts`, que solo sabe sumar `delta` a `repeat.reps`: sumar ahi
 * daria 3x8 -> 3x9 -> 3x10, justo lo que este entrenador NO hace.
 *
 * Los descansos (90/120/150 s) acompanan la subida de intensidad relativa: el
 * titulo medido del primer peldano trae `R:1m30` explicito y la progresion de
 * descanso con el %1RM es el estandar de fuerza maxima.
 *
 * Aviso de granularidad (P12 / progresiones.md §6): en fuerza la unidad de
 * progresion REAL del entrenador es el BLOQUE de 3-14 semanas, no la semana.
 * Esta escalera se indexa hoy por semana del mesociclo porque es el contrato
 * que la fase 2b necesita (peldano = semana del bloque, fase2-disciplinas-y-
 * fuerza.md §8.4); generalizar "peldano = bloque" es el arco de P4/P5.
 */
export const STRENGTH_LADDER: readonly StrengthRung[] = [
  { sets: 3, reps: 8, pct1rm: 65, restS: 90,  titleParen: 20 },
  { sets: 4, reps: 6, pct1rm: 75, restS: 120, titleParen: 12 },
  { sets: 4, reps: 5, pct1rm: 80, restS: 150, titleParen: 10 },
] as const;

/** La dosis de fuerza de una semana: el peldano + su titulo listo para escribir. */
export interface StrengthDose extends StrengthRung {
  /** Peldano REAL aplicado (ya acotado al rango de la escalera). */
  stepIndex: number;
  /**
   * Titulo en el formato LITERAL del entrenador — `3 x 8 (20) ~65% 1RM. R:1m30`.
   * En su sistema la dosis va en el TITULO y los ejercicios en la descripcion
   * (analisis-y-adaptacion.md §5.1); por eso esto es exactamente lo que se
   * escribe en `workout_assignments.custom_description` mientras no exista
   * `type:"strength"` en structure.ts (fase 3).
   */
  title: string;
}

/**
 * Descanso en la notacion del entrenador: 90 -> `1m30`, 120 -> `2m`,
 * 150 -> `2m30`, 45 -> `45s`. Puro.
 */
export function formatStrengthRest(restS: number): string {
  const total = Math.max(0, Math.round(restS));
  const m = Math.floor(total / 60);
  const s = total % 60;
  if (m === 0) return `${s}s`;
  return s === 0 ? `${m}m` : `${m}m${String(s).padStart(2, "0")}`;
}

/**
 * Dosis de fuerza del peldano `stepIndex` (0-based). Fuera de rango se ACOTA a
 * los extremos —nunca falla ni cicla—: una semana 4+ de un mesociclo se queda
 * en el peldano mas alto en vez de volver a 3x8, que seria retroceder a mitad
 * de bloque. Coherente con P8 (la descarga recorta volumen aerobico y CONSERVA
 * la calidad): en una semana REC la fuerza baja de FRECUENCIA
 * (`strengthSessionsForPhase`, -1 sesion) pero no de dosis.
 *
 * @example
 * strengthDoseForStep(0).title // "3 x 8 (20) ~65% 1RM. R:1m30"
 * strengthDoseForStep(1).title // "4 x 6 (12) ~75% 1RM. R:2m"
 * strengthDoseForStep(2).title // "4 x 5 (10) ~80% 1RM. R:2m30"
 */
export function strengthDoseForStep(stepIndex: number): StrengthDose {
  const last = STRENGTH_LADDER.length - 1;
  const idx = Number.isFinite(stepIndex)
    ? Math.min(last, Math.max(0, Math.floor(stepIndex)))
    : 0;
  const rung = STRENGTH_LADDER[idx]!;
  return {
    ...rung,
    stepIndex: idx,
    title: `${rung.sets} x ${rung.reps} (${rung.titleParen}) ~${rung.pct1rm}% 1RM. R:${formatStrengthRest(rung.restS)}`,
  };
}

/**
 * ¿Este texto es un titulo de dosis de fuerza de los que escribe este motor?
 * Se usa para la IDEMPOTENCIA de `assignStrengthSessions` (no duplicar la
 * fuerza de un dia/semana que ya la tiene) sin borrar asignaciones ajenas: un
 * `workout_id` nulo tambien lo tienen las sesiones de biblioteca (`session_id`)
 * y el texto libre que el coach escribe a mano desde `assignWorkout`.
 */
export function isStrengthDoseTitle(text: string | null | undefined): boolean {
  if (!text) return false;
  return /^\s*\d+\s*x\s*\d+\b.*\b1RM\b/i.test(text);
}

// ---------------------------------------------------------------------------
// Colocacion de la fuerza en la semana
// ---------------------------------------------------------------------------

/** Un dia ya programado con sus sesiones de RESISTENCIA (solo hace falta la zona). */
export interface StrengthPlacementDay {
  /** 1 = lunes .. 7 = domingo. */
  day: number;
  sessions: ReadonlyArray<{ zone: string }>;
}

/** Distancia minima de `day` a los dias ya elegidos (Infinity si no hay ninguno). */
function minDistanceTo(day: number, chosen: readonly number[]): number {
  let best = Infinity;
  for (const c of chosen) best = Math.min(best, Math.abs(day - c));
  return best;
}

/**
 * Comparacion lexicografica NUMERICA de dos claves de criterios. `a < b` sobre
 * arrays haria comparacion de STRINGS ("-2" > "-10"), que rompe con los valores
 * negativos que usa el criterio de separacion.
 */
function lexLess(a: readonly number[], b: readonly number[]): boolean {
  for (let i = 0; i < a.length; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x < y;
  }
  return false;
}

/**
 * Coloca `nGym` sesiones de fuerza en la semana, DESPUES del endurance y
 * EVITANDO los dias con sesion dura (Z4+). Devuelve un dia (1..7) por sesion.
 *
 * Por que esta regla SI se puede afirmar, a diferencia de la de resistencia:
 * la interferencia FUERZA + RESISTENCIA esta estudiada de verdad —Hickson 1980,
 * meta-analisis Wilson 2012, y Robineau 2016, que mide el efecto de la
 * separacion y encuentra que <6 h degrada la adaptacion mientras que >=6 h la
 * preserva—. La cabecera de `session-scheduler.ts` (L5-13) documenta
 * honestamente lo contrario para resistencia+resistencia: NO existe estudio que
 * mida dos duras de distinta disciplina de resistencia el mismo dia, y aquella
 * regla se declara [HEURISTICA] extrapolada. Aqui hay evidencia; alli no. Esa
 * asimetria es la razon de que la fuerza tenga su propio colocador.
 *
 * Por eso tampoco pasa por `buildWeekSchedule`: su entrada es `ZoneCount` y una
 * sesion de fuerza NO tiene zona. Inventarle una pseudo-zona para colarla
 * contaminaria la semantica de la rejilla (y de `isHardZone`, y del reparto de
 * carga por zona). Entra un dia despues, no una zona mas.
 *
 * Criterios, en orden lexicografico estricto:
 *   1. dia SIN sesion dura (Z4+)  — la regla con evidencia;
 *   2. lo mas lejos posible de las otras sesiones de fuerza ya colocadas;
 *   3. dia con menos carga de endurance (asi la fuerza rehuye sola el dia de la
 *      salida larga, que suele ser el mas cargado);
 *   4. dia mas temprano — desempate determinista.
 *
 * Solo repite dia cuando `nGym` supera los dias disponibles (nunca deja una
 * sesion sin colocar en silencio). Puro y determinista.
 */
export function placeStrengthSessions(
  scheduledDays: readonly StrengthPlacementDay[],
  nGym: number,
  availableDays: readonly number[],
): number[] {
  const n = Number.isFinite(nGym) ? Math.max(0, Math.floor(nGym)) : 0;
  const days = [...new Set(availableDays.filter((d) => d >= 1 && d <= 7))].sort((a, b) => a - b);
  if (n === 0 || days.length === 0) return [];

  const hardDays = new Set<number>();
  const loadByDay = new Map<number, number>();
  for (const d of scheduledDays) {
    loadByDay.set(d.day, (loadByDay.get(d.day) ?? 0) + d.sessions.length);
    if (d.sessions.some((s) => isHardZone(s.zone))) hardDays.add(d.day);
  }

  const chosen: number[] = [];
  for (let i = 0; i < n; i++) {
    const taken = new Set(chosen);
    const pool = days.filter((d) => !taken.has(d));
    // Solo cuando ya no queda dia libre se permite doblar (nGym > dias).
    const candidates = pool.length > 0 ? pool : days;
    let best = candidates[0]!;
    let bestKey: [number, number, number, number] | null = null;
    for (const d of candidates) {
      const key: [number, number, number, number] = [
        hardDays.has(d) ? 1 : 0,
        -minDistanceTo(d, chosen),
        loadByDay.get(d) ?? 0,
        d,
      ];
      if (bestKey === null || lexLess(key, bestKey)) {
        bestKey = key;
        best = d;
      }
    }
    chosen.push(best);
  }
  return chosen;
}
