/**
 * plan-cockpit.ts — KPIs de DECISIÓN de la pestaña "Resumen" del plan.
 *
 * La pestaña mostraba cuatro cifras de vanidad (semana N/M, días restantes,
 * % completado, nombre de la fase): ninguna cambia lo que el entrenador hace a
 * continuación. Este módulo computa las cifras que SÍ mueven una decisión —
 * ¿cuántas horas tiene esta semana frente a lo que le toca?, ¿la carga sube o
 * baja respecto a la anterior?, ¿cuánto queda para el evento?— a partir de
 * datos que la página YA carga (la foto, los mesociclos y los eventos del
 * atleta). CERO queries nuevas: la pantalla arrastra historial de
 * `statement_timeout` (57014) con sus ~12 lecturas en paralelo, así que un
 * rediseño de la cabecera no puede permitirse ni una más.
 *
 * Puro y determinista (sin `Date.now()`: `today` entra por parámetro), para
 * poder probarlo sin montar la página.
 */

import { horasDelBloqueSobre, type HorasDelBloque } from "./horas-del-bloque";
import { addDays, formatDate, parseDate } from "./utils";

/**
 * Tolerancia de la desviación de horas antes de marcar la semana en ámbar.
 * [heuristica] ±10%: por debajo de eso la "desviación" es ruido de reparto
 * (redondeos de sesión y de día), no una decisión del plan.
 *
 * OJO, no lo confundas con el ±12% del motor: ese es el recorrido del dial
 * `volume_vs_intensity` sobre el presupuesto de horas
 * (seed-plan-volume-core.ts, y la misma familia en BASE/TAPER_HOURS_MULTIPLIER
 * de block-modes.ts). Son ejes distintos — cuánto MUEVE el coach el plan frente
 * a cuánta desviación se le SEÑALA — y por eso pueden no coincidir. Este
 * docblock decía que el 10% "es el margen con el que ya trabaja el motor";
 * no lo era.
 */
export const HOURS_TOLERANCE_PCT = 10;

/* -------------------------------------------------------------------------- */
/* Entradas — subconjuntos ESTRUCTURALES de lo que ya carga la página         */
/* -------------------------------------------------------------------------- */

/**
 * Semana de la foto, reducida a lo que necesita la cabina. Es un subconjunto
 * estructural de `PeriodizationFoto["weeks"][number]` (fetch-foto-core.ts): la
 * foto real encaja aquí sin adaptador, y el test puede construir semanas
 * mínimas sin fabricar una foto entera.
 */
export interface CockpitWeekInput {
  microcycle_id: string;
  week_number: number;
  week_start: string;
  mesocycle_id: string;
  eco_planned: number | null;
  target_tss: number | null;
  plan_volume_by_discipline: Record<string, { planned_duration_s: number | null }>;
  plan_volume_computed_by_discipline?: Record<string, { duration_s: number | null }>;
}

/** Evento objetivo del atleta, reducido (subconjunto de `CoachGoalEvent`). */
export interface CockpitEventInput {
  name: string;
  event_date: string;
  priority: string;
}

/* -------------------------------------------------------------------------- */
/* Salidas                                                                    */
/* -------------------------------------------------------------------------- */

/** Semana de referencia de la cabina + por qué se eligió. */
export interface CockpitWeekRef {
  index: number;
  weekNumber: number;
  weekStart: string;
  microcycleId: string;
  mesocycleId: string;
  /**
   * `current` = hoy cae dentro de la semana; `next` = el plan aún no ha
   * empezado y se muestra la primera semana por venir; `last` = el plan ya
   * terminó y se muestra la última. La UI lo dice en voz alta en vez de
   * hacer pasar una semana futura por "esta semana".
   */
  kind: "current" | "next" | "last";
}

export type HoursStatus = "ok" | "off" | "unknown";

export interface HoursKpi {
  /** Segundos planificados esa semana sumando todas las disciplinas. */
  seconds: number | null;
  /** Horas objetivo de esa semana (bloque si las declara, si no grupo o atleta). */
  targetHours: number | null;
  /** De dónde salen las horas objetivo, para no mentir sobre la referencia. */
  targetSource: "mesocycle" | "group" | "athlete" | null;
  /** Desviación relativa (%) respecto al objetivo. null si falta algún lado. */
  deviationPct: number | null;
  status: HoursStatus;
}

export type LoadUnit = "ECO" | "TSS";

export interface LoadKpi {
  value: number | null;
  unit: LoadUnit | null;
  prevValue: number | null;
  /**
   * Δ% respecto a la semana anterior. `null` cuando no hay semana previa, la
   * previa vale 0, o las dos semanas NO están en la misma moneda (una en ECO y
   * otra en TSS): comparar ECO con TSS daría un porcentaje sin significado.
   */
  deltaPct: number | null;
}

export interface EventKpi {
  name: string;
  eventDate: string;
  priority: string;
  /** Semanas (redondeo al alza) que faltan. Negativo si el evento ya pasó. */
  weeks: number;
  isPast: boolean;
  /** true si el evento es el vinculado a ESTA periodización. */
  isLinked: boolean;
}

export interface PlanCockpit {
  week: CockpitWeekRef | null;
  hours: HoursKpi;
  load: LoadKpi;
  event: EventKpi | null;
}

/* -------------------------------------------------------------------------- */
/* Piezas                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Segundos planificados de UNA semana, sumando disciplinas.
 *
 * Replica la MISMA precedencia que pinta la fila "PLAN … (h:mm)" de la foto
 * (`PlanVolumeCell`, periodization-foto.tsx): manda el valor guardado en
 * `microcycle_plan_volume` (sembrado o editado a mano por el coach) y, cuando
 * esa celda no tiene dato propio, se cae al fallback COMPUTADO — la misma
 * fuente que alimenta el ECO planeado. Si la cabina usara otra precedencia,
 * el KPI y la tabla que tiene tres clicks más abajo dirían cosas distintas.
 */
export function weekPlannedSeconds(
  week: CockpitWeekInput,
  disciplineCodes: readonly string[],
): { seconds: number; hasData: boolean } {
  let seconds = 0;
  let hasData = false;
  for (const code of disciplineCodes) {
    const stored = week.plan_volume_by_discipline[code]?.planned_duration_s ?? null;
    const computed = week.plan_volume_computed_by_discipline?.[code]?.duration_s ?? null;
    const value = stored ?? computed;
    if (value != null) {
      seconds += value;
      hasData = true;
    }
  }
  return { seconds, hasData };
}

/**
 * Carga PLANEADA de una semana en la moneda de la foto: ECO si existe, si no
 * el TSS objetivo. Es exactamente la precedencia de `weeklyLoads` en
 * fetch-foto-core.ts (la serie que alimenta PMC/rampa/ACWR), así que la cifra
 * de la cabina y la de la foto no pueden divergir. `null` si no hay ninguna.
 */
export function weekLoad(week: CockpitWeekInput): { value: number; unit: LoadUnit } | null {
  if (week.eco_planned != null) return { value: week.eco_planned, unit: "ECO" };
  if (week.target_tss != null) return { value: week.target_tss, unit: "TSS" };
  return null;
}

/**
 * Semana de referencia: la que contiene a `today`; si el plan aún no ha
 * empezado, la primera; si ya terminó, la última. `null` sin semanas.
 * Las semanas NO se asumen ordenadas: se resuelve por fecha.
 */
export function resolveCockpitWeek(
  weeks: readonly CockpitWeekInput[],
  today: string,
): CockpitWeekRef | null {
  if (weeks.length === 0) return null;

  const byDate = weeks
    .map((w, index) => ({ w, index }))
    .sort((a, b) => a.w.week_start.localeCompare(b.w.week_start));

  const ref = (entry: { w: CockpitWeekInput; index: number }, kind: CockpitWeekRef["kind"]) => ({
    index: entry.index,
    weekNumber: entry.w.week_number,
    weekStart: entry.w.week_start,
    microcycleId: entry.w.microcycle_id,
    mesocycleId: entry.w.mesocycle_id,
    kind,
  });

  const current = byDate.find((entry) => {
    const end = formatDate(addDays(parseDate(entry.w.week_start), 6));
    return entry.w.week_start <= today && today <= end;
  });
  if (current) return ref(current, "current");

  const next = byDate.find((entry) => entry.w.week_start > today);
  if (next) return ref(next, "next");

  return ref(byDate[byDate.length - 1]!, "last");
}

/** Desviación de horas planificadas vs objetivo, con su semáforo (±10%). */
export function computeHoursKpi(
  seconds: number | null,
  targetHours: number | null,
  targetSource: HoursKpi["targetSource"],
  tolerancePct: number = HOURS_TOLERANCE_PCT,
): HoursKpi {
  if (seconds == null || targetHours == null || !(targetHours > 0)) {
    return { seconds, targetHours, targetSource, deviationPct: null, status: "unknown" };
  }
  const plannedHours = seconds / 3600;
  const deviationPct = ((plannedHours - targetHours) / targetHours) * 100;
  return {
    seconds,
    targetHours,
    targetSource,
    deviationPct: Math.round(deviationPct * 10) / 10,
    status: Math.abs(deviationPct) <= tolerancePct ? "ok" : "off",
  };
}

/** Carga de la semana de referencia vs la anterior de la serie. */
export function computeLoadKpi(
  week: CockpitWeekInput | null,
  prevWeek: CockpitWeekInput | null,
): LoadKpi {
  const cur = week ? weekLoad(week) : null;
  const prev = prevWeek ? weekLoad(prevWeek) : null;
  if (!cur) return { value: null, unit: null, prevValue: null, deltaPct: null };
  // Distinta moneda (ECO vs TSS) = no hay Δ que enseñar. Se ve el valor, no el
  // porcentaje: un +40% entre monedas distintas sería una cifra inventada.
  const comparable = prev != null && prev.unit === cur.unit && prev.value > 0;
  return {
    value: cur.value,
    unit: cur.unit,
    prevValue: prev?.unit === cur.unit ? prev.value : null,
    deltaPct: comparable
      ? Math.round(((cur.value - prev.value) / prev.value) * 1000) / 10
      : null,
  };
}

/** Semanas (al alza) entre dos fechas ISO. Negativo si `to` ya pasó. */
export function weeksUntil(from: string, to: string): number {
  const diffDays = Math.round(
    (parseDate(to).getTime() - parseDate(from).getTime()) / 86_400_000,
  );
  return diffDays >= 0 ? Math.ceil(diffDays / 7) : -Math.ceil(-diffDays / 7);
}

/**
 * Evento de referencia de la cabina:
 *   1. el vinculado a ESTA periodización (sea A, B o C — es EL evento del plan,
 *      y su prioridad se muestra para que no se lea como una A);
 *   2. si no hay vinculado, el próximo evento de prioridad A del atleta.
 * `null` si el atleta no tiene ninguno que aplique.
 */
export function resolveCockpitEvent(
  linked: CockpitEventInput | null,
  goalEvents: readonly CockpitEventInput[],
  today: string,
): EventKpi | null {
  const build = (e: CockpitEventInput, isLinked: boolean): EventKpi => {
    const weeks = weeksUntil(today, e.event_date);
    return {
      name: e.name,
      eventDate: e.event_date,
      priority: e.priority,
      weeks,
      isPast: e.event_date < today,
      isLinked,
    };
  };

  if (linked) return build(linked, true);

  const nextA = goalEvents
    .filter((e) => e.priority === "A" && e.event_date >= today)
    .sort((a, b) => a.event_date.localeCompare(b.event_date))[0];
  return nextA ? build(nextA, false) : null;
}

/* -------------------------------------------------------------------------- */
/* Orquestador                                                                */
/* -------------------------------------------------------------------------- */

export interface PlanCockpitInput {
  /** `foto.weeks` (vacío si el plan aún no tiene foto). */
  weeks: readonly CockpitWeekInput[];
  /** `foto.disciplines.map(d => d.code)`: orden y set canónicos de la foto. */
  disciplineCodes: readonly string[];
  today: string;
  /**
   * Horas del ATLETA que mandan y su origen (`horasDelAtleta`: grupo salvo
   * excepción → ficha). Es el valor por defecto que hereda cada bloque.
   */
  athleteHours: HorasDelBloque;
  /**
   * `mesocycles.weekly_hours_target` por id de mesociclo. El objetivo del
   * BLOQUE manda sobre el del atleta cuando el coach lo ha declarado: es la
   * referencia contra la que él juzga la semana.
   */
  mesocycleWeeklyHours: Readonly<Record<string, number | null>>;
  linkedEvent: CockpitEventInput | null;
  goalEvents: readonly CockpitEventInput[];
}

/** Computa la cabina entera. Puro. */
export function computePlanCockpit(input: PlanCockpitInput): PlanCockpit {
  const week = resolveCockpitWeek(input.weeks, input.today);
  const event = resolveCockpitEvent(input.linkedEvent, input.goalEvents, input.today);

  if (!week) {
    return {
      week: null,
      hours: {
        seconds: null,
        targetHours: null,
        targetSource: null,
        deviationPct: null,
        status: "unknown",
      },
      load: { value: null, unit: null, prevValue: null, deltaPct: null },
      event,
    };
  }

  const current = input.weeks[week.index]!;
  const { seconds, hasData } = weekPlannedSeconds(current, input.disciplineCodes);

  // La regla única de las horas del bloque (horas-del-bloque.ts): las del
  // bloque mandan y, si no las fija, hereda las del atleta (grupo → ficha),
  // que el llamante ya resolvió con `horasDelAtleta`.
  const objetivo = horasDelBloqueSobre(
    input.mesocycleWeeklyHours[current.mesocycle_id] ?? null,
    input.athleteHours,
  );
  const targetHours = objetivo.horas;
  const targetSource: HoursKpi["targetSource"] =
    objetivo.horas == null
      ? null
      : objetivo.origen === "bloque"
        ? "mesocycle"
        : objetivo.origen === "grupo"
          ? "group"
          : "athlete";

  // "Anterior" es la semana previa EN EL TIEMPO, no la previa del array: la
  // foto ya viene ordenada, pero apoyarse en eso haría que un plan con
  // mesociclos desordenados comparase semanas que no se tocan.
  const prevWeek =
    input.weeks
      .filter((w) => w.week_start < current.week_start)
      .sort((a, b) => a.week_start.localeCompare(b.week_start))
      .at(-1) ?? null;

  return {
    week,
    hours: computeHoursKpi(hasData ? seconds : null, targetHours, targetSource),
    load: computeLoadKpi(current, prevWeek),
    event,
  };
}
