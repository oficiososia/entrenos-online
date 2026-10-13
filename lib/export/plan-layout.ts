/**
 * Disposición del zip de export a TrainingPeaks — PURO (sin BD, sin server).
 *
 * Por qué existe: el zip no es solo "los ficheros"; es el material con el que
 * el entrenador MONTA el plan dentro de TrainingPeaks. TP no tiene ninguna vía
 * de auto-servicio que coloque un plan entero en el calendario, así que el
 * camino oficial es:
 *
 *   1. Importar los `.zwo` a la Workout Library — **de uno en uno**
 *      (verificado en vivo, agosto 2026: la UI no acepta lotes, pese a lo que
 *      sugiere la documentación de TrainingPeaks).
 *   2. Montar un **Training Plan** en TP colocando cada entreno en su
 *      semana/día (semanas numeradas, días genéricos — sin fechas).
 *   3. **Apply Plan** al atleta anclando por fecha de INICIO o de FIN. Anclar
 *      por fin = la fecha de la carrera A, que es justo como construimos
 *      nuestras periodizaciones (hacia atrás desde la competición).
 *
 * Ese "de uno en uno" manda en el diseño: los ficheros van deduplicados en
 * `biblioteca/` (cada entreno UNA vez, aunque el plan lo repita 20 semanas) y
 * el mapa semana/día → entreno vive en `_INDICE.csv`. Un plan de 38 semanas
 * pasa así de 368 importaciones a ~60, y la biblioteca queda montada para los
 * planes siguientes.
 */

import { toCsv } from "@/lib/export/csv";

/** Etiquetas de día en ASCII (los nombres de fichero no llevan acentos). */
const DAY_LABELS = ["dom", "lun", "mar", "mie", "jue", "vie", "sab"] as const;

const MS_PER_DAY = 86_400_000;

/** Parsea `YYYY-MM-DD` en UTC (evita que el huso mueva el día). */
function parseIsoUtc(iso: string): number | null {
  const ms = Date.parse(`${iso}T00:00:00Z`);
  return Number.isNaN(ms) ? null : ms;
}

/** Etiqueta corta del día de la semana de una fecha `YYYY-MM-DD`. */
export function dayLabel(date: string): string {
  const ms = parseIsoUtc(date);
  if (ms === null) return "";
  return DAY_LABELS[new Date(ms).getUTCDay()];
}

/**
 * Día dentro de la semana, 1-based, contando desde el `week_start` del
 * microciclo — así una semana que no empieza en lunes sigue numerando 1..7 en
 * el orden en que el entrenador la ve.
 *
 * Fallback cuando no hay `weekStart` (o las fechas no parsean): día ISO de la
 * semana (lunes = 1 … domingo = 7).
 */
export function dayIndex(weekStart: string | null, date: string): number {
  const dateMs = parseIsoUtc(date);
  if (dateMs === null) return 1;

  const startMs = weekStart ? parseIsoUtc(weekStart) : null;
  if (startMs !== null) {
    const offset = Math.round((dateMs - startMs) / MS_PER_DAY);
    if (offset >= 0 && offset <= 6) return offset + 1;
  }

  // ISO: getUTCDay() da 0 para domingo; lo llevamos a 7.
  return new Date(dateMs).getUTCDay() || 7;
}

/** Número de semana con dos dígitos: 3 → "S03". */
export function weekTag(weekNumber: number): string {
  return `S${String(weekNumber).padStart(2, "0")}`;
}

/**
 * Carpeta de la semana dentro del zip: `S03-2026-08-10`. Lleva la fecha de
 * inicio para que el entrenador sepa a qué semana real corresponde sin abrir
 * el índice (y para que ordene sola).
 */
export function weekFolderName(weekNumber: number, weekStart: string | null): string {
  return weekStart ? `${weekTag(weekNumber)}-${weekStart}` : weekTag(weekNumber);
}

/**
 * Nombre del CSV de UNA semana: el mismo que su .zip («entrenos-S03-2026-08-10»),
 * para que exportar varias semanas no dé ficheros con el mismo nombre.
 */
export function weekCsvFilename(weekNumber: number, weekStart: string | null): string {
  return `entrenos-${weekFolderName(weekNumber, weekStart)}.csv`;
}

/**
 * Carpeta de los entrenos dentro del zip. Los ficheros NO llevan semana ni día
 * en el nombre a propósito: cada uno es un entreno que se usa en muchas fechas
 * (un `S03-D2-` sería mentira en las otras). El día lo dice `_INDICE.csv`.
 */
export const LIBRARY_DIR = "biblioteca";

/**
 * Garantiza un nombre único dentro del zip (dos sesiones el mismo día con el
 * mismo título colisionarían): añade `-2`, `-3`… antes de la extensión.
 */
export function uniqueName(used: Set<string>, candidate: string): string {
  if (!used.has(candidate)) {
    used.add(candidate);
    return candidate;
  }
  const dot = candidate.lastIndexOf(".");
  const stem = dot >= 0 ? candidate.slice(0, dot) : candidate;
  const ext = dot >= 0 ? candidate.slice(dot) : "";
  let i = 2;
  let next = `${stem}-${i}${ext}`;
  while (used.has(next)) {
    i++;
    next = `${stem}-${i}${ext}`;
  }
  used.add(next);
  return next;
}

/* -------------------------------------------------------------------------- */
/* Índice                                                                     */
/* -------------------------------------------------------------------------- */

/** Una fila del índice del zip (una sesión). */
export interface PlanIndexRow {
  weekNumber: number;
  weekStart: string | null;
  /** Tipo de semana programado (CARGA/IMPACTO/REC…), si lo hay. */
  weekType: string | null;
  dayIndex: number;
  dayLabel: string;
  /** Fecha real programada, `YYYY-MM-DD`. */
  date: string;
  phaseName: string | null;
  disciplineName: string;
  sessionName: string;
  /** Ruta del fichero dentro del zip. */
  path: string;
  /** `zwo` = estructura importable; `txt` = solo texto. */
  format: "zwo" | "txt";
}

export const PLAN_INDEX_HEADER = [
  "semana",
  "dia",
  "dia_semana",
  "fecha",
  "tipo_semana",
  "fase",
  "disciplina",
  "sesion",
  "fichero",
  "formato",
] as const;

/**
 * BOM UTF-8. Este CSV lo abre el entrenador en Excel de un doble clic, y Excel
 * en Windows asume ANSI si no hay BOM ("Natación" → "NataciÃ³n"). El CSV de
 * TrainingPeaks (`rowsToCsv`) NO lo lleva a propósito: ese lo consumen
 * herramientas, no personas, y un BOM les rompe la primera columna.
 */
const UTF8_BOM = "﻿";

/**
 * Índice del zip en CSV: qué sesión va en qué semana/día. Es el mapa para
 * colocar el Training Plan en TP, y se abre en Excel de un doble clic.
 */
export function buildIndexCsv(rows: ReadonlyArray<PlanIndexRow>): string {
  const csv = toCsv(
    PLAN_INDEX_HEADER,
    rows.map((r) => [
      weekTag(r.weekNumber),
      String(r.dayIndex),
      r.dayLabel,
      r.date,
      r.weekType ?? "",
      r.phaseName ?? "",
      r.disciplineName,
      r.sessionName,
      r.path,
      r.format,
    ]),
  );
  return `${UTF8_BOM}${csv}\r\n`;
}

/* -------------------------------------------------------------------------- */
/* Léeme                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Instrucciones dentro del zip. Explica las DOS vías reales de TrainingPeaks
 * (Training Plan reutilizable vs. arrastrar al calendario en vivo) porque la
 * primera es la que convierte "N ficheros sueltos" en "un plan que se aplica a
 * un atleta con una fecha".
 */
export function buildReadme(input: {
  counts: { zwo: number; text: number };
  weeks: number;
  sessions: number;
}): string {
  const { counts, weeks, sessions } = input;
  const files = counts.zwo + counts.text;
  return [
    "Export a TrainingPeaks — Entrenos Online",
    "",
    `${sessions} sesiones en ${weeks} semanas, con ${files} entrenos distintos:`,
    `  ${counts.zwo} .zwo (estructura, se importan a TrainingPeaks)`,
    `  ${counts.text} .txt (solo texto: natación, fuerza y series por distancia)`,
    "",
    "La carpeta biblioteca/ trae cada entreno UNA vez, aunque el plan lo repita",
    "muchas semanas. _INDICE.csv dice qué entreno va en qué semana y día.",
    "",
    "PASO 1 — Montar la biblioteca (se hace UNA vez)",
    "  Calendar > Workout Library > el icono ⋮ de la carpeta > Import.",
    "  TrainingPeaks importa de uno en uno, así que son " + counts.zwo + " importaciones",
    "  para todo el plan. No hay que repetirlo nunca más: los planes siguientes",
    "  reutilizan estos mismos entrenos.",
    "  OJO: NO es el diálogo de subir actividad (ese es para entrenos ya",
    "  hechos: .fit/.tcx/.pwx) — ese rechaza los .zwo.",
    "",
    "PASO 2 — Colocar el plan, con _INDICE.csv delante",
    "",
    "  A) Como Training Plan (recomendado si vas a reutilizarlo)",
    "     Training Plan Library > crear plan > arrastra desde la biblioteca a",
    "     la semana y día que dice el índice. Luego Apply Plan sobre el atleta",
    "     anclando por fecha de INICIO o de FIN. Anclar por FIN = la fecha de",
    "     la carrera. Se monta una vez y se aplica a cuantos atletas quieras.",
    "",
    "  B) Directo al calendario del atleta",
    "     Arrastra cada entreno al día que dice el índice (columna fecha).",
    "     Más rápido para un plan de un solo atleta que no vas a repetir.",
    "",
    "LOS .txt",
    "  Natación, fuerza y series de carrera por distancia. TrainingPeaks no",
    "  sabe representarlas como estructura, así que van como texto: pégalos en",
    "  la descripción del workout, o reconstrúyelos en el Structured Workout",
    "  Builder de TP.",
    "",
    "NOTAS",
    "  - La intensidad va como % del umbral, no como ritmo/vatios absolutos:",
    "    TrainingPeaks los calcula desde el umbral que el atleta tenga en SU",
    "    perfil de TP.",
    "  - El mapeo de <name>/<description> del .zwo a Título/Descripción en",
    "    TrainingPeaks es lo esperado, pero no está verificado oficialmente.",
    "",
  ].join("\n");
}
