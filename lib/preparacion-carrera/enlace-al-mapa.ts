/**
 * NACE AQUÍ y se copia idéntico a Nexo (`entrenos-atleta/lib/preparacion-carrera/enlace-al-mapa.ts`,
 * `npm run espejo:check` del atleta). Un cambio en un lado se lleva al otro en el mismo paso.
 *
 * ABRIR UN SITIO EN GOOGLE MAPS desde el informe, la guía y Nexo (petición del
 * dueño, 1-dic): un enlace por sitio PÚBLICO (la salida, la meta, la consigna,
 * los cajones, los puntos de encuentro, la recogida del dorsal y la feria; y lo
 * del entorno de OpenStreetMap: estaciones, aparcamientos, supermercados,
 * farmacias, urgencias…). Lo pintan `components/preparacion-carrera/enlace-al-mapa.tsx`
 * (el enlace), `logistica-del-informe.tsx`, la guía (`guia-carrera.tsx`) y los
 * bloques de Nexo (`informe-impreso-bloques.tsx`).
 *
 * Las URL son las «Maps URLs» públicas de Google (sin clave, sin seguimiento,
 * sin nada nuestro en ellas):
 *   · un sitio:      https://www.google.com/maps/search/?api=1&query=<lat>,<lon>
 *   · cómo llegar:   https://www.google.com/maps/dir/?api=1&destination=<lat>,<lon>&travelmode=walking
 *     SIN `origin`: el móvil pone su propia ubicación (y nosotros no ponemos ninguna).
 *   · sin coordenadas, la dirección PUBLICADA por la organización (dorsal, feria),
 *     como texto: https://www.google.com/maps/search/?api=1&query=<dirección>
 * Las coordenadas, con `DECIMALES` (≈1 m: un sitio público no necesita más).
 *
 * PRIVACIDAD (RGPD art. 5.1.c y 25, lo conservador): aquí solo entran sitios
 * públicos. EL HOTEL DE LA PERSONA NUNCA va en una URL: ni de origen, ni como
 * sitio (los trayectos «desde tu hotel» enlazan el DESTINO, que es de la
 * carrera; las tiendas de cerca, la tienda). El PDF no pide nada a Google:
 * son enlaces que solo se abren si la persona los pulsa.
 *
 * Puro: sin red ni reloj.
 */

import type { Logistica } from "./logistica";

/** Cuántos decimales llevan las coordenadas de un sitio público (5 ≈ 1,1 m). */
export const DECIMALES = 5;

const BUSCAR = "https://www.google.com/maps/search/?api=1&query=";
const LLEGAR = "https://www.google.com/maps/dir/?api=1&destination=";
/** Lo más largo que se manda como texto (una dirección no pasa de esto). */
const TOPE_DEL_TEXTO = 200;

export interface Coordenadas {
  lat?: number | null;
  lon?: number | null;
}

/** Un enlace al mapa con su rótulo: «Cómo llegar» (andando, desde donde estés) o «Mapa» (el sitio). */
export interface EnlaceAlMapa {
  url: string;
  texto: "Cómo llegar" | "Mapa";
}

const redondear = (x: number) => String(Math.round(x * 10 ** DECIMALES) / 10 ** DECIMALES);

/** «39.45663,-0.35576» (con la coma escapada); null si no son unas coordenadas (o son el 0,0 de un dato vacío). */
function enTexto(p: Coordenadas | null | undefined): string | null {
  const lat = p?.lat;
  const lon = p?.lon;
  if (typeof lat !== "number" || typeof lon !== "number" || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0)) return null;
  return `${redondear(lat)}%2C${redondear(lon)}`;
}

/** El sitio en el mapa (una chincheta en esas coordenadas); null sin coordenadas. */
export function urlDelSitio(p: Coordenadas | null | undefined): string | null {
  const q = enTexto(p);
  return q ? `${BUSCAR}${q}` : null;
}

/** Cómo llegar andando a esas coordenadas desde donde esté el móvil (sin origen); null sin coordenadas. */
export function urlParaLlegar(p: Coordenadas | null | undefined): string | null {
  const q = enTexto(p);
  return q ? `${LLEGAR}${q}&travelmode=walking` : null;
}

const sinAcentos = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Una dirección PUBLICADA (por la organización) como búsqueda: sin lo que va entre
 * paréntesis (« (acceso en Metrovalencia línea 4)»), y con la ciudad al final si
 * el texto no la dice (que «Feria del Corredor» no lleve a otra ciudad). Null si
 * queda vacía o es demasiado larga para ser una dirección.
 */
export function urlDeLaDireccion(texto: string | null | undefined, ciudad?: string | null): string | null {
  const limpio = (texto ?? "").replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").replace(/[\s,·.;:]+$/, "").trim();
  if (!limpio) return null;
  const c = (ciudad ?? "").trim();
  const conCiudad = c && !sinAcentos(limpio).includes(sinAcentos(c)) ? `${limpio}, ${c}` : limpio;
  if (conCiudad.length > TOPE_DEL_TEXTO) return null;
  return `${BUSCAR}${encodeURIComponent(conCiudad)}`;
}

const llegar = (p: Coordenadas | null | undefined): EnlaceAlMapa | null => {
  const url = urlParaLlegar(p);
  return url ? { url, texto: "Cómo llegar" } : null;
};
const sitio = (url: string | null): EnlaceAlMapa | null => (url ? { url, texto: "Mapa" } : null);

/** «Mapa» de un sitio con coordenadas (el entorno de OSM, una tienda). */
export const enlaceDelSitio = (p: Coordenadas | null | undefined): EnlaceAlMapa | null => sitio(urlDelSitio(p));

/** «Cómo llegar» a un sitio con coordenadas (de la carrera: la salida, la meta…). */
export const enlaceParaLlegar = llegar;

/** Los enlaces de la logística de la carrera, por sitio (`null` = no se enlaza). */
export interface EnlacesDeLaLogistica {
  salida: EnlaceAlMapa | null;
  meta: EnlaceAlMapa | null;
  consigna: EnlaceAlMapa | null;
  cajones: EnlaceAlMapa | null;
  dorsal: EnlaceAlMapa | null;
  feria: EnlaceAlMapa | null;
  /** Por el `nombre` del punto («A», «B»…). */
  encuentro: Record<string, EnlaceAlMapa | null>;
}

/**
 * Lo que se enlaza de la logística, en UN sitio (lo usan el informe, la guía y
 * Nexo): con coordenadas, «Cómo llegar» andando; la recogida del dorsal y la
 * feria (sin coordenadas: el catálogo no las sitúa), su dirección publicada
 * como búsqueda. La consigna o los cajones sin coordenadas NO se buscan por su
 * texto («junto a la zona de salida, sitio exacto sin publicar» no es un sitio).
 */
export function enlacesDeLaLogistica(l: Logistica | null | undefined, ciudad?: string | null): EnlacesDeLaLogistica {
  const encuentro: Record<string, EnlaceAlMapa | null> = {};
  for (const p of l?.encuentro?.puntos ?? []) encuentro[p.nombre] = llegar(p);
  return {
    salida: llegar(l?.salida),
    meta: llegar(l?.meta),
    consigna: llegar(l?.consigna),
    cajones: llegar(l?.cajones),
    dorsal: l?.dorsal ? sitio(urlDeLaDireccion(l.dorsal.direccion ?? l.dorsal.lugar, ciudad)) : null,
    feria: l?.feria ? sitio(urlDeLaDireccion(l.feria.lugar ?? l.feria.nombre, ciudad)) : null,
    encuentro,
  };
}
