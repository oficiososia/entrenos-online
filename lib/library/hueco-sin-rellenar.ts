/**
 * LOS HUECOS QUE LA SIEMBRA DEJÓ CON PINTA DE ENTRENO.
 *
 * El 2026-08-08 se sembraron celdas con esta forma: se cogía el volumen de zona
 * del nivel y se escribía como descripción `«<volumen>m continuo <zona>»`. En
 * pantalla eso se lee como una prescripción —`1900m continuo Z4`— y no lo es:
 * es el hueco con su cifra dentro, esperando a que el entrenador lo rellene.
 *
 * Él lo confirmó el 2026-08-17 al verlo: *«son huecos que le faltan al
 * entrenador por rellenar»*.
 *
 * ── Por qué esto importa más que un detalle de texto ────────────────────────
 * Los 44 peldaños que tienen esta forma están marcados `source: 'coach'`, o
 * sea que la app afirma que los escribió él. Con eso, ni el mapa del catálogo
 * ni la celda pueden distinguir «esto es suyo» de «esto está por hacer», y el
 * hueco se cuenta como cobertura: la celda dice «10/10 niveles con contenido»
 * cuando siete de los diez están vacíos.
 *
 * Y no es solo contable: **1.900 m continuos en Z4 no se pueden nadar**. Si
 * alguien lo publica al reloj, sale un entreno imposible.
 *
 * ── Por qué se detecta por la FORMA y no por una marca en la base ───────────
 * Porque la marca no existe: la siembra no dejó ninguna columna que lo diga.
 * Reconocerlo por su forma es lo único disponible hoy sin migrar datos, y es
 * fiable porque la coincidencia tiene que ser triple —la cifra del texto ES el
 * volumen de zona del nivel, la zona coincide, y no hay nada más escrito—. Un
 * continuo que él escriba de verdad con OTRO volumen no se marca, y uno suyo
 * que coincida por casualidad llevaría además su propio matiz (material,
 * estilo, sensación), que aquí rompe la coincidencia exacta.
 */

/** Un continuo a secas: `1900m continuo Z4`, `1900 m continuo Z4`, `1900m continuo z4`. */
const CONTINUO_PELADO = /^(\d{2,5})\s*m?\s+continuo\s+(z\d)$/i;

/**
 * ¿Este texto es un hueco de la siembra, no un entreno?
 *
 * Devuelve `false` en cuanto falta cualquiera de las tres coincidencias: sin
 * volumen de zona con el que comparar no se acusa a nadie — un texto sin
 * referencia es un texto, no un hueco.
 */
export function esHuecoSinRellenar(
  texto: string | null | undefined,
  volumenDeZona: number | null | undefined,
  zona: string | null | undefined,
): boolean {
  if (!texto || !volumenDeZona || !zona) return false;
  const m = CONTINUO_PELADO.exec(texto.trim());
  if (!m) return false;
  if (Number(m[1]) !== volumenDeZona) return false;
  return m[2]!.toUpperCase() === zona.trim().toUpperCase();
}

/** Lo que se le enseña al entrenador en lugar del falso entreno. */
export const ETIQUETA_HUECO = "sin rellenar";

/** La explicación, una sola vez y en su idioma. */
export const EXPLICACION_HUECO =
  "Aquí no hay entreno todavía: lo que ves es el volumen que le toca a este nivel, escrito como si fuera " +
  "un continuo. Lo puso la siembra del catálogo, no tú. Pincha para escribir el tuyo.";
