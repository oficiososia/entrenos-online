/**
 * LA FICHA DE UNA CARRERA DEL CATÁLOGO, en castellano y sin filas vacías (QA
 * de Competiciones, 29-nov, 5.2–5.4 y 5.7): qué filas del recorrido se pintan
 * (y la distancia a pie que no publica la organización, de la distancia del
 * motor), la logística oficial en filas (salida, meta, dorsal, feria,
 * consigna, cajones, transporte), el nombre de cada fuente (nada de
 * «logistica.meta») y el del deporte y el estado de la fecha; y la edición,
 * que distingue dos fichas de la misma carrera (Valencia 2026 y 2027).
 *
 * Puro. Lo llaman `app/(app)/competiciones/catalogo/[id]/page.tsx` (la ficha),
 * `components/competiciones/catalogo.tsx` (la lista) y
 * `components/competiciones/lanzar.tsx` (el buscador de carrera).
 */
import { etiquetaDeporteEvento } from "@/lib/periodization/vocabulario-modalidad";

import { horarioDelDia, type Logistica } from "./logistica";
import { TRAMOS, type EntradaDelCatalogo, type EstadoDeFecha, type Tramo, type TramoDelRecorrido } from "./modelo";
import { fmtDistanciaOficial } from "./rango";
import { METROS_DE_CARRERA, type DistanciaDelMotor } from "./reglas";

export const NOMBRE_DEL_TRAMO: Record<Tramo, string> = { natacion: "Natación", bici: "Bici", carrera: "Carrera a pie" };

export const ESTADO_DE_LA_FECHA: Record<EstadoDeFecha, string> = {
  confirmada_oficial: "oficial",
  confirmada_fuente_institucional: "fuente institucional",
  confirmada_nota_patrocinador: "nota de un patrocinador",
  confirmada_fuente_prensa: "prensa",
  confirmada_agregador: "agregador",
  pendiente_anuncio: "por anunciar",
};

/** «run» → «Carrera a pie», «triathlon» → «Triatlón» (el vocabulario de las carreras, un sitio). */
export const nombreDelDeporte = (deporte: string): string => etiquetaDeporteEvento(deporte);

const meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"];

/** «2026-12-06» → «6 dic 2026»; sin fecha, «por anunciar». */
export function fechaCorta(iso: string | null | undefined): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return "por anunciar";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number) as [number, number, number];
  return `${d} ${meses[m - 1]} ${y}`;
}

/* ── El recorrido ────────────────────────────────────────────────────────── */

export interface FilaDelRecorrido {
  tramo: Tramo;
  nombre: string;
  distancia: string | null;
  desnivel: string | null;
  perfil: string | null;
  circuito: string | null;
  vueltas: string | null;
}

/** La distancia oficial sin precisión falsa (la media, «21,1 km»: `fmtDistanciaOficial`). */
const km = fmtDistanciaOficial;
const texto = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : typeof v === "number" && Number.isFinite(v) ? String(v) : null);

/**
 * Solo los tramos con algún dato. A pie, si la organización no da los metros,
 * los de la distancia (un maratón, 42,195 km): lo único que es solo carrera.
 */
export function filasDelRecorrido(c: Pick<EntradaDelCatalogo, "recorrido" | "distancia" | "deporte">): FilaDelRecorrido[] {
  return TRAMOS.flatMap((t) => {
    const x: TramoDelRecorrido = c.recorrido?.[t] ?? {};
    const metros =
      typeof x.distancia_m === "number" && x.distancia_m > 0
        ? x.distancia_m
        : t === "carrera" && c.deporte === "run"
          ? (METROS_DE_CARRERA[c.distancia as DistanciaDelMotor] ?? null)
          : null;
    const fila: FilaDelRecorrido = {
      tramo: t,
      nombre: NOMBRE_DEL_TRAMO[t],
      distancia: metros ? km(metros) : null,
      desnivel: typeof x.desnivel_positivo_m === "number" && x.desnivel_positivo_m > 0 ? `${x.desnivel_positivo_m} m` : null,
      perfil: texto(x.perfil) ?? texto(x.agua),
      circuito: texto(x.tipo_circuito) ?? texto(x.circuito),
      vueltas: texto(x.vueltas),
    };
    return fila.distancia || fila.desnivel || fila.perfil || fila.circuito || fila.vueltas ? [fila] : [];
  });
}

/* ── La logística ────────────────────────────────────────────────────────── */

export interface FilaDeLaLogistica {
  clave: keyof Logistica;
  nombre: string;
  /** Lo que dice la organización, en una línea. */
  valor: string;
  url: string | null;
}

const juntos = (...xs: Array<string | null | undefined>) => xs.filter((x): x is string => !!x && !!x.trim()).join(" · ");

/** Los bloques de la logística oficial con algo que decir, en el orden del día de la carrera. */
export function filasDeLaLogistica(l: Logistica | null | undefined): FilaDeLaLogistica[] {
  if (!l) return [];
  const filas: FilaDeLaLogistica[] = [
    { clave: "dorsal", nombre: "Recogida de dorsal", valor: l.dorsal ? juntos(l.dorsal.lugar, l.dorsal.direccion, ...l.dorsal.dias.map((d) => `${fechaCorta(d.fecha)} ${horarioDelDia(d)}`)) : "", url: l.dorsal?.url ?? null },
    { clave: "feria", nombre: "Feria", valor: l.feria ? juntos(l.feria.nombre, l.feria.lugar) : "", url: l.feria?.url ?? null },
    { clave: "transporte", nombre: "Transporte", valor: l.transporte?.nota ?? "", url: l.transporte?.url ?? null },
    { clave: "consigna", nombre: "Consigna", valor: l.consigna ? juntos(l.consigna.lugar, l.consigna.cierre ? `cierra ${l.consigna.cierre}` : null) : "", url: l.consigna?.url ?? null },
    { clave: "cajones", nombre: "Cajones de salida", valor: l.cajones?.cierre ? `cierran ${l.cajones.cierre}` : "", url: l.cajones?.url ?? null },
    { clave: "salida", nombre: "Salida", valor: l.salida?.lugar ?? "", url: null },
    { clave: "meta", nombre: "Meta", valor: l.meta?.lugar ?? "", url: null },
  ];
  return filas.filter((f) => f.valor.trim() || f.url);
}

/* ── Las fuentes ─────────────────────────────────────────────────────────── */

const NOMBRE_DEL_CAMPO: Record<string, string> = {
  fecha: "Fecha",
  fecha_anterior: "Edición anterior",
  web_oficial: "Web oficial",
  ciudad: "Sede",
  hora_salida: "Hora de salida",
  avituallamientos: "Avituallamientos",
  cortes: "Cortes",
  normativa_url: "Normativa",
  clima_tipico: "Clima típico",
  participantes_aprox: "Participantes",
  sello: "Sello",
  logistica: "Logística",
  recorrido: "Recorrido",
  extra: "Otros",
  // Los de dentro.
  natacion: "natación",
  bici: "bici",
  carrera: "carrera a pie",
  agua: "agua",
  temperatura_agua_c: "temperatura del agua",
  drafting_permitido: "drafting",
  perfil: "perfil",
  desnivel_positivo_m: "desnivel",
  tipo_circuito: "tipo de circuito",
  circuito: "circuito",
  vueltas: "vueltas",
  distancia_m: "distancia",
  neopreno_habitual: "neopreno",
  km: "kilómetros",
  dorsal: "recogida de dorsal",
  feria: "feria",
  consigna: "consigna",
  cajones: "cajones",
  transporte: "transporte",
  salida: "salida",
  meta: "meta",
  recorrido_planos: "planos del recorrido",
};

/** «logistica.meta» → «Logística · meta»; «recorrido.carrera.tipo_circuito» → «Recorrido · carrera a pie · tipo de circuito»; «logistica[2]» → «Logística (2)». */
export function nombreDeLaFuente(clave: string): string {
  return clave
    .split(".")
    .map((parte, i) => {
      const [, base, n] = /^([^[]+)(?:\[(\d+)\])?$/.exec(parte) ?? [null, parte, undefined];
      const nombre = NOMBRE_DEL_CAMPO[base ?? parte] ?? (base ?? parte).replace(/_/g, " ");
      const conMayuscula = i === 0 ? nombre.charAt(0).toUpperCase() + nombre.slice(1) : nombre;
      return n ? `${conMayuscula} (${n})` : conMayuscula;
    })
    .join(" · ");
}
