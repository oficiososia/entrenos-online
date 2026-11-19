/**
 * LA FORMA QUE SE GUARDA DE UNA RUTA de «Mis rutas» (tabla `athlete_routes`):
 * sus puntos SIMPLIFICADOS hasta `PUNTOS_MAXIMOS_RUTA` y, aparte, su altitud.
 *
 *   · `simplificarRuta`: Douglas-Peucker (se quitan los puntos que no cambian
 *     el dibujo) subiendo la tolerancia hasta que quepa. A diferencia de la
 *     traza de una actividad (`lib/actividades/traza.ts`, solo dibujo), aquí
 *     la ALTITUD cuenta: un punto que se aparta poco en planta pero mucho en
 *     altura (la cima de una carretera recta que sube y baja) se queda, porque
 *     de él sale el horario (`paso-por-la-ruta.ts`). Un metro de altura vale
 *     como `METROS_EN_PLANTA_POR_METRO_DE_ALTURA` en planta.
 *   · `codificarRuta` / `decodificarRuta`: la planta como polilínea de Google
 *     (precisión 5, ~1 m; la misma de `traza.ts`, la que pintará el mapa de la
 *     fase 2) y la altitud como una lista de metros enteros a la par, o `null`
 *     si el GPX no la traía (la polilínea no tiene sitio para ella).
 *   · `remuestrearRuta` y `medidaDeLaRuta`: la ruta cada 25 m y, de ahí, su
 *     largo y su desnivel — el mismo remuestreo y suavizado que usa el horario.
 *
 * Lo llaman la subida de un GPX (en el navegador, antes de mandar nada:
 * `components/rutas/nueva-ruta.tsx`), las actions de «Mis rutas»
 * (`app/(app)/rutas/actions.ts`, que vuelven a medir en el servidor) y la
 * lectura (`lib/rutas/rutas-queries.ts`).
 *
 * También la forma de un SEGMENTO (`lib/segmentos/cortar.ts`, en las dos
 * apps): UN formato para «una línea guardada con altitud». Por eso este
 * fichero no depende del horario ni del GPX: el punto (`PuntoDeRuta`) y el
 * remuestreo (`remuestrearRuta`) viven aquí, y el horario
 * (`paso-por-la-ruta.ts`, solo en Nexo) los toma de aquí.
 *
 * PURO, con su test al lado. ES EL MISMO FICHERO EN LAS DOS APPS.
 */
import { desnivel, suavizar } from "@/lib/actividades/altitud";
import { codificarPolilinea, decodificarPolilinea, distanciaM } from "@/lib/actividades/traza";

/** Un punto de una línea guardada: dónde está y, si se sabe, a qué altura. */
export interface PuntoDeRuta {
  lat: number;
  lon: number;
  /** Altitud (m); `null` si no se conoce en ese punto (un GPX sin `<ele>`). */
  ele: number | null;
}

/** Tope de puntos guardados: una ruta de 200 km queda con uno cada ~100 m, de sobra para el horario y el mapa. */
export const PUNTOS_MAXIMOS_RUTA = 2_000;

/** Un metro de desnivel fuera de la recta pesa como estos metros en planta. Valor nuestro. */
export const METROS_EN_PLANTA_POR_METRO_DE_ALTURA = 10;

/** Por debajo de esto, dos puntos seguidos son el mismo (el GPS quieto en un semáforo). */
const MINIMO_ENTRE_PUNTOS_M = 3;

/** Douglas-Peucker trabaja con como mucho estos puntos por cada uno que se guarda (ver `simplificarRuta`). */
const ACLARADO_POR_PUNTO = 2;

const RADIO_TIERRA_M = 6_371_000;
const rad = (g: number) => (g * Math.PI) / 180;
const pos = (p: PuntoDeRuta) => [p.lat, p.lon] as const;

/** La ruta en metros sobre un plano local (equirectangular en su latitud media) y su distancia acumulada. */
interface Plano {
  x: Float64Array;
  y: Float64Array;
  z: Float64Array;
  conZ: Uint8Array;
  acumulada: Float64Array;
}

function aPlano(puntos: readonly PuntoDeRuta[]): Plano {
  const n = puntos.length;
  const k = Math.cos(rad(puntos.reduce((s, p) => s + p.lat, 0) / n));
  const plano: Plano = {
    x: new Float64Array(n),
    y: new Float64Array(n),
    z: new Float64Array(n),
    conZ: new Uint8Array(n),
    acumulada: new Float64Array(n),
  };
  for (let i = 0; i < n; i++) {
    const p = puntos[i];
    plano.x[i] = rad(p.lon) * k * RADIO_TIERRA_M;
    plano.y[i] = rad(p.lat) * RADIO_TIERRA_M;
    plano.z[i] = p.ele ?? 0;
    plano.conZ[i] = p.ele != null ? 1 : 0;
    if (i > 0) plano.acumulada[i] = plano.acumulada[i - 1] + Math.hypot(plano.x[i] - plano.x[i - 1], plano.y[i] - plano.y[i - 1]);
  }
  return plano;
}

/** Douglas-Peucker (iterativo) sobre planta y altura: los índices que se guardan con `toleranciaM`. */
function simplificar(pl: Plano, toleranciaM: number): Uint8Array {
  const n = pl.x.length;
  const guardar = new Uint8Array(n);
  guardar[0] = 1;
  guardar[n - 1] = 1;
  const { x, y, z, conZ, acumulada } = pl;
  const pila: number[] = [0, n - 1];
  while (pila.length > 0) {
    const j = pila.pop()!;
    const i = pila.pop()!;
    const dx = x[j] - x[i];
    const dy = y[j] - y[i];
    const l2 = dx * dx + dy * dy;
    const tramo = acumulada[j] - acumulada[i];
    const conAltura = conZ[i] === 1 && conZ[j] === 1;
    let peor = -1;
    let dmax = 0;
    for (let k = i + 1; k < j; k++) {
      const u = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((x[k] - x[i]) * dx + (y[k] - y[i]) * dy) / l2));
      let d = Math.hypot(x[k] - (x[i] + u * dx), y[k] - (y[i] + u * dy));
      if (conAltura && conZ[k] === 1) {
        const f = tramo > 0 ? (acumulada[k] - acumulada[i]) / tramo : 0;
        const dz = Math.abs(z[k] - (z[i] + (z[j] - z[i]) * f)) * METROS_EN_PLANTA_POR_METRO_DE_ALTURA;
        if (dz > d) d = dz;
      }
      if (d > dmax) {
        dmax = d;
        peor = k;
      }
    }
    if (peor >= 0 && dmax > toleranciaM) {
      guardar[peor] = 1;
      pila.push(i, peor, peor, j);
    }
  }
  return guardar;
}

const cuantos = (g: Uint8Array) => g.reduce((s, v) => s + v, 0);

/**
 * Los puntos de la ruta en como mucho `maximo`, con la tolerancia más fina que
 * quepa (buscada entre 1 m y 5 km).
 *
 * Antes de Douglas-Peucker se aclara la ruta en planta: fuera los puntos
 * pegados al anterior (el GPS quieto, `MINIMO_ENTRE_PUNTOS_M`) y, en una ruta
 * de muchos puntos, los que caen a menos de `largo / (ACLARADO_POR_PUNTO ·
 * maximo)` del último guardado. Un GPX de 200.000 puntos llega así al
 * algoritmo con unos 4.000, y su peor caso (cuadrático) deja de importar.
 */
export function simplificarRuta(puntos: readonly PuntoDeRuta[], maximo = PUNTOS_MAXIMOS_RUTA): PuntoDeRuta[] {
  let largo = 0;
  for (let i = 1; i < puntos.length; i++) largo += distanciaM(pos(puntos[i - 1]), pos(puntos[i]));
  const minimo = Math.max(MINIMO_ENTRE_PUNTOS_M, largo / (ACLARADO_POR_PUNTO * maximo));
  const limpios: PuntoDeRuta[] = [];
  for (let i = 0; i < puntos.length; i++) {
    const p = puntos[i];
    const ultimo = limpios.at(-1);
    if (ultimo && distanciaM(pos(ultimo), pos(p)) < minimo) {
      // El final de la ruta se queda siempre (en lugar del último guardado).
      if (i === puntos.length - 1 && limpios.length > 1) limpios[limpios.length - 1] = p;
      continue;
    }
    limpios.push(p);
  }
  if (limpios.length < 3) return limpios;
  const plano = aPlano(limpios);
  const con = (g: Uint8Array) => limpios.filter((_, k) => g[k] === 1);
  // Si ya cabe, solo se quita lo que no cambia nada (1 m).
  if (limpios.length <= maximo) return con(simplificar(plano, 1));
  // La tolerancia más fina que cabe: bisección en escala logarítmica.
  let lo = 1;
  let hi = 5_000;
  let mejor = simplificar(plano, hi);
  for (let k = 0; k < 12; k++) {
    const mid = Math.sqrt(lo * hi);
    const g = simplificar(plano, mid);
    if (cuantos(g) <= maximo) {
      mejor = g;
      hi = mid;
    } else lo = mid;
  }
  const out = con(mejor);
  if (out.length <= maximo) return out;
  // No debería pasar con 5 km de tolerancia; si pasa, uno de cada tantos.
  const paso = Math.ceil(out.length / maximo);
  return out.filter((_, i) => i % paso === 0 && i < out.length - paso).concat(out.at(-1)!);
}

export interface RutaCodificada {
  /** La planta: polilínea de Google, precisión 5. */
  polilinea: string;
  /** Altitud de cada punto (m, enteros), a la par de la polilínea; `null` sin altitud. */
  alturas: number[] | null;
}

/**
 * Puntos → lo que se guarda. Con menos de la mitad de los puntos con altitud
 * no se guarda ninguna (el horario la tomaría por llana igual); los huecos se
 * rellenan con la conocida más cercana hacia atrás (o adelante, al principio).
 */
export function codificarRuta(puntos: readonly PuntoDeRuta[]): RutaCodificada {
  const polilinea = codificarPolilinea(puntos.map(pos));
  const conEle = puntos.filter((p) => p.ele != null).length;
  if (conEle === 0 || conEle < puntos.length / 2) return { polilinea, alturas: null };
  let previa = puntos.find((p) => p.ele != null)!.ele!;
  const alturas = puntos.map((p) => {
    if (p.ele != null) previa = p.ele;
    return Math.round(previa);
  });
  return { polilinea, alturas };
}

/** Lo guardado → puntos. Si las alturas no casan con la polilínea (no debería), sin altitud. */
export function decodificarRuta(polilinea: string, alturas: readonly number[] | null): PuntoDeRuta[] {
  const planta = decodificarPolilinea(polilinea);
  const casan = alturas != null && alturas.length === planta.length;
  return planta.map(([lat, lon], i) => ({ lat, lon, ele: casan ? alturas[i] : null }));
}

/**
 * Cada cuántos metros se remuestrea una ruta y con qué ancho (m) se suaviza su
 * altitud: los del horario (`PARAMETROS_PASO_POR_DEFECTO` los toma de aquí),
 * para que el desnivel que se guarda sea el que el horario sube.
 */
export const REMUESTREO_DE_RUTA = { pasoM: 25, suavizadoM: 150 } as const;

export interface MuestraDeRuta {
  /** Metros desde el principio. */
  m: number;
  lat: number;
  lon: number;
  /** Altitud (m), interpolada; 0 si la ruta no la trae (`conAltura` lo dice). */
  ele: number;
}

/** La ruta cada `paso` metros, con la altitud rellena (interpolada) donde falte; `null` si mide menos de cuatro pasos. */
export function remuestrearRuta(puntos: readonly PuntoDeRuta[], paso: number): { muestras: MuestraDeRuta[]; conAltura: boolean } | null {
  const limpios: PuntoDeRuta[] = [];
  for (const p of puntos) {
    const ultimo = limpios.at(-1);
    if (ultimo && ultimo.lat === p.lat && ultimo.lon === p.lon) continue;
    limpios.push(p);
  }
  if (limpios.length < 2) return null;
  const acumulada = [0];
  for (let i = 1; i < limpios.length; i++) {
    acumulada.push(acumulada[i - 1] + distanciaM([limpios[i - 1].lat, limpios[i - 1].lon], [limpios[i].lat, limpios[i].lon]));
  }
  const largo = acumulada.at(-1)!;
  if (largo < paso * 4) return null;

  // Con menos de la mitad de los puntos con altitud, no se fía: llana.
  const conEle = limpios.filter((p) => p.ele != null).length;
  const conAltura = conEle >= limpios.length / 2;
  const eles: number[] = limpios.map((p) => p.ele ?? Number.NaN);
  if (conAltura) {
    // Rellena los huecos con la más cercana conocida (hacia atrás y adelante).
    let previa = eles.find((e) => Number.isFinite(e))!;
    for (let i = 0; i < eles.length; i++) {
      if (Number.isFinite(eles[i])) previa = eles[i];
      else eles[i] = previa;
    }
  }

  const muestras: MuestraDeRuta[] = [];
  let j = 0;
  const n = Math.ceil(largo / paso);
  for (let k = 0; k <= n; k++) {
    const m = Math.min(largo, k * paso);
    while (j < acumulada.length - 2 && acumulada[j + 1] < m) j++;
    const tramo = acumulada[j + 1] - acumulada[j];
    const f = tramo > 0 ? (m - acumulada[j]) / tramo : 0;
    const a = limpios[j];
    const b = limpios[j + 1];
    muestras.push({
      m,
      lat: a.lat + (b.lat - a.lat) * f,
      lon: a.lon + (b.lon - a.lon) * f,
      ele: conAltura ? eles[j] + (eles[j + 1] - eles[j]) * f : 0,
    });
  }
  return { muestras, conAltura };
}

export interface MedidaDeLaRuta {
  largoM: number;
  subidaM: number;
}

/** El largo y el desnivel positivo; `null` si no es una ruta (menos de 100 m). */
export function medidaDeLaRuta(puntos: readonly PuntoDeRuta[]): MedidaDeLaRuta | null {
  const r = remuestrearRuta(puntos, REMUESTREO_DE_RUTA.pasoM);
  if (!r) return null;
  const ancho = Math.max(1, Math.round(REMUESTREO_DE_RUTA.suavizadoM / REMUESTREO_DE_RUTA.pasoM));
  const subida = r.conAltura ? desnivel(suavizar(r.muestras.map((x) => x.ele), ancho)).subida : 0;
  return { largoM: Math.round(r.muestras.at(-1)!.m), subidaM: Math.round(subida) };
}
