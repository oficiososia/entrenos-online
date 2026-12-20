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

/**
 * Parse a `YYYY-MM-DD` string into a UTC-noon Date.
 *
 * ESTRICTO desde la cirugía de duplicación 2026-08-21: una cadena que no
 * empiece por `YYYY-MM-DD` LANZA en vez de producir un `Invalid Date` que
 * `formatDate` convertía en "NaN-NaN-NaN" y acababa PERSISTIDO en el plan sin
 * que nadie lo viera — el error real que motivó unificar los 3 `addDays`
 * privados del dominio sobre este parser. Todo lo que HOY parsea a una fecha
 * válida sigue entrando igual:
 *
 *  · componentes sin cero a la izquierda ("2026-1-5");
 *  · un sufijo de hora ("2026-01-05T10:00:00Z" o "2026-01-05 10:00") — se
 *    ignora, como siempre hizo el parseInt;
 *  · desbordes de calendario ("2026-02-31" → 3 de marzo): `Date.UTC` los
 *    normaliza en silencio, comportamiento preservado a propósito (las fechas
 *    reales vienen de columnas `date` de Postgres o de inputs validados por
 *    zod y no pueden desbordar).
 */
export function parseDate(value: string): Date {
  if (!/^\d{4}-\d{1,2}-\d{1,2}([T ].*)?$/.test(value)) {
    throw new Error(`parseDate: fecha ISO inválida: ${JSON.stringify(value)} (se espera "YYYY-MM-DD")`);
  }
  const [y, m, d] = value.split("-").map((n) => Number.parseInt(n, 10));
  // `setUTCFullYear` y no `Date.UTC(y, …)`: éste lee los años 0-99 como
  // 1900-1999, y «0026-09-14» volvía como 1926 (la ida y vuelta con
  // `formatDate` no cerraba).
  const fecha = new Date(Date.UTC(2000, 0, 1, 12));
  fecha.setUTCFullYear(y, m - 1, d);
  return fecha;
}

/**
 * Format a Date to `YYYY-MM-DD` (UTC). El año va SIEMPRE con cuatro cifras:
 * sin relleno, un año 26 salía «26-09-14», que `parseDate` rechaza (lanzaba
 * dentro de la página de análisis con unas «Fechas» de un año absurdo).
 */
export function formatDate(date: Date): string {
  const y = String(date.getUTCFullYear()).padStart(4, "0");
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

/**
 * Desplaza una fecha ISO `YYYY-MM-DD` n días (n puede ser negativo) y devuelve
 * otra ISO. EL helper de desplazamiento a nivel cadena del dominio: vivía en
 * mesocycle-structure.ts (que lo reexporta por compatibilidad) y sustituye a
 * las 3 copias privadas de `addDays(iso, n)` que había en build-default-macro,
 * assign-strength-sessions y assign-catalog-workouts — cada una parseando por
 * su cuenta con `split("-")` y sin ninguna atada a las demás. Hereda de
 * `parseDate` el convenio estricto: fecha malformada → throw, nunca
 * "NaN-NaN-NaN" propagado al plan.
 */
export function shiftIso(iso: string, days: number): string {
  return formatDate(addDays(parseDate(iso), days));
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

/*
 * ELIMINADO: `splitIntoMesocycles` (bloques rígidos de 4 semanas ciclando
 * base→base→específico→pico→descarga→transición→loop).
 *
 * Era el fallback de la propuesta de estructura cuando no había metodología
 * seleccionada, y generaba planes sin sentido de entrenamiento: un SEGUNDO PICO
 * inventado sin carrera que lo justificase, ocho semanas seguidas de
 * descarga+transición en plena preparación, y el plan terminando en "pico" el
 * día de la carrera (sin taper). La estructura por defecto la construye ahora
 * `buildAnchoredDefaultMacro` (build-default-macro.ts): anclada al evento,
 * pico único y taper por tier.
 */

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

/**
 * El mes corto, con su año en dos cifras si se pide: "oct" o "oct 26". EL
 * nombre de mes de las tablas: la fila de un mes de la tabla de volúmenes y la
 * cabecera de meses del mapa y de la tabla del equipo
 * (`components/periodization/desplazamiento-por-semanas.tsx`, que lo pinta en
 * mayúsculas con CSS).
 */
export function formatShortMonth(iso: string, conAno = true): string {
  const d = parseDate(iso);
  const mes = SHORT_MONTHS[d.getUTCMonth()]!;
  return conAno ? `${mes} ${String(d.getUTCFullYear() % 100).padStart(2, "0")}` : mes;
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

/**
 * «Hoy» en Europe/Madrid (`YYYY-MM-DD`), sea cual sea la zona del servidor
 * (Vercel corre en UTC: entre las 00:00 y la 01:00/02:00 de Madrid
 * `todayIso()` aún dice ayer). Para las escrituras que deciden qué es pasado
 * (las acciones de la Temporada). `ahora` solo para las pruebas.
 */
export function hoyEnMadrid(ahora: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(ahora);
}

/** Spanish day-of-week initial (L M X J V S D). */
export function dayInitial(date: Date): string {
  const initials = ["D", "L", "M", "X", "J", "V", "S"];
  return initials[date.getUTCDay()];
}

/**
 * Día de la semana ISO (1=lunes..7=domingo) — mismo convenio que
 * `athletes.available_days`, `periodization_day_preferences.day_of_week` y
 * `session-scheduler.ts` (ver sus jsdoc: "1=lunes .. 7=domingo"). `getUTCDay()`
 * da 0=domingo..6=sábado; esto solo traduce el 0 de domingo a 7 y deja el
 * resto tal cual.
 */
export function isoDayOfWeek(date: Date): number {
  const day = date.getUTCDay();
  return day === 0 ? 7 : day;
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
 * cross-repo deliberado (mismo patrón documentado en lib/actividades/zones.ts),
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
