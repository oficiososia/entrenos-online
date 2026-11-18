// ESPEJO de entrenos-atleta/lib/actividades/traza.ts — idéntico. Un arreglo aquí debe llevarse allí (y al revés).
/**
 * LA TRAZA de una actividad para pintar el mapa: los puntos GPS de la serie,
 * SIMPLIFICADOS (Douglas-Peucker: se quitan los que no cambian el dibujo) hasta
 * un tope, y codificados como polilínea (el formato de Google, precisión 5,
 * ~1 m: unos 3 KB para 500 puntos). Es lo que se guarda del .FIT de
 * TrainingPeaks (la serie entera no sale del navegador) y lo que el detalle
 * dibuja con las teselas de OpenStreetMap.
 *
 * Puro. ES EL MISMO FICHERO EN LAS DOS APPS.
 */
import type { SerieActividad } from "./serie";

export type Punto = readonly [lat: number, lng: number];

/** Tope de puntos de la traza guardada: de sobra para un mapa de 400 px. */
export const PUNTOS_MAXIMOS_TRAZA = 500;

const RADIO_TIERRA_M = 6_371_000;
const rad = (g: number) => (g * Math.PI) / 180;

/** Distancia (m) entre dos puntos sobre la esfera (haversine). */
export function distanciaM(a: Punto, b: Punto): number {
  const dLat = rad(b[0] - a[0]);
  const dLng = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * RADIO_TIERRA_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** ¿Es una posición de verdad? (el 0,0 es lo que pone un reloj sin señal). */
export function esPosicion(lat: number | null | undefined, lng: number | null | undefined): boolean {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180 &&
    !(Math.abs(lat) < 1e-6 && Math.abs(lng) < 1e-6)
  );
}

/** Los puntos GPS válidos de la serie, en orden (sin repetir el mismo seguido). */
export function puntosDeLaSerie(serie: SerieActividad | null): Punto[] {
  if (!serie?.lat || !serie.lng) return [];
  const out: Punto[] = [];
  for (let i = 0; i < serie.t.length; i++) {
    const la = serie.lat[i];
    const ln = serie.lng[i];
    if (!esPosicion(la, ln)) continue;
    const p: Punto = [la as number, ln as number];
    const prev = out[out.length - 1];
    if (prev && prev[0] === p[0] && prev[1] === p[1]) continue;
    out.push(p);
  }
  return out;
}

/** Distancia (m) de `p` al segmento `a`–`b`, en una proyección plana local (equirectangular). */
function distanciaAlSegmento(p: Punto, a: Punto, b: Punto): number {
  const k = Math.cos(rad((a[0] + b[0]) / 2));
  const x = (q: Punto) => rad(q[1]) * k * RADIO_TIERRA_M;
  const y = (q: Punto) => rad(q[0]) * RADIO_TIERRA_M;
  const [px, py, ax, ay, bx, by] = [x(p), y(p), x(a), y(a), x(b), y(b)];
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const u = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  return Math.hypot(px - (ax + u * dx), py - (ay + u * dy));
}

/**
 * Douglas-Peucker (iterativo): los ÍNDICES de los puntos que se quedan, los que se apartan más de
 * `toleranciaM` de la recta (el primero y el último, siempre). Los índices son los que necesita la
 * traza resumida (`traza-resumida.ts`), que guarda más cosas que la posición en cada vértice.
 */
export function indicesSimplificados(puntos: readonly Punto[], toleranciaM: number): number[] {
  if (puntos.length <= 2) return puntos.map((_, k) => k);
  const guardar = new Uint8Array(puntos.length);
  guardar[0] = 1;
  guardar[puntos.length - 1] = 1;
  const pila: Array<[number, number]> = [[0, puntos.length - 1]];
  while (pila.length > 0) {
    const [i, j] = pila.pop()!;
    let peor = -1;
    let dmax = 0;
    for (let k = i + 1; k < j; k++) {
      const d = distanciaAlSegmento(puntos[k], puntos[i], puntos[j]);
      if (d > dmax) {
        dmax = d;
        peor = k;
      }
    }
    if (peor >= 0 && dmax > toleranciaM) {
      guardar[peor] = 1;
      pila.push([i, peor], [peor, j]);
    }
  }
  const out: number[] = [];
  for (let k = 0; k < puntos.length; k++) if (guardar[k] === 1) out.push(k);
  return out;
}

/** Douglas-Peucker: los puntos que se apartan más de `toleranciaM` de la recta. */
export function simplificar(puntos: readonly Punto[], toleranciaM: number): Punto[] {
  if (puntos.length <= 2) return [...puntos];
  return indicesSimplificados(puntos, toleranciaM).map((k) => puntos[k]);
}

/** Simplifica subiendo la tolerancia (desde 2 m) hasta que quepa en `maximo` puntos. */
export function simplificarHasta(puntos: readonly Punto[], maximo = PUNTOS_MAXIMOS_TRAZA): Punto[] {
  let tol = 2;
  let out = simplificar(puntos, tol);
  while (out.length > maximo && tol < 5000) {
    tol *= 1.5;
    out = simplificar(puntos, tol);
  }
  return out;
}

/** Puntos → polilínea codificada (algoritmo de Google, precisión 5). */
export function codificarPolilinea(puntos: readonly Punto[]): string {
  let out = "";
  let pLat = 0;
  let pLng = 0;
  const cod = (v: number) => {
    let n = v < 0 ? ~(v << 1) : v << 1;
    let s = "";
    while (n >= 0x20) {
      s += String.fromCharCode((0x20 | (n & 0x1f)) + 63);
      n >>= 5;
    }
    return s + String.fromCharCode(n + 63);
  };
  for (const [lat, lng] of puntos) {
    const la = Math.round(lat * 1e5);
    const ln = Math.round(lng * 1e5);
    out += cod(la - pLat) + cod(ln - pLng);
    pLat = la;
    pLng = ln;
  }
  return out;
}

/** Polilínea codificada → puntos. Una cadena rota devuelve los puntos que se pudieron leer. */
export function decodificarPolilinea(texto: string): Punto[] {
  const out: Punto[] = [];
  let i = 0;
  let lat = 0;
  let lng = 0;
  const leer = (): number | null => {
    let r = 0;
    let s = 0;
    let b: number;
    do {
      if (i >= texto.length) return null;
      b = texto.charCodeAt(i++) - 63;
      r |= (b & 0x1f) << s;
      s += 5;
    } while (b >= 0x20);
    return r & 1 ? ~(r >> 1) : r >> 1;
  };
  while (i < texto.length) {
    const dLat = leer();
    const dLng = leer();
    if (dLat == null || dLng == null) break;
    lat += dLat;
    lng += dLng;
    out.push([lat / 1e5, lng / 1e5]);
  }
  return out;
}

/** La traza de la serie, simplificada y codificada; `null` si no tiene GPS (rodillo, piscina). */
export function trazaDeLaSerie(serie: SerieActividad | null, maximo = PUNTOS_MAXIMOS_TRAZA): string | null {
  const puntos = puntosDeLaSerie(serie);
  if (puntos.length < 2) return null;
  // Un GPS «quieto» (rodillo con el reloj en GPS) no es un recorrido.
  let lejos = 0;
  for (const p of puntos) lejos = Math.max(lejos, distanciaM(puntos[0], p));
  if (lejos < 50) return null;
  return codificarPolilinea(simplificarHasta(puntos, maximo));
}
