/**
 * EL RECORRIDO EN OPENSTREETMAP: una relación `type=route` (route=running,
 * foot, bicycle…) con el nombre de la carrera cerca de su sede, y su línea
 * hecha con sus vías. Lo usa `scripts/catalogo/perfiles-de-desnivel.ts`
 * cuando la organización no publica un track. Datos ODbL: se atribuyen
 * «© OpenStreetMap» (lo pinta la guía con la procedencia `osm_relacion`).
 *
 * NO SE INVENTA: si no hay una relación cuyo nombre lleve TODAS las palabras
 * de uno de los nombres buscados (y la misma distancia: una «media» no es un
 * «maratón»), no hay línea. Y la línea tiene que medir lo que dice la
 * organización (`casarDistancia`), que es el último filtro.
 *
 * Puro: arma las consultas y lee las respuestas; la llamada (1/s, el
 * User-Agent del catálogo) es `../overpass-por-lotes.ts`. Test al lado.
 */
import { esPosicion } from "@/lib/actividades/traza";
import type { PuntoDeRuta } from "@/lib/rutas/forma-de-la-ruta";

import { OVERPASS_TIMEOUT_S } from "../entorno";

import { encadenar, type TramoConPerfil } from "./track";

/** Los valores de `route` que puede ser el recorrido de cada tramo. */
export const RUTAS_DEL_TRAMO: Record<TramoConPerfil, readonly string[]> = {
  carrera: ["running", "foot", "fitness_trail", "hiking"],
  bici: ["bicycle"],
};

/** Radio de búsqueda alrededor de la sede (m): un maratón sale lejos del centro; una bici, más. */
export const RADIO_DE_BUSQUEDA_M: Record<TramoConPerfil, number> = { carrera: 15_000, bici: 40_000 };

export function consultaDeRutas(tramo: TramoConPerfil, lat: number, lon: number, radioM = RADIO_DE_BUSQUEDA_M[tramo]): string {
  if (!esPosicion(lat, lon)) throw new Error(`Coordenadas no válidas: ${lat}, ${lon}`);
  return `[out:json][timeout:${OVERPASS_TIMEOUT_S}];
relation["type"="route"]["route"~"^(${RUTAS_DEL_TRAMO[tramo].join("|")})$"](around:${Math.round(radioM)},${lat.toFixed(6)},${lon.toFixed(6)});
out tags;`;
}

export function consultaDeLaRelacion(id: number): string {
  if (!Number.isInteger(id) || id <= 0) throw new Error(`Relación no válida: ${id}`);
  return `[out:json][timeout:${OVERPASS_TIMEOUT_S}];
relation(${id});
out geom;`;
}

/* ── El nombre ───────────────────────────────────────────────────────────── */

const VACIAS = new Set(["de", "del", "la", "el", "los", "las", "y", "i", "a", "en", "the", "of", "d", "l", "internacional", "international", "edicion", "trofeo"]);
/** Las palabras que dicen «media» en los idiomas del catálogo. */
const MEDIA = new Set(["media", "medio", "mitja", "half", "semi", "21k", "21"]);

export function palabras(texto: string): string[] {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((p) => p.length > 0 && !VACIAS.has(p) && !/^(19|20)\d\d$/.test(p));
}

/** Los nombres de una relación (los de las etiquetas que suelen llevarlo). */
export function nombresDeLaRelacion(tags: Record<string, string> | undefined): string[] {
  if (!tags) return [];
  return ["name", "name:es", "name:ca", "name:eu", "name:gl", "name:en", "official_name", "alt_name", "short_name"].map((k) => tags[k]).filter((x): x is string => !!x);
}

/** ¿Lleva la relación todas las palabras de un nombre buscado, y la misma distancia (media o no)? Cuántas casan (0 = no). */
export function casaElNombre(nombreBuscado: string, nombresDeLaRuta: readonly string[]): number {
  const buscadas = palabras(nombreBuscado);
  if (buscadas.length === 0) return 0;
  const esMedia = buscadas.some((p) => MEDIA.has(p));
  let mejor = 0;
  for (const n of nombresDeLaRuta) {
    const deLaRuta = new Set(palabras(n));
    if ([...deLaRuta].some((p) => MEDIA.has(p)) !== esMedia) continue;
    if (buscadas.every((p) => deLaRuta.has(p))) mejor = Math.max(mejor, buscadas.length);
  }
  return mejor;
}

export interface RelacionCandidata {
  id: number;
  nombre: string;
  tags: Record<string, string>;
}

/** La relación cuyo nombre casa con alguno de los buscados (la que más palabras casa); `null` si ninguna. */
export function elegirRelacion(respuesta: unknown, buscados: readonly string[]): RelacionCandidata | null {
  const elementos = (respuesta as { elements?: Array<{ type?: string; id?: number; tags?: Record<string, string> }> } | null)?.elements ?? [];
  let mejor: { r: RelacionCandidata; puntos: number } | null = null;
  for (const e of elementos) {
    if (e.type !== "relation" || typeof e.id !== "number") continue;
    const nombres = nombresDeLaRelacion(e.tags);
    const puntos = Math.max(0, ...buscados.map((b) => casaElNombre(b, nombres)));
    if (puntos > 0 && (!mejor || puntos > mejor.puntos)) mejor = { r: { id: e.id, nombre: nombres[0] ?? String(e.id), tags: e.tags ?? {} }, puntos };
  }
  return mejor?.r ?? null;
}

/* ── La línea ────────────────────────────────────────────────────────────── */

/**
 * La línea de la relación (`out geom`): sus vías en el orden de la relación,
 * encadenadas (`encadenar`, la misma de un KML cortado por kilómetros). Sin
 * altitud (OSM no la tiene: la pone el DEM). `huecos` cuenta los saltos entre
 * vías seguidas: una relación rota.
 */
export function lineaDeLaRelacion(respuesta: unknown): { puntos: PuntoDeRuta[]; vias: number; huecos: number } | null {
  type Geo = Array<{ lat: number; lon: number }>;
  const rel = (respuesta as { elements?: Array<{ type?: string; members?: Array<{ type?: string; role?: string; geometry?: Geo }> }> } | null)?.elements?.find((e) => e.type === "relation");
  const vias: PuntoDeRuta[][] = (rel?.members ?? [])
    .filter((m) => m.type === "way" && !/platform|stop/.test(m.role ?? "") && Array.isArray(m.geometry))
    .map((m) => m.geometry!.filter((p) => esPosicion(p.lat, p.lon)).map((p) => ({ lat: p.lat, lon: p.lon, ele: null })))
    .filter((g) => g.length >= 2);
  const e = encadenar(vias);
  return e ? { puntos: e.puntos, vias: vias.length, huecos: e.huecos } : null;
}
