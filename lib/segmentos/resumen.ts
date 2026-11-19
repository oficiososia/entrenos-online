/**
 * LO QUE SE ENSEÑA DE LOS PASOS de un segmento («Mis segmentos», Nexo): el
 * mejor, el último y lo que los separa; la tabla «Tiempos» (qué columnas
 * tienen dato, cómo se ordena) y cómo se escribe cada cifra.
 *
 * Reglas (MIS-SEGMENTOS §4.1 y §5):
 *   · el MEJOR solo cuenta los pasos `ok`: uno con el GPS dudoso o con una
 *     parada dentro se enseña, marcado, pero no es marca;
 *   · el ÚLTIMO es el más reciente, sea como sea;
 *   · la diferencia de cada paso es contra el mejor.
 *
 * Lo usan la lectura (`segmentos-queries.ts`) y las pantallas de
 * `/rutas/segmentos` (`components/segmentos/`), y en la app del entrenador
 * las de `/athletes/segmentos`. PURO, con su test al lado. ES EL MISMO FICHERO
 * EN LAS DOS APPS.
 */
import { PAUSA_S } from "@/lib/actividades/serie";
import { formatNumber, formatPaceValue, formatReloj } from "@/lib/format";

import type { CalidadDelPaso, DeporteDeSegmento, PasoPorSegmento, Segmento } from "./segmento";

/** Lo mínimo de un paso para resumir. */
export type PasoBreve = Pick<PasoPorSegmento, "actividadId" | "inicioAt" | "duracionS" | "pausaS" | "calidad">;

export interface ResumenDePasos {
  veces: number;
  /** El más rápido de los `ok`; `null` si no hay ninguno `ok`. */
  mejor: PasoBreve | null;
  /** El más reciente. */
  ultimo: PasoBreve | null;
  /** Segundos del último sobre el mejor; 0 si el último ES el mejor; `null` sin mejor. */
  deltaS: number | null;
}

export function resumenDePasos(pasos: readonly PasoBreve[]): ResumenDePasos {
  let mejor: PasoBreve | null = null;
  let ultimo: PasoBreve | null = null;
  for (const p of pasos) {
    if (p.calidad === "ok" && (!mejor || p.duracionS < mejor.duracionS)) mejor = p;
    if (!ultimo || p.inicioAt > ultimo.inicioAt) ultimo = p;
  }
  return {
    veces: pasos.length,
    mejor,
    ultimo,
    deltaS: mejor && ultimo ? Math.max(0, Math.round(ultimo.duracionS) - Math.round(mejor.duracionS)) : null,
  };
}

/** Un segmento con el resumen de sus pasos: una fila de la lista. */
export interface SegmentoEnLaLista extends Segmento {
  resumen: ResumenDePasos;
}

/** Los de pasada más reciente primero; los que no tienen ninguna, después, por nombre; los archivados, al final. */
export function ordenarLaLista(segmentos: readonly SegmentoEnLaLista[]): SegmentoEnLaLista[] {
  const cuando = (s: SegmentoEnLaLista) => s.resumen.ultimo?.inicioAt ?? "";
  return [...segmentos].sort(
    (a, b) =>
      Number(!!a.archivadoAt) - Number(!!b.archivadoAt) ||
      cuando(b).localeCompare(cuando(a)) ||
      a.nombre.localeCompare(b.nombre, "es"),
  );
}

// ─────────────────────────────────────────────────────────── La tabla «Tiempos»

export type ColumnaDeTiempos = "fecha" | "tiempo" | "ritmo" | "potencia" | "fc" | "vam";

/** Qué columnas se pintan: las fijas y las que tienen dato en algún paso. En carrera, el ritmo antes que los vatios. */
export function columnasDeTiempos(pasos: readonly PasoPorSegmento[], deporte: DeporteDeSegmento): ColumnaDeTiempos[] {
  const hay = (f: (p: PasoPorSegmento) => number | null) => pasos.some((p) => f(p) != null);
  const columnas: ColumnaDeTiempos[] = ["fecha", "tiempo"];
  if (deporte === "carrera") columnas.push("ritmo");
  if (hay((p) => p.potenciaW)) columnas.push("potencia");
  if (hay((p) => p.fcMedia)) columnas.push("fc");
  if (hay((p) => p.vamMh)) columnas.push("vam");
  return columnas;
}

const VALOR: Record<ColumnaDeTiempos, (p: PasoPorSegmento) => number | string | null> = {
  fecha: (p) => p.inicioAt,
  tiempo: (p) => p.duracionS,
  // El ritmo ordena como el tiempo: más rápido, menos segundos por km.
  ritmo: (p) => (p.velocidadMs ? 1000 / p.velocidadMs : null),
  potencia: (p) => p.potenciaW,
  fc: (p) => p.fcMedia,
  vam: (p) => p.vamMh,
};

export interface OrdenDeTiempos {
  por: ColumnaDeTiempos;
  /** `true`: de menor a mayor. */
  ascendente: boolean;
}

/** Al abrir: el más reciente primero. */
export const ORDEN_INICIAL: OrdenDeTiempos = { por: "fecha", ascendente: false };

/** Tocar una cabecera: la misma, da la vuelta; otra, empieza por lo mejor (el tiempo y el ritmo, de menos a más). */
export function alTocarLaCabecera(orden: OrdenDeTiempos, columna: ColumnaDeTiempos): OrdenDeTiempos {
  if (orden.por === columna) return { por: columna, ascendente: !orden.ascendente };
  return { por: columna, ascendente: columna === "tiempo" || columna === "ritmo" };
}

/** Los pasos en ese orden; los que no tienen el dato, al final. */
export function ordenarPasos(pasos: readonly PasoPorSegmento[], orden: OrdenDeTiempos): PasoPorSegmento[] {
  const valor = VALOR[orden.por];
  return [...pasos].sort((a, b) => {
    const x = valor(a);
    const y = valor(b);
    if (x == null || y == null) return Number(x == null) - Number(y == null);
    const c = typeof x === "string" ? x.localeCompare(String(y)) : x - (y as number);
    return (orden.ascendente ? c : -c) || b.inicioAt.localeCompare(a.inicioAt);
  });
}

// ─────────────────────────────────────────────────────────── Cómo se escribe

/** «21:04», «1:02:10». */
export const reloj = (s: number): string => formatReloj(s);

/**
 * Lo que tarda de más sobre el mejor: «+1:06»; lo mismo (0), «—». Un paso que
 * no es limpio puede ir más rápido que el mejor (no es marca): «−0:12».
 */
export function masQueElMejor(s: number | null): string {
  if (s == null || s === 0) return "—";
  return s > 0 ? `+${formatReloj(s)}` : `−${formatReloj(-s)}`;
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const EN_MADRID = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" });

/** El día de un instante en la hora de Madrid, `AAAA-MM-DD`. */
export function diaEnMadrid(iso: string): string {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? EN_MADRID.format(t) : iso.slice(0, 10);
}

/** «12-oct-26»; sin el año si es el de `anoActual` («12-oct»). */
export function fechaDeTabla(iso: string, anoActual?: number): string {
  const [a, m, d] = diaEnMadrid(iso).split("-").map(Number);
  const base = `${d}-${MESES[(m || 1) - 1]}`;
  return a === anoActual ? base : `${base}-${String(a).slice(2)}`;
}

/** «6,9 km», «850 m». */
export function largoCorto(m: number): string {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toLocaleString("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: m < 10_000 ? 2 : 1 })} km`;
}

/** Los kilómetros, sin unidad (la lleva la cabecera de su columna): «6,9», «0,85». */
export const kmSolos = (m: number): string => (m / 1000).toLocaleString("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: m < 10_000 ? 2 : 1 });

/** La pendiente, sin unidad: «7,1»; lo llano, «—». */
export const pendienteSola = (pct: number): string => (Math.abs(pct) >= 0.5 ? pct.toLocaleString("es-ES", { maximumFractionDigits: 1 }) : "—");

/** «7,1 %». */
export const pendienteCorta = (pct: number): string => `${pendienteSola(pct)} %`;

/** La línea de medidas de un segmento: «6,9 km · 7,1 % · 490 m+». Lo llano, sin pendiente ni desnivel. */
export function medidasDelSegmento(s: Pick<Segmento, "largoM" | "pendientePct" | "subidaM">): string {
  const partes = [largoCorto(s.largoM)];
  if (Math.abs(s.pendientePct) >= 0.5) partes.push(pendienteCorta(s.pendientePct));
  if (s.subidaM > 0) partes.push(`${formatNumber(s.subidaM)} m+`);
  return partes.join(" · ");
}

/** Ritmo «4:32» (min/km) de una velocidad. */
export const ritmoDe = (ms: number | null): string => (ms && ms > 0 ? formatPaceValue(1000 / ms) : "—");

/** Un entero como los escribe la app (`formatNumber`); sin dato, «—». */
export const entero = (v: number | null): string => formatNumber(v == null ? null : Math.round(v));

/** La marca pegada al tiempo de un paso que no es limpio, con su texto para quien no la ve. */
export function marcaDelPaso(p: Pick<PasoBreve, "calidad" | "pausaS">): { signo: string; texto: string } | null {
  const calidad: CalidadDelPaso = p.calidad;
  if (calidad === "gps_dudoso") return { signo: "~", texto: "GPS dudoso" };
  if (calidad === "con_pausa" || p.pausaS > PAUSA_S) return { signo: "⏸", texto: `Con una parada de ${formatReloj(p.pausaS)}` };
  return null;
}
