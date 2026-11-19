/**
 * LAS MEDIDAS DE UN TROZO DE UNA ACTIVIDAD, sacadas de su traza resumida
 * (`lib/actividades/traza-resumida.ts`): cada canal de la traza es un
 * ACUMULADO en cada vértice, así que el tiempo, la potencia, el pulso y la
 * cadencia de cualquier trozo salen de dos restas, sin volver a la serie.
 *
 *   · `instanteEnLaTraza`: lo acumulado en un punto de un lado de la traza
 *     (entre el vértice `i` y el siguiente), interpolado;
 *   · `instanteALaDistancia`: lo mismo, dando la distancia recorrida;
 *   · `medidasDelTrozo`: de dos instantes, las medias del trozo.
 *
 * Las fórmulas son las de la cabecera de la traza: potencia = Δtrabajo / Δmov;
 * NP = 10·(Δnp4 / Δmov)^¼; pulso = 60·Δlatidos / Δmov; cadencia = 60·Δciclos /
 * Δmov. El divisor es el tiempo GRABANDO (`mov_s`), no el reloj de pared: una
 * parada dentro del trozo no baja la media.
 *
 * Lo usan el detector de pasos (`detectar.ts`) y la pantalla de crear un
 * segmento de Nexo (el tiempo de ese día del trozo elegido).
 *
 * PURO, con su test al lado. ES EL MISMO FICHERO EN LAS DOS APPS.
 */
import type { TrazaResumida } from "@/lib/actividades/traza-resumida";

/** Por debajo de esta duración la potencia normalizada no significa nada y se deja vacía. */
export const NP_MINIMO_S = 60;

/** Lo acumulado en un punto de la traza. Los canales que la actividad no trae, `null`. */
export interface InstanteEnLaTraza {
  /** Reloj de pared desde el inicio (s). */
  t_s: number;
  d_m: number;
  /** Segundos grabando. */
  mov_s: number;
  trabajo_j: number | null;
  np4: number | null;
  latidos: number | null;
  ciclos: number | null;
}

const entre = (v: readonly number[] | undefined, i: number, j: number, f: number): number | null =>
  v ? v[i] + (v[j] - v[i]) * f : null;

/** Lo acumulado a la fracción `f` (0-1) del lado que va del vértice `i` al siguiente. */
export function instanteEnLaTraza(traza: TrazaResumida, i: number, f: number): InstanteEnLaTraza {
  const n = traza.t_s.length;
  const a = Math.max(0, Math.min(n - 1, i));
  const b = Math.min(n - 1, a + 1);
  const u = Math.max(0, Math.min(1, f));
  return {
    t_s: entre(traza.t_s, a, b, u)!,
    d_m: entre(traza.d_m, a, b, u)!,
    mov_s: entre(traza.mov_s, a, b, u)!,
    trabajo_j: entre(traza.trabajo_j, a, b, u),
    np4: entre(traza.np4, a, b, u),
    latidos: entre(traza.latidos, a, b, u),
    ciclos: entre(traza.ciclos, a, b, u),
  };
}

/**
 * Lo acumulado al llevar `d` metros. Donde la distancia se queda quieta (una
 * parada), `lado` dice qué instante: `"sale"`, el último (cuando arranca de
 * ahí: el principio de un trozo); `"llega"`, el primero (el final de un trozo).
 * Así una parada en un extremo queda fuera del trozo.
 */
export function instanteALaDistancia(traza: TrazaResumida, d: number, lado: "sale" | "llega"): InstanteEnLaTraza {
  const dm = traza.d_m;
  const n = dm.length;
  if (lado === "sale") {
    // El último vértice con distancia ≤ d.
    let lo = 0;
    let hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (dm[mid] <= d) lo = mid;
      else hi = mid - 1;
    }
    if (lo >= n - 1) return instanteEnLaTraza(traza, n - 1, 0);
    const tramo = dm[lo + 1] - dm[lo];
    return instanteEnLaTraza(traza, lo, tramo > 0 ? (d - dm[lo]) / tramo : 0);
  }
  // El primer vértice con distancia ≥ d.
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (dm[mid] >= d) hi = mid;
    else lo = mid + 1;
  }
  if (lo <= 0) return instanteEnLaTraza(traza, 0, 0);
  const tramo = dm[lo] - dm[lo - 1];
  return instanteEnLaTraza(traza, lo - 1, tramo > 0 ? (d - dm[lo - 1]) / tramo : 1);
}

export interface MedidasDelTrozo {
  /** Reloj de pared entre los dos instantes (con las paradas). */
  duracion_s: number;
  /** Lo que estuvo sin grabar dentro del trozo. */
  pausa_s: number;
  distancia_m: number;
  potencia_w: number | null;
  /** Solo si el trozo dura al menos `NP_MINIMO_S`. */
  np_w: number | null;
  fc_media: number | null;
  cadencia: number | null;
  velocidad_ms: number;
}

const r1 = (x: number) => Math.round(x * 10) / 10;

/** Las medias del trozo entre dos instantes; `null` si no dura nada o no avanza. */
export function medidasDelTrozo(a: InstanteEnLaTraza, b: InstanteEnLaTraza): MedidasDelTrozo | null {
  const duracion = b.t_s - a.t_s;
  const distancia = b.d_m - a.d_m;
  if (!(duracion > 0) || !(distancia > 0)) return null;
  const mov = b.mov_s - a.mov_s;
  const media = (x: number | null, y: number | null, k: number): number | null =>
    x != null && y != null && mov > 0 && y - x > 0 ? r1(((y - x) / mov) * k) : null;
  const np =
    a.np4 != null && b.np4 != null && mov > 0 && duracion >= NP_MINIMO_S && b.np4 - a.np4 > 0
      ? r1(10 * ((b.np4 - a.np4) / mov) ** 0.25)
      : null;
  return {
    duracion_s: r1(duracion),
    pausa_s: r1(Math.max(0, duracion - mov)),
    distancia_m: r1(distancia),
    potencia_w: media(a.trabajo_j, b.trabajo_j, 1),
    np_w: np,
    fc_media: media(a.latidos, b.latidos, 60),
    cadencia: media(a.ciclos, b.ciclos, 60),
    velocidad_ms: Math.round((distancia / duracion) * 1000) / 1000,
  };
}

/** La velocidad de ascenso (m/h) de subir `subidaM` en `duracionS`. */
export function vamDe(subidaM: number, duracionS: number): number | null {
  return subidaM > 0 && duracionS > 0 ? Math.round((subidaM / duracionS) * 3600) : null;
}
