/**
 * LA DURACIÓN DE UNA SESIÓN ASIGNADA — fuente ÚNICA de la regla.
 *
 * ── LA REGLA ────────────────────────────────────────────────────────────────
 * Una asignación tiene DOS duraciones posibles y no son intercambiables:
 *
 *   `workout_blocks.target_duration_seconds`   la del CATÁLOGO. Es el valor por
 *       defecto de una pieza COMPARTIDA entre atletas y semanas.
 *   `workout_assignments.planned_duration_s`   la que el PLAN fija para ESTA
 *       sesión, ESTE atleta y ESTA semana.
 *
 * **La del plan MANDA cuando existe.** No es una preferencia de estilo: el
 * propio motor lo escribe así de literal —«planned_duration_s null →
 * target_duration_seconds manda» (`lib/periodization/assign-catalog-workouts.ts`)—
 * y solo la rellena cuando ha RECORTADO o ALARGADO la pieza compartida (el
 * largo que escala con la distancia del objetivo, el tope de la víspera
 * blindada y, desde el 13-oct, los rodajes Z1/Z2 que reparten las horas de la
 * semana — `lib/periodization/duracion-al-presupuesto.ts`). Si está, es porque
 * la del catálogo ya no describe lo que el plan prescribe.
 *
 * ── POR QUÉ ESTE FICHERO EXISTE ─────────────────────────────────────────────
 * La regla vivía escrita UNA vez, dentro de `lib/methodologies/compliance.ts`,
 * y el resto del repo la ignoraba. Medido el 2026-08-30 sobre las 2.716
 * asignaciones de los 26 planes de la base (paginado y contrastado con
 * `count: exact`):
 *
 *     con `planned_duration_s` ...... 630 de 2.716
 *     de ésas, DIFIEREN del catálogo . 630 de 630  (las 630, sin una sola igual)
 *     desvío medio .................. 53,9 min
 *     desvío máximo ................. 265 min (4h25) en UNA sesión
 *     planes con el total mal ....... 26 de 26
 *
 * De ahí salía la contradicción que lo destapó: la misma semana sumaba
 * **10h 08'** en la rejilla del calendario y **9h 16'** en el panel de
 * cumplimiento de al lado. Las dos cifras se calculaban bien; contaban columnas
 * distintas. Y el jueves 5 de febrero de «IM ancla» la tarjeta anunciaba
 * **3h 28'** donde el plan fija 10.800 s = **3h 00'**.
 *
 * Así que la regla se escribe AQUÍ y todo el mundo la importa —el calendario,
 * los totales, la ficha de dosis, el motor de avisos, la Foto, el export y la
 * publicación al reloj—, en vez de repetir la cascada en catorce sitios que no
 * se conocen entre sí. (Precedente: los NUEVE «segundos → texto» del repo,
 * indexados en `lib/format.ts`.)
 *
 * ── LO QUE ESTA REGLA **NO** DICE ───────────────────────────────────────────
 * 1. **No sustituye a los metros.** `planned_duration_s` es una duración: entra
 *    donde entraría la duración del catálogo y en ningún otro sitio. Un bloque
 *    que prescribe metros (todo el nado) los sigue prescribiendo. Comprobado en
 *    la base: de las 630 con duración del plan, **0** llevan metros y **0** son
 *    de natación (son 630 de bici y carrera, todas con duración de catálogo).
 *
 * 2. **No baja al reparto por zonas de una sesión COMPUESTA.** Cubre la sesión
 *    entera y no se puede repartir entre las zonas de sus segmentos sin
 *    inventar, así que ahí mandan las duraciones de cada segmento — es lo que
 *    ya hace `compliance.ts` y aquí se hace igual, para que los dos paneles den
 *    el MISMO número por construcción. Hoy la pregunta es teórica: en la base
 *    hay **0 asignaciones con `session_id`** (2.716 de 2.716 son un entreno
 *    directo) y el motor solo escribe `planned_duration_s` en filas con
 *    `workout_id`. Si algún día una sesión compuesta trae duración de plan,
 *    esta decisión es del entrenador y no del código.
 */

import { disciplinaDelLibre } from "@/lib/periodization/disciplina-del-libre";
import { medidaDeTarjeta } from "@/lib/workouts/medida-de-tarjeta";

/* -------------------------------------------------------------------------- */
/* La regla, en una línea                                                     */
/* -------------------------------------------------------------------------- */

/**
 * LA REGLA. La duración del PLAN manda; sin ella, la del catálogo; sin
 * ninguna, `0` («nadie ha guardado cuánto dura», que no es «dura cero» — quien
 * lo pinte debe distinguirlo, ver `plan-totals.tsx`).
 *
 * `??` y no `||` a propósito: un `0` explícito sería una duración declarada. En
 * la base no hay ninguno (mínimo observado: 300 s), pero la semántica es la que
 * es.
 */
export function duracionQueManda(
  duracionDelPlan: number | null | undefined,
  duracionDelCatalogo: number | null | undefined,
): number {
  return duracionDelPlan ?? duracionDelCatalogo ?? 0;
}

/* -------------------------------------------------------------------------- */
/* Formas mínimas — un `Pick` estructural, no `AssignmentRow` entero           */
/* -------------------------------------------------------------------------- */

/** Lo mínimo del bloque de catálogo que hace falta para medir una asignación. */
export interface BloqueMedible {
  target_duration_seconds?: number | null;
  target_volume_meters?: number | null;
  /** La disciplina del bloque: el nado se mide en metros (`medidaDeTarjeta`). */
  disc_code?: string | null;
}

/**
 * Lo mínimo de una asignación para saber cuánto dura. Estructural a propósito:
 * vale igual con un `AssignmentRow` completo, con la fila cruda de una consulta
 * de export y con las construcciones parciales de los tests.
 */
export interface AsignacionMedible {
  planned_duration_s?: number | null;
  /** La distancia planificada (la trae TrainingPeaks y el hueco del grupo). */
  planned_distance_m?: number | null;
  /** El texto de un «Libre» (su primera línea dice el deporte). */
  custom_description?: string | null;
  workout?: { block?: BloqueMedible | null } | null;
}

/* -------------------------------------------------------------------------- */
/* Los dos usos: el número y la etiqueta                                      */
/* -------------------------------------------------------------------------- */

/**
 * Segundos del ENTRENO DIRECTO de una asignación (`workout_id`), con la
 * duración del plan mandando. `0` si no hay ninguna medida en tiempo.
 *
 * Para una asignación de sesión compuesta NO uses esto: suma sus segmentos
 * efectivos (`assignmentEffectiveSegments`) — ver §2 de la cabecera.
 */
export function segundosDelEntrenoDirecto(a: AsignacionMedible): number {
  return duracionQueManda(
    a.planned_duration_s,
    a.workout?.block?.target_duration_seconds,
  );
}

/**
 * Igual que `segundosDelEntrenoDirecto` pero devuelve `null` cuando no hay
 * ninguna duración, para los llamantes que distinguen «sin medir» de «cero»
 * (el export, que manda `null` a TrainingPeaks en vez de un 0 inventado).
 */
export function segundosDelEntrenoDirectoONull(
  a: AsignacionMedible,
): number | null {
  const s = a.planned_duration_s ?? a.workout?.block?.target_duration_seconds;
  return s ?? null;
}

/**
 * LA ETIQUETA DE DOSIS de una asignación: la medida de la tarjeta
 * (`medidaDeTarjeta`, lib/workouts/medida-de-tarjeta.ts: el NADO en metros —
 * los planificados, los del bloque o los que mide el lector en su texto—; lo
 * demás, distancia si el bloque la fija y si no duración) con la duración del
 * PLAN mandando sobre la del catálogo.
 *
 * Todo el que pinte la dosis de una asignación tiene que llamar a ESTO y no a
 * `formatBlockTarget`: éste último recibe un bloque suelto, así que no puede
 * ver la columna del plan ni aunque quisiera. `formatBlockTarget` sigue siendo
 * el correcto para el catálogo y la biblioteca, donde no hay asignación.
 *
 * Mantiene los dos suelos de credibilidad de `formatBlockTarget` (el porqué de
 * cada uno está allí): metros por debajo de `MEDIDA_MINIMA_CREIBLE_M` son un
 * conteo de repeticiones mal guardado, no metros.
 */
export function formatAssignmentTarget(
  a: AsignacionMedible | null | undefined,
): string | null {
  if (!a) return null;
  const block = a.workout?.block ?? null;
  return medidaDeTarjeta({
    disciplina: block?.disc_code ?? disciplinaDelLibre(a.custom_description),
    segundos: segundosDelEntrenoDirectoONull(a),
    metros: block?.target_volume_meters ?? null,
    distanciaPlan: a.planned_distance_m ?? null,
    texto: block ? null : (a.custom_description ?? null),
  });
}
