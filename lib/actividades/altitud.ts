// ESPEJO de entrenos-atleta/lib/actividades/altitud.ts — idéntico. Un arreglo aquí debe llevarse allí (y al revés).
/**
 * EL PERFIL DE ALTITUD de una actividad y su desnivel positivo y negativo.
 *
 * La altitud del reloj (barométrica o, peor, de GPS) tiembla metro arriba,
 * metro abajo: sumar cada subida de la serie cruda infla el desnivel un 20-50 %
 * en llano. Así que:
 *
 *   1. se lleva a la DISTANCIA en tramos fijos de `PASO_M` (la media de lo que
 *      cae en cada tramo; los vacíos se interpolan),
 *   2. se suaviza con una media móvil de `VENTANA_M`,
 *   3. y el desnivel cuenta solo los cambios que superan `UMBRAL_M` desde el
 *      último extremo (histéresis): una ondulación de 1 m no es una subida.
 *
 * El perfil que se guarda y se pinta son `PUNTOS_MAXIMOS_PERFIL` puntos
 * `[metros, altitud]` como mucho. Sin distancia (rodillo) no hay perfil.
 *
 * Puro. ES EL MISMO FICHERO EN LAS DOS APPS.
 */
import type { SerieActividad } from "./serie";

export const PASO_M = 10;
export const VENTANA_M = 100;
export const UMBRAL_M = 3;
export const PUNTOS_MAXIMOS_PERFIL = 200;

export interface PerfilDeAltitud {
  /** Desnivel positivo y negativo (m, enteros). */
  subida_m: number;
  bajada_m: number;
  min_m: number;
  max_m: number;
  /** `[distancia (m), altitud (m)]`, en orden de distancia. */
  puntos: Array<[number, number]>;
}

/** Altitud por tramos de `PASO_M` metros de la distancia; `null` donde no cayó ninguna muestra. */
function porTramos(serie: SerieActividad): Array<number | null> | null {
  const { distancia, altitud } = serie;
  if (!distancia || !altitud) return null;
  const total = distancia[distancia.length - 1];
  if (!(total > PASO_M * 2)) return null;
  const n = Math.ceil(total / PASO_M) + 1;
  const suma = new Float64Array(n);
  const cuenta = new Uint32Array(n);
  for (let i = 0; i < distancia.length; i++) {
    const a = altitud[i];
    if (a == null || a < -500 || a > 9000) continue;
    const k = Math.round(distancia[i] / PASO_M);
    suma[k] += a;
    cuenta[k]++;
  }
  const out: Array<number | null> = [];
  for (let k = 0; k < n; k++) out.push(cuenta[k] > 0 ? suma[k] / cuenta[k] : null);
  return out.some((x) => x != null) ? out : null;
}

/** Rellena los huecos interpolando entre los vecinos con dato (y alarga los extremos). */
function interpolar(v: Array<number | null>): number[] {
  const out = new Array<number>(v.length);
  let prev = -1;
  for (let k = 0; k < v.length; k++) {
    if (v[k] == null) continue;
    if (prev < 0) for (let j = 0; j < k; j++) out[j] = v[k]!;
    else for (let j = prev + 1; j < k; j++) out[j] = v[prev]! + ((v[k]! - v[prev]!) * (j - prev)) / (k - prev);
    out[k] = v[k]!;
    prev = k;
  }
  for (let j = prev + 1; j < v.length; j++) out[j] = v[prev]!;
  return out;
}

/** Media móvil centrada de `ancho` puntos. */
export function suavizar(v: readonly number[], ancho: number): number[] {
  const r = Math.max(0, Math.floor(ancho / 2));
  const acum = new Float64Array(v.length + 1);
  for (let k = 0; k < v.length; k++) acum[k + 1] = acum[k] + v[k];
  return v.map((_, k) => {
    const a = Math.max(0, k - r);
    const b = Math.min(v.length, k + r + 1);
    return (acum[b] - acum[a]) / (b - a);
  });
}

/** Desnivel positivo y negativo con histéresis: solo cuenta lo que se aleja `umbral` del último extremo. */
export function desnivel(alt: readonly number[], umbral = UMBRAL_M): { subida: number; bajada: number } {
  let subida = 0;
  let bajada = 0;
  if (alt.length === 0) return { subida, bajada };
  let ref = alt[0];
  for (const a of alt) {
    if (a - ref >= umbral) {
      subida += a - ref;
      ref = a;
    } else if (ref - a >= umbral) {
      bajada += ref - a;
      ref = a;
    }
  }
  return { subida, bajada };
}

/** El perfil y el desnivel de la serie; `null` si no tiene distancia y altitud. */
export function perfilDeAltitud(serie: SerieActividad | null, maximo = PUNTOS_MAXIMOS_PERFIL): PerfilDeAltitud | null {
  if (!serie) return null;
  const crudos = porTramos(serie);
  if (!crudos) return null;
  const suave = suavizar(interpolar(crudos), Math.round(VENTANA_M / PASO_M));
  const { subida, bajada } = desnivel(suave);
  const paso = Math.max(1, Math.ceil(suave.length / maximo));
  const puntos: Array<[number, number]> = [];
  for (let k = 0; k < suave.length; k += paso) puntos.push([k * PASO_M, Math.round(suave[k] * 10) / 10]);
  const ultimo = suave.length - 1;
  if (puntos[puntos.length - 1][0] !== ultimo * PASO_M) puntos.push([ultimo * PASO_M, Math.round(suave[ultimo] * 10) / 10]);
  return {
    subida_m: Math.round(subida),
    bajada_m: Math.round(bajada),
    min_m: Math.round(Math.min(...suave)),
    max_m: Math.round(Math.max(...suave)),
    puntos,
  };
}
