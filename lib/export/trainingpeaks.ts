/**
 * Exportación a TrainingPeaks — generadores PUROS (sin server-only).
 *
 * Dos salidas:
 *  - `rowsToCsv`: filas `TPWorkoutRow` → CSV RFC 4180. OJO: esto NO es un
 *    import a TrainingPeaks — TP no tiene botón de importar CSV para planes
 *    (`docs/specs/trainingpeaks-export/plan-completo.md` §1.2: "TrainingPeaks
 *    no tiene botón de importar CSV, así que ese fichero no entra solo"). Es
 *    una HOJA DE REFERENCIA para el coach (Excel/Sheets) o para un puente de
 *    terceros que sí sepa leer este formato — nunca algo que se arrastre o
 *    suba directamente a TP. No lo etiquetes como "export a TrainingPeaks"
 *    sin ese matiz en la UI.
 *  - `sessionToPlainText`: una sesión → texto legible para pegar en la
 *    descripción de un workout en TP (botón "Copiar").
 *
 * Ambas expresan la intensidad como ZONA + % DEL UMBRAL (no ritmo absoluto):
 * cada segmento con zona (Z1-Z8) + disciplina se traduce a "Z4 (94-105% umbral)"
 * usando las `zone_definitions` (% estándar, iguales para todos los atletas).
 *
 * Por qué NO ritmo absoluto: TrainingPeaks calcula el ritmo/potencia por sí
 * mismo a partir del threshold que el atleta tiene en SU perfil de TP. Meter el
 * ritmo absoluto crearía conflicto (si el umbral de la app ≠ el de TP) y no se
 * adaptaría cuando el atleta mejora. El ritmo absoluto se queda DENTRO de la app.
 *
 * Este módulo es agnóstico de Supabase: recibe estructuras planas ya resueltas
 * por `lib/export/export-queries.ts` (server-only).
 */

import { toCsv } from "@/lib/export/csv";
import {
  disciplineLabel,
  formatDuration,
  formatVolume,
} from "@/lib/format";
import { type DisciplineKind } from "@/lib/zones";
import { effectiveSegments } from "@/lib/workouts/effective-segments";
import { workoutDisplayTitle } from "@/lib/workouts/workout-title";
import { segundosDelEntrenoDirectoONull } from "@/lib/workouts/assignment-duration";
import { piezasDelMarco, type MarcoEditado } from "@/lib/workouts/marco-editado";
import {
  avisoDeDosisDistinta,
  prescripcionServida,
} from "@/lib/workouts/assignment-prescription";

/** Definición estándar de una zona como fracción del umbral (igual para todos). */
export interface ZoneDefinition {
  /** "Z1".."Z8". */
  zoneCode: string;
  /** Fracción baja del umbral (ej. 0.94). */
  pctLow: number;
  /** Fracción alta del umbral (ej. 1.05). */
  pctHigh: number;
}

/** Mapa de zonas por disciplina: kind → (zone_code → ZoneDefinition). */
export type ZoneDefinitionsByDiscipline = Map<
  DisciplineKind,
  Map<string, ZoneDefinition>
>;

/**
 * % estándar de cada zona Z1-Z8 (fracción del umbral). MISMOS valores para las
 * 3 disciplinas (modelo de triatlón coherente, aprobado por Borja) y reflejo
 * exacto del seed de `zone_definitions`. Pure: usable en cliente sin Supabase.
 *
 * El servidor puede recargarlos de la BD vía `getZoneDefinitions()`, pero al ser
 * estáticos este default permite que el cliente (CopyTextButton) genere el texto
 * sin un round-trip al servidor.
 */
const STANDARD_ZONE_PCTS: ReadonlyArray<ZoneDefinition> = [
  { zoneCode: "Z1", pctLow: 0.6, pctHigh: 0.75 },
  { zoneCode: "Z2", pctLow: 0.75, pctHigh: 0.85 },
  { zoneCode: "Z3", pctLow: 0.85, pctHigh: 0.94 },
  { zoneCode: "Z4", pctLow: 0.94, pctHigh: 1.05 },
  { zoneCode: "Z5", pctLow: 1.05, pctHigh: 1.12 },
  { zoneCode: "Z6", pctLow: 1.12, pctHigh: 1.2 },
  { zoneCode: "Z7", pctLow: 1.2, pctHigh: 1.35 },
  { zoneCode: "Z8", pctLow: 1.35, pctHigh: 1.6 },
];

/** Definiciones de zona por defecto (todas las disciplinas comparten %). */
export const DEFAULT_ZONE_DEFINITIONS: ZoneDefinitionsByDiscipline = new Map(
  (["natacion", "ciclismo", "carrera"] as DisciplineKind[]).map((kind) => [
    kind,
    new Map(STANDARD_ZONE_PCTS.map((z) => [z.zoneCode, z])),
  ]),
);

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
  /** TSS planificado como entero; "" si no se ha calculado (distinto de "0"). */
  tss: string;
  /** Detalle completo, multilínea (bloques + zona + % del umbral). */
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

/**
 * Los segmentos de un entreno suelto: su principal y, si él editó el marco en
 * «Pide un entreno» (`marco_editado`), lo de antes como calentamiento y lo de
 * después como vuelta a la calma, en texto (una parte por línea). Sin marco
 * editado, la principal sola, como siempre.
 */
export function segmentosConMarco(principal: ExportSegment, marco: MarcoEditado | null | undefined): ExportSegment[] {
  if (!marco) return [principal];
  const p = piezasDelMarco(marco);
  const pieza = (kind: ExportSegmentKind, description: string): ExportSegment => ({
    kind,
    description,
    disciplineCode: principal.disciplineCode,
    zoneCode: null,
    objectiveName: null,
    durationSeconds: null,
    volumeMeters: null,
  });
  return [...(p.antes ? [pieza("warmup", p.antes)] : []), principal, ...(p.despues ? [pieza("cooldown", p.despues)] : [])];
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
  /**
   * TSS planificado del assignment (`workout_assignments.planned_tss`). `null`
   * = nadie lo ha calculado, y se exporta como celda VACÍA (no 0): para TP y
   * para el entrenador "sin TSS" y "TSS cero" no significan lo mismo.
   */
  plannedTss: number | null;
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
  /** TSS planificado; `null`/ausente → celda vacía en el CSV (nunca 0). */
  planned_tss?: number | null;
  /**
   * `workout_assignments.planned_duration_s` — la duración que el PLAN fija
   * para ESTA sesión. MANDA sobre la del catálogo (regla y cifras en
   * `lib/workouts/assignment-duration.ts`). Se exportaba la del catálogo, así
   * que lo que llegaba a TrainingPeaks / al `.zwo` / al reloj vía intervals.icu
   * era la pieza compartida, no lo que el plan prescribe: en 630 de las 2.716
   * asignaciones de la base son distintas, hasta 4h25 en una sola sesión.
   *
   * Opcional, mismo criterio que `planned_tss`: hay construcciones parciales
   * (tests, factories) que no la traen. Ausente y `null` significan lo mismo:
   * «hereda la del catálogo».
   */
  planned_duration_s?: number | null;
  /** `workout_assignments.marco_editado`: con él, la sesión es su antes + la principal + su después. */
  marco_editado?: MarcoEditado | null;
  workout: AssignmentWorkoutLike | null;
  session: AssignmentSessionLike | null;
  /**
   * Piezas de override del coach (`workout_assignments.override_*_session_id`)
   * ya resueltas con sus segmentos. Cuando existen, SUSTITUYEN al segmento del
   * mismo `segment_kind` de la sesión — nunca se añaden (si no, saldrían DOS
   * calentamientos). Opcionales: un assignment sin override no las trae.
   */
  override_warmup_session?: { segments: AssignmentSegmentLike[] } | null;
  override_cooldown_session?: { segments: AssignmentSegmentLike[] } | null;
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
  /**
   * Línea que va la PRIMERA del calentamiento (la de gomas de hombro de los
   * días de nado, `lineaDeGomasDelDia`): quien llama sabe las otras sesiones
   * del día, esta función solo ve una asignación.
   */
  lineaPrevia: string | null = null,
): ExportSession | null {
  return conLineaPrevia(sesionDeAsignacion(assignment, phaseName), lineaPrevia);
}

/**
 * Pone `linea` delante de todo lo demás, como primera línea del calentamiento
 * (se suma al calentamiento que ya haya; si no lo hay, lo crea). Es texto: no
 * lleva duración ni metros, así que no cambia ningún total.
 */
export function conLineaPrevia(session: ExportSession | null, linea: string | null | undefined): ExportSession | null {
  if (!session || !linea?.trim()) return session;
  const [primero, ...resto] = session.segments;
  if (primero?.kind === "warmup") {
    const description = [linea, primero.description].filter((t) => t && t.trim()).join("\n");
    return { ...session, segments: [{ ...primero, description }, ...resto] };
  }
  const pieza: ExportSegment = {
    kind: "warmup",
    description: linea,
    disciplineCode: session.disciplineCode || null,
    zoneCode: null,
    objectiveName: null,
    durationSeconds: null,
    volumeMeters: null,
  };
  return { ...session, segments: [pieza, ...session.segments] };
}

function sesionDeAsignacion(assignment: AssignmentLike, phaseName: string | null): ExportSession | null {
  if (assignment.session) {
    const session = assignment.session;
    // Fuente ÚNICA: exportamos el calentamiento / la vuelta a la calma
    // EFECTIVOS (override del coach si lo hay), no los originales de la sesión.
    const segments = effectiveSegments({
      base: session.segments,
      overrideWarmup: assignment.override_warmup_session?.segments ?? null,
      overrideCooldown: assignment.override_cooldown_session?.segments ?? null,
    });
    const mainObj = segments.find((s) => s.segment_kind === "main")
      ?.workout?.block?.obj_name;
    return {
      day: assignment.scheduled_date,
      disciplineCode: session.discipline.code,
      name: session.name,
      notes: session.notes,
      totalDurationSeconds: session.total_duration_estimate_s,
      plannedTss: assignment.planned_tss ?? null,
      phaseName,
      objectiveName: mainObj ?? null,
      segments: segments.map(segmentFromAssignmentSegment),
    };
  }

  if (assignment.workout) {
    const w = assignment.workout;
    const block = w.block;
    const discCode = block?.disc_code ?? "";
    const objName = block?.obj_name ?? null;
    // EL TEXTO QUE SE SIRVE (`lib/workouts/assignment-prescription.ts`). Poner
    // aquí `w.description` a pelo mandaba a TrainingPeaks una cabecera de 3h
    // sobre un cuerpo que pedía 208 minutos — la duración ya salía del plan y
    // el texto seguía siendo el del catálogo. Va al TÍTULO y al CUERPO: el
    // título también lleva la descripción (workout-title.ts), así que el
    // nombre del fichero contradecía a su propia duración.
    const servida = prescripcionServida(assignment);
    const textoServido = servida.texto ?? assignment.custom_description;
    const title =
      workoutDisplayTitle({
        disciplineCode: discCode,
        objectiveName: objName,
        description: textoServido,
      }) ?? `Entrenamiento #${w.id}`;
    return {
      day: assignment.scheduled_date,
      disciplineCode: discCode,
      name: title,
      notes: avisoDeDosisDistinta(servida),
      totalDurationSeconds: segundosDelEntrenoDirectoONull(assignment),
      plannedTss: assignment.planned_tss ?? null,
      phaseName,
      objectiveName: objName,
      segments: segmentosConMarco(
        {
          kind: "main",
          description: textoServido,
          disciplineCode: discCode || null,
          zoneCode: block?.zone_code ?? null,
          objectiveName: objName,
          // El segmento sintético `main` ES la sesión entera aquí, así que
          // lleva la duración del plan igual que el total: si no, el .zwo y el
          // texto pegable dirían una cosa y la cabecera otra.
          durationSeconds: segundosDelEntrenoDirectoONull(assignment),
          volumeMeters: block?.target_volume_meters ?? null,
        },
        assignment.marco_editado,
      ),
    };
  }

  if (assignment.custom_description) {
    return {
      day: assignment.scheduled_date,
      disciplineCode: "",
      // Mismo criterio que el workout de catálogo: el texto ES el nombre. Si no,
      // los 75 entrenos de fuerza de un plan se llaman todos igual.
      name:
        workoutDisplayTitle({
          disciplineCode: "",
          objectiveName: null,
          description: assignment.custom_description,
        }) ?? "Entrenamiento libre",
      notes: null,
      totalDurationSeconds: null,
      plannedTss: assignment.planned_tss ?? null,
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
/* Resolución de intensidad: zona + % del umbral                              */
/* -------------------------------------------------------------------------- */

/**
 * Sufijo de la magnitud del umbral según disciplina:
 *   - ciclismo → "FTP"  ("Z6 (112-120% FTP)")
 *   - natación/carrera → "umbral"  ("Z4 (94-105% umbral)")
 */
function thresholdLabel(kind: DisciplineKind): string {
  return kind === "ciclismo" ? "FTP" : "umbral";
}

/**
 * Dado un segmento + las definiciones de zona estándar, devuelve la etiqueta de
 * intensidad como "Z4 (94-105% umbral)", o solo la zona ("Z4") si no hay
 * definición/disciplina para traducir el %, o null si el segmento no tiene zona.
 *
 * NO usa el ritmo absoluto del atleta: TP lo calcula desde su propio perfil.
 */
function resolveZoneLabel(
  segment: ExportSegment,
  definitions: ZoneDefinitionsByDiscipline,
): string | null {
  if (!segment.zoneCode) return null;
  const kind = segment.disciplineCode
    ? asDisciplineKind(segment.disciplineCode)
    : null;
  if (!kind) return segment.zoneCode;

  const def = definitions.get(kind)?.get(segment.zoneCode);
  if (!def) return segment.zoneCode;

  const low = Math.round(def.pctLow * 100);
  const high = Math.round(def.pctHigh * 100);
  return `${segment.zoneCode} (${low}-${high}% ${thresholdLabel(kind)})`;
}

/**
 * TSS → celda del CSV. TrainingPeaks espera un ENTERO, y `planned_tss` es
 * `numeric(6,1)` en BD, así que redondeamos.
 *
 * `null`/`undefined` → cadena VACÍA, nunca "0": un 0 le diría a TP (y al
 * entrenador) que la sesión no genera carga, que es una afirmación distinta de
 * "no lo hemos calculado". Un 0 real almacenado sí se exporta como "0".
 */
function formatTss(tss: number | null | undefined): string {
  if (tss == null || !Number.isFinite(tss)) return "";
  return String(Math.round(tss));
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
  definitions: ZoneDefinitionsByDiscipline,
): string[] {
  const lines: string[] = [];
  const meta: string[] = [];

  const zoneLabel = resolveZoneLabel(segment, definitions);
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
 * con su intensidad como zona + % del umbral. Reutilizado por `sessionToTPRow`
 * (description) y por `sessionToPlainText` (con título encima).
 */
function buildBody(
  session: ExportSession,
  definitions: ZoneDefinitionsByDiscipline,
): string {
  const blocks: string[] = [];

  if (session.notes?.trim()) {
    blocks.push(session.notes.trim());
  }

  for (const segment of session.segments) {
    blocks.push(segmentLines(segment, definitions).join("\n"));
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

/** Una sesión (con segmentos + definiciones de zona) → fila CSV de TrainingPeaks. */
export function sessionToTPRow(input: {
  session: ExportSession;
  definitions?: ZoneDefinitionsByDiscipline;
}): TPWorkoutRow {
  const { session, definitions = DEFAULT_ZONE_DEFINITIONS } = input;
  const seconds = totalSeconds(session);
  return {
    day: session.day,
    sport: disciplineToSport(session.disciplineCode),
    subtype: session.objectiveName?.trim() ?? "",
    title: buildTitle(session),
    duration_minutes: Math.round(seconds / 60),
    tss: formatTss(session.plannedTss),
    description: buildBody(session, definitions),
    phase: session.phaseName?.trim() ?? "",
  };
}

/**
 * Una sesión → texto plano legible para copiar al portapapeles (pegar en la
 * descripción de un workout de TP). Incluye título, fecha y los bloques con la
 * intensidad como zona + % del umbral.
 */
export function sessionToPlainText(input: {
  session: ExportSession;
  definitions?: ZoneDefinitionsByDiscipline;
  /**
   * `"occurrence"` (por defecto) — el fichero es ESA sesión de ESE día: lleva
   * fecha y fase. Es lo que el coach copia mirando un día del calendario.
   *
   * `"library"` — el fichero es el ENTRENO, sin día: un mismo entreno del
   * catálogo se repite en muchas fechas del plan y en la biblioteca de
   * TrainingPeaks vive UNA sola vez. Meterle la fecha lo volvería un fichero
   * distinto por cada repetición (y una mentira: diría un día concreto de los
   * muchos en que se usa).
   */
  mode?: "occurrence" | "library";
}): string {
  const { session, definitions = DEFAULT_ZONE_DEFINITIONS, mode = "occurrence" } = input;
  const seconds = totalSeconds(session);

  const headerParts: string[] = [buildTitle(session)];
  const durationStr = formatDuration(seconds);
  if (durationStr !== "—") headerParts.push(durationStr);

  const lines: string[] = [];
  if (mode === "occurrence") {
    if (session.phaseName?.trim()) headerParts.push(session.phaseName.trim());
    lines.push(headerParts.join(" · "));
    lines.push(session.day);
  } else {
    lines.push(headerParts.join(" · "));
  }
  lines.push("");
  lines.push(buildBody(session, definitions));

  return lines.join("\n").trimEnd();
}

/* -------------------------------------------------------------------------- */
/* CSV (RFC 4180)                                                             */
/* -------------------------------------------------------------------------- */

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
  return toCsv(TP_CSV_HEADER, rows.map(rowToFields));
}
