// ESPEJO de entrenos-atleta/lib/mapa/geometria.ts — idéntico. Un arreglo aquí debe llevarse allí (y al revés).
/**
 * LA GEOMETRÍA QUE NECESITA EL MAPA (`components/mapa/mapa-base.tsx`): de los
 * puntos `[lat, lng]` de la app (el orden de `lib/actividades/traza.ts`) al
 * GeoJSON que quiere MapLibre (`[lng, lat]`), la caja que encuadra y el dibujo
 * de reserva sin mapa (un SVG con solo las líneas, para un navegador sin
 * WebGL2).
 *
 * PURO, con su test al lado. Lo usan el mapa del recorrido de una actividad,
 * el de un bucle y, en Nexo, el mapa de «Mis rutas».
 */
import type { Feature, FeatureCollection, Geometry, LineString, Point } from "geojson";

/** Un punto como los guarda la app: latitud primero. */
export type PuntoDelMapa = readonly [lat: number, lng: number];

/** `[[oeste, sur], [este, norte]]`, como la pide MapLibre. */
export type CajaDelMapa = [[number, number], [number, number]];

const esPunto = (p: PuntoDelMapa) => Number.isFinite(p[0]) && Number.isFinite(p[1]);

/** La caja que contiene los puntos; `null` sin ninguno válido. */
export function cajaDe(puntos: Iterable<PuntoDelMapa>): CajaDelMapa | null {
  let o = Infinity;
  let s = Infinity;
  let e = -Infinity;
  let n = -Infinity;
  for (const p of puntos) {
    if (!esPunto(p)) continue;
    if (p[1] < o) o = p[1];
    if (p[1] > e) e = p[1];
    if (p[0] < s) s = p[0];
    if (p[0] > n) n = p[0];
  }
  return o === Infinity ? null : [[o, s], [e, n]];
}

/** La caja que contiene a todas; `null` si no hay ninguna. */
export function unirCajas(cajas: Iterable<CajaDelMapa | null | undefined>): CajaDelMapa | null {
  let u: CajaDelMapa | null = null;
  for (const c of cajas) {
    if (!c) continue;
    u = u
      ? [[Math.min(u[0][0], c[0][0]), Math.min(u[0][1], c[0][1])], [Math.max(u[1][0], c[1][0]), Math.max(u[1][1], c[1][1])]]
      : [[c[0][0], c[0][1]], [c[1][0], c[1][1]]];
  }
  return u;
}

/** ¿Las dos cajas son la misma? (para no reencuadrar si no cambió nada). */
export function mismaCaja(a: CajaDelMapa | null, b: CajaDelMapa | null): boolean {
  if (!a || !b) return a === b;
  return a[0][0] === b[0][0] && a[0][1] === b[0][1] && a[1][0] === b[1][0] && a[1][1] === b[1][1];
}

/** Una línea de la app → su `Feature` (con sus propiedades, que el mapa usa para filtrar y colorear). */
export function lineaDelMapa<P extends Record<string, unknown>>(puntos: readonly PuntoDelMapa[], propiedades: P = {} as P): Feature<LineString, P> {
  return {
    type: "Feature",
    properties: propiedades,
    geometry: { type: "LineString", coordinates: puntos.filter(esPunto).map(([lat, lng]) => [lng, lat]) },
  };
}

/** Un punto de la app → su `Feature`. */
export function puntoDelMapa<P extends Record<string, unknown>>(punto: PuntoDelMapa, propiedades: P = {} as P): Feature<Point, P> {
  return { type: "Feature", properties: propiedades, geometry: { type: "Point", coordinates: [punto[1], punto[0]] } };
}

export function coleccionDelMapa<G extends Geometry, P>(features: ReadonlyArray<Feature<G, P>>): FeatureCollection<G, P> {
  return { type: "FeatureCollection", features: [...features] };
}

/**
 * Las líneas de una colección como trazos de SVG dentro de un lienzo de
 * `ancho` × `alto` (con `margen`), en una proyección plana local: el dibujo de
 * reserva cuando no hay WebGL2. `null` si no hay nada que dibujar.
 */
export function trazosDeReserva(
  datos: FeatureCollection | Feature,
  caja: CajaDelMapa,
  ancho: number,
  alto: number,
  margen = 12,
): string[] | null {
  const k = Math.cos((((caja[0][1] + caja[1][1]) / 2) * Math.PI) / 180) || 1;
  const w = Math.max((caja[1][0] - caja[0][0]) * k, 1e-9);
  const h = Math.max(caja[1][1] - caja[0][1], 1e-9);
  const escala = Math.min((ancho - 2 * margen) / w, (alto - 2 * margen) / h);
  if (!(escala > 0) || !Number.isFinite(escala)) return null;
  const x0 = (ancho - w * escala) / 2;
  const y0 = (alto - h * escala) / 2;
  const trazo = (coords: number[][]) =>
    coords
      .map(([lng, lat], i) => `${i === 0 ? "M" : "L"}${(x0 + (lng - caja[0][0]) * k * escala).toFixed(1)} ${(y0 + (caja[1][1] - lat) * escala).toFixed(1)}`)
      .join("");
  const out: string[] = [];
  const features = datos.type === "FeatureCollection" ? datos.features : [datos];
  for (const f of features) {
    const g = f.geometry;
    if (g?.type === "LineString" && g.coordinates.length > 1) out.push(trazo(g.coordinates));
    else if (g?.type === "MultiLineString") for (const l of g.coordinates) if (l.length > 1) out.push(trazo(l));
  }
  return out.length > 0 ? out : null;
}
