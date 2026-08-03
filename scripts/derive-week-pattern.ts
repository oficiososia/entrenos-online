/**
 * scripts/derive-week-pattern.ts
 *
 * SEMANA TIPO del entrenador, derivada de su histórico real de TrainingPeaks
 * (2 exports anuales, jul-2024 → jul-2026 — el mismo dataset que
 * scripts/analisis-historico-tp.ts y docs/specs/importacion-historico-coach/).
 *
 * Pregunta que responde, por disciplina y ventana (total vs últimos 12 meses):
 *   - ¿Qué día de la semana cae la sesión LARGA? (la de mayor volumen
 *     planificado de su disciplina esa semana)
 *   - ¿Qué día(s) caen las sesiones de CALIDAD? (mencionan/parsean Z4+)
 * Con día modal, % de concentración, tamaño muestral y rarezas (empates,
 * bimodalidad, solape larga∩calidad).
 *
 * ⚠️ PRIVACIDAD — regla dura, idéntica a analisis-historico-tp.ts. Del CSV de
 * TrainingPeaks SOLO se leen estas 6 columnas:
 *   Title, WorkoutType, WorkoutDescription, PlannedDuration,
 *   PlannedDistanceInMeters, WorkoutDay.
 * Ninguna otra (HeartRate*, Power*, TSS, IF, Rpe, Feeling, *Comments,
 * DistanceInMeters ejecutado…) se lee nunca: ni siquiera se resuelve su índice
 * de columna. Los CSV son datos personales y NO se copian al repositorio;
 * este script solo los lee desde una ruta local. Al repo solo llegan
 * AGREGADOS (histogramas por día de la semana).
 *
 * NO necesita base de datos ni dotenv.
 *
 * Uso:
 *   npx tsx scripts/derive-week-pattern.ts [csv_2024-25] [csv_2025-26] [--json salida.json]
 *
 * Sin argumentos usa DEFAULT_CSV_PATHS (fuera del repo). `--json` es opcional:
 * vuelca el patrón completo (todas las ventanas y variantes) a un fichero.
 */

import { readFileSync, writeFileSync } from "node:fs";

import { parseWorkoutDescription, type DisciplineCode } from "../lib/workouts/parser";
import { inferTargetZone } from "../lib/workouts/hardness";

/* ========================================================================== */
/* 0. Config                                                                  */
/* ========================================================================== */

/** Rutas por defecto — FUERA del repo (datos personales, ver PRIVACIDAD). */
const DEFAULT_CSV_PATHS = [
  "C:\\Users\\migue\\AppData\\Local\\Temp\\claude\\C--Users-migue-Desktop-entrenos-online\\5ac91473-0f57-47b4-bd7d-fd1415160cca\\scratchpad\\tp\\y2425\\workouts.csv",
  "C:\\Users\\migue\\AppData\\Local\\Temp\\claude\\C--Users-migue-Desktop-entrenos-online\\5ac91473-0f57-47b4-bd7d-fd1415160cca\\scratchpad\\tp\\y2526\\workouts.csv",
];

/** Columnas PERMITIDAS del CSV (ver PRIVACIDAD arriba). Nada más se lee. */
const ALLOWED_COLUMNS = [
  "Title",
  "WorkoutType",
  "WorkoutDescription",
  "PlannedDuration",
  "PlannedDistanceInMeters",
  "WorkoutDay",
] as const;

/** WorkoutType → disciplina del modelo. Strength/Brick/Custom/Day Off quedan FUERA (sin disciplina en el modelo). */
const WORKOUT_TYPE_TO_DISCIPLINE: Record<string, DisciplineCode> = {
  Swim: "natacion",
  Bike: "ciclismo",
  Run: "carrera",
};

const DISCIPLINES: DisciplineCode[] = ["natacion", "ciclismo", "carrera"];

const DAY_MS = 86_400_000;

/** Lunes=0 … Domingo=6 (convención ES de toda la app). */
const DAY_NAMES = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"] as const;

/**
 * Parámetros del análisis — VARIABLES a la vista, no números mágicos
 * (el coach puede discrepar del umbral y se cambia aquí):
 * - QUALITY_MIN_ZONE_RANK: una sesión es "de calidad" si su zona máxima
 *   (mencionada en el texto o inferida por el parser) es ≥ Z4 (umbral+).
 *   Coincide con el lenguaje del encargo ("calidad = Z4+/series/dureza").
 * - MIN_SESSIONS_FOR_LONG: el patrón "larga" solo cuenta semanas con ≥2
 *   sesiones de la disciplina — con 1 sola sesión, "la más larga" no
 *   discrimina nada. La variante con TODAS las semanas va al JSON.
 * - LAST_12M_DAYS: ventana "reciente" = 365 días desde la última fecha.
 */
const QUALITY_MIN_ZONE_RANK = 4;
const MIN_SESSIONS_FOR_LONG = 2;
const LAST_12M_DAYS = 365;

/* ========================================================================== */
/* 1. CSV parsing (RFC4180) — SOLO las 6 columnas permitidas                  */
/*    (copiado de scripts/analisis-historico-tp.ts §1-2, misma regla)         */
/* ========================================================================== */

function parseCsvTable(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
      continue;
    }
    if (c === '"') {
      inQuotes = true;
    } else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += c;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

interface RawRow {
  title: string;
  workoutType: string;
  description: string;
  plannedDurationHours: number | null;
  plannedDistanceM: number | null;
  day: string;
}

function parseNumOrNull(s: string): number | null {
  const t = s.trim();
  if (t === "") return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

function loadCsvRows(path: string): RawRow[] {
  const text = readFileSync(path, "utf-8").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const table = parseCsvTable(text);
  if (table.length === 0) return [];
  const header = table[0]!;

  const cols: Record<(typeof ALLOWED_COLUMNS)[number], number> = {
    Title: header.indexOf("Title"),
    WorkoutType: header.indexOf("WorkoutType"),
    WorkoutDescription: header.indexOf("WorkoutDescription"),
    PlannedDuration: header.indexOf("PlannedDuration"),
    PlannedDistanceInMeters: header.indexOf("PlannedDistanceInMeters"),
    WorkoutDay: header.indexOf("WorkoutDay"),
  };
  for (const name of ALLOWED_COLUMNS) {
    if (cols[name] === -1) throw new Error(`Columna requerida no encontrada en ${path}: ${name}`);
  }

  const rows: RawRow[] = [];
  for (let r = 1; r < table.length; r++) {
    const line = table[r]!;
    if (line.length <= 1 && (line[0] ?? "") === "") continue; // línea vacía final
    rows.push({
      title: (line[cols.Title] ?? "").trim(),
      workoutType: (line[cols.WorkoutType] ?? "").trim(),
      description: (line[cols.WorkoutDescription] ?? "").trim(),
      plannedDurationHours: parseNumOrNull(line[cols.PlannedDuration] ?? ""),
      plannedDistanceM: parseNumOrNull(line[cols.PlannedDistanceInMeters] ?? ""),
      day: (line[cols.WorkoutDay] ?? "").trim(),
    });
  }
  return rows;
}

interface DedupedRow extends RawRow {
  dayMs: number;
}

function mergeAndDedupe(paths: string[]): { rows: DedupedRow[]; rawCount: number; droppedBadDate: number } {
  const seen = new Set<string>();
  const out: DedupedRow[] = [];
  let rawCount = 0;
  let droppedBadDate = 0;
  for (const p of paths) {
    const rows = loadCsvRows(p);
    rawCount += rows.length;
    for (const r of rows) {
      const key = `${r.day}::${r.workoutType}::${r.title}::${r.description}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const dayMs = Date.parse(`${r.day}T00:00:00Z`);
      if (!Number.isFinite(dayMs)) {
        droppedBadDate++;
        continue;
      }
      out.push({ ...r, dayMs });
    }
  }
  return { rows: out, rawCount, droppedBadDate };
}

/* ========================================================================== */
/* 2. Señales por sesión: día de semana, semana, volumen, calidad             */
/* ========================================================================== */

interface SessionRow {
  disc: DisciplineCode;
  day: string;
  dayMs: number;
  /** 0=lunes … 6=domingo. */
  dow: number;
  /** Fecha ISO del lunes de su semana. */
  weekKey: string;
  durationH: number | null;
  distanceM: number | null;
  hasDescription: boolean;
  /** Zona máxima detectada (texto ∪ parser), 1-8, o null si ninguna. */
  maxZoneRank: number | null;
  /** true si maxZoneRank ≥ QUALITY_MIN_ZONE_RANK. */
  isQuality: boolean;
}

/**
 * Zona máxima citada en el TEXTO de la prescripción: `Z4`, `PZ6` (potencia),
 * `Z3-Z6` (progresivo, captura ambas), `100PROGZ3` (pegado). Es la señal
 * primaria de calidad — cubre también el ~85% de filas que el parser degrada
 * a `partial` (medicion-historico.md §0) pero cuyo texto sí cita zonas.
 */
function maxZoneInText(desc: string): number | null {
  let best: number | null = null;
  const re = /z\s*([1-8])\b/gi;
  for (const m of desc.matchAll(re)) {
    const n = Number(m[1]);
    if (best === null || n > best) best = n;
  }
  return best;
}

function zoneRankOf(zone: string | null): number | null {
  if (!zone) return null;
  const m = /^z(\d+)$/i.exec(zone.trim());
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

function toSessionRows(rows: DedupedRow[]): { sessions: SessionRow[]; excludedTypes: Map<string, number> } {
  const sessions: SessionRow[] = [];
  const excludedTypes = new Map<string, number>();
  for (const r of rows) {
    const disc = WORKOUT_TYPE_TO_DISCIPLINE[r.workoutType];
    if (!disc) {
      const label = r.workoutType === "" ? "(vacío)" : r.workoutType;
      excludedTypes.set(label, (excludedTypes.get(label) ?? 0) + 1);
      continue;
    }
    const hasDescription = r.description.length > 0;
    const durationH = r.plannedDurationHours !== null && r.plannedDurationHours > 0 ? r.plannedDurationHours : null;
    const distanceM = r.plannedDistanceM !== null && r.plannedDistanceM > 0 ? r.plannedDistanceM : null;
    // Fila sin NINGUNA señal (ni texto ni volumen planificado): no es una
    // prescripción colocada — fuera del patrón semanal.
    if (!hasDescription && durationH === null && distanceM === null) continue;

    const dow = (new Date(r.dayMs).getUTCDay() + 6) % 7;
    const weekKey = new Date(r.dayMs - dow * DAY_MS).toISOString().slice(0, 10);

    let maxZoneRank: number | null = null;
    if (hasDescription) {
      maxZoneRank = maxZoneInText(r.description);
      // Respaldo: la estructura parseada puede inferir zona donde la regex no
      // ve nada (raro, pero gratis — reusa el parser real del repo).
      const parse = parseWorkoutDescription(r.description, disc);
      if (parse.structure) {
        const parsedRank = zoneRankOf(inferTargetZone(parse.structure));
        if (parsedRank !== null && (maxZoneRank === null || parsedRank > maxZoneRank)) maxZoneRank = parsedRank;
      }
    }

    sessions.push({
      disc,
      day: r.day,
      dayMs: r.dayMs,
      dow,
      weekKey,
      durationH,
      distanceM,
      hasDescription,
      maxZoneRank,
      isQuality: maxZoneRank !== null && maxZoneRank >= QUALITY_MIN_ZONE_RANK,
    });
  }
  return { sessions, excludedTypes };
}

/* ========================================================================== */
/* 3. Patrón LARGA — por semana, la sesión de mayor volumen de su disciplina  */
/* ========================================================================== */

type VolumeMetric = "duracion" | "distancia";

interface DayShare {
  day: string;
  weight: number;
  share: number;
}

interface LongPattern {
  metric: VolumeMetric;
  coverage: { withDuration: number; withDistance: number; total: number };
  /** Semanas con ≥MIN_SESSIONS_FOR_LONG sesiones con métrica (el patrón primario). */
  weeksMulti: number;
  /** Semanas con ≥1 sesión con métrica (variante, solo JSON). */
  weeksAll: number;
  tieWeeks: number;
  /** Empates de métrica primaria resueltos mirando la secundaria (p.ej. dos nados de 1h → gana el de más metros). */
  tiesResolvedBySecondary: number;
  topDays: DayShare[];
  topDaysAll: DayShare[];
  /** Sesiones que ganaron "larga" y además son de calidad (solape). */
  longAlsoQuality: number;
}

/**
 * La métrica de volumen se elige POR DISCIPLINA según cobertura real del CSV
 * (natación suele planificarse en metros; bici/carrera en horas). Se reporta
 * cuál se usó — sin conversión entre unidades (comparamos dentro de la misma
 * disciplina, no entre disciplinas).
 */
function pickVolumeMetric(sessions: SessionRow[]): { metric: VolumeMetric; withDuration: number; withDistance: number } {
  let withDuration = 0;
  let withDistance = 0;
  for (const s of sessions) {
    if (s.durationH !== null) withDuration++;
    if (s.distanceM !== null) withDistance++;
  }
  return { metric: withDistance > withDuration ? "distancia" : "duracion", withDuration, withDistance };
}

function topDaysOf(weights: number[]): DayShare[] {
  const total = weights.reduce((a, b) => a + b, 0);
  if (total === 0) return [];
  return weights
    .map((w, i) => ({ day: DAY_NAMES[i]!, weight: w, share: w / total }))
    .filter((d) => d.weight > 0)
    .sort((a, b) => b.weight - a.weight);
}

function computeLongPattern(sessions: SessionRow[]): LongPattern {
  const { metric, withDuration, withDistance } = pickVolumeMetric(sessions);
  const valueOf = (s: SessionRow): number | null => (metric === "duracion" ? s.durationH : s.distanceM);
  const secondaryOf = (s: SessionRow): number | null => (metric === "duracion" ? s.distanceM : s.durationH);

  const byWeek = new Map<string, SessionRow[]>();
  for (const s of sessions) {
    if (valueOf(s) === null) continue;
    const list = byWeek.get(s.weekKey) ?? [];
    list.push(s);
    byWeek.set(s.weekKey, list);
  }

  const dayWeights = new Array<number>(7).fill(0);
  const dayWeightsAll = new Array<number>(7).fill(0);
  let weeksMulti = 0;
  let weeksAll = 0;
  let tieWeeks = 0;
  let tiesResolvedBySecondary = 0;
  let longAlsoQuality = 0;

  for (const list of byWeek.values()) {
    const max = Math.max(...list.map((s) => valueOf(s)!));
    let winners = list.filter((s) => valueOf(s)! === max);
    let resolvedBySecondary = false;
    // Desempate por la métrica secundaria: dos nados de 1h → gana el de más
    // metros. Solo si TODOS los empatados la tienen (si no, seguiría siendo
    // arbitrario) y hay un máximo único.
    if (winners.length > 1 && winners.every((s) => secondaryOf(s) !== null)) {
      const max2 = Math.max(...winners.map((s) => secondaryOf(s)!));
      const winners2 = winners.filter((s) => secondaryOf(s)! === max2);
      if (winners2.length < winners.length) {
        winners = winners2;
        resolvedBySecondary = winners2.length === 1;
      }
    }
    const w = 1 / winners.length;
    weeksAll++;
    for (const s of winners) dayWeightsAll[s.dow] = (dayWeightsAll[s.dow] ?? 0) + w;
    if (list.length >= MIN_SESSIONS_FOR_LONG) {
      weeksMulti++;
      if (winners.length > 1) tieWeeks++;
      if (resolvedBySecondary) tiesResolvedBySecondary++;
      for (const s of winners) {
        dayWeights[s.dow] = (dayWeights[s.dow] ?? 0) + w;
        if (s.isQuality) longAlsoQuality++;
      }
    }
  }

  return {
    metric,
    coverage: { withDuration, withDistance, total: sessions.length },
    weeksMulti,
    weeksAll,
    tieWeeks,
    tiesResolvedBySecondary,
    topDays: topDaysOf(dayWeights),
    topDaysAll: topDaysOf(dayWeightsAll),
    longAlsoQuality,
  };
}

/* ========================================================================== */
/* 4. Patrón CALIDAD — sesiones con zona máxima ≥ Z4                          */
/* ========================================================================== */

interface QualityPattern {
  sessions: number;
  weeksWithQuality: number;
  /** Media de sesiones de calidad por semana CON calidad. */
  perWeekMean: number;
  topDays: DayShare[];
  /** % de semanas-con-calidad que tienen ≥1 calidad en el día modal ("si pre-relleno ese día, ¿cuántas semanas acierto?"). */
  modalWeekHitShare: number | null;
}

function computeQualityPattern(sessions: SessionRow[]): QualityPattern {
  const quality = sessions.filter((s) => s.isQuality);
  const dayCounts = new Array<number>(7).fill(0);
  const byWeek = new Map<string, SessionRow[]>();
  for (const s of quality) {
    dayCounts[s.dow] = (dayCounts[s.dow] ?? 0) + 1;
    const list = byWeek.get(s.weekKey) ?? [];
    list.push(s);
    byWeek.set(s.weekKey, list);
  }
  const topDays = topDaysOf(dayCounts);
  let modalWeekHitShare: number | null = null;
  if (topDays.length > 0 && byWeek.size > 0) {
    const modal = topDays[0]!.day;
    const modalIdx = DAY_NAMES.indexOf(modal as (typeof DAY_NAMES)[number]);
    let hit = 0;
    for (const list of byWeek.values()) if (list.some((s) => s.dow === modalIdx)) hit++;
    modalWeekHitShare = hit / byWeek.size;
  }
  return {
    sessions: quality.length,
    weeksWithQuality: byWeek.size,
    perWeekMean: byWeek.size > 0 ? quality.length / byWeek.size : 0,
    topDays,
    modalWeekHitShare,
  };
}

/* ========================================================================== */
/* 5. Ventanas + salida                                                       */
/* ========================================================================== */

interface WindowResult {
  label: string;
  fromDay: string;
  toDay: string;
  perDiscipline: Record<string, { long: LongPattern; quality: QualityPattern; sessions: number }>;
}

function computeWindow(label: string, sessions: SessionRow[]): WindowResult {
  const perDiscipline: WindowResult["perDiscipline"] = {};
  for (const disc of DISCIPLINES) {
    const discSessions = sessions.filter((s) => s.disc === disc);
    perDiscipline[disc] = {
      long: computeLongPattern(discSessions),
      quality: computeQualityPattern(discSessions),
      sessions: discSessions.length,
    };
  }
  const days = sessions.map((s) => s.day).sort();
  return { label, fromDay: days[0] ?? "n/d", toDay: days[days.length - 1] ?? "n/d", perDiscipline };
}

function fmtPct(x: number | null): string {
  return x === null ? "n/d" : `${(x * 100).toFixed(0)}%`;
}

function fmtTopDays(top: DayShare[], max = 3): string {
  if (top.length === 0) return "—";
  return top
    .slice(0, max)
    .map((d) => `${d.day} ${fmtPct(d.share)}`)
    .join(" · ");
}

function renderTable(headers: string[], rows: string[][]): string {
  const widths = headers.map((h, i) => Math.max(h.length, ...rows.map((r) => (r[i] ?? "").length)));
  const line = (cells: string[]) => cells.map((c, i) => c.padEnd(widths[i]!)).join("  ");
  const sep = widths.map((w) => "─".repeat(w)).join("──");
  return [line(headers), sep, ...rows.map(line)].join("\n");
}

function main(): void {
  const args = process.argv.slice(2);
  let jsonPath: string | null = null;
  const jsonIdx = args.indexOf("--json");
  if (jsonIdx !== -1) {
    jsonPath = args[jsonIdx + 1] ?? null;
    if (!jsonPath) throw new Error("--json requiere una ruta de salida");
    args.splice(jsonIdx, 2);
  }
  const csvPaths = args.length > 0 ? args : DEFAULT_CSV_PATHS;

  console.log("═══ SEMANA TIPO DEL ENTRENADOR — derivada del histórico TrainingPeaks ═══");
  console.log(`CSVs:\n${csvPaths.map((p) => `  - ${p}`).join("\n")}`);

  const { rows: deduped, rawCount, droppedBadDate } = mergeAndDedupe(csvPaths);
  const { sessions, excludedTypes } = toSessionRows(deduped);
  const withDesc = sessions.filter((s) => s.hasDescription).length;

  console.log(
    `\nFilas crudas: ${rawCount} → únicas: ${deduped.length} (${droppedBadDate} con fecha inválida)` +
      ` → sesiones Swim/Bike/Run con señal: ${sessions.length} (${withDesc} con prescripción escrita,` +
      ` ${sessions.length - withDesc} solo con duración/distancia planificada)`,
  );
  console.log(
    `Tipos excluidos (sin disciplina en el modelo): ${[...excludedTypes]
      .sort((a, b) => b[1] - a[1])
      .map(([t, n]) => `${t}=${n}`)
      .join(" · ")}`,
  );

  const maxDayMs = Math.max(...sessions.map((s) => s.dayMs));
  const cutoffMs = maxDayMs - LAST_12M_DAYS * DAY_MS;
  const windows = [
    computeWindow("total", sessions),
    computeWindow("últimos 12m", sessions.filter((s) => s.dayMs >= cutoffMs)),
  ];
  console.log(
    `Ventana total: ${windows[0]!.fromDay} → ${windows[0]!.toDay} · últimos 12m: ${windows[1]!.fromDay} → ${windows[1]!.toDay}`,
  );

  /* ── LARGA ── */
  console.log(
    `\n── LARGA — la sesión de mayor volumen planificado de su disciplina esa semana` +
      ` (patrón sobre semanas con ≥${MIN_SESSIONS_FOR_LONG} sesiones; empates repartidos 1/n) ──\n`,
  );
  const longRows: string[][] = [];
  for (const w of windows) {
    for (const disc of DISCIPLINES) {
      const d = w.perDiscipline[disc]!;
      const modal = d.long.topDays[0];
      longRows.push([
        w.label,
        disc,
        `${d.long.metric} (${d.long.metric === "duracion" ? d.long.coverage.withDuration : d.long.coverage.withDistance}/${d.long.coverage.total})`,
        modal ? modal.day : "—",
        modal ? fmtPct(modal.share) : "n/d",
        fmtTopDays(d.long.topDays),
        `${d.long.weeksMulti} (de ${d.long.weeksAll})`,
        String(d.long.tieWeeks),
      ]);
    }
  }
  console.log(
    renderTable(
      ["ventana", "disciplina", "métrica (cobertura)", "día modal", "conc.", "top días", "semanas ≥2 (tot.)", "empates"],
      longRows,
    ),
  );

  /* ── CALIDAD ── */
  console.log(
    `\n── CALIDAD — sesiones cuya zona máxima (texto ∪ parser) es ≥ Z${QUALITY_MIN_ZONE_RANK}` +
      ` (cada sesión cuenta 1; una semana puede tener varias) ──\n`,
  );
  const qualityRows: string[][] = [];
  for (const w of windows) {
    for (const disc of DISCIPLINES) {
      const d = w.perDiscipline[disc]!;
      const modal = d.quality.topDays[0];
      qualityRows.push([
        w.label,
        disc,
        modal ? modal.day : "—",
        modal ? fmtPct(modal.share) : "n/d",
        fmtPct(d.quality.modalWeekHitShare),
        fmtTopDays(d.quality.topDays),
        String(d.quality.sessions),
        String(d.quality.weeksWithQuality),
        d.quality.perWeekMean.toFixed(1),
      ]);
    }
  }
  console.log(
    renderTable(
      ["ventana", "disciplina", "día modal", "conc. ses.", "conc. sem.", "top días", "sesiones", "semanas", "ses/sem"],
      qualityRows,
    ),
  );

  /* ── Rarezas ── */
  console.log(`\n── Rarezas y solapes ──\n`);
  for (const w of windows) {
    for (const disc of DISCIPLINES) {
      const d = w.perDiscipline[disc]!;
      const notes: string[] = [];
      if (d.long.tiesResolvedBySecondary > 0)
        notes.push(`${d.long.tiesResolvedBySecondary} empates de ${d.long.metric} resueltos por la métrica secundaria`);
      if (d.long.tieWeeks > 0) notes.push(`${d.long.tieWeeks} semanas con empate exacto de volumen (repartidas 1/n)`);
      if (d.long.longAlsoQuality > 0)
        notes.push(`${d.long.longAlsoQuality} largas son TAMBIÉN de calidad (Z${QUALITY_MIN_ZONE_RANK}+ dentro del largo)`);
      const t = d.long.topDays;
      if (t.length >= 2 && t[1]!.share >= t[0]!.share * 0.8)
        notes.push(`larga bimodal: ${t[0]!.day} ${fmtPct(t[0]!.share)} vs ${t[1]!.day} ${fmtPct(t[1]!.share)}`);
      const q = d.quality.topDays;
      if (q.length >= 2 && q[1]!.share >= q[0]!.share * 0.8)
        notes.push(`calidad bimodal: ${q[0]!.day} ${fmtPct(q[0]!.share)} vs ${q[1]!.day} ${fmtPct(q[1]!.share)}`);
      if (notes.length > 0) console.log(`[${w.label}] ${disc}: ${notes.join(" · ")}`);
    }
  }

  /* ── JSON opcional ── */
  if (jsonPath) {
    const payload = {
      generatedAt: new Date().toISOString(),
      script: "scripts/derive-week-pattern.ts",
      params: { QUALITY_MIN_ZONE_RANK, MIN_SESSIONS_FOR_LONG, LAST_12M_DAYS },
      dataset: {
        rawRows: rawCount,
        uniqueRows: deduped.length,
        sessions: sessions.length,
        sessionsWithDescription: withDesc,
        excludedTypes: Object.fromEntries(excludedTypes),
        note: "Un único calendario TrainingPeaks (sin columna de atleta): las prescripciones del coach a su atleta.",
      },
      windows,
    };
    writeFileSync(jsonPath, JSON.stringify(payload, null, 2), "utf-8");
    console.log(`\nJSON escrito: ${jsonPath}`);
  }
  console.log("\n═════════════════════════════════════════════════════════════════════════");
}

try {
  main();
} catch (err) {
  console.error("\nError fatal:", err);
  process.exit(1);
}
