/**
 * Disposición del zip de export a TrainingPeaks — PURO (sin BD, sin server).
 *
 * Por qué existe: el zip no es solo "los ficheros"; es el material con el que
 * el entrenador MONTA el plan dentro de TrainingPeaks. TP no tiene ninguna vía
 * de auto-servicio que coloque un plan entero en el calendario, así que el
 * camino oficial es:
 *
 *   1. Importar los `.zwo` a la Workout Library (varios a la vez).
 *   2. Montar un **Training Plan** en TP colocando cada sesión en su
 *      semana/día (semanas numeradas, días genéricos — sin fechas).
 *   3. **Apply Plan** al atleta anclando por fecha de INICIO o de FIN. Anclar
 *      por fin = la fecha de la carrera A, que es justo como construimos
 *      nuestras periodizaciones (hacia atrás desde la competición).
 *
 * De ahí el nombrado: `S03-D2-mar-...` dice "semana 3, día 2 (martes)" sin
 * que el entrenador tenga que traducir fechas a números de semana a mano. La
 * fecha real no se pierde — vive en el nombre de la carpeta de la semana y en
 * `_INDICE.csv`, que es lo que necesita si en vez del Training Plan prefiere
 * arrastrar al calendario en vivo.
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
 * Nombre del fichero dentro del zip: `S03-D2-mar-carrera-series.zwo`.
 * `base` es el nombre ya slugificado por `zwoFilename()` (con su extensión).
 */
export function planEntryName(input: {
  weekNumber: number;
  dayIndex: number;
  dayLabel: string;
  base: string;
}): string {
  const parts = [
    weekTag(input.weekNumber),
    `D${input.dayIndex}`,
    input.dayLabel,
    input.base,
  ].filter((p) => p.length > 0);
  return parts.join("-");
}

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
}): string {
  const { counts, weeks } = input;
  return [
    "Export a TrainingPeaks — Entrenos Online",
    "",
    `Semanas: ${weeks}`,
    `Ficheros .zwo (estructura): ${counts.zwo}`,
    `Ficheros .txt (solo texto): ${counts.text}`,
    "",
    "Los ficheros van en carpetas por semana (S01, S02…) y se llaman",
    "S<semana>-D<dia>-<dia de la semana>-<sesion>. En _INDICE.csv tienes la",
    "tabla completa con las fechas reales.",
    "",
    "PASO 1 — Importar a la biblioteca",
    "  Calendar > Workout Library > el icono ⋮ de la carpeta > Import.",
    "  Acepta varios .zwo a la vez: sube una carpeta de semana de golpe.",
    "  OJO: NO es el diálogo de subir actividad (ese es para entrenos ya",
    "  hechos: .fit/.tcx/.pwx) — ese rechaza los .zwo.",
    "",
    "PASO 2 — Elige cómo llevarlo al calendario",
    "",
    "  A) Como Training Plan (recomendado si vas a reutilizarlo)",
    "     Training Plan Library > crear plan > arrastra cada sesión a su",
    "     semana y día siguiendo el nombre del fichero (S03-D2 = semana 3,",
    "     día 2). Luego Apply Plan sobre el atleta anclando por fecha de",
    "     INICIO o de FIN. Anclar por FIN = la fecha de la carrera.",
    "     Ventaja: se monta una vez y se aplica a cuantos atletas quieras.",
    "",
    "  B) Directo al calendario del atleta",
    "     Arrastra cada workout de la biblioteca al día que dice _INDICE.csv.",
    "     Más rápido para un plan de un solo atleta que no vas a repetir.",
    "",
    "LOS .txt",
    "  Natación y sesiones sin estructura parseable. TrainingPeaks no sabe",
    "  representar estilo/material/drills, así que van como texto: pégalos en",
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
