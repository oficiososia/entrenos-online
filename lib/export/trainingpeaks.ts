/**
 * Exportación a TrainingPeaks — generadores PUROS (sin server-only).
 *
 * Dos salidas:
 *  - `rowsToCsv`: filas `TPWorkoutRow` → CSV bulk-import RFC 4180.
 *  - `sessionToPlainText`: una sesión → texto legible para pegar en la
 *    descripción de un workout en TP (botón "Copiar").
 *
 * Ambas inyectan los RITMOS REALES del atleta: cada segmento con zona (Z1-Z8)
 * + disciplina se traduce a su rango concreto vía `findZoneRange` (Z-back),
 * de modo que el texto no dice solo "Z4" sino "Z4 → 4:05–4:18 /km".
 *
 * Este módulo es agnóstico de Supabase: recibe estructuras planas ya resueltas
 * por `lib/export/export-queries.ts` (server-only).
 */

import type { AthleteDisciplineZones } from "@/lib/athletes/zones-queries";
import { findZoneRange } from "@/lib/athletes/zone-lookup";
import {
  disciplineLabel,
  formatDuration,
  formatVolume,
} from "@/lib/format";
import { formatZoneRange, type DisciplineKind } from "@/lib/zones";

/** Deportes válidos en TrainingPeaks para nuestras 3 disciplinas. */
export type TPSport = "Swim" | "Bike" | "Run" | "";

/** Una fila del CSV de import masivo de TrainingPeaks. */
export interface TPWorkoutRow {
  /** Fecha programada, `YYYY-MM-DD`. */
  day: string;
  sport: TPSport;
  /** Objetivo/subtipo (puede ir vacío). */
  subtype: string;
  /** Nombre corto de la sesión. */
  title: string;
  /** Suma estimada de duración de los segmentos, en minutos. */
  duration_minutes: number;
  /** TSS — "" si no se calcula. */
  tss: string;
  /** Detalle completo, multilínea (bloques + ritmos del atleta). */
  description: string;
  /** Nombre de la fase del mesociclo (base/build/…), o "" si no disponible. */
  phase: string;
}

/** Cabecera exacta del CSV de TrainingPeaks. */
export const TP_CSV_HEADER = [
  "day",
  "sport",
  "subtype",
  "title",
  "duration_minutes",
  "tss",
  "description",
  "phase",
] as const;

/** Mapea el `code` de disciplina del dominio → sport de TrainingPeaks. */
export function disciplineToSport(code: string): TPSport {
  switch (code) {
    case "natacion":
      return "Swim";
    case "ciclismo":
      return "Bike";
    case "carrera":
      return "Run";
    default:
      return "";
  }
}

/** El `code` de disciplina coincide con `DisciplineKind` cuando es una de las 3. */
function asDisciplineKind(code: string): DisciplineKind | null {
  return code === "natacion" || code === "ciclismo" || code === "carrera"
    ? code
    : null;
}

/* -------------------------------------------------------------------------- */
/* Modelo de entrada (plano, resuelto por export-queries)                     */
/* -------------------------------------------------------------------------- */

export type ExportSegmentKind =
  | "warmup"
  | "main"
  | "cooldown"
  | "transition"
  | "free";

/** Un segmento de la sesión, ya aplanado para exportar. */
export interface ExportSegment {
  kind: ExportSegmentKind;
  /** Descripción del workout referenciado o texto libre del segmento. */
  description: string | null;
  /** `code` de la disciplina del bloque (natacion/ciclismo/carrera). */
  disciplineCode: string | null;
  /** Código de zona del bloque ("Z4"), si lo hay. */
  zoneCode: string | null;
  /** Nombre del objetivo del bloque, si lo hay. */
  objectiveName: string | null;
  durationSeconds: number | null;
  volumeMeters: number | null;
}

/** Una sesión completa lista para exportar. */
export interface ExportSession {
  /** Fecha programada del assignment, `YYYY-MM-DD`. */
  day: string;
  /** Disciplina principal de la sesión. */
  disciplineCode: string;
  /** Nombre de la sesión (o título derivado para workout suelto). */
  name: string;
  notes: string | null;
  /** Duración total estimada en segundos (fallback: suma de segmentos). */
  totalDurationSeconds: number | null;
  /** Nombre de fase del mesociclo, si está disponible. */
  phaseName: string | null;
  /** Objetivo principal (subtype TP), opcional. */
  objectiveName: string | null;
  segments: ExportSegment[];
}

const SEGMENT_LABEL: Record<ExportSegmentKind, string> = {
  warmup: "Calentamiento",
  main: "Principal",
  cooldown: "Vuelta a la calma",
  transition: "Transición",
  free: "Libre",
};

/* -------------------------------------------------------------------------- */
/* Mapeo desde la forma de un assignment (cliente + servidor)                 */
/* -------------------------------------------------------------------------- */

/** Bloque de un workout (subset de WorkoutSummary["block"]). */
interface AssignmentBlockLike {
  target_duration_seconds: number | null;
  target_volume_meters: number | null;
  disc_code: string;
  zone_code: string;
  obj_name: string;
}

interface AssignmentWorkoutLike {
  id: number;
  description: string;
  block: AssignmentBlockLike | null;
}

interface AssignmentSegmentLike {
  segment_kind: ExportSegmentKind;
  position: number;
  custom_description: string | null;
  duration_seconds: number | null;
  volume_meters: number | null;
  workout: AssignmentWorkoutLike | null;
}

interface AssignmentSessionLike {
  name: string;
  notes: string | null;
  total_duration_estimate_s: number | null;
  discipline: { code: string };
  segments: AssignmentSegmentLike[];
}

/** Subset de `AssignmentRow` que necesitamos para exportar (types only). */
export interface AssignmentLike {
  scheduled_date: string;
  custom_description: string | null;
  workout: AssignmentWorkoutLike | null;
  session: AssignmentSessionLike | null;
}

function segmentFromAssignmentSegment(s: AssignmentSegmentLike): ExportSegment {
  const block = s.workout?.block ?? null;
  return {
    kind: s.segment_kind,
    description: s.workout?.description ?? s.custom_description ?? null,
    disciplineCode: block?.disc_code ?? null,
    zoneCode: block?.zone_code ?? null,
    objectiveName: block?.obj_name ?? null,
    durationSeconds: s.duration_seconds ?? block?.target_duration_seconds ?? null,
    volumeMeters: s.volume_meters ?? block?.target_volume_meters ?? null,
  };
}

/**
 * Mapeo PURO de un assignment (sesión, workout suelto o libre) → ExportSession.
 * Usable tanto en cliente (detail sheet) como servidor. `phaseName` es opcional
 * (el detail sheet no siempre conoce la fase). Devuelve null si no hay nada
 * exportable.
 */
export function buildExportSessionFromAssignment(
  assignment: AssignmentLike,
  phaseName: string | null = null,
): ExportSession | null {
  if (assignment.session) {
    const session = assignment.session;
    const mainObj = session.segments.find((s) => s.segment_kind === "main")
      ?.workout?.block?.obj_name;
    return {
      day: assignment.scheduled_date,
      disciplineCode: session.discipline.code,
      name: session.name,
      notes: session.notes,
      totalDurationSeconds: session.total_duration_estimate_s,
      phaseName,
      objectiveName: mainObj ?? null,
      segments: session.segments.map(segmentFromAssignmentSegment),
    };
  }

  if (assignment.workout) {
    const w = assignment.workout;
    const block = w.block;
    const discCode = block?.disc_code ?? "";
    const objName = block?.obj_name ?? null;
    const title = objName
      ? `${disciplineLabel(discCode)} · ${objName}`
      : `Entrenamiento #${w.id}`;
    return {
      day: assignment.scheduled_date,
      disciplineCode: discCode,
      name: title,
      notes: null,
      totalDurationSeconds: block?.target_duration_seconds ?? null,
      phaseName,
      objectiveName: objName,
      segments: [
        {
          kind: "main",
          description: w.description ?? assignment.custom_description,
          disciplineCode: discCode || null,
          zoneCode: block?.zone_code ?? null,
          objectiveName: objName,
          durationSeconds: block?.target_duration_seconds ?? null,
          volumeMeters: block?.target_volume_meters ?? null,
        },
      ],
    };
  }

  if (assignment.custom_description) {
    return {
      day: assignment.scheduled_date,
      disciplineCode: "",
      name: "Entrenamiento libre",
      notes: null,
      totalDurationSeconds: null,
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

/* -------------------------------------------------------------------------- */
/* Resolución de ritmos del atleta                                            */
/* -------------------------------------------------------------------------- */

/**
 * Dado un segmento + las zonas del atleta, devuelve el sufijo de ritmo
 * ("Z4 → 4:05–4:18 /km") o solo la zona ("Z4") si no se puede traducir, o
 * null si el segmento no tiene zona.
 */
function resolveZoneLabel(
  segment: ExportSegment,
  zones: ReadonlyArray<AthleteDisciplineZones>,
): string | null {
  if (!segment.zoneCode) return null;
  const kind = segment.disciplineCode
    ? asDisciplineKind(segment.disciplineCode)
    : null;
  if (!kind) return segment.zoneCode;

  const range = findZoneRange(zones, kind, segment.zoneCode);
  if (!range) return segment.zoneCode;
  return `${segment.zoneCode} → ${formatZoneRange(range, kind)}`;
}

/** Suma de duración de los segmentos en segundos. */
function sumSegmentSeconds(segments: ReadonlyArray<ExportSegment>): number {
  return segments.reduce((acc, s) => acc + (s.durationSeconds ?? 0), 0);
}

/** Duración total en segundos (estimada o sumada). */
function totalSeconds(session: ExportSession): number {
  if (session.totalDurationSeconds && session.totalDurationSeconds > 0) {
    return session.totalDurationSeconds;
  }
  return sumSegmentSeconds(session.segments);
}

/* -------------------------------------------------------------------------- */
/* Texto plano de un segmento (compartido CSV/clipboard)                      */
/* -------------------------------------------------------------------------- */

function segmentLines(
  segment: ExportSegment,
  zones: ReadonlyArray<AthleteDisciplineZones>,
): string[] {
  const lines: string[] = [];
  const meta: string[] = [];

  const zoneLabel = resolveZoneLabel(segment, zones);
  if (zoneLabel) meta.push(zoneLabel);
  if (segment.durationSeconds && segment.durationSeconds > 0) {
    meta.push(formatDuration(segment.durationSeconds));
  }
  if (segment.volumeMeters && segment.volumeMeters > 0) {
    meta.push(formatVolume(segment.volumeMeters));
  }

  // Cabecera del segmento: "Calentamiento — Z2 → … · 10' · 400m"
  const header =
    meta.length > 0
      ? `${SEGMENT_LABEL[segment.kind]} — ${meta.join(" · ")}`
      : SEGMENT_LABEL[segment.kind];
  lines.push(header);

  const body = segment.description?.trim();
  if (body) lines.push(body);

  return lines;
}

/**
 * Construye el cuerpo legible de una sesión (sin título): bloques por segmento
 * con sus ritmos del atleta. Reutilizado por `sessionToTPRow` (description) y
 * por `sessionToPlainText` (con título encima).
 */
function buildBody(
  session: ExportSession,
  zones: ReadonlyArray<AthleteDisciplineZones>,
): string {
  const blocks: string[] = [];

  if (session.notes?.trim()) {
    blocks.push(session.notes.trim());
  }

  for (const segment of session.segments) {
    blocks.push(segmentLines(segment, zones).join("\n"));
  }

  return blocks.join("\n\n");
}

/* -------------------------------------------------------------------------- */
/* Generadores públicos                                                       */
/* -------------------------------------------------------------------------- */

/** Título corto: "Carrera · Nombre de la sesión". */
function buildTitle(session: ExportSession): string {
  const disc = disciplineLabel(session.disciplineCode);
  const name = session.name.trim();
  if (!name) return disc;
  if (name.toLowerCase().startsWith(disc.toLowerCase())) return name;
  return `${disc} · ${name}`;
}

/** Una sesión (con segmentos + zonas resueltas) → fila CSV de TrainingPeaks. */
export function sessionToTPRow(input: {
  session: ExportSession;
  zones: ReadonlyArray<AthleteDisciplineZones>;
}): TPWorkoutRow {
  const { session, zones } = input;
  const seconds = totalSeconds(session);
  return {
    day: session.day,
    sport: disciplineToSport(session.disciplineCode),
    subtype: session.objectiveName?.trim() ?? "",
    title: buildTitle(session),
    duration_minutes: Math.round(seconds / 60),
    tss: "",
    description: buildBody(session, zones),
    phase: session.phaseName?.trim() ?? "",
  };
}

/**
 * Una sesión → texto plano legible para copiar al portapapeles (pegar en la
 * descripción de un workout de TP). Incluye título, fecha y los bloques con
 * los ritmos del atleta.
 */
export function sessionToPlainText(input: {
  session: ExportSession;
  zones: ReadonlyArray<AthleteDisciplineZones>;
}): string {
  const { session, zones } = input;
  const seconds = totalSeconds(session);

  const headerParts: string[] = [buildTitle(session)];
  const durationStr = formatDuration(seconds);
  if (durationStr !== "—") headerParts.push(durationStr);
  if (session.phaseName?.trim()) headerParts.push(session.phaseName.trim());

  const lines: string[] = [];
  lines.push(headerParts.join(" · "));
  lines.push(session.day);
  lines.push("");
  lines.push(buildBody(session, zones));

  return lines.join("\n").trimEnd();
}

/* -------------------------------------------------------------------------- */
/* CSV (RFC 4180)                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Escapa un campo CSV según RFC 4180: si contiene coma, comilla doble, salto
 * de línea o retorno de carro, se envuelve en comillas dobles y las comillas
 * internas se duplican.
 */
function escapeCsvField(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/** Convierte un `TPWorkoutRow` a un array de strings en el orden de la cabecera. */
function rowToFields(row: TPWorkoutRow): string[] {
  return [
    row.day,
    row.sport,
    row.subtype,
    row.title,
    String(row.duration_minutes),
    row.tss,
    row.description,
    row.phase,
  ];
}

/**
 * Serializa filas a CSV RFC 4180 (cabecera + filas). Usa CRLF como separador
 * de línea entre registros (recomendado por el RFC). Las descripciones
 * multilínea quedan dentro de un campo entrecomillado.
 */
export function rowsToCsv(rows: ReadonlyArray<TPWorkoutRow>): string {
  const lines: string[] = [];
  lines.push(TP_CSV_HEADER.join(","));
  for (const row of rows) {
    lines.push(rowToFields(row).map(escapeCsvField).join(","));
  }
  return lines.join("\r\n");
}
