/**
 * carrera.ts — LA CARRERA del calendario del entrenador (tabla `carreras`):
 * su forma, su validación y cómo se traducen las palabras de un calendario
 * («duatlón», «olímpico», «supersprint») al vocabulario de la app. Puro.
 *
 * Lo usan la escritura (`carreras-escritura.ts`), el importador
 * (`importar.ts`), el formulario del calendario (`components/carreras/`) y
 * scripts/demo-grupo.ts. Los vocabularios cerrados de deporte y distancia
 * viven en `lib/periodization/vocabulario-modalidad.ts` (un sitio); aquí solo
 * se traducen.
 */

import {
  esDeporteEvento,
  esDistanciaEvento,
  type DeporteEvento,
  type DistanciaEvento,
} from "@/lib/periodization/vocabulario-modalidad";
import { esTipoTransicion, type TipoTransicion } from "./ventana-de-carrera";

/** Lo que el entrenador escribe de una carrera. */
export interface DatosDeCarrera {
  nombre: string;
  /** Primer día (YYYY-MM-DD): la fecha que usa el motor. */
  fecha: string;
  /** Último día si dura varios. */
  fecha_fin: string | null;
  lugar: string | null;
  deporte: DeporteEvento | null;
  /** La distancia del MOTOR (vocabulario cerrado). */
  distancia: DistanciaEvento | null;
  /** La distancia tal y como la anuncia la organización («supersprint»). */
  distancia_oficial: string | null;
  por_equipos: boolean;
  categorias: string[];
  /** La página de la carrera. */
  enlace: string | null;
  /** De dónde salen los datos (URL o texto). */
  fuente: string | null;
  notas: string | null;
  /** null = el defecto por prioridad (ventana-de-carrera.ts). */
  dias_afinamiento: number | null;
  dias_transicion: number | null;
  /**
   * Qué hacen los días de transición: «volumen» (solo baja el volumen) o
   * «volumen_e_intensidad» (además, nada por encima de Z2). null = el
   * defecto, solo volumen (ventana-de-carrera.ts).
   */
  tipo_transicion: TipoTransicion | null;
}

/** Una carrera leída de la base. */
export interface Carrera extends DatosDeCarrera {
  id: string;
  alta: "calendario" | "importacion" | "participacion" | "migracion";
  alta_detalle: string | null;
}

export const COLUMNAS_CARRERA =
  "id, nombre, fecha, fecha_fin, lugar, deporte, distancia, distancia_oficial, por_equipos, categorias, enlace, fuente, notas, dias_afinamiento, dias_transicion, tipo_transicion, alta, alta_detalle";

export const LIMITES = {
  nombre: 200,
  lugar: 120,
  distanciaOficial: 80,
  enlace: 500,
  fuente: 500,
  notas: 2000,
  categorias: 20,
  diasAfinamiento: 42,
  diasTransicion: 60,
} as const;

/* -------------------------------------------------------------------------- */
/* Palabras de un calendario → vocabulario de la app                          */
/* -------------------------------------------------------------------------- */

function sinTildes(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

/** Palabras de un calendario → `athlete_goal_events.sport` (los códigos válidos pasan tal cual). */
const DEPORTE_DEL_CALENDARIO: Record<string, DeporteEvento> = {
  triatlon: "triathlon",
  duatlon: "duathlon",
  carrera: "run",
  "carrera a pie": "run",
  running: "run",
  atletismo: "run",
  ciclismo: "bike",
  bici: "bike",
  natacion: "swim",
  "aguas abiertas": "swim",
  otro: "other",
};

/**
 * Palabras de un calendario → la distancia del motor y, si no es la misma
 * palabra, la oficial. `supersprint` no existe para el motor: es un sprint
 * (su volumen y su taper son los de un sprint) y la palabra se conserva.
 */
const DISTANCIA_DEL_CALENDARIO: Record<string, { distancia: DistanciaEvento; oficial?: string }> = {
  supersprint: { distancia: "sprint", oficial: "supersprint" },
  "super sprint": { distancia: "sprint", oficial: "supersprint" },
  olimpico: { distancia: "olympic" },
  olimpica: { distancia: "olympic" },
  estandar: { distancia: "olympic", oficial: "estándar" },
  "media distancia": { distancia: "70.3", oficial: "media distancia" },
  "medio ironman": { distancia: "70.3" },
  "larga distancia": { distancia: "ironman", oficial: "larga distancia" },
  "media maraton": { distancia: "half_marathon" },
  maraton: { distancia: "marathon" },
  "5 km": { distancia: "5k" },
  "10 km": { distancia: "10k" },
  personalizada: { distancia: "custom" },
};

/** «Duatlón» → `duathlon`. null = no se reconoce. */
export function deporteDeTexto(s: string | null | undefined): DeporteEvento | null {
  if (!s || !s.trim()) return null;
  if (esDeporteEvento(s.trim())) return s.trim() as DeporteEvento;
  return DEPORTE_DEL_CALENDARIO[sinTildes(s)] ?? null;
}

/** «supersprint» → `{ distancia: "sprint", oficial: "supersprint" }`. null = no se reconoce. */
export function distanciaDeTexto(
  s: string | null | undefined,
): { distancia: DistanciaEvento; oficial: string | null } | null {
  if (!s || !s.trim()) return null;
  if (esDistanciaEvento(s.trim())) return { distancia: s.trim() as DistanciaEvento, oficial: null };
  const m = DISTANCIA_DEL_CALENDARIO[sinTildes(s)];
  return m ? { distancia: m.distancia, oficial: m.oficial ?? null } : null;
}

/* -------------------------------------------------------------------------- */
/* Validación (una regla para el formulario, el importador y la escritura)     */
/* -------------------------------------------------------------------------- */

/** ¿«YYYY-MM-DD» de un día que existe? */
export function esFechaReal(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function esEnlace(s: unknown): boolean {
  return typeof s === "string" && s.length <= LIMITES.enlace && /^https?:\/\/[^\s]+$/.test(s);
}

/** Un texto con dominio («live2025.fetri.es/Calendar») → URL con https. null si no lo parece. */
export function enlaceDeTexto(s: string | null | undefined): string | null {
  if (!s) return null;
  const t = s.trim();
  if (esEnlace(t)) return t;
  const m = t.match(/(https?:\/\/[^\s)]+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)+\.[a-z]{2,}(?:\/[^\s)]*)?)/i);
  if (!m) return null;
  const url = m[1].startsWith("http") ? m[1] : `https://${m[1]}`;
  return esEnlace(url) ? url : null;
}

function texto(v: unknown, max: number): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s.length === 0 ? null : s.slice(0, Math.max(0, max));
}

function dias(v: unknown, max: number): number | null | "mal" {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
  if (!Number.isInteger(n) || n < 0 || n > max) return "mal";
  return n;
}

/** Lo que llega (formulario, importador): todo opcional y sin tipar. */
export type EntradaDeCarrera = Partial<Record<keyof DatosDeCarrera, unknown>>;

/**
 * Valida y normaliza una carrera. Devuelve el PRIMER error en el idioma del
 * entrenador (o los datos listos para escribir).
 */
export function validarCarrera(e: EntradaDeCarrera): { ok: true; datos: DatosDeCarrera } | { ok: false; error: string } {
  const nombre = texto(e.nombre, 10_000) ?? "";
  if (nombre.length === 0) return { ok: false, error: "La carrera necesita un nombre." };
  if (nombre.length > LIMITES.nombre) return { ok: false, error: `Nombre demasiado largo (máx. ${LIMITES.nombre}).` };
  if (!esFechaReal(e.fecha)) return { ok: false, error: "La fecha de la carrera no es un día válido." };
  const fin = e.fecha_fin == null || e.fecha_fin === "" ? null : e.fecha_fin;
  if (fin != null && !esFechaReal(fin)) return { ok: false, error: "La fecha de fin no es un día válido." };
  if (fin != null && (fin as string) < (e.fecha as string)) return { ok: false, error: "La fecha de fin es anterior al inicio." };
  const deporte = e.deporte == null || e.deporte === "" ? null : e.deporte;
  if (deporte != null && !esDeporteEvento(deporte)) return { ok: false, error: "Deporte no válido." };
  const distancia = e.distancia == null || e.distancia === "" ? null : e.distancia;
  if (distancia != null && !esDistanciaEvento(distancia)) return { ok: false, error: "Distancia no válida." };
  const enlace = texto(e.enlace, 10_000);
  if (enlace != null && !esEnlace(enlace)) return { ok: false, error: "El enlace tiene que empezar por http:// o https://." };
  const lugar = texto(e.lugar, 10_000);
  if (lugar != null && lugar.length > LIMITES.lugar) return { ok: false, error: `Lugar demasiado largo (máx. ${LIMITES.lugar}).` };
  const oficial = texto(e.distancia_oficial, 10_000);
  if (oficial != null && oficial.length > LIMITES.distanciaOficial) return { ok: false, error: "Distancia oficial demasiado larga." };
  const fuente = texto(e.fuente, 10_000);
  if (fuente != null && fuente.length > LIMITES.fuente) return { ok: false, error: `Fuente demasiado larga (máx. ${LIMITES.fuente}).` };
  const notas = texto(e.notas, 10_000);
  if (notas != null && notas.length > LIMITES.notas) return { ok: false, error: `Notas demasiado largas (máx. ${LIMITES.notas}).` };
  const catsCrudas = Array.isArray(e.categorias)
    ? e.categorias
    : typeof e.categorias === "string"
      ? e.categorias.split(/[,|]/)
      : [];
  const categorias = [...new Set(catsCrudas.map((c) => String(c).trim()).filter((c) => c.length > 0 && c.length <= 40))];
  if (categorias.length > LIMITES.categorias) return { ok: false, error: "Demasiadas categorías." };
  const af = dias(e.dias_afinamiento, LIMITES.diasAfinamiento);
  if (af === "mal") return { ok: false, error: `Los días de afinamiento van de 0 a ${LIMITES.diasAfinamiento}.` };
  const tr = dias(e.dias_transicion, LIMITES.diasTransicion);
  if (tr === "mal") return { ok: false, error: `Los días de transición van de 0 a ${LIMITES.diasTransicion}.` };
  const tipo = e.tipo_transicion == null || e.tipo_transicion === "" ? null : e.tipo_transicion;
  if (tipo != null && !esTipoTransicion(tipo)) return { ok: false, error: "Qué hacen los días de transición: no lo entiendo." };
  const porEquipos = e.por_equipos === true || e.por_equipos === "true" || e.por_equipos === "on";
  return {
    ok: true,
    datos: {
      nombre,
      fecha: e.fecha as string,
      fecha_fin: fin === e.fecha ? null : ((fin as string | null) ?? null),
      lugar,
      deporte: (deporte as DeporteEvento | null) ?? null,
      distancia: (distancia as DistanciaEvento | null) ?? null,
      distancia_oficial: oficial,
      por_equipos: porEquipos,
      categorias,
      enlace,
      fuente,
      notas,
      dias_afinamiento: af,
      dias_transicion: tr,
      tipo_transicion: tipo,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Textos                                                                      */
/* -------------------------------------------------------------------------- */

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** «30–31 ene 2027» / «3 abr 2027» / «30 ene – 1 feb 2027». */
export function textoDeFechas(fecha: string, fin: string | null): string {
  const [y, m, d] = fecha.split("-").map(Number);
  if (!fin || fin === fecha) return `${d} ${MESES[m - 1]} ${y}`;
  const [y2, m2, d2] = fin.split("-").map(Number);
  if (y2 === y && m2 === m) return `${d}–${d2} ${MESES[m - 1]} ${y}`;
  if (y2 === y) return `${d} ${MESES[m - 1]} – ${d2} ${MESES[m2 - 1]} ${y}`;
  return `${d} ${MESES[m - 1]} ${y} – ${d2} ${MESES[m2 - 1]} ${y2}`;
}

/** El dominio de un enlace, para enseñarlo corto («fetri.es»). */
export function dominioDe(enlace: string): string {
  try {
    return new URL(enlace).hostname.replace(/^www\./, "");
  } catch {
    return enlace;
  }
}
