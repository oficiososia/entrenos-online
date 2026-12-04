import "server-only";

/**
 * DE LO QUE ESCRIBEN («Avinguda de França 11», «Hotel Primus») AL PUNTO del
 * hotel (`respuesta.ts`), EN NUESTRO SERVIDOR (nota del dueño, 30-nov: nunca a
 * un tercero desde el navegador con datos de la persona):
 *   1. si es un punto o un enlace de un mapa, se lee sin preguntar a nadie
 *      (`leerPuntoEscrito`);
 *   2. si no, una búsqueda en Nominatim (OpenStreetMap), ACOTADA a ~15 km de la
 *      carrera (`viewbox` + `bounded=1`), sin nada de la persona más que el
 *      texto y sin guardarlo en caché (`no-store`). Lo escrito NO se registra
 *      ni se guarda: se devuelve SOLO el punto redondeado (3 decimales).
 *
 * Nominatim (operations.osmfoundation.org/policies/nominatim): gratis, como
 * mucho 1 petición por segundo, User-Agent que diga qué programa llama,
 * nada de cargas masivas ni de autocompletar mientras se escribe (aquí: una
 * búsqueda SOLO al pulsar «Buscar», nunca al teclear; `conUnaPorSegundo` pone la
 * fila) y la atribución de OSM. Su política pide no
 * mandarle datos personales: va solo el texto, sin nada de la persona, y se pide
 * «sin piso ni puerta».
 *
 * Dos formas (1-dic, la búsqueda INTERACTIVA): `buscarCandidatos` devuelve hasta
 * cinco sitios para que la persona toque el suyo (`candidatos.ts`) — la usan
 * «Buscar» del formulario público (`buscar-hotel-publico.ts` de Nexo) y del
 * editor del entrenador (`buscarCandidatosDelHotelAction`); `buscarElHotel`, el
 * primero directamente (la acción del entrenador cuando le escriben un texto).
 * Lo legal: `docs/legal/preparar-carrera/VALIDACION-DATOS.md` §13 de entrenos-online.
 */

import type { EntradaDelCatalogo } from "../modelo";
import { candidatosDeNominatim, desdeDondeSeMide, distanciaDesde, MAXIMO_DE_CANDIDATOS, type CandidatoDelHotel } from "./candidatos";
import { leerPuntoEscrito, puntoDelHotel, type HotelDeLaRespuesta } from "./respuesta";

/** Sin datos de nadie: qué programa llama y para qué. */
export const NOMINATIM_USER_AGENT_DEL_HOTEL = "entrenos-preparar-carrera/1.0 (buscar un alojamiento cerca de la salida; contacto vía github)";
/** Media caja de búsqueda alrededor de la carrera (grados; ~15 km). */
const MEDIA_CAJA = 0.15;

export type BusquedaDelHotel = { ok: true; punto: HotelDeLaRespuesta; buscado: boolean } | { ok: false; error: string };

/** La URL de la búsqueda, acotada a la carrera (`limite` resultados; con 2 o más, con la dirección por partes para el nombre corto). */
export function urlDeLaBusqueda(texto: string, cerca: { lat: number; lon: number }, limite = 1): string {
  const params = new URLSearchParams({
    q: texto,
    format: "jsonv2",
    limit: String(limite),
    ...(limite > 1 ? { addressdetails: "1" } : {}),
    bounded: "1",
    viewbox: [cerca.lon - MEDIA_CAJA, cerca.lat + MEDIA_CAJA, cerca.lon + MEDIA_CAJA, cerca.lat - MEDIA_CAJA].map((x) => x.toFixed(4)).join(","),
    "accept-language": "es",
  });
  return `https://nominatim.openstreetmap.org/search?${params.toString()}`;
}

/** El primer resultado → punto redondeado; `null` si no hay. */
export function puntoDeNominatim(json: unknown): HotelDeLaRespuesta | null {
  if (!Array.isArray(json) || json.length === 0) return null;
  const r = json[0] as { lat?: unknown; lon?: unknown };
  const lat = Number(r.lat);
  const lon = Number(r.lon);
  return Number.isFinite(lat) && Number.isFinite(lon) ? puntoDelHotel(lat, lon) : null;
}

/** El punto de la carrera desde el que se acota: la salida o, si no, la sede. */
export function centroDeLaCarrera(c: Pick<EntradaDelCatalogo, "lat" | "lon" | "logistica">): { lat: number; lon: number } | null {
  const s = c.logistica?.salida;
  if (s && typeof s.lat === "number" && typeof s.lon === "number") return { lat: s.lat, lon: s.lon };
  return typeof c.lat === "number" && typeof c.lon === "number" ? { lat: c.lat, lon: c.lon } : null;
}

export type CandidatosDelHotel = { ok: true; candidatos: CandidatoDelHotel[] } | { ok: false; error: string };

const MENSAJE_DE_LARGO = "Escribe la dirección o el nombre del alojamiento (3 a 200 caracteres), o pega un punto del mapa.";

/**
 * Hasta `MAXIMO_DE_CANDIDATOS` sitios cerca de la carrera para lo escrito, con su
 * nombre corto, su punto REDONDEADO y la distancia a la salida (`candidatos.ts`).
 * Un punto o un enlace de un mapa no pregunta a nadie: es el único candidato.
 * Lo escrito no se registra ni se guarda.
 */
export async function buscarCandidatos(texto: string, carrera: Pick<EntradaDelCatalogo, "lat" | "lon" | "logistica">, pedir: typeof fetch = fetch): Promise<CandidatosDelHotel> {
  const t = texto.replace(/\s+/g, " ").trim();
  if (t.length < 3 || t.length > 200) return { ok: false, error: MENSAJE_DE_LARGO };
  const desde = desdeDondeSeMide(carrera);
  const escrito = leerPuntoEscrito(t);
  if (escrito) return { ok: true, candidatos: [{ nombre: "El punto que has pegado", punto: escrito, distancia_m: distanciaDesde(desde, escrito) }] };
  const cerca = centroDeLaCarrera(carrera);
  if (!cerca) return { ok: false, error: "La carrera no tiene dónde buscar: pega un punto del mapa (lat, lon)." };
  try {
    const r = await pedir(urlDeLaBusqueda(t, cerca, MAXIMO_DE_CANDIDATOS), {
      headers: { "User-Agent": NOMINATIM_USER_AGENT_DEL_HOTEL, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    if (!r.ok) return { ok: false, error: `El buscador de OpenStreetMap ha respondido ${r.status}. Prueba en un rato o pega un punto del mapa.` };
    const candidatos = candidatosDeNominatim(await r.json(), desde);
    return candidatos.length > 0 ? { ok: true, candidatos } : { ok: false, error: "No lo encuentro cerca de la carrera. Prueba con la calle y el número, o pega un punto del mapa." };
  } catch {
    return { ok: false, error: "No se pudo buscar ahora. Prueba en un rato o pega un punto del mapa." };
  }
}

/** Separación mínima entre dos búsquedas de esta instancia (ms): Nominatim pide 1 por segundo como mucho. */
export const ESPERA_ENTRE_BUSQUEDAS_MS = 1_100;

/** Lo más que se espera en la fila (ms): con más gente delante, se contesta ya «prueba en unos segundos» (NX-06). */
export const ESPERA_MAXIMA_EN_LA_FILA_MS = 10_000;

/** Lo que se contesta con la fila llena: no se busca nada. */
export const MENSAJE_DE_FILA_LLENA = "Hay mucha gente buscando ahora mismo. Prueba en unos segundos o pega un punto del mapa.";

/**
 * (NX-06) La fila ya pasa de `maxima` ms de espera: la búsqueda nueva no entra
 * (sin tope, con N llamadas a la vez la N-ésima esperaba N × 1,1 s colgada).
 */
export function filaLlena(estado: { siguiente: number }, ahora: () => number = Date.now, maxima = ESPERA_MAXIMA_EN_LA_FILA_MS): boolean {
  return estado.siguiente - ahora() > maxima;
}

/** Una fila de espera: cada búsqueda sale al menos `espera` ms después de la anterior (antes, `filaLlena`). */
export function conUnaPorSegundo<T>(
  hacer: () => Promise<T>,
  estado: { siguiente: number },
  ahora: () => number = Date.now,
  dormir: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  espera = ESPERA_ENTRE_BUSQUEDAS_MS,
): Promise<T> {
  const t = ahora();
  const sale = Math.max(t, estado.siguiente);
  estado.siguiente = sale + espera;
  return (sale > t ? dormir(sale - t) : Promise.resolve()).then(hacer);
}

export async function buscarElHotel(texto: string, carrera: Pick<EntradaDelCatalogo, "lat" | "lon" | "logistica">, pedir: typeof fetch = fetch): Promise<BusquedaDelHotel> {
  const t = texto.replace(/\s+/g, " ").trim();
  if (t.length < 3 || t.length > 200) return { ok: false, error: MENSAJE_DE_LARGO };
  const escrito = leerPuntoEscrito(t);
  if (escrito) return { ok: true, punto: escrito, buscado: false };
  const cerca = centroDeLaCarrera(carrera);
  if (!cerca) return { ok: false, error: "La carrera no tiene dónde buscar: pega un punto del mapa (lat, lon)." };
  try {
    const r = await pedir(urlDeLaBusqueda(t, cerca), {
      headers: { "User-Agent": NOMINATIM_USER_AGENT_DEL_HOTEL, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    if (!r.ok) return { ok: false, error: `El buscador de OpenStreetMap ha respondido ${r.status}. Prueba en un rato o pega un punto del mapa.` };
    const punto = puntoDeNominatim(await r.json());
    return punto ? { ok: true, punto, buscado: true } : { ok: false, error: "No lo encuentro cerca de la carrera. Prueba con la calle y el número, o pega un punto del mapa." };
  } catch {
    return { ok: false, error: "No se pudo buscar ahora. Prueba en un rato o pega un punto del mapa." };
  }
}
