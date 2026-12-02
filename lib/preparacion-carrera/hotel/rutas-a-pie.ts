/**
 * LOS TRAYECTOS A PIE DESDE EL HOTEL (`hotel-del-informe.ts`), sobre las calles
 * de OpenStreetMap y con el grafo que ya rehace los recorridos
 * (`perfil/reconstruir-trazado.ts`: `grafoDeOverpass` y su Dijkstra, `alcanzar`).
 * Sin servidor de rutas de nadie (nota del dueño, 30-nov): ni OSRM ni otros.
 *
 *   1. `cajaDelHotel`: la caja que pedir a Overpass, con el hotel, la salida, la
 *      consigna, la meta y un margen para las tiendas, AGRANDADA a una rejilla de
 *      0,01° (~1 km): a Overpass le llega una zona de la ciudad, no el punto.
 *      Si la salida queda a más de `TOPE_A_PIE_M` en línea recta, solo la zona
 *      del hotel (las tiendas) y los trayectos van en línea recta.
 *   2. `consultaDelHotel`: UNA consulta con los supermercados y las farmacias
 *      (los filtros de `entorno.ts`) y las vías (las mismas que el
 *      reconstructor descarta, `FUERA`, más lo que prohíbe el paso a pie).
 *   3. `rutasDesdeElHotel`: el grafo, UN Dijkstra desde el nodo más cercano al
 *      hotel y, para cada destino y cada tienda, los metros por calles (más
 *      el tramo recto hasta y desde la calle). Las tiendas, con
 *      `mapearRespuesta` (entorno.ts: los mismos tipos, nombres y datos).
 *
 * Puro (sin red). La red la pone `calcular.ts`. Test al lado.
 */
import { distanciaM } from "@/lib/actividades/traza";

import { FILTROS, mapearRespuesta, OVERPASS_TIMEOUT_S } from "../entorno";
import type { Logistica } from "../logistica";
import { alcanzar, FUERA, grafoDeOverpass, type GrafoDeCalles } from "../perfil/reconstruir-trazado";
import { DESTINOS_DEL_HOTEL, TOPE_A_PIE_M, type DatosDelHotel, type DestinoDelHotel, type TiendaDelHotel, type TrayectoDelHotel } from "./hotel-del-informe";
import type { HotelDeLaRespuesta } from "./respuesta";

/** El radio de las tiendas alrededor del hotel (m): a un paseo. */
export const RADIO_DE_LAS_TIENDAS_M = 1_200;
/** Dos destinos a menos de esto son el mismo sitio (una fila: «Salida y meta»). */
export const MISMO_SITIO_M = 80;
/** Si el hotel o un destino quedan a más de esto de la calle más cercana, ese camino no se calcula. */
export const LEJOS_DE_LA_CALLE_M = 300;
/** La rejilla de la caja (grados): a Overpass le llega una zona, no el punto. */
const REJILLA = 0.01;
/** Margen alrededor de los destinos (m): las calles para llegar por el otro lado. */
const MARGEN_DESTINO_M = 400;

export interface DestinoConPunto {
  destino: DestinoDelHotel;
  lat: number;
  lon: number;
}

/** La salida, la consigna y la meta de la logística que tienen coordenadas. */
export function destinosDeLaCarrera(l: Logistica | null | undefined): DestinoConPunto[] {
  if (!l) return [];
  const punto = (x: { lat?: number | null; lon?: number | null } | null | undefined) =>
    x && typeof x.lat === "number" && typeof x.lon === "number" && Number.isFinite(x.lat) && Number.isFinite(x.lon) ? { lat: x.lat, lon: x.lon } : null;
  const fuera: DestinoConPunto[] = [];
  for (const d of DESTINOS_DEL_HOTEL) {
    const p = punto(l[d]);
    if (p) fuera.push({ destino: d, ...p });
  }
  return fuera;
}

/** ¿Lo calculado vale para estos destinos? (la logística no se movió). */
export function mismosDestinos(datos: Pick<DatosDelHotel, "trayectos">, destinos: readonly DestinoConPunto[]): boolean {
  const de = new Map(datos.trayectos.flatMap((t) => t.destinos.map((d) => [d, t] as const)));
  if (de.size !== destinos.length) return false;
  return destinos.every((d) => {
    const t = de.get(d.destino);
    return !!t && distanciaM([t.lat, t.lon], [d.lat, d.lon]) < MISMO_SITIO_M / 2;
  });
}

export interface CajaDelHotel {
  sur: number;
  oeste: number;
  norte: number;
  este: number;
  /** false = la salida queda lejos: solo las tiendas, sin caminos a la carrera. */
  conLaCarrera: boolean;
}

const grados = (m: number, lat: number) => ({ dLat: m / 111_320, dLon: m / (111_320 * Math.cos((lat * Math.PI) / 180)) });

/** La caja a pedir: el hotel con sus tiendas y, si se va andando, los destinos; agrandada a la rejilla. */
export function cajaDelHotel(hotel: HotelDeLaRespuesta, destinos: readonly DestinoConPunto[]): CajaDelHotel {
  const salida = destinos.find((d) => d.destino === "salida") ?? destinos[0] ?? null;
  const conLaCarrera = !!salida && distanciaM([hotel.lat, hotel.lon], [salida.lat, salida.lon]) <= TOPE_A_PIE_M;
  const g = grados(RADIO_DE_LAS_TIENDAS_M, hotel.lat);
  let sur = hotel.lat - g.dLat;
  let norte = hotel.lat + g.dLat;
  let oeste = hotel.lon - g.dLon;
  let este = hotel.lon + g.dLon;
  if (conLaCarrera) {
    for (const d of destinos) {
      const m = grados(MARGEN_DESTINO_M, d.lat);
      sur = Math.min(sur, d.lat - m.dLat);
      norte = Math.max(norte, d.lat + m.dLat);
      oeste = Math.min(oeste, d.lon - m.dLon);
      este = Math.max(este, d.lon + m.dLon);
    }
  }
  const abajo = (x: number) => Math.floor(x / REJILLA) * REJILLA;
  const arriba = (x: number) => Math.ceil(x / REJILLA) * REJILLA;
  const r = (x: number) => Math.round(x * 100) / 100;
  return { sur: r(abajo(sur)), oeste: r(abajo(oeste)), norte: r(arriba(norte)), este: r(arriba(este)), conLaCarrera };
}

/** UNA consulta: las tiendas y (con la carrera a pie) las vías con sus nodos. */
export function consultaDelHotel(c: CajaDelHotel): string {
  const caja = [c.sur, c.oeste, c.norte, c.este].map((x) => x.toFixed(2)).join(",");
  const tiendas = [...FILTROS.supermercado, ...FILTROS.farmacia].map((f) => `${f}(${caja});`).join("\n  ");
  // Las tiendas, con su centro; las vías y sus nodos, para el grafo (aunque la salida quede lejos: el camino a las tiendas).
  return `[out:json][timeout:${OVERPASS_TIMEOUT_S}];
(
  ${tiendas}
)->.t;
.t out center tags;
way["highway"]["highway"!~"^(${FUERA})$"]["area"!="yes"]["foot"!~"^(no|private)$"]["access"!~"^(no|private)$"](${caja})->.v;
.v out body qt;
node(w.v);
out skel qt;`;
}

/** Cuántos nodos cercanos se prueban para entrar en la red (el más cercano puede ser una isla: un pantalán, un patio). */
const CANDIDATOS = 40;

/** Los nodos con calles a menos de `LEJOS_DE_LA_CALLE_M` de un punto, del más cercano al más lejano (hasta `CANDIDATOS`). */
function nodosCercanos(g: GrafoDeCalles, lat: number, lon: number): Array<{ nodo: number; m: number }> {
  const fuera: Array<{ nodo: number; m: number }> = [];
  for (const id of g.aristas.keys()) {
    const p = g.nodos.get(id);
    if (!p) continue;
    const m = distanciaM([lat, lon], [p[0], p[1]]);
    if (m <= LEJOS_DE_LA_CALLE_M) fuera.push({ nodo: id, m });
  }
  return fuera.sort((a, b) => a.m - b.m).slice(0, CANDIDATOS);
}

/**
 * De la respuesta de `consultaDelHotel` a lo que va en el informe (sin el trote).
 * `hoy` (AAAA-MM-DD) y `datosOsm` los pone quien llama.
 */
export function rutasDesdeElHotel(json: unknown, hotel: HotelDeLaRespuesta, destinos: readonly DestinoConPunto[], o: { hoy: string; datosOsm: string | null; conLaCarrera: boolean }): DatosDelHotel {
  const g = grafoDeOverpass(json);
  // La salida del hotel: el nodo cercano desde el que se llega a más calles (el más cercano puede ser una isla).
  let origen: { nodo: number; m: number } | null = null;
  let alcance: ReturnType<typeof alcanzar> | null = null;
  for (const c of nodosCercanos(g, hotel.lat, hotel.lon).slice(0, 5)) {
    const a = alcanzar(g, c.nodo, Number.POSITIVE_INFINITY, () => 1);
    if (!alcance || a.metros.size > alcance.metros.size) [origen, alcance] = [c, a];
    if (a.metros.size >= g.aristas.size / 2) break;
  }
  const porCalles = (lat: number, lon: number): number | null => {
    if (!alcance || !origen) return null;
    let mejor: number | null = null;
    for (const fin of nodosCercanos(g, lat, lon)) {
      const m = alcance.metros.get(fin.nodo);
      if (m !== undefined && (mejor === null || m + fin.m < mejor)) mejor = m + fin.m;
    }
    return mejor === null ? null : Math.round(origen.m + mejor);
  };

  // Los destinos en el mismo sitio, juntos (en el orden salida · consigna · meta).
  const grupos: DestinoConPunto[][] = [];
  for (const d of destinos) {
    const g0 = grupos.find((x) => distanciaM([x[0]!.lat, x[0]!.lon], [d.lat, d.lon]) < MISMO_SITIO_M);
    if (g0) g0.push(d);
    else grupos.push([d]);
  }
  const trayectos: TrayectoDelHotel[] = grupos.map((x) => {
    const { lat, lon } = x[0]!;
    return {
      destinos: x.map((d) => d.destino),
      lat,
      lon,
      linea_m: Math.round(distanciaM([hotel.lat, hotel.lon], [lat, lon])),
      calles_m: o.conLaCarrera ? porCalles(lat, lon) : null,
    };
  });

  const tiendas: TiendaDelHotel[] = [];
  for (const tipo of ["supermercado", "farmacia"] as const) {
    const { filas } = mapearRespuesta(json, tipo, { id: "hotel", lat: hotel.lat, lon: hotel.lon }, { radioM: RADIO_DE_LAS_TIENDAS_M, maximo: 12, primeroLosQue: null });
    for (const f of filas) {
      tiendas.push({
        tipo,
        nombre: f.nombre,
        calles_m: porCalles(f.lat, f.lon),
        linea_m: f.distancia_m,
        osm: `${f.osm_tipo}/${f.osm_id}`,
        // Dónde está la tienda (pública): para su enlace al mapa (`enlace-al-mapa.ts`).
        lat: f.lat,
        lon: f.lon,
        ...(f.datos.horario ? { horario: f.datos.horario } : {}),
        ...(f.datos.marca ? { marca: f.datos.marca } : {}),
      });
    }
  }
  return { punto: { ...hotel }, trayectos, tiendas, calculado: o.hoy, datos_osm: o.datosOsm };
}
