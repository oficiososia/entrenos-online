/**
 * EL SEGMENTO — un trozo fijo de terreno (una cuesta, una recta, una vuelta a
 * un circuito) y sus PASOS: cada vez que alguien lo recorre, con su tiempo y
 * sus medias. Es UN modelo para los dos dueños (decisión del dueño,
 * 18-nov-2026: `docs/specs/mis-rutas/MIS-SEGMENTOS.md` en entrenos-online): el
 * atleta («Mis segmentos», en Nexo) o el entrenador (en su app, sobre las
 * mismas tablas `segmentos` y `segmento_pasos`, migración 20261119100000). Un
 * segmento del entrenador mide a TODOS sus atletas; cada atleta ve en Nexo sus
 * tiempos en él (solo los suyos) y no puede cambiarlo (`delEntrenador`).
 *
 * OJO CON EL NOMBRE: en inglés (`segment*`, `session_segments`) es la PARTE de
 * una sesión planificada; en español (`segmento*`), esto: el terreno.
 *
 * Aquí, el modelo y sus topes (los que hace cumplir la base) y de la fila de
 * la base a lo que usa la app. La forma se guarda como la de una ruta de «Mis
 * rutas» (`athlete_routes`): polilínea de Google (precisión 5) y las alturas a
 * la par.
 *
 * Lo usan el detector (`detectar.ts`), las lecturas y escrituras de
 * `lib/segmentos/` y las pantallas: `/rutas/segmentos` de Nexo y
 * `/athletes/segmentos` de la app del entrenador.
 *
 * PURO. ES EL MISMO FICHERO EN LAS DOS APPS.
 */
import { decodificarPolilinea, type Punto } from "@/lib/actividades/traza";

export type DeporteDeSegmento = "bici" | "carrera";
export type TipoDeSegmento = "subida" | "recta" | "otro";
export type OrigenDeSegmento = "actividad" | "ruta" | "subida_detectada" | "dibujado";
export type CalidadDelPaso = "ok" | "gps_dudoso" | "con_pausa";

/** Los topes de un segmento. Los hace cumplir la base (CHECK y trigger); aquí, para decirlos antes. */
export const LIMITES_DE_SEGMENTO = {
  /** NO VERIFICADO el mínimo: con un vértice de la traza cada 10 s, el error de cada puerta es ~1 s. */
  largoMinM: 200,
  largoMaxM: 100_000,
  /** Puntos de la forma guardada. */
  puntosMax: 1_000,
  nombreMax: 80,
  /** Lo que una traza puede apartarse de la línea del segmento (m). Configurable por segmento. */
  toleranciaM: 25,
  toleranciaMinM: 15,
  toleranciaMaxM: 60,
  pasosPorActividad: 50,
  porAtleta: 100,
  porEntrenador: 300,
} as const;

/**
 * Cuándo un segmento nace como «subida» (se le calcula la VAM). NO VERIFICADO,
 * valores nuestros; el tipo se puede cambiar después.
 */
export const UMBRAL_DE_SUBIDA = { pendienteMinPct: 3, subidaMinM: 20 } as const;

/** `[minLat, minLon, maxLat, maxLon]`, como la caja de la traza resumida. */
export type Caja = readonly [minLat: number, minLon: number, maxLat: number, maxLon: number];

/** Las columnas de `segmentos` que se piden: sin la forma (las listas) y con ella (medir, pintar). */
export const COLUMNAS_DE_SEGMENTO =
  "id, athlete_id, coach_id, nombre, deporte, tipo, largo_m, subida_m, pendiente_pct, tolerancia_m, min_lat, min_lon, max_lat, max_lon, version, buscado_at, archivado_at";
export const COLUMNAS_DE_SEGMENTO_CON_FORMA = `${COLUMNAS_DE_SEGMENTO}, puntos, alturas, origen_ref`;

/**
 * De qué salida y desde qué metro (distancia del reloj de esa salida) se cortó
 * un segmento. Lo guarda `segmentos.origen_ref` como «<id de la actividad>@<metro>»
 * (`referenciaDelCorte`). Es lo que deja al detector quedarse SIEMPRE con el
 * paso del que se cortó cuando hay varios que se pisarían (un segmento de
 * varias vueltas a un circuito: `detectar.ts`, el 8). Los guardados antes del
 * 20-nov-2026 solo llevan el id (sin «@»): sin corte conocido. Un segmento de
 * una ruta (su uuid) o del entrenador (sin `origen_ref`, a propósito), tampoco.
 */
export interface CorteDeOrigen {
  actividadId: string;
  desdeM: number;
}

/** El `origen_ref` de un segmento cortado de una actividad entre `desdeM` y lo que sea. */
export function referenciaDelCorte(actividadId: string, desdeM: number): string {
  return `${actividadId}@${Math.max(0, Math.round(desdeM))}`;
}

/** El corte de un `origen_ref`; `null` si no lo dice (uno antiguo, una ruta, ninguno). */
export function corteDeLaReferencia(ref: string | null | undefined): CorteDeOrigen | null {
  const m = typeof ref === "string" ? /^(i\d+|tp-[0-9a-f-]{36})@(\d{1,7})$/i.exec(ref) : null;
  return m ? { actividadId: m[1], desdeM: Number(m[2]) } : null;
}

/** Las columnas de `segmento_pasos` que se piden. */
export const COLUMNAS_DE_PASO =
  "id, segmento_id, athlete_id, actividad_id, indice, inicio_at, duracion_s, pausa_s, distancia_m, potencia_w, np_w, fc_media, cadencia, velocidad_ms, vam_mh, calidad";

/** La fila de `segmentos` tal como llega de PostgREST (con o sin la forma). */
export interface FilaDeSegmento {
  id: string;
  /** El dueño: el atleta o el entrenador, exactamente uno. */
  athlete_id?: string | null;
  coach_id?: string | null;
  nombre: string;
  deporte: string;
  tipo: string;
  largo_m: number;
  subida_m: number;
  pendiente_pct: number;
  tolerancia_m: number;
  min_lat: number;
  min_lon: number;
  max_lat: number;
  max_lon: number;
  version: number;
  buscado_at: string | null;
  archivado_at: string | null;
  puntos?: string | null;
  alturas?: number[] | null;
  origen_ref?: string | null;
}

export interface Segmento {
  id: string;
  /** Es de un entrenador (mide a todos sus atletas); si no, de un atleta. */
  delEntrenador: boolean;
  /** El atleta dueño; `null` si es de un entrenador. */
  athleteId: string | null;
  nombre: string;
  deporte: DeporteDeSegmento;
  tipo: TipoDeSegmento;
  largoM: number;
  /** Desnivel positivo ACUMULADO (m). */
  subidaM: number;
  /** Pendiente neta (%): lo que sube de principio a fin entre su largo. */
  pendientePct: number;
  toleranciaM: number;
  caja: Caja;
  version: number;
  /** Cuándo acabó la última búsqueda completa en sus salidas; `null` = a medias. */
  buscadoAt: string | null;
  archivadoAt: string | null;
}

/** El segmento con su forma. */
export interface SegmentoConForma extends Segmento {
  puntos: Punto[];
  /** Altitud de cada punto (m), a la par; `null` sin altitud. */
  alturas: number[] | null;
  /** De qué salida y desde qué metro se cortó, si se sabe (`CorteDeOrigen`). */
  corte?: CorteDeOrigen | null;
}

/** Lo que el detector necesita de un segmento. */
export type SegmentoParaDetectar = Pick<SegmentoConForma, "deporte" | "tipo" | "puntos" | "subidaM" | "toleranciaM" | "caja">;

const esDeporte = (x: string): x is DeporteDeSegmento => x === "bici" || x === "carrera";
const esTipo = (x: string): x is TipoDeSegmento => x === "subida" || x === "recta" || x === "otro";
const esCalidad = (x: string): x is CalidadDelPaso => x === "ok" || x === "gps_dudoso" || x === "con_pausa";

/** La fila → el segmento (sin la forma); `null` si no se entiende. */
export function segmentoDeFila(f: FilaDeSegmento): Segmento | null {
  if (!esDeporte(f.deporte) || !esTipo(f.tipo)) return null;
  return {
    id: f.id,
    delEntrenador: f.coach_id != null,
    athleteId: f.athlete_id ?? null,
    nombre: f.nombre,
    deporte: f.deporte,
    tipo: f.tipo,
    largoM: f.largo_m,
    subidaM: f.subida_m,
    pendientePct: Number(f.pendiente_pct),
    toleranciaM: f.tolerancia_m,
    caja: [f.min_lat, f.min_lon, f.max_lat, f.max_lon],
    version: f.version,
    buscadoAt: f.buscado_at,
    archivadoAt: f.archivado_at,
  };
}

/** La fila completa → el segmento con su forma; `null` si no se entiende o no tiene ni dos puntos. */
export function segmentoConFormaDeFila(f: FilaDeSegmento): SegmentoConForma | null {
  const s = segmentoDeFila(f);
  if (!s || !f.puntos) return null;
  const puntos = decodificarPolilinea(f.puntos);
  if (puntos.length < 2) return null;
  const alturas = f.alturas && f.alturas.length === puntos.length ? f.alturas : null;
  return { ...s, puntos, alturas, corte: corteDeLaReferencia(f.origen_ref) };
}

/** La fila de `segmento_pasos`. */
export interface FilaDePaso {
  id: string;
  segmento_id: string;
  athlete_id?: string | null;
  actividad_id: string;
  indice: number;
  inicio_at: string;
  duracion_s: number;
  pausa_s: number;
  distancia_m: number;
  potencia_w: number | null;
  np_w: number | null;
  fc_media: number | null;
  cadencia: number | null;
  velocidad_ms: number | null;
  vam_mh: number | null;
  calidad: string;
}

/** Una vez que se recorrió un segmento, medida. */
export interface PasoPorSegmento {
  id: string;
  segmentoId: string;
  /** Quién lo recorrió; `null` si la lectura no lo pidió. */
  athleteId: string | null;
  actividadId: string;
  /** 1.º, 2.º… en la misma actividad. */
  indice: number;
  /** Cuándo cruzó la puerta de inicio (instante, ISO). */
  inicioAt: string;
  /** Reloj de pared entre las dos puertas (con las paradas). */
  duracionS: number;
  pausaS: number;
  distanciaM: number;
  potenciaW: number | null;
  npW: number | null;
  fcMedia: number | null;
  cadencia: number | null;
  velocidadMs: number | null;
  vamMh: number | null;
  calidad: CalidadDelPaso;
}

export function pasoDeFila(f: FilaDePaso): PasoPorSegmento | null {
  if (!esCalidad(f.calidad) || !(f.duracion_s > 0)) return null;
  return {
    id: f.id,
    segmentoId: f.segmento_id,
    athleteId: f.athlete_id ?? null,
    actividadId: f.actividad_id,
    indice: f.indice,
    inicioAt: f.inicio_at,
    duracionS: f.duracion_s,
    pausaS: f.pausa_s,
    distanciaM: f.distancia_m,
    potenciaW: f.potencia_w,
    npW: f.np_w,
    fcMedia: f.fc_media,
    cadencia: f.cadencia,
    velocidadMs: f.velocidad_ms,
    vamMh: f.vam_mh,
    calidad: f.calidad,
  };
}
