/**
 * MEDIR LA PRECISIÓN DEL DETECTOR DE PASOS contra la serie a 1 s — las cuentas
 * de `scripts/medir-segmentos.ts` (lo que pide
 * `docs/specs/mis-rutas/MIS-SEGMENTOS.md` §4.5 antes de dar el paso 1 por
 * bueno). SOLO MIDE: no lee ni escribe en la base.
 *
 * La idea: el detector trabaja con la TRAZA RESUMIDA de cada actividad (un
 * vértice cada 10 s como mucho, Douglas-Peucker a 3 m). ¿Cuánto se equivoca su
 * tiempo por interpolar entre vértices? Se compara con el MISMO detector sobre
 * la serie ENTERA de esa actividad (cada muestra de 1 s, un vértice): esa es
 * la referencia.
 *
 *   · `trazaDeReferencia`: la serie a 1 s con la forma de una traza resumida
 *     (sin simplificar: todas las muestras con posición);
 *   · `segmentoDeUnTrozo`: un segmento EN MEMORIA, de un trozo de una traza
 *     entre dos distancias. Es una versión mínima del corte que hace Nexo al
 *     crear uno (`entrenos-atleta/lib/segmentos/cortar.ts`, que además
 *     simplifica y mide con las piezas de «Mis rutas», que esta app no tiene):
 *     aquí basta con los vértices del trozo y sus dos extremos interpolados;
 *   · `tiempoPorDistancia`: lo que la serie a 1 s tarda entre dos distancias
 *     (la referencia para la actividad de la que se cortó el segmento);
 *   · `compararPasos`: los pasos de la traza resumida frente a los de la
 *     referencia, emparejados por su comienzo;
 *   · `resumenDeLaMedida`: el error (media, mediana, percentil 90, máximo) y la
 *     parte de pasos `gps_dudoso` y `con_pausa`.
 *
 * PURO, con su test al lado.
 */
import { dtEnMarcha, type SerieActividad } from "@/lib/actividades/serie";
import { codificarPolilinea, decodificarPolilinea, esPosicion, type Punto } from "@/lib/actividades/traza";
import type { TrazaResumida } from "@/lib/actividades/traza-resumida";

import { detectarPasos, type PasoDetectado } from "./detectar";
import { LIMITES_DE_SEGMENTO, UMBRAL_DE_SUBIDA, type CalidadDelPaso, type DeporteDeSegmento, type SegmentoParaDetectar } from "./segmento";

/** La serie a 1 s como una traza sin resumir: cada muestra con posición, un vértice. `null` sin GPS o sin distancia. */
export function trazaDeReferencia(serie: SerieActividad | null): TrazaResumida | null {
  if (!serie?.lat || !serie.lng || !serie.distancia) return null;
  const puntos: Punto[] = [];
  const t_s: number[] = [];
  const d_m: number[] = [];
  const mov_s: number[] = [];
  let mov = 0;
  for (let i = 0; i < serie.t.length; i++) {
    mov += dtEnMarcha(serie.t, i);
    if (!esPosicion(serie.lat[i], serie.lng[i])) continue;
    puntos.push([serie.lat[i] as number, serie.lng[i] as number]);
    t_s.push(serie.t[i]);
    d_m.push(serie.distancia[i]);
    mov_s.push(mov);
  }
  if (puntos.length < 2) return null;
  const lats = puntos.map((p) => p[0]);
  const lons = puntos.map((p) => p[1]);
  const extremos = (v: number[]) => v.reduce(([a, b], x) => [Math.min(a, x), Math.max(b, x)], [Infinity, -Infinity]);
  const [minLat, maxLat] = extremos(lats);
  const [minLon, maxLon] = extremos(lons);
  return { version: 1, polilinea: codificarPolilinea(puntos), t_s, d_m, mov_s, caja: [minLat, minLon, maxLat, maxLon] };
}

/**
 * Un segmento en memoria con el trozo de la traza entre las distancias
 * `desdeM` y `hastaM`; `null` si mide menos del mínimo o la traza no llega.
 */
export function segmentoDeUnTrozo(traza: TrazaResumida, deporte: DeporteDeSegmento, desdeM: number, hastaM: number): SegmentoParaDetectar | null {
  const vertices = decodificarPolilinea(traza.polilinea);
  const d = traza.d_m;
  const n = Math.min(vertices.length, d.length);
  if (n < 2 || !(hastaM - desdeM >= LIMITES_DE_SEGMENTO.largoMinM) || desdeM < d[0] || hastaM > d[n - 1]) return null;
  const en = (x: number): { punto: Punto; alt: number | null } => {
    let i = 0;
    while (i < n - 2 && d[i + 1] <= x) i++;
    const tramo = d[i + 1] - d[i];
    const f = tramo > 0 ? Math.max(0, Math.min(1, (x - d[i]) / tramo)) : 0;
    const alt = traza.alt_m ? traza.alt_m[i] + (traza.alt_m[i + 1] - traza.alt_m[i]) * f : null;
    return { punto: [vertices[i][0] + (vertices[i + 1][0] - vertices[i][0]) * f, vertices[i][1] + (vertices[i + 1][1] - vertices[i][1]) * f], alt };
  };
  const a = en(desdeM);
  const b = en(hastaM);
  const puntos: Punto[] = [a.punto];
  const alturas: number[] = a.alt != null ? [a.alt] : [];
  for (let i = 0; i < n; i++) {
    if (d[i] > desdeM && d[i] < hastaM) {
      puntos.push(vertices[i]);
      if (traza.alt_m) alturas.push(traza.alt_m[i]);
    }
  }
  puntos.push(b.punto);
  if (b.alt != null) alturas.push(b.alt);
  // Lo que sube: la suma de las subidas entre vértices (sin suavizar: es una medida, no lo que se guardaría).
  let subida = 0;
  for (let i = 1; i < alturas.length; i++) subida += Math.max(0, alturas[i] - alturas[i - 1]);
  const neta = alturas.length > 1 ? alturas[alturas.length - 1] - alturas[0] : 0;
  const pendiente = (neta / (hastaM - desdeM)) * 100;
  const lats = puntos.map((p) => p[0]);
  const lons = puntos.map((p) => p[1]);
  return {
    deporte,
    tipo: pendiente >= UMBRAL_DE_SUBIDA.pendienteMinPct && subida >= UMBRAL_DE_SUBIDA.subidaMinM ? "subida" : "otro",
    puntos,
    subidaM: Math.round(subida),
    toleranciaM: LIMITES_DE_SEGMENTO.toleranciaM,
    caja: [Math.min(...lats), Math.min(...lons), Math.max(...lats), Math.max(...lons)],
  };
}

/**
 * Los segundos que la serie a 1 s tarda entre dos distancias: lo que de verdad
 * tardó la actividad de la que se cortó un segmento (la referencia que no
 * depende de ninguna geometría). En una parada, arranca cuando SALE y acaba
 * cuando LLEGA, como el corte. `null` sin distancia.
 */
export function tiempoPorDistancia(serie: SerieActividad | null, desdeM: number, hastaM: number): number | null {
  const d = serie?.distancia;
  if (!serie || !d || d.length < 2 || !(hastaM > desdeM)) return null;
  const t = serie.t;
  const n = d.length;
  // Sale: el último instante con distancia ≤ desde.
  let a = 0;
  for (let i = 0; i < n && d[i] <= desdeM; i++) a = i;
  const sale = a < n - 1 && d[a + 1] > d[a] ? t[a] + ((desdeM - d[a]) / (d[a + 1] - d[a])) * (t[a + 1] - t[a]) : t[a];
  // Llega: el primer instante con distancia ≥ hasta.
  let b = n - 1;
  for (let i = n - 1; i >= 0 && d[i] >= hastaM; i--) b = i;
  const llega = b > 0 && d[b] > d[b - 1] ? t[b - 1] + ((hastaM - d[b - 1]) / (d[b] - d[b - 1])) * (t[b] - t[b - 1]) : t[b];
  return llega > sale ? Math.round((llega - sale) * 10) / 10 : null;
}

/** Un paso medido de las dos maneras. */
export interface PasoComparado {
  indice: number;
  /** El tiempo del detector sobre la traza resumida (s). */
  resumidaS: number;
  /** El del mismo detector sobre la serie a 1 s (s); `null` si en la serie no casó. */
  referenciaS: number | null;
  /** `resumidaS − referenciaS`. */
  diferenciaS: number | null;
  calidad: CalidadDelPaso;
}

export interface Comparacion {
  pasos: PasoComparado[];
  /** Cuántos pasos da cada una: si no coinciden, el resumen de la traza cambia lo que se detecta. */
  enLaResumida: number;
  enLaReferencia: number;
}

/** Los pasos del segmento por la traza resumida, cada uno con el de la serie a 1 s que le toca (por su comienzo). */
export function compararPasos(segmento: SegmentoParaDetectar, resumida: TrazaResumida, referencia: TrazaResumida | null): Comparacion {
  const deLaResumida = detectarPasos(segmento, resumida);
  const deLaReferencia = referencia ? detectarPasos(segmento, referencia) : [];
  const libres = [...deLaReferencia];
  const pasos = deLaResumida.map((p): PasoComparado => {
    // El de la referencia que empieza más cerca (a menos de medio paso): no se emparejan por índice, por si una dio uno de más.
    let mejor: PasoDetectado | null = null;
    for (const r of libres) {
      if (Math.abs(r.t_inicio_s - p.t_inicio_s) <= p.duracion_s / 2 && (!mejor || Math.abs(r.t_inicio_s - p.t_inicio_s) < Math.abs(mejor.t_inicio_s - p.t_inicio_s))) mejor = r;
    }
    if (mejor) libres.splice(libres.indexOf(mejor), 1);
    return {
      indice: p.indice,
      resumidaS: p.duracion_s,
      referenciaS: mejor?.duracion_s ?? null,
      diferenciaS: mejor ? Math.round((p.duracion_s - mejor.duracion_s) * 10) / 10 : null,
      calidad: p.calidad,
    };
  });
  return { pasos, enLaResumida: deLaResumida.length, enLaReferencia: deLaReferencia.length };
}

export interface ResumenDeLaMedida {
  /** Pasos de la traza resumida. */
  pasos: number;
  /** Los que tienen con qué compararse en la serie a 1 s. */
  comparados: number;
  /** El error absoluto contra la serie (s). */
  errorMedioS: number | null;
  errorMedianoS: number | null;
  errorP90S: number | null;
  errorMaximoS: number | null;
  /** Parte de los comparados a 1 s o menos de la serie (0-1). */
  aUnSegundo: number | null;
  /** Parte de los pasos de cada calidad (0-1). */
  dudosos: number;
  conPausa: number;
}

export function resumenDeLaMedida(pasos: readonly PasoComparado[]): ResumenDeLaMedida {
  const errores = pasos
    .map((p) => p.diferenciaS)
    .filter((x): x is number => x != null)
    .map(Math.abs)
    .sort((a, b) => a - b);
  const n = errores.length;
  const r1 = (x: number) => Math.round(x * 10) / 10;
  const percentil = (q: number) => (n ? errores[Math.min(n - 1, Math.max(0, Math.ceil(q * n) - 1))] : null);
  return {
    pasos: pasos.length,
    comparados: n,
    errorMedioS: n ? r1(errores.reduce((s, x) => s + x, 0) / n) : null,
    errorMedianoS: percentil(0.5),
    errorP90S: percentil(0.9),
    errorMaximoS: n ? errores[n - 1] : null,
    aUnSegundo: n ? errores.filter((x) => x <= 1).length / n : null,
    dudosos: pasos.length ? pasos.filter((p) => p.calidad === "gps_dudoso").length / pasos.length : 0,
    conPausa: pasos.length ? pasos.filter((p) => p.calidad === "con_pausa").length / pasos.length : 0,
  };
}
