/**
 * horizonte-materializacion.ts — QUÉ SEMANAS ENTRAN en el alcance del
 * calendario cuando el horizonte está encendido. PURO: sin Supabase, sin async,
 * sin reloj propio (`today` se inyecta).
 *
 * El interruptor y los parámetros de doctrina viven en `doctrina-horizonte.ts`;
 * el eje de tiempo (`offsetSemanas`, `estadoDeSemana`) en `plan-temporal-state.ts`.
 * Aquí solo está la resta.
 *
 * ── LA REGLA, EN UNA FRASE ─────────────────────────────────────────────────
 * El resultado es la UNIÓN de dos conjuntos:
 *
 *   1. **El horizonte** — `offsetSemanas ∈ [0, horizonte.semanas − 1]`, o sea
 *      la semana en curso y las N−1 siguientes. Esto es el SUELO: estas semanas
 *      están siempre materializadas.
 *   2. **Lo que YA está materializado** — cualquier semana con entrenos
 *      escritos, caiga donde caiga. Esto es lo que hace que el horizonte sea un
 *      suelo y no un techo: **nada se desmaterializa nunca**. El plan que un
 *      coach ya escribió entero se queda entero; la semana que se materializó a
 *      mano para el atleta que se va de viaje sigue viva y sigue manteniéndose.
 *
 * Y el complemento —semanas futuras, más allá del horizonte, sin entrenos— se
 * queda como INTENCIÓN (`sembrada`): la Foto las sigue pintando enteras
 * (volumen por disciplina, reparto de zonas, tipo de semana, proyección de
 * CTL/TSB) sin necesitar una sola sesión escrita, así que el plan largo se
 * sigue viendo entero. Lo que no se escribe es el calendario.
 *
 * ── POR QUÉ ESTO NO PUEDE BORRAR NADA ──────────────────────────────────────
 * La lista que sale de aquí viaja a `FillFotoOptions.calendarMicrocycleIds`,
 * que se INTERSECTA con lo que la pasada ha rellenado y «nunca puede AMPLIAR el
 * alcance» (foto-fill-core.ts). Una semana FUERA del alcance es una semana que
 * el motor ni lee ni toca: no se le borra nada. Desmaterializar, si algún día
 * se quiere, es una acción explícita del coach con inventario previo — jamás un
 * efecto colateral del horizonte, y jamás SQL (el criterio de propiedad de
 * `isEngineSeededAssignment` tiene nueve condiciones y no se puede escribir en
 * un WHERE).
 */

import type { Horizonte } from "./doctrina-horizonte";
import { offsetSemanas } from "./plan-temporal-state";
import { todayIso } from "./utils";

/** Un microciclo con lo justo para situarlo en el tiempo. */
export interface SemanaConFecha {
  id: string;
  /** Lunes ISO, `YYYY-MM-DD` (contrato de `microcycles.week_start`). */
  week_start: string;
}

export interface AlcanceMaterializacion {
  /**
   * Los ids que van TAL CUAL a `FillFotoOptions.calendarMicrocycleIds`.
   * Conserva el orden de entrada (el orden de la lista del plan), porque el
   * consumidor vuelve a intersectar y el orden del resultado final es el suyo.
   */
  microcycleIds: string[];
  /** De esos, los que entran por caer DENTRO del horizonte. */
  dentroDelHorizonte: string[];
  /**
   * De esos, los que entran por el SUELO: ya tenían entrenos y caen fuera del
   * horizonte. No se desmaterializan; se siguen manteniendo.
   */
  yaMaterializadasFuera: string[];
  /**
   * Los que NO entran: futuro más allá del horizonte y todavía sin entrenos.
   * Se quedan como intención (`sembrada`). Es el número que da la línea de
   * cabecera del plan («38 semanas · 3 materializadas · 35 previstas»).
   */
  fueraDelHorizonte: string[];
  /** El horizonte aplicado, CON su origen. Se devuelve para poder decirlo. */
  horizonte: Horizonte;
}

/**
 * ¿Cae `week_start` dentro del horizonte? La semana EN CURSO (offset 0) está
 * dentro de cualquier horizonte >= 1 — nunca puede quedarse fuera, porque
 * dejaría al atleta sin nada que hacer hoy.
 *
 * Las semanas VIVIDAS (offset < 0) NO están dentro: el horizonte mira hacia
 * delante. Si tienen entrenos entran igual por el suelo (que es exactamente el
 * comportamiento de hoy y por tanto no cambia nada para ellas).
 */
export function estaDentroDelHorizonte(
  weekStart: string,
  horizonteSemanas: number,
  today: string = todayIso(),
): boolean {
  const offset = offsetSemanas(weekStart, today);
  return offset >= 0 && offset <= horizonteSemanas - 1;
}

/**
 * Reparte las semanas del plan en «entra en el alcance» / «se queda como
 * intención», aplicando el horizonte como SUELO.
 *
 * @param semanas       Todos los microciclos del plan (id + week_start).
 * @param horizonte     El resuelto por `resolverHorizonte` (número + origen).
 * @param materializadas Ids de las semanas que YA tienen entrenos escritos.
 *   Ausente = ninguna (no es lo mismo que «no lo sé»: quien no lo sepa que no
 *   encienda el horizonte, porque asumir vacío desmaterializaría de hecho el
 *   futuro ya escrito al dejarlo fuera del alcance).
 * @param today         Se inyecta para poder testear sin congelar el reloj.
 */
export function resolverAlcanceMaterializacion(
  semanas: readonly SemanaConFecha[],
  opciones: {
    horizonte: Horizonte;
    materializadas?: ReadonlySet<string> | readonly string[];
    today?: string;
  },
): AlcanceMaterializacion {
  const today = opciones.today ?? todayIso();
  const { horizonte } = opciones;
  const yaEscritas =
    opciones.materializadas == null
      ? new Set<string>()
      : opciones.materializadas instanceof Set
        ? (opciones.materializadas as ReadonlySet<string>)
        : new Set(opciones.materializadas as readonly string[]);

  const microcycleIds: string[] = [];
  const dentroDelHorizonte: string[] = [];
  const yaMaterializadasFuera: string[] = [];
  const fueraDelHorizonte: string[] = [];

  for (const s of semanas) {
    if (estaDentroDelHorizonte(s.week_start, horizonte.semanas, today)) {
      dentroDelHorizonte.push(s.id);
      microcycleIds.push(s.id);
    } else if (yaEscritas.has(s.id)) {
      yaMaterializadasFuera.push(s.id);
      microcycleIds.push(s.id);
    } else {
      fueraDelHorizonte.push(s.id);
    }
  }

  return { microcycleIds, dentroDelHorizonte, yaMaterializadasFuera, fueraDelHorizonte, horizonte };
}
