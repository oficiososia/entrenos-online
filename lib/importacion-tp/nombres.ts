/**
 * LAS PALABRAS DE UN NOMBRE — la normalización que comparten el emparejado de
 * ficheros (`emparejar.ts`) y el alta en bloque (`alta-en-bloque.ts`).
 *
 * Un nombre de persona se compara siempre como un conjunto de palabras sin
 * tildes, sin mayúsculas y sin orden, porque ninguna de las dos fuentes sabe
 * dónde acaba el nombre y empiezan los apellidos: el fichero de TrainingPeaks
 * trae «Apellido-Nombre» pero con apellidos compuestos no hay forma fiable de
 * partirlo, y la lista pegada por el entrenador puede traer el orden que él
 * tenga en su hoja. Tener la normalización en dos sitios era el riesgo: dos
 * tildes tratadas distinto y el mismo atleta saldría «nuevo» en un paso y
 * «ya existe» en otro.
 *
 * Puro.
 */

/**
 * Partículas de apellido que no distinguen a nadie y que unos escriben y otros
 * no («Ortiz de Zarate» / «Ortiz Zarate»). Solo cuentan para el emparejado de
 * ficheros; la igualdad de nombre completo del alta las conserva.
 */
const PARTICULAS = new Set(["de", "del", "la", "las", "los", "el", "y", "da", "do", "dos", "das", "di", "van", "von"]);

/** Minúsculas, sin tildes, partido en palabras (letras y cifras). Conserva el orden. */
export function palabrasDe(texto: string): string[] {
  return texto
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((p) => p !== "");
}

/** Las palabras que distinguen: sin partículas y sin repetidas. */
export function palabrasSignificativas(texto: string): Set<string> {
  return new Set(palabrasDe(texto).filter((p) => !PARTICULAS.has(p)));
}

/** El nombre completo normalizado («Ana María» + «Pérez» → «ana maria perez»). */
export function nombreCompletoNormalizado(nombre: string, apellidos: string): string {
  return palabrasDe(`${nombre} ${apellidos}`).join(" ");
}
