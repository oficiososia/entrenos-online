/**
 * CORTAR LA FORMA DE UN SEGMENTO de una actividad o de una ruta guardada: el
 * trozo de su recorrido entre dos DISTANCIAS (los dos tiradores de la
 * pantalla de crear). El navegador manda solo esas dos distancias; las
 * coordenadas las pone siempre el servidor, de lo guardado.
 *
 *   · `lineaDeLaTraza`: el recorrido de la actividad, de su TRAZA RESUMIDA
 *     (`actividad_trazas`), con la distancia y la altitud en cada vértice;
 *   · `lineaDeLaRuta`: el de una ruta de «Mis rutas» (`athlete_routes`), con
 *     la distancia medida sobre su línea;
 *   · `cortarLinea`: los puntos entre dos distancias, con los dos extremos
 *     interpolados. En una parada, el trozo empieza cuando ARRANCA y acaba
 *     cuando LLEGA (igual que `instanteALaDistancia` de `medidas.ts`);
 *   · `formaDelSegmento`: de esos puntos, lo que se guarda — simplificados
 *     hasta `LIMITES_DE_SEGMENTO.puntosMax`, codificados y medidos con las
 *     piezas de «Mis rutas» (`lib/rutas/forma-de-la-ruta.ts`: UN formato para
 *     una línea guardada con altitud), la pendiente neta, si es una subida y
 *     su caja;
 *   · `columnasDeLaForma`: esa forma en las columnas de `segmentos`, y
 *     `motivoDeLaForma`: por qué un trozo no vale. Las usa la inserción de
 *     cada app (el atleta guarda los suyos; el entrenador, los suyos).
 *
 * POR QUÉ DE LA TRAZA Y NO DE LA SERIE A 1 s (el diseño pedía la serie): la
 * forma del segmento se compara luego con trazas resumidas, y tiene que ser
 * una línea de la misma clase. La de la serie lleva el temblor del GPS segundo
 * a segundo: medido con una salida inventada con 2 m de ruido, su línea salía
 * un 12 % más larga que lo recorrido y la propia actividad de origen no pasaba
 * el mínimo de largo. La traza ya es esa línea limpia (Douglas-Peucker a 3 m,
 * un vértice cada 10 s como mucho), es la que mira la pantalla de crear y
 * ahorra leer la serie (60-180 KB).
 *
 * Lo llaman la escritura (`segmentos-escritura.ts`), la pantalla de crear
 * (`components/segmentos/crear-segmento.tsx`, para enseñar lo que se va a
 * guardar) y las subidas que se proponen (`en-la-actividad.ts`), en las dos
 * apps. PURO, con su test al lado. ES EL MISMO FICHERO EN LAS DOS APPS.
 */
import { decodificarPolilinea, distanciaM } from "@/lib/actividades/traza";
import type { TrazaResumida } from "@/lib/actividades/traza-resumida";
import { codificarRuta, medidaDeLaRuta, simplificarRuta, type PuntoDeRuta } from "@/lib/rutas/forma-de-la-ruta";

import { LIMITES_DE_SEGMENTO, UMBRAL_DE_SUBIDA, type Caja, type TipoDeSegmento } from "./segmento";

/** Un recorrido con la distancia recorrida en cada punto (no decreciente). */
export interface LineaConDistancia {
  lat: number[];
  lon: number[];
  d_m: number[];
  /** Altitud (m) a la par; `null` si la actividad no la trae. */
  ele: Array<number | null> | null;
}

/** El recorrido de la traza resumida. */
export function lineaDeLaTraza(traza: TrazaResumida): LineaConDistancia {
  const vertices = decodificarPolilinea(traza.polilinea);
  return {
    lat: vertices.map((v) => v[0]),
    lon: vertices.map((v) => v[1]),
    d_m: traza.d_m.slice(0, vertices.length),
    ele: traza.alt_m ? traza.alt_m.slice(0, vertices.length) : null,
  };
}

/** El recorrido de una ruta guardada: la distancia es la de su línea; la altitud, la suya o ninguna. */
export function lineaDeLaRuta(puntos: readonly PuntoDeRuta[]): LineaConDistancia {
  const d_m: number[] = [];
  for (let i = 0; i < puntos.length; i++) {
    d_m.push(i === 0 ? 0 : d_m[i - 1] + distanciaM([puntos[i - 1].lat, puntos[i - 1].lon], [puntos[i].lat, puntos[i].lon]));
  }
  return {
    lat: puntos.map((p) => p.lat),
    lon: puntos.map((p) => p.lon),
    d_m,
    ele: puntos.some((p) => p.ele != null) ? puntos.map((p) => p.ele) : null,
  };
}

/** El punto entre el `i` y el siguiente, a la fracción `f`. */
function entre(l: LineaConDistancia, i: number, f: number): PuntoDeRuta {
  const j = Math.min(l.lat.length - 1, i + 1);
  const ea = l.ele?.[i] ?? null;
  const eb = l.ele?.[j] ?? null;
  return {
    lat: l.lat[i] + (l.lat[j] - l.lat[i]) * f,
    lon: l.lon[i] + (l.lon[j] - l.lon[i]) * f,
    ele: ea != null && eb != null ? ea + (eb - ea) * f : (ea ?? eb),
  };
}

/**
 * Los puntos de la línea entre las distancias `desdeM` y `hastaM`, con los
 * extremos interpolados; lista vacía si el trozo no tiene largo.
 */
export function cortarLinea(l: LineaConDistancia, desdeM: number, hastaM: number): PuntoDeRuta[] {
  const n = l.d_m.length;
  if (n < 2) return [];
  const total = l.d_m[n - 1];
  const desde = Math.max(l.d_m[0], Math.min(total, desdeM));
  const hasta = Math.max(l.d_m[0], Math.min(total, hastaM));
  if (!(hasta > desde)) return [];
  // El último punto con distancia ≤ `desde`: de ahí arranca.
  let a = 0;
  for (let lo = 0, hi = n - 1; lo <= hi; ) {
    const mid = (lo + hi) >> 1;
    if (l.d_m[mid] <= desde) {
      a = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  // El primer punto con distancia ≥ `hasta`: ahí llega.
  let b = n - 1;
  for (let lo = 0, hi = n - 1; lo <= hi; ) {
    const mid = (lo + hi) >> 1;
    if (l.d_m[mid] >= hasta) {
      b = mid;
      hi = mid - 1;
    } else lo = mid + 1;
  }
  const out: PuntoDeRuta[] = [];
  const tramoA = a < n - 1 ? l.d_m[a + 1] - l.d_m[a] : 0;
  out.push(entre(l, a, tramoA > 0 ? (desde - l.d_m[a]) / tramoA : 0));
  for (let i = a + 1; i < b; i++) out.push({ lat: l.lat[i], lon: l.lon[i], ele: l.ele?.[i] ?? null });
  const tramoB = b > 0 ? l.d_m[b] - l.d_m[b - 1] : 0;
  out.push(tramoB > 0 ? entre(l, b - 1, (hasta - l.d_m[b - 1]) / tramoB) : { lat: l.lat[b], lon: l.lon[b], ele: l.ele?.[b] ?? null });
  return out;
}

/** Lo que se guarda de la forma de un segmento. */
export interface FormaDelSegmento {
  /** Polilínea de Google, precisión 5. */
  puntos: string;
  alturas: number[] | null;
  largoM: number;
  subidaM: number;
  pendientePct: number;
  tipo: TipoDeSegmento;
  caja: Caja;
}

export type FormaODefecto = { ok: true; forma: FormaDelSegmento } | { ok: false; motivo: "corto" | "largo" };

/**
 * Los puntos de un trozo → lo que se guarda, medido; dice si es demasiado
 * corto o demasiado largo. El tipo sale de sus medidas (`UMBRAL_DE_SUBIDA`),
 * salvo que llegue dicho: una subida detectada (`subidas.ts`) ES una subida
 * aunque no llegue a ese umbral (el de carrera es más bajo).
 */
export function formaDelSegmento(trozo: readonly PuntoDeRuta[], tipo?: TipoDeSegmento): FormaODefecto {
  const puntos = simplificarRuta(trozo, LIMITES_DE_SEGMENTO.puntosMax);
  const medida = puntos.length >= 2 ? medidaDeLaRuta(puntos) : null;
  if (!medida || medida.largoM < LIMITES_DE_SEGMENTO.largoMinM) return { ok: false, motivo: "corto" };
  if (medida.largoM > LIMITES_DE_SEGMENTO.largoMaxM) return { ok: false, motivo: "largo" };
  const { polilinea, alturas } = codificarRuta(puntos);
  // La pendiente NETA: de la primera altura a la última, entre el largo.
  const neta = alturas ? alturas[alturas.length - 1] - alturas[0] : 0;
  const pendientePct = Math.max(-40, Math.min(40, Math.round((neta / medida.largoM) * 1000) / 10));
  // La caja, de lo que se guarda (redondeado a la precisión de la polilínea).
  const guardados = decodificarPolilinea(polilinea);
  let minLat = Infinity;
  let minLon = Infinity;
  let maxLat = -Infinity;
  let maxLon = -Infinity;
  for (const [la, lo] of guardados) {
    minLat = Math.min(minLat, la);
    maxLat = Math.max(maxLat, la);
    minLon = Math.min(minLon, lo);
    maxLon = Math.max(maxLon, lo);
  }
  const subidaM = Math.min(10_000, Math.max(0, medida.subidaM));
  return {
    ok: true,
    forma: {
      puntos: polilinea,
      alturas,
      largoM: medida.largoM,
      subidaM,
      pendientePct,
      tipo: tipo ?? (pendientePct >= UMBRAL_DE_SUBIDA.pendienteMinPct && subidaM >= UMBRAL_DE_SUBIDA.subidaMinM ? "subida" : "otro"),
      caja: [minLat, minLon, maxLat, maxLon],
    },
  };
}

/** Las columnas de `segmentos` que guardan la forma: las mismas, sea de quien sea el segmento. */
export function columnasDeLaForma(forma: FormaDelSegmento) {
  return {
    tipo: forma.tipo,
    puntos: forma.puntos,
    alturas: forma.alturas,
    largo_m: forma.largoM,
    subida_m: forma.subidaM,
    pendiente_pct: forma.pendientePct,
    tolerancia_m: LIMITES_DE_SEGMENTO.toleranciaM,
    min_lat: forma.caja[0],
    min_lon: forma.caja[1],
    max_lat: forma.caja[2],
    max_lon: forma.caja[3],
  };
}

/** Por qué un trozo no vale para un segmento, dicho a quien lo marca. */
export function motivoDeLaForma(motivo: "corto" | "largo"): string {
  return motivo === "corto"
    ? `Demasiado corto: como poco ${LIMITES_DE_SEGMENTO.largoMinM} m.`
    : `Demasiado largo: como mucho ${LIMITES_DE_SEGMENTO.largoMaxM / 1000} km.`;
}
