/**
 * duracion-al-presupuesto.ts — LAS HORAS DE LA SEMANA LAS PONE EL PRESUPUESTO,
 * NO LA SUMA DE LO QUE TRAE EL CATÁLOGO.
 *
 * Qué hace: dada una semana y una disciplina, reparte sus horas planeadas
 * (`microcycle_plan_volume.planned_duration_s`, lo que la Foto pinta como
 * «PLAN (h:mm)») entre las sesiones que el motor acaba de colocar, y devuelve
 * la duración a escribir en cada asignación (`workout_assignments.
 * planned_duration_s`, la que MANDA según `lib/workouts/assignment-duration.ts`).
 * Pura, sin BD. La llama `assignCatalogWorkouts` (assign-catalog-workouts.ts)
 * al construir las filas de cada semana.
 *
 * ── EL BUG QUE LA TRAE (barrido funcional 13-oct) ───────────────────────────
 * Plan recién creado + «Rellenar foto»: en la semana 1 la Foto decía 5 h 02 y
 * el calendario sumaba 9 h 19 solo en sus 7 sesiones medidas en tiempo (más 3
 * de nado, en metros). Las dos cifras se calculaban bien; lo que estaba mal era
 * el MOTOR. Solo el largo se dimensionaba contra el presupuesto
 * (`resolveLongSessionDuration`); el resto de sesiones heredaba la dosis del
 * bloque de catálogo, que está indexada al NIVEL y no sabe nada de las horas
 * del atleta: un rodaje Z2 de bici N6 son 170', de carrera 85'. Un atleta de
 * 6 h/semana con 3 sesiones de carrera tiene 75' de carrera EN TOTAL y el
 * catálogo le ponía 45' + 85' + 37' = 167' — y además el largo, que se capaba
 * reservando 40' para cada una de las otras (que no medían 40'), salía a 0'.
 *
 * ── LA REGLA (doctrina del modelo de horas: «presupuesto + relleno») ─────────
 * «El % de tiempo es el PRESUPUESTO que decide cuánto dura cada entreno» y la
 * intensidad la fija la rejilla de zonas, no la duración. Por eso:
 *
 *   · FIJAS — la calidad (Z3+), lo que se mide en METROS (todo el nado) o no
 *     trae duración, y la víspera blindada: se quedan con SU dosis. La calidad
 *     es prescripción del entrenador (series, recuperaciones); recortarla sería
 *     inventar qué parte encoge. Lo que no se mide en tiempo se estima como
 *     una parte igual del presupuesto (horas ÷ sesiones) SOLO para saber
 *     cuánto queda — nunca se escribe ni se pinta.
 *   · SUAVES — los rodajes Z1/Z2 (la misma frontera que
 *     `esZonaSinEscaleraPorDiseno`: «son rodajes y la dosis la pone la
 *     semana», doctrina-escalera §2.9) y el LARGO: absorben lo que queda,
 *     escalados en PROPORCIÓN a su dosis de catálogo (un regenerativo sigue
 *     siendo más corto que un aeróbico). El largo nunca queda por debajo de
 *     un rodaje de su semana ni por encima de su techo por distancia
 *     (`resolveLongSessionCeiling`); ningún rodaje pasa de ese techo.
 *
 * Una sesión suave cuya dosis ya cae dentro de la TOLERANCIA no se toca
 * (`null`): sin necesidad, no se escribe una duración de plan encima del
 * catálogo — evita el aviso de «el plan fija otra dosis» en sus piezas
 * compuestas cuando la diferencia no importa.
 *
 * ── LO QUE NO HACE ───────────────────────────────────────────────────────────
 * No cambia CUÁNTAS sesiones hay ni de qué zona (eso es la rejilla). Si la
 * calidad sola ya pasa del presupuesto, los rodajes bajan a su suelo y la
 * semana se queda por encima: no se recorta la calidad para cuadrar.
 */

import { roundCoachSessionSeconds } from "@/lib/workouts/coach-duration";

/* -------------------------------------------------------------------------- */
/* Doctrina (valores configurables, no constantes físicas)                    */
/* -------------------------------------------------------------------------- */

/**
 * Tolerancia presupuesto ↔ real: ±10 % (modelo de horas de la Foto,
 * docs/REPARTO-disciplinas-investigacion.md §1 — estándar inferido; ninguna app
 * la publica explícita). Dentro de ella, un rodaje conserva su dosis de
 * catálogo. [doctrina]
 */
export const TOLERANCIA_PRESUPUESTO = 0.1;

/**
 * Lo mínimo que dura un rodaje cuando el presupuesto aprieta: 20'. Por debajo
 * deja de ser una sesión (es un calentamiento suelto). Un rodaje que en el
 * catálogo ya es más corto conserva su dosis — el suelo nunca ALARGA. [doctrina]
 */
export const SUELO_SESION_SUAVE_MIN = 20;

/* -------------------------------------------------------------------------- */
/* Tipos                                                                      */
/* -------------------------------------------------------------------------- */

export type SesionAlPresupuesto =
  | {
      papel: "fija";
      /** Lo que dura (catálogo o la que el motor ya fijó). `null` = no se mide en tiempo. */
      segundos: number | null;
    }
  | {
      papel: "suave";
      /** Dosis de catálogo. Una suave sin duración se trata como fija. */
      segundos: number | null;
    }
  | {
      papel: "larga";
      /** Objetivo del sembrado (`resolveLongSessionDuration`, ya capado por horas). */
      objetivoS: number;
      /** Techo por distancia (`resolveLongSessionCeiling`). Ausente = el objetivo. */
      techoS?: number | null;
    };

/* -------------------------------------------------------------------------- */
/* El reparto                                                                 */
/* -------------------------------------------------------------------------- */

interface Flexible {
  i: number;
  ref: number;
  min: number;
  max: number;
}

/** Σ clamp(ref·k, min, max) — monótona no decreciente en k. */
function sumaCon(items: readonly Flexible[], k: number): number {
  let s = 0;
  for (const it of items) s += Math.min(it.max, Math.max(it.min, it.ref * k));
  return s;
}

/**
 * Duración a escribir en cada sesión (mismo orden que `sesiones`), en segundos.
 * `null` = no escribir nada (manda el catálogo). La larga SIEMPRE devuelve un
 * número (como antes de este módulo: su objetivo se escribía siempre).
 *
 * `presupuestoS` null/≤0 (sin horas sembradas): comportamiento de antes — la
 * larga con su objetivo y el resto sin tocar.
 */
export function repartirPresupuestoDeLaSemana(
  presupuestoS: number | null | undefined,
  sesiones: readonly SesionAlPresupuesto[],
): Array<number | null> {
  const out: Array<number | null> = sesiones.map((s) => (s.papel === "larga" ? s.objetivoS : null));
  if (presupuestoS == null || !Number.isFinite(presupuestoS) || presupuestoS <= 0) return out;
  if (sesiones.length === 0) return out;

  const parteIgual = presupuestoS / sesiones.length;
  let ocupado = 0;
  const suaves: Flexible[] = [];
  let larga: { i: number; objetivo: number; techo: number } | null = null;

  sesiones.forEach((s, i) => {
    if (s.papel === "larga") {
      // Una sola larga por disciplina y semana (buildWeekSchedule); si llegara
      // otra, cuenta como fija con su objetivo.
      if (larga == null) larga = { i, objetivo: s.objetivoS, techo: Math.max(s.objetivoS, s.techoS ?? 0) };
      else ocupado += s.objetivoS;
      return;
    }
    if (s.papel === "suave" && s.segundos != null && s.segundos > 0) {
      suaves.push({ i, ref: s.segundos, min: Math.min(SUELO_SESION_SUAVE_MIN * 60, s.segundos), max: Infinity });
      return;
    }
    ocupado += s.segundos != null && s.segundos > 0 ? s.segundos : parteIgual;
  });

  const flexibles: Flexible[] = [...suaves];
  const largaFija = larga as { i: number; objetivo: number; techo: number } | null;
  if (largaFija) {
    // El largo nunca más corto que un rodaje de su semana: su referencia es la
    // mayor entre su objetivo y la dosis del rodaje más largo, así a igual
    // factor queda por encima. Su techo es el de la distancia, y ningún rodaje
    // lo pasa.
    const mayorSuave = suaves.reduce((m, s) => Math.max(m, s.ref), 0);
    flexibles.push({
      i: largaFija.i,
      ref: Math.max(largaFija.objetivo, mayorSuave),
      min: Math.min(SUELO_SESION_SUAVE_MIN * 60, largaFija.objetivo),
      max: largaFija.techo,
    });
    for (const s of suaves) s.max = largaFija.techo;
  }
  if (flexibles.length === 0) return out;

  const resto = presupuestoS - ocupado;
  let k: number;
  if (sumaCon(flexibles, 0) >= resto) {
    k = 0;
  } else {
    let hi = 1;
    while (sumaCon(flexibles, hi) < resto && hi < 1e6) hi *= 2;
    let lo = 0;
    for (let n = 0; n < 60; n++) {
      const mid = (lo + hi) / 2;
      if (sumaCon(flexibles, mid) < resto) lo = mid;
      else hi = mid;
    }
    k = hi;
  }

  for (const f of flexibles) {
    const exacto = Math.min(f.max, Math.max(f.min, f.ref * k));
    // Redondeo de entrenador (coach-duration.ts), sin pasar el techo.
    let seg = roundCoachSessionSeconds(exacto);
    if (seg > f.max) seg = Math.floor(f.max / 60) * 60;
    if (largaFija && f.i === largaFija.i) {
      out[f.i] = seg;
      continue;
    }
    // Rodaje: solo se escribe si sale de la tolerancia respecto a su catálogo.
    out[f.i] = Math.abs(seg - f.ref) <= f.ref * TOLERANCIA_PRESUPUESTO ? null : seg;
  }
  return out;
}
