/**
 * reserva-dia-de-carrera.ts — QUÉ DÍAS de cada semana quedan fuera del reparto
 * porque el atleta CORRE (J1, veredicto del juez P0-1).
 *
 * El punto de cableado es deliberado: esto se aplica DONDE SE DECIDE QUÉ DÍAS
 * SON ASIGNABLES (los `availableDays` que llegan a `buildWeekSchedule` y a
 * `assignDays` en assign-catalog-workouts.ts, y a `placeStrengthSessions` en
 * assign-strength-sessions.ts) — un día reservado no entra NUNCA como hueco
 * disponible, en vez de colocarse algo y filtrarlo después.
 *
 * Tres salidas por semana, con semánticas distintas (doctrina en
 * `doctrina-dia-de-carrera.ts`):
 *   · `diasReservados` — el día de un evento (objetivo o B/C intermedio). La
 *     carrera ES la sesión: se quita de los días de la semana. El rastro es el
 *     hueco mismo: el evento ya se pinta en la foto (fetch-foto-core.ts lee
 *     `athlete_goal_events`), así que un día de carrera sin entreno se explica
 *     solo — no hace falta inventar un aviso para el caso bueno.
 *   · `diasBlindados` — la víspera (D−1) del evento OBJETIVO: sigue siendo un
 *     día disponible, pero el scheduler solo deja caer ahí UNA activación
 *     corta Z1/Z2 (ver `ScheduleConstraints.shieldedDays`).
 *   · `visperasIntermedias` — la víspera de un evento B/C: NO se bloquea (un B
 *     se corre a menudo como entreno); si aterriza algo duro/largo se AVISA
 *     por `plan_warnings` (`vispera_evento_intermedio`).
 *   · `diasSoloSuaves` — los días de TRANSICIÓN de una carrera que el
 *     entrenador marcó «baja volumen e intensidad» (`tipo_transicion`,
 *     lib/carreras/ventana-de-carrera.ts → `diasDeTransicionSuave`): siguen
 *     siendo entrenables, pero nada por encima de Z2 (`softDays` del
 *     scheduler). De la objetivo cuentan sus días (fijados o por defecto); de
 *     una intermedia, solo los fijados.
 *
 * El evento OBJETIVO se resuelve con `selectPlanTargetEvent`
 * (resolve-target-event.ts) — la MISMA selección que siembra la banda de
 * distancia del plan, para que "qué carrera ancla el taper" y "qué día se
 * reserva" no puedan divergir jamás.
 *
 * `computeReservasDeCarrera` es pura (sin DB, sin "hoy"): determinista y
 * testeable directo. `cargarReservasDeCarrera` es el único acceso a BD y es
 * FAIL-SOFT por contrato: si los eventos no se pueden leer (tabla sin
 * desplegar, RLS, timeout), devuelve el mapa vacío con un warn — generar un
 * plan NUNCA se rompe por esta lectura; solo pierde la reserva, que es el
 * comportamiento previo a J1.
 */

import { leerObjetivosEfectivos } from "@/lib/carreras/leer-carreras";
import {
  selectPlanTargetEvent,
  type GoalEventForTargetSelection,
} from "./resolve-target-event";
import {
  BLINDAR_VISPERA_EVENTOS_INTERMEDIOS,
  RESERVAR_DIA_EVENTOS_INTERMEDIOS,
} from "./doctrina-dia-de-carrera";
import { formatDate, getISOWeekStart, parseDate, shiftIso } from "./utils";
import { diasDeTransicionSuave, type VentanaDeCarrera } from "@/lib/carreras/ventana-de-carrera";

/** Forma mínima de una fila de `athlete_goal_events` que la reserva necesita.
 *  Extiende la de la selección de objetivo para usar EXACTAMENTE el mismo
 *  desempate (`created_at`) que el resto del motor. */
export interface EventoParaReserva extends GoalEventForTargetSelection {
  id?: string | null;
  name?: string | null;
  /** "A" | "B" | "C" (texto libre tolerado: solo se muestra en el aviso). */
  priority?: string | null;
  /** Afinamiento/transición que cuentan (la pone `leerObjetivosEfectivos`). Sin ella, sin días suaves. */
  ventana?: VentanaDeCarrera;
}

/** Víspera de un evento B/C intermedio: material del AVISO, nunca un veto. */
export interface VisperaIntermedia {
  /** 1=lunes .. 7=domingo, dentro de SU semana. */
  day: number;
  eventName: string;
  eventDate: string;
  priority: string;
}

export interface ReservaSemana {
  /** Días (1..7) del evento — objetivo y B/C. Se QUITAN de los asignables. */
  diasReservados: number[];
  /** Víspera del evento OBJETIVO: solo activación corta Z1/Z2 (blindaje). */
  diasBlindados: number[];
  /** Vísperas de eventos B/C: aviso si cae algo duro/largo, sin bloqueo. */
  visperasIntermedias: VisperaIntermedia[];
  /** Días de transición «baja volumen e intensidad»: nada por encima de Z2. */
  diasSoloSuaves: number[];
}

/** microcycle_id → reserva de esa semana. Semana ausente = sin eventos. */
export type ReservasDeCarrera = Map<string, ReservaSemana>;

/**
 * Localiza una fecha ISO dentro de las semanas del plan: (microciclo, día
 * 1..7). `null` si la fecha cae fuera de todas las semanas — un evento fuera
 * de la ventana no reserva nada (su taper ya lo ancla el macro).
 */
function locateInPlan(
  iso: string,
  microByWeekStart: ReadonlyMap<string, string>,
): { microId: string; day: number } | null {
  let monday: string;
  let dayMs: number;
  try {
    const d = parseDate(iso);
    monday = formatDate(getISOWeekStart(d));
    dayMs = d.getTime() - parseDate(monday).getTime();
  } catch {
    return null; // fecha malformada: no se reserva nada, no se revienta el plan
  }
  const microId = microByWeekStart.get(monday);
  if (microId == null) return null;
  const day = Math.round(dayMs / 86_400_000) + 1;
  return day >= 1 && day <= 7 ? { microId, day } : null;
}

/**
 * Calcula las reservas de carrera de TODAS las semanas del plan. Pura y
 * determinista (los eventos se recorren ordenados por fecha e id).
 *
 * Reglas de precedencia, en orden:
 *   1. Un día RESERVADO gana a todo: si la víspera del objetivo coincide con
 *      el día de otro evento, ese día queda reservado (no "blindado"), y una
 *      víspera intermedia sobre un día ya reservado/blindado no genera aviso
 *      (no hay entreno posible que avisar).
 *   2. Los duplicados del evento objetivo (misma `event_date`, el caso real
 *      "Olimpico Vitoria Prueba 2") no cuentan como intermedios.
 */
export function computeReservasDeCarrera(
  events: readonly EventoParaReserva[],
  periodizationId: string,
  micros: ReadonlyArray<{ id: string; week_start: string }>,
): ReservasDeCarrera {
  const out: ReservasDeCarrera = new Map();
  if (micros.length === 0) return out;
  // Solo fechas que `parseDate` (utils.ts, estricto) puede leer: una fecha
  // ilegible no puede ni elegir objetivo ni reventar el cálculo con el throw
  // de `shiftIso` — se ignora ese evento, no se rompe el plan.
  const dated = events.filter(
    (e) => typeof e.event_date === "string" && /^\d{4}-\d{1,2}-\d{1,2}([T ].*)?$/.test(e.event_date),
  );
  if (dated.length === 0) return out;

  const sorted = [...micros].sort((a, b) => a.week_start.localeCompare(b.week_start));
  const startDate = sorted[0]!.week_start;
  const endDate = shiftIso(sorted[sorted.length - 1]!.week_start, 6);
  const microByWeekStart = new Map(sorted.map((m) => [m.week_start, m.id] as const));

  const entry = (microId: string): ReservaSemana => {
    let e = out.get(microId);
    if (!e) {
      e = { diasReservados: [], diasBlindados: [], visperasIntermedias: [], diasSoloSuaves: [] };
      out.set(microId, e);
    }
    return e;
  };
  const reservar = (iso: string): void => {
    const loc = locateInPlan(iso, microByWeekStart);
    if (!loc) return;
    const e = entry(loc.microId);
    if (!e.diasReservados.includes(loc.day)) e.diasReservados.push(loc.day);
  };
  const blindar = (iso: string): void => {
    const loc = locateInPlan(iso, microByWeekStart);
    if (!loc) return;
    const e = entry(loc.microId);
    if (!e.diasBlindados.includes(loc.day)) e.diasBlindados.push(loc.day);
  };

  // MISMA selección de objetivo que la banda de distancia del plan.
  const target = selectPlanTargetEvent(dated, periodizationId, startDate, endDate);
  const targetDate = target?.event_date ?? null;

  // 1. El objetivo: su día se reserva y su víspera se blinda.
  if (targetDate) {
    reservar(targetDate);
    blindar(shiftIso(targetDate, -1));
  }

  // 2. Los intermedios (B/C, o cualquier otra carrera del atleta en ventana):
  //    primero TODAS las reservas de día, después las vísperas — así la
  //    víspera de un B que coincide con el día de otro evento ya lo ve
  //    reservado y no avisa en falso. Orden fecha+id: determinista.
  const intermedios = dated
    .filter((e) => e.event_date !== targetDate)
    .sort(
      (a, b) =>
        (a.event_date as string).localeCompare(b.event_date as string) ||
        (a.id ?? "").localeCompare(b.id ?? ""),
    );
  if (RESERVAR_DIA_EVENTOS_INTERMEDIOS) {
    for (const ev of intermedios) reservar(ev.event_date as string);
  }
  for (const ev of intermedios) {
    const eve = shiftIso(ev.event_date as string, -1);
    if (BLINDAR_VISPERA_EVENTOS_INTERMEDIOS) {
      blindar(eve);
      continue;
    }
    const loc = locateInPlan(eve, microByWeekStart);
    if (!loc) continue;
    const e = entry(loc.microId);
    if (e.diasReservados.includes(loc.day) || e.diasBlindados.includes(loc.day)) continue;
    if (e.visperasIntermedias.some((v) => v.day === loc.day && v.eventDate === ev.event_date)) continue;
    e.visperasIntermedias.push({
      day: loc.day,
      eventName: ev.name?.trim() || "evento del atleta",
      eventDate: ev.event_date as string,
      priority: ev.priority?.trim() || "B/C",
    });
  }

  // 2b. Transición «baja volumen e intensidad» (decisión del entrenador
  //     carrera a carrera): sus días quedan solo para lo suave.
  const suavizar = (iso: string): void => {
    const loc = locateInPlan(iso, microByWeekStart);
    if (!loc) return;
    const e = entry(loc.microId);
    if (!e.diasSoloSuaves.includes(loc.day)) e.diasSoloSuaves.push(loc.day);
  };
  for (const ev of dated) {
    if (!ev.ventana) continue;
    const esObjetivo = targetDate != null && ev.event_date === targetDate;
    const iso = (ev.event_date as string).slice(0, 10);
    for (const d of diasDeTransicionSuave({ id: ev.id ?? null, event_date: iso, ventana: ev.ventana }, esObjetivo)) {
      suavizar(d);
    }
  }

  // 3. Limpieza final: la reserva gana al blindaje (precedencia 1) y los
  //    arrays salen ordenados — el consumidor puede comparar sin normalizar.
  for (const e of out.values()) {
    e.diasReservados.sort((a, b) => a - b);
    e.diasBlindados = e.diasBlindados.filter((d) => !e.diasReservados.includes(d)).sort((a, b) => a - b);
    // Un día de carrera no es entrenable y la víspera ya es más estricta.
    e.diasSoloSuaves = e.diasSoloSuaves
      .filter((d) => !e.diasReservados.includes(d) && !e.diasBlindados.includes(d))
      .sort((a, b) => a - b);
    e.visperasIntermedias = e.visperasIntermedias
      .filter((v) => !e.diasReservados.includes(v.day) && !e.diasBlindados.includes(v.day))
      .sort((a, b) => a.day - b.day || a.eventDate.localeCompare(b.eventDate));
  }
  return out;
}

export interface SupabaseLikeReserva {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

/**
 * Lee los eventos del atleta y computa las reservas del plan. FAIL-SOFT: ante
 * CUALQUIER fallo (error de PostgREST, tabla ausente en un fake/despliegue
 * viejo, excepción) devuelve el mapa vacío con un warn — el plan se genera
 * como antes de J1, sin reservas, nunca a medias. Sin `athleteId` no hay
 * eventos que leer: mapa vacío en silencio (es el caso "plan sin atleta").
 */
export async function cargarReservasDeCarrera(
  supabase: SupabaseLikeReserva,
  athleteId: string | null | undefined,
  periodizationId: string,
  micros: ReadonlyArray<{ id: string; week_start: string }>,
): Promise<ReservasDeCarrera> {
  if (!athleteId || micros.length === 0) return new Map();
  try {
    // Carreras que cuentan (con grupo, las del grupo): lib/grupos/pertenencia.ts.
    const { data, error } = await leerObjetivosEfectivos(
      supabase,
      athleteId,
      "id, name, event_date, priority, distance, periodization_id, created_at",
    );
    if (error) {
      console.warn(
        "[reserva-dia-de-carrera] no se pudieron leer los eventos del atleta — el plan se genera SIN reservar el día de carrera:",
        error.message ?? error,
      );
      return new Map();
    }
    return computeReservasDeCarrera(
      (data ?? []) as EventoParaReserva[],
      periodizationId,
      micros,
    );
  } catch (err) {
    console.warn(
      "[reserva-dia-de-carrera] no se pudieron leer los eventos del atleta — el plan se genera SIN reservar el día de carrera:",
      err,
    );
    return new Map();
  }
}
