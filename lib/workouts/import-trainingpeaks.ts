/**
 * IMPORTAR DESDE TRAININGPEAKS — de lo que él pega a candidatos colocables en
 * la cuadrícula.
 *
 * ## Por qué "pegar" y no "conectar"
 *
 * `docs/specs/trainingpeaks-export/importacion.md` (COMPLETO, con fuentes) ya
 * zanjó la pregunta: **hoy no hay vía directa**. La Partner API de TP existe
 * pero requiere aprobación comercial explícita, sin plazo ni criterio público,
 * y choca con el §23 de sus Términos de Uso, que prohíbe usar el servicio para
 * *"developing, using, or providing a competing software product"*. Además,
 * **"la biblioteca" de plantillas de TP no es un objeto exportable** — no
 * existe ese endpoint ni esa función.
 *
 * Lo que sí puede hacer HOY, dentro de los términos y sin pedir permiso a
 * nadie: copiar la descripción de un entreno, o descargarse su calendario con
 * el botón oficial "Export Data" y pegar el CSV. Este módulo come las dos.
 *
 * ## Privacidad (regla dura, heredada de `scripts/analisis-historico-tp.ts`)
 *
 * Del CSV solo se leen `Title`, `WorkoutType`, `WorkoutDescription`,
 * `WorkoutDay`, `PlannedDuration`, `PlannedDistanceInMeters`. **Ninguna métrica
 * de ejecución ni de salud** — ni FC, ni potencia, ni peso, ni sueño. Las
 * columnas que no están en esa lista se ignoran sin leerlas.
 *
 * ## Qué NO hace
 *
 * - No escribe en base de datos ni llama a ningún modelo. Es puro y testeable.
 * - No decide dónde va cada entreno: propone, y la coordenada la elige él.
 */

import { parseWorkoutDescription, normalizeNotation, type DisciplineCode, type ParseResult } from "@/lib/workouts/parser";
import { measureLevelVolume } from "@/lib/workouts/level-volume";

/* ========================================================================== */
/* Privacidad: la lista blanca de columnas                                     */
/* ========================================================================== */

/**
 * Las ÚNICAS columnas que este importador lee de un CSV de TrainingPeaks.
 * Cualquier otra se descarta sin mirarla. Misma regla que el script de análisis
 * del histórico: nada de ejecución, nada de salud.
 */
export const TP_ALLOWED_COLUMNS = [
  "Title",
  "WorkoutType",
  "WorkoutDescription",
  "WorkoutDay",
  "PlannedDuration",
  "PlannedDistanceInMeters",
] as const;

/** `WorkoutType` de TrainingPeaks → disciplina del modelo. */
export function sportToDiscipline(workoutType: string): DisciplineCode | null {
  const t = workoutType.trim().toLowerCase();
  if (t === "swim" || t === "natación" || t === "natacion") return "natacion";
  if (t === "bike" || t === "cycling" || t === "ciclismo") return "ciclismo";
  if (t === "run" || t === "carrera" || t === "running") return "carrera";
  // Strength / Brick / Custom / Day Off quedan FUERA a propósito: no tienen
  // sitio en este modelo de cuadrícula (mismo criterio que `progresiones.md` §6.1).
  return null;
}

/* ========================================================================== */
/* Tipos públicos                                                              */
/* ========================================================================== */

export interface ImportedLine {
  /** La línea tal cual venía. */
  raw: string;
  /** La misma línea con la notación normalizada (comillas, `×`, la errata `R';3'`). */
  notation: string;
  parse: ParseResult;
  /** Volumen en zona de esta línea, si es medible. Decide cuál es la serie principal. */
  workAmount: number | null;
  /** `true` si es la línea que se propone como contenido del peldaño. */
  isMain: boolean;
}

export interface ImportedWorkout {
  title: string | null;
  /** Día del calendario de TP, si venía. Solo trazabilidad: la cuadrícula no tiene fecha. */
  day: string | null;
  discipline: DisciplineCode | null;
  /** Zona dominante de la serie principal. */
  zone: string | null;
  lines: ImportedLine[];
  /** El texto que se propondrá como peldaño: la línea principal. */
  notation: string;
  status: "parsed" | "partial" | "unparsed";
  warnings: string[];
}

export interface TPImportResult {
  source: "csv" | "texto";
  workouts: ImportedWorkout[];
  /** Filas/párrafos descartados y por qué (disciplina sin sitio, vacíos, ilegibles). */
  skipped: Array<{ raw: string; reason: string }>;
  notes: string[];
}

/* ========================================================================== */
/* CSV (RFC 4180) — solo las columnas de la lista blanca                       */
/* ========================================================================== */

/** Parser CSV mínimo con comillas y saltos de línea dentro de campo. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
      continue;
    }
    if (ch === '"') {
      quoted = true;
    } else if (ch === "," || ch === "\t") {
      row.push(field);
      field = "";
    } else if (ch === "\r") {
      // ignorar: el salto real lo marca \n
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

/** ¿El pegado parece un CSV de TrainingPeaks? Se decide por la cabecera, no por comas. */
function looksLikeTpCsv(text: string): boolean {
  const firstLine = text.slice(0, 2000).split(/\r?\n/)[0] ?? "";
  return /WorkoutDescription|WorkoutType/i.test(firstLine);
}

/* ========================================================================== */
/* Troceado de una descripción en líneas y elección de la serie principal      */
/* ========================================================================== */

/**
 * Pistas de que una línea NO es la serie principal, sino accesorio. Vale para
 * las tres disciplinas (el léxico es español/inglés genérico, no de natación).
 */
const ACCESSORY_HINTS =
  /\b(calentamiento|calentar|calienta|warm[\s-]?up|\bwu\b|\bcal\b|vuelta\s+a\s+la\s+calma|enfriamiento|cool[\s-]?down|\bcd\b|soltar|aflojar|t[eé]cnica|drills?|educativos?|estiramientos?)\b/i;

function splitDescriptionLines(description: string): string[] {
  return description
    .split(/\r?\n|(?<=[.;])\s{2,}/)
    .map((l) => l.replace(/^\s*[-*•·–—]\s*/, "").trim())
    .filter((l) => l.length > 0);
}

function measureLine(raw: string, discipline: DisciplineCode | null): ImportedLine {
  const notation = normalizeNotation(raw).trim();
  const disc = discipline ?? "natacion";
  let parse: ParseResult;
  try {
    parse = parseWorkoutDescription(notation, disc);
  } catch {
    parse = { ok: false, structure: null, status: "unparsed", warnings: ["no se pudo leer"] };
  }
  let workAmount: number | null = null;
  if (parse.structure) {
    try {
      const m = measureLevelVolume(parse.structure, {});
      workAmount = m.measurable ? m.workAmount : null;
    } catch {
      workAmount = null;
    }
  }
  return { raw, notation, parse, workAmount, isMain: false };
}

/**
 * Elige qué línea es la SERIE PRINCIPAL — la que va al peldaño de la cuadrícula.
 *
 * Criterio: la de más volumen en zona entre las que no llevan léxico de
 * accesorio. El calentamiento y la vuelta a la calma no son el contenido de la
 * celda: viven aparte (`default_warmup_session_id` / `default_cooldown_session_id`).
 */
function pickMain(lines: ImportedLine[]): number {
  const candidates = lines
    .map((l, i) => ({ i, l }))
    .filter(({ l }) => !ACCESSORY_HINTS.test(l.raw) && l.parse.status !== "unparsed");
  const pool = candidates.length > 0 ? candidates : lines.map((l, i) => ({ i, l }));
  let best = pool[0]?.i ?? 0;
  let bestWork = -1;
  for (const { i, l } of pool) {
    const w = l.workAmount ?? -1;
    if (w > bestWork) {
      bestWork = w;
      best = i;
    }
  }
  return best;
}

/** Zona dominante de una estructura: la que más volumen acumula. */
function dominantZoneOf(parse: ParseResult): string | null {
  const structure = parse.structure;
  if (!structure) return null;
  const acc = new Map<string, number>();
  const walk = (steps: unknown[]): void => {
    for (const raw of steps) {
      const s = raw as {
        type?: string;
        target?: { zone?: string };
        distance_m?: number;
        duration_s?: number;
        reps?: number;
        children?: unknown[];
      };
      if (s.children) {
        const before = new Map(acc);
        walk(s.children);
        const reps = s.reps ?? 1;
        if (reps > 1) for (const [z, v] of acc) acc.set(z, (before.get(z) ?? 0) + (v - (before.get(z) ?? 0)) * reps);
        continue;
      }
      if (s.type === "rest") continue;
      const z = s.target?.zone;
      if (!z) continue;
      acc.set(z, (acc.get(z) ?? 0) + (s.distance_m ?? s.duration_s ?? 0));
    }
  };
  walk((structure as { steps?: unknown[] }).steps ?? []);
  let best: string | null = null;
  let bestV = 0;
  for (const [z, v] of acc) if (v > bestV) ((bestV = v), (best = z));
  return best;
}

function buildWorkout(input: {
  title: string | null;
  day: string | null;
  discipline: DisciplineCode | null;
  description: string;
}): ImportedWorkout | { skip: string } {
  const rawLines = splitDescriptionLines(input.description);
  if (rawLines.length === 0) return { skip: "sin contenido" };
  const lines = rawLines.map((l) => measureLine(l, input.discipline));
  const mainIdx = pickMain(lines);
  lines[mainIdx].isMain = true;
  const main = lines[mainIdx];

  const warnings: string[] = [];
  if (main.parse.status === "unparsed")
    warnings.push("la notación no se pudo leer: se importa el texto, pero no se puede medir ni progresar");
  else if (main.parse.status === "partial")
    warnings.push(`solo se pudo leer parte: «${main.parse.unparsedRemainder ?? ""}» queda fuera de la medida`);
  if (main.parse.flattened?.length)
    warnings.push(
      `la forma se aplanó (${main.parse.flattened.map((f) => f.kind).join(", ")}): lo que se mide no es exactamente lo que él escribió`,
    );
  if (lines.length > 1)
    warnings.push(
      `de ${lines.length} líneas se propone como peldaño la ${mainIdx + 1}; el calentamiento y la vuelta a la calma van aparte en el modelo`,
    );

  return {
    title: input.title,
    day: input.day,
    discipline: input.discipline,
    zone: dominantZoneOf(main.parse),
    lines,
    notation: main.notation,
    status: main.parse.status,
    warnings,
  };
}

/* ========================================================================== */
/* Entrada pública                                                             */
/* ========================================================================== */

/**
 * Lee lo que él pega: un CSV de "Export Data" de TrainingPeaks, o texto suelto
 * con uno o varios entrenos.
 *
 * En texto suelto, los párrafos separados por línea en blanco son entrenos
 * distintos; si no hay líneas en blanco, cada línea es un entreno — que es la
 * misma convención que ya usa la pantalla de creación (`MainBlockEditor`).
 */
export function parseTrainingPeaksPaste(
  raw: string,
  opts: { discipline?: DisciplineCode } = {},
): TPImportResult {
  const text = raw.replace(/ /g, " ").trim();
  const skipped: Array<{ raw: string; reason: string }> = [];
  const notes: string[] = [];
  if (!text) return { source: "texto", workouts: [], skipped, notes: ["no hay nada que importar"] };

  /* ---- CSV de TrainingPeaks ------------------------------------------- */
  if (looksLikeTpCsv(text)) {
    const table = parseCsv(text);
    const header = table[0] ?? [];
    const col = (name: string) => header.findIndex((h) => h.trim().toLowerCase() === name.toLowerCase());
    const iDesc = col("WorkoutDescription");
    const iType = col("WorkoutType");
    const iTitle = col("Title");
    const iDay = col("WorkoutDay");
    const ignored = header.filter(
      (h) => h.trim() !== "" && !TP_ALLOWED_COLUMNS.some((a) => a.toLowerCase() === h.trim().toLowerCase()),
    );
    if (ignored.length > 0)
      notes.push(
        `Del CSV solo se han leído ${TP_ALLOWED_COLUMNS.join(", ")}. Las otras ${ignored.length} columnas se han ignorado sin abrirlas (nada de ejecución ni de salud).`,
      );

    const workouts: ImportedWorkout[] = [];
    for (const row of table.slice(1)) {
      const description = (iDesc >= 0 ? (row[iDesc] ?? "") : "").trim();
      const type = iType >= 0 ? (row[iType] ?? "") : "";
      const discipline = opts.discipline ?? sportToDiscipline(type);
      if (!description) {
        skipped.push({ raw: (iTitle >= 0 ? row[iTitle] : "") ?? "", reason: "la fila no trae descripción" });
        continue;
      }
      if (!discipline) {
        skipped.push({ raw: description.slice(0, 80), reason: `«${type || "sin tipo"}» no es nado/bici/carrera` });
        continue;
      }
      const w = buildWorkout({
        title: iTitle >= 0 ? (row[iTitle] ?? "").trim() || null : null,
        day: iDay >= 0 ? (row[iDay] ?? "").trim() || null : null,
        discipline,
        description,
      });
      if ("skip" in w) skipped.push({ raw: description.slice(0, 80), reason: w.skip });
      else workouts.push(w);
    }
    return { source: "csv", workouts, skipped, notes };
  }

  /* ---- Texto suelto ----------------------------------------------------
   * Un pegado de varias líneas es AMBIGUO: pueden ser tres entrenos, o un
   * entreno de tres partes. No se adivina — se decide con una señal real:
   *
   *   · línea en blanco de por medio  → párrafos distintos = entrenos distintos
   *   · alguna línea es accesoria     → es UN entreno con calentamiento/vuelta
   *   · ninguna de las dos            → cada línea es un entreno, que es la
   *     convención que ya usa la pantalla de creación (`MainBlockEditor`)
   *
   * Y sea cual sea la lectura, se DICE en `notes`, para que él la corrija sin
   * tener que deducirla.                                                     */
  const hasBlankLine = /\n\s*\n/.test(text);
  const rawLines = text.split(/\r?\n/).map((p) => p.trim()).filter(Boolean);
  const hasAccessory = rawLines.some((l) => ACCESSORY_HINTS.test(l));

  let paragraphs: string[];
  let mode: "parrafos" | "una-sesion" | "una-por-linea";
  if (hasBlankLine) {
    paragraphs = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
    mode = "parrafos";
  } else if (hasAccessory && rawLines.length > 1) {
    paragraphs = [rawLines.join("\n")];
    mode = "una-sesion";
  } else {
    paragraphs = rawLines;
    mode = "una-por-linea";
  }

  const workouts: ImportedWorkout[] = [];
  for (const p of paragraphs) {
    const w = buildWorkout({ title: null, day: null, discipline: opts.discipline ?? null, description: p });
    if ("skip" in w) skipped.push({ raw: p.slice(0, 80), reason: w.skip });
    else workouts.push(w);
  }

  if (mode === "una-por-linea" && workouts.length > 1)
    notes.push(
      `Se ha leído cada línea como un entreno (${workouts.length}). Si en realidad es UN entreno de varias partes, sepáralas con una línea en blanco.`,
    );
  if (mode === "una-sesion")
    notes.push(
      `Se ha leído como UN entreno de ${rawLines.length} partes, porque alguna línea es calentamiento o vuelta a la calma. Si son entrenos distintos, sepáralos con una línea en blanco.`,
    );
  return { source: "texto", workouts, skipped, notes };
}
