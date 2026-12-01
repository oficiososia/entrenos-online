/**
 * ORIGINAL; `entrenos-atleta/lib/preparacion-carrera/hotel/respuesta.ts` es su
 * ESPEJO idéntico (`npm run espejo:check` del atleta; lo arrastra `modelo.ts`).
 *
 * LA RESPUESTA «MI HOTEL» (`respuestas.hotel`; nota del dueño del 30-nov en
 * docs/specs/preparar-carrera/PROPUESTA-MEJORAS-2026-11-30.md): dónde duerme la
 * persona la noche de antes, para medir desde allí la salida, la consigna, la
 * meta y los supermercados (`hotel-del-informe.ts`).
 *
 * EL CONTRATO (el mismo que `private.hotel_valido` de la migración 46; un test
 * con una batería vigila que coinciden):
 *   `respuestas.hotel = { "lat": number, "lon": number }`
 *   · exactamente esas dos claves, números finitos;
 *   · lat en [-90, 90], lon en [-180, 180];
 *   · con `DECIMALES_DEL_HOTEL` (3) decimales como mucho: ~110 m. Es a
 *     propósito (minimización, art. 5.1.c y 25 RGPD): basta para medir un
 *     trayecto a pie y no señala el portal; en una ciudad, en esa celda caben
 *     varios alojamientos. Quien lo recibe lo redondea con `puntoDelHotel`.
 *   · NUNCA la dirección ni el nombre del hotel: si la persona escribe una
 *     dirección, se busca en NUESTRO servidor (`geocodificar.ts`, sin
 *     registrarla) y se guarda solo el punto redondeado. Ausente o `null` = no
 *     lo dio.
 * No va a la IA (`entradasParaLaIA` la quita, como `productos`).
 *
 * Puro: sin red ni reloj. Lo usan `modelo.ts` (`validarRespuestas`), el
 * editor del entrenador (`components/competiciones/editor-del-hotel.tsx`) y el
 * formulario público cuando lo lleve.
 */

export const CLAVE_DEL_HOTEL = "hotel";

/** Decimales del punto guardado (3 ≈ 110 m de latitud). */
export const DECIMALES_DEL_HOTEL = 3;

export interface HotelDeLaRespuesta {
  lat: number;
  lon: number;
}

const FACTOR = 10 ** DECIMALES_DEL_HOTEL;
const redondear = (x: number) => Math.round(x * FACTOR) / FACTOR;
const conSusDecimales = (x: number) => Math.abs(x * FACTOR - Math.round(x * FACTOR)) < 1e-6;
const enRango = (lat: number, lon: number) => Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;

/** Un punto cualquiera → el que se guarda (redondeado); `null` si no es una posición. */
export function puntoDelHotel(lat: number, lon: number): HotelDeLaRespuesta | null {
  if (typeof lat !== "number" || typeof lon !== "number" || !enRango(lat, lon)) return null;
  // `+ 0` quita el «-0».
  return { lat: redondear(lat) + 0, lon: redondear(lon) + 0 };
}

/** La respuesta `hotel` tal como la acepta la base; `null` si no vale. */
export function validarHotel(v: unknown): HotelDeLaRespuesta | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const claves = Object.keys(o);
  if (claves.length !== 2 || !claves.includes("lat") || !claves.includes("lon")) return null;
  const { lat, lon } = o;
  if (typeof lat !== "number" || typeof lon !== "number" || !enRango(lat, lon)) return null;
  if (!conSusDecimales(lat) || !conSusDecimales(lon)) return null;
  return { lat, lon };
}

/** ¿El mismo punto? (dos respuestas o la respuesta y lo calculado). */
export const mismoPunto = (a: HotelDeLaRespuesta | null | undefined, b: HotelDeLaRespuesta | null | undefined): boolean =>
  !!a && !!b && redondear(a.lat) === redondear(b.lat) && redondear(a.lon) === redondear(b.lon);

const NUM = String.raw`(-?\d{1,3}(?:\.\d+)?)`;

/**
 * Un punto ESCRITO, sin preguntar a nadie: «39.4593, -0.3509», «39.4593 -0.3509»,
 * un enlace de OpenStreetMap (`#map=18/39.45/-0.35`, `?mlat=…&mlon=…`), uno de
 * Google Maps (`@39.45,-0.35,17z`, `?q=39.45,-0.35`) o `geo:39.45,-0.35`. Ya
 * redondeado. `null` si no es un punto (entonces es una dirección).
 */
export function leerPuntoEscrito(texto: string): HotelDeLaRespuesta | null {
  const t = texto.trim();
  if (!t || t.length > 500) return null;
  const pares: Array<RegExp> = [
    new RegExp(String.raw`[?&]mlat=${NUM}&mlon=${NUM}`),
    new RegExp(String.raw`#map=\d{1,2}(?:\.\d+)?/${NUM}/${NUM}`),
    new RegExp(String.raw`@${NUM},${NUM}`),
    new RegExp(String.raw`[?&](?:q|query|ll)=${NUM}(?:,|%2C)\s*${NUM}`, "i"),
    new RegExp(String.raw`^geo:${NUM},${NUM}`, "i"),
    new RegExp(String.raw`^${NUM}\s*[,;\s]\s*${NUM}$`),
  ];
  for (const re of pares) {
    const m = t.match(re);
    if (m) return puntoDelHotel(Number(m[1]), Number(m[2]));
  }
  return null;
}

/** «≈ 39,459, −0,351»: la respuesta en una línea (sin dirección: no la hay). */
export function textoDelHotel(h: HotelDeLaRespuesta): string {
  const f = (x: number) => x.toLocaleString("es-ES", { minimumFractionDigits: DECIMALES_DEL_HOTEL, maximumFractionDigits: DECIMALES_DEL_HOTEL });
  return `≈ ${f(h.lat)}, ${f(h.lon)}`;
}

/** El punto en openstreetmap.org (para comprobarlo a ojo). */
export const urlDelHotel = (h: HotelDeLaRespuesta) => `https://www.openstreetmap.org/?mlat=${h.lat}&mlon=${h.lon}#map=17/${h.lat}/${h.lon}`;
