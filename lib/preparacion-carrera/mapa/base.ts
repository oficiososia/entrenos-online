/**
 * LA BASE DEL MAPA DE UNA CARRERA (docs/specs/preparar-carrera/MAPA-RECORRIDO.md §1-§2):
 * el dibujo de OpenFreeMap (agua, verde, vías, ríos, tren y nombres de sitios) de UN
 * encuadre, ya proyectado (Mercator) a un lienzo de `ANCHO_DEL_LIENZO` de ancho y guardado
 * como trazos SVG en `carreras_catalogo.mapa_base` (su columna: en `extra` viajaría en la
 * lista entera del catálogo). Una por tramo con trazado (`bici`, `carrera`) o, si la
 * carrera no tiene ninguno, la de la salida y la meta (`salida_meta`).
 *
 * Aquí: el MODELO guardado y su lector (`mapaBaseDe`), la PROYECCIÓN que comparten la base
 * y lo que se pinta encima (`proyector`), el ENCUADRE (`encuadre`) y qué TESELAS pide
 * (`zoomDelEncuadre`, `teselasDe`). Lo dibuja el script del catálogo
 * (`dibujar-base.ts`); lo lee `plano.ts` al pintar. Puro, sin dependencias: ESPEJO
 * idéntico en entrenos-atleta.
 */
import type { LatLon } from "./trazado";

/** El ancho del lienzo (unidades del `viewBox`); el alto sale del encuadre. */
export const ANCHO_DEL_LIENZO = 1000;
/** Lo que se pide de detalle: el encuadre ocupa ~esto en píxeles de tesela. */
export const PIXELES_OBJETIVO = 600;
/** Teselas por mapa como mucho (con más, un zoom menos). */
export const TESELAS_POR_MAPA = 16;
/** Los zooms que se usan (OpenFreeMap llega al 14). */
export const ZOOM_MINIMO = 6;
export const ZOOM_MAXIMO = 14;
/** Alto / ancho del lienzo por defecto: apaisado o casi cuadrado (la hoja es una página exacta: un mapa alto no cabe). */
export const ASPECTO = { min: 0.6, max: 1 } as const;
/** El de la salida y la meta (sin línea): más apaisado, es un mapa pequeño. */
export const ASPECTO_SALIDA_META = { min: 0.6, max: 0.72 } as const;

export type ClaveDelMapa = "bici" | "carrera" | "salida_meta";
export const CLAVES_DEL_MAPA: readonly ClaveDelMapa[] = ["bici", "carrera", "salida_meta"];

export type ClaseDeVia = "principal" | "secundaria" | "local";

/** Un nombre de sitio (ciudad, pueblo, barrio) ya colocado sin chocar con otro. */
export interface NombreDeLaBase {
  x: number;
  y: number;
  texto: string;
  /** 1 ciudad · 2 pueblo · 3 barrio o aldea. */
  rango: 1 | 2 | 3;
}

/** Tamaño de letra de cada rango de nombre (unidades del lienzo): al colocarlos y al pintarlos. */
export const LETRA_DEL_NOMBRE: Record<NombreDeLaBase["rango"], number> = { 1: 30, 2: 25, 3: 20 };

/** Los colores de Positron (`ESTILOS_DEL_MAPA.claro`), leídos del estilo al dibujar. */
export interface ColoresDeLaBase {
  fondo: string;
  agua: string;
  verde: string;
  via: string;
  via_borde: string;
  via_local: string;
  tren: string;
}

export interface BaseDelMapa {
  /** [oeste, sur, este, norte] en grados. */
  caja: [number, number, number, number];
  ancho: number;
  alto: number;
  zoom: number;
  /** Trazos SVG (`d`) en coordenadas enteras del lienzo. */
  capas: { agua: string; verde: string; rios: string; tren: string; vias: Record<ClaseDeVia, string> };
  nombres: NombreDeLaBase[];
  colores: ColoresDeLaBase;
}

/** `carreras_catalogo.mapa_base`. */
export interface MapaBaseDeLaCarrera {
  version: 1;
  /** AAAA-MM-DD. */
  recogido_at: string;
  /** La plantilla de las teselas de las que sale (con su versión de OpenFreeMap). */
  teselas: string;
  mapas: Partial<Record<ClaveDelMapa, BaseDelMapa>>;
}

/** Los colores si el estilo no los da como texto (los de Positron el 29-11-2026). */
export const COLORES_DE_POSITRON: ColoresDeLaBase = {
  fondo: "rgb(242,243,240)",
  agua: "rgb(194,200,202)",
  verde: "rgb(230,233,229)",
  via: "#fff",
  via_borde: "rgb(213,213,213)",
  via_local: "hsl(0,0%,88%)",
  tren: "#dddddd",
};

/* ── Proyección ──────────────────────────────────────────────────────────── */

/** Mercator normalizado: x e y de 0 a 1 (y hacia abajo), como las teselas. */
export function mercator(lat: number, lon: number): [number, number] {
  const l = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const s = Math.sin((l * Math.PI) / 180);
  return [(lon + 180) / 360, 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)];
}

/** La inversa de `mercator`: [lat, lon]. */
export function desdeMercator(x: number, y: number): LatLon {
  const n = Math.PI - 2 * Math.PI * y;
  return [(180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))), x * 360 - 180];
}

/** De [lat, lon] a coordenadas del lienzo de una base (la misma para la base y lo de encima). */
export function proyector(b: Pick<BaseDelMapa, "caja" | "ancho" | "alto">): (p: LatLon) => [number, number] {
  const [x0, y1] = mercator(b.caja[1], b.caja[0]);
  const [x1, y0] = mercator(b.caja[3], b.caja[2]);
  const sx = b.ancho / (x1 - x0);
  const sy = b.alto / (y1 - y0);
  return (p) => {
    const [x, y] = mercator(p[0], p[1]);
    return [(x - x0) * sx, (y - y0) * sy];
  };
}

/** La inversa de `proyector`: de coordenadas del lienzo a [lat, lon] (lo pintado encima, en el mapa vivo de Nexo). */
export function desproyector(b: Pick<BaseDelMapa, "caja" | "ancho" | "alto">): (x: number, y: number) => LatLon {
  const [x0, y1] = mercator(b.caja[1], b.caja[0]);
  const [x1, y0] = mercator(b.caja[3], b.caja[2]);
  const sx = b.ancho / (x1 - x0);
  const sy = b.alto / (y1 - y0);
  return (x, y) => desdeMercator(x / sx + x0, y / sy + y0);
}

/** Metros por unidad de Mercator normalizado a una latitud. */
const metrosPorUnidad = (lat: number) => 40_075_016.686 * Math.cos((lat * Math.PI) / 180);

/** Lo que mide de lado el encuadre (el lado mayor, en metros). */
export function ladoDelEncuadreM(caja: BaseDelMapa["caja"]): number {
  const [x0, y1] = mercator(caja[1], caja[0]);
  const [x1, y0] = mercator(caja[3], caja[2]);
  return Math.max(x1 - x0, y1 - y0) * metrosPorUnidad((caja[1] + caja[3]) / 2);
}

/* ── Encuadre y teselas ──────────────────────────────────────────────────── */

export interface OpcionesDelEncuadre {
  /** Lado mínimo (m): dos puntos juntos no dan un zoom de portal. */
  ladoMinimoM: number;
  /** Margen alrededor, en parte del lado (0,08 = 8 %). */
  margen?: number;
  /** Alto / ancho permitido (por defecto `ASPECTO`). */
  aspecto?: { min: number; max: number };
}

/** La caja que encuadra los puntos, con margen, lado mínimo y un aspecto entre `ASPECTO.min` y `ASPECTO.max`. */
export function encuadre(puntos: readonly LatLon[], o: OpcionesDelEncuadre): Pick<BaseDelMapa, "caja" | "ancho" | "alto"> | null {
  const validos = puntos.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
  if (validos.length === 0) return null;
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of validos) {
    const [x, y] = mercator(p[0], p[1]);
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  const lat = (validos.reduce((s, p) => s + p[0], 0) / validos.length) as number;
  const minimo = o.ladoMinimoM / metrosPorUnidad(lat);
  const margen = o.margen ?? 0.08;
  let w = Math.max(x1 - x0, 1e-12);
  let h = Math.max(y1 - y0, 1e-12);
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  w = Math.max(w * (1 + 2 * margen), minimo);
  h = Math.max(h * (1 + 2 * margen), minimo);
  const asp = o.aspecto ?? ASPECTO;
  if (h / w < asp.min) h = w * asp.min;
  if (h / w > asp.max) w = h / asp.max;
  const [norte, oeste] = desdeMercator(cx - w / 2, cy - h / 2);
  const [sur, este] = desdeMercator(cx + w / 2, cy + h / 2);
  return { caja: [oeste, sur, este, norte], ancho: ANCHO_DEL_LIENZO, alto: Math.round((ANCHO_DEL_LIENZO * h) / w) };
}

/** El zoom que da ~`PIXELES_OBJETIVO` de ancho al encuadre, sin pasar de `TESELAS_POR_MAPA`. */
export function zoomDelEncuadre(caja: BaseDelMapa["caja"]): number {
  const [x0] = mercator(caja[1], caja[0]);
  const [x1] = mercator(caja[3], caja[2]);
  let z = Math.round(Math.log2(PIXELES_OBJETIVO / ((x1 - x0) * 256)));
  z = Math.max(ZOOM_MINIMO, Math.min(ZOOM_MAXIMO, z));
  while (z > ZOOM_MINIMO && teselasDe(caja, z).length > TESELAS_POR_MAPA) z--;
  return z;
}

/** Las teselas {z, x, y} que cubren el encuadre. */
export function teselasDe(caja: BaseDelMapa["caja"], z: number): Array<{ z: number; x: number; y: number }> {
  const n = 2 ** z;
  const [ax, ay] = mercator(caja[3], caja[0]);
  const [bx, by] = mercator(caja[1], caja[2]);
  const fuera: Array<{ z: number; x: number; y: number }> = [];
  const desdeX = Math.max(0, Math.floor(ax * n));
  const hastaX = Math.min(n - 1, Math.floor(bx * n));
  const desdeY = Math.max(0, Math.floor(ay * n));
  const hastaY = Math.min(n - 1, Math.floor(by * n));
  for (let x = desdeX; x <= hastaX; x++) for (let y = desdeY; y <= hastaY; y++) fuera.push({ z, x, y });
  return fuera;
}

/* ── Leer lo guardado ────────────────────────────────────────────────────── */

const esObjeto = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const txt = (v: unknown): string => (typeof v === "string" ? v : "");
/** Un trazo SVG de los nuestros: solo comandos M/m/l/z, números y espacios (nada que se pueda colar en el HTML). */
const TRAZO = /^[Mmlz0-9 .\-]*$/;
const trazo = (v: unknown): string => (typeof v === "string" && TRAZO.test(v) ? v : "");
/** Un color: `#abc`, `rgb(…)`, `rgba(…)`, `hsl(…)`, `hsla(…)`. */
const COLOR = /^(#[0-9a-fA-F]{3,8}|(rgb|rgba|hsl|hsla)\([0-9.,% ]+\))$/;
const color = (v: unknown, por: string): string => (typeof v === "string" && COLOR.test(v.trim()) ? v.trim() : por);

function baseDe(v: unknown): BaseDelMapa | null {
  if (!esObjeto(v) || !Array.isArray(v.caja) || v.caja.length !== 4 || !esObjeto(v.capas)) return null;
  const caja = v.caja.map(num);
  const ancho = num(v.ancho);
  const alto = num(v.alto);
  const zoom = num(v.zoom);
  if (caja.some((c) => c === null) || !ancho || !alto || zoom === null) return null;
  const c = v.capas;
  const vias = esObjeto(c.vias) ? c.vias : {};
  const co = esObjeto(v.colores) ? v.colores : {};
  const P = COLORES_DE_POSITRON;
  return {
    caja: caja as BaseDelMapa["caja"],
    ancho,
    alto,
    zoom,
    capas: {
      agua: trazo(c.agua),
      verde: trazo(c.verde),
      rios: trazo(c.rios),
      tren: trazo(c.tren),
      vias: { principal: trazo(vias.principal), secundaria: trazo(vias.secundaria), local: trazo(vias.local) },
    },
    nombres: (Array.isArray(v.nombres) ? v.nombres : []).flatMap((n): NombreDeLaBase[] => {
      if (!esObjeto(n)) return [];
      const x = num(n.x);
      const y = num(n.y);
      const texto = txt(n.texto).trim().slice(0, 60);
      const rango = n.rango === 1 || n.rango === 2 || n.rango === 3 ? n.rango : null;
      return x === null || y === null || !texto || !rango ? [] : [{ x, y, texto, rango }];
    }),
    colores: {
      fondo: color(co.fondo, P.fondo),
      agua: color(co.agua, P.agua),
      verde: color(co.verde, P.verde),
      via: color(co.via, P.via),
      via_borde: color(co.via_borde, P.via_borde),
      via_local: color(co.via_local, P.via_local),
      tren: color(co.tren, P.tren),
    },
  };
}

/** `carreras_catalogo.mapa_base` de una fila; `null` si no hay o no se entiende. */
export function mapaBaseDe(v: unknown): MapaBaseDeLaCarrera | null {
  if (!esObjeto(v) || v.version !== 1 || !esObjeto(v.mapas)) return null;
  const mapas: MapaBaseDeLaCarrera["mapas"] = {};
  for (const k of CLAVES_DEL_MAPA) {
    const b = baseDe(v.mapas[k]);
    if (b) mapas[k] = b;
  }
  if (Object.keys(mapas).length === 0) return null;
  return { version: 1, recogido_at: txt(v.recogido_at), teselas: txt(v.teselas), mapas };
}
