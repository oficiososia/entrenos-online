/**
 * EL PERFIL SOBRE EL QUE SE MARCA Y SE MIRA UN SEGMENTO: el dibujo de la
 * altitud contra la distancia y la VENTANA del perfil que se enseña mientras
 * se colocan los dos tiradores de «Crear segmento» (Nexo,
 * `components/segmentos/`).
 *
 *   · `trazoDelPerfil`: el trazo SVG (línea y área) de la altitud entre dos
 *     distancias, con los bordes interpolados;
 *   · `ajustar`: una distancia al paso de 10 m y dentro del recorrido;
 *   · `ventanaTrasSoltar`: al soltar un tirador, si el trozo ocupa menos de
 *     `ZOOM.ocupaPoco` de la ventana, el perfil se acerca hasta que ocupe
 *     `ZOOM.ocupaTras` (en una salida de 100 km un píxel son ~290 m: sin esto
 *     no se marca una cuesta de 500 m); y si el trozo se sale, la ventana lo
 *     sigue;
 *   · `acercar` / `alejar`: los botones − y +.
 *
 * PURO, con su test al lado. ES EL MISMO FICHERO EN LAS DOS APPS (en la del
 * entrenador, `components/segmentos/crear-segmento.tsx`).
 */

/** A cuántos metros se ajusta un extremo (un toque de ‹ ›) y cuánto salta al mantener. */
export const PASO_M = 10;
export const PASO_LARGO_M = 100;

/** El zoom del perfil. Valores nuestros. */
export const ZOOM = {
  /** Por debajo de esta parte de la ventana, al soltar se acerca solo… */
  ocupaPoco: 0.2,
  /** …hasta que el trozo ocupe esta. */
  ocupaTras: 0.5,
  /** La ventana más estrecha (m). */
  minimoM: 400,
} as const;

/** `[desde, hasta]` en metros. */
export type Tramo = readonly [desde: number, hasta: number];

export const ajustar = (d: number, total: number, paso = PASO_M): number => Math.max(0, Math.min(total, Math.round(d / paso) * paso));

/** La ventana de ancho `ancho` centrada en `centro`, dentro de `[0, total]`. */
function ventanaEn(centro: number, ancho: number, total: number): Tramo {
  const a = Math.min(total, Math.max(Math.min(ZOOM.minimoM, total), ancho));
  const desde = Math.max(0, Math.min(total - a, centro - a / 2));
  return [desde, desde + a];
}

export function ventanaTrasSoltar(ventana: Tramo, trozo: Tramo, total: number): Tramo {
  const ancho = ventana[1] - ventana[0];
  const largo = Math.max(trozo[1] - trozo[0], 1);
  const centro = (trozo[0] + trozo[1]) / 2;
  if (largo < ancho * ZOOM.ocupaPoco) return ventanaEn(centro, largo / ZOOM.ocupaTras, total);
  // El trozo entero a la vista, con un poco de aire.
  const aire = ancho * 0.04;
  if (trozo[0] < ventana[0] + aire || trozo[1] > ventana[1] - aire) {
    return ventanaEn(centro, Math.max(ancho, largo / 0.9), total);
  }
  return ventana;
}

/** Acerca el perfil a la mitad de ancho, sobre el trozo. */
export function acercar(ventana: Tramo, trozo: Tramo, total: number): Tramo {
  return ventanaEn((trozo[0] + trozo[1]) / 2, (ventana[1] - ventana[0]) / 2, total);
}

/** Aleja el perfil al doble de ancho (como mucho, el recorrido entero). */
export function alejar(ventana: Tramo, trozo: Tramo, total: number): Tramo {
  return ventanaEn((trozo[0] + trozo[1]) / 2, (ventana[1] - ventana[0]) * 2, total);
}

export const estaEntero = (ventana: Tramo, total: number): boolean => ventana[0] <= 0 && ventana[1] >= total;
export const estaAlMinimo = (ventana: Tramo, total: number): boolean => ventana[1] - ventana[0] <= Math.min(ZOOM.minimoM, total) + 1;

export interface TrazoDelPerfil {
  /** El trazo de la altitud (`M…L…`), en un lienzo de `ancho` × `alto`. */
  linea: string;
  /** El mismo, cerrado por abajo. */
  area: string;
  min: number;
  max: number;
}

/**
 * El trazo de la altitud entre `ventana[0]` y `ventana[1]`. `d` y `alt` van a
 * la par y `d` no baja. `null` si no hay dos puntos que pintar.
 */
export function trazoDelPerfil(d: readonly number[], alt: readonly number[], ventana: Tramo, ancho: number, alto: number): TrazoDelPerfil | null {
  const n = Math.min(d.length, alt.length);
  const [v0, v1] = ventana;
  if (n < 2 || !(v1 > v0)) return null;
  const en = (x: number): number => {
    // La altitud a la distancia `x`, interpolada.
    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (d[mid] <= x) lo = mid;
      else hi = mid;
    }
    const tramo = d[hi] - d[lo];
    return tramo > 0 ? alt[lo] + ((alt[hi] - alt[lo]) * Math.max(0, Math.min(1, (x - d[lo]) / tramo))) : alt[lo];
  };
  const puntos: Array<[number, number]> = [[v0, en(v0)]];
  for (let i = 0; i < n; i++) if (d[i] > v0 && d[i] < v1) puntos.push([d[i], alt[i]]);
  puntos.push([v1, en(v1)]);
  let min = Infinity;
  let max = -Infinity;
  for (const [, a] of puntos) {
    if (a < min) min = a;
    if (a > max) max = a;
  }
  // Como el perfil de una actividad: al menos 10 m de alto y un 10 % de aire arriba y abajo.
  const rango = Math.max(10, max - min);
  const base = min - rango * 0.1;
  const x = (m: number) => ((m - v0) / (v1 - v0)) * ancho;
  const y = (a: number) => alto - ((a - base) / (rango * 1.2)) * alto;
  const linea = puntos.map(([m, a], i) => `${i ? "L" : "M"}${x(m).toFixed(1)},${y(a).toFixed(1)}`).join("");
  return { linea, area: `${linea}L${ancho},${alto}L0,${alto}Z`, min: Math.round(min), max: Math.round(max) };
}

/** La distancia acumulada (m) de una línea de puntos `[lat, lon]` y su altitud: el perfil de un segmento guardado. */
export function distanciasDe(puntos: ReadonlyArray<readonly [number, number]>, distancia: (a: readonly [number, number], b: readonly [number, number]) => number): number[] {
  const d = [0];
  for (let i = 1; i < puntos.length; i++) d.push(d[i - 1] + distancia(puntos[i - 1], puntos[i]));
  return d;
}
