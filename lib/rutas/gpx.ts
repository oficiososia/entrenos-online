/**
 * LEER UN GPX: los puntos de la ruta (`<trkpt>` de un track o, si no hay,
 * `<rtept>` de una ruta) con su altitud si la trae (`<ele>`), y su nombre.
 * Lo usa «Mis rutas» al subir un GPX (`components/rutas/nueva-ruta.tsx`): el
 * fichero se lee EN EL NAVEGADOR; al servidor solo viajan sus puntos ya
 * simplificados (`lib/rutas/forma-de-la-ruta.ts`), que son lo que se guarda.
 *
 * VARIOS TROZOS. Un GPX puede traer varios `<trk>` y cada uno varios
 * `<trkseg>`:
 *   · los SEGMENTOS de un track son la misma salida con una pausa (el reloj
 *     parado en un semáforo, una pérdida de señal): se unen en orden;
 *   · los TRACKS se unen en orden mientras cada uno empiece cerca de donde
 *     acabó el anterior (`UNION_MAX_M`); el primero que empieza lejos es OTRA
 *     ruta (la etapa siguiente de un viaje, otra salida del mismo fichero) y
 *     desde ahí no se usa nada: se dice cuántos quedan fuera (`sinUsar`), no
 *     se tira en silencio.
 * Con las rutas (`<rte>`), lo mismo.
 *
 * Con expresiones regulares y no con `DOMParser`: un GPX es XML plano y así el
 * mismo código vale en el navegador y en los tests (Node no tiene DOM). Se
 * aceptan los atributos en cualquier orden y con comillas simples o dobles.
 *
 * PURO, con su test al lado.
 */
import { distanciaM, esPosicion } from "@/lib/actividades/traza";

import type { PuntoDeRuta } from "./forma-de-la-ruta";

// El punto de una ruta vive con su forma guardada (`forma-de-la-ruta.ts`, que comparten las dos apps).
export type { PuntoDeRuta };

export interface RutaGpx {
  nombre: string | null;
  puntos: PuntoDeRuta[];
}

/** Más que esto no es una salida de entreno (un GPX de una semana de viaje): se dice, no se recorta en silencio. */
export const PUNTOS_MAXIMOS_GPX = 200_000;

/** Un track que empieza a menos de esto de donde acabó el anterior es la misma ruta. Valor nuestro. */
export const UNION_MAX_M = 1_000;

export type LecturaGpx =
  | {
      ok: true;
      ruta: RutaGpx;
      /** Tracks (o rutas) del fichero que no se usan porque empiezan lejos del anterior. */
      sinUsar: number;
    }
  | { ok: false; error: string };

const atributo = (attrs: string, nombre: string): number | null => {
  const m = new RegExp(`\\b${nombre}\\s*=\\s*["']([^"']+)["']`).exec(attrs);
  if (!m) return null;
  const n = Number.parseFloat(m[1]);
  return Number.isFinite(n) ? n : null;
};

class Demasiados extends Error {}

function puntosDe(xml: string, etiqueta: "trkpt" | "rtept", cuenta: { n: number }): PuntoDeRuta[] {
  const re = new RegExp(`<${etiqueta}\\b([^>]*?)(?:\\/>|>([\\s\\S]*?)<\\/${etiqueta}>)`, "g");
  const puntos: PuntoDeRuta[] = [];
  for (const m of xml.matchAll(re)) {
    const lat = atributo(m[1], "lat");
    const lon = atributo(m[1], "lon");
    if (!esPosicion(lat, lon)) continue;
    const eleTexto = m[2] ? /<ele>\s*([^<]+?)\s*<\/ele>/.exec(m[2])?.[1] : undefined;
    const ele = eleTexto != null ? Number.parseFloat(eleTexto) : Number.NaN;
    puntos.push({ lat: lat!, lon: lon!, ele: Number.isFinite(ele) ? ele : null });
    if (++cuenta.n > PUNTOS_MAXIMOS_GPX) throw new Demasiados();
  }
  return puntos;
}

interface Trozo {
  bloque: string;
  puntos: PuntoDeRuta[];
}

/** Los trozos (tracks o, sin tracks, rutas) del fichero, cada uno con sus puntos; los vacíos no cuentan. */
function trozosDe(xml: string, cuenta: { n: number }): Trozo[] {
  const tracks = [...xml.matchAll(/<trk\b[\s\S]*?<\/trk>/g)].map((m) => m[0]);
  const conTrack = tracks
    .map((bloque) => {
      const segmentos = [...bloque.matchAll(/<trkseg\b[\s\S]*?<\/trkseg>/g)].map((m) => m[0]);
      // Los segmentos de un track son la misma salida: seguidos.
      const puntos = (segmentos.length > 0 ? segmentos : [bloque]).flatMap((s) => puntosDe(s, "trkpt", cuenta));
      return { bloque, puntos };
    })
    .filter((t) => t.puntos.length >= 2);
  if (conTrack.length > 0) return conTrack;
  return [...xml.matchAll(/<rte\b[\s\S]*?<\/rte>/g)]
    .map((m) => ({ bloque: m[0], puntos: puntosDe(m[0], "rtept", cuenta) }))
    .filter((t) => t.puntos.length >= 2);
}

/** El `<name>` del trozo (o el primero del fichero, el de los metadatos), sin CDATA ni entidades básicas. */
function nombreDe(bloque: string, xml: string): string | null {
  // El nombre del trozo va antes de su primer punto (el `<name>` de un punto no vale).
  const cabeza = bloque.split(/<trkseg\b|<trkpt\b|<rtept\b/)[0];
  const crudo = /<name>([\s\S]*?)<\/name>/.exec(cabeza)?.[1] ?? /<name>([\s\S]*?)<\/name>/.exec(xml)?.[1];
  if (!crudo) return null;
  const limpio = crudo
    .replace(/^\s*<!\[CDATA\[([\s\S]*)\]\]>\s*$/, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();
  return limpio ? limpio.slice(0, 120) : null;
}

const posicion = (p: PuntoDeRuta) => [p.lat, p.lon] as const;

export function leerGpx(texto: string): LecturaGpx {
  if (!/<gpx\b/i.test(texto)) return { ok: false, error: "No es un GPX" };
  let trozos: Trozo[];
  try {
    trozos = trozosDe(texto, { n: 0 });
  } catch (e) {
    if (e instanceof Demasiados) return { ok: false, error: "La ruta es demasiado larga" };
    throw e;
  }
  if (trozos.length === 0) return { ok: false, error: "El GPX no trae una ruta" };

  // Se unen los trozos mientras cada uno empiece donde acabó el anterior.
  const puntos = [...trozos[0].puntos];
  let usados = 1;
  for (const t of trozos.slice(1)) {
    if (distanciaM(posicion(puntos.at(-1)!), posicion(t.puntos[0])) > UNION_MAX_M) break;
    puntos.push(...t.puntos);
    usados++;
  }
  return { ok: true, ruta: { nombre: nombreDe(trozos[0].bloque, texto), puntos }, sinUsar: trozos.length - usados };
}
