/**
 * LA PROSA DEL ENTRENADOR, reescrita a su notación (revisión de intervals.icu,
 * 20-dic-2026, `docs/intervals-revision-2026-12.md` P0-1). PURO.
 *
 * Desde noviembre él escribe muchas sesiones como frase: `Rodaje 50' Z2`,
 * `Bici 1h30 Z2 en llano`, `Tirada larga 1h15 Z2`, `Nado continuo 2.000 m Z2`,
 * `Rodillo 1h: 3x10' Z3 r5'`. El parser no leía ninguna, y como un Libre solo
 * se publica con pasos si se lee ENTERO, el 26 % de una muestra real de 364
 * sesiones llegaba al reloj como un único paso abierto.
 *
 * Dos piezas, con dos reglas de uso distintas:
 *
 *  · `sinPuntoDeMiles` va en TODAS las lecturas: `2.000 m` es dos mil metros, y
 *    leerlo como 2 m (lo que pasaba) es un error, no una forma de escribir.
 *  · `reescribirProsa` va SOLO en la segunda lectura de `parseWorkoutDescription`
 *    (cuando la primera no sale `parsed`) y su resultado solo se acepta si sale
 *    `parsed`: nada de lo que hoy se lee bien puede cambiar.
 *
 * Lo que reescribe, y nada más:
 *  1. Una cabecera de palabras con dos puntos (`Rodaje suave:`): dice qué es y
 *     el trabajo va detrás. Se lee lo de detrás. Si la cabecera trae un número
 *     (`Rodillo 1h:`, `Nado 2.500 m:`) es el TOTAL de la sesión, y leer solo lo
 *     de detrás mandaría al reloj 1.000 m de 2.500 como si fueran todo: esa
 *     frase NO se reescribe y sigue sin pasos.
 *  2. Las palabras de delante del primer número (`Rodaje`, `Bici`, `Tirada
 *     larga`, `Nado continuo`): dicen qué es, no cuánto. Viajan igual en el
 *     texto que el atleta lee encima de los pasos.
 *  3. Las horas: `1h30` → `90'`, `1h15` → `75'`, `2h` → `120'`.
 *  4. El descanso sin igual: ` r5'` → ` r=5'`.
 *
 * No inventa nada: si después de esto queda algo que no se lee (`+ 6 rectas`,
 * una frase sin duración como `carrera Z2 suave`), la lectura no sale `parsed`
 * y la sesión sigue sin pasos.
 */

const LETRA = "A-Za-zÁÉÍÓÚÜÑáéíóúüñ";

/**
 * `2.000` → `2000` cuando es un punto de miles: 1–3 cifras, punto, exactamente
 * tres cifras y nada numérico detrás, y no son kilómetros (`2.500 km` puede ser
 * 2,5 km escrito con punto).
 */
export function sinPuntoDeMiles(texto: string): string {
  return texto.replace(/(?<![\d.,])(\d{1,3})\.(\d{3})(?![\d.,])(?!\s*km)/gi, "$1$2");
}

/** `1h30` → `90'`, `1h 15'` → `75'`, `2h` → `120'`. Sin tocar `1h` dentro de una palabra. */
function horasAMinutos(texto: string): string {
  return texto.replace(
    new RegExp(`(?<![\\d${LETRA}'"])(\\d{1,2})\\s?h(?:\\s?(\\d{1,2})(?:\\s?(?:'|min))?)?(?=$|[\\s'":+,;)/]|[Zz]\\d)`, "gi"),
    (_m, h: string, min?: string) => `${Number(h) * 60 + (min ? Number(min) : 0)}'`,
  );
}

export function reescribirProsa(texto: string): string {
  let t = texto.trim();
  if (!t || t.includes("\n")) return t; // Solo frases de una línea: las sesiones por bloques ya tienen su lectura.

  // 1. Cabecera con dos puntos, si empieza por palabra y detrás queda algo.
  const cabecera = new RegExp(`^([${LETRA}][^:]{0,40}):\\s*(\\S.*)$`).exec(t);
  if (cabecera) {
    if (/\d/.test(cabecera[1]!)) return t; // Un total: no se tira (ver arriba).
    t = cabecera[2]!;
  }

  // 3. Las horas (antes de quitar palabras: `Bici 1h30` deja `Bici 90'`).
  t = horasAMinutos(t);

  // 2. Palabras de delante del primer número.
  t = t.replace(new RegExp(`^[${LETRA}][${LETRA}\\s.,]*?\\s+(?=\\d)`), "");

  // 4. Descanso sin igual.
  t = t.replace(/(\s)r(\d)/gi, "$1r=$2");

  return t.trim();
}
