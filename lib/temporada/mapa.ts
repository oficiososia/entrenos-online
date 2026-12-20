/**
 * lib/temporada/mapa.ts — EL MAPA de la pantalla de Temporada nueva
 * (`/temporada/atleta/[id]` y `/temporada/grupo/[id]`), sin BD y sin React:
 * una columna por semana con lo que pintan sus filas de serie (Carreras,
 * Bloque, Natación, Bici, Carrera, Horas) y sus capas (TSS, CTL / TSB, Zonas).
 *
 * NO HAY UN SEGUNDO CÁLCULO: todo sale del `MapaTemporada` que da el motor de
 * siempre (`mapaDelBorrador`, lib/periodization/mapa-temporada/fuente.ts), el
 * mismo que pinta el mapa viejo y la tabla del equipo. Aquí solo se elige qué
 * se enseña y con qué nombre (decisiones 1 y 5 de
 * docs/auditoria-2026-12/DECISIONES-PERIODIZACION.md).
 *
 * Lo llaman las páginas de `app/(app)/temporada/` y lo prueba `mapa.test.ts`.
 */

import type { CasillaEnMapa, DeporteDeResistencia, MapaTemporada } from "@/lib/periodization/mapa-temporada/tipos";
import { zonasDeFoco } from "@/lib/periodization/mapa-temporada/zonas-de-foco";
import type { TrainingPhaseCode } from "@/lib/periodization/phase-map";
import type { EventPriority } from "@/lib/planning/event-windows";

/** Las disciplinas con fila propia en el mapa, en su orden. */
export const DISCIPLINAS_DEL_MAPA: ReadonlyArray<{ codigo: DeporteDeResistencia; nombre: string }> = [
  { codigo: "natacion", nombre: "Natación" },
  { codigo: "ciclismo", nombre: "Bici" },
  { codigo: "carrera", nombre: "Carrera" },
];

/** Las capas que se encienden encima de las filas de serie. */
export const CAPAS = ["tss", "ctl", "zonas"] as const;
export type Capa = (typeof CAPAS)[number];
export const NOMBRE_DE_CAPA: Record<Capa, string> = { tss: "TSS", ctl: "CTL / TSB", zonas: "Zonas" };

/** `?capas=tss,zonas` → las capas encendidas (desconocidas y repetidas fuera). */
export function parseCapas(v: string | string[] | undefined | null): Capa[] {
  const raw = Array.isArray(v) ? v.join(",") : (v ?? "");
  const pedidas = new Set(raw.split(",").map((s) => s.trim()));
  return CAPAS.filter((c) => pedidas.has(c));
}

/** Las capas tras encender o apagar `capa`, en el orden de `CAPAS`. */
export function alternarCapa(actuales: readonly Capa[], capa: Capa): Capa[] {
  const set = new Set(actuales);
  if (set.has(capa)) set.delete(capa);
  else set.add(capa);
  return CAPAS.filter((c) => set.has(c));
}

/** Una carrera tal como la pinta la fila «Carreras». */
export interface CarreraDeLaTemporada {
  nombre: string;
  fecha: string;
  prioridad: EventPriority;
}

/** El bloque de una semana. */
export interface BloqueDeLaColumna {
  /** Índice del bloque en el mapa (el mismo para todas sus semanas). */
  indice: number;
  nombre: string;
  /** La fase que manda en el bloque (la más repetida entre sus disciplinas), para el color. */
  fase: TrainingPhaseCode | null;
  /** ¿Es la primera semana del bloque? (ahí se escribe su nombre). */
  primeraSemana: boolean;
}

/** Una semana del mapa. */
export interface ColumnaDelMapa {
  lunes: string;
  bloque: BloqueDeLaColumna | null;
  horas: Record<DeporteDeResistencia, number>;
  horasTotal: number;
  tss: number;
  ctl: number | null;
  tsb: number | null;
  /** Las zonas de foco del bloque esa semana, en corto («Z2», «Z2 · Z4»); null = ninguna. */
  zonas: string | null;
  carreras: CarreraDeLaTemporada[];
  /** ¿Cae hoy en esta semana? */
  esLaDeHoy: boolean;
}

function domingoDe(lunes: string): string {
  const d = new Date(`${lunes}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 6);
  return d.toISOString().slice(0, 10);
}

function faseQueManda(casillas: Record<DeporteDeResistencia, CasillaEnMapa> | undefined): TrainingPhaseCode | null {
  if (!casillas) return null;
  const cuenta = new Map<TrainingPhaseCode, number>();
  for (const { codigo } of DISCIPLINAS_DEL_MAPA) {
    const f = casillas[codigo]?.fase;
    if (f) cuenta.set(f, (cuenta.get(f) ?? 0) + 1);
  }
  let mejor: TrainingPhaseCode | null = null;
  let max = 0;
  for (const [f, n] of cuenta) {
    if (n > max) {
      mejor = f;
      max = n;
    }
  }
  return mejor;
}

/** Las zonas de foco de un bloque, sin repetir, en orden de Z1 a Z8. */
export function zonasDelBloque(casillas: Record<DeporteDeResistencia, CasillaEnMapa> | undefined): string | null {
  if (!casillas) return null;
  const set = new Set<string>();
  for (const { codigo } of DISCIPLINAS_DEL_MAPA) {
    const c = casillas[codigo];
    if (!c || c.estado === "no_entra") continue;
    for (const z of zonasDeFoco(c.zona_foco)) set.add(z);
  }
  if (set.size === 0) return null;
  return [...set].sort().join(" · ");
}

/**
 * Las columnas del mapa: una por semana del motor, con su bloque, sus horas,
 * su carga y sus carreras. PURA.
 */
export function columnasDelMapa(args: {
  mapa: MapaTemporada;
  carreras: readonly CarreraDeLaTemporada[];
  hoy: string;
}): ColumnaDelMapa[] {
  const { mapa, hoy } = args;
  const bloques = new Map(mapa.bloques.map((b) => [b.indice, b] as const));
  let anterior: number | null = null;
  return mapa.semanas.map((s) => {
    const domingo = domingoDe(s.inicio);
    const b = s.bloque != null ? bloques.get(s.bloque) : undefined;
    const bloque: BloqueDeLaColumna | null =
      s.bloque != null
        ? {
            indice: s.bloque,
            nombre: b?.nombre?.trim() || `Bloque ${s.bloque + 1}`,
            fase: faseQueManda(b?.casillas),
            primeraSemana: anterior !== s.bloque,
          }
        : null;
    anterior = s.bloque;
    return {
      lunes: s.inicio,
      bloque,
      horas: { natacion: s.horas.natacion ?? 0, ciclismo: s.horas.ciclismo ?? 0, carrera: s.horas.carrera ?? 0 },
      horasTotal: s.horas_total,
      tss: s.tss,
      ctl: s.ctl,
      tsb: s.tsb,
      zonas: zonasDelBloque(b?.casillas),
      carreras: args.carreras
        .filter((c) => c.fecha >= s.inicio && c.fecha <= domingo)
        .sort((x, y) => x.fecha.localeCompare(y.fecha)),
      esLaDeHoy: hoy >= s.inicio && hoy <= domingo,
    };
  });
}

/**
 * La semana que se abre debajo del mapa: la pedida si es del mapa; si no, la
 * de hoy; si hoy cae fuera, la primera que aún no ha pasado; si todas pasaron,
 * la última. `null` = el mapa no tiene semanas.
 */
export function semanaQueSeAbre(columnas: readonly { lunes: string; esLaDeHoy: boolean }[], pedida: string | null | undefined, hoy: string): string | null {
  if (columnas.length === 0) return null;
  if (pedida && columnas.some((c) => c.lunes === pedida)) return pedida;
  const deHoy = columnas.find((c) => c.esLaDeHoy);
  if (deHoy) return deHoy.lunes;
  const futura = columnas.find((c) => c.lunes > hoy);
  return (futura ?? columnas[columnas.length - 1]).lunes;
}

/** «10,5» — horas con una coma decimal y sin ceros de más. */
export function textoDeHoras(h: number): string {
  if (!Number.isFinite(h) || h <= 0) return "";
  const r = Math.round(h * 10) / 10;
  return r.toLocaleString("es-ES", { maximumFractionDigits: 1 });
}

/** «9 h 40'» — horas de una semana para la cabecera de la semana. */
export function textoDeHorasLargo(h: number): string {
  if (!Number.isFinite(h) || h <= 0) return "0 h";
  const min = Math.round(h * 60);
  const hh = Math.floor(min / 60);
  const mm = min % 60;
  return mm === 0 ? `${hh} h` : `${hh} h ${String(mm).padStart(2, "0")}'`;
}

/** «+8» / «−6» — el TSB con su signo tipográfico. */
export function textoDeTsb(tsb: number | null): string {
  if (tsb == null) return "";
  const r = Math.round(tsb);
  return r > 0 ? `+${r}` : r < 0 ? `−${Math.abs(r)}` : "0";
}

/** «Semana 4 · 20–26 ene» */
export function rotuloDeLaSemana(lunes: string, numero: number | null): string {
  const ini = new Date(`${lunes}T00:00:00Z`);
  const fin = new Date(`${domingoDe(lunes)}T00:00:00Z`);
  const mes = (d: Date) => d.toLocaleDateString("es-ES", { month: "short", timeZone: "UTC" }).replace(".", "");
  const rango =
    ini.getUTCMonth() === fin.getUTCMonth()
      ? `${ini.getUTCDate()}–${fin.getUTCDate()} ${mes(fin)}`
      : `${ini.getUTCDate()} ${mes(ini)} – ${fin.getUTCDate()} ${mes(fin)}`;
  return numero != null ? `Semana ${numero} · ${rango}` : rango;
}

/** El año de la temporada para el título: el del fin (la temporada nov→oct lleva el del año de su carrera). */
export function anoDeLaTemporada(fin: string): string {
  return fin.slice(0, 4);
}

/** La URL de la Temporada con su semana abierta y sus capas (`?semana=&capas=`). */
export function hrefDeTemporada(ruta: string, estado: { semana?: string | null; capas?: readonly Capa[] }): string {
  const q = new URLSearchParams();
  if (estado.semana) q.set("semana", estado.semana);
  if (estado.capas && estado.capas.length > 0) q.set("capas", estado.capas.join(","));
  const s = q.toString();
  return s ? `${ruta}?${s}` : ruta;
}

/** Rutas de la pantalla propia de Temporada. */
export function rutaDeTemporada(dueno: { tipo: "atleta" | "grupo"; id: string }): string {
  return `/temporada/${dueno.tipo}/${dueno.id}`;
}

/** Lo que la cabecera de la semana abierta saca de la estructura guardada del plan. */
export interface SemanaDelGuardado {
  microcycleId: string;
  /** Nº de la semana en la temporada (1-based). */
  numero: number;
  bloque: { id: string; nombre: string; etiqueta: string } | null;
  anterior: { id: string; lunes: string } | null;
}

/**
 * La semana del lunes `lunes` en la estructura guardada (`EstructuraGuardada`):
 * su número, su bloque («Base · carga») y la de antes. `null` = no existe aún. PURA.
 */
export function semanaDelGuardado(
  guardado: {
    bloques: ReadonlyArray<{ id: string; inicio: string; objetivo: string | null; phase_code: string | null }>;
    semanas: ReadonlyArray<{ id: string; lunes: string; mesocycle_id: string; microcycle_type: string | null }>;
  },
  lunes: string,
): SemanaDelGuardado | null {
  const semanas = [...guardado.semanas].sort((a, b) => a.lunes.localeCompare(b.lunes));
  const i = semanas.findIndex((s) => s.lunes === lunes);
  if (i < 0) return null;
  const s = semanas[i];
  const bloques = [...guardado.bloques].sort((a, b) => a.inicio.localeCompare(b.inicio));
  const j = bloques.findIndex((b) => b.id === s.mesocycle_id);
  const b = j >= 0 ? bloques[j] : null;
  const nombre = b ? b.objetivo?.trim() || `Bloque ${j + 1}` : null;
  const tipo = s.microcycle_type ? s.microcycle_type.replace(/_/g, " ") : null;
  return {
    microcycleId: s.id,
    numero: i + 1,
    bloque: b && nombre ? { id: b.id, nombre, etiqueta: [nombre, tipo].filter(Boolean).join(" · ") } : null,
    anterior: i > 0 ? { id: semanas[i - 1].id, lunes: semanas[i - 1].lunes } : null,
  };
}
