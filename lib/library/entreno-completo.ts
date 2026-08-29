/**
 * «EL BLOQUE ES EL ENTRENAMIENTO COMPLETO» — los tres estados del montaje.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * POR QUÉ EXISTE ESTE MÓDULO
 *
 * Hasta hoy, un bloque sin calentamiento se reconocía por
 * `default_warmup_session_id IS NULL`. Ese NULL decía dos cosas a la vez —«no
 * lleva» y «todavía no se lo han puesto»— y no es una sospecha: está contado.
 * De los 70 bloques del catálogo sin calentamiento, **20 son de natación Z4**
 * (el 100 % de esa coordenada). Nadie sostiene que una serie de Z4 en el agua
 * deba nadarse sin calentar: ese NULL es un hueco. Y los 20 de natación Z1 —los
 * `NNNNm continuo Z1`— probablemente no lo sean. Misma columna, mismo valor,
 * significados opuestos.
 *
 * Con la columna `workout_blocks.is_whole_workout` (migración
 * `20260829140000_bloque_es_el_entreno_completo.sql`) los estados pasan a ser
 * tres, y la base de datos impide el cuarto: una restricción CHECK exige que un
 * bloque marcado como completo tenga las dos piezas en NULL.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * DE DÓNDE SALE LA DOCTRINA
 *
 * Del entrenador, y **es la segunda vez que lo pide**. El 2026-08-10 dictó,
 * literal: *«Z1 no lleva calentamiento — no hay salto que preparar; de Z2 en
 * adelante sí»*. Está guardado en `lib/library/warmup-doctrine.ts:43-45`… y
 * cableado como `ZONA_MINIMA_CON_ACTIVACION`, que solo descarta las series
 * marcadas de ACTIVACIÓN. La palabra se estrechó de «calentamiento» a
 * «activación» al bajarla a código, y en bici y carrera eso no descarta nada:
 * medido, un principal de 30' en Z1 recibe hoy «5' Z1 · 1' Z2 · 1' Z3».
 *
 * Este módulo NO decide qué bloques son el entreno completo. Eso es doctrina
 * suya sobre su biblioteca y se propone aparte, en
 * `supabase/migrations/PROPUESTA_NO_APLICADA_barrido_entreno_completo.sql`.
 * Aquí solo vive la lectura del estado y las palabras con las que se cuenta.
 * ─────────────────────────────────────────────────────────────────────────────
 */

/** Los tres estados del montaje de un bloque. Exhaustivos y excluyentes. */
export type EstadoDeMontaje =
  /** El bloque ES la sesión entera. Decisión suya, no dato que falte. */
  | "entreno_completo"
  /** Lleva calentamiento, vuelta a la calma, o las dos. */
  | "con_montaje"
  /** No lleva nada Y nadie ha dicho que sea a propósito: el hueco. */
  | "sin_asignar";

/** Lo justo del bloque para saber en cuál de los tres está. */
export interface MontajeDelBloque {
  /** `workout_blocks.is_whole_workout`. */
  esEntrenoCompleto: boolean | null | undefined;
  /** `workout_blocks.default_warmup_session_id`. */
  calentamientoId: string | null | undefined;
  /** `workout_blocks.default_cooldown_session_id`. */
  vueltaId: string | null | undefined;
}

/**
 * En qué estado está el montaje de este bloque.
 *
 * La marca MANDA sobre las piezas, no al revés. La restricción CHECK de la base
 * ya impide que un bloque marcado lleve piezas, así que el caso contradictorio
 * no puede llegar aquí desde producción; si llegara (una lectura vieja, un
 * `fixture` de test mal montado), se prefiere la marca porque es la única de las
 * dos señales que alguien escribió a propósito.
 */
export function estadoDeMontaje(bloque: MontajeDelBloque): EstadoDeMontaje {
  if (bloque.esEntrenoCompleto === true) return "entreno_completo";
  if (bloque.calentamientoId != null || bloque.vueltaId != null) return "con_montaje";
  return "sin_asignar";
}

/** ¿Se le puede proponer una pieza a este bloque? */
export function admitePieza(bloque: MontajeDelBloque): boolean {
  return estadoDeMontaje(bloque) !== "entreno_completo";
}

/**
 * Cómo se le cuenta cada estado al entrenador, en su idioma y tuteándole.
 *
 * Van juntos a propósito: son tres frases que solo significan algo comparadas
 * entre sí, y repartirlas por las pantallas es como se acabó teniendo un
 * «Puedes asignárselos arriba» delante de un bloque que no los quiere.
 */
export const TEXTO_DEL_MONTAJE: Record<
  EstadoDeMontaje,
  { titulo: string; explicacion: string }
> = {
  entreno_completo: {
    titulo: "Este bloque es el entreno completo",
    explicacion:
      "No lleva calentamiento ni vuelta a la calma: lo que ves es la sesión entera. Al atleta le llega tal cual.",
  },
  con_montaje: {
    titulo: "Este bloque se monta con más partes",
    explicacion:
      "Al principal se le añade lo que tenga puesto de calentamiento y de vuelta a la calma.",
  },
  sin_asignar: {
    titulo: "Este bloque no tiene calentamiento asignado",
    explicacion:
      "Hoy sale solo el principal, pero nadie ha dicho que sea a propósito. Ponle uno, o márcalo como el entreno completo.",
  },
};
