/**
 * EMPAREJAR UN ZIP CON UN ATLETA — las palabras del nombre del fichero contra
 * el roster (atletas que ya existen + las líneas nuevas del paso 1).
 *
 * El nombre del ZIP (`nombre-del-fichero.ts`) es la única señal de a quién
 * pertenece un `workouts.csv`. Aquí se compara como CONJUNTO de palabras sin
 * tildes, mayúsculas ni orden (`nombres.ts`), de modo que
 * «Apellido1-Apellido2-Nombre» no obliga a saber dónde se parte.
 *
 * ## NUNCA se empareja en silencio
 *
 * Esta función propone; no asigna. La pantalla enseña SIEMPRE a quién ha
 * propuesto y por qué, y el entrenador lo cambia. Y propone solo si hay
 * EXACTAMENTE un candidato:
 *   · **exacta** — las palabras del fichero y las del atleta son las mismas
 *     (sin partículas «de/la/del…»). Si hay una sola, se propone aunque otro
 *     atleta contenga esas palabras (un padre y un hijo: «Juan Perez» y «Juan
 *     Perez Gil»).
 *   · **parcial** — no hay exacta y un solo atleta contiene todas las palabras
 *     del fichero (el roster tiene un segundo apellido que TP no trae) o el
 *     fichero las contiene todas del atleta (al revés). Para que dos palabras
 *     sueltas como «Perez» no emparejen con medio club, la parte más corta
 *     tiene que tener al menos DOS palabras.
 *   · cero o varios → `propuesto: null` y la lista de candidatos para el
 *     desplegable: en «varios» los que encajan; en «ninguno» los que
 *     comparten alguna palabra (hermanos, errata) ordenados por parecido.
 *
 * Lo llama la pantalla de importación (paso 2). Puro.
 */

import { palabrasSignificativas } from "./nombres";

export interface Candidato {
  /** Id del atleta (si existe ya) o la referencia de su línea del paso 1. */
  ref: string;
  origen: "atleta" | "linea";
  nombre: string;
  apellidos: string;
}

export interface Emparejado {
  propuesto: Candidato | null;
  /** Cuando hay propuesta: cuánto encaja. Si no la hay, `null`. */
  coincidencia: "exacta" | "parcial" | null;
  motivo: "unico" | "ninguno" | "varios";
  /** Para el desplegable (ver cabecera). Con propuesta: solo ella. */
  candidatos: Candidato[];
}

const PALABRAS_MINIMAS_PARCIAL = 2;

function iguales(a: Set<string>, b: Set<string>): boolean {
  return a.size === b.size && [...a].every((x) => b.has(x));
}

function contenido(dentro: Set<string>, fuera: Set<string>): boolean {
  return [...dentro].every((x) => fuera.has(x));
}

export function emparejar(palabrasDelFichero: readonly string[], roster: readonly Candidato[]): Emparejado {
  const w = palabrasSignificativas(palabrasDelFichero.join(" "));
  if (w.size === 0) return { propuesto: null, coincidencia: null, motivo: "ninguno", candidatos: [] };

  const conPalabras = roster
    .map((c) => ({ c, p: palabrasSignificativas(`${c.nombre} ${c.apellidos}`) }))
    .filter((x) => x.p.size > 0);

  const exactos = conPalabras.filter((x) => iguales(w, x.p));
  if (exactos.length === 1) {
    return { propuesto: exactos[0].c, coincidencia: "exacta", motivo: "unico", candidatos: [exactos[0].c] };
  }
  if (exactos.length > 1) {
    return { propuesto: null, coincidencia: null, motivo: "varios", candidatos: exactos.map((x) => x.c) };
  }

  const parciales = conPalabras.filter(
    (x) =>
      Math.min(w.size, x.p.size) >= PALABRAS_MINIMAS_PARCIAL && (contenido(w, x.p) || contenido(x.p, w)),
  );
  if (parciales.length === 1) {
    return { propuesto: parciales[0].c, coincidencia: "parcial", motivo: "unico", candidatos: [parciales[0].c] };
  }
  if (parciales.length > 1) {
    return { propuesto: null, coincidencia: null, motivo: "varios", candidatos: parciales.map((x) => x.c) };
  }

  const parecidos = conPalabras
    .map((x) => ({ c: x.c, comunes: [...w].filter((p) => x.p.has(p)).length }))
    .filter((x) => x.comunes > 0)
    .sort((a, b) => b.comunes - a.comunes);
  return { propuesto: null, coincidencia: null, motivo: "ninguno", candidatos: parecidos.map((x) => x.c) };
}
