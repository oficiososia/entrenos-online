/**
 * ¿EL NOMBRE GUARDADO DICE ALGO, O ES LA COORDENADA OTRA VEZ?
 *
 * El backfill dejó nombres con la forma `Z4 · desarrollo_habilidad · N3`. Eso
 * no es un título: es la coordenada, que la pantalla ya enseña en sus insignias
 * — y encima con el código interno del objetivo, con guion bajo, a la vista del
 * entrenador.
 *
 * La regla vivía solo en `catalog-map.tsx`, así que el mapa del catálogo la
 * descartaba y la pantalla de la celda la pintaba tal cual: dos sitios diciendo
 * cosas distintas del mismo bloque. Vive aquí para que sea una.
 *
 * (Los títulos de verdad están propuestos en `scripts/eval/_titulos-propuestos.md`
 * y esperan su visto bueno. Mientras tanto, mejor no enseñar un código que
 * enseñar un nombre inventado.)
 */

import {
  isValidStructure,
  type Step,
  type WorkoutStructure,
} from "@/lib/workouts/structure";

/** `Z4 · desarrollo_habilidad · N3` — la coordenada disfrazada de nombre. */
export function esNombreAutogenerado(
  nombre: string | null | undefined,
  zona: string,
  codigoObjetivo: string,
): boolean {
  if (!nombre) return false;
  const prefijo = `${zona} · ${codigoObjetivo} · N`;
  return nombre.startsWith(prefijo) && /^\d{1,2}$/.test(nombre.slice(prefijo.length));
}

/** El mismo backfill deja este vestigio incluso en nombres SÍ reales. */
const SUFIJO_DE_NIVEL = /\s+N\d{1,2}$/;

/**
 * `+-300metros` · `9' +-1000metros` · `2'30` · `30"` — la NOTACIÓN CRUDA del
 * peldaño metida en la columna del nombre. Son 26 bloques.
 *
 * Tampoco es un título: es la misma cifra que la fila de la escalera ya pinta,
 * y encima sin su contexto. Se detecta por descarte — si al quitar dígitos,
 * signos, comillas y las palabras de unidad no queda ninguna palabra, ahí no
 * había nada que leer.
 */
const PALABRAS_DE_UNIDAD =
  /\b(metros?|m|km|kms|min|mins|minutos?|seg|segundos?|s|h|x|r|c)\b/gi;

export function esNotacionCruda(nombre: string): boolean {
  const resto = nombre
    // Los dígitos PRIMERO, y no es indiferente: en `300metros` no hay frontera
    // de palabra entre el `0` y la `m`, así que quitando antes las unidades el
    // «metros» se quedaba dentro y el nombre pasaba por título.
    .replace(/[\d+\-.,/'"«»:;()×·]/g, " ")
    .replace(PALABRAS_DE_UNIDAD, " ")
    .trim();
  return resto.length === 0;
}

/**
 * El nombre que se enseña, y si es de verdad suyo.
 *
 * `esReal: false` = no hay nombre; el llamante decide si calla o pone la
 * coordenada en palabras. Nunca se devuelve el código con guiones bajos.
 */
export function nombreParaMostrar(
  nombre: string | null | undefined,
  zona: string,
  codigoObjetivo: string,
): { texto: string | null; esReal: boolean } {
  if (
    nombre &&
    !esNombreAutogenerado(nombre, zona, codigoObjetivo) &&
    !esNotacionCruda(nombre)
  ) {
    const limpio = nombre.replace(SUFIJO_DE_NIVEL, "").trim();
    return { texto: limpio || nombre, esReal: true };
  }
  return { texto: null, esReal: false };
}

/* -------------------------------------------------------------------------- */
/* CUANDO NO HAY NOMBRE: decir lo que el bloque ES, no su número de fila       */
/* -------------------------------------------------------------------------- */

/**
 * `Bloque #3` es el identificador interno colado en el sitio del título. Lo que
 * sigue compone, en su lugar, una frase con lo que el bloque ES — con los mismos
 * datos que la ficha ya tiene delante y en el registro telegráfico de sus
 * propios nombres de familia buenos (`Carrera recuperación`,
 * `Ciclismo rodaje aeróbico`, `Natación largo continuo`).
 *
 * Nada de esto se escribe en la base: es una lectura. Los títulos DE VERDAD, los
 * que él escribiría uno a uno, están propuestos en
 * `scripts/eval/_titulos-propuestos.md` y esperan su visto bueno; hasta
 * entonces, una frase derivada de sus propios datos es mejor que un número de
 * fila, y mucho mejor que un nombre inventado.
 */

/** `40"` · `5'` · `1'20"` — la misma forma que la escalera de peldaños. */
function medidaDeTiempo(segundos: number): string {
  if (segundos < 60) return `${segundos}"`;
  const min = Math.floor(segundos / 60);
  const resto = segundos % 60;
  return resto === 0 ? `${min}'` : `${min}'${resto}"`;
}

/** Los pasos que el atleta HACE, expandidos por las repeticiones de sus padres. */
function recorrerEsfuerzos(
  steps: Step[],
  multiplicador: number,
  fn: (paso: Step, multiplicador: number) => void,
): void {
  for (const paso of steps) {
    if (paso.type === "repeat") {
      if (paso.children) {
        recorrerEsfuerzos(paso.children, multiplicador * (paso.reps ?? 1), fn);
      }
      continue;
    }
    fn(paso, multiplicador);
  }
}

/**
 * EL RASGO DE LA SERIE PRINCIPAL, en su vocabulario: `continuo`,
 * `series de 400`, `series de 5'`, `escalera 100-200-50`, `rampa`.
 *
 * Solo mira los ESFUERZOS (`interval`): los descansos no dan forma a la serie —
 * `22x400Z3 r=15"Z1` es «series de 400», no «escalera 400-15"».
 *
 * Devuelve `null` en cuanto la forma no se puede afirmar entera: sin estructura
 * válida, sin ningún esfuerzo, o mezclando esfuerzos medidos en metros con
 * esfuerzos medidos en tiempo. Es la misma regla que la escalera aplica a sus
 * columnas — **un dato parcial servido como si fuera el dato es peor que un
 * hueco**—, y aquí el hueco tiene salida: el título cae al objetivo.
 */
export function rasgoDeLaSeriePrincipal(structure: unknown): string | null {
  if (!isValidStructure(structure)) return null;

  const medidas: string[] = [];
  let repeticiones = 0;
  let porMetros = 0;
  let porTiempo = 0;
  let rampas = 0;
  let sinMedir = 0;

  recorrerEsfuerzos((structure as WorkoutStructure).steps, 1, (paso, mult) => {
    if (paso.type === "ramp") {
      rampas += mult;
      return;
    }
    if (paso.type !== "interval") return;
    if (paso.distance_m !== undefined) {
      porMetros++;
      medidas.push(String(paso.distance_m));
    } else if (paso.duration_s !== undefined) {
      porTiempo++;
      medidas.push(medidaDeTiempo(paso.duration_s));
    } else {
      sinMedir++;
      return;
    }
    repeticiones += mult;
  });

  // Una rampa pura («10' Z1 · 3' Z2 · 2' Z3» de bici) es su propia forma.
  if (medidas.length === 0) return rampas > 0 ? "rampa" : null;
  // Un esfuerzo sin medir deja la forma a medias: no se afirma.
  if (sinMedir > 0) return null;
  // Metros y tiempo mezclados no componen una escalera legible.
  if (porMetros > 0 && porTiempo > 0) return null;

  const distintas = [...new Set(medidas)];
  if (distintas.length === 1) {
    return repeticiones <= 1 ? "continuo" : `series de ${distintas[0]}`;
  }
  // «Escalera» es su palabra (`Escalera 50-200-100 al 95%`). Con más de tres
  // peldaños distintos el listado deja de leerse y se dice solo la forma.
  if (distintas.length <= 3) return `escalera ${distintas.join("-")}`;
  return "escalera";
}

/**
 * EL RASGO DE UNA ESCALERA ENTERA — o nada.
 *
 * Un bloque no es un peldaño: son diez. En el bloque 3 el primero es
 * `22x400Z3 r=15"Z1 +200Z3` y el décimo es `9000Z3`, así que titularlo
 * «continuo» (que es lo que dice la serie principal guardada del bloque) sería
 * describir una fila y llamarlo el entreno.
 *
 * Es la MISMA regla que la escalera aplica a sus columnas: un rasgo que cambia
 * de fila a fila no es un hecho sobre el bloque. Si los peldaños no coinciden,
 * el título se queda sin rasgo y lo dice callándose — nunca eligiendo uno.
 */
export function rasgoDeLaEscalera(estructuras: readonly unknown[]): string | null {
  if (estructuras.length === 0) return null;
  const rasgos = estructuras.map(rasgoDeLaSeriePrincipal);
  const primero = rasgos[0];
  if (primero == null) return null;
  return rasgos.every((r) => r === primero) ? primero : null;
}

/**
 * Objetivos que NO añaden nada dicho en voz alta. `Genérico` es el relleno del
 * catálogo: «Carrera en Z2 para genérico» es peor que «Carrera en Z2».
 */
const OBJETIVOS_SIN_CONTENIDO = new Set(["generico", "genérico"]);

export interface CoordenadaDelBloque {
  /** `Carrera` — `disciplines.name`, ya en castellano. */
  disciplinaNombre: string | null;
  /** `Z3`. */
  zona: string | null;
  /** `Activar y recuperar` — `objectives.name`. NUNCA el código con guion bajo. */
  objetivoNombre: string | null;
  /** Lo que devuelve `rasgoDeLaSeriePrincipal`. */
  rasgo: string | null;
}

/**
 * El título compuesto: `Carrera series de 400 en Z3 para activar y recuperar`.
 *
 * Se construye como una FRASE, no como una coordenada con puntos medios: la
 * ficha ya pinta disciplina, zona, nivel y objetivo en insignias justo debajo,
 * así que repetirlos separados por `·` sería decir dos veces lo mismo y encima
 * peor. Cada trozo que falta se cae solo y la frase sigue siendo cierta:
 *
 *   Carrera series de 400 en Z3 para activar y recuperar
 *   Natación continuo en Z1                  (objetivo de relleno: se calla)
 *   Ciclismo en Z5 para mantenimiento        (sin estructura legible)
 *   Carrera                                  (solo consta la disciplina)
 *   null                                     (no consta nada: el llamante decide)
 */
export function tituloDeCoordenada({
  disciplinaNombre,
  zona,
  objetivoNombre,
  rasgo,
}: CoordenadaDelBloque): string | null {
  const disciplina = disciplinaNombre?.trim() || null;
  const z = zona?.trim() || null;
  const objetivoLimpio = objetivoNombre?.trim() || null;
  const objetivo =
    objetivoLimpio && !OBJETIVOS_SIN_CONTENIDO.has(objetivoLimpio.toLowerCase())
      ? objetivoLimpio.toLowerCase()
      : null;

  const trozos: string[] = [];
  if (disciplina) trozos.push(disciplina);
  if (rasgo) trozos.push(rasgo);
  if (z) trozos.push(`en ${z}`);
  if (objetivo) trozos.push(`para ${objetivo}`);

  if (trozos.length === 0) return null;
  const frase = trozos.join(" ");
  // Sin disciplina el primer trozo llega en minúscula («series de 400 en Z3»):
  // un titular empieza en mayúscula.
  return frase.charAt(0).toUpperCase() + frase.slice(1);
}
