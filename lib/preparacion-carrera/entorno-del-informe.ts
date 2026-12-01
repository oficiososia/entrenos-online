/**
 * NACE AQUÍ y se copia idéntico a Nexo (`entrenos-atleta/lib/preparacion-carrera/entorno-del-informe.ts`,
 * `npm run espejo:check` del atleta). Un cambio en un lado se lleva al otro en el mismo paso.
 *
 * EL ENTORNO EN EL INFORME (bloques A, B, E, I, J y K, DISENO-chatbot-y-entorno.md
 * §3): de las filas de `carreras_entorno` (OpenStreetMap; las carga
 * `scripts/importar-entorno-carreras.ts` con la lógica de `entorno.ts`, que es
 * del entrenador y NO se copia aquí: aquí solo se LEE) a lo que pinta el
 * informe: pocos por tipo, los más cercanos.
 *
 *   · UN SITIO para el concepto: la tabla (`TABLA_DEL_ENTORNO`), los tipos
 *     (`TIPOS_DEL_ENTORNO`, el CHECK de la migración), la referencia
 *     (`ReferenciaDelEntorno`) y lo que va en `datos` (`DatosDelLugar`). Los
 *     usa también quien ESCRIBE (`entorno.ts` y su importador).
 *   · `lugarDeFila` — una fila de la base, leída con tolerancia (lo que no
 *     tenga forma se cae; nunca teléfono ni correo: la tabla no los guarda).
 *   · `filasDeLaUltimaCarga` y `desdeLaMejorReferencia` — al LEER: el
 *     importador no borra, así que una fila que ya no sale se queda con su
 *     `actualizado_at` viejo; y si la carrera ya tiene la salida situada, lo
 *     medido desde la sede sobra (`catalogo-queries.ts`).
 *   · `entornoDelInforme(lugares, fecha)` — el recorte; va a
 *     `informes_carrera.entradas.entorno` al GENERAR (y al rehacer en D-7), con
 *     el `opening_hours` de cada sitio tal cual (`datos.horario`).
 *   · Si un supermercado o una farmacia ABRE el día antes y el día de la carrera
 *     (bloque B) NO se calcula aquí: lo lee la página con `abiertoEn` de
 *     `horario-osm.ts`, el único lector de `opening_hours` (lo que no
 *     entiende es «desconocido», nunca una suposición). `diasDeApertura` da las
 *     dos fechas.
 *
 * «MI HOTEL» (`hotel/hotel-del-informe.ts`) va en `hotel`: lo de OSM alrededor del
 * punto que dio la persona (trayectos a pie y tiendas), calculado al generar.
 *
 * LICENCIA: todo lo que pinte esto lleva `ATRIBUCION_OSM` (ODbL 1.0).
 * Puro: sin red ni reloj. El recorte lo hace el motor al armar la versión
 * (`motor/preparar.ts`); lo demás lo usan los pintados (informe, guía y chat).
 */

import type { HotelDelInforme } from "./hotel/hotel-del-informe";

/** La tabla (migración 20261128100000_entorno_y_logistica.sql). */
export const TABLA_DEL_ENTORNO = "carreras_entorno";

/** Los nueve tipos (el CHECK de la migración; un test obliga a que coincidan). */
export const TIPOS_DEL_ENTORNO = ["hotel", "supermercado", "atraccion", "farmacia", "urgencias", "estacion", "aparcamiento", "fuente", "parque"] as const;
export type TipoDelEntorno = (typeof TIPOS_DEL_ENTORNO)[number];

/** Desde dónde se midió (`carreras_entorno.referencia`): la salida oficial o, si no se sabe dónde es, la sede. */
export type ReferenciaDelEntorno = "salida" | "sede";

export const ATRIBUCION_OSM = "© OpenStreetMap contributors";
export const URL_ATRIBUCION_OSM = "https://www.openstreetmap.org/copyright";

/** Cuántos de cada tipo entran en el informe (los más cercanos). La tabla guarda más; el chat los usa todos. */
export const EN_EL_INFORME: Record<TipoDelEntorno, number> = {
  hotel: 8,
  supermercado: 6,
  atraccion: 6,
  farmacia: 2,
  urgencias: 2,
  estacion: 3,
  aparcamiento: 3,
  fuente: 3,
  parque: 3,
};

/** Los tipos de los que el informe dice si abren el día antes y el día D. */
export const CON_APERTURA: readonly TipoDelEntorno[] = ["supermercado", "farmacia"];

/**
 * Lo que va en `carreras_entorno.datos` (jsonb). Todo opcional: OSM casi nunca
 * lo trae entero. Lo escribe `datosDe` (entorno.ts) y lo lee `lugarDeFila`
 * (que solo se queda con lo que pinta el informe).
 */
export interface DatosDelLugar {
  /** `stars` (1-7; «4S» = 4). */
  estrellas?: number;
  /** `website` / `contact:website` / `url`, solo http(s). */
  web?: string;
  /** `opening_hours`, tal cual (sintaxis de OSM). */
  horario?: string;
  /** «Calle 12, 41001 Sevilla», de las `addr:*`. */
  direccion?: string;
  /** `wheelchair`: yes · limited · no. */
  silla_de_ruedas?: "yes" | "limited" | "no";
  /** `wikidata` (Q…): enlaza a la ficha y sirve para saber si es notable. */
  wikidata?: string;
  /** `brand` (la cadena: Mercadona, NH…). */
  marca?: string;
  /** `capacity` (aparcamiento): plazas. */
  plazas?: number;
  /** `fee` (aparcamiento): true = de pago, false = gratis. */
  de_pago?: boolean;
  /** El nombre lo puso el importador («Fuente de agua potable»): OSM no traía uno. */
  nombre_generico?: boolean;
}

export interface LugarDelEntorno {
  tipo: TipoDelEntorno;
  nombre: string;
  lat: number;
  lon: number;
  distancia_m: number;
  subtipo: string | null;
  /** Desde dónde se midió la distancia (`carreras_entorno.referencia`). */
  referencia: ReferenciaDelEntorno;
  /** «node/123»: el objeto en openstreetmap.org. */
  osm: string | null;
  datos: DatosDelLugar;
}

export interface EntornoDelInforme {
  /** La fecha de la carrera con la que se calcularon las aperturas. */
  fecha: string | null;
  /**
   * «salida» o «sede» si todas las filas se midieron igual; «mixta» si no (ya no
   * sale de `entornoDelInforme`, que descarta la sede si hay salida, pero sí de
   * informes guardados antes: la tabla lo dice con `cabeceraDeDistancia`).
   */
  referencia: ReferenciaDelEntorno | "mixta";
  lugares: LugarDelEntorno[];
  /** «Mi hotel»: solo en un informe personal cuya persona dio `respuestas.hotel`. */
  hotel?: HotelDelInforme | null;
}

/* ── Leer una fila ───────────────────────────────────────────────────────── */

const texto = (v: unknown, max: number): string | undefined => {
  if (typeof v !== "string") return undefined;
  const t = v.replace(/\s+/g, " ").trim();
  return t && t.length <= max ? t : undefined;
};
const numero = (v: unknown): number | null => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};

/** Una fila de `carreras_entorno` → lugar; `null` si le falta lo esencial. */
export function lugarDeFila(f: Record<string, unknown>): LugarDelEntorno | null {
  const tipo = typeof f.tipo === "string" && (TIPOS_DEL_ENTORNO as readonly string[]).includes(f.tipo) ? (f.tipo as TipoDelEntorno) : null;
  const nombre = texto(f.nombre, 200);
  const lat = numero(f.lat);
  const lon = numero(f.lon);
  const distancia = numero(f.distancia_m);
  if (!tipo || !nombre || lat === null || lon === null || distancia === null || distancia < 0) return null;
  const d = f.datos !== null && typeof f.datos === "object" && !Array.isArray(f.datos) ? (f.datos as Record<string, unknown>) : {};
  const datos: DatosDelLugar = {};
  const estrellas = numero(d.estrellas);
  if (estrellas !== null && estrellas >= 1 && estrellas <= 7) datos.estrellas = estrellas;
  const web = texto(d.web, 500);
  if (web && /^https?:\/\/\S+$/i.test(web)) datos.web = web;
  const horario = texto(d.horario, 300);
  if (horario) datos.horario = horario;
  const direccion = texto(d.direccion, 300);
  if (direccion) datos.direccion = direccion;
  const marca = texto(d.marca, 120);
  if (marca) datos.marca = marca;
  if (typeof d.wikidata === "string" && /^Q[1-9]\d*$/.test(d.wikidata)) datos.wikidata = d.wikidata;
  if (d.nombre_generico === true) datos.nombre_generico = true;
  const osmTipo = typeof f.osm_tipo === "string" && /^(node|way|relation)$/.test(f.osm_tipo) ? f.osm_tipo : null;
  const osmId = numero(f.osm_id);
  return {
    tipo,
    nombre,
    lat,
    lon,
    distancia_m: Math.round(distancia),
    subtipo: texto(f.subtipo, 40) ?? null,
    referencia: f.referencia === "salida" ? "salida" : "sede",
    osm: osmTipo && osmId !== null && Number.isSafeInteger(osmId) && osmId > 0 ? `${osmTipo}/${osmId}` : null,
    datos,
  };
}

/* ── Qué filas valen ─────────────────────────────────────────────────────── */

/**
 * Las filas de la ÚLTIMA carga de cada tipo (`actualizado_at` máximo). El
 * importador pone el mismo `actualizado_at` a toda una carga y no borra: lo
 * que ya no sale en OSM se queda con el viejo. Por TIPO y no por carrera
 * porque una carga puede ser de unos tipos solo (`--tipos=farmacia`), y no
 * debe tirar los hoteles. Sin `actualizado_at` en ninguna, todas.
 */
export function filasDeLaUltimaCarga<F extends Record<string, unknown>>(filas: readonly F[]): F[] {
  const cuando = (f: F) => (typeof f.actualizado_at === "string" ? Date.parse(f.actualizado_at) : Number.NaN);
  const ultima = new Map<unknown, number>();
  for (const f of filas) {
    const t = cuando(f);
    if (Number.isFinite(t) && t > (ultima.get(f.tipo) ?? Number.NEGATIVE_INFINITY)) ultima.set(f.tipo, t);
  }
  return filas.filter((f) => !ultima.has(f.tipo) || cuando(f) === ultima.get(f.tipo));
}

/** Si hay lugares medidos desde la salida, solo esos: lo medido desde la sede (el centro de la ciudad) sobra. */
export function desdeLaMejorReferencia<L extends Pick<LugarDelEntorno, "referencia">>(lugares: readonly L[]): L[] {
  return lugares.some((l) => l.referencia === "salida") ? lugares.filter((l) => l.referencia === "salida") : [...lugares];
}

/* ── El recorte para el informe ──────────────────────────────────────────── */

/** El día antes y el día de la carrera (AAAA-MM-DD); null sin fecha válida. */
export function diasDeApertura(fecha: string | null | undefined): { dia_antes: string; dia_d: string } | null {
  if (!fecha || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return null;
  return { dia_antes: new Date(Date.parse(`${fecha}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10), dia_d: fecha };
}

/** Los más cercanos de cada tipo, hasta el tope del informe (desde la salida si la hay: `desdeLaMejorReferencia`). */
export function entornoDelInforme(todos: readonly LugarDelEntorno[], fecha: string | null): EntornoDelInforme {
  const fechaValida = diasDeApertura(fecha) ? fecha : null;
  const lugares = desdeLaMejorReferencia(todos);
  const elegidos: LugarDelEntorno[] = [];
  for (const tipo of TIPOS_DEL_ENTORNO) {
    const deEste = lugares.filter((l) => l.tipo === tipo).sort((a, b) => a.distancia_m - b.distancia_m || a.nombre.localeCompare(b.nombre, "es"));
    for (const l of deEste.slice(0, EN_EL_INFORME[tipo])) elegidos.push({ ...l, datos: { ...l.datos } });
  }
  const refs = new Set(elegidos.map((l) => l.referencia));
  return { fecha: fechaValida, referencia: refs.size === 1 ? [...refs][0]! : refs.size === 0 ? "sede" : "mixta", lugares: elegidos };
}

/** Los de un tipo (ya ordenados por distancia). */
export const delTipo = (e: EntornoDelInforme | null | undefined, tipo: TipoDelEntorno): LugarDelEntorno[] => (e?.lugares ?? []).filter((l) => l.tipo === tipo);

/** 850 → «850 m»; 996 → «1 km»; 2340 → «2,3 km». Se redondea ANTES de elegir la unidad (si no, 996 salía «1000 m»). */
export function fmtDistancia(m: number): string {
  const metros = Math.round(m / 10) * 10;
  return metros < 1000 ? `${metros} m` : `${(Math.round(m / 100) / 10).toLocaleString("es-ES", { maximumFractionDigits: 1 })} km`;
}

/** La cabecera de la columna de distancia, según desde dónde se midió. */
export function cabeceraDeDistancia(referencia: EntornoDelInforme["referencia"] | undefined): string {
  return referencia === "sede" ? "A la sede" : referencia === "mixta" ? "Distancia" : "A la salida";
}

/** La celda de distancia: con una referencia «mixta» (un informe viejo), cada una dice desde dónde. */
export function distanciaEnLaTabla(l: Pick<LugarDelEntorno, "distancia_m" | "referencia">, referencia: EntornoDelInforme["referencia"] | undefined): string {
  const d = fmtDistancia(l.distancia_m);
  return referencia === "mixta" ? `${d} · desde la ${l.referencia}` : d;
}

/** El enlace al objeto en openstreetmap.org. */
export const urlOsm = (l: Pick<LugarDelEntorno, "osm">) => (l.osm ? `https://www.openstreetmap.org/${l.osm}` : null);
