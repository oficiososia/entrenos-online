/**
 * ORIGINAL; `entrenos-atleta/lib/preparacion-carrera/hotel/mapa-del-hotel.ts` es su
 * ESPEJO idéntico (`npm run espejo:check` del atleta).
 *
 * EL MAPITA PARA CONFIRMAR Y AJUSTAR «MI HOTEL» (nota del dueño, 1-dic): el punto
 * elegido sobre la base PROPIA de la carrera (`carreras_catalogo.mapa_base`, el
 * SVG que ya pintan la guía y el A4: `mapa/base.ts`, `mapa/plano.ts`), con la
 * salida, la meta y la consigna marcadas. SIN teselas de terceros: el navegador
 * no pide nada a nadie al enseñarlo ni al mover el chincheta.
 *
 * Aquí, lo puro:
 *   · `planosParaElHotel`: los planos que se pueden enseñar, del más cerca
 *     (la salida y la meta) al más lejos (el recorrido; la bici solo si no hay
 *     otro), sin hitos, puestos ni sitios cercanos (aquí estorban);
 *   · `planoParaElPunto`: el más cerca que contiene el punto;
 *   · `puntoDelLienzo` / `lienzoDelPunto`: del toque al punto (ya redondeado a
 *     3 decimales, ~110 m: el mismo que se guarda) y al revés;
 *   · `moverConTecla`: las flechas mueven un paso de la rejilla guardada
 *     (0,001°), con Mayúsculas cinco.
 * Lo pinta `components/preparacion-carrera/mapa-del-hotel.tsx` (también espejo).
 */
import { desdeMercator, ladoDelEncuadreM, mercator, type BaseDelMapa, type ClaveDelMapa, type MapaBaseDeLaCarrera } from "../mapa/base";
import { lineasDelMapaDe, planoParaPintar, sitiosDelMapa, type PlanoParaPintar, type PuntoConNombre } from "../mapa/plano";
import { decodificarTrazado } from "../mapa/trazado";

import { DECIMALES_DEL_HOTEL, puntoDelHotel, type HotelDeLaRespuesta } from "./respuesta";

/** Un paso de las flechas: la rejilla del punto guardado (0,001° ≈ 110 m de latitud). */
export const PASO_DEL_HOTEL = 10 ** -DECIMALES_DEL_HOTEL;
/** Con Mayúsculas, tantos pasos. */
export const PASOS_CON_MAYUSCULAS = 5;
/** Lo que se deja de borde (unidades del lienzo) para decir que un punto «está en el mapa». */
export const BORDE_DEL_MAPA = 20;

type PuntoCrudo = { lat?: number | null; lon?: number | null; lugar?: string | null } | null | undefined;

const conNombre = (p: PuntoCrudo): PuntoConNombre | null =>
  p && typeof p.lat === "number" && typeof p.lon === "number" && Number.isFinite(p.lat) && Number.isFinite(p.lon) ? { lat: p.lat, lon: p.lon, lugar: p.lugar ?? null } : null;

/**
 * Los planos para situar el hotel, del más cerca al más lejos. La base de la salida y
 * la meta lleva la línea de la carrera a pie (no en triatlón); la del recorrido, su
 * línea; la de la bici, solo si no hay otra (es enorme y lejos de donde se duerme).
 * Sin base guardada, ninguno (la pantalla se queda con la lista y la distancia).
 */
export function planosParaElHotel(o: {
  extra: unknown;
  mapaBase: MapaBaseDeLaCarrera | null;
  triatlon: boolean;
  logistica: ({ salida?: PuntoCrudo; meta?: PuntoCrudo } & Parameters<typeof sitiosDelMapa>[0]) | null | undefined;
}): PlanoParaPintar[] {
  const mapas = o.mapaBase?.mapas ?? {};
  const lineas = lineasDelMapaDe(o.extra);
  const sitios = sitiosDelMapa(o.logistica);
  const salida = conNombre(o.logistica?.salida);
  const meta = conNombre(o.logistica?.meta);
  const claves: ClaveDelMapa[] = (["salida_meta", "carrera"] as const).filter((k) => mapas[k]);
  if (claves.length === 0 && mapas.bici) claves.push("bici");
  const fuera: PlanoParaPintar[] = [];
  for (const clave of claves) {
    const base = mapas[clave]!;
    const linea = clave === "bici" ? lineas.bici : o.triatlon && clave === "salida_meta" ? undefined : lineas.carrera;
    const trazado = linea ? decodificarTrazado(linea.trazado) : null;
    const conLinea = !!(linea && trazado && trazado.length >= 2);
    const plano = planoParaPintar({
      clave,
      base,
      trazado: conLinea ? trazado : null,
      distancia_km: conLinea ? linea!.distancia_km : null,
      vueltas: conLinea ? linea!.vueltas : 1,
      triatlon: o.triatlon,
      salida,
      meta,
      puestos: [],
      lugares: [],
      trazado_de_osm: conLinea ? linea!.de_osm : false,
      trazado_reconstruido: conLinea ? (linea!.reconstruido ?? false) : false,
      sitios,
    });
    // Sin hitos: aquí se busca una calle, no un km.
    fuera.push({ ...plano, hitos: [], leyenda: { ...plano.leyenda, hitos: false, puestos: [] } });
  }
  return fuera.sort((a, b) => ladoDelEncuadreM(a.base.caja) - ladoDelEncuadreM(b.base.caja));
}

type Lienzo = Pick<BaseDelMapa, "caja" | "ancho" | "alto">;

function escala(b: Lienzo) {
  const [x0, y1] = mercator(b.caja[1], b.caja[0]);
  const [x1, y0] = mercator(b.caja[3], b.caja[2]);
  return { x0, y0, sx: b.ancho / (x1 - x0), sy: b.alto / (y1 - y0) };
}

/** Un punto en el lienzo de una base (puede caer fuera: x o y fuera de 0..ancho/alto). */
export function lienzoDelPunto(b: Lienzo, p: HotelDeLaRespuesta): { x: number; y: number; dentro: boolean } {
  const { x0, y0, sx, sy } = escala(b);
  const [mx, my] = mercator(p.lat, p.lon);
  const x = (mx - x0) * sx;
  const y = (my - y0) * sy;
  return { x, y, dentro: x >= BORDE_DEL_MAPA && x <= b.ancho - BORDE_DEL_MAPA && y >= BORDE_DEL_MAPA && y <= b.alto - BORDE_DEL_MAPA };
}

/** Un toque en el lienzo → el punto que se guardaría (ya redondeado). El toque se lleva dentro del lienzo. */
export function puntoDelLienzo(b: Lienzo, x: number, y: number): HotelDeLaRespuesta | null {
  const { x0, y0, sx, sy } = escala(b);
  const cx = Math.max(0, Math.min(b.ancho, x));
  const cy = Math.max(0, Math.min(b.alto, y));
  const [lat, lon] = desdeMercator(cx / sx + x0, cy / sy + y0);
  return puntoDelHotel(lat, lon);
}

/** El plano más cerca que contiene el punto; si ninguno, el más lejos (el último). -1 sin planos. */
export function planoParaElPunto(planos: ReadonlyArray<{ base: Lienzo }>, p: HotelDeLaRespuesta | null): number {
  if (planos.length === 0) return -1;
  if (!p) return 0;
  const i = planos.findIndex((pl) => lienzoDelPunto(pl.base, p).dentro);
  return i >= 0 ? i : planos.length - 1;
}

/** Hacia dónde queda un punto fuera del lienzo: la flecha en el borde (a `margen` unidades, entera dentro), apuntando a él. */
export function flechaHaciaElPunto(b: Lienzo, p: HotelDeLaRespuesta, margen = 36): { x: number; y: number; grados: number } | null {
  const q = lienzoDelPunto(b, p);
  if (q.dentro) return null;
  const cx = b.ancho / 2;
  const cy = b.alto / 2;
  const dx = q.x - cx;
  const dy = q.y - cy;
  // Del centro hacia el punto, hasta el borde (menos un margen para la flecha).
  const m = Math.min(margen, cx, cy);
  const t = Math.min(dx !== 0 ? (cx - m) / Math.abs(dx) : Infinity, dy !== 0 ? (cy - m) / Math.abs(dy) : Infinity);
  return { x: cx + dx * t, y: cy + dy * t, grados: (Math.atan2(dy, dx) * 180) / Math.PI };
}

const TECLAS: Record<string, [number, number]> = { ArrowUp: [1, 0], ArrowDown: [-1, 0], ArrowRight: [0, 1], ArrowLeft: [0, -1] };

/** Una flecha del teclado → el punto un paso (o cinco, con Mayúsculas) más allá; `null` si no es una flecha. */
export function moverConTecla(p: HotelDeLaRespuesta, tecla: string, mayusculas = false): HotelDeLaRespuesta | null {
  const d = TECLAS[tecla];
  if (!d) return null;
  const n = mayusculas ? PASOS_CON_MAYUSCULAS : 1;
  return puntoDelHotel(p.lat + d[0] * n * PASO_DEL_HOTEL, p.lon + d[1] * n * PASO_DEL_HOTEL);
}

/** Un toque y no un arrastre: se movió menos de esto (px de pantalla). */
export const TOQUE_PX = 8;
export const esUnToque = (dx: number, dy: number) => Math.hypot(dx, dy) < TOQUE_PX;
