/**
 * Carga del roster del coach: filas de atletas con CTL/TSB y señales de riesgo,
 * recuentos (atletas, de prueba, periodizaciones) y opciones para selectores.
 *
 * Lo llaman `app/(app)/dashboard/page.tsx` y `lib/athletes/queries.ts`.
 */
import { etapaQueRige, zonaYLado, type AthleteInjuryRow } from "@/lib/athletes/injuries";
import { lesionesDeVariosAtletas } from "@/lib/athletes/lesiones/lesiones-para-adaptar-queries";
import { leerRecuperacionesPedidas, type RecuperacionPedida } from "@/lib/athletes/lesiones/recuperacion-queries";
import { leerCarrerasEfectivasDeVarios } from "@/lib/carreras/leer-carreras";
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { throwOnQueryError } from "@/lib/athletes/query-errors";
import { firmarFotosDeAtletas } from "@/lib/athletes/photo";
import { isMissingColumnError } from "@/lib/athletes/test-visibility";
import {
  arranqueDelPmc,
  cargaDiaria,
  ctlDeHoyDeLaSerie,
  pmcDesdeElArranque,
  type PmcPoint,
} from "@/lib/actividades/metrics";
import { leerCargaDeAtletas } from "@/lib/actividades/metrics-sql";
import {
  ultimaActividadPorAtleta,
} from "@/lib/actividades/leer";
import { resolveStartCtl } from "@/lib/periodization/coach-metrics";
import {
  type CoachGoalEvent,
  nextAEventForAthlete,
} from "@/lib/periodization/goal-events-queries";
import {
  computeAthleteRiskSignals,
  riskSignalsScore,
  RISK_SIGNALS_MAX_WEEKS,
  RISK_SIGNALS_WINDOW_DAYS,
  tieneRealSuficiente,
  type AthleteSignalContext,
  type PlannedSignalInput,
  type RiskSignal,
} from "@/lib/periodization/risk-signals";
import { leerFormasDePlanes } from "@/lib/periodization/forma-del-plan-queries";
import { formatDate, getISOWeekStart, parseDate, todayIso } from "@/lib/periodization/utils";
import { deporteEventoONull } from "@/lib/periodization/vocabulario-modalidad";

type SC = SupabaseClient<Database>;

/** Max roster size loaded in one shot. */
const ROSTER_CAP = 30;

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

/**
 * La fecha de la última actividad de cada atleta, de cualquier fuente
 * (intervals.icu o TrainingPeaks): `ultimaActividadPorAtleta`, lib/actividades/leer.ts.
 */
async function batchLastActivity(
  supabase: SC,
  athleteIds: string[],
): Promise<Map<string, string>> {
  return ultimaActividadPorAtleta(supabase, athleteIds);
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
  /**
   * El CTL de hoy si sostiene una proyección (`resolveStartCtl` con sus días
   * de carga), `null` si no: la compuerta del camino PREVISTO de las señales
   * (sin ancla no se lee la forma del plan). Antes era `athletes.current_ctl`,
   * que se quedó congelado el 29-ago.
   */
  ctlAncla: number | null;
  /** Chronological (oldest → newest) daily points within the fetch window. */
  daily: Array<{ tss: number; ctl: number; atl: number; tsb: number }>;
  /**
   * La serie global entera (desde el arranque único): la que la forma
   * prevista del plan reusa como ancla en vez de volver a leer la carga.
   */
  global: PmcPoint[];
}

/** El PMC del roster: por atleta, y el fallo de la lectura (un fallo NO es «sin datos»). */
interface PmcDelRoster {
  porAtleta: Map<string, AthletePmcSeries>;
  error: string | null;
}

/**
 * El PMC de todo el roster en un lote, con LA MISMA carga, EWMA y arranque que
 * la ficha, el motor y la app del atleta (`leerCargaDeAtletas` +
 * `cargaDiaria` + `pmcDesdeElArranque`, lib/carga): el CTL que pinta el
 * dashboard es el mismo número que el de la ficha. Antes este lote tenía su
 * propio cálculo (solo Strava, sin las correcciones del entrenador, otra
 * alpha y otro arranque).
 *
 * El CTL/TSB salen del final de la serie larga; a las señales de riesgo se les
 * entrega SOLO su ventana (`RISK_SIGNALS_WINDOW_DAYS`): es lo que
 * `sampleWeeklyFromDaily` muestrea y lo que cuenta `MIN_REAL_ACTIVITY_DAYS`.
 *
 * Si la lectura falla, el mapa sale vacío con su `error`: cada fila lleva
 * el chip «Carga sin leer» (no «sin riesgo») y el fallo queda en el log.
 */
async function batchPmc(
  supabase: SC,
  athleteIds: string[],
): Promise<PmcDelRoster> {
  const map = new Map<string, AthletePmcSeries>();
  const hoy = new Date().toISOString().slice(0, 10);
  const lote = await leerCargaDeAtletas(supabase, athleteIds, arranqueDelPmc(hoy));
  if (!lote) return { porAtleta: map, error: "No se pudo leer la carga de los atletas." };

  for (const [aid, leida] of lote) {
    const global = pmcDesdeElArranque(
      cargaDiaria(leida.actividades, leida.correcciones),
      hoy,
    );
    const deHoy = ctlDeHoyDeLaSerie(global);
    if (!deHoy || deHoy.diasConCarga === 0) continue;
    const last = global[global.length - 1]!;
    const ancla = resolveStartCtl(deHoy.ctl, { diasConCarga: deHoy.diasConCarga });
    map.set(aid, {
      tsb: last.tsb,
      ctl: last.ctl,
      ctlAncla: ancla.known ? ancla.ctl : null,
      daily: global.slice(-RISK_SIGNALS_WINDOW_DAYS).map((p) => ({
        tss: p.tss,
        ctl: p.ctl,
        atl: p.atl,
        tsb: p.tsb,
      })),
      global,
    });
  }

  return { porAtleta: map, error: null };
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

/** La forma prevista de un atleta para sus señales, o lo que no se pudo leer. */
interface FormaParaSenales {
  planned: PlannedSignalInput | null;
  lecturas: NonNullable<AthleteSignalContext["lecturasFallidas"]>;
}

/**
 * La forma PREVISTA del plan de cada atleta que la necesita para sus señales
 * de riesgo (`risk-signals.ts`, camino 2: historial real insuficiente y ancla
 * conocida): las semanas de su mapa de temporada (`leerFormasDePlanes`, el
 * mismo TSB que la Foto) hasta la de HOY, las últimas `RISK_SIGNALS_MAX_WEEKS`.
 *
 * UNA tanda para todos (`leerMapasDeAtletas`: cada tabla una vez, `.in(...)`
 * por trozos), con el PMC que `batchPmc` ya calculó (`pmcPorAtleta`: no se
 * vuelve a leer la carga) y lo puesto solo en esas seis semanas. Antes era una
 * lectura del mapa ENTERA por atleta en un `Promise.all` sin tope: ~22
 * consultas × atleta.
 *
 * Si la lectura falla, el atleta lleva su chip «Forma sin leer» (y el log),
 * nunca la ausencia de señales; si sale a medias, «Forma a medias».
 */
async function formaPrevistaDeQuienLaNecesita(
  supabase: SC,
  athleteIds: string[],
  hoy: string,
  pmc: ReadonlyMap<string, AthletePmcSeries>,
): Promise<Map<string, FormaParaSenales>> {
  const out = new Map<string, FormaParaSenales>();
  if (athleteIds.length === 0) return out;
  const lunesDeHoy = formatDate(getISOWeekStart(parseDate(hoy)));
  const formas = await leerFormasDePlanes(
    supabase,
    athleteIds.map((athleteId) => ({ athleteId })),
    {
      hoy,
      pmcPorAtleta: new Map(athleteIds.map((id) => [id, pmc.get(id) ?? null] as const)),
      ventanaDeLoPuesto: "semanasHastaHoy",
    },
  );
  for (const id of athleteIds) {
    const forma = formas.get(id);
    if (!forma || forma.estado === "error") {
      const mensaje = forma?.estado === "error" ? forma.mensaje : "Error de lectura";
      console.error(`[roster.formaPrevista] atleta ${id}: ${mensaje}`);
      out.set(id, { planned: null, lecturas: [{ que: "forma", mensaje }] });
      continue;
    }
    const lecturas: FormaParaSenales["lecturas"] = [];
    if (forma.formaDeHoy.estado === "error") lecturas.push({ que: "forma", mensaje: forma.formaDeHoy.mensaje });
    if (forma.avisos.length > 0) lecturas.push({ que: "forma_parcial", mensaje: forma.avisos.join(" · ") });
    if (lecturas.length > 0) console.error(`[roster.formaPrevista] atleta ${id}: ${lecturas.map((l) => l.mensaje).join(" · ")}`);
    if (forma.estado !== "ok") {
      out.set(id, { planned: null, lecturas });
      continue;
    }
    const semanas = forma.mapa.semanas
      .filter((w) => w.inicio <= lunesDeHoy && w.ctl != null && w.atl != null && w.tsb != null)
      .slice(-RISK_SIGNALS_MAX_WEEKS)
      .map((w) => ({ ctl: w.ctl!, atl: w.atl!, tsb: w.tsb!, tss: w.tss_forma }));
    out.set(id, { planned: { semanas }, lecturas });
  }
  return out;
}

/** One query: future goal events for all athletes. */
async function batchGoalEvents(
  supabase: SC,
  athleteIds: string[],
  todayStr: string,
): Promise<Map<string, CoachGoalEvent[]>> {
  // Las carreras que CUENTAN para cada uno (las de su grupo ∪ las suyas,
  // lib/carreras/): el «próximo A» de la lista es el mismo que lee el motor.
  const { porAtleta, error } = await leerCarrerasEfectivasDeVarios(
    supabase,
    athleteIds,
    "id, athlete_id, periodization_id, event_date, name, priority, sport, distance, notes, created_by, created_at, updated_at, target_ctl, tsb_target_race_day",
    { desde: todayStr },
  );

  const map = new Map<string, CoachGoalEvent[]>();
  if (error) return map;
  const data = [...porAtleta].flatMap(([athleteId, filas]) =>
    // La del grupo llega con athlete_id null: se le pone el del atleta al que cuenta.
    [...filas]
      .sort((a, b) => String((a as { event_date?: string }).event_date).localeCompare(String((b as { event_date?: string }).event_date)))
      .map((f) => ({ ...f, athlete_id: athleteId })),
  );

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
      sport: deporteEventoONull(row.sport),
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
};

const ROSTER_SELECT_BASE =
  "id, first_name, last_name, photo_path, is_active";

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
/** La lesión que rige HOY con la etapa más restrictiva (aguda > controlada > vuelta), para las señales. */
function lesionEnCurso(lesiones: readonly AthleteInjuryRow[], hoy: string): { zona: string; etapa: "aguda" | "controlada" | "vuelta" } | null {
  const orden = { aguda: 0, controlada: 1, vuelta: 2 } as const;
  let mejor: { zona: string; etapa: "aguda" | "controlada" | "vuelta" } | null = null;
  for (const l of lesiones) {
    if (l.status === "historica") continue;
    const st = etapaQueRige(l, { fecha: hoy, hoy });
    if (!st || st.etapa === "alta") continue;
    if (!mejor || orden[st.etapa] < orden[mejor.etapa]) mejor = { zona: zonaYLado(l), etapa: st.etapa };
  }
  return mejor;
}

/** Su «Me he recuperado» sin contestar más antiguo, con la zona de la lesión (chip «Dice recuperado»). */
function recuperacionPedidaDe(
  pedidas: readonly RecuperacionPedida[],
  lesiones: readonly AthleteInjuryRow[],
): { zona: string; desde: string } | null {
  const primera = [...pedidas].sort((x, y) => x.pedidaEn.localeCompare(y.pedidaEn))[0];
  if (!primera) return null;
  const l = lesiones.find((x) => x.id === primera.injuryId);
  return { zona: l ? zonaYLado(l) : "una lesión", desde: primera.pedidaEn.slice(0, 10) };
}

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
 * Ids of the `is_test` athletes the coach can SEE (RLS acota: los suyos y, con
 * clubes, los del club) — the set every other listing filters against
 * (`hideTestAthletes`, `lib/athletes/test-visibility.ts`).
 *
 * Sin filtro `coach_id` a propósito (21-dic-2026): con los clubes la RLS deja
 * ver atletas de otros entrenadores del club, y filtrar por `coach_id` dejaba
 * fuera a sus atletas de prueba — salían en Atletas › Temporada con el
 * interruptor apagado. Sobrar ids aquí solo oculta de más lo que es de prueba.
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
export async function fetchTestAthleteIds(supabase: SC): Promise<Set<string>> {
  return (await fetchTestAthleteIdsResult(supabase)).ids;
}

/**
 * Como `fetchTestAthleteIds`, pero diciendo si la lectura FALLÓ (`readError`):
 * un conjunto vacío por un fallo no es «no hay atletas de prueba», y quien
 * pinta una pantalla lo avisa (la tabla del equipo de /athletes). La columna
 * `is_test` aún sin migrar (42703) no es un fallo: no hay atletas de prueba.
 */
export async function fetchTestAthleteIdsResult(
  supabase: SC,
): Promise<{ ids: Set<string>; readError: boolean }> {
  const { data, error } = await supabase.from("athletes").select("id").eq("is_test", true);

  if (error || !data) {
    if (error && isMissingColumnError(error)) return { ids: new Set(), readError: false };
    console.error("[fetchTestAthleteIds]", error);
    return { ids: new Set(), readError: true };
  }
  return { ids: new Set((data as Array<{ id: string }>).map((r) => r.id)), readError: false };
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

  // RLS already scopes `periodizations` to the current coach. Un plan de
  // GRUPO (`athlete_id` null, migración 20261013200100) no es un plan de
  // atleta: no cuenta aquí (la rama con `athletes!inner` ya lo excluye).
  const countAll = () =>
    supabase
      .from("periodizations")
      .select("id", { count: "exact", head: true })
      .not("athlete_id", "is", null);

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
    pmcDelRoster,
    goalEventsMap,
    thresholdFreshnessMap,
    lesionesLeidas,
    fotos,
    recuperaciones,
  ] = await Promise.all([
    batchLastActivity(supabase, athleteIds),
    batchCompliance(supabase, athleteIds, monIso, sunIso, today),
    batchPmc(supabase, athleteIds),
    batchGoalEvents(supabase, athleteIds, today),
    batchThresholdFreshness(supabase, athleteIds),
    lesionesDeVariosAtletas(supabase, athleteIds),
    firmarFotosDeAtletas(supabase, athletes.map((a) => a.photo_path)),
    leerRecuperacionesPedidas(supabase, athleteIds),
  ]);

  // La forma prevista, solo para quien cae en el camino «previsto» de las
  // señales: sin historial real suficiente pero con ancla (`ctlAncla`).
  const pmcMap = pmcDelRoster.porAtleta;
  const necesitanPrevista = athleteIds.filter((id) => {
    const pmc = pmcMap.get(id);
    return pmc != null && pmc.ctlAncla != null && !tieneRealSuficiente({ daily: pmc.daily });
  });
  const formaPrevistaMap = await formaPrevistaDeQuienLaNecesita(supabase, necesitanPrevista, today, pmcMap);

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

    const avatar_url = a.photo_path ? (fotos.get(a.photo_path) ?? null) : null;

    // Señales de riesgo (review-2-backlog.md #2): real cuando hay suficiente
    // historial, y si no la forma PREVISTA de su plan (la de la Foto y el
    // mapa) con etiqueta clara — nunca ambos mezclados sin decir cuál es
    // cuál. Ver GOTCHA real-vs-planeado documentado en `risk-signals.ts`.
    const riskSignals = computeAthleteRiskSignals({
      real: pmc ? { daily: pmc.daily } : null,
      planned: formaPrevistaMap.get(a.id)?.planned ?? null,
      // Lo que no se pudo leer es un chip, no la ausencia de chips.
      lecturasFallidas: [
        ...(pmcDelRoster.error ? [{ que: "carga" as const, mensaje: pmcDelRoster.error }] : []),
        ...(formaPrevistaMap.get(a.id)?.lecturas ?? []),
      ],
      daysSinceSync,
      latestThresholdUpdateAt: thresholdFreshnessMap.get(a.id) ?? null,
      lesion: lesionEnCurso(lesionesLeidas.ok ? (lesionesLeidas.porAtleta.get(a.id) ?? []) : [], today),
      recuperacionPedida: recuperacionPedidaDe(
        recuperaciones.ok ? recuperaciones.data.filter((r) => r.athleteId === a.id) : [],
        lesionesLeidas.ok ? (lesionesLeidas.porAtleta.get(a.id) ?? []) : [],
      ),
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
