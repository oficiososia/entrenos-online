/**
 * LOS HUECOS QUE LA SIEMBRA DEJÓ CON PINTA DE ENTRENO.
 *
 * La siembra escribió celdas vacías como `«<volumen de zona>m continuo <zona>»`,
 * y en pantalla eso se lee como una prescripción sin serlo. Importa por dos
 * motivos: van marcadas `source: 'coach'`, así que cuentan como cobertura (la
 * celda decía «10/10 niveles» con siete vacíos), y **1.900 m continuos en Z4 no
 * se pueden nadar** — publicado al reloj sale un entreno imposible.
 *
 * Se detecta por la FORMA porque la marca no existe en la base.
 *
 * ── LA ZONA MANDA, y esto se corrigió el mismo día que se escribió ──────────
 * La primera versión marcaba las 44 filas con esta forma. Una auditoría lo
 * desmintió midiendo: son DOS poblaciones distintas.
 *
 *   · **Z1 (20 filas) y Z2 (10)**: `1500m continuo Z1`, `2000m continuo Z2`.
 *     Eso es un nado continuo suave — una prescripción normal y perfectamente
 *     nadable. NO son huecos, y marcarlos era acusar a entrenos buenos.
 *   · **Z4 (14 filas)**: `1900m continuo Z4`. Media hora larga a ritmo de
 *     umbral sin parar. Eso no lo escribe nadie: es el hueco.
 *
 * El corte no se inventa aquí: es `ZONA_MAXIMA_DE_RODAJE` (Z2), la frontera
 * medida de su histórico que ya separa lo que va suave de lo que es esfuerzo.
 * De Z3 en adelante, un continuo del volumen entero de la zona no es un
 * entreno.
 *
 * Fue el mismo error de lente que con la palabra «peldaño»: una cifra grande
 * (44) sobre una población sin separar. La lección está en
 * `feedback_peldano_es_su_palabra`.
 */

import { ZONA_MAXIMA_DE_RODAJE } from "@/lib/library/warmup-checks";

/** Un continuo a secas: `1900m continuo Z4`, `1900 m continuo Z4`, `1900m continuo z4`. */
const CONTINUO_PELADO = /^(\d{2,5})\s*m?\s+continuo\s+(z(\d))$/i;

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
  if (m[2]!.toUpperCase() !== zona.trim().toUpperCase()) return false;
  // Un continuo suave ES un entreno. Solo de Z3 en adelante deja de serlo.
  return Number(m[3]) > ZONA_MAXIMA_DE_RODAJE;
}

/** Lo que se le enseña al entrenador en lugar del falso entreno. */
export const ETIQUETA_HUECO = "sin rellenar";

/**
 * La explicación. De dónde salió la cifra es cosa del sistema, no suya: lo
 * único que cambia lo que él hace es que aquí falta un entreno y lo puede
 * escribir.
 */
export const EXPLICACION_HUECO = "Aquí no hay entreno todavía. Pincha para escribirlo.";
