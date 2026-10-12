/**
 * modalidad.ts — FUENTE ÚNICA del vocabulario de MODALIDAD y de sus traducciones.
 *
 * Había DOS vocabularios que no casan y NINGÚN traductor entre ellos:
 *
 *   FICHA del atleta (`athletes.modality`, CHECK en BD)
 *       triathlon · running_only · cycling_only · swimming_only     ← sin duatlón
 *   MOTOR (`Modality`, discipline-volume.ts:22)
 *       triathlon · running · cycling · swimming · duathlon         ← con duatlón
 *
 * El precio de no tenerlo: `lib/ai/tools.ts` hacía `athlete.modality as Modality`
 * sobre un valor que NO es un `Modality` — un cast que el compilador se creía y
 * que dejaba `FALLBACK_WEEKLY_HOURS["running_only"] → undefined → .beginner →
 * TypeError` esperando a un atleta sin horas declaradas. Y por el otro lado
 * `lib/planning/workout-selector.ts` tenía el diccionario ficha→deporte escrito
 * DOS VECES en el mismo fichero, a 36 líneas de distancia.
 *
 * REGLA (docs/NUCLEO-PERIODIZACION.md §1.0 regla 2, §1.6 C2): cuando hay
 * traducción, hay UN traductor y está nombrado. Este fichero es ese traductor.
 * Cualquier consumidor que necesite pasar de `athletes.modality` al `Modality`
 * del motor, o de una modalidad a sus disciplinas, DEBE llamar aquí — no
 * reescribir el diccionario. `phase-map.ts` es el modelo.
 *
 * QUIÉN MANDA — decisión del entrenador (2026-08-29): «la ficha del atleta para
 * toda la información que sale, y luego la prueba objetivo». La precedencia
 * `ficha → evento → aviso` la implementa `resolverModalidad`, más abajo, y es la
 * respuesta a la colisión C4 del núcleo, que estaba abierta esperando a que él
 * decidiera.
 */

import { isRunningDistance, type EventDistance, type Modality } from "./discipline-volume";

/**
 * Vocabulario CERRADO de `athletes.modality`, declarado en código y no en un
 * comentario (§1.0 regla 3). Espeja EXACTAMENTE el CHECK de la columna
 * (`athletes_modality_check`, verificado contra la BD remota 2026-08-29):
 * `triathlon | running_only | cycling_only | swimming_only`, NOT NULL con
 * DEFAULT 'triathlon'.
 *
 * Lo importan los esquemas que validan la ficha (`lib/schemas.ts`,
 * `lib/athletes/field-actions.ts`) para que el enum de zod no pueda volver a
 * divergir del CHECK sin que alguien lo vea.
 */
export const MODALIDADES_FICHA = [
  "triathlon",
  "running_only",
  "cycling_only",
  "swimming_only",
] as const;

/** Valor de `athletes.modality`. NO es el `Modality` del motor: tradúcelo con `modalidadDeFicha`. */
export type ModalidadFicha = (typeof MODALIDADES_FICHA)[number];

/** Nombre corto de cada modalidad de la ficha, para pintarla (cabecera del atleta). */
export const ETIQUETA_MODALIDAD_FICHA: Record<ModalidadFicha, string> = {
  triathlon: "Triatlón",
  running_only: "Solo running",
  cycling_only: "Solo ciclismo",
  swimming_only: "Solo natación",
};

/** Modalidad ASUMIDA cuando no la dicen ni la ficha ni el evento. La misma que el DEFAULT de la columna. */
export const MODALIDAD_ASUMIDA: Modality = "triathlon";

const FICHA_A_MOTOR: Record<ModalidadFicha, Modality> = {
  triathlon: "triathlon",
  running_only: "running",
  cycling_only: "cycling",
  swimming_only: "swimming",
  // OJO: la ficha NO tiene duatlón. Por eso `resolverModalidad` deja que el
  // EVENTO lo aporte — es la única información que la ficha no puede llevar.
};

/** ¿Es `v` un valor legal de `athletes.modality`? Estrecha el tipo. */
export function esModalidadFicha(v: string | null | undefined): v is ModalidadFicha {
  return v != null && (MODALIDADES_FICHA as readonly string[]).includes(v);
}

/**
 * EL TRADUCTOR: `athletes.modality` → `Modality` del motor.
 *
 * Devuelve `null` —y no un valor inventado— cuando la ficha no lo dice o dice
 * algo que no reconocemos (columna migrada, dato viejo, valor futuro). El
 * caller decide qué hacer con ese `null`, y `resolverModalidad` lo convierte en
 * un aviso en vez de en una suposición muda.
 */
export function modalidadDeFicha(modality: string | null | undefined): Modality | null {
  return esModalidadFicha(modality) ? FICHA_A_MOTOR[modality] : null;
}

/**
 * Modalidad del EVENTO objetivo, desde `athlete_goal_events.sport` (+ la
 * distancia como red cuando el deporte no está declarado).
 *
 * El deporte tiene PRIORIDAD sobre la distancia — un evento 'bike' nunca cae en
 * la rama de triatlón aunque su distancia sea "ironman". Vivía en
 * `seed-plan-volume-core.ts`; se mudó aquí en 2026-08-29 para que los tres
 * diccionarios de modalidad estén en el mismo sitio y no puedan divergir.
 *
 * sport: 'triathlon' | 'run' | 'bike' | 'swim' | 'duathlon'.
 */
export function resolveModality(
  sport: string | null | undefined,
  distance: EventDistance,
): Modality {
  if (sport === "run") return "running";
  if (sport === "bike") return "cycling";
  if (sport === "swim") return "swimming";
  if (sport === "duathlon") return "duathlon";
  if (sport === "triathlon") return "triathlon";
  // sport nulo, ausente o no reconocido → red de la distancia.
  return isRunningDistance(distance) ? "running" : MODALIDAD_ASUMIDA;
}

/**
 * Disciplinas de resistencia que entrena una modalidad. Es el criterio de filtro
 * de todo lo que se reparte por disciplina: la siembra de la semana tipo del
 * coach, las filas de la foto y el selector de entrenos.
 *
 * Vivía en `coach-week-pattern.ts` con un docblock que ya se disculpaba por
 * estar ahí, y una GEMELA en `foto-fill.ts` (`getEnduranceDisciplines`) que
 * hacía lo mismo hablando códigos de DEPORTE en vez de modalidades. Una sola,
 * aquí, con el vocabulario del motor: quien tenga un código de deporte o un
 * valor de ficha lo traduce primero con las funciones de arriba.
 */
export function disciplinesForModality(modality: Modality): readonly string[] {
  switch (modality) {
    case "running":
      return ["carrera"] as const;
    case "cycling":
      return ["ciclismo"] as const;
    case "swimming":
      return ["natacion"] as const;
    case "duathlon":
      return ["ciclismo", "carrera"] as const;
    case "triathlon":
      return ["natacion", "ciclismo", "carrera"] as const;
  }
}

/** De dónde salió la modalidad con la que se ha planificado. */
export type OrigenModalidad = "ficha" | "evento" | "asumida";

export interface ModalidadResuelta {
  /** La modalidad con la que planifica el motor. */
  modality: Modality;
  /** Quién la dictó. `"asumida"` = nadie, y toca avisar (`modalidad_asumida`). */
  origen: OrigenModalidad;
  /**
   * Ficha y evento dicen deportes distintos y NO es el refinamiento de duatlón:
   * manda la ficha y el plan lo AVISA (`modalidad_contradictoria`). `null` = sin
   * contradicción.
   */
  contradiccion: { ficha: Modality; evento: Modality } | null;
}

export interface ResolverModalidadInput {
  /** `athletes.modality` CRUDO (vocabulario de la ficha), tal cual sale de la BD. */
  fichaModality?: string | null;
  /** `athlete_goal_events.sport` del evento objetivo del plan. */
  eventSport?: string | null;
  /** `athlete_goal_events.distance` del evento objetivo del plan. */
  eventDistance?: string | null;
}

/**
 * PRECEDENCIA `ficha → evento → aviso` (decisión del entrenador 2026-08-29,
 * cierra C4 del núcleo).
 *
 * 1. **Manda la FICHA.** Un corredor puro sigue siendo un corredor puro aunque
 *    alguien le enganche un triatlón: antes de esto la modalidad salía SOLO del
 *    evento y, sin evento, se sembraba triatlón EN SILENCIO — a un corredor
 *    puro se le repartían horas de nado y bici que nunca iba a hacer.
 * 2. **El EVENTO afina donde la ficha no llega.** La ficha no tiene duatlón (no
 *    está en el CHECK de la columna), así que una ficha `triathlon` con evento
 *    de duatlón planifica DUATLÓN. Es el único refinamiento, y no es teórico:
 *    2 de los 28 atletas de la base están exactamente en ese caso.
 * 3. **Sin ficha reconocible, manda el evento**; sin ninguno de los dos se asume
 *    triatlón y se AVISA (`modalidad_asumida`) — nunca en silencio.
 * 4. Cualquier OTRA divergencia ficha↔evento mantiene la ficha y levanta
 *    `modalidad_contradictoria`: el motor no elige por el coach a sus espaldas,
 *    se lo enseña.
 *
 * Pura y determinista.
 */
export function resolverModalidad(input: ResolverModalidadInput): ModalidadResuelta {
  const ficha = modalidadDeFicha(input.fichaModality);
  const hayEvento = input.eventSport != null || input.eventDistance != null;
  const evento = hayEvento
    ? resolveModality(input.eventSport, (input.eventDistance ?? "custom") as EventDistance)
    : null;

  if (ficha == null) {
    return evento == null
      ? { modality: MODALIDAD_ASUMIDA, origen: "asumida", contradiccion: null }
      : { modality: evento, origen: "evento", contradiccion: null };
  }
  if (evento == null || evento === ficha) {
    return { modality: ficha, origen: "ficha", contradiccion: null };
  }
  // El ÚNICO refinamiento del evento: el duatlón, que la ficha no sabe decir.
  if (ficha === "triathlon" && evento === "duathlon") {
    return { modality: "duathlon", origen: "evento", contradiccion: null };
  }
  return { modality: ficha, origen: "ficha", contradiccion: { ficha, evento } };
}
