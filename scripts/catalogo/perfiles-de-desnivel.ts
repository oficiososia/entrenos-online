/**
 * scripts/catalogo/perfiles-de-desnivel.ts — EL PERFIL DE DESNIVEL de cada
 * carrera del catálogo (bici y carrera a pie), para la hoja «El recorrido» de
 * la guía. Junta, por carrera y tramo:
 *
 *   1. las CIFRAS OFICIALES que la investigación leyó en la web, la guía o el
 *      certificado de la organización (ficheros JSON de `--datos`: una lista
 *      de `{ clave, disciplinas: { bici|carrera: { desnivel_positivo_m,
 *      desnivel_negativo_m, altitud_min_m, altitud_max_m, vueltas, track,
 *      track_url, fuente_url, cita } }, web_oficial?, osm_busqueda? }`);
 *   2. el TRACK del organizador (GPX, KML, KMZ o TCX, en `track`); si no hay, el
 *      TRAZADO RECONSTRUIDO sobre las calles de OSM con la descripción oficial km a km
 *      (`reconstruccion`, `lib/preparacion-carrera/perfil/reconstruir-trazado.ts`,
 *      MAPA-RECORRIDO.md §7: si no mide la distancia oficial ±2 % o no empieza y acaba
 *      en la salida y la meta de la logística, NO se publica); y si tampoco, la relación
 *      de OpenStreetMap con su nombre cerca de la sede;
 *   3. la altitud: la del track si el DEM la confirma (una llamada) y, si no la
 *      trae o no es de fiar, la del DEM (OpenTopoData, gratis);
 *
 * y calcula el perfil con `lib/preparacion-carrera/perfil/` (lo oficial manda;
 * lo calculado queda de contraste). NUNCA Strava, Wikiloc ni Garmin.
 *
 * Y EL MAPA DEL RECORRIDO (docs/specs/preparar-carrera/MAPA-RECORRIDO.md): la misma
 * línea simplificada (`trazado`, Douglas-Peucker, polilínea codificada) y, por tramo
 * con línea o, sin ninguna, para la salida y la meta de la logística, la BASE del
 * mapa dibujada de las teselas de OpenFreeMap (`scripts/catalogo/teselas.ts`: de una
 * en una, con caché en `<salida>/cache-teselas/` y tope por pasada `--tope-teselas`,
 * como piden sus condiciones). `--sin-mapa` no pide ninguna tesela.
 *
 * POR DEFECTO NO ESCRIBE: lee el catálogo (solo SELECT), calcula y deja en
 * `--salida` un informe legible (`informe.txt`), el resultado (`perfiles.json`) y
 * las bases de los mapas (`mapas.json`; `scripts/guia-carrera/generar.ts --mapa=` las
 * pinta sin escribir nada).
 * La caché del DEM (`cache-dem.json`) se guarda ahí: repetir no gasta llamadas.
 *
 * Con `--apply` escribe en `carreras_catalogo`, por fila (clave + edición):
 *   · `extra.altimetria.{bici,carrera}` — el perfil, sus cifras y su
 *     procedencia. NO en `recorrido.<tramo>.perfil`: ese campo ya existe y es
 *     la palabra de la organización («Flat», «Hilly»), y `recorrido` viaja
 *     entero a la IA, al chat y a la comprobación de cifras de las enmiendas
 *     (200 altitudes ahí serían tokens pagados y números «citables» falsos). Con
 *     su `trazado` (la línea del mapa), fuera de la IA por lo mismo;
 *   · `mapa_base` (su columna, migración 38: en `extra` viajaría en la lista
 *     entera del catálogo) — las bases de los mapas, si se dibujaron;
 *   · `recorrido.<tramo>.desnivel_positivo_m` con la cifra OFICIAL, solo si
 *     está vacío (nunca se pisa), y su `fuentes["recorrido.<tramo>.desnivel_positivo_m"]`;
 *   · `web_oficial` solo donde es null, con lo que dio la investigación si es
 *     un dominio limpio (sin «no verificada», «probable»…).
 *
 * Credenciales (del entorno, nunca se imprimen): `NEXT_PUBLIC_SUPABASE_URL` y
 * `SUPABASE_SERVICE_ROLE_KEY`, como `scripts/importar-entorno-carreras.ts`.
 *
 * USO:
 *   npx tsx --env-file=.env.local --tsconfig scripts/eval/tsconfig.json scripts/catalogo/perfiles-de-desnivel.ts --datos=<carpeta>
 *   … --claves=maraton-toledo,im-barcelona   (solo esas)
 *   … --edicion=2027 --salida=<carpeta> --tope-dem=800 --sin-osm --sin-dem --sin-mapa --tope-teselas=3000 --sin-reconstruir
 *
 * La reconstrucción pide las calles a Overpass UNA vez por carrera y tramo y las guarda en
 * `<salida>/cache-osm/` (repetir no pide nada).
 *   … --apply                                (escribe; revisa antes la pasada en seco)
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";

import { createClient } from "@supabase/supabase-js";

import { logisticaDesdeJson, puntoDeSalida, type Logistica } from "@/lib/preparacion-carrera/logistica";
import { ASPECTO, ASPECTO_SALIDA_META, encuadre, teselasDe, zoomDelEncuadre, COLORES_DE_POSITRON, type BaseDelMapa, type ClaveDelMapa, type MapaBaseDeLaCarrera } from "@/lib/preparacion-carrera/mapa/base";
import { coloresDelEstilo, dibujarBase, type TeselaLeida } from "@/lib/preparacion-carrera/mapa/dibujar-base";
import { COLUMNA_DEL_MAPA_BASE } from "@/lib/preparacion-carrera/mapa/mapa-base-queries";
import { leerTesela } from "@/lib/preparacion-carrera/mapa/mvt";
import { SITIOS_EN_EL_MAPA, sitiosDelMapa, TIPOS_EN_EL_MAPA } from "@/lib/preparacion-carrera/mapa/plano";
import { codificarTrazado, decodificarTrazado, metrosEntre, simplificarTrazado, type LatLon } from "@/lib/preparacion-carrera/mapa/trazado";
import { TABLAS_PREPARAR, type Recorrido, type TramoDelRecorrido } from "@/lib/preparacion-carrera/modelo";
import { preguntaAOverpass, type PreguntaAOverpass } from "@/lib/preparacion-carrera/overpass-por-lotes";
import {
  casarDistancia,
  CLAVE_EN_EXTRA,
  combinarAltimetria,
  conCotasDelDem,
  contrastarCotas,
  METODO_DEL_DESNIVEL,
  muestraParaContrastar,
  perfilCalculado,
  puntosParaElDem,
  type AltimetriaDeLaCarrera,
  type CifrasOficiales,
  type FuenteDelTrack,
  type PerfilCalculado,
} from "@/lib/preparacion-carrera/perfil/altimetria";
import { clienteDelDem, DEM } from "@/lib/preparacion-carrera/perfil/dem";
import { consultaDeLasCalles, descripcionDesdeJson, grafoDeOverpass, RADIO_DE_LAS_CALLES_M, reconstruirTrazado } from "@/lib/preparacion-carrera/perfil/reconstruir-trazado";
import { kmlDelKmz } from "@/lib/preparacion-carrera/perfil/kmz";
import { consultaDeLaRelacion, consultaDeRutas, elegirRelacion, lineaDeLaRelacion } from "@/lib/preparacion-carrera/perfil/osm-rutas";
import { formatoDelFichero, largoDeLaLinea, leerTrack, lineaDelTramo, type TramoConPerfil } from "@/lib/preparacion-carrera/perfil/track";
import { distanciaDelMotor, ES_TRIATLON, METROS_DE_CARRERA, type DistanciaDelMotor } from "@/lib/preparacion-carrera/reglas";
import type { PuntoDeRuta } from "@/lib/rutas/forma-de-la-ruta";

import { clienteDeTeselas, TOPE_DE_OPENFREEMAP, type ClienteDeTeselas } from "./teselas";

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const bandera = (k: string) => process.argv.includes(`--${k}`);
const APPLY = bandera("apply");
const EDICION = Number(arg("edicion") ?? "2027");
const DATOS = arg("datos") ? resolve(arg("datos")!) : null;
const SALIDA = resolve(arg("salida") ?? join(DATOS ?? ".", "resultado"));
const SIN_OSM = bandera("sin-osm");
const SIN_DEM = bandera("sin-dem");
const TOPE_DEM = Number(arg("tope-dem") ?? "800");
const SIN_MAPA = bandera("sin-mapa");
const SIN_RECONSTRUIR = bandera("sin-reconstruir");
const TOPE_TESELAS = Number(arg("tope-teselas") ?? String(TOPE_DE_OPENFREEMAP.teselas));
/** Las capas de la tesela que dibuja la base (`dibujar-base.ts`); las demás ni se leen. */
const CAPAS_DE_LA_BASE = new Set(["water", "park", "landcover", "waterway", "transportation", "place"]);
/** El lado mínimo de cada mapa (m): el de un tramo y el de la salida y la meta. */
const LADO_MINIMO_M = { tramo: 1_500, salida_meta: 1_600 } as const;
/** Sitios cercanos que encuadra el mapa de la salida y la meta: a menos de esto de la salida. */
const SITIOS_HASTA_M = 2_500;
const HOY = new Date().toISOString().slice(0, 10);

/** Fuentes que no se usan nunca (licencia o fiabilidad: decisión del dueño). */
const PROHIBIDAS = /strava\.|wikiloc\.|garmin\.|connect\.garmin/i;
/** Fichas de las que no hay certeza de que el número sea el de su etiqueta (investigación del 29-nov-2026). */
const DUDOSAS = /challengefamily\.com/i;
/** Lo que la investigación dijo de un track y tiene que acompañarlo (29-nov-2026). */
const NOTAS_DEL_TRACK: Record<string, string> = {
  "challenge-almere-amsterdam": "la organización enlaza una «ruta de entrenamiento», no el track de la carrera",
};
/** Distancias de los tramos de un triatlón si la ficha no las trae (las del formato). */
const TRAMOS_TIPICOS_M: Partial<Record<DistanciaDelMotor, Record<TramoConPerfil, number>>> = {
  sprint: { bici: 20_000, carrera: 5_000 },
  olympic: { bici: 40_000, carrera: 10_000 },
  "70.3": { bici: 90_000, carrera: 21_097.5 },
  ironman: { bici: 180_000, carrera: 42_195 },
};

/* ── Lo que entra ────────────────────────────────────────────────────────── */

interface DisciplinaInvestigada {
  desnivel_positivo_m?: number | null;
  desnivel_negativo_m?: number | null;
  altitud_min_m?: number | null;
  altitud_max_m?: number | null;
  vueltas?: number | null;
  track?: string | null;
  track_url?: string | null;
  fuente_url?: string | null;
  cita?: string | null;
  /** La descripción oficial km a km para reconstruir la línea (`reconstruir-trazado.ts`). */
  reconstruccion?: unknown;
}

interface Investigada {
  clave: string;
  fichero: string;
  disciplinas: Partial<Record<TramoConPerfil | "natacion", DisciplinaInvestigada>>;
  web_oficial?: string | null;
  osm_busqueda?: string[];
}

interface FilaDelCatalogo {
  id: string;
  clave: string;
  edicion: number;
  nombre: string;
  distancia: string | null;
  lat: number | null;
  lon: number | null;
  web_oficial: string | null;
  recorrido: Recorrido | null;
  extra: Record<string, unknown> | null;
  fuentes: Record<string, string> | null;
  logistica?: unknown;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

function leerInvestigacion(carpeta: string): Map<string, Investigada[]> {
  const por = new Map<string, Investigada[]>();
  for (const f of readdirSync(carpeta).filter((x) => x.endsWith(".json"))) {
    let json: unknown;
    try {
      json = JSON.parse(readFileSync(join(carpeta, f), "utf8"));
    } catch {
      continue;
    }
    if (!Array.isArray(json)) continue;
    for (const x of json) {
      if (!x || typeof x !== "object" || typeof x.clave !== "string" || !x.disciplinas || typeof x.disciplinas !== "object") continue;
      por.set(x.clave, [...(por.get(x.clave) ?? []), { ...(x as Investigada), fichero: f }]);
    }
  }
  return por;
}

/** Las cifras oficiales de un tramo (la mejor de los ficheros: las seguras antes que las dudosas). */
function oficialesDe(investigadas: readonly Investigada[], tramo: TramoConPerfil): CifrasOficiales | null {
  const todas = investigadas
    .map((i) => i.disciplinas[tramo])
    .filter((d): d is DisciplinaInvestigada => !!d && !PROHIBIDAS.test(d.fuente_url ?? ""))
    .map(
      (d): CifrasOficiales => ({
        subida_m: num(d.desnivel_positivo_m),
        bajada_m: num(d.desnivel_negativo_m),
        min_m: num(d.altitud_min_m),
        max_m: num(d.altitud_max_m),
        calidad: DUDOSAS.test(d.fuente_url ?? "") ? "oficial_dudosa" : "oficial",
        url: d.fuente_url ?? null,
        cita: d.cita ?? null,
      }),
    )
    .filter((c) => c.subida_m != null || c.bajada_m != null || c.min_m != null || c.max_m != null);
  return todas.find((c) => c.calidad === "oficial") ?? todas[0] ?? null;
}

const FUENTE_POR_FORMATO: Record<string, FuenteDelTrack> = { gpx: "organizador_gpx", kml: "organizador_kml", kmz: "organizador_kmz", tcx: "organizador_tcx" };

/** El track del organizador de un tramo: el fichero, su línea y de dónde viene. */
function trackDelOrganizador(investigadas: readonly Investigada[], tramo: TramoConPerfil, casa: (largoM: number) => boolean): { puntos: PuntoDeRuta[]; fuente: FuenteDelTrack; url: string | null; avisos: string[] } | null {
  for (const i of investigadas) {
    const d = i.disciplinas[tramo];
    if (!d?.track || PROHIBIDAS.test(d.track_url ?? "")) continue;
    const ruta = d.track.replace(/\\/g, "/");
    if (!existsSync(ruta)) continue;
    const formato = formatoDelFichero(ruta);
    if (!formato) continue;
    const texto = formato === "kmz" ? kmlDelKmz(readFileSync(ruta)) : readFileSync(ruta, "utf8");
    const l = leerTrack(texto, formato === "kmz" ? "kml" : formato);
    if (!l.ok) return { puntos: [], fuente: FUENTE_POR_FORMATO[formato]!, url: d.track_url ?? null, avisos: [`${basename(ruta)}: ${l.error}`] };
    const linea = lineaDelTramo(l.lineas, tramo, casa);
    const avisos = [...l.avisos];
    if (l.lineas.length > 1) avisos.push(`${basename(ruta)} trae ${l.lineas.length} líneas; se usa «${linea?.nombre ?? "sin nombre"}»`);
    if (!linea) return { puntos: [], fuente: FUENTE_POR_FORMATO[formato]!, url: d.track_url ?? null, avisos: [...avisos, "ninguna línea es de este tramo"] };
    return { puntos: linea.puntos, fuente: FUENTE_POR_FORMATO[formato]!, url: d.track_url ?? null, avisos };
  }
  return null;
}

/** La distancia oficial del tramo (la ficha; si no, la del formato). */
function distanciaEsperada(c: FilaDelCatalogo, tramo: TramoConPerfil): number | null {
  const ficha = num(c.recorrido?.[tramo]?.distancia_m);
  if (ficha) return ficha;
  const d = distanciaDelMotor(c.distancia);
  if (!d) return null;
  return ES_TRIATLON[d] ? (TRAMOS_TIPICOS_M[d]?.[tramo] ?? null) : tramo === "carrera" ? (METROS_DE_CARRERA[d] ?? null) : null;
}

const tramosDe = (c: FilaDelCatalogo): TramoConPerfil[] => {
  const d = distanciaDelMotor(c.distancia);
  return d && ES_TRIATLON[d] ? ["bici", "carrera"] : ["carrera"];
};

/** `web_oficial` de la investigación, si es un dominio limpio sin dudas. */
function webLimpia(v: string | null | undefined): string | null {
  if (!v || /no verific|probable|no confirm|no localiz|sin web|no resuelve|no buscada/i.test(v)) return null;
  const t = v.trim().split(/\s+/)[0]!;
  if (!/^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/[^\s]*)?$/i.test(t)) return null;
  return t.startsWith("http") ? t : `https://${t}`;
}

/* ── Lo que sale ─────────────────────────────────────────────────────────── */

interface ResultadoDelTramo {
  tramo: TramoConPerfil;
  estado: "oficial" | "calculado" | "sin_perfil";
  altimetria: AltimetriaDeLaCarrera[TramoConPerfil] | null;
  avisos: string[];
  descartada: CifrasOficiales | null;
}

interface ResultadoDeLaCarrera {
  clave: string;
  edicion: number;
  nombre: string;
  en_catalogo: boolean;
  tramos: ResultadoDelTramo[];
  web_oficial_nueva: string | null;
  /** Las bases de los mapas (`carreras_catalogo.mapa_base`); `null` sin ninguna. */
  mapa_base?: MapaBaseDeLaCarrera | null;
  mapa_avisos?: string[];
}

/* ── El mapa ─────────────────────────────────────────────────────────────── */

/** Un punto de la logística (salida o meta) con coordenadas, o `null`. */
function puntoDeLaLogistica(l: unknown, k: "salida" | "meta"): LatLon | null {
  const p = (l as Logistica | null | undefined)?.[k];
  return p && typeof p.lat === "number" && typeof p.lon === "number" ? [p.lat, p.lon] : null;
}

/** Dibuja una base: el zoom, sus teselas (de una en una, por el cliente) y el dibujo. */
async function dibujarUna(teselas: ClienteDeTeselas, puntos: readonly LatLon[], ladoMinimoM: number, margen: number, aspecto: { min: number; max: number }): Promise<BaseDelMapa | null> {
  const e = encuadre(puntos, { ladoMinimoM, margen, aspecto });
  if (!e) return null;
  const zoom = zoomDelEncuadre(e.caja);
  const leidas: TeselaLeida[] = [];
  for (const t of teselasDe(e.caja, zoom)) {
    const b = await teselas.pedir(t.z, t.x, t.y);
    leidas.push({ ...t, capas: b.length > 0 ? leerTesela(b, CAPAS_DE_LA_BASE) : {} });
  }
  return dibujarBase({ ...e, zoom, teselas: leidas, colores: coloresDelEstilo(teselas.estilo, COLORES_DE_POSITRON) });
}

/** Las bases de una carrera: una por tramo con trazado o, sin ninguno, la de la salida y la meta. */
async function basesDeLaCarrera(
  c: FilaDelCatalogo,
  tramos: readonly ResultadoDelTramo[],
  teselas: ClienteDeTeselas,
  sitios: (c: FilaDelCatalogo) => Promise<LatLon[]>,
): Promise<{ mapa: MapaBaseDeLaCarrera | null; avisos: string[] }> {
  const avisos: string[] = [];
  const mapas: Partial<Record<ClaveDelMapa, BaseDelMapa>> = {};
  for (const t of tramos) {
    const linea = t.altimetria?.trazado ? decodificarTrazado(t.altimetria.trazado) : null;
    if (!linea || linea.length < 2) continue;
    const b = await dibujarUna(teselas, linea, LADO_MINIMO_M.tramo, 0.06, ASPECTO);
    if (b) mapas[t.tramo] = b;
  }
  // Los sitios de la logística situados (consigna, cajones, encuentro): con ellos también va el mapa de la salida y la meta.
  const deLaLogistica = sitiosDelMapa(logisticaDesdeJson(c.logistica).logistica).map((s): LatLon => [s.lat, s.lon]);
  if (Object.keys(mapas).length === 0 || deLaLogistica.length > 0) {
    const salida = puntoDeLaLogistica(c.logistica, "salida");
    const meta = puntoDeLaLogistica(c.logistica, "meta");
    const extremos = [salida, meta].filter((p): p is LatLon => !!p);
    if (extremos.length === 0) avisos.push("sin trazado ni salida/meta en la logística: sin mapa (no se inventa)");
    else {
      const cerca = [...deLaLogistica, ...(await sitios(c))].filter((p) => metrosEntre(p, extremos[0]!) <= SITIOS_HASTA_M);
      const b = await dibujarUna(teselas, [...extremos, ...cerca], LADO_MINIMO_M.salida_meta, 0.12, ASPECTO_SALIDA_META);
      if (b) mapas.salida_meta = b;
    }
  }
  if (Object.keys(mapas).length === 0) return { mapa: null, avisos };
  return { mapa: { version: 1, recogido_at: HOY, teselas: teselas.plantilla, mapas }, avisos };
}

/* ── El trazado reconstruido ─────────────────────────────────────────────── */

/**
 * La línea rehecha sobre las calles de OSM con la descripción oficial del tramo (si la
 * investigación la trae). Las calles, de Overpass UNA vez (caché en `cache-osm/`).
 */
async function lineaReconstruida(
  c: FilaDelCatalogo,
  inv: readonly Investigada[],
  tramo: TramoConPerfil,
  overpass: PreguntaAOverpass,
): Promise<{ linea: { puntos: PuntoDeRuta[]; fuente: FuenteDelTrack; url: string | null } | null; nota: string | null; avisos: string[] } | null> {
  const crudo = inv.map((i) => i.disciplinas[tramo]?.reconstruccion).find((x) => x != null);
  if (!crudo) return null;
  const d = descripcionDesdeJson(crudo);
  if (!d.descripcion) return { linea: null, nota: null, avisos: [`reconstrucción: descripción no válida (${d.error})`] };
  const l = logisticaDesdeJson(c.logistica).logistica;
  const salida = l?.salida?.lat != null && l.salida.lon != null ? ([l.salida.lat, l.salida.lon] as LatLon) : null;
  const meta = l?.meta?.lat != null && l.meta.lon != null ? ([l.meta.lat, l.meta.lon] as LatLon) : null;
  const centro = salida ?? (c.lat != null && c.lon != null ? ([c.lat, c.lon] as LatLon) : null);
  if (!centro) return { linea: null, nota: null, avisos: ["reconstrucción: sin coordenadas de la salida ni de la sede"] };
  const carpeta = join(SALIDA, "cache-osm");
  mkdirSync(carpeta, { recursive: true });
  const ruta = join(carpeta, `${c.clave}-${c.edicion}-${tramo}.json`);
  let calles: unknown;
  if (existsSync(ruta)) calles = JSON.parse(readFileSync(ruta, "utf8"));
  else {
    calles = await overpass(consultaDeLasCalles(centro[0], centro[1], d.descripcion.radio_m ?? RADIO_DE_LAS_CALLES_M));
    writeFileSync(ruta, JSON.stringify(calles));
  }
  const r = reconstruirTrazado({ grafo: grafoDeOverpass(calles), descripcion: d.descripcion, salida, meta });
  if (!r.ok) return { linea: null, nota: null, avisos: [...r.avisos.map((a) => `reconstrucción: ${a}`), `reconstrucción NO SE PUBLICA: ${r.motivo}`] };
  const km = (r.distancia_m / 1000).toFixed(2);
  const peores = [...r.residuos].sort((a, b) => Math.abs(b.error_m) - Math.abs(a.error_m)).slice(0, 3);
  return {
    linea: { puntos: r.puntos.map(([lat, lon]) => ({ lat, lon, ele: null })), fuente: "osm_reconstruido", url: d.descripcion.fuente_url },
    nota: `trazado reconstruido sobre calles de OpenStreetMap con la descripción oficial${d.descripcion.cita ? ` («${d.descripcion.cita}»)` : ""}: mide ${km} km`,
    avisos: [
      `reconstrucción: ${km} km (oficial ${d.descripcion.distancia_km}) · salida a ${r.salida_m} m y meta a ${r.meta_m} m de la logística · peores km: ${peores.map((x) => `${x.desde_km}→${x.hasta_km} ${x.error_m > 0 ? "+" : ""}${x.error_m} m`).join(", ")}`,
      ...r.avisos.map((a) => `reconstrucción: ${a}`),
    ],
  };
}

/* ── Main ────────────────────────────────────────────────────────────────── */

async function main(): Promise<void> {
  if (!DATOS || !existsSync(DATOS)) throw new Error("Uso: --datos=<carpeta con los JSON de la investigación y tracks/> (ver la cabecera)");
  if (!Number.isInteger(EDICION) || EDICION < 2000 || EDICION > 2100) throw new Error(`--edicion no válida: ${EDICION}`);
  mkdirSync(SALIDA, { recursive: true });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  const sb = createClient(url, key, { auth: { persistSession: false } });

  const investigacion = leerInvestigacion(DATOS);
  const claves = arg("claves")
    ? arg("claves")!
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean)
    : [...investigacion.keys()].sort();
  const leer = (columnas: string) => sb.from(TABLAS_PREPARAR.catalogo).select(columnas).eq("edicion", EDICION).in("clave", claves);
  let { data, error } = await leer("id, clave, edicion, nombre, distancia, lat, lon, web_oficial, recorrido, extra, fuentes, logistica");
  if (error) ({ data, error } = await leer("id, clave, edicion, nombre, distancia, lat, lon, web_oficial, recorrido, extra, fuentes"));
  if (error) throw new Error(`No se ha podido leer el catálogo: ${error.code} ${error.message}`);
  const porClave = new Map(((data ?? []) as unknown as FilaDelCatalogo[]).map((c) => [c.clave, c]));

  const rutaCache = join(SALIDA, "cache-dem.json");
  const cache = new Map<string, number | null>(existsSync(rutaCache) ? Object.entries(JSON.parse(readFileSync(rutaCache, "utf8")) as Record<string, number | null>) : []);
  const dem = clienteDelDem({ cache, tope: TOPE_DEM });
  const overpass = preguntaAOverpass();
  const guardarCache = () => writeFileSync(rutaCache, JSON.stringify(Object.fromEntries(cache)));
  const teselas = SIN_MAPA ? null : await clienteDeTeselas({ carpeta: join(SALIDA, "cache-teselas"), tope: TOPE_TESELAS });
  let sinMasTeselas: string | null = null;
  /** Los sitios cercanos (supermercado, farmacia, urgencias) de `carreras_entorno`: solo SELECT. */
  const sitiosDe = async (c: FilaDelCatalogo): Promise<LatLon[]> => {
    const { data, error: e } = await sb.from("carreras_entorno").select("tipo, lat, lon, distancia_m").eq("carrera_id", c.id).in("tipo", [...TIPOS_EN_EL_MAPA]);
    if (e) return [];
    const filas = (data ?? []) as Array<{ tipo: string; lat: number; lon: number; distancia_m: number }>;
    return TIPOS_EN_EL_MAPA.flatMap((t) =>
      filas
        .filter((f) => f.tipo === t)
        .sort((x, y) => x.distancia_m - y.distancia_m)
        .slice(0, SITIOS_EN_EL_MAPA[t])
        .map((f): LatLon => [f.lat, f.lon]),
    );
  };

  console.log(`Edición ${EDICION} · ${claves.length} carreras investigadas · ${porClave.size} en el catálogo · ${APPLY ? "ESCRIBE" : "en seco"}`);
  const resultados: ResultadoDeLaCarrera[] = [];

  for (const clave of claves) {
    const c = porClave.get(clave);
    const inv = investigacion.get(clave) ?? [];
    if (!c) {
      resultados.push({ clave, edicion: EDICION, nombre: clave, en_catalogo: false, tramos: [], web_oficial_nueva: null });
      continue;
    }
    const tramos: ResultadoDelTramo[] = [];
    for (const tramo of tramosDe(c)) {
      const avisos: string[] = [];
      const oficiales = oficialesDe(inv, tramo);
      const esperada = distanciaEsperada(c, tramo);
      const vueltasDeclaradas = num(c.recorrido?.[tramo]?.vueltas) ?? num(inv.map((i) => i.disciplinas[tramo]?.vueltas).find((v) => num(v) != null));

      // La línea: la del organizador y, si no hay, la de OSM.
      let linea: { puntos: PuntoDeRuta[]; fuente: FuenteDelTrack; url: string | null } | null = null;
      let nota: string | null = NOTAS_DEL_TRACK[clave] ?? null;
      const delOrganizador = trackDelOrganizador(inv, tramo, (m) => casarDistancia(m, esperada, vueltasDeclaradas).casa);
      if (delOrganizador) {
        avisos.push(...delOrganizador.avisos);
        if (delOrganizador.puntos.length >= 2) linea = delOrganizador;
      }
      if (!linea && !SIN_RECONSTRUIR) {
        try {
          const rec = await lineaReconstruida(c, inv, tramo, overpass);
          if (rec) {
            avisos.push(...rec.avisos);
            if (rec.linea) {
              linea = rec.linea;
              nota = rec.nota;
            }
          }
        } catch (e) {
          avisos.push(`reconstrucción: ${(e as Error).message}`);
        }
      }
      if (!linea && !SIN_OSM) {
        const sede = puntoDeSalida(c.logistica) ?? (c.lat != null && c.lon != null ? { lat: c.lat, lon: c.lon } : null);
        const buscados = [...new Set([...(inv.find((i) => i.osm_busqueda)?.osm_busqueda ?? []), c.nombre])];
        if (sede) {
          try {
            const rel = elegirRelacion(await overpass(consultaDeRutas(tramo, sede.lat, sede.lon)), buscados);
            if (rel) {
              const l = lineaDeLaRelacion(await overpass(consultaDeLaRelacion(rel.id)));
              if (l) {
                linea = { puntos: l.puntos, fuente: "osm_relacion", url: `https://www.openstreetmap.org/relation/${rel.id}` };
                nota = `trazado de OpenStreetMap («${rel.nombre}»${l.huecos > 0 ? `, ${l.huecos} hueco(s) entre vías` : ""}): puede no ser el de esta edición`;
                avisos.push(`OSM: relación ${rel.id} «${rel.nombre}» (${l.vias} vías, ${l.huecos} huecos)`);
              }
            } else avisos.push(`OSM: ninguna relación con «${buscados.join("» / «")}» cerca`);
          } catch (e) {
            avisos.push(`OSM: ${(e as Error).message}`);
          }
        } else avisos.push("OSM: sin coordenadas de la sede");
      }

      // ¿Casa la distancia? Si no, la línea no vale.
      let vueltas = 1;
      if (linea) {
        const casa = casarDistancia(largoDeLaLinea(linea.puntos), esperada, vueltasDeclaradas);
        if (!casa.casa) {
          avisos.push(`NO SE PUBLICA la línea: ${casa.motivo}`);
          linea = null;
        } else {
          vueltas = casa.vueltas;
          if (casa.nota) avisos.push(casa.nota);
        }
      }

      // La altitud: la del track si el DEM la confirma; si no, la del DEM.
      let calculado: PerfilCalculado | null = null;
      let origen: "track" | "dem" | null = null;
      if (linea) {
        const conEle = linea.puntos.some((p) => p.ele != null);
        let fiable = false;
        if (conEle && !SIN_DEM) {
          try {
            const muestra = muestraParaContrastar(linea.puntos);
            const ct = contrastarCotas(muestra, await dem.alturas(muestra));
            fiable = ct.fiable;
            if (!ct.fiable) avisos.push(`altitud del track descartada: ${ct.motivo}`);
          } catch (e) {
            avisos.push(`DEM: ${(e as Error).message}`);
          }
        } else if (conEle) fiable = true;
        if (fiable) {
          calculado = perfilCalculado(linea.puntos, METODO_DEL_DESNIVEL.track, vueltas);
          origen = "track";
        } else if (!SIN_DEM) {
          try {
            const lugares = puntosParaElDem(linea.puntos);
            const puntos = conCotasDelDem(lugares, await dem.alturas(lugares));
            if (puntos) {
              calculado = perfilCalculado(puntos, METODO_DEL_DESNIVEL.dem, vueltas);
              origen = "dem";
            } else avisos.push("DEM sin altitud en demasiados puntos");
          } catch (e) {
            avisos.push(`DEM: ${(e as Error).message}`);
          }
        }
        guardarCache();
      }

      const comb = combinarAltimetria({
        oficiales,
        calculado,
        origenDelCalculo: origen,
        vueltas,
        procedencia: {
          track_fuente: calculado ? linea!.fuente : null,
          track_url: calculado ? linea!.url : null,
          dem: origen === "dem" ? DEM.nombre : null,
          recogido_at: HOY,
          nota: calculado ? nota : null,
        },
      });
      avisos.push(...comb.avisos);
      const a = comb.altimetria;
      // La línea del mapa: la MISMA que da el perfil (una vuelta), simplificada.
      if (a && calculado && linea) a.trazado = codificarTrazado(simplificarTrazado(linea.puntos.map((q): LatLon => [q.lat, q.lon])));
      tramos.push({
        tramo,
        estado: !a ? "sin_perfil" : a.procedencia.fuente === "oficial" ? "oficial" : "calculado",
        altimetria: a,
        avisos,
        descartada: comb.descartada,
      });
    }
    const webNueva = c.web_oficial ? null : webLimpia(inv.find((i) => i.web_oficial)?.web_oficial);
    let mapa: MapaBaseDeLaCarrera | null = null;
    const mapaAvisos: string[] = [];
    if (teselas && !sinMasTeselas) {
      try {
        const m = await basesDeLaCarrera(c, tramos, teselas, sitiosDe);
        mapa = m.mapa;
        mapaAvisos.push(...m.avisos);
      } catch (e) {
        const msg = (e as Error).message;
        mapaAvisos.push(`mapa: ${msg}`);
        if (/tope|50 MB/.test(msg)) sinMasTeselas = msg;
      }
    } else if (sinMasTeselas) mapaAvisos.push(`mapa: sin pedir (${sinMasTeselas})`);
    resultados.push({ clave, edicion: c.edicion, nombre: c.nombre, en_catalogo: true, tramos, web_oficial_nueva: webNueva, mapa_base: mapa, mapa_avisos: mapaAvisos });
    console.log(
      `  ${clave}: ${tramos.map((t) => `${t.tramo} ${t.estado}${t.altimetria?.puntos.length ? " +perfil" : ""}`).join(" · ")}${mapa ? ` · mapa ${Object.keys(mapa.mapas).join("+")} (${Math.round(JSON.stringify(mapa).length / 1024)} KB)` : ""}`,
    );
  }
  guardarCache();

  writeFileSync(join(SALIDA, "perfiles.json"), JSON.stringify(resultados, (k, v) => (k === "mapa_base" ? undefined : v), 1));
  writeFileSync(join(SALIDA, "mapas.json"), JSON.stringify(resultados.filter((r) => r.mapa_base).map((r) => ({ clave: r.clave, edicion: r.edicion, mapa_base: r.mapa_base }))));
  writeFileSync(join(SALIDA, "informe.txt"), informe(resultados, dem.llamadas, teselas));
  console.log(
    `\nInforme: ${join(SALIDA, "informe.txt")}\nResultado: ${join(SALIDA, "perfiles.json")} y ${join(SALIDA, "mapas.json")}\nLlamadas al DEM en esta ejecución: ${dem.llamadas}` +
      (teselas ? ` · teselas pedidas a OpenFreeMap: ${teselas.pedidas} (${Math.round(teselas.bytes / 1024)} KB), de la caché: ${teselas.deCache}` : ""),
  );

  if (!APPLY) {
    console.log("En seco: no se ha escrito nada. Con --apply se escribe.");
    return;
  }
  let escritas = 0;
  for (const r of resultados) {
    const c = porClave.get(r.clave);
    if (!c) continue;
    const altimetria: AltimetriaDeLaCarrera = {};
    for (const t of r.tramos) if (t.altimetria) altimetria[t.tramo] = t.altimetria;
    const recorrido: Recorrido = { ...(c.recorrido ?? {}) };
    const fuentes: Record<string, string> = { ...(c.fuentes ?? {}) };
    for (const t of r.tramos) {
      const a = t.altimetria;
      if (!a || a.procedencia.fuente !== "oficial" || a.subida_m == null) continue;
      const tramo: TramoDelRecorrido = { ...(recorrido[t.tramo] ?? {}) };
      if (tramo.desnivel_positivo_m == null) {
        tramo.desnivel_positivo_m = a.subida_m;
        recorrido[t.tramo] = tramo;
        if (a.procedencia.cifras_url) fuentes[`recorrido.${t.tramo}.desnivel_positivo_m`] = a.procedencia.cifras_url;
      }
    }
    const cambio: Record<string, unknown> = { recorrido, fuentes };
    if (Object.keys(altimetria).length > 0) cambio.extra = { ...(c.extra ?? {}), [CLAVE_EN_EXTRA]: altimetria };
    if (r.web_oficial_nueva && !c.web_oficial) cambio.web_oficial = r.web_oficial_nueva;
    if (r.mapa_base) cambio[COLUMNA_DEL_MAPA_BASE] = r.mapa_base;
    const { error: e } = await sb.from(TABLAS_PREPARAR.catalogo).update(cambio).eq("id", c.id);
    if (e && /mapa_base/i.test(e.message ?? "")) throw new Error(`${r.clave}: falta la columna mapa_base (pega docs/entregables/aplicar-en-supabase/38-mapa-base.sql) o repite con --sin-mapa; lo anterior sí quedó escrito`);
    if (e) throw new Error(`${r.clave}: no se ha podido escribir (${e.code} ${e.message}); lo anterior sí quedó escrito`);
    escritas++;
  }
  console.log(`Escritas ${escritas} filas.`);
}

/* ── El informe legible ──────────────────────────────────────────────────── */

const cifra = (v: number | null | undefined, signo = "") => (v == null ? "—" : `${signo}${v}`);

function informe(rs: readonly ResultadoDeLaCarrera[], llamadas: number, teselas: ClienteDeTeselas | null): string {
  const t = rs.flatMap((r) => r.tramos);
  const cuenta = (e: ResultadoDelTramo["estado"]) => t.filter((x) => x.estado === e).length;
  const conLinea = t.filter((x) => (x.altimetria?.puntos.length ?? 0) >= 2);
  const lineas: string[] = [
    `PERFILES DE DESNIVEL · pasada ${APPLY ? "CON ESCRITURA" : "en seco"} · ${HOY}`,
    `${rs.length} carreras (${rs.filter((r) => !r.en_catalogo).length} no están en el catálogo de ${EDICION}) · ${t.length} tramos`,
    `  cifras oficiales: ${cuenta("oficial")} · solo calculado: ${cuenta("calculado")} · sin perfil: ${cuenta("sin_perfil")}`,
    `  con gráfica (línea): ${conLinea.length} — del organizador ${conLinea.filter((x) => !String(x.altimetria!.procedencia.track_fuente).startsWith("osm_")).length}, reconstruida ${conLinea.filter((x) => x.altimetria!.procedencia.track_fuente === "osm_reconstruido").length}, de una relación de OSM ${conLinea.filter((x) => x.altimetria!.procedencia.track_fuente === "osm_relacion").length}; altitud del DEM en ${conLinea.filter((x) => x.altimetria!.procedencia.dem).length}`,
    `  contrastes con aviso: ${t.filter((x) => x.altimetria?.contraste?.aviso).length} · cifras dudosas descartadas: ${t.filter((x) => x.descartada).length}`,
    `  llamadas al DEM en esta ejecución: ${llamadas}`,
    teselas
      ? `  mapas: ${rs.filter((r) => r.mapa_base).length} carreras con base (${rs.flatMap((r) => Object.keys(r.mapa_base?.mapas ?? {})).length} mapas) · teselas pedidas ${teselas.pedidas} (${Math.round(teselas.bytes / 1024)} KB), de la caché ${teselas.deCache}`
      : "  mapas: --sin-mapa",
    "",
  ];
  const nuevas = rs.filter((r) => r.web_oficial_nueva);
  if (nuevas.length > 0) lineas.push("WEB OFICIAL que se rellenaría (la ficha la tiene vacía):", ...nuevas.map((r) => `  ${r.clave}: ${r.web_oficial_nueva}`), "");
  const fuera = rs.filter((r) => !r.en_catalogo);
  if (fuera.length > 0) lineas.push(`NO ESTÁN EN EL CATÁLOGO (${EDICION}): ${fuera.map((r) => r.clave).join(", ")}`, "");
  for (const r of rs.filter((x) => x.en_catalogo)) {
    lineas.push(`■ ${r.nombre} (${r.clave})`);
    for (const x of r.tramos) {
      const a = x.altimetria;
      const p = a?.procedencia;
      lineas.push(
        `  ${x.tramo.padEnd(7)} ${x.estado.toUpperCase().padEnd(10)} ` +
          (a
            ? `D+ ${cifra(a.subida_m, "+")} · D− ${cifra(a.bajada_m, "−")} · ${cifra(a.min_m)}–${cifra(a.max_m)} m` +
              (a.calculado ? `   [calculado: +${cifra(a.calculado.subida_m)} −${cifra(a.calculado.bajada_m)} · ${cifra(a.calculado.min_m)}–${cifra(a.calculado.max_m)} m]` : "") +
              (a.puntos.length >= 2 ? `   línea ${p!.track_fuente}${p!.dem ? " + DEM" : ""}, ${a.distancia_km} km${a.vueltas > 1 ? ` (${a.vueltas} vueltas)` : ""}, ${a.puntos.length} puntos` : "   sin línea")
            : ""),
      );
      if (p?.cita) lineas.push(`          cita: «${p.cita}» ${p.cifras_url ?? ""}`);
      for (const av of x.avisos) lineas.push(`          · ${av}`);
    }
    for (const [k, b] of Object.entries(r.mapa_base?.mapas ?? {})) lineas.push(`  mapa ${k.padEnd(11)} zoom ${b.zoom} · ${b.ancho}×${b.alto} · ${b.nombres.length} nombres · ${Math.round(JSON.stringify(b).length / 1024)} KB`);
    for (const av of r.mapa_avisos ?? []) lineas.push(`          · ${av}`);
  }
  return lineas.join("\n") + "\n";
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
