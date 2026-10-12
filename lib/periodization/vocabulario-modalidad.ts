/**
 * vocabulario-modalidad.ts — los VOCABULARIOS cerrados de «a qué deporte se
 * dedica» y «qué carrera es»: los valores legales y su etiqueta en pantalla.
 *
 * Hay dos vocabularios de deporte y NO casan, a propósito (cada uno describe
 * una cosa distinta):
 *
 *   FICHA del atleta (`athletes.modality`, CHECK en BD) — a qué se dedica
 *       triathlon · running_only · cycling_only · swimming_only     ← sin duatlón
 *   EVENTO (`athlete_goal_events.sport`) — qué carrera es
 *       triathlon · run · bike · swim · duathlon · other
 *
 * El TRADUCTOR de los dos al `Modality` del motor, y la precedencia ficha →
 * evento → aviso, viven en `modalidad.ts`, que reexporta todo lo de aquí: ese
 * es el módulo único del concepto. Este fichero es su hoja SIN dependencias
 * para que los componentes de cliente puedan pintar las opciones sin arrastrar
 * el motor (`discipline-volume.ts`) a su bundle.
 *
 * Hasta el 12-oct la lista de deportes del evento estaba escrita OCHO veces
 * (dos `coerceSport`, un `Set` de validación, dos listas de códigos, cuatro
 * `SPORT_OPTIONS` en componentes) y las distancias, cinco; la ficha tenía tres
 * juegos de etiquetas y uno decía «Triatleta» donde los demás decían
 * «Triatlón». Quien necesite uno de estos valores o su etiqueta, lo importa de
 * aquí (o de `modalidad.ts`).
 */

/* -------------------------------------------------------------------------- */
/* FICHA: athletes.modality                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Vocabulario CERRADO de `athletes.modality`. Espeja EXACTAMENTE el CHECK de la
 * columna (`athletes_modality_check`, verificado contra la BD remota
 * 2026-08-29), NOT NULL con DEFAULT 'triathlon'. Lo importan los esquemas que
 * validan la ficha (`lib/schemas.ts`, `lib/athletes/field-actions.ts`).
 */
export const MODALIDADES_FICHA = [
  "triathlon",
  "running_only",
  "cycling_only",
  "swimming_only",
] as const;

/** Valor de `athletes.modality`. NO es el `Modality` del motor: tradúcelo con `modalidadDeFicha`. */
export type ModalidadFicha = (typeof MODALIDADES_FICHA)[number];

/** Nombre corto de cada modalidad de la ficha, para pintarla. */
export const ETIQUETA_MODALIDAD_FICHA: Record<ModalidadFicha, string> = {
  triathlon: "Triatlón",
  running_only: "Solo running",
  cycling_only: "Solo ciclismo",
  swimming_only: "Solo natación",
};

/** Qué entrena cada modalidad, para la ayuda de un selector. */
export const AYUDA_MODALIDAD_FICHA: Record<ModalidadFicha, string> = {
  triathlon: "Natación + ciclismo + carrera",
  running_only: "Carrera a pie",
  cycling_only: "Bici",
  swimming_only: "Piscina",
};

/** ¿Es `v` un valor legal de `athletes.modality`? Estrecha el tipo. */
export function esModalidadFicha(v: string | null | undefined): v is ModalidadFicha {
  return v != null && (MODALIDADES_FICHA as readonly string[]).includes(v);
}

/* -------------------------------------------------------------------------- */
/* EVENTO: athlete_goal_events.sport / .distance                              */
/* -------------------------------------------------------------------------- */

/** Vocabulario CERRADO de `athlete_goal_events.sport`. */
export const DEPORTES_EVENTO = ["triathlon", "run", "bike", "swim", "duathlon", "other"] as const;

/** Valor de `athlete_goal_events.sport`. NO es el `Modality` del motor: tradúcelo con `resolveModality`. */
export type DeporteEvento = (typeof DEPORTES_EVENTO)[number];

/** Nombre de cada deporte de evento, para pintarlo. */
export const ETIQUETA_DEPORTE_EVENTO: Record<DeporteEvento, string> = {
  triathlon: "Triatlón",
  run: "Carrera a pie",
  bike: "Ciclismo",
  swim: "Natación",
  duathlon: "Duatlón",
  other: "Otro",
};

/** Las opciones de un selector de deporte de evento, en su orden. */
export const OPCIONES_DEPORTE_EVENTO: ReadonlyArray<{ value: DeporteEvento; label: string }> =
  DEPORTES_EVENTO.map((value) => ({ value, label: ETIQUETA_DEPORTE_EVENTO[value] }));

/** Etiqueta de un deporte de evento; cae al propio código si no lo conoce (nunca la sentinela vacía). */
export function etiquetaDeporteEvento(sport: DeporteEvento | string): string {
  return ETIQUETA_DEPORTE_EVENTO[sport as DeporteEvento] ?? sport;
}

/** Las opciones de un selector de modalidad de la ficha, con su ayuda. */
export const OPCIONES_MODALIDAD_FICHA: ReadonlyArray<{ value: ModalidadFicha; label: string; hint: string }> =
  MODALIDADES_FICHA.map((value) => ({
    value,
    label: ETIQUETA_MODALIDAD_FICHA[value],
    hint: AYUDA_MODALIDAD_FICHA[value],
  }));

/** ¿Es `v` un valor legal de `athlete_goal_events.sport`? Estrecha el tipo. */
export function esDeporteEvento(v: unknown): v is DeporteEvento {
  return typeof v === "string" && (DEPORTES_EVENTO as readonly string[]).includes(v);
}

/** El deporte del evento, o `null` si no lo es (valor viejo, vacío o desconocido). */
export function deporteEventoONull(v: string | null | undefined): DeporteEvento | null {
  return esDeporteEvento(v) ? v : null;
}

/**
 * Vocabulario CERRADO de `athlete_goal_events.distance`. Qué distancias valen
 * para qué deporte, y su etiqueta, están en `distance-options.ts`.
 */
export const DISTANCIAS_EVENTO = [
  "sprint",
  "olympic",
  "70.3",
  "ironman",
  "half_marathon",
  "marathon",
  "5k",
  "10k",
  "ultra",
  "custom",
] as const;

/** Valor de `athlete_goal_events.distance`. */
export type DistanciaEvento = (typeof DISTANCIAS_EVENTO)[number];

/** ¿Es `v` un valor legal de `athlete_goal_events.distance`? Estrecha el tipo. */
export function esDistanciaEvento(v: unknown): v is DistanciaEvento {
  return typeof v === "string" && (DISTANCIAS_EVENTO as readonly string[]).includes(v);
}
