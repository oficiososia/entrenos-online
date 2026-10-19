/**
 * Carga periodizaciones, microciclos o sesiones sueltas y las convierte en
 * filas y CSV de exportación a TrainingPeaks (`getPeriodizationExport`,
 * `getMicrocycleExport`, `getSessionExport`); el formato está en
 * `lib/export/trainingpeaks`.
 *
 * Lo llama `app/api/export/trainingpeaks/route.ts`.
 */
import "server-only";

import {
  fetchPeriodizationById,
  type AssignmentRow,
  type MesocycleRow,
  type PeriodizationDetail,
  type SessionSegmentSummary,
  type WorkoutSummary,
} from "@/lib/periodization/queries";
import { workoutDisplayTitle } from "@/lib/workouts/workout-title";
import {
  conLineaPrevia,
  rowsToCsv,
  segmentosConMarco,
  sessionToTPRow,
  type ExportSegment,
  type ExportSession,
  type TPWorkoutRow,
  type ZoneDefinitionsByDiscipline,
} from "@/lib/export/trainingpeaks";
import { segundosDelEntrenoDirectoONull } from "@/lib/workouts/assignment-duration";
import {
  avisoDeDosisDistinta,
  prescripcionServida,
} from "@/lib/workouts/assignment-prescription";
import { getZoneDefinitions } from "@/lib/export/zone-defs-query";
import { weekCsvFilename } from "@/lib/export/plan-layout";
import { effectiveSegments } from "@/lib/workouts/effective-segments";
import { lineaDeGomasDelDia } from "@/lib/publish/linea-de-gomas";

/** Resultado de un export: filas + zonas usadas + metadatos para el filename. */
export interface ExportResult {
  rows: TPWorkoutRow[];
  csv: string;
  /** Nombre de archivo sugerido (sin path). */
  filename: string;
}

/* -------------------------------------------------------------------------- */
/* Mapeo dominio → ExportSession                                              */
/* -------------------------------------------------------------------------- */

function segmentFromSummary(s: SessionSegmentSummary): ExportSegment {
  const block = s.workout?.block ?? null;
  const description = s.workout?.description ?? s.custom_description ?? null;
  return {
    kind: s.segment_kind,
    description,
    disciplineCode: block?.disc_code ?? null,
    zoneCode: block?.zone_code ?? null,
    objectiveName: block?.obj_name ?? null,
    durationSeconds: s.duration_seconds ?? block?.target_duration_seconds ?? null,
    volumeMeters: s.volume_meters ?? block?.target_volume_meters ?? null,
  };
}

/**
 * Segmento sintético `main` para un workout suelto (assignment sin sesión).
 *
 * `plannedDurationSeconds` es `workout_assignments.planned_duration_s`: la
 * duración que el PLAN fija para esta sesión, que MANDA sobre la del catálogo
 * (regla y cifras en `lib/workouts/assignment-duration.ts`). El segmento
 * sintético ES la sesión entera, así que lleva la misma que el total.
 */
function segmentFromWorkout(
  workout: WorkoutSummary,
  fallbackDescription: string | null,
  plannedDurationSeconds: number | null,
  textoServido: string | null,
): ExportSegment {
  const block = workout.block;
  return {
    kind: "main",
    // El texto SERVIDO, ya conciliado con `plannedDurationSeconds`
    // (`lib/workouts/assignment-prescription.ts`): el CSV llevaba la duración
    // del plan en su columna y el texto del catálogo en la de al lado.
    description: textoServido ?? workout.description ?? fallbackDescription,
    disciplineCode: block?.disc_code ?? null,
    zoneCode: block?.zone_code ?? null,
    objectiveName: block?.obj_name ?? null,
    durationSeconds:
      plannedDurationSeconds ?? block?.target_duration_seconds ?? null,
    volumeMeters: block?.target_volume_meters ?? null,
  };
}

/**
 * Convierte un assignment (sesión, workout suelto o libre) en una ExportSession,
 * resolviendo la fase del mesociclo al que pertenece. Devuelve null si el
 * assignment no tiene contenido exportable.
 */
function assignmentToExportSession(
  assignment: AssignmentRow,
  phaseName: string | null,
  /** Todas las asignaciones del plan (o de la semana): de ellas sale si le toca la línea de gomas. */
  delDia: readonly AssignmentRow[] = [],
): ExportSession | null {
  return conLineaPrevia(sesionDeAsignacion(assignment, phaseName), lineaDeGomasDelDia(assignment, delDia));
}

function sesionDeAsignacion(assignment: AssignmentRow, phaseName: string | null): ExportSession | null {
  // 1. Sesión compuesta.
  if (assignment.session) {
    const session = assignment.session;
    // Fuente ÚNICA: el CSV lleva el calentamiento / la vuelta a la calma
    // EFECTIVOS (override del coach si lo hay), igual que el detalle en pantalla.
    const segments = effectiveSegments({
      base: session.segments,
      overrideWarmup: assignment.override_warmup_session?.segments ?? null,
      overrideCooldown: assignment.override_cooldown_session?.segments ?? null,
    });
    return {
      day: assignment.scheduled_date,
      disciplineCode: session.discipline.code,
      name: session.name,
      notes: session.notes,
      totalDurationSeconds: session.total_duration_estimate_s,
      plannedTss: assignment.planned_tss,
      phaseName,
      objectiveName: segments.find((s) => s.segment_kind === "main")
        ?.workout?.block?.obj_name ?? null,
      segments: segments.map(segmentFromSummary),
    };
  }

  // 2. Workout suelto.
  if (assignment.workout) {
    const w = assignment.workout;
    const discCode = w.block?.disc_code ?? "";
    const plannedDurationSeconds = segundosDelEntrenoDirectoONull(assignment);
    const servida = prescripcionServida(assignment);
    const segment = segmentFromWorkout(
      w,
      assignment.custom_description,
      plannedDurationSeconds,
      servida.texto,
    );
    const objName = w.block?.obj_name ?? null;
    const title =
      workoutDisplayTitle({
        disciplineCode: discCode,
        objectiveName: objName,
        // El título lleva la descripción, así que también tiene que llevar la
        // SERVIDA: si no, el nombre del entreno en TrainingPeaks contradice a
        // su propia columna de duración.
        description: servida.texto ?? assignment.custom_description,
      }) ?? `Entrenamiento #${w.id}`;
    return {
      day: assignment.scheduled_date,
      disciplineCode: discCode,
      name: title,
      notes: avisoDeDosisDistinta(servida),
      // La del PLAN sobre la del catálogo — ver `segmentFromWorkout`.
      totalDurationSeconds: plannedDurationSeconds,
      plannedTss: assignment.planned_tss,
      phaseName,
      objectiveName: objName,
      // Con el marco que él editó: su antes + la principal + su después.
      segments: segmentosConMarco(segment, assignment.marco_editado),
    };
  }

  // 3. Entrenamiento libre (solo custom_description).
  if (assignment.custom_description) {
    return {
      day: assignment.scheduled_date,
      disciplineCode: "",
      // El texto ES el nombre (ver lib/workouts/workout-title.ts).
      name:
        workoutDisplayTitle({
          disciplineCode: "",
          objectiveName: null,
          description: assignment.custom_description,
        }) ?? "Entrenamiento libre",
      notes: null,
      totalDurationSeconds: null,
      plannedTss: assignment.planned_tss,
      phaseName,
      objectiveName: null,
      segments: [
        {
          kind: "free",
          description: assignment.custom_description,
          disciplineCode: null,
          zoneCode: null,
          objectiveName: null,
          durationSeconds: null,
          volumeMeters: null,
        },
      ],
    };
  }

  return null;
}

/** Recoge todas las ExportSession del periodization, ordenadas por fecha. */
function collectSessions(
  periodization: PeriodizationDetail,
  predicate?: (microcycleId: string) => boolean,
): ExportSession[] {
  const sessions: ExportSession[] = [];
  const todas = periodization.mesocycles.flatMap((m) => m.microcycles.flatMap((mc) => mc.assignments));
  for (const meso of periodization.mesocycles) {
    const phaseName = meso.phase?.name ?? null;
    for (const mc of meso.microcycles) {
      if (predicate && !predicate(mc.id)) continue;
      for (const a of mc.assignments) {
        const es = assignmentToExportSession(a, phaseName, todas);
        if (es) sessions.push(es);
      }
    }
  }
  sessions.sort((a, b) => a.day.localeCompare(b.day));
  return sessions;
}

/** Encuentra el mesociclo que contiene un microciclo dado. */
function findMesocycleByMicrocycle(
  periodization: PeriodizationDetail,
  microcycleId: string,
): MesocycleRow | null {
  for (const meso of periodization.mesocycles) {
    if (meso.microcycles.some((mc) => mc.id === microcycleId)) return meso;
  }
  return null;
}

/* -------------------------------------------------------------------------- */
/* Builders de resultado                                                      */
/* -------------------------------------------------------------------------- */

function isoToday(): string {
  return new Date().toISOString().slice(0, 10);
}

function build(
  sessions: ExportSession[],
  definitions: ZoneDefinitionsByDiscipline,
  filename: string,
): ExportResult {
  const rows = sessions.map((session) =>
    sessionToTPRow({ session, definitions }),
  );
  return { rows, csv: rowsToCsv(rows), filename };
}

/* -------------------------------------------------------------------------- */
/* API pública                                                                */
/* -------------------------------------------------------------------------- */

/** Periodización entera → CSV TrainingPeaks. RLS limita a periodizaciones del coach. */
export async function getPeriodizationExport(
  periodizationId: string,
): Promise<ExportResult | null> {
  const periodization = await fetchPeriodizationById(periodizationId);
  if (!periodization) return null;
  const definitions = await getZoneDefinitions();
  const sessions = collectSessions(periodization);
  return build(sessions, definitions, `entrenos-periodizacion-${isoToday()}.csv`);
}

/** Un microciclo (semana) concreto → CSV TrainingPeaks. */
export async function getMicrocycleExport(
  periodizationId: string,
  microcycleId: string,
): Promise<ExportResult | null> {
  const periodization = await fetchPeriodizationById(periodizationId);
  if (!periodization) return null;
  // Verifica que el microciclo pertenece a esta periodización.
  if (!findMesocycleByMicrocycle(periodization, microcycleId)) return null;
  const definitions = await getZoneDefinitions();
  const sessions = collectSessions(
    periodization,
    (mcId) => mcId === microcycleId,
  );
  // Número y fecha de la semana dentro del plan, como el .zip de la semana.
  const semanas = periodization.mesocycles
    .flatMap((m) => m.microcycles)
    .sort((a, b) => a.week_start.localeCompare(b.week_start));
  const idx = semanas.findIndex((mc) => mc.id === microcycleId);
  return build(sessions, definitions, weekCsvFilename(idx + 1, semanas[idx]?.week_start ?? null));
}

/** Una sesión/assignment concreta → CSV TrainingPeaks. */
export async function getSessionExport(
  periodizationId: string,
  assignmentId: string,
): Promise<ExportResult | null> {
  const periodization = await fetchPeriodizationById(periodizationId);
  if (!periodization) return null;
  const definitions = await getZoneDefinitions();

  const todas = periodization.mesocycles.flatMap((m) => m.microcycles.flatMap((mc) => mc.assignments));
  for (const meso of periodization.mesocycles) {
    const phaseName = meso.phase?.name ?? null;
    for (const mc of meso.microcycles) {
      const assignment = mc.assignments.find((a) => a.id === assignmentId);
      if (assignment) {
        const es = assignmentToExportSession(assignment, phaseName, todas);
        if (!es) return null;
        return build([es], definitions, `entrenos-sesion-${isoToday()}.csv`);
      }
    }
  }
  return null;
}
