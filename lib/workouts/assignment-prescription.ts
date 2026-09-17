/**
 * EL TEXTO DE UNA SESIÓN ASIGNADA — fuente ÚNICA de la regla.
 *
 * Gemelo de `assignment-duration.ts`: aquél decide qué NÚMERO manda, éste
 * decide qué TEXTO se pinta debajo de ese número. Existe porque arreglar el
 * número sin arreglar el texto dejó la tarjeta diciendo dos duraciones
 * distintas a la vez.
 *
 * ── LO QUE SE MIDIÓ (2026-09-17, las 2.716 asignaciones de la base, paginado
 *    y contrastado con `count: exact`) ────────────────────────────────────────
 *
 *     con `planned_duration_s` ........ 630
 *     el texto empieza por minutos .... 630 de 630
 *     esos minutos = los del CATÁLOGO . 619   (nunca los del plan: 1 por azar)
 *     el motor RECORTA ................ 363
 *     el motor ALARGA ................. 267
 *     desvío MEDIANO .................. 42 min  (44,2 % del valor escrito)
 *     desvío máximo ................... 265 min
 *     ratio plan/texto ................ del 8 % al 508 %
 *
 * No es cosmético: solo 20 de 630 se desvían 2 minutos o menos, y 398 se
 * desvían más de media hora. El atleta que lee el texto está haciendo otro
 * entreno que el que el plan le fija.
 *
 * ── LA DECISIÓN, Y POR QUÉ LA TOMA LA DOCTRINA Y NO EL CÓDIGO ───────────────
 *
 * La pregunta era: si el motor recorta la pieza, ¿se reescribe SU notación?
 * La base parte las 630 en dos mitades que no se parecen en nada:
 *
 *   **619 · `machine_generated`, estructura de UN paso** («208' continuo Z2»).
 *       Ese texto NO es notación del entrenador: es una etiqueta que la máquina
 *       serializó a partir de `target_duration_seconds` (12480 s → «208'»), con
 *       `structure` de un solo `interval` de esos mismos 12480 s. El número del
 *       texto y el número del catálogo son EL MISMO DATO impreso dos veces.
 *       Cuando el plan fija otro, la etiqueta se regenera — no se reescribe a
 *       nadie. Y la forma sobrevive: un continuo Z2 más corto sigue siendo un
 *       continuo Z2.
 *
 *   **11 · `coach_imported`, estructura de TRES pasos** («30' suaves + 6x40"
 *       progresivos + 5' suaves»). Eso SÍ es suyo, y lleva estructura interna:
 *       llevarlo a 15 minutos exige decidir QUÉ parte encoge —¿los 30' de
 *       rodaje?, ¿los 6 progresivos?— y esa decisión es del entrenador, no del
 *       código. Aquí su texto NO se toca: se pinta tal cual y se DICE que el
 *       plan fija otra dosis.
 *
 * Y la frontera no la dibuja este fichero: la dibuja `reescalarDuraciones`
 * (rescale-notation.ts), que es la mecánica (b) de SU doctrina —«se reescriben
 * los NÚMEROS, no el texto»— y que ABANDONA (devuelve `null`) en cuanto no
 * puede garantizar que no está inventando. Medido sobre las 630:
 *
 *     reescala con garantías .......... 619  (y las 619 clavan el número)
 *     abandona ........................  11  (las 11 son `coach_imported`)
 *
 * O sea: la función que él aprobó separa exactamente las dos mitades, sola.
 * Este módulo solo le hace caso.
 *
 * ── LO QUE ESTA REGLA **NO** HACE ───────────────────────────────────────────
 *
 * 1. **No escribe en la base.** `workouts`/`workout_blocks` son COMPARTIDOS
 *    entre atletas y semanas (es la razón por la que el motor guarda la
 *    duración en la asignación y no en el catálogo — ver el comentario de
 *    `assign-catalog-workouts.ts`). El texto servido se calcula al PINTAR.
 *
 * 2. **No toca `custom_description`.** Si el texto no viene de una pieza de
 *    catálogo no hay duración de catálogo con la que formar el factor, y
 *    además ese campo es prosa del entrenador o un marcador `⚙ GENERADO`.
 *
 * 3. **No decide si el motor DEBERÍA recortar tanto.** Que una pieza llamada
 *    «Ciclismo largo N6» se sirva al 8 % de lo que dura es una pregunta de
 *    doctrina —deja de ser un largo— y está abierta para el entrenador.
 */

import { formatDuration } from "@/lib/format";
import type { DisciplineCode } from "@/lib/workouts/parser";
import { reescalarDuraciones } from "@/lib/workouts/rescale-notation";
import { isValidStructure, type WorkoutStructure } from "@/lib/workouts/structure";

/* -------------------------------------------------------------------------- */
/* Formas mínimas — `Pick` estructural, igual que `AsignacionMedible`          */
/* -------------------------------------------------------------------------- */

/** Lo mínimo de una asignación para saber qué texto servir. */
export interface AsignacionConTexto {
  planned_duration_s?: number | null;
  custom_description?: string | null;
  workout?: {
    description?: string | null;
    block?: {
      target_duration_seconds?: number | null;
      disc_code?: string | null;
    } | null;
  } | null;
}

/**
 * Qué le ha pasado al texto del catálogo al servirlo en ESTA asignación.
 *
 * - `"intacto"` — el plan no fija otra duración (o fija la misma): el texto
 *   sale byte a byte como estaba.
 * - `"reescalado"` — el plan fija otra duración y los NÚMEROS del texto se han
 *   llevado a ella con las garantías de `reescalarDuraciones`.
 * - `"irreconciliable"` — el plan fija otra duración y el texto NO se puede
 *   llevar a ella sin inventar. Se sirve el original y hay que AVISAR.
 */
export type AjusteDelTexto = "intacto" | "reescalado" | "irreconciliable";

export interface PrescripcionServida {
  /** El texto que hay que pintar. `null` si la asignación no tiene ninguno. */
  texto: string | null;
  ajuste: AjusteDelTexto;
  /** Segundos que el plan fija, solo si difieren de los del catálogo. */
  segundosDelPlan: number | null;
  /** Segundos que respalda el texto SERVIDO (los del catálogo si es intacto). */
  segundosDelTexto: number | null;
}

function esDisciplina(c: string | null | undefined): c is DisciplineCode {
  return c === "natacion" || c === "ciclismo" || c === "carrera";
}

/* -------------------------------------------------------------------------- */
/* La regla                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * EL TEXTO QUE SE SIRVE para una asignación, ya conciliado con la duración que
 * el plan fija. Todo el que pinte la prescripción de una asignación —la
 * tarjeta del calendario, la ficha de detalle, el CSV y el texto pegable de
 * TrainingPeaks— tiene que llamar a ESTO y no a `workout.description` a pelo:
 * ese campo es el del CATÁLOGO y no puede ver `planned_duration_s` ni
 * queriendo, igual que le pasaba a `formatBlockTarget` con la duración.
 */
export function prescripcionServida(
  a: AsignacionConTexto | null | undefined,
): PrescripcionServida {
  const vacio: PrescripcionServida = {
    texto: null,
    ajuste: "intacto",
    segundosDelPlan: null,
    segundosDelTexto: null,
  };
  if (!a) return vacio;

  const delCatalogo = a.workout?.description?.trim() || null;
  const texto = delCatalogo ?? a.custom_description?.trim() ?? null;
  if (!texto) return vacio;

  const plan = a.planned_duration_s ?? null;
  const catalogo = a.workout?.block?.target_duration_seconds ?? null;

  // Sin texto de catálogo no hay nada que reescalar: `custom_description` es
  // prosa del entrenador (o un marcador del motor) y el factor no existiría.
  if (delCatalogo == null || plan == null || catalogo == null || plan === catalogo) {
    return {
      texto,
      ajuste: "intacto",
      segundosDelPlan: null,
      segundosDelTexto: catalogo,
    };
  }

  const disc = a.workout?.block?.disc_code;
  const r = reescalarDuraciones(
    delCatalogo,
    plan / catalogo,
    esDisciplina(disc) ? disc : "ciclismo",
  );

  // El `r.segundos === plan` NO es redundante: si el redondeo a minutos dejara
  // el texto en un número que no es ni el del plan ni el del catálogo, pintarlo
  // sería cambiar una contradicción por otra peor. Hoy no pasa (619 de 619
  // clavan el número), y así seguirá sin pasar.
  if (r && r.segundos === plan) {
    return {
      texto: r.texto,
      ajuste: "reescalado",
      segundosDelPlan: plan,
      segundosDelTexto: plan,
    };
  }

  return {
    texto: delCatalogo,
    ajuste: "irreconciliable",
    segundosDelPlan: plan,
    segundosDelTexto: catalogo,
  };
}

/**
 * El aviso de UNA línea para el caso `"irreconciliable"`: su texto se queda
 * como está y la tarjeta dice cuál de los dos números manda (el del plan — la
 * regla de `assignment-duration.ts`). `null` en los otros dos casos.
 *
 * La app tutea al entrenador: el texto de abajo es SUYO.
 */
export function avisoDeDosisDistinta(p: PrescripcionServida): string | null {
  if (p.ajuste !== "irreconciliable") return null;
  if (p.segundosDelPlan == null || p.segundosDelTexto == null) return null;
  return `El plan fija ${formatDuration(p.segundosDelPlan)} · tu texto suma ${formatDuration(p.segundosDelTexto)}`;
}

/* -------------------------------------------------------------------------- */
/* Lo MEDIBLE: la misma conciliación, en la estructura                        */
/* -------------------------------------------------------------------------- */

/**
 * LA ESTRUCTURA QUE SE SIRVE. El texto no es la única cara de la pieza: del
 * `structure` salen el `.zwo` que llega al reloj y los «Bloques» que el coach
 * copia a TrainingPeaks. Arreglar solo el texto dejaba el fichero del reloj
 * pidiendo los 208 minutos del catálogo bajo una cabecera de 3h — el mismo
 * bug, un piso más abajo.
 *
 * Se escala SOLO el caso en el que escalar es una identidad, no una decisión:
 * UN paso cronometrado cuya duración ES la del catálogo. Entonces el paso pasa
 * a durar lo que el plan fija y coincide con el texto servido POR
 * CONSTRUCCIÓN (el texto dice `plan/60` minutos y el paso dura `plan`
 * segundos). Medido: los 619 entrenos reescalables son exactamente así (un
 * `interval` con `duration_s` = `target_duration_seconds`).
 *
 * Cualquier otra forma —varios pasos, repeticiones, metros, un total que no
 * cuadra— devuelve `null`: repartir un recorte entre las partes de una pieza
 * compuesta es una decisión del entrenador, no una cuenta.
 */
export function estructuraServida(
  a: AsignacionConTexto | null | undefined,
  structure: unknown,
): WorkoutStructure | null {
  if (!a || !isValidStructure(structure)) return null;
  const plan = a.planned_duration_s ?? null;
  const catalogo = a.workout?.block?.target_duration_seconds ?? null;
  if (plan == null || catalogo == null || plan === catalogo) return null;
  if (prescripcionServida(a).ajuste !== "reescalado") return null;

  const s = structure as WorkoutStructure;
  const paso = s.steps.length === 1 ? s.steps[0] : null;
  if (!paso) return null;
  if (paso.type !== "interval") return null;
  if (paso.children != null || paso.reps != null) return null;
  if (paso.distance_m != null) return null;
  if (paso.duration_s !== catalogo) return null;

  return { ...s, steps: [{ ...paso, duration_s: plan }] };
}
