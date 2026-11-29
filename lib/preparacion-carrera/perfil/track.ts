/**
 * LEER EL TRACK DE UN RECORRIDO (GPX, KML o TCX) y quedarse con la línea de
 * un tramo. Lo llama `scripts/catalogo/perfiles-de-desnivel.ts` con los
 * ficheros que publica la organización (el KMZ lo abre antes `kmz.ts`, que
 * necesita `node:zlib`) y con la línea de una relación de OSM (`osm-rutas.ts`).
 *
 *   · GPX: el lector de Mis rutas (`lib/rutas/gpx.ts`), sin repetirlo.
 *   · KML: cada `<Placemark>` con `<LineString>` (o `<gx:Track>`) es UNA línea
 *     con su nombre: un Google My Maps del organizador trae a menudo la bici,
 *     la carrera y las boyas en el mismo fichero (Salou, L'Ampolla).
 *   · TCX: los `<Trackpoint>` en orden.
 *
 * ALTITUD QUE NO ES ALTITUD: My Maps exporta todas las cotas a 0 y algunos
 * GPX traen una constante. Una línea cuyas cotas no se mueven medio metro no
 * tiene altitud (`ele: null`): no es «llana», es «sin dato» (irá al DEM).
 *
 * Puro, con su test al lado.
 */
import { distanciaM, esPosicion } from "@/lib/actividades/traza";
import { leerGpx } from "@/lib/rutas/gpx";
import type { PuntoDeRuta } from "@/lib/rutas/forma-de-la-ruta";

export type FormatoDeTrack = "gpx" | "kml" | "tcx";

export interface LineaDelTrack {
  nombre: string | null;
  puntos: PuntoDeRuta[];
}

export type LecturaDelTrack = { ok: true; lineas: LineaDelTrack[]; avisos: string[] } | { ok: false; error: string };

/** El formato por la extensión del fichero; `kmz` hay que abrirlo antes (`kmz.ts`). */
export function formatoDelFichero(nombre: string): FormatoDeTrack | "kmz" | null {
  const ext = /\.([a-z0-9]+)$/i.exec(nombre)?.[1]?.toLowerCase();
  return ext === "gpx" || ext === "kml" || ext === "tcx" || ext === "kmz" ? ext : null;
}

/** Si las cotas no se mueven más que esto en toda la línea, no son cotas (My Maps pone 0). */
const COTA_QUIETA_M = 0.5;

/** Quita la altitud de una línea cuyas cotas son una constante (o casi ninguna existe). */
export function sinCotasFalsas(puntos: readonly PuntoDeRuta[]): PuntoDeRuta[] {
  const cotas = puntos.map((p) => p.ele).filter((e): e is number => e != null && Number.isFinite(e));
  if (cotas.length < 2) return puntos.map((p) => ({ ...p, ele: null }));
  let min = Infinity;
  let max = -Infinity;
  for (const c of cotas) {
    if (c < min) min = c;
    if (c > max) max = c;
  }
  return max - min < COTA_QUIETA_M ? puntos.map((p) => ({ ...p, ele: null })) : [...puntos];
}

const decodificar = (s: string) =>
  s
    .replace(/^\s*<!\[CDATA\[([\s\S]*)\]\]>\s*$/, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();

/** `lon,lat[,alt]` separados por espacios (KML `<coordinates>`). */
function coordenadasKml(texto: string): PuntoDeRuta[] {
  const out: PuntoDeRuta[] = [];
  for (const t of texto.trim().split(/\s+/)) {
    const [lon, lat, alt] = t.split(",").map((x) => Number.parseFloat(x));
    if (!esPosicion(lat, lon)) continue;
    out.push({ lat, lon, ele: alt != null && Number.isFinite(alt) ? alt : null });
  }
  return out;
}

/** `lon lat [alt]` de cada `<gx:coord>`. */
function coordenadasGx(bloque: string): PuntoDeRuta[] {
  const out: PuntoDeRuta[] = [];
  for (const m of bloque.matchAll(/<gx:coord>([^<]+)<\/gx:coord>/g)) {
    const [lon, lat, alt] = m[1].trim().split(/\s+/).map((x) => Number.parseFloat(x));
    if (!esPosicion(lat, lon)) continue;
    out.push({ lat, lon, ele: alt != null && Number.isFinite(alt) ? alt : null });
  }
  return out;
}

function leerKml(texto: string): LecturaDelTrack {
  if (!/<kml\b/i.test(texto)) return { ok: false, error: "No es un KML" };
  const lineas: LineaDelTrack[] = [];
  for (const m of texto.matchAll(/<Placemark\b[\s\S]*?<\/Placemark>/g)) {
    const bloque = m[0];
    const nombre = /<name>([\s\S]*?)<\/name>/.exec(bloque)?.[1];
    const puntos = [
      ...[...bloque.matchAll(/<LineString\b[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>/g)].flatMap((c) => coordenadasKml(c[1])),
      ...coordenadasGx(bloque),
    ];
    if (puntos.length >= 2) lineas.push({ nombre: nombre ? decodificar(nombre).slice(0, 120) || null : null, puntos: sinCotasFalsas(puntos) });
  }
  return lineas.length > 0 ? { ok: true, lineas, avisos: [] } : { ok: false, error: "El KML no trae ninguna línea" };
}

function leerTcx(texto: string): LecturaDelTrack {
  if (!/<TrainingCenterDatabase\b/i.test(texto)) return { ok: false, error: "No es un TCX" };
  const puntos: PuntoDeRuta[] = [];
  for (const m of texto.matchAll(/<Trackpoint\b[\s\S]*?<\/Trackpoint>/g)) {
    const lat = Number.parseFloat(/<LatitudeDegrees>([^<]+)</.exec(m[0])?.[1] ?? "");
    const lon = Number.parseFloat(/<LongitudeDegrees>([^<]+)</.exec(m[0])?.[1] ?? "");
    if (!esPosicion(lat, lon)) continue;
    const alt = Number.parseFloat(/<AltitudeMeters>([^<]+)</.exec(m[0])?.[1] ?? "");
    puntos.push({ lat, lon, ele: Number.isFinite(alt) ? alt : null });
  }
  return puntos.length >= 2 ? { ok: true, lineas: [{ nombre: null, puntos: sinCotasFalsas(puntos) }], avisos: [] } : { ok: false, error: "El TCX no trae una ruta" };
}

export function leerTrack(texto: string, formato: FormatoDeTrack): LecturaDelTrack {
  if (formato === "kml") return leerKml(texto);
  if (formato === "tcx") return leerTcx(texto);
  const r = leerGpx(texto);
  if (!r.ok) return { ok: false, error: r.error };
  return {
    ok: true,
    lineas: [{ nombre: r.ruta.nombre, puntos: sinCotasFalsas(r.ruta.puntos) }],
    avisos: r.sinUsar > 0 ? [`el GPX trae ${r.sinUsar} trozo(s) más que empiezan lejos: no se usan`] : [],
  };
}

/** El largo de una línea (m), por la distancia de `lib/actividades/traza.ts`. */
export function largoDeLaLinea(puntos: readonly PuntoDeRuta[]): number {
  let m = 0;
  for (let i = 1; i < puntos.length; i++) m += distanciaM([puntos[i - 1].lat, puntos[i - 1].lon], [puntos[i].lat, puntos[i].lon]);
  return m;
}

/* ── Qué línea es la de cada tramo ───────────────────────────────────────── */

export type TramoConPerfil = "bici" | "carrera";

const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Palabras del nombre de una línea que dicen de qué tramo es (castellano, catalán, inglés, francés, alemán, italiano). */
const PALABRAS_DEL_TRAMO: Record<TramoConPerfil | "natacion", RegExp> = {
  bici: /\b(bike|bici|bicicleta|cicl|cycl|velo|rad|radstrecke|bicicletta|ciclismo)/,
  carrera: /\b(run\b|running|carrera|cursa|correr|course a pied|lauf|laufstrecke|corsa|podisti|marat)/,
  natacion: /\b(swim|nata|nedar|natation|schwimm|nuoto|boya|buoy)/,
};

/** De qué tramo dice ser una línea por su nombre; `null` si no lo dice (o dice dos). */
export function tramoDelNombre(nombre: string | null): TramoConPerfil | "natacion" | null {
  if (!nombre) return null;
  const n = sinTildes(nombre);
  const de = (Object.keys(PALABRAS_DEL_TRAMO) as Array<keyof typeof PALABRAS_DEL_TRAMO>).filter((k) => PALABRAS_DEL_TRAMO[k].test(n));
  return de.length === 1 ? de[0] : null;
}

/** Un salto mayor que esto entre dos trozos seguidos se cuenta como hueco. */
export const HUECO_ENTRE_TROZOS_M = 50;

const dist = (a: PuntoDeRuta, b: PuntoDeRuta) => distanciaM([a.lat, a.lon], [b.lat, b.lon]);

/**
 * Trozos de línea en su orden, unidos en una: cada uno dado la vuelta si así
 * empalma mejor con lo anterior (el primero, mirando el segundo). Lo usan las
 * vías de una relación de OSM y un KML cortado por kilómetros.
 */
export function encadenar(trozos: ReadonlyArray<readonly PuntoDeRuta[]>): { puntos: PuntoDeRuta[]; huecos: number } | null {
  const t = trozos.filter((x) => x.length >= 2);
  if (t.length === 0) return null;
  let linea: PuntoDeRuta[] = [...t[0]!];
  let huecos = 0;
  for (let k = 1; k < t.length; k++) {
    let trozo = t[k]!;
    const fin = linea.at(-1)!;
    if (k === 1 && Math.min(dist(linea[0]!, trozo[0]!), dist(linea[0]!, trozo.at(-1)!)) < Math.min(dist(fin, trozo[0]!), dist(fin, trozo.at(-1)!))) linea = linea.reverse();
    const ultimo = linea.at(-1)!;
    if (dist(ultimo, trozo.at(-1)!) < dist(ultimo, trozo[0]!)) trozo = [...trozo].reverse();
    if (dist(ultimo, trozo[0]!) > HUECO_ENTRE_TROZOS_M) huecos++;
    linea = linea.concat(dist(ultimo, trozo[0]!) < 1 ? trozo.slice(1) : trozo);
  }
  return { puntos: linea, huecos };
}

/**
 * Un KML cortado por kilómetros (una línea por km, «Km 1» … «Km 42»: así
 * publica Zaragoza su recorrido homologado): los trozos por su número, sin
 * repetidos, encadenados. `null` si el fichero no es así (menos de 10).
 */
export function lineaPorKilometros(lineas: readonly LineaDelTrack[]): LineaDelTrack | null {
  const porKm = new Map<number, PuntoDeRuta[]>();
  for (const l of lineas) {
    const n = /^\s*km\s*(\d{1,3})\s*$/i.exec(l.nombre ?? "")?.[1];
    if (n && !porKm.has(Number(n))) porKm.set(Number(n), l.puntos);
  }
  if (porKm.size < 10) return null;
  const e = encadenar([...porKm.entries()].sort((a, b) => a[0] - b[0]).map(([, p]) => p));
  return e ? { nombre: `por kilómetros (${porKm.size} trozos${e.huecos > 0 ? `, ${e.huecos} huecos` : ""})`, puntos: e.puntos } : null;
}

/**
 * La línea del tramo entre las del fichero: las que por su nombre son de ESE
 * tramo y, si ninguna lo dice, las que no dicen ser de otro (y, si el fichero
 * va cortado por kilómetros, esos trozos unidos). De ellas, la más larga de
 * las que miden lo que tienen que medir (`casa`, si se da) y, si ninguna, la
 * más larga (un My Maps trae flechas y trocitos sueltos): quien llama dirá
 * que no casa.
 */
export function lineaDelTramo(lineas: readonly LineaDelTrack[], tramo: TramoConPerfil, casa?: (largoM: number) => boolean): LineaDelTrack | null {
  const delTramo = lineas.filter((l) => tramoDelNombre(l.nombre) === tramo);
  const sueltas = delTramo.length > 0 ? delTramo : lineas.filter((l) => tramoDelNombre(l.nombre) === null);
  const porKm = delTramo.length > 0 ? null : lineaPorKilometros(sueltas);
  const candidatas = [...sueltas, ...(porKm ? [porKm] : [])].map((l) => ({ l, m: largoDeLaLinea(l.puntos) })).sort((a, b) => b.m - a.m);
  if (candidatas.length === 0) return null;
  return (casa ? candidatas.find((c) => casa(c.m)) : undefined)?.l ?? candidatas[0]!.l;
}
