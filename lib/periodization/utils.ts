/**
 * Domain helpers for periodization timelines: ISO week math, date diffs,
 * default mesocycle splits.
 *
 * Conventions:
 *  - Dates are persisted as `YYYY-MM-DD` strings.
 *  - Weeks start on **Monday** (ISO-8601).
 *  - All Date objects are created in UTC noon to avoid DST off-by-ones when
 *    formatting back to `YYYY-MM-DD`.
 */

export type PhaseCode =
  | "base"
  | "especifico"
  | "pico"
  | "descarga"
  | "transicion";

export const PHASE_CODES: ReadonlyArray<PhaseCode> = [
  "base",
  "especifico",
  "pico",
  "descarga",
  "transicion",
];

/** Parse a `YYYY-MM-DD` string into a UTC-noon Date. */
export function parseDate(value: string): Date {
  const [y, m, d] = value.split("-").map((n) => Number.parseInt(n, 10));
  return new Date(Date.UTC(y, m - 1, d, 12));
}

/** Format a Date to `YYYY-MM-DD` (UTC). */
export function formatDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Add `n` days to a date (returns a new Date, original is untouched). */
export function addDays(date: Date, n: number): Date {
  const next = new Date(date.getTime());
  next.setUTCDate(next.getUTCDate() + n);
  return next;
}

/** Returns the Monday of the ISO week that contains `date`. */
export function getISOWeekStart(date: Date): Date {
  // 0 = Sunday, 1 = Monday, ... 6 = Saturday (UTC). We want Monday.
  const day = date.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day; // back to Monday
  return addDays(date, diff);
}

/** Inclusive day count between two dates (start..end). */
export function daysBetween(start: Date, end: Date): number {
  const MS_PER_DAY = 86_400_000;
  return Math.round((end.getTime() - start.getTime()) / MS_PER_DAY) + 1;
}

/** Number of full weeks (rounded up) spanning [start, end] inclusive. */
export function weeksBetween(start: Date, end: Date): number {
  return Math.max(1, Math.ceil(daysBetween(start, end) / 7));
}

/** Returns true iff `iso` (YYYY-MM-DD) falls within [start, end] inclusive. */
export function isDateInRange(iso: string, start: string, end: string): boolean {
  return iso >= start && iso <= end;
}

/**
 * Split a date range into mesocycle blocks of (default) 4 weeks each,
 * alternating canonical triathlon phases:
 *   base → base → especifico → pico → descarga → transicion → (loop)
 *
 * The last block is truncated to `end` if the range isn't a multiple of
 * `weeksPerBlock`.
 */
export function splitIntoMesocycles(
  start: Date,
  end: Date,
  weeksPerBlock = 4,
): Array<{ start: string; end: string; phase_code: PhaseCode }> {
  const sequence: PhaseCode[] = [
    "base",
    "base",
    "especifico",
    "pico",
    "descarga",
    "transicion",
  ];

  const blocks: Array<{ start: string; end: string; phase_code: PhaseCode }> =
    [];

  let cursor = start;
  let idx = 0;
  while (cursor <= end) {
    const blockEndCandidate = addDays(cursor, weeksPerBlock * 7 - 1);
    const blockEnd = blockEndCandidate > end ? end : blockEndCandidate;
    blocks.push({
      start: formatDate(cursor),
      end: formatDate(blockEnd),
      phase_code: sequence[idx % sequence.length],
    });
    cursor = addDays(blockEnd, 1);
    idx += 1;
  }
  return blocks;
}

/** Returns the list of week-start (Monday) dates that intersect [start, end]. */
export function enumerateWeekStarts(start: Date, end: Date): Date[] {
  const result: Date[] = [];
  let w = getISOWeekStart(start);
  while (w <= end) {
    result.push(w);
    w = addDays(w, 7);
  }
  return result;
}

/** Friendly Spanish short label (e.g., "24 may"). */
const SHORT_MONTHS = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
];

export function formatShortDate(iso: string): string {
  const d = parseDate(iso);
  return `${d.getUTCDate()} ${SHORT_MONTHS[d.getUTCMonth()]}`;
}

export function formatLongDate(iso: string): string {
  const d = parseDate(iso);
  return `${d.getUTCDate()} ${SHORT_MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** Returns today's date in `YYYY-MM-DD` (local timezone). */
export function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Spanish day-of-week initial (L M X J V S D). */
export function dayInitial(date: Date): string {
  const initials = ["D", "L", "M", "X", "J", "V", "S"];
  return initials[date.getUTCDay()];
}

/* -------------------------------------------------------------------------- */
/* Feedback del atleta (workout_assignments.athlete_rpe/athlete_feeling/      */
/* athlete_feedback) — ver lib/periodization/queries.ts:AssignmentRow para el */
/* porqué de las 3 columnas y la nota sobre "no hay fecha fiable".            */
/* -------------------------------------------------------------------------- */

/** Forma estructural mínima que necesitan estos helpers — evita importar
 * `AssignmentRow` de `./queries` (que arrastra `import "server-only"` y no
 * debe evaluarse desde componentes cliente). Cualquier objeto con estos 3
 * campos (p.ej. un `AssignmentRow` completo) encaja por tipado estructural. */
export interface AthleteFeedbackFields {
  athlete_feedback: string | null;
  athlete_rpe: number | null;
  athlete_feeling: string | null;
}

/** True si el atleta dejó CUALQUIER dato de feedback (RPE, sensación o nota
 * libre) en esta asignación. Usado para: el indicador discreto de la celda
 * del calendario (assignment-card.tsx), el contador de la semana
 * (microcycle-grid.tsx) y para decidir si el bloque "Feedback del atleta" del
 * sheet de detalle se pinta o se omite del todo (assignment-detail-sheet.tsx).
 * `!= null` (no truthy) para que `athlete_rpe === 0` (RPE mínimo, valor
 * legítimo) cuente como "hay feedback". */
export function hasAthleteFeedback(a: AthleteFeedbackFields): boolean {
  return a.athlete_rpe != null || !!a.athlete_feeling || !!a.athlete_feedback;
}

/**
 * Formatea el RPE como `"{n}/10"`. `null`/`undefined` → `null` (nada que
 * mostrar). La BD garantiza 0-10 (`workout_assignments_rpe_chk`, migración
 * `20260530193219_athlete_rpe_feeling.sql` del repo atleta), pero esta función
 * es defensiva: si algún día ese valor llegara fuera de rango (edición manual
 * en BD, constraint desactivada, etc.) se muestra el número TAL CUAL en vez de
 * silenciarlo o clamparlo — mejor que el coach vea un dato raro a que
 * desaparezca sin explicación.
 */
export function formatAthleteRpe(rpe: number | null | undefined): string | null {
  if (rpe == null || !Number.isFinite(rpe)) return null;
  return `${rpe}/10`;
}

/** Enum real de `athlete_feeling` (CHECK `workout_assignments_feeling_chk`). */
export type AthleteFeeling = "very_bad" | "bad" | "normal" | "good" | "very_good";

/** Mismos textos/emojis que `entrenos-atleta` usa en su propia UI
 * (components/agenda/_shared.tsx `FEELING_LABEL`/`FEELING_EMOJI`) — duplicado
 * cross-repo deliberado (mismo patrón documentado en lib/strava/zones.ts),
 * para que el coach vea exactamente el mismo vocabulario que eligió el
 * atleta al reportar. */
const FEELING_META: Record<AthleteFeeling, { emoji: string; label: string }> = {
  very_bad: { emoji: "😖", label: "Muy mal" },
  bad: { emoji: "😕", label: "Mal" },
  normal: { emoji: "😐", label: "Normal" },
  good: { emoji: "🙂", label: "Bien" },
  very_good: { emoji: "😄", label: "Muy bien" },
};

function isAthleteFeeling(value: string): value is AthleteFeeling {
  return Object.prototype.hasOwnProperty.call(FEELING_META, value);
}

/**
 * Resuelve `athlete_feeling` a `{ emoji, label }` en español. `null`/vacío →
 * `null`. Defensivo ante un valor inesperado (constraint de BD lo impide en
 * circunstancias normales): en vez de tragárselo en silencio, devuelve el
 * valor crudo como label con un emoji neutro — visible y depurable en vez de
 * invisible.
 */
export function formatAthleteFeeling(
  feeling: string | null | undefined,
): { emoji: string; label: string } | null {
  if (!feeling) return null;
  if (isAthleteFeeling(feeling)) return FEELING_META[feeling];
  return { emoji: "•", label: feeling };
}
