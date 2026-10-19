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
import type { PlanPhase } from "./discipline-volume";
import { GYM_SESIONES_POR_FASE } from "./doctrina-gimnasio";
import { isDeloadMicrocycleType } from "./microcycle-type-factors";

/**
 * Traduccion `MotorPhase` -> `PlanPhase` para leer la tabla de doctrina del
 * gimnasio (`GYM_SESIONES_POR_FASE`, doctrina-gimnasio.ts).
 *
 * LA TABLA DE SESIONES DE FUERZA POR FASE YA NO VIVE AQUI (2026-08-16). Se
 * mudo a `lib/periodization/doctrina-gimnasio.ts` junto con el SEGUNDO dial que
 * pidio el entrenador —las HORAS disponibles del atleta— para que los dos
 * vivan en el mismo sitio con su procedencia al lado. Este fichero conserva
 * `strengthSessionsForPhase` como la lectura de SOLO-FASE de esa tabla (ver su
 * docblock); la ruta viva del motor es `sesionesDeGymPorSemana`.
 *
 * `race` -> `peak`: PlanPhase no tiene fase de competicion propia y la doctrina
 * es la misma (mantenimiento: carga alta, volumen minimo). `recovery` ->
 * `transition`: el bloque de transicion post-temporada.
 *
 * DISCREPANCIA CONOCIDA con P12 (metodologia-destilada.md) — NO se corrige a
 * proposito. El entrenador medido hace lo contrario: concentra el 56 % de sus
 * 27 sesiones de fuerza del ano en el mes POSTERIOR a la carrera A y hace CERO
 * durante el bloque de mas volumen de bici. La tabla es doctrina de otro origen
 * (Bompa/Friel + Llanos-Lagos/Vikmoen/Spiering) con sus propias fuentes, asi
 * que recalibrarla es una decision de doctrina aparte (fase 5 de
 * docs/specs/intencion-mesociclo/fase2-disciplinas-y-fuerza.md §6). Lo que la
 * sobrescribira es la INTENCION POR BLOQUE del coach, no un cambio de default —
 * ver el punto de enganche comentado bajo `strengthSessionsForPhase`.
 */
const PLAN_PHASE_BY_MOTOR_PHASE: Record<MotorPhase, PlanPhase> = {
  base:     "base",
  build:    "build",
  peak:     "peak",
  race:     "peak",
  taper:    "taper",
  recovery: "transition",
};

/**
 * Sesiones de fuerza en semana de MANTENIMIENTO (bloque de sostenimiento
 * fuera de temporada — training_phases.code = "mantenimiento").
 *
 * EL NUMERO YA NO VIVE AQUI: es `GYM_SESIONES_POR_FASE.maintenance`
 * (doctrina-gimnasio.ts), donde el entrenador lo fijo explicitamente en 1
 * («en mantenimiento/pico, 1», 2026-08-16) — antes era un valor conservador
 * elegido por el codigo a falta de doctrina. Lo que queda aqui es el MOTIVO por
 * el que hace falta un parametro explicito en vez de deducirlo de `MotorPhase`:
 *
 * INCOHERENCIA CORREGIDA (audit motores-duplicados, 2026-08-11): `MotorPhase`
 * (phase-map.ts, la fuente unica declarada del vocabulario espanol->ingles)
 * colapsa "mantenimiento" -> "base" para TODOS sus consumidores. Eso es
 * razonable para varios de ellos (p.ej. que patron semanal usar), pero aqui
 * hacia que una semana de mantenimiento heredara GYM_SESSIONS_BY_PHASE.base=3
 * -- el MAXIMO de toda la tabla -- mientras el motor de resistencia
 * (discipline-volume.ts::PHASE_VOLUME_FACTOR.maintenance=0.6, muy por debajo
 * de base=0.85) SI reduce sus horas correctamente para la misma semana. Dos
 * diccionarios independientes del MISMO training_phases.code, en desacuerdo:
 * mismo microciclo, resistencia bajaba y fuerza no.
 *
 * No se extiende `MotorPhase` con un valor "maintenance" (habria forzado
 * ademas una decision de doctrina no pedida en
 * lib/planning/workout-selector.ts::WEEK_PLANNER_PHASE_BY_MOTOR_PHASE, que
 * SI depende de las 6 fases de MotorPhase para elegir patron semanal). En su
 * lugar, `strengthSessionsForPhase` acepta la senal de mantenimiento como
 * parametro explicito (`opts.isMaintenancePhase`) que el UNICO call site que
 * decide el conteo de fuerza (seed-plan-volume-core.ts) ya tiene resuelta
 * correctamente (su propio `PlanPhase`, calculado en el mismo bucle) --
 * "un solo diccionario" para ESTE dato, sin tocar los otros 10 consumidores
 * de MotorPhase.
 *
 * NUMERO: ya decidido por el entrenador (2026-08-16) y fijado en
 * `GYM_SESIONES_POR_FASE.maintenance`. Coincide con el valor conservador que
 * este fichero usaba mientras no habia doctrina, asi que el comportamiento no
 * cambia — pero ahora es una decision suya, no un default del codigo.
 */
const MAINTENANCE_PLAN_PHASE: PlanPhase = "maintenance";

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
 *
 * Clasificacion delegada en `isDeloadMicrocycleType`
 * (microcycle-type-factors.ts, FUENTE UNICA desde el audit
 * motores-duplicados 2026-08-11) — este fichero tenia su propia copia
 * (`DISCHARGE_MICRO_TYPES`) del mismo criterio que assign-catalog-workouts.ts
 * y compose-mesocycle.ts.
 */

/**
 * Sesiones de fuerza por semana **mirando SOLO la fase** (y el tipo de semana).
 *
 * ⚠️ NO ES LA RUTA VIVA DEL MOTOR. Desde 2026-08-16 el entrenador quiere DOS
 * diales —fase de la temporada **y horas disponibles**— y quien los aplica es
 * `sesionesDeGymPorSemana` (doctrina-gimnasio.ts), que es lo que llama la
 * siembra de la foto. Esta funcion se conserva como la lectura de solo-fase de
 * la MISMA tabla (`GYM_SESIONES_POR_FASE`): sirve para responder «que pide esta
 * fase» sin conocer al atleta, y sus tests son los que fijan la tabla. Si
 * necesitas el numero REAL de una semana concreta, usa `sesionesDeGymPorSemana`.
 *
 * Argumentos:
 *   - la meta-fase del motor (base / build / peak / race / taper / recovery)
 *   - el tipo de microciclo (REC / RECU / AJUSTE → -1 sesion; CARGA / IMPACTO
 *     → sin cambio). null/undefined = semana normal (sin modificador).
 *   - `opts.isMaintenancePhase`: true cuando el microciclo pertenece a un
 *     mesociclo de MANTENIMIENTO (training_phases.code = "mantenimiento").
 *     `metaPhase` por si solo NO puede distinguir esto (MotorPhase colapsa
 *     mantenimiento -> base, ver arriba) — el caller debe pasar la senal
 *     explicitamente.
 *
 * Minimo siempre 0 (nunca devuelve negativo).
 *
 * @example
 * strengthSessionsForPhase("base")           // 3
 * strengthSessionsForPhase("build")          // 2
 * strengthSessionsForPhase("base", "REC")    // 2  (3 - 1)
 * strengthSessionsForPhase("build", "RECU")  // 1  (2 - 1)
 * strengthSessionsForPhase("peak", "REC")    // 0  (1 - 1, min 0)
 * strengthSessionsForPhase("base", null, { isMaintenancePhase: true })       // 1 (no 3)
 * strengthSessionsForPhase("base", "REC", { isMaintenancePhase: true })      // 0 (1 - 1)
 */
export function strengthSessionsForPhase(
  metaPhase: MotorPhase,
  microcycleType?: string | null,
  opts?: { isMaintenancePhase?: boolean },
): number {
  const planPhase = opts?.isMaintenancePhase
    ? MAINTENANCE_PLAN_PHASE
    : (PLAN_PHASE_BY_MOTOR_PHASE[metaPhase] ?? "base");
  const base = GYM_SESIONES_POR_FASE[planPhase] ?? 1;
  const reduction = isDeloadMicrocycleType(microcycleType) ? 1 : 0;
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
   * `4 x 8 (16)`, `4 x 6 (12)`, `4 x 5 (10)`). Es el CARACTER DEL ESFUERZO:
   * repeticiones POSIBLES con esa carga (lectura del entrenador al importar su
   * TrainingPeaks, 2026-10-18). Los datos ya descartaban las otras dos
   * hipotesis: no son kg (bajarian mientras sube el %1RM) ni el total de
   * repeticiones (3x8 = 24, no 20). Se reproduce VERBATIM.
   * Fuente: docs/specs/importacion-historico-coach/progresiones.md §6.
   */
  titleParen: number;
  /**
   * FORMATO con el que el entrenador manda este peldano por defecto (corpus
   * TrainingPeaks oct-2024 → jun-2026, `docs/metodologias/fuerza-resistencia.md`
   * § «Cómo la manda el entrenador»): los peldanos ligeros (3x8, 4x8) van casi
   * siempre en trabajo ACUMULADO y los pesados (4x6, 4x5) en CIRCUITO. El
   * formato decide la notacion del descanso del titulo.
   */
  format: StrengthLadderFormat;
  /** Descanso ENTRE EJERCICIOS del circuito, en segundos (`R:25"/3m00` → 25). */
  circuitRestS: number;
}

/**
 * Los dos formatos del entrenador. `acumulado` = series seguidas de cada
 * ejercicio (o por pares), con `restS` entre series; `circuito` = una pasada
 * por todos los ejercicios con `circuitRestS` entre ellos y
 * `STRENGTH_CIRCUIT_ROUND_REST_S` entre vueltas.
 */
export type StrengthLadderFormat = "acumulado" | "circuito";

/** Descanso ENTRE VUELTAS del circuito: el `3m00` de todos sus circuitos. */
export const STRENGTH_CIRCUIT_ROUND_REST_S = 180;

/**
 * P12 — «La fuerza es un bloque de transicion y progresa AL REVES»
 * (docs/specs/importacion-historico-coach/metodologia-destilada.md §P12).
 *
 * Escalera MEDIDA sobre dos anos del historico del entrenador:
 *
 *   3 x 8 ~65 % 1RM  ->  4 x 8 ~70 %  ->  4 x 6 ~75 %  ->  4 x 5 ~80 %
 *
 * El peldano `4 x 8 (16) ~70% 1RM. R:1m30` se anadio el 2026-10-18 al importar
 * un ano suyo de TrainingPeaks (`corpus_sesiones`, 83 sesiones Strength): son
 * 13 sesiones y faltaba entre 3x8 y 4x6. Primero suben las SERIES (3 -> 4) con
 * las mismas repeticiones; despues las repeticiones BAJAN mientras el %1RM
 * SUBE. Las repeticiones nunca suben.
 *
 * El NUMERO ENTRE PARENTESIS (`titleParen`) es el CARACTER DEL ESFUERZO: las
 * repeticiones que se PODRIAN hacer con esa carga (8 hechas de 20 posibles al
 * 65 %, 5 de 10 al 80 %). Cuadra con las dos hipotesis que los datos ya
 * descartaban (no son kg ni el total de repeticiones) y con la regla de la
 * doctrina de no ir al fallo.
 *
 * Los descansos de `restS` son los del formato ACUMULADO (`R:1m30` en 3x8 y
 * 4x8, `R:2m00` en 4x6 —corpus—; `R:2m30` en 4x5, heredado de la escalera
 * anterior: el corpus solo trae 4x5 en circuito). En CIRCUITO el titulo lleva
 * `R:20"/3m00` (3x8) o `R:25"/3m00` (4x6, 4x5): `circuitRestS` entre ejercicios
 * y `STRENGTH_CIRCUIT_ROUND_REST_S` entre vueltas. Es la TERCERA mecanica de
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
  { sets: 3, reps: 8, pct1rm: 65, restS: 90,  titleParen: 20, format: "acumulado", circuitRestS: 20 },
  { sets: 4, reps: 8, pct1rm: 70, restS: 90,  titleParen: 16, format: "acumulado", circuitRestS: 20 },
  { sets: 4, reps: 6, pct1rm: 75, restS: 120, titleParen: 12, format: "circuito", circuitRestS: 25 },
  { sets: 4, reps: 5, pct1rm: 80, restS: 150, titleParen: 10, format: "circuito", circuitRestS: 25 },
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
 *
 * Desde 2026-10-18 el TITULO de la dosis usa `formatCoachRest` (`2m00`,
 * `25"/3m00`, como en su TrainingPeaks); esta queda para las lineas de
 * ejercicio y las pantallas. La idempotencia no depende de ninguna de las dos:
 * `isStrengthDoseTitle` solo mira `N x N … 1RM`.
 *
 * Uno de los NUEVE "segundos -> texto" del repo; el indice de los nueve, y
 * por que NO se fusionan, esta en `lib/format.ts`.
 */
export function formatStrengthRest(restS: number): string {
  const total = Math.max(0, Math.round(restS));
  const m = Math.floor(total / 60);
  const s = total % 60;
  if (m === 0) return `${s}s`;
  return s === 0 ? `${m}m` : `${m}m${String(s).padStart(2, "0")}`;
}

/**
 * PELDANO de fuerza de una semana. Por defecto la POSICION de la semana dentro
 * de su mesociclo (0-based: el contrato de fase 2b), con UNA excepcion — la
 * DECISION DEL ENTRENADOR (2026-10-19): en la semana de DESCARGA de un
 * mesociclo (3+1) la fuerza vuelve al PRIMER peldano de la escalera medida
 * (`STRENGTH_LADDER[0]`, 3x8 ~65%) en vez de tomar el de su posicion (que en la
 * 4.a semana era 4x5 @80%).
 *
 * `mantenimiento` (fase de fuerza de taper/carrera) queda FUERA de la regla:
 * ahi rige «no se baja la carga, se baja el volumen» (`PHASE_SHAPES.
 * mantenimiento`, lib/strength/session-plan.ts) y la descarga conserva el
 * peldano de su posicion.
 *
 * No acota (eso lo hace `strengthDoseForStep`): devuelve la posicion sin
 * acotar para quien la use como clave de rotacion.
 */
export function strengthStepForWeek(
  weekIndexInMesocycle: number,
  opts?: { deload?: boolean; mantenimiento?: boolean },
): number {
  if (opts?.deload === true && opts.mantenimiento !== true) return 0;
  return Number.isFinite(weekIndexInMesocycle) ? Math.max(0, Math.floor(weekIndexInMesocycle)) : 0;
}

/**
 * Dosis de fuerza del peldano `stepIndex` (0-based). Fuera de rango se ACOTA a
 * los extremos —nunca falla ni cicla—: una semana 4+ de un mesociclo se queda
 * en el peldano mas alto en vez de volver a 3x8, que seria retroceder a mitad
 * de bloque. OJO: esta funcion solo ACOTA; que la semana de DESCARGA vuelva al
 * peldano 0 lo decide `strengthStepForWeek` (decision del entrenador
 * 2026-10-19), que es quien debe llamar a esta con el peldano de la semana.
 *
 * @example
 * strengthDoseForStep(0).title // "3 x 8 (20) ~65% 1RM. R:1m30"
 * strengthDoseForStep(1).title // "4 x 8 (16) ~70% 1RM. R:1m30"
 * strengthDoseForStep(2).title // "4 x 6 (12) ~75% 1RM. R:25"/3m00"
 * strengthDoseForStep(2, "acumulado").title // "4 x 6 (12) ~75% 1RM. R:2m00"
 * strengthDoseForStep(3).title // "4 x 5 (10) ~80% 1RM. R:25"/3m00"
 */
export function strengthDoseForStep(
  stepIndex: number,
  /** Formato de la sesion. Ausente = el formato por defecto del peldano. */
  format?: StrengthLadderFormat,
): StrengthDose {
  const last = STRENGTH_LADDER.length - 1;
  const idx = Number.isFinite(stepIndex)
    ? Math.min(last, Math.max(0, Math.floor(stepIndex)))
    : 0;
  const rung = STRENGTH_LADDER[idx]!;
  const fmt = format ?? rung.format;
  const rest =
    fmt === "circuito"
      ? `${rung.circuitRestS}"/${formatCoachRest(STRENGTH_CIRCUIT_ROUND_REST_S)}`
      : formatCoachRest(rung.restS);
  return {
    ...rung,
    stepIndex: idx,
    title: `${rung.sets} x ${rung.reps} (${rung.titleParen}) ~${rung.pct1rm}% 1RM. R:${rest}`,
  };
}

/**
 * Descanso en la notacion de los TITULOS del entrenador, que siempre escribe
 * los segundos: 90 -> `1m30`, 120 -> `2m00`, 180 -> `3m00`; por debajo del
 * minuto, `25"`. Distinta de `formatStrengthRest` (`2m`), que sigue siendo la
 * de las lineas de ejercicio y de las pantallas.
 */
export function formatCoachRest(restS: number): string {
  const total = Math.max(0, Math.round(restS));
  const m = Math.floor(total / 60);
  const s = total % 60;
  if (m === 0) return `${s}"`;
  return `${m}m${String(s).padStart(2, "0")}`;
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
 * TOPE COMPARTIDO POR DIA (`maxSessionsPerDay`, fix P1 it14 — "fuerza
 * apilada"): `capSessionsByDays` (discipline-volume.ts) ya capa
 * natacion/ciclismo/carrera a `dias_disponibles x maxPerDay` (2 normal, 1 en
 * taper) al sembrar la foto, pero esta funcion colocaba la fuerza SIN
 * conocer ese tope — en cuanto natacion/ciclismo/carrera saturaban un dia a
 * `maxPerDay`, el criterio 3 (menos carga) ya no distinguia "dia con hueco"
 * de "dia lleno" frente a un dia MAS LEJANO (criterio 2, separacion) que
 * tambien estuviera lleno: la separacion podia ganarle a la carga y apilar
 * una 3ª sesion en un dia que ya tenia 2 (67 de 271 dias en el caso medido).
 * Con `maxSessionsPerDay`, los dias que ya alcanzaron el tope se EXCLUYEN del
 * pool antes de aplicar los 4 criterios de siempre — igual que el "doblar
 * solo si no queda dia libre" de mas abajo, un peldaño mas estricto: primero
 * "dia sin tope", luego "dia libre (aunque este en el tope)", por ultimo
 * "repetir dia". Nunca deja una sesion sin colocar: si TODOS los dias
 * disponibles ya estan en el tope (la semana esta genuinamente completa), se
 * apila igual que antes — el volumen total (nGym) jamas se reduce en
 * silencio, ver `assignStrengthSessions`. `undefined`/`null` = SIN tope
 * (comportamiento IDENTICO al de antes de este fix — todos los llamantes que
 * no lo pasan, incluidos los tests existentes, no cambian).
 *
 * Criterios, en orden lexicografico estricto (dentro del pool ya filtrado
 * por el tope):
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
  maxSessionsPerDay?: number | null,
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

  const cap =
    maxSessionsPerDay != null && Number.isFinite(maxSessionsPerDay) && maxSessionsPerDay > 0
      ? Math.floor(maxSessionsPerDay)
      : Infinity;

  const chosen: number[] = [];
  for (let i = 0; i < n; i++) {
    const taken = new Set(chosen);
    // `pool` ya excluye los dias elegidos EN ESTE reparto (`taken`), asi que
    // ningun `d` de `pool` puede aparecer en `chosen` — `loadByDay` solo
    // cuenta el endurance ya sembrado, pero eso basta: una 2ª/3ª sesion de
    // fuerza nunca reconsidera un dia que esta funcion ya eligio, salvo en el
    // escape de "repetir dia" (pool vacio) de mas abajo, donde el tope deja
    // de aplicar a proposito (ver docblock: nunca deja una sesion sin sitio).
    const pool = days.filter((d) => !taken.has(d));
    // 1º intento: dias con hueco bajo el tope compartido. 2º (tope agotado en
    // TODOS los dias libres): cualquier dia libre. 3º (nGym > dias): repetir.
    const withRoom = pool.filter((d) => (loadByDay.get(d) ?? 0) < cap);
    const candidates = withRoom.length > 0 ? withRoom : pool.length > 0 ? pool : days;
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
