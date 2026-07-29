/**
 * plan-list-rows.ts — modelo de vista de la TABLA de `/periodization`
 * ("el vistazo del lunes por la mañana").
 *
 * PURO a propósito: no toca Supabase ni lee el reloj. Recibe las filas de plan
 * (`fetchPeriodizationsByCoach`), los eventos A del entrenador
 * (`fetchCoachAGoalEvents`) y el `todayIso`, y devuelve los grupos por atleta
 * ya listos para pintar. Así las tres decisiones con criterio de entrenador
 * —qué carrera A es la de ESTE plan, cuántas semanas quedan, en qué estado
 * está— se testean sin base de datos (`plan-list-rows.test.ts`).
 *
 * Vive en `lib/` (no en el componente) por la regla de `AGENTS.md`: `app/` y
 * `components/` no llevan lógica de dominio.
 */

import { formatLongDate, formatShortDate, parseDate, weeksBetween } from "./utils";

/* -------------------------------------------------------------------------- */
/* Entradas                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Forma mínima de un `athlete_goal_events` de prioridad A que necesita esta
 * vista. Estructural: un `CoachGoalEvent` completo encaja sin conversión.
 */
export interface PlanListAEvent {
  id: string;
  athlete_id: string;
  /** Enlace explícito plan↔carrera, cuando existe (`createPeriodization`). */
  periodization_id: string | null;
  event_date: string;
  name: string;
}

/**
 * Forma mínima de una fila de plan. `PeriodizationListRow`
 * (lib/periodization/queries.ts) encaja estructuralmente — no se importa para
 * no arrastrar `server-only` a un módulo puro.
 */
export interface PlanListSourceRow {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  athlete: { id: string; first_name: string; last_name: string };
  current_phase: { name: string; color_hex: string } | null;
  weekly_hours_target: number | null;
}

/* -------------------------------------------------------------------------- */
/* Salidas                                                                     */
/* -------------------------------------------------------------------------- */

/** `upcoming` = aún no arranca · `active` = hoy cae dentro · `finished` = pasó. */
export type PlanStatus = "upcoming" | "active" | "finished";

export interface PlanListRow {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  phase: { name: string; colorHex: string } | null;
  /** Semanas ISO que abarca la ventana del plan (inclusive). */
  totalWeeks: number;
  /** Carrera A de ESTE plan (ver `selectPlanAEvent`), o `null`. */
  aEvent: { id: string; name: string; date: string } | null;
  /**
   * Semanas de hoy al evento A. `null` si no hay evento A o si ya pasó — un
   * "-3 sem" no le dice nada al entrenador y ensucia la columna.
   */
  weeksToEvent: number | null;
  status: PlanStatus;
  /** 0-100. Solo tiene sentido con `status === "active"`. */
  progressPct: number;
  /** Horas/semana objetivo vigentes (mesociclo actual → atleta). */
  weeklyHoursTarget: number | null;
}

export interface PlanListGroup {
  athlete: { id: string; first_name: string; last_name: string };
  rows: PlanListRow[];
}

/* -------------------------------------------------------------------------- */
/* Selección del evento A                                                      */
/* -------------------------------------------------------------------------- */

/**
 * ¿Cuál de las carreras A del atleta es la de ESTE plan?
 *
 *   1. La enlazada explícitamente (`periodization_id === plan.id`). La escribe
 *      `createPeriodization` y es la señal más fuerte que hay.
 *   2. Si no hay enlace: la carrera A cuya fecha cae DENTRO de la ventana del
 *      plan, desempatando por cercanía al final (ahí ancla el taper —
 *      `build-default-macro.ts`).
 *   3. Si ninguna cae dentro: `null`.
 *
 * El paso 3 es deliberado y es la diferencia con `selectPlanTargetEvent`
 * (resolve-target-event.ts), que SÍ cae a `events[0]` porque necesita una banda
 * de distancia sí o sí para sembrar el plan. Aquí no: enseñar en la columna
 * "Evento A" un Ironman de dentro de dos años que no tiene nada que ver con
 * este plan es peor que enseñar un guion.
 *
 * Pura y determinista (no consulta el reloj) — la ventana del plan es la única
 * señal.
 */
export function selectPlanAEvent<T extends PlanListAEvent>(
  events: readonly T[],
  plan: { id: string; athleteId: string; startDate: string; endDate: string },
): T | null {
  const mine = events.filter((e) => e.athlete_id === plan.athleteId);
  if (mine.length === 0) return null;

  const linked = mine.find((e) => e.periodization_id === plan.id);
  if (linked) return linked;

  const endMs = parseDate(plan.endDate).getTime();
  const inWindow = mine
    .filter((e) => e.event_date >= plan.startDate && e.event_date <= plan.endDate)
    .sort(
      (a, b) =>
        Math.abs(parseDate(a.event_date).getTime() - endMs) -
        Math.abs(parseDate(b.event_date).getTime() - endMs),
    );

  return inWindow[0] ?? null;
}

/* -------------------------------------------------------------------------- */
/* Construcción de filas                                                       */
/* -------------------------------------------------------------------------- */

const MS_PER_WEEK = 7 * 86_400_000;

/**
 * Semanas de `todayIso` a `eventDateIso`. MISMA convención (`Math.round`) que
 * `weeksUntil` en lib/athletes/roster-queries.ts, que alimenta la columna
 * "Próximo A" del roster del dashboard: es la misma carrera vista desde dos
 * pantallas y no puede decir "6 sem" en una y "7 sem" en la otra.
 */
function weeksUntil(eventDateIso: string, todayIso: string): number {
  const eventMs = parseDate(eventDateIso).getTime();
  const todayMs = parseDate(todayIso).getTime();
  return Math.max(0, Math.round((eventMs - todayMs) / MS_PER_WEEK));
}

export function buildPlanListRow(
  source: PlanListSourceRow,
  aEvent: PlanListAEvent | null,
  todayIso: string,
): PlanListRow {
  const startMs = parseDate(source.start_date).getTime();
  const endMs = parseDate(source.end_date).getTime();
  const todayMs = parseDate(todayIso).getTime();

  // `Math.max(1, …)` evita dividir por cero en un plan de un solo día.
  const span = Math.max(1, endMs - startMs);
  const progressPct = Math.max(
    0,
    Math.min(100, Math.round(((todayMs - startMs) / span) * 100)),
  );

  const status: PlanStatus =
    todayIso < source.start_date
      ? "upcoming"
      : todayIso > source.end_date
        ? "finished"
        : "active";

  return {
    id: source.id,
    name: source.name,
    startDate: source.start_date,
    endDate: source.end_date,
    phase: source.current_phase
      ? {
          name: source.current_phase.name,
          colorHex: source.current_phase.color_hex,
        }
      : null,
    totalWeeks: weeksBetween(
      parseDate(source.start_date),
      parseDate(source.end_date),
    ),
    aEvent: aEvent
      ? { id: aEvent.id, name: aEvent.name, date: aEvent.event_date }
      : null,
    weeksToEvent:
      aEvent && aEvent.event_date >= todayIso
        ? weeksUntil(aEvent.event_date, todayIso)
        : null,
    status,
    progressPct,
    weeklyHoursTarget: source.weekly_hours_target,
  };
}

/**
 * Agrupa por atleta (como la lista de tarjetas que sustituye) y ordena:
 * grupos por nombre del atleta, planes por fecha de inicio DESCENDENTE (el
 * plan vivo arriba — el orden que ya trae `fetchPeriodizationsByCoach`, que
 * aquí se hace explícito para no depender del orden de llegada).
 */
/* -------------------------------------------------------------------------- */
/* Formato de la ventana                                                       */
/* -------------------------------------------------------------------------- */

/** Año de una fecha `YYYY-MM-DD`, sin construir un Date. */
function yearOf(iso: string): string {
  return iso.slice(0, 4);
}

/**
 * Ventana del plan en formato corto y SIEMPRE inequívoco:
 *
 *   - misma temporada natural → `1 sep → 30 nov 2026` (el año, una sola vez)
 *   - a caballo entre dos años → `1 sep 2026 → 30 may 2027`
 *
 * Sin esto, un plan de septiembre a mayo se leía `1 sep → 30 may`: dos fechas
 * sin año en una columna que existe justamente para situar el plan en el
 * calendario. El año se repite solo cuando hace falta, para no engordar la
 * celda en el caso normal.
 */
export function formatPlanWindow(
  startDate: string,
  endDate: string,
): { start: string; end: string } {
  const sameYear = yearOf(startDate) === yearOf(endDate);
  return {
    start: sameYear ? formatShortDate(startDate) : formatLongDate(startDate),
    end: formatLongDate(endDate),
  };
}

export function buildPlanListGroups(
  sources: readonly PlanListSourceRow[],
  aEvents: readonly PlanListAEvent[],
  todayIso: string,
): PlanListGroup[] {
  const grouped = new Map<string, PlanListGroup>();

  for (const source of sources) {
    const aEvent = selectPlanAEvent(aEvents, {
      id: source.id,
      athleteId: source.athlete.id,
      startDate: source.start_date,
      endDate: source.end_date,
    });
    const row = buildPlanListRow(source, aEvent, todayIso);

    const existing = grouped.get(source.athlete.id);
    if (existing) {
      existing.rows.push(row);
    } else {
      grouped.set(source.athlete.id, { athlete: source.athlete, rows: [row] });
    }
  }

  const groups = Array.from(grouped.values());
  for (const g of groups) {
    g.rows.sort((a, b) => b.startDate.localeCompare(a.startDate));
  }
  return groups.sort((a, b) =>
    `${a.athlete.first_name} ${a.athlete.last_name}`.localeCompare(
      `${b.athlete.first_name} ${b.athlete.last_name}`,
      "es",
    ),
  );
}
