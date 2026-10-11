/**
 * Carga del roster del coach: filas de atletas con CTL/TSB y señales de riesgo,
 * recuentos (atletas, de prueba, periodizaciones) y opciones para selectores.
 *
 * Lo llaman `app/(app)/dashboard/page.tsx` y `lib/athletes/queries.ts`.
 */
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { throwOnQueryError } from "@/lib/athletes/query-errors";
import { isMissingColumnError } from "@/lib/athletes/test-visibility";
import { computePMC, CTL_WARMUP_DAYS } from "@/lib/strava/metrics";
import {
  type CoachGoalEvent,
  nextAEventForAthlete,
} from "@/lib/periodization/goal-events-queries";
import {
  computeAthleteRiskSignals,
  riskSignalsScore,
  RISK_SIGNALS_MAX_WEEKS,
  RISK_SIGNALS_WINDOW_DAYS,
  type RiskSignal,
} from "@/lib/periodization/risk-signals";
import { todayIso } from "@/lib/periodization/utils";

type SC = SupabaseClient<Database>;

/** Max roster size loaded in one shot. */
const ROSTER_CAP = 30;

/**
 * Historia que se pide para el PMC del roster.
 *
 * ── ERAN DOS VENTANAS EN UNA, Y NO PODÍAN SERLO (2026-08-30) ────────────────
 * Esto valía `RISK_SIGNALS_WINDOW_DAYS` (42 d), y con ello se hacían DOS cosas
 * que necesitan cosas distintas:
 *
 *   · **Las señales de riesgo** miden ACWR y rampa sobre 4 semanas crónicas +
 *     1 aguda. 42 d es su ventana CORRECTA y sigue siéndolo: pedir más
 *     cambiaría a qué atletas se les dispara el camino "real"
 *     (`MIN_REAL_ACTIVITY_DAYS` cuenta días con carga en lo que se le pase).
 *   · **El CTL/TSB de la ficha** no tiene ventana. El 42 del CTL es su *tau*,
 *     no su ventana; recortarlo por la izquierda no contesta otra pregunta,
 *     contesta la misma peor. Con 42 d el roster enseñaba **7,0** de un atleta
 *     cuyo CTL vale **19,9** — un 65% de menos. Ver `CTL_WARMUP_DAYS`.
 *
 * Ahora se pide una sola vez la historia LARGA (`CTL_WARMUP_DAYS`), el CTL/TSB
 * sale del final de esa serie ya caliente, y a las señales de riesgo se les
 * sigue entregando **sólo sus 42 días** — los de siempre, pero con el CTL ya
 * convergido dentro, así que su rampa deja de medir el calentamiento de la
 * EWMA y pasa a medir al atleta. Sigue siendo UNA consulta por lote.
 */
const PMC_DAYS = CTL_WARMUP_DAYS;

export interface AthleteRosterRow {
  id: string;
  name: string;
  avatar_url: string | null;
  is_active: boolean;
  lastActivityAt: string | null;
  daysSinceSync: number | null;
  complianceWeek: number | null; // 0-100 percent
  missedThisWeek: number;
  tsbNow: number | null;
  ctlNow: number | null;
  nextAEvent: { name: string; date: string; weeksUntil: number } | null;
  /** Chips de aviso ("escaneo del lunes", review-2-backlog.md #2) — ya
   * ordenados por prioridad (más urgente primero). Ver `risk-signals.ts`. */
  riskSignals: RiskSignal[];
  /** `riskSignalsScore(riskSignals)` — clave de orden por defecto del roster. */
  riskScore: number;
}

/** Returns ISO date for Monday of the current week (UTC). */
function weekStartIso(): string {
  const now = new Date();
  const day = now.getUTCDay(); // 0=Sun..6=Sat
  const daysToMon = day === 0 ? -6 : 1 - day;
  const mon = new Date(now);
  mon.setUTCDate(now.getUTCDate() + daysToMon);
  return mon.toISOString().slice(0, 10);
}

/** Returns ISO date for Sunday of the current week (UTC). */
function weekEndIso(): string {
  const mon = weekStartIso();
  const [y, m, d] = mon.split("-").map(Number);
  const sun = new Date(Date.UTC(y, m - 1, d + 6));
  return sun.toISOString().slice(0, 10);
}

function weeksUntil(eventDateIso: string, todayIsoStr: string): number {
  const [ey, em, ed] = eventDateIso.split("-").map(Number);
  const [ty, tm, td] = todayIsoStr.split("-").map(Number);
  const eventMs = Date.UTC(ey, em - 1, ed);
  const todayMs = Date.UTC(ty, tm - 1, td);
  return Math.max(0, Math.round((eventMs - todayMs) / (7 * 86400000)));
}

/* ---------- Batch helpers (1 query each, for ALL athletes) ---------- */

/** One query: latest activity date per athlete. */
async function batchLastActivity(
  supabase: SC,
  athleteIds: string[],
): Promise<Map<string, string>> {
  const { data, error } = await supabase
    .from("strava_activities")
    .select("athlete_id, start_date_local")
    .in("athlete_id", athleteIds)
    .order("start_date_local", { ascending: false });

  const map = new Map<string, string>();
  if (error || !data) return map;

  for (const row of data as { athlete_id: string; start_date_local: string }[]) {
    // Rows are ordered desc; first seen per athlete is the latest.
    if (!map.has(row.athlete_id)) {
      map.set(row.athlete_id, row.start_date_local);
    }
  }
  return map;
}

interface ComplianceResult {
  complianceWeek: number | null;
  missedThisWeek: number;
}

/** One query: weekly compliance for all athletes.
 *
 * IMPORTANT: PostgREST's `.in()` filter on a deeply-nested relation path
 * (e.g. "microcycles.mesocycles.periodizations.athlete_id") generates broken
 * SQL that references a non-existent `coach_id` column — causing a production
 * error: `column "coach_id" does not exist`.
 *
 * Fix: split into two lightweight queries:
 *   Q-A) `periodizations` filtered by athlete_id IN → collect microcycle IDs
 *   Q-B) `workout_assignments` filtered by microcycle_id IN + date range
 * Each query is a direct `.in()` on a top-level column — no nested path magic.
 */
async function batchCompliance(
  supabase: SC,
  athleteIds: string[],
  monIso: string,
  sunIso: string,
  todayIsoStr: string,
): Promise<Map<string, ComplianceResult>> {
  const map = new Map<string, ComplianceResult>();

  // Q-A: get all microcycle IDs (+ their parent athlete_id) for these athletes
  const { data: periodData, error: periodError } = await supabase
    .from("periodizations")
    .select(
      "athlete_id, mesocycles ( microcycles ( id ) )",
    )
    .in("athlete_id", athleteIds);

  if (periodError || !periodData) return map;

  // Build microcycle_id → athlete_id index
  const microToAthlete = new Map<string, string>();
  for (const p of periodData as unknown as Array<{
    athlete_id: string;
    mesocycles: Array<{ microcycles: Array<{ id: string }> }>;
  }>) {
    for (const meso of p.mesocycles ?? []) {
      for (const micro of meso.microcycles ?? []) {
        microToAthlete.set(micro.id, p.athlete_id);
      }
    }
  }

  const microcycleIds = Array.from(microToAthlete.keys());
  if (microcycleIds.length === 0) return map;

  // Q-B: workout_assignments for those microcycles in this week's window
  const { data, error } = await supabase
    .from("workout_assignments")
    .select("id, microcycle_id, scheduled_date, status")
    .in("microcycle_id", microcycleIds)
    .gte("scheduled_date", monIso)
    .lte("scheduled_date", sunIso);

  if (error || !data) return map;

  // Group by athlete_id using our index
  const byAthlete = new Map<
    string,
    Array<{ status: string; scheduled_date: string }>
  >();

  for (const row of data as Array<{
    id: string;
    microcycle_id: string;
    scheduled_date: string;
    status: string;
  }>) {
    const aid = microToAthlete.get(row.microcycle_id);
    if (!aid) continue;
    let arr = byAthlete.get(aid);
    if (!arr) {
      arr = [];
      byAthlete.set(aid, arr);
    }
    arr.push({ status: row.status, scheduled_date: row.scheduled_date });
  }

  for (const [aid, assignments] of byAthlete) {
    let completed = 0;
    let missed = 0;
    for (const a of assignments) {
      if (a.status === "completed") {
        completed++;
      } else if (a.status === "planned" && a.scheduled_date < todayIsoStr) {
        missed++;
      }
    }
    const total = assignments.length;
    map.set(aid, {
      complianceWeek: Math.round((completed / total) * 100),
      missedThisWeek: missed,
    });
  }
  return map;
}

/** Per-athlete PMC result: the "now" snapshot (pre-existing) plus the full
 * daily series within the fetched window (new — feeds the real-data path of
 * `computeAthleteRiskSignals`, `lib/periodization/risk-signals.ts`). */
interface AthletePmcSeries {
  tsb: number;
  ctl: number;
  /** Chronological (oldest → newest) daily points within the fetch window. */
  daily: Array<{ tss: number; ctl: number; atl: number; tsb: number }>;
}

/** Página de PostgREST. El tope duro del servidor es 1.000 filas. */
const PAGINA_POSTGREST = 1000;

/**
 * One query: TSS data for PMC computation for all athletes.
 *
 * ── PAGINADO, Y NO POR ADORNO (2026-08-30) ──────────────────────────────────
 * PostgREST corta en 1.000 filas y **no avisa**: devuelve `error: null` y una
 * página corta. Con la ventana vieja (42 d) el corte no llegaba a saltar —hoy
 * el proyecto tiene 87 actividades en total, medido— pero la ventana ahora es
 * `CTL_WARMUP_DAYS` (180 d) y esto lee `strava_activities` de HASTA 30 atletas
 * a la vez: 30 × ~150 actividades semestrales pasa de mil sin despeinarse. Y
 * el corte no daría un error, daría CTLs bajos para los atletas que caen al
 * final del orden — o sea, exactamente el defecto que este cambio viene a
 * arreglar, reaparecido por otra puerta.
 *
 * `.limit()` NO levanta el tope; `.range()` sí. Se contrasta con el `count`
 * exacto para que una lectura incompleta se vea en los logs en vez de pasar
 * por buena.
 */
async function batchPmc(
  supabase: SC,
  athleteIds: string[],
  days: number,
): Promise<Map<string, AthletePmcSeries>> {
  const since = new Date();
  since.setUTCDate(since.getUTCDate() - days);
  const sinceIso = since.toISOString();

  type FilaTss = {
    athlete_id: string;
    start_date_local: string;
    tss: number | null;
  };

  const map = new Map<string, AthletePmcSeries>();
  const filas: FilaTss[] = [];
  let desde = 0;
  let totalEsperado: number | null = null;

  for (;;) {
    const { data, error, count } = await supabase
      .from("strava_activities")
      .select("athlete_id, start_date_local, tss", { count: "exact" })
      .in("athlete_id", athleteIds)
      .gte("start_date_local", sinceIso)
      .order("start_date_local", { ascending: true })
      .range(desde, desde + PAGINA_POSTGREST - 1);

    if (error) {
      console.error("[roster-queries.batchPmc]", error);
      return map;
    }
    // Sólo se guarda si el servidor devolvió recuento de verdad: `null`/ausente
    // significa "no lo sé", y compararlo contra cero fabricaría una alarma.
    if (totalEsperado == null && typeof count === "number") totalEsperado = count;
    filas.push(...((data ?? []) as FilaTss[]));
    if (!data || data.length < PAGINA_POSTGREST) break;
    desde += PAGINA_POSTGREST;
  }

  if (totalEsperado != null && filas.length !== totalEsperado) {
    console.error(
      `[roster-queries.batchPmc] lectura incompleta: ${filas.length} de ${totalEsperado} filas`,
    );
  }

  // Group TSS rows by athlete
  const byAthlete = new Map<string, Array<{ date: string; tss: number }>>();
  for (const row of filas) {
    if (row.tss == null) continue;
    let arr = byAthlete.get(row.athlete_id);
    if (!arr) {
      arr = [];
      byAthlete.set(row.athlete_id, arr);
    }
    arr.push({ date: row.start_date_local.slice(0, 10), tss: Number(row.tss) });
  }

  // Compute PMC per athlete using the same pure function as before
  const todayStr = new Date().toISOString().slice(0, 10);
  for (const [aid, series] of byAthlete) {
    // Ensure an anchor point at today so EWMA reaches the current date
    const hasToday = series.some((s) => s.date === todayStr);
    if (!hasToday) series.push({ date: todayStr, tss: 0 });

    // Deduplicate by date (sum TSS per date) before passing to computePMC
    const dateMap = new Map<string, number>();
    for (const s of series) {
      dateMap.set(s.date, (dateMap.get(s.date) ?? 0) + s.tss);
    }
    const deduped = Array.from(dateMap.entries())
      .map(([date, tss]) => ({ date, tss }))
      .sort((a, b) => a.date.localeCompare(b.date));

    const pmc = computePMC(deduped, days);
    if (pmc.length > 0) {
      const last = pmc[pmc.length - 1];
      // El CTL/TSB salen del final de la serie LARGA (ya convergida). La serie
      // que se entrega a las señales de riesgo se recorta a SU ventana: 42 d es
      // lo que `sampleWeeklyFromDaily` muestrea y lo que cuenta
      // `MIN_REAL_ACTIVITY_DAYS` — pasarle 180 movería ese umbral y cambiaría
      // a qué atletas se les dispara el camino "real". Lo que sí cambia, y a
      // mejor, es que dentro de esos 42 días el CTL ya viene caliente: la rampa
      // deja de medir el arranque en cero de la EWMA.
      const ventanaRiesgo = pmc.slice(-RISK_SIGNALS_WINDOW_DAYS);
      map.set(aid, {
        tsb: last.tsb,
        ctl: last.ctl,
        daily: ventanaRiesgo.map((p) => ({
          tss: p.tss,
          ctl: p.ctl,
          atl: p.atl,
          tsb: p.tsb,
        })),
      });
    }
  }

  return map;
}

/**
 * One query: most recent `athlete_thresholds.updated_at` per athlete, across
 * ALL their disciplines — feeds the "umbral antiguo" risk signal
 * (`risk-signals.ts`, `THRESHOLD_STALE_DAYS`). Mirrors the same table
 * `getAthleteZones` (`lib/athletes/zones-queries.ts`) reads one-athlete-at-a-
 * time; here it's batched for the whole roster in a single round-trip.
 * Deliberately ignores the level-vs-athlete threshold cascade (zones-queries'
 * job) — an athlete who never set a manual threshold has nothing to go
 * "stale" (same criterion `athlete-thresholds-card.tsx` already uses: only
 * warns when `updatedAt != null`).
 */
async function batchThresholdFreshness(
  supabase: SC,
  athleteIds: string[],
): Promise<Map<string, string>> {
  const { data, error } = await supabase
    .from("athlete_thresholds")
    .select("athlete_id, updated_at")
    .in("athlete_id", athleteIds);

  const map = new Map<string, string>();
  if (error || !data) return map;

  for (const row of data as { athlete_id: string; updated_at: string }[]) {
    const current = map.get(row.athlete_id);
    if (!current || row.updated_at > current) {
      map.set(row.athlete_id, row.updated_at);
    }
  }
  return map;
}

/**
 * One query: PLANNED weekly load fallback for the real-vs-planned risk
 * signals (`risk-signals.ts`) — `microcycles.target_tss` (the plain,
 * already-seeded "planned TSS row of the foto", `seed-target-tss-core.ts`),
 * ordered by `week_start`, only weeks already started (`week_start <=`
 * today), last `RISK_SIGNALS_MAX_WEEKS` per athlete.
 *
 * Same join shape as `batchCompliance`'s Q-A (periodizations → mesocycles →
 * microcycles) — kept as a SEPARATE query on purpose: `batchCompliance` has a
 * documented PostgREST gotcha and is already tested; not worth risking it to
 * save one round-trip. Flattens ALL of the athlete's periodizations (no
 * "active periodization" concept exists in this file today) — same
 * simplification `batchCompliance` already makes.
 *
 * Deliberately does NOT resolve the ECO-based planned load
 * (`microcycle_zone_targets` + `microcycle_plan_volume`, what the Foto tab
 * shows when `target_tss` is null) — that requires the same multi-join cost
 * as `fetch-foto-core.ts` and isn't cheap to batch across the whole roster.
 * Athletes whose active periodization relies purely on ECO (target_tss null)
 * simply get no planned fallback — reported as a dependency, not invented.
 */
async function batchPlannedWeeklyTss(
  supabase: SC,
  athleteIds: string[],
  todayIsoStr: string,
): Promise<Map<string, Array<number | null>>> {
  const { data, error } = await supabase
    .from("periodizations")
    .select("athlete_id, mesocycles ( microcycles ( week_start, target_tss ) )")
    .in("athlete_id", athleteIds);

  const map = new Map<string, Array<number | null>>();
  if (error || !data) return map;

  const byAthlete = new Map<
    string,
    Array<{ week_start: string; target_tss: number | null }>
  >();
  for (const p of data as unknown as Array<{
    athlete_id: string;
    mesocycles: Array<{
      microcycles: Array<{ week_start: string; target_tss: number | null }>;
    }>;
  }>) {
    let arr = byAthlete.get(p.athlete_id);
    if (!arr) {
      arr = [];
      byAthlete.set(p.athlete_id, arr);
    }
    for (const meso of p.mesocycles ?? []) {
      for (const micro of meso.microcycles ?? []) {
        if (micro.week_start <= todayIsoStr) arr.push(micro);
      }
    }
  }

  for (const [aid, weeks] of byAthlete) {
    const sorted = weeks
      .sort((a, b) => a.week_start.localeCompare(b.week_start))
      .slice(-RISK_SIGNALS_MAX_WEEKS)
      .map((w) => w.target_tss);
    map.set(aid, sorted);
  }
  return map;
}

/** One query: future goal events for all athletes. */
async function batchGoalEvents(
  supabase: SC,
  athleteIds: string[],
  todayStr: string,
): Promise<Map<string, CoachGoalEvent[]>> {
  const { data, error } = await supabase
    .from("athlete_goal_events")
    .select(
      "id, athlete_id, periodization_id, event_date, name, priority, sport, distance, notes, created_by, created_at, updated_at, target_ctl, tsb_target_race_day",
    )
    .in("athlete_id", athleteIds)
    .gte("event_date", todayStr)
    .order("event_date", { ascending: true });

  const map = new Map<string, CoachGoalEvent[]>();
  if (error || !data) return map;

  const VALID_DISTANCES = new Set<string>([
    "sprint", "olympic", "70.3", "ironman",
    "half_marathon", "marathon", "5k", "10k", "ultra", "custom",
  ]);

  for (const row of data as Array<{
    id: string;
    athlete_id: string;
    periodization_id: string | null;
    event_date: string;
    name: string;
    priority: string;
    sport: string | null;
    distance: string | null;
    notes: string | null;
    created_by: string | null;
    created_at: string;
    updated_at: string;
    target_ctl: number | null;
    tsb_target_race_day: number | null;
  }>) {
    let arr = map.get(row.athlete_id);
    if (!arr) {
      arr = [];
      map.set(row.athlete_id, arr);
    }
    arr.push({
      id: row.id,
      athlete_id: row.athlete_id,
      periodization_id: row.periodization_id ?? null,
      event_date: row.event_date,
      name: row.name,
      priority:
        row.priority === "A" || row.priority === "B" || row.priority === "C"
          ? row.priority
          : "C",
      sport: coerceSport(row.sport),
      distance: (row.distance && VALID_DISTANCES.has(row.distance)
        ? row.distance
        : null) as import("@/lib/periodization/goal-events-queries").GoalDistance | null,
      notes: row.notes,
      created_by: row.created_by,
      created_at: row.created_at,
      updated_at: row.updated_at,
      target_ctl: row.target_ctl ?? null,
      tsb_target_race_day: row.tsb_target_race_day ?? 20,
    });
  }
  return map;
}

function coerceSport(
  s: string | null,
): "triathlon" | "run" | "bike" | "swim" | "duathlon" | "other" | null {
  if (!s) return null;
  return s === "triathlon" ||
    s === "run" ||
    s === "bike" ||
    s === "swim" ||
    s === "duathlon" ||
    s === "other"
    ? (s as "triathlon" | "run" | "bike" | "swim" | "duathlon" | "other")
    : null;
}

/* ---------- Test-athlete visibility (F1, review-interactiva-entrenador.md) ---------- */

export interface RosterVisibilityOptions {
  /** false (default) = hide `is_test` athletes — the eval battery's scenario athletes. */
  includeTest?: boolean;
}

type RawAthleteBase = {
  id: string;
  first_name: string;
  last_name: string;
  photo_path: string | null;
  is_active: boolean;
  /** Ancla para proyectar TSB/rampa/ACWR PLANEADOS cuando no hay suficiente
   * real (`risk-signals.ts`) — mismo campo que usa la Foto. Ya existe en el
   * esquema (no requiere migración), así que se añade a este select ya
   * existente sin coste de query extra. */
  current_ctl: number | null;
};

const ROSTER_SELECT_BASE =
  "id, first_name, last_name, photo_path, is_active, current_ctl";

/**
 * Un error GENUINO (57014, conexión…) en cualquiera de las queries de este
 * módulo listadas más abajo se PROPAGA como excepción — nunca se convierte en
 * `[]`/`0`. Antes de esto, un timeout en `fetchAthletesRaw` vaciaba el roster
 * del dashboard exactamente igual que un coach sin atletas, y `0` en los
 * contadores (`countCoachAthletes`/`countCoachPeriodizations`) mentía en la
 * cabecera y en el saludo. `[]`/`0` quedan reservados a "columna `is_test`
 * ausente" (`isMissingColumnError`, degradación conocida y esperada) o a un
 * cero CONFIRMADO. El dashboard (`app/(app)/dashboard/page.tsx`) atrapa esta
 * excepción POR SECCIÓN (Suspense independiente para saludo/roster/
 * biblioteca) para no tirar toda la página por un widget. Ver
 * audit/errores-tragados-como-vacio (engram, proyecto entrenos-online).
 *
 * La función vive en `lib/athletes/query-errors.ts` — era una COPIA literal de
 * la de `lib/athletes/queries.ts`, y las dos escupían `[…]:  (código ?)`
 * cuando PostgREST no devolvía cuerpo. El porqué de ese vacío, y qué dice
 * ahora el mensaje, están documentados allí.
 */

/**
 * One query: active athletes for a coach, honoring the `is_test` visibility
 * toggle — DEFENSIVE against the column not existing yet (see
 * `isMissingColumnError`). On fallback, the roster is served unfiltered
 * (pre-deploy behavior is unchanged: no `is_test` column means nothing CAN be
 * hidden yet). A GENUINE error throws — see `throwOnQueryError` above.
 */
async function fetchAthletesRaw(
  supabase: SC,
  coachId: string,
  includeTest: boolean,
): Promise<RawAthleteBase[]> {
  // `is_test` is only ever used as a filter below, never returned to the
  // caller — no need to include it in the select list either way.
  let query = supabase
    .from("athletes")
    .select(ROSTER_SELECT_BASE)
    .eq("coach_id", coachId)
    .eq("is_active", true)
    .order("first_name", { ascending: true })
    .limit(ROSTER_CAP);

  if (!includeTest) {
    query = query.eq("is_test", false);
  }

  let { data, error, status } = await query;

  if (error && isMissingColumnError(error)) {
    console.warn(
      "[fetchAthletesRaw] columna athletes.is_test no existe todavía (migración sin aplicar) — sirviendo roster sin filtrar",
    );
    ({ data, error, status } = await supabase
      .from("athletes")
      .select(ROSTER_SELECT_BASE)
      .eq("coach_id", coachId)
      .eq("is_active", true)
      .order("first_name", { ascending: true })
      .limit(ROSTER_CAP));
  }

  throwOnQueryError("fetchAthletesRaw", error, { tabla: "athletes", status });
  return (data ?? []) as RawAthleteBase[];
}

/**
 * Count of a coach's active athletes, honoring the same `is_test` visibility
 * toggle as `fetchCoachRoster` (and the same defensive fallback). Used for
 * the dashboard's athlete counters (greeting, KPI card) so they stay
 * consistent with what the roster table actually shows.
 */
export async function countCoachAthletes(
  supabase: SC,
  coachId: string,
  options: RosterVisibilityOptions = {},
): Promise<number> {
  const includeTest = options.includeTest ?? false;

  let query = supabase
    .from("athletes")
    .select("id", { count: "exact", head: true })
    .eq("coach_id", coachId)
    .eq("is_active", true);
  if (!includeTest) query = query.eq("is_test", false);

  let { count, error, status } = await query;

  if (error && isMissingColumnError(error)) {
    ({ count, error, status } = await supabase
      .from("athletes")
      .select("id", { count: "exact", head: true })
      .eq("coach_id", coachId)
      .eq("is_active", true));
  }

  throwOnQueryError("countCoachAthletes", error, { tabla: "athletes", status });
  return count ?? 0;
}

/**
 * How many of a coach's active athletes are flagged `is_test` (hidden by
 * default). Drives whether the roster shows the "Mostrar atletas de prueba"
 * toggle at all — no point offering it when there's nothing to reveal.
 * Defensive: returns 0 (not an error) when the column doesn't exist yet,
 * which is the correct answer pre-deploy (nothing is flagged, because
 * nothing CAN be flagged). A GENUINE error (not missing-column) throws — see
 * `throwOnQueryError`.
 */
export async function countTestAthletes(
  supabase: SC,
  coachId: string,
): Promise<number> {
  const { count, error, status } = await supabase
    .from("athletes")
    .select("id", { count: "exact", head: true })
    .eq("coach_id", coachId)
    .eq("is_active", true)
    .eq("is_test", true);

  if (error && isMissingColumnError(error)) return 0;
  throwOnQueryError("countTestAthletes", error, { tabla: "athletes", status });
  return count ?? 0;
}

/**
 * Ids of a coach's `is_test` athletes — the set every other listing filters
 * against (`hideTestAthletes`, `lib/athletes/test-visibility.ts`).
 *
 * Exists because not every list can push the filter down to its own query:
 * periodizations, session assignments and the "nueva periodización" selector
 * are fetched by helpers that don't (and shouldn't) know about `is_test`.
 * One id-only query per request is cheap, and it keeps the visibility rule in
 * a single place instead of scattering `.eq("is_test", false)` everywhere.
 *
 * Deliberately does NOT filter `is_active`: an inactive test athlete can still
 * own periodizations, and `/athletes?active=0` lists inactive athletes too.
 * Defensive: an empty set when the column doesn't exist yet (pre-deploy),
 * which degrades every caller to "nothing is hidden".
 */
export async function fetchTestAthleteIds(
  supabase: SC,
  coachId: string,
): Promise<Set<string>> {
  const { data, error } = await supabase
    .from("athletes")
    .select("id")
    .eq("coach_id", coachId)
    .eq("is_test", true);

  if (error || !data) {
    if (error && !isMissingColumnError(error)) {
      console.error("[fetchTestAthleteIds]", error);
    }
    return new Set();
  }
  return new Set((data as Array<{ id: string }>).map((r) => r.id));
}

/**
 * Count of the coach's periodizations, honoring the same `is_test` visibility
 * toggle as the athlete counters — so the dashboard can't claim "16
 * periodizaciones" while showing a single athlete.
 *
 * Uses an inner-join filter on the owning athlete (`athletes!inner`) instead of
 * a `NOT IN (…13 uuids…)`, so the number is computed by Postgres in one
 * `head` request. Same defensive fallback as its siblings.
 */
export async function countCoachPeriodizations(
  supabase: SC,
  options: RosterVisibilityOptions = {},
): Promise<number> {
  const includeTest = options.includeTest ?? false;

  // RLS already scopes `periodizations` to the current coach.
  const countAll = () =>
    supabase.from("periodizations").select("id", { count: "exact", head: true });

  let { count, error, status } = includeTest
    ? await countAll()
    : await supabase
        .from("periodizations")
        .select("id, athletes!inner(is_test)", { count: "exact", head: true })
        .eq("athletes.is_test", false);

  if (error && isMissingColumnError(error)) {
    ({ count, error, status } = await countAll());
  }

  throwOnQueryError("countCoachPeriodizations", error, {
    tabla: "periodizations",
    status,
  });
  return count ?? 0;
}

/* ---------- Lightweight roster (id + nombre) ---------- */

/** Un atleta reducido a lo justo para nombrarlo y referenciarlo por id. */
export interface AthleteOption {
  id: string;
  name: string;
}

/**
 * Roster LIGERO: id + nombre, una sola query, sin PMC ni señales de riesgo.
 *
 * Para superficies que solo necesitan saber QUÉ atletas tiene el coach —
 * p.ej. el chat general (`/chat`), que se lo pasa al copiloto para que
 * pregunte a cuál se refiere en vez de razonar sin atleta, y la bandeja de
 * mensajes (`/mensajes`). Misma visibilidad (`is_test`, activos, tope
 * `ROSTER_CAP`) que `fetchCoachRoster`.
 *
 * A DIFERENCIA de `fetchCoachRoster` (que ahora deja propagar un error
 * genuino de `fetchAthletesRaw` — ver `throwOnQueryError` — para que el
 * dashboard lo pinte como aviso), esta función ATRAPA esa excepción y
 * degrada a `[]` a propósito: sus llamadoras (`/chat`, la bandeja de
 * `/mensajes`) usan el roster como un insumo SECUNDARIO — "a qué atleta se
 * refiere", "de quién es esta conversación" — no como el contenido principal
 * de una pantalla dedicada a listar atletas, y quedan fuera del alcance de
 * este arreglo (ver audit/errores-tragados-como-vacio, engram, proyecto
 * entrenos-online). Un fallo aquí no debe convertir el chat o la bandeja en
 * una pantalla de error.
 */
export async function fetchCoachAthleteOptions(
  supabase: SC,
  coachId: string,
  options: RosterVisibilityOptions = {},
): Promise<AthleteOption[]> {
  const includeTest = options.includeTest ?? false;
  let athletes: RawAthleteBase[];
  try {
    athletes = await fetchAthletesRaw(supabase, coachId, includeTest);
  } catch (err) {
    console.error("[fetchCoachAthleteOptions]", err);
    return [];
  }
  return athletes.map((a) => ({
    id: a.id,
    name: `${a.first_name ?? ""} ${a.last_name ?? ""}`.trim() || "Sin nombre",
  }));
}

/* ---------- Main roster fetch (6 queries total instead of 6×N) ---------- */

export async function fetchCoachRoster(
  supabase: SC,
  coachId: string,
  options: RosterVisibilityOptions = {},
): Promise<AthleteRosterRow[]> {
  const includeTest = options.includeTest ?? false;
  const athletes = await fetchAthletesRaw(supabase, coachId, includeTest);
  if (athletes.length === 0) return [];

  const athleteIds = athletes.map((a) => a.id);
  const today = todayIso();
  const monIso = weekStartIso();
  const sunIso = weekEndIso();

  // 6 parallel batch queries instead of 6×N sequential queries
  const [
    lastActivityMap,
    complianceMap,
    pmcMap,
    goalEventsMap,
    thresholdFreshnessMap,
    plannedWeeklyTssMap,
  ] = await Promise.all([
    batchLastActivity(supabase, athleteIds),
    batchCompliance(supabase, athleteIds, monIso, sunIso, today),
    batchPmc(supabase, athleteIds, PMC_DAYS),
    batchGoalEvents(supabase, athleteIds, today),
    batchThresholdFreshness(supabase, athleteIds),
    batchPlannedWeeklyTss(supabase, athleteIds, today),
  ]);

  return athletes.map((a): AthleteRosterRow => {
    const lastActivityAt = lastActivityMap.get(a.id) ?? null;
    const compliance = complianceMap.get(a.id) ?? {
      complianceWeek: null,
      missedThisWeek: 0,
    };
    const pmc = pmcMap.get(a.id) ?? null;
    const goalEvents = goalEventsMap.get(a.id) ?? [];
    const nextA = nextAEventForAthlete(goalEvents, today);

    let daysSinceSync: number | null = null;
    if (lastActivityAt) {
      const lastMs = new Date(lastActivityAt).getTime();
      daysSinceSync = Math.floor((Date.now() - lastMs) / 86400000);
    }

    let avatar_url: string | null = null;
    if (a.photo_path) {
      const { data: urlData } = supabase.storage
        .from("athlete-photos")
        .getPublicUrl(a.photo_path);
      avatar_url = urlData?.publicUrl ?? null;
    }

    // Señales de riesgo (review-2-backlog.md #2): real cuando hay suficiente
    // historial de Strava, planeado (target_tss + current_ctl) con etiqueta
    // clara si no — nunca ambos mezclados sin decir cuál es cuál. Ver GOTCHA
    // real-vs-planeado documentado en `risk-signals.ts`.
    const riskSignals = computeAthleteRiskSignals({
      real: pmc ? { daily: pmc.daily } : null,
      planned: {
        weeklyTargetTss: plannedWeeklyTssMap.get(a.id) ?? [],
        currentCtl: a.current_ctl,
      },
      daysSinceSync,
      latestThresholdUpdateAt: thresholdFreshnessMap.get(a.id) ?? null,
    });

    return {
      id: a.id,
      name: `${a.first_name} ${a.last_name}`,
      avatar_url,
      is_active: a.is_active,
      lastActivityAt,
      daysSinceSync,
      complianceWeek: compliance.complianceWeek,
      missedThisWeek: compliance.missedThisWeek,
      tsbNow: pmc?.tsb ?? null,
      ctlNow: pmc?.ctl ?? null,
      nextAEvent: nextA
        ? {
            name: nextA.name,
            date: nextA.event_date,
            weeksUntil: weeksUntil(nextA.event_date, today),
          }
        : null,
      riskSignals,
      riskScore: riskSignalsScore(riskSignals),
    };
  });
}
