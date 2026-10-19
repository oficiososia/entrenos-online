import "server-only";

/**
 * Orquestación SERVIDOR del export `.zwo` a TrainingPeaks.
 *
 * Junta las piezas puras: recorre una periodización (RLS del coach vía
 * `fetchPeriodizationById`), UNIFICA cada asignación (calentamiento + principal
 * + vuelta a la calma), y escribe su fichero. En lote empaqueta todo en un
 * `.zip` (writer propio sin dependencias, `lib/export/zip.ts`).
 *
 * ── LO QUE ESTE MÓDULO TIENE QUE LEER, Y POR QUÉ ────────────────────────────
 * Sus 2.716 asignaciones son «celda suelta», y el calentamiento NO viaja dentro
 * de ellas: el bloque solo guarda un `default_warmup_session_id` (lo declaran
 * 432 de sus 502 bloques). Así que aquí se leen las SESIONES-PIEZA que hagan
 * falta —en UNA consulta para todo el lote, no una por asignación— y se le
 * pasan al compositor. Sin ese paso el fichero sale con el principal a secas,
 * que es exactamente como salía hasta el 2026-08-28.
 *
 * Reparto de responsabilidades (a propósito):
 *  - `lib/publish/piezas-de-asignacion.ts`  — qué tres partes tiene (puro).
 *  - `lib/publish/entreno-unificado.ts`     — las junta en una (puro).
 *  - `lib/publish/fichero-entreno.ts`       — elige formato y escribe (puro).
 *  - `lib/publish/notaciones-de-piezas.ts`  — lee las series de las piezas (BD).
 *  - `lib/export/zip.ts`                    — empaqueta el lote (puro).
 *  - este módulo                            — orquesta.
 *
 * La lectura de las piezas vive fuera desde el 2026-08-29: el ENVÍO a
 * intervals.icu (`publish-icu-actions.ts`) necesita exactamente la misma, y
 * mientras estuvo escondida aquí el envío no la tenía — por eso mandaba el
 * principal a secas.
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
import { zwoFilename, type ZwoUnavailableReason } from "@/lib/workouts/zwo";
import {
  entrenoDeAsignacion,
  notacionPrincipalDe,
  sesionesPiezaDe,
  type NotacionesPorSesion,
} from "@/lib/publish/piezas-de-asignacion";
import { unificarEntreno } from "@/lib/publish/entreno-unificado";
import { lineaDeGomasDelDia } from "@/lib/publish/linea-de-gomas";
import { cargarNotacionesDePiezas } from "@/lib/publish/notaciones-de-piezas";
import { medirNotacion } from "@/lib/publish/medir-notacion";
import { ficheroDeEntreno, type FicheroDeEntreno } from "@/lib/publish/fichero-entreno";
import { contextoDeEjecucion } from "@/lib/workouts/contexto-ejecucion";
import { createZip, type ZipEntry } from "@/lib/export/zip";
import {
  buildIndexCsv,
  buildReadme,
  dayIndex,
  dayLabel,
  LIBRARY_DIR,
  uniqueName,
  weekFolderName,
  type PlanIndexRow,
} from "@/lib/export/plan-layout";
import { disciplineLabel } from "@/lib/format";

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
function assignmentToText(
  assignment: AssignmentRow,
  phaseName: string | null,
  mode: "occurrence" | "library" = "occurrence",
): string {
  const session = buildExportSessionFromAssignment(assignment, phaseName);
  if (!session) return "";
  return sessionToPlainText({ session, mode });
}

/* -------------------------------------------------------------------------- */
/* Nombres de fichero                                                         */
/* -------------------------------------------------------------------------- */

/** Solo para el degradado de los entrenos LIBRES; el resto trae su propio MIME. */
const TEXT_MIME = "text/plain; charset=utf-8";

/** `.zwo` → `.txt` para el degradado. */
function textFilename(name: string): string {
  return zwoFilename(name).replace(/\.zwo$/, ".txt");
}

/* -------------------------------------------------------------------------- */
/* Las sesiones-pieza (calentamiento / vuelta a la calma) del lote             */
/* -------------------------------------------------------------------------- */

/** Las sesiones-pieza que necesita todo un lote, sin repetir. */
function sesionesPiezaDelLote(items: readonly AssignmentWithPhase[]): string[] {
  return items.flatMap(({ assignment }) => sesionesPiezaDe(assignment));
}

/**
 * Una asignación → su fichero, con las tres partes ya unificadas. `null` cuando
 * no hay disciplina (entreno libre): ahí solo cabe el texto.
 */
function ficheroDeAsignacion(
  assignment: AssignmentRow,
  notacionesPorSesion: NotacionesPorSesion,
  /** Las asignaciones del plan (o del lote): de ellas sale si le toca la línea de gomas. */
  delDia: readonly AssignmentRow[] = [],
): { fichero: FicheroDeEntreno; titulo: string } | null {
  const entreno = entrenoDeAsignacion({
    assignment,
    notacionesPorSesion,
    lineaPrevia: lineaDeGomasDelDia(assignment, delDia),
  });
  if (!entreno) return null;

  const unificado = unificarEntreno({
    piezas: entreno.piezas,
    // En servidor SÍ se mide la notación de las piezas: es lo único que hace
    // que su calentamiento dibuje algo (no guardan árbol, solo texto).
    medir: medirNotacion(entreno.discipline),
  });

  const fichero = ficheroDeEntreno({
    titulo: entreno.titulo,
    descripcion: unificado.descripcion,
    discipline: entreno.discipline,
    pasos: unificado.pasos,
    // El mismo contexto que lleva el envío a intervals.icu. Va aquí para que el
    // fichero que él se descarga y lo que le llega al atleta sean la misma
    // cadena: si esto se pasa en un sitio y no en el otro, vuelven a divergir.
    contexto: contextoDeEjecucion({
      description: notacionPrincipalDe(entreno),
      disciplineCode: entreno.discipline,
    }),
  });
  return fichero ? { fichero, titulo: entreno.titulo } : null;
}

/* -------------------------------------------------------------------------- */
/* Recolección de assignments (con su fase y su semana)                       */
/* -------------------------------------------------------------------------- */

/** Datos de la semana (microciclo) a la que pertenece un assignment. */
interface WeekInfo {
  /** Nº de semana DEL PLAN (1..N), no del mesociclo: es lo que ordena el zip. */
  number: number;
  weekStart: string | null;
  type: string | null;
}

interface AssignmentWithPhase {
  assignment: AssignmentRow;
  phaseName: string | null;
  week: WeekInfo;
}

/**
 * Numera todas las semanas del plan 1..N por `week_start`. El número es global
 * (del plan) a propósito: el entrenador monta UN Training Plan en TP con sus
 * semanas numeradas de corrido, no un plan por mesociclo.
 */
function buildWeekInfoById(
  periodization: PeriodizationDetail,
): Map<string, WeekInfo> {
  const micros = periodization.mesocycles
    .flatMap((meso) => meso.microcycles)
    .slice()
    .sort((a, b) => a.week_start.localeCompare(b.week_start));

  return new Map(
    micros.map((mc, i) => [
      mc.id,
      { number: i + 1, weekStart: mc.week_start, type: mc.microcycle_type },
    ]),
  );
}

const UNKNOWN_WEEK: WeekInfo = { number: 1, weekStart: null, type: null };

function collectAssignments(
  periodization: PeriodizationDetail,
  predicate?: (microcycleId: string) => boolean,
): AssignmentWithPhase[] {
  const weekById = buildWeekInfoById(periodization);
  const out: AssignmentWithPhase[] = [];
  for (const meso of periodization.mesocycles) {
    const phaseName = meso.phase?.name ?? null;
    for (const mc of meso.microcycles) {
      if (predicate && !predicate(mc.id)) continue;
      const week = weekById.get(mc.id) ?? UNKNOWN_WEEK;
      for (const a of mc.assignments) {
        out.push({ assignment: a, phaseName, week });
      }
    }
  }
  out.sort(
    (a, b) =>
      a.week.number - b.week.number ||
      a.assignment.scheduled_date.localeCompare(b.assignment.scheduled_date),
  );
  return out;
}

function findAssignment(
  periodization: PeriodizationDetail,
  assignmentId: string,
): { assignment: AssignmentRow; phaseName: string | null } | null {
  for (const meso of periodization.mesocycles) {
    const phaseName = meso.phase?.name ?? null;
    for (const mc of meso.microcycles) {
      const assignment = mc.assignments.find((a) => a.id === assignmentId);
      if (assignment) return { assignment, phaseName };
    }
  }
  return null;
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

  // El calentamiento y la vuelta a la calma que el bloque declara viven en otra
  // tabla: hay que leerlos ANTES de componer, o el fichero sale sin ellos.
  const notaciones = await cargarNotacionesDePiezas(sesionesPiezaDe(assignment));
  const delDia = periodization.mesocycles.flatMap((m) => m.microcycles.flatMap((mc) => mc.assignments));
  const compuesto = ficheroDeAsignacion(assignment, notaciones, delDia);

  if (compuesto) {
    const { fichero } = compuesto;
    return fichero.formato === "zwo"
      ? {
          kind: "zwo",
          degradedSteps: 0,
          file: {
            filename: fichero.nombre,
            content: fichero.contenido,
            contentType: fichero.tipoMime,
          },
        }
      : {
          kind: "text",
          reason: fichero.motivoSinZwo ?? "empty",
          file: {
            filename: fichero.nombre,
            content: fichero.contenido,
            contentType: fichero.tipoMime,
          },
        };
  }

  // Sin disciplina (entreno libre, fuerza): solo cabe el texto compuesto.
  const meta = buildExportSessionFromAssignment(assignment, phaseName);
  return {
    kind: "text",
    reason: "empty",
    file: {
      filename: textFilename(meta?.name ?? "entrenamiento"),
      content: assignmentToText(assignment, phaseName),
      contentType: TEXT_MIME,
    },
  };
}

/**
 * Empaqueta una lista de assignments en un `.zip` con la forma que pide
 * TrainingPeaks: una carpeta `biblioteca/` con cada entreno UNA sola vez, más
 * `_INDICE.csv` (qué entreno va en qué semana y día) y `_LEEME.txt`.
 *
 * Por qué deduplicado y no un fichero por sesión: TrainingPeaks importa a la
 * Workout Library **de uno en uno** (verificado en vivo, agosto 2026, contra
 * lo que sugiere su propia documentación). Un plan de 38 semanas son 368
 * sesiones pero solo ~60 entrenos distintos — el catálogo se repite semana
 * tras semana. Un fichero por sesión son 368 importaciones; uno por entreno
 * son ~60, y la biblioteca queda montada para SIEMPRE (los planes siguientes
 * reutilizan los mismos entrenos). Es además cómo modela TP el problema:
 * biblioteca de entrenos + plan que los referencia N veces.
 *
 * La deduplicación es por CONTENIDO del fichero, no por id: dos assignments
 * distintos que generan el mismo `.zwo` son el mismo entreno para TP, venga
 * de donde venga. Por eso el texto se genera en modo `library` (sin fecha):
 * con la fecha dentro, cada repetición sería un fichero distinto.
 */
function buildBatch(
  items: AssignmentWithPhase[],
  zipName: string,
  notaciones: NotacionesPorSesion,
): BatchZwoResult {
  const usedNames = new Set<string>();
  const pathByContent = new Map<string, string>();
  const entries: ZipEntry[] = [];
  const indexRows: PlanIndexRow[] = [];
  const counts = { zwo: 0, text: 0 };
  const weeks = new Set<number>();

  const delLote = items.map((i) => i.assignment);
  for (const { assignment, phaseName, week } of items) {
    const compuesto = ficheroDeAsignacion(assignment, notaciones, delLote);
    const date = assignment.scheduled_date;

    // Metadatos legibles (nombre de la sesión, disciplina) para el índice.
    const meta = buildExportSessionFromAssignment(assignment, phaseName);

    let base: string;
    let data: string;
    let format: "zwo" | "txt";

    if (compuesto) {
      base = compuesto.fichero.nombre;
      data = compuesto.fichero.contenido;
      format = compuesto.fichero.formato === "zwo" ? "zwo" : "txt";
    } else {
      // Entreno libre (sin disciplina): ahí el nombre sale de `meta`, que para
      // esos lleva el propio texto del coach.
      const text = assignmentToText(assignment, phaseName, "library");
      // Solo añadimos un .txt si hay algo que escribir.
      if (!text.trim()) continue;
      base = textFilename(meta?.name ?? "entrenamiento");
      data = text;
      format = "txt";
    }

    // Un entreno = un fichero. Si ya lo hemos escrito, el índice apunta al
    // mismo sitio y no se añade una copia.
    const contentKey = `${format}:${data}`;
    let path = pathByContent.get(contentKey);
    if (!path) {
      path = `${LIBRARY_DIR}/${uniqueName(usedNames, base)}`;
      pathByContent.set(contentKey, path);
      entries.push({ name: path, data });
      if (format === "zwo") counts.zwo++;
      else counts.text++;
    }

    weeks.add(week.number);
    indexRows.push({
      weekNumber: week.number,
      weekStart: week.weekStart,
      weekType: week.type,
      dayIndex: dayIndex(week.weekStart, date),
      dayLabel: dayLabel(date),
      date,
      phaseName,
      disciplineName: meta ? disciplineLabel(meta.disciplineCode) : "",
      sessionName: meta?.name ?? compuesto?.titulo ?? "",
      path,
      format,
    });
  }

  entries.unshift(
    {
      name: "_LEEME.txt",
      data: buildReadme({
        counts,
        weeks: weeks.size,
        sessions: indexRows.length,
      }),
    },
    { name: "_INDICE.csv", data: buildIndexCsv(indexRows) },
  );
  return { zip: createZip(entries), filename: zipName, counts };
}

/** Export en LOTE de una semana (microciclo) como `.zip`. */
export async function getMicrocycleZwoZip(
  periodizationId: string,
  microcycleId: string,
): Promise<BatchZwoResult | null> {
  const periodization = await fetchPeriodizationById(periodizationId);
  if (!periodization) return null;
  const week = buildWeekInfoById(periodization).get(microcycleId);
  if (!week) return null;
  const items = collectAssignments(periodization, (id) => id === microcycleId);
  const notaciones = await cargarNotacionesDePiezas(sesionesPiezaDelLote(items));
  return buildBatch(
    items,
    `entrenos-${weekFolderName(week.number, week.weekStart)}.zip`,
    notaciones,
  );
}

/** Export en LOTE de toda la periodización como `.zip`. */
export async function getPeriodizationZwoZip(
  periodizationId: string,
): Promise<BatchZwoResult | null> {
  const periodization = await fetchPeriodizationById(periodizationId);
  if (!periodization) return null;
  const items = collectAssignments(periodization);
  const notaciones = await cargarNotacionesDePiezas(sesionesPiezaDelLote(items));
  const slug = zwoFilename(periodization.name).replace(/\.zwo$/, "");
  return buildBatch(items, `entrenos-plan-${slug}.zip`, notaciones);
}
