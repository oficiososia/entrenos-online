/**
 * ORIGINAL; `entrenos-atleta/lib/preparacion-carrera/hotel/candidatos.ts` es su
 * ESPEJO idéntico (`npm run espejo:check` del atleta).
 *
 * LOS CANDIDATOS DE «MI HOTEL» (nota del dueño, 1-dic: la búsqueda INTERACTIVA):
 * al pulsar «Buscar» (nunca mientras se escribe: la política de Nominatim
 * prohíbe autocompletar), Nominatim devuelve hasta `MAXIMO_DE_CANDIDATOS`
 * sitios cerca de la carrera y la persona toca el suyo. De cada uno sale SOLO:
 *   · un nombre CORTO (nombre · calle y número · pueblo), lo justo para
 *     reconocerlo: datos públicos de OpenStreetMap, no de la persona;
 *   · el punto ya REDONDEADO (`puntoDelHotel`, 3 decimales, ~110 m): del
 *     servidor no sale nada más preciso;
 *   · la distancia a la salida (o al sitio de la carrera, si no está situada).
 * Nada de esto se guarda: la pantalla lo olvida al elegir, y al enviar solo
 * viaja el punto (`formulario-publico.tsx`, `editor-del-hotel.tsx`).
 *
 * Puro: sin red ni reloj. La búsqueda la hace `geocodificar.ts` (servidor).
 */
import { metrosEntre } from "../mapa/trazado";

import { puntoDelHotel, type HotelDeLaRespuesta } from "./respuesta";

/** Cuántos sitios se enseñan como mucho. */
export const MAXIMO_DE_CANDIDATOS = 5;
/** El nombre corto, como mucho tantas letras (nunca se corta a media palabra). */
export const LETRAS_DEL_NOMBRE_CORTO = 110;

export interface CandidatoDelHotel {
  /** «Hotel Primus · Carrer de Menorca 22 · València». */
  nombre: string;
  /** Ya redondeado (~110 m). */
  punto: HotelDeLaRespuesta;
  /** Metros a la salida (o al sitio de la carrera); `null` si no hay desde dónde medir. */
  distancia_m: number | null;
}

const esObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const limpio = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

/** Corta por palabras sin pasar de `max` letras (con «…» si sobra). */
function aLoSumo(t: string, max: number): string {
  if (t.length <= max) return t;
  const corte = t.slice(0, max - 1);
  const espacio = corte.lastIndexOf(" ");
  return `${(espacio > max / 2 ? corte.slice(0, espacio) : corte).replace(/[\s·,]+$/, "")}…`;
}

/**
 * El nombre corto de un resultado de Nominatim (`format=jsonv2&addressdetails=1`):
 * su nombre, la calle con el número y el pueblo; sin código postal, provincia
 * ni país. Sin `address`, los tres primeros trozos de `display_name`.
 */
export function nombreCorto(r: unknown): string {
  if (!esObj(r)) return "";
  const a = esObj(r.address) ? r.address : {};
  const nombre = limpio(r.name);
  const calle = limpio(a.road) || limpio(a.pedestrian) || limpio(a.footway) || limpio(a.square) || limpio(a.place);
  const numero = limpio(a.house_number);
  const pueblo = limpio(a.city) || limpio(a.town) || limpio(a.village) || limpio(a.municipality) || limpio(a.suburb);
  const viaConNumero = calle ? (numero ? `${calle} ${numero}` : calle) : "";
  const trozos = [nombre, viaConNumero, pueblo].filter((t, i, todos) => t && todos.indexOf(t) === i);
  if (trozos.length > 0 && (nombre || viaConNumero)) return aLoSumo(trozos.join(" · "), LETRAS_DEL_NOMBRE_CORTO);
  const display = limpio(r.display_name)
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 3)
    .join(" · ");
  return aLoSumo(display, LETRAS_DEL_NOMBRE_CORTO);
}

/** Metros de un punto a otro (para «a 850 m de la salida»); `null` sin desde dónde. */
export function distanciaDesde(desde: { lat: number; lon: number } | null | undefined, p: HotelDeLaRespuesta): number | null {
  if (!desde || !Number.isFinite(desde.lat) || !Number.isFinite(desde.lon)) return null;
  return Math.round(metrosEntre([desde.lat, desde.lon], [p.lat, p.lon]));
}

/**
 * Los resultados de Nominatim → los candidatos: con punto válido, redondeados, sin
 * repetidos (mismo nombre y mismo punto redondeado) y `MAXIMO_DE_CANDIDATOS` como
 * mucho, en el orden de Nominatim (el de lo que más se parece a lo escrito).
 */
export function candidatosDeNominatim(json: unknown, desde: { lat: number; lon: number } | null): CandidatoDelHotel[] {
  if (!Array.isArray(json)) return [];
  const fuera: CandidatoDelHotel[] = [];
  const vistos = new Set<string>();
  for (const r of json) {
    if (fuera.length >= MAXIMO_DE_CANDIDATOS) break;
    if (!esObj(r)) continue;
    const punto = puntoDelHotel(Number(r.lat), Number(r.lon));
    const nombre = nombreCorto(r);
    if (!punto || !nombre) continue;
    const clave = `${nombre}|${punto.lat}|${punto.lon}`;
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    fuera.push({ nombre, punto, distancia_m: distanciaDesde(desde, punto) });
  }
  return fuera;
}

/**
 * «a 850 m de la salida», «a 2,3 km de la salida». Por debajo de 1 km, de 50 en 50 m
 * (el punto guardado ya tiene ~110 m de margen: más finura sería mentir); a menos de
 * 50 m, «junto a». `de` es «la salida» o «la carrera».
 */
export function textoDeLaDistancia(m: number, de = "la salida"): string {
  if (!Number.isFinite(m) || m < 0) return "";
  if (m < 50) return `junto a ${de}`;
  const redondo = Math.round(m / 50) * 50;
  if (redondo < 1000) return `a ${redondo} m de ${de}`;
  const km = Math.round(m / 100) / 10;
  return `a ${km.toLocaleString("es-ES", { maximumFractionDigits: 1 })} km de ${de}`;
}

/** Desde dónde se mide «a X m de…»: la salida situada o, si no, el sitio de la carrera. */
export interface PuntoDeReferencia {
  lat: number;
  lon: number;
  /** «la salida» o «la carrera». */
  de: string;
}

/** La salida de la logística o, si no, la sede del catálogo; `null` si no hay ninguna. */
export function desdeDondeSeMide(c: { lat?: number | null; lon?: number | null; logistica?: { salida?: { lat?: number | null; lon?: number | null } | null } | null }): PuntoDeReferencia | null {
  const s = c.logistica?.salida;
  if (s && typeof s.lat === "number" && typeof s.lon === "number" && Number.isFinite(s.lat) && Number.isFinite(s.lon)) return { lat: s.lat, lon: s.lon, de: "la salida" };
  return typeof c.lat === "number" && typeof c.lon === "number" && Number.isFinite(c.lat) && Number.isFinite(c.lon) ? { lat: c.lat, lon: c.lon, de: "la carrera" } : null;
}
