/**
 * lib/temporada/semana-tipo-herencia.ts — LA HERENCIA DE LA SEMANA TIPO, lo
 * puro (fase 12 de periodización, decisión 14: «una sola semana tipo»). Es EL
 * sitio que decide qué semana tipo rige en un nivel y de dónde viene; nadie
 * más encadena niveles.
 *
 * La cadena, de abajo arriba (cada nivel tiene la suya o hereda la de arriba):
 *   · temporada de un GRUPO:            bloque → grupo → entrenador;
 *   · temporada de un atleta EN GRUPO:  bloque → temporada → grupo → entrenador;
 *   · temporada de un atleta SUELTO:    bloque → temporada → entrenador.
 * «temporada» es la propia de la temporada del atleta (sus «pines»), con el
 * mismo tipo de dueño que la del grupo (`periodization_id`).
 *
 * «Tener la suya» lo dice quien lee (`propia !== null`): en el bloque, la marca
 * `mesocycles.semana_tipo_propia` (puede ser propia y vacía); en los demás
 * niveles, tener filas (`propiaSiHayFilas`).
 *
 * Genérico en lo que se hereda (`T`): hoy la tarjeta del grupo hereda PINES
 * (`DayPreferenceItem`, `semana-tipo-del-grupo-queries.ts`) y «Rellenar la
 * semana» hereda SESIONES (`SesionTipo`, `rellenar.ts`); con la tabla
 * `semanas_tipo` aplicada todo serán sesiones y esto no cambia.
 *
 * Lo leen de la base `semana-tipo-herencia-queries.ts` (los niveles por encima
 * del bloque) y lo usan `rellenar.ts` (`origenDeLaSemanaTipo`) y
 * `lib/grupos/semana-tipo-del-grupo-queries.ts`. Lo prueba
 * `semana-tipo-herencia.test.ts`. PURO: sin BD.
 */

export type NivelDeLaSemanaTipo = "bloque" | "temporada" | "grupo" | "entrenador";

/** Quién es dueño del plan: decide qué niveles hay por encima del bloque. */
export type DuenoDeLaCadena = "grupo" | "atleta_en_grupo" | "atleta";

/** Lo que tiene cada nivel: `null` = no tiene la suya (hereda); `[]` = la suya, vacía. */
export type NivelesDeLaSemanaTipo<T> = Partial<Record<NivelDeLaSemanaTipo, readonly T[] | null>>;

export type SemanaTipoResuelta<T> =
  | {
      nivel: NivelDeLaSemanaTipo;
      sesiones: readonly T[];
      /** `true` = no es la del nivel desde el que se pregunta, viene de arriba. */
      heredada: boolean;
    }
  | { nivel: "ninguna"; sesiones: readonly T[]; heredada: false };

const CADENAS: Record<DuenoDeLaCadena, readonly NivelDeLaSemanaTipo[]> = {
  grupo: ["bloque", "grupo", "entrenador"],
  atleta_en_grupo: ["bloque", "temporada", "grupo", "entrenador"],
  atleta: ["bloque", "temporada", "entrenador"],
};

/** De quién es un plan, con sus columnas de `periodizations`. PURA. */
export function duenoDeLaCadena(plan: { group_id: string | null; group_plan_id?: string | null }): DuenoDeLaCadena {
  if (plan.group_id) return "grupo";
  return plan.group_plan_id ? "atleta_en_grupo" : "atleta";
}

/** Los niveles de la cadena de ese dueño, de abajo arriba, desde `desde` (incluido). PURA. */
export function cadenaDeLaSemanaTipo(dueno: DuenoDeLaCadena, desde: NivelDeLaSemanaTipo = "bloque"): NivelDeLaSemanaTipo[] {
  const cadena = CADENAS[dueno];
  const i = cadena.indexOf(desde);
  return i < 0 ? [] : cadena.slice(i);
}

/** El convenio de los niveles sin marca: la suya si tiene filas; si no, hereda. PURA. */
export function propiaSiHayFilas<T>(filas: readonly T[] | null | undefined): readonly T[] | null {
  return filas && filas.length > 0 ? filas : null;
}

/**
 * La semana tipo que rige en `desde` (por defecto el bloque): la del primer
 * nivel de la cadena que tiene la suya. Sin ninguna, `ninguna`. PURA.
 */
export function resolverSemanaTipo<T>(args: {
  dueno: DuenoDeLaCadena;
  niveles: NivelesDeLaSemanaTipo<T>;
  desde?: NivelDeLaSemanaTipo;
}): SemanaTipoResuelta<T> {
  const cadena = cadenaDeLaSemanaTipo(args.dueno, args.desde ?? "bloque");
  for (const nivel of cadena) {
    const propia = args.niveles[nivel];
    if (propia != null) return { nivel, sesiones: propia, heredada: nivel !== cadena[0] };
  }
  return { nivel: "ninguna", sesiones: [], heredada: false };
}
