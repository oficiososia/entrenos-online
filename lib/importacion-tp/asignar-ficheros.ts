/**
 * ASIGNAR CADA FICHERO A SU ATLETA — lo que la pantalla de importación (paso 2)
 * necesita además de `emparejar.ts`: quiénes son los candidatos, qué atleta
 * queda asignado a un fichero según lo que el entrenador haya tocado, qué
 * ofrece el desplegable y cómo «Rellenar con los nombres de los ZIP» evita
 * escribir otra vez a quien ya está.
 *
 * Lo llama `components/athletes/importar-tp/`. Puro: sin BD ni React.
 *
 * ## Los candidatos
 *
 * Los atletas que ya existen (su `ref` es su id) y las líneas NUEVAS del paso 1
 * (su `ref` es `linea:<número>`; todavía no tienen id, nacerán al aplicar). Una
 * línea `ya_existe` no es candidata aparte: es una ficha del roster. Una línea
 * con error tampoco: no va a crearse.
 *
 * ## Quién manda: la propuesta o la mano
 *
 * Por defecto un fichero lleva la PROPUESTA de `emparejar` (solo si hay un
 * único candidato). En cuanto el entrenador elige en el desplegable, manda su
 * elección, aunque sea «ninguno». Si la elección apunta a una línea que ya no
 * existe (la borró del cuadro), el fichero queda sin atleta: nunca se
 * reasigna a otro en silencio.
 */

import { leerAlta, lineasDesdeZips, textoDeLineas, type AtletaDelRoster, type ContextoDelAlta, type LineaAlta, type LineaPropuesta } from "./alta-en-bloque";
import { emparejar, type Candidato, type Emparejado } from "./emparejar";
import { nombreCompletoNormalizado } from "./nombres";

/**
 * La referencia de una línea nueva del paso 1 (aún sin id de atleta). Lleva el
 * número de línea Y el nombre: si el entrenador edita esa línea y pasa a ser
 * otra persona, la referencia cambia, y un fichero que había elegido a mano
 * queda sin atleta en vez de moverse en silencio a la persona nueva.
 */
export const refDeLinea = (l: Pick<LineaAlta, "numero" | "nombre" | "apellidos">): string =>
  `linea:${l.numero}:${nombreCompletoNormalizado(l.nombre, l.apellidos)}`;

export const esRefDeLinea = (ref: string): boolean => ref.startsWith("linea:");

/**
 * El número de línea del texto pegado al que apunta una `refDeLinea`
 * (`linea:3:ana muestra` → 3), o `null` si no es una referencia de línea. Es lo
 * que une un fichero asignado a una línea NUEVA con el atleta que `aplicar`
 * crea para ella (`AtletaCreado.linea`).
 */
export function numeroDeRefDeLinea(ref: string): number | null {
  const m = /^linea:(\d+):/.exec(ref);
  return m ? Number(m[1]) : null;
}

/** Los atletas a los que se puede asignar un fichero (ver la cabecera). */
export function candidatos(roster: readonly AtletaDelRoster[], lineas: readonly LineaAlta[]): Candidato[] {
  return [
    ...roster.map((a): Candidato => ({ ref: a.id, origen: "atleta", nombre: a.nombre, apellidos: a.apellidos })),
    ...lineas
      .filter((l) => l.estado === "nueva")
      .map((l): Candidato => ({ ref: refDeLinea(l), origen: "linea", nombre: l.nombre, apellidos: l.apellidos })),
  ];
}

/** Lo que el entrenador ha decidido para un fichero. */
export type Eleccion = { tipo: "propuesta" } | { tipo: "mano"; ref: string | null };

export interface Asignacion {
  /** El atleta asignado (id o `linea:N`); null = el fichero no entra todavía. */
  ref: string | null;
  /** Lo que propuso `emparejar` con las palabras del nombre; null si el fichero no trae nombre. */
  emparejado: Emparejado | null;
  /** De dónde sale `ref`. */
  como: "propuesta" | "mano" | "sin_atleta";
}

/**
 * De dónde salen las palabras de un fichero: el nombre que pone TrainingPeaks
 * (`leerNombreDelZip`) o un nombre que alguien escribió al renombrarlo
 * (`palabrasDeUnNombreLibre`). El segundo es una señal más floja.
 */
export type SenalDelNombre = "tp" | "libre";

/**
 * El atleta de un fichero. `palabras` son las del nombre del ZIP; `null` para
 * un CSV suelto o un ZIP sin nombre (no hay señal: siempre a mano).
 *
 * Con un nombre LIBRE (`senal: "libre"`) solo se asigna sola una coincidencia
 * EXACTA (el nombre del fichero es el del atleta, palabra por palabra); una
 * parcial se sugiere la primera del desplegable pero espera a que el
 * entrenador la confirme eligiéndola: hay duda.
 */
export function asignarFichero(
  palabras: readonly string[] | null,
  eleccion: Eleccion,
  lista: readonly Candidato[],
  senal: SenalDelNombre = "tp",
): Asignacion {
  const emparejado = palabras && palabras.length > 0 ? emparejar(palabras, lista) : null;
  if (eleccion.tipo === "mano") {
    const vale = eleccion.ref !== null && lista.some((c) => c.ref === eleccion.ref);
    return { ref: vale ? eleccion.ref : null, emparejado, como: vale ? "mano" : "sin_atleta" };
  }
  const propuesto = emparejado?.propuesto ?? null;
  if (propuesto && senal === "libre" && emparejado?.coincidencia !== "exacta") {
    return { ref: null, emparejado, como: "sin_atleta" };
  }
  return propuesto
    ? { ref: propuesto.ref, emparejado, como: "propuesta" }
    : { ref: null, emparejado, como: "sin_atleta" };
}

const nombreCompleto = (c: Candidato) => `${c.nombre} ${c.apellidos}`.trim();

/**
 * Qué lleva el desplegable de un fichero: primero los que `emparejar` ve como
 * posibles (todos los que encajan, o los que comparten alguna palabra), luego
 * los demás por orden alfabético. El entrenador puede elegir a cualquiera.
 */
export function opcionesDelDesplegable(
  emparejado: Emparejado | null,
  lista: readonly Candidato[],
): { sugeridos: Candidato[]; otros: Candidato[] } {
  const sugeridos = emparejado?.candidatos ?? [];
  const dichos = new Set(sugeridos.map((c) => c.ref));
  const otros = lista
    .filter((c) => !dichos.has(c.ref))
    .sort((a, b) => nombreCompleto(a).localeCompare(nombreCompleto(b), "es"));
  return { sugeridos: [...sugeridos], otros };
}

export interface RellenoDeZips {
  /** El texto del cuadro con las líneas nuevas añadidas al final (el mismo si no hay ninguna). */
  texto: string;
  anadidas: LineaPropuesta[];
  /** Personas de los ZIP que ya estaban en la lista, en el roster o que no se saben colocar. */
  yaEstaban: number;
}

/**
 * «Rellenar con los nombres de los ZIP»: añade al cuadro una línea por persona
 * de los nombres de fichero, SIN repetir a quien ya está —en el cuadro o en el
 * roster— y sin tocar lo que el entrenador ya escribió. Pulsarlo dos veces no
 * duplica. Si el nombre del fichero encaja con VARIOS atletas, tampoco se añade
 * (ya hay alguien así; lo asignará a mano en el paso 2).
 *
 * Las líneas nuevas van separadas por «;» (se ven y se completan a mano mejor
 * que con tabuladores): `leerAlta` entiende cada línea por separado.
 */
export function rellenarConLosZip(
  textoActual: string,
  nombresDeFichero: readonly string[],
  contexto: ContextoDelAlta,
): RellenoDeZips {
  const propuestas = lineasDesdeZips(nombresDeFichero);
  const lineas = leerAlta(textoActual, contexto);
  const presentes: Candidato[] = [
    ...contexto.roster.map((a): Candidato => ({ ref: a.id, origen: "atleta", nombre: a.nombre, apellidos: a.apellidos })),
    ...lineas
      .filter((l) => l.nombre !== "" || l.apellidos !== "")
      .map((l): Candidato => ({ ref: refDeLinea(l), origen: "linea", nombre: l.nombre, apellidos: l.apellidos })),
  ];

  const anadidas = propuestas.filter(
    (p) => emparejar([p.apellidos, p.nombre], presentes).motivo === "ninguno",
  );
  if (anadidas.length === 0) return { texto: textoActual, anadidas, yaEstaban: propuestas.length };

  const base = textoActual.replace(/\s+$/, "");
  const nuevas = textoDeLineas(anadidas, ";");
  return {
    texto: base === "" ? nuevas : `${base}\n${nuevas}`,
    anadidas,
    yaEstaban: propuestas.length - anadidas.length,
  };
}
