import "server-only";

/**
 * Orquestación SERVIDOR del export `.zwo` a TrainingPeaks.
 *
 * Junta las piezas puras: recorre una periodización (RLS del coach vía
 * `fetchPeriodizationById`), saca la `structure` de cada assignment, genera el
 * `.zwo` con `buildZwo`, y cuando no hay estructura estructurable degrada a
 * TEXTO (el mismo `sessionToPlainText` del botón "Copiar"). En lote empaqueta
 * todo en un `.zip` (writer propio sin dependencias, `lib/export/zip.ts`).
 *
 * Reparto de responsabilidades (a propósito):
 *  - `lib/workouts/zwo.ts` — genera el XML del `.zwo` (puro, testeado).
 *  - `lib/export/zip.ts`   — empaqueta el lote (puro, testeado).
 *  - este módulo           — lee de la BD y decide `.zwo` vs `.txt` por sesión.
 */

import {
  fetchPeriodizationById,
  type AssignmentRow,
  type PeriodizationDetail,
} from "@/lib/periodization/queries";
import {
  buildExportSessionFromAssignment,
  sessionToPlainText,
} from "@/lib/export/trainingpeaks";
import {
  buildZwo,
  zwoFilename,
  type ZwoUnavailableReason,
} from "@/lib/workouts/zwo";
import { assignmentToZwoInput } from "@/lib/workouts/zwo-assignment";
import { createZip, type ZipEntry } from "@/lib/export/zip";

/* -------------------------------------------------------------------------- */
/* Tipos de salida                                                            */
/* -------------------------------------------------------------------------- */

/** Un fichero suelto de export (un `.zwo` o su degradado `.txt`). */
export interface ExportFile {
  filename: string;
  content: string;
  /** MIME para la cabecera de descarga. */
  contentType: string;
}

/** Resultado del export de UNA sesión: fichero `.zwo` o texto degradado. */
export type SingleZwoResult =
  | { kind: "zwo"; file: ExportFile; degradedSteps: number }
  | { kind: "text"; file: ExportFile; reason: ZwoUnavailableReason };

/** Resultado del export en LOTE: un `.zip` con todas las sesiones. */
export interface BatchZwoResult {
  zip: Uint8Array;
  filename: string;
  counts: { zwo: number; text: number };
}

/* -------------------------------------------------------------------------- */
/* Texto degradado (reutiliza el formateo existente)                          */
/* -------------------------------------------------------------------------- */

/** Texto pegable de un assignment (fallback cuando no hay `.zwo`). */
function assignmentToText(assignment: AssignmentRow, phaseName: string | null): string {
  const session = buildExportSessionFromAssignment(assignment, phaseName);
  if (!session) return "";
  return sessionToPlainText({ session });
}

/* -------------------------------------------------------------------------- */
/* Nombres de fichero                                                         */
/* -------------------------------------------------------------------------- */

const TEXT_MIME = "text/plain; charset=utf-8";
const ZWO_MIME = "application/xml; charset=utf-8";

/** `.zwo` → `.txt` para el degradado. */
function textFilename(name: string): string {
  return zwoFilename(name).replace(/\.zwo$/, ".txt");
}

/** Nombre único dentro de un zip: `YYYY-MM-DD-slug.ext` (evita colisiones). */
function uniqueEntryName(
  used: Set<string>,
  date: string,
  base: string,
): string {
  let candidate = `${date}-${base}`;
  let i = 2;
  while (used.has(candidate)) {
    const dot = base.lastIndexOf(".");
    const stem = dot >= 0 ? base.slice(0, dot) : base;
    const ext = dot >= 0 ? base.slice(dot) : "";
    candidate = `${date}-${stem}-${i}${ext}`;
    i++;
  }
  used.add(candidate);
  return candidate;
}

/* -------------------------------------------------------------------------- */
/* Recolección de assignments (con su fase)                                   */
/* -------------------------------------------------------------------------- */

interface AssignmentWithPhase {
  assignment: AssignmentRow;
  phaseName: string | null;
}

function collectAssignments(
  periodization: PeriodizationDetail,
  predicate?: (microcycleId: string) => boolean,
): AssignmentWithPhase[] {
  const out: AssignmentWithPhase[] = [];
  for (const meso of periodization.mesocycles) {
    const phaseName = meso.phase?.name ?? null;
    for (const mc of meso.microcycles) {
      if (predicate && !predicate(mc.id)) continue;
      for (const a of mc.assignments) {
        out.push({ assignment: a, phaseName });
      }
    }
  }
  out.sort((a, b) =>
    a.assignment.scheduled_date.localeCompare(b.assignment.scheduled_date),
  );
  return out;
}

function findAssignment(
  periodization: PeriodizationDetail,
  assignmentId: string,
): AssignmentWithPhase | null {
  for (const meso of periodization.mesocycles) {
    const phaseName = meso.phase?.name ?? null;
    for (const mc of meso.microcycles) {
      const assignment = mc.assignments.find((a) => a.id === assignmentId);
      if (assignment) return { assignment, phaseName };
    }
  }
  return null;
}

function findMicrocycleExists(
  periodization: PeriodizationDetail,
  microcycleId: string,
): boolean {
  return periodization.mesocycles.some((m) =>
    m.microcycles.some((mc) => mc.id === microcycleId),
  );
}

/* -------------------------------------------------------------------------- */
/* Manifiesto del zip                                                         */
/* -------------------------------------------------------------------------- */

function buildManifest(counts: { zwo: number; text: number }): string {
  return [
    "Export a TrainingPeaks — Entrenos Online",
    "",
    `Ficheros .zwo (estructura): ${counts.zwo}`,
    `Ficheros .txt (texto): ${counts.text}`,
    "",
    "Cómo importar:",
    "1. Los .zwo se importan a tu Workout Library de TrainingPeaks",
    "   (Calendar > Workout Library > Import), varios a la vez.",
    "2. Arrastra cada workout al día/atleta correspondiente.",
    "3. Los .txt (natación y sesiones sin estructura) van como texto:",
    "   pégalos en la descripción del workout, o reconstrúyelos en el",
    "   Structured Workout Builder de TP.",
    "",
    "Nota: el mapeo de <name>/<description> del .zwo a Título/Descripción",
    "en TrainingPeaks es lo esperado pero no está verificado oficialmente.",
    "La intensidad va como % del umbral; TrainingPeaks calcula el ritmo/",
    "potencia concretos desde el umbral del atleta en SU perfil de TP.",
  ].join("\n");
}

/* -------------------------------------------------------------------------- */
/* API pública                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Export de UNA sesión: `.zwo` si hay estructura ciclismo/carrera, o `.txt`
 * degradado (natación, libre, o sin estructura). `null` si el assignment no
 * existe / RLS lo oculta.
 */
export async function getAssignmentZwo(
  periodizationId: string,
  assignmentId: string,
): Promise<SingleZwoResult | null> {
  const periodization = await fetchPeriodizationById(periodizationId);
  if (!periodization) return null;
  const found = findAssignment(periodization, assignmentId);
  if (!found) return null;

  const { assignment, phaseName } = found;
  const input = assignmentToZwoInput(assignment);
  const zwo = input ? buildZwo(input) : null;

  if (zwo && zwo.ok) {
    return {
      kind: "zwo",
      degradedSteps: zwo.degradedSteps,
      file: {
        filename: zwoFilename(input!.name),
        content: zwo.xml,
        contentType: ZWO_MIME,
      },
    };
  }

  // Degradado a texto.
  const name = input?.name ?? "entrenamiento";
  const reason: ZwoUnavailableReason = zwo && !zwo.ok ? zwo.reason : "empty";
  return {
    kind: "text",
    reason,
    file: {
      filename: textFilename(name),
      content: assignmentToText(assignment, phaseName),
      contentType: TEXT_MIME,
    },
  };
}

/** Empaqueta una lista de assignments en un `.zip`. */
function buildBatch(
  items: AssignmentWithPhase[],
  zipName: string,
): BatchZwoResult {
  const used = new Set<string>();
  const entries: ZipEntry[] = [];
  const counts = { zwo: 0, text: 0 };

  for (const { assignment, phaseName } of items) {
    const input = assignmentToZwoInput(assignment);
    const zwo = input ? buildZwo(input) : null;
    const date = assignment.scheduled_date;

    if (zwo && zwo.ok && input) {
      const name = uniqueEntryName(used, date, zwoFilename(input.name));
      entries.push({ name, data: zwo.xml });
      counts.zwo++;
    } else {
      const text = assignmentToText(assignment, phaseName);
      // Solo añadimos un .txt si hay algo que escribir.
      if (!text.trim()) continue;
      const baseName = textFilename(input?.name ?? "entrenamiento");
      const name = uniqueEntryName(used, date, baseName);
      entries.push({ name, data: text });
      counts.text++;
    }
  }

  entries.unshift({ name: "_LEEME.txt", data: buildManifest(counts) });
  return { zip: createZip(entries), filename: zipName, counts };
}

function isoToday(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Export en LOTE de una semana (microciclo) como `.zip`. */
export async function getMicrocycleZwoZip(
  periodizationId: string,
  microcycleId: string,
): Promise<BatchZwoResult | null> {
  const periodization = await fetchPeriodizationById(periodizationId);
  if (!periodization) return null;
  if (!findMicrocycleExists(periodization, microcycleId)) return null;
  const items = collectAssignments(periodization, (id) => id === microcycleId);
  return buildBatch(items, `entrenos-semana-${isoToday()}.zip`);
}

/** Export en LOTE de toda la periodización como `.zip`. */
export async function getPeriodizationZwoZip(
  periodizationId: string,
): Promise<BatchZwoResult | null> {
  const periodization = await fetchPeriodizationById(periodizationId);
  if (!periodization) return null;
  const items = collectAssignments(periodization);
  return buildBatch(items, `entrenos-periodizacion-${isoToday()}.zip`);
}
