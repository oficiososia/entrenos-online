/**
 * calendar-drift.ts — ¿el CALENDARIO (`workout_assignments`) sigue siendo el que
 * sale de la FOTO actual (`microcycle_zone_distribution`), o va por detrás?
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * EL HUECO QUE CIERRA (verificado en BD, no supuesto)
 * ─────────────────────────────────────────────────────────────────────────────
 * `fillFotoGridCore` SÍ re-deriva el calendario tras un "Regenerar"
 * (foto-fill-core.ts § CAPA 3 → `assignCatalogWorkouts`). Pero ese paso puede
 * quedarse corto o no correr, y cuando eso pasa NADIE se entera:
 *
 *  1. EDICIÓN DE UNA CELDA DE ZONA. Hasta el 16-oct-2026 la Foto editable
 *     escribía la celda (`upsertZoneDistribution`, retirado con ese modo) sin
 *     tocar el calendario. Hoy no hay editor de celda, pero una rejilla ya
 *     escrita así puede seguir por delante del calendario.
 *  2. CAPA 3 SILENCIADA. Todo el bloque de asignación de `fillFotoGridCore` vive
 *     dentro de un `try { … } catch { }` mudo y su resultado no llega al toast
 *     ("Foto rellenada: N semanas · M celdas" no dice NADA del calendario). Si
 *     falla —o devuelve `ok:false`— el coach lee un éxito y el calendario
 *     conserva el reparto anterior.
 *  3. FILAS QUE EL MOTOR NO PUEDE RECLAMAR. `isEngineSeededAssignment` protege,
 *     a propósito, todo lo que no puede DEMOSTRAR que sembró él. Esas filas
 *     sobreviven a cada pasada (correcto) pero el coach nunca sabe que por eso
 *     esa semana no se movió.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * LA SEÑAL: TIEMPO, NO ADIVINAR LA ZONA
 * ─────────────────────────────────────────────────────────────────────────────
 * La pregunta exacta es "¿la foto se movió DESPUÉS de derivarse el calendario?",
 * y eso es una comparación de sellos de tiempo:
 *
 *     max(microcycle_zone_distribution.updated_at)  >
 *     max(workout_assignments.created_at)  de las filas DEL MOTOR
 *
 * Las dos columnas existen, son `NOT NULL` y su default es `now()` (verificado
 * en `information_schema`), y el motor escribe siempre la rejilla ANTES que las
 * asignaciones dentro de la misma pasada, así que tras un rellenado correcto la
 * desigualdad es imposible.
 *
 * La alternativa —comparar el multiconjunto (disciplina, zona) de la foto contra
 * el del calendario— NO sirve tal cual: cuando el catálogo no tiene la
 * coordenada, `resolveOrGenerate` ENTREGA la zona adyacente a propósito (un Z3
 * de ciclismo servido como Z2, con su nota `⚙ GENERADO:`), así que un desajuste
 * de zonas es el comportamiento normal del motor y no un desfase. Habría que
 * releer de la prosa de `custom_description` para qué zona era cada fila
 * generada. El sello de tiempo responde a la pregunta real sin adivinar nada.
 *
 * TOLERANCIA. `microcycle_zone_distribution.updated_at` lo escribe la APP
 * (`new Date().toISOString()`) y `workout_assignments.created_at` lo pone la BD
 * (`now()`): son dos relojes. Se exige que la foto vaya por delante MÁS DE
 * `CALENDAR_DRIFT_TOLERANCE_MS` para no llamar desfase a un desajuste de relojes
 * de milisegundos. Un desfase real (una edición del coach) crece sin techo, así
 * que la tolerancia solo puede retrasar la detección unos segundos, nunca
 * ocultarla.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * PROPONE, NO PISA
 * ─────────────────────────────────────────────────────────────────────────────
 * Este módulo NO arregla nada por su cuenta. Detecta, se lo cuenta al coach
 * (banner en la foto) y solo si el coach ACEPTA se ejecuta
 * `resyncCalendarWithFotoCore`, que reusa el MISMO motor de asignación de
 * siempre (`assignCatalogWorkouts` + `assignStrengthSessions`) acotado a las
 * semanas desfasadas. Lo que el motor no pueda reclamar como suyo
 * (`isEngineSeededAssignment`) sigue intacto, igual que en cualquier otra
 * pasada: manual, validado o aceptado NO se toca jamás.
 *
 * Sin `server-only`: SupabaseLike para SSR (acción) y service-role (harness).
 */

import {
  assignCatalogWorkouts,
  isEngineSeededAssignment,
  type AssignmentOwnershipFields,
  type SupabaseLike,
} from "./assign-catalog-workouts";
import { assignStrengthSessions, type WeekSchedule } from "./assign-strength-sessions";
import {
  resolveDisciplineLevels,
  seedPlanVolumeCore,
  type LongSessionTarget,
  type SupabaseLike as SeedSupabaseLike,
} from "./seed-plan-volume-core";
import type { Discipline } from "./discipline-volume";
import { isMissingColumnError } from "@/lib/errores-de-esquema";
import { isWeekLived } from "./plan-temporal-state";
import { todayIso } from "./utils";
import { loadEngineConstraints } from "@/lib/athletes/injuries-queries";
import type { EngineConstraints } from "@/lib/athletes/injuries";
import { appendPlanWarning } from "./plan-warnings";
import { buildPathBOption } from "./path-b-wiring";

/**
 * Margen (ms) que la foto tiene que sacarle al calendario para considerarlo
 * desfasado. Cubre el desajuste entre el reloj de la app (que escribe
 * `updated_at` de la rejilla) y el de la BD (que pone `created_at` de la
 * asignación). Ver § TOLERANCIA de la cabecera.
 */
export const CALENDAR_DRIFT_TOLERANCE_MS = 5_000;

/** Fila de calendario con lo justo para decidir propiedad Y antigüedad. */
export interface DriftAssignmentInput extends AssignmentOwnershipFields {
  /** `workout_assignments.created_at` (ISO). NOT NULL en BD. */
  created_at: string;
}

/** Una semana con sus dos sellos de tiempo enfrentados. */
export interface MicrocycleDriftInput {
  microcycleId: string;
  /** Solo para redactar el aviso; no participa en la decisión. */
  weekStart: string | null;
  /**
   * `max(microcycle_zone_distribution.updated_at)` de la semana. `null` = esa
   * semana no tiene rejilla todavía → no hay foto contra la que desfasarse.
   */
  fotoUpdatedAt: string | null;
  /** Asignaciones PLANIFICADAS de la semana (las completadas no cuentan). */
  assignments: readonly DriftAssignmentInput[];
}

export interface MicrocycleDrift {
  microcycleId: string;
  weekStart: string | null;
  /** true = la foto se movió después de derivarse este calendario. */
  stale: boolean;
  /** Filas que el motor puede rehacer (`isEngineSeededAssignment`). */
  replaceableCount: number;
  /**
   * Filas planificadas que NO son del motor y por tanto NO se tocarán nunca:
   * manuales del coach, propuestas de IA aceptadas, ya validadas… y también la
   * FUERZA (`workout_id` null), que tiene su propio sembrador idempotente. Por
   * eso este número NO se enseña como "trabajo tuyo protegido" en la UI: lo
   * infla el gimnasio.
   */
  protectedCount: number;
}

export interface CalendarDrift {
  weeks: MicrocycleDrift[];
  /** Microciclos desfasados — el ALCANCE exacto del re-derivado que se ofrece. */
  staleMicrocycleIds: string[];
  /** Filas del motor que se rehacen si el coach acepta (solo semanas stale). */
  replaceableInStale: number;
}

/* -------------------------------------------------------------------------- */
/* Detección (pura)                                                            */
/* -------------------------------------------------------------------------- */

/**
 * ¿Va esta semana por detrás de su foto? Pura y determinista.
 *
 * Casos, todos deliberados:
 *  - sin rejilla (`fotoUpdatedAt == null`) → NO hay desfase (no hay foto).
 *  - sin ninguna fila del motor:
 *      · y tampoco filas ajenas → el calendario de esa semana nunca se derivó
 *        (o se perdió): SÍ es desfase, y aceptar lo CREA.
 *      · pero con filas ajenas → la semana es del coach (la escribió a mano o
 *        la aceptó). No se le propone nada: proponer aquí sería empujarle a
 *        rehacer lo suyo.
 *  - con filas del motor → desfase si la foto es MÁS NUEVA que la más reciente
 *    de ellas por encima de la tolerancia.
 */
export function classifyMicrocycleDrift(
  input: MicrocycleDriftInput,
  toleranceMs: number = CALENDAR_DRIFT_TOLERANCE_MS,
): MicrocycleDrift {
  let replaceableCount = 0;
  let protectedCount = 0;
  let newestEngineMs: number | null = null;

  for (const a of input.assignments) {
    if (!isEngineSeededAssignment(a)) {
      protectedCount += 1;
      continue;
    }
    replaceableCount += 1;
    const t = Date.parse(a.created_at);
    if (Number.isFinite(t) && (newestEngineMs == null || t > newestEngineMs)) {
      newestEngineMs = t;
    }
  }

  const base = {
    microcycleId: input.microcycleId,
    weekStart: input.weekStart,
    replaceableCount,
    protectedCount,
  };

  const fotoMs = input.fotoUpdatedAt == null ? NaN : Date.parse(input.fotoUpdatedAt);
  if (!Number.isFinite(fotoMs)) return { ...base, stale: false };

  if (newestEngineMs == null) {
    return { ...base, stale: protectedCount === 0 };
  }
  return { ...base, stale: fotoMs - newestEngineMs > toleranceMs };
}

/** Agrega el veredicto de todas las semanas del plan. Pura. */
export function detectCalendarDrift(
  inputs: readonly MicrocycleDriftInput[],
  toleranceMs: number = CALENDAR_DRIFT_TOLERANCE_MS,
): CalendarDrift {
  const weeks = inputs.map((i) => classifyMicrocycleDrift(i, toleranceMs));
  const stale = weeks.filter((w) => w.stale);
  return {
    weeks,
    staleMicrocycleIds: stale.map((w) => w.microcycleId),
    replaceableInStale: stale.reduce((sum, w) => sum + w.replaceableCount, 0),
  };
}

/* -------------------------------------------------------------------------- */
/* Lectura (I/O)                                                               */
/* -------------------------------------------------------------------------- */

/** Columnas de propiedad SIN `generated_status` (el fallback defensivo). */
const DRIFT_SELECT_BASE =
  "id, microcycle_id, created_at, workout_id, session_id, scheduled_time, custom_description, planned_tss, override_warmup_session_id, override_cooldown_session_id";

/**
 * Lee las tres piezas (microciclos, sellos de la rejilla, asignaciones
 * planificadas) y devuelve el veredicto.
 *
 * El SELECT replica el de `loadPlannedAssignments` (assign-catalog-workouts.ts)
 * porque necesita EXACTAMENTE las mismas columnas de propiedad —el predicado es
 * el mismo— más `created_at`, y con el mismo fallback defensivo si la migración
 * de `generated_status` no está desplegada (42703): las filas llegan entonces
 * con el campo AUSENTE, que el predicado lee como "sin información".
 *
 * Nunca lanza: cualquier fallo devuelve "sin desfase" en vez de inventarse uno
 * (un banner falso empujaría al coach a rehacer un calendario que estaba bien).
 */
export async function loadCalendarDrift(
  supabase: SupabaseLike,
  periodizationId: string,
): Promise<CalendarDrift> {
  const empty: CalendarDrift = { weeks: [], staleMicrocycleIds: [], replaceableInStale: 0 };
  try {
    const { data: mesoRows } = await supabase
      .from("mesocycles")
      .select("id")
      .eq("periodization_id", periodizationId);
    const mesoIds = ((mesoRows ?? []) as Array<{ id: string }>).map((m) => m.id);
    if (mesoIds.length === 0) return empty;

    const { data: microRows } = await supabase
      .from("microcycles")
      .select("id, week_start")
      .in("mesocycle_id", mesoIds);
    const micros = (microRows ?? []) as Array<{ id: string; week_start: string | null }>;
    if (micros.length === 0) return empty;
    const microIds = micros.map((m) => m.id);

    const { data: zdRows } = await supabase
      .from("microcycle_zone_distribution")
      .select("microcycle_id, updated_at")
      .in("microcycle_id", microIds);
    const fotoUpdatedAt = new Map<string, string>();
    for (const r of (zdRows ?? []) as Array<{ microcycle_id: string; updated_at: string }>) {
      const prev = fotoUpdatedAt.get(r.microcycle_id);
      if (prev == null || r.updated_at > prev) fotoUpdatedAt.set(r.microcycle_id, r.updated_at);
    }
    // Sin rejilla en NINGUNA semana no hay foto: el plan aún no se ha rellenado.
    if (fotoUpdatedAt.size === 0) return empty;

    const query = (select: string) =>
      supabase
        .from("workout_assignments")
        .select(select)
        .in("microcycle_id", microIds)
        .eq("status", "planned");

    let rows: Array<DriftAssignmentInput & { microcycle_id: string }> = [];
    const { data, error } = await query(`${DRIFT_SELECT_BASE}, generated_status`);
    if (error && isMissingColumnError(error)) {
      const retry = await query(DRIFT_SELECT_BASE);
      if (retry.error) return empty;
      rows = (retry.data ?? []) as typeof rows;
    } else if (error) {
      return empty;
    } else {
      rows = (data ?? []) as typeof rows;
    }

    const byMicro = new Map<string, Array<DriftAssignmentInput>>();
    for (const r of rows) {
      const arr = byMicro.get(r.microcycle_id);
      if (arr) arr.push(r);
      else byMicro.set(r.microcycle_id, [r]);
    }

    return detectCalendarDrift(
      micros.map((m) => ({
        microcycleId: m.id,
        weekStart: m.week_start,
        fotoUpdatedAt: fotoUpdatedAt.get(m.id) ?? null,
        assignments: byMicro.get(m.id) ?? [],
      })),
    );
  } catch (err) {
    console.error("[loadCalendarDrift]", err);
    return empty;
  }
}

/* -------------------------------------------------------------------------- */
/* Re-derivado (solo tras la aceptación del coach)                             */
/* -------------------------------------------------------------------------- */

export type ResyncCalendarResult =
  | {
      ok: true;
      /** Semanas desfasadas re-derivadas (0 = no había ninguna). */
      weeks: number;
      created: number;
      generated: number;
      /** Filas ajenas del alcance que NO se tocaron (coach / IA / validadas). */
      preserved: number;
      strengthCreated: number;
      /**
       * GUARDA DEL PASADO (J8 — assign-catalog-workouts.ts § GUARDA DEL
       * PASADO): semanas desfasadas que NO se re-derivaron por VIVIDAS. Una
       * semana ya vivida cuyo calendario «va por detrás de su foto» es
       * historia con una foto nueva encima — reescribirla destruiría el
       * histórico, así que se excluye y se cuenta.
       */
      semanasVividasExcluidas: number;
      /** GUARDA DEL PASADO: días vividos intactos de la semana en curso. */
      diasVividosExcluidos: number;
    }
  | { ok: false; error: string };

/**
 * Rehace el calendario de las semanas DESFASADAS con la distribución ACTUAL.
 *
 * NO recalcula la foto: llamar a `fillFotoGridCore("overwrite")` habría
 * recomputado la rejilla entera y borrado justo la celda que el coach acababa de
 * editar —la que causó el desfase—, que es exactamente lo contrario de lo que
 * pide. Por eso aquí se invoca el motor de asignación DIRECTAMENTE, con las
 * mismas entradas que le pasa `fillFotoGridCore`, para que el resultado sea
 * indistinguible del de un "Regenerar" en esas semanas:
 *
 *   · `longSessionTargets` — de `seedPlanVolumeCore` en modo **fill-empty**:
 *     computa los objetivos del LARGO para TODAS las semanas igual que en
 *     overwrite, pero el RPC solo rellena huecos (`p_overwrite:false`), así que
 *     no reescribe ni una hora ya sembrada. Sin esto, el rodaje/salida larga de
 *     las semanas re-derivadas perdería su escalado por distancia.
 *   · `levelByDiscipline` — `resolveDisciplineLevels`, el nivel REAL de cada
 *     disciplina (no la media: un N9 en nado y N3 en carrera no reciben N6).
 *   · `assignStrengthSessions` — como en `fillFotoGridCore`, después, para que
 *     la fuerza esquive los días duros que el endurance acaba de colocar.
 *   · `constraints` — `loadEngineConstraints`, la ficha del atleta (lesiones y
 *     material). Sin esto el resync REINTRODUCÍA disciplinas excluidas por
 *     lesión y sesiones por encima del tope de zona: `fillFotoGridCore` sí las
 *     pasaba y este camino no, así que "actualizar las sesiones" deshacía en
 *     silencio el recorte que la foto había aplicado. Se pasa a las DOS
 *     llamadas (endurance y fuerza), igual que allí.
 *
 * Los pasos previos son NO FATALES: si fallan, se sigue con el fallback
 * documentado de `assignCatalogWorkouts` (duración de catálogo / nivel
 * representativo) en vez de dejar el calendario desfasado.
 */
export async function resyncCalendarWithFotoCore(
  /** `rpc` incluido: `seedPlanVolumeCore` escribe por el RPC privilegiado. */
  supabase: SeedSupabaseLike,
  periodizationId: string,
  coachId: string,
  /**
   * GUARDA DEL PASADO: «hoy» inyectable SOLO para tests (patrón de
   * `weekTemporalState`); en producción se omite. No es un opt-out.
   */
  today: string = todayIso(),
): Promise<ResyncCalendarResult> {
  const drift = await loadCalendarDrift(supabase, periodizationId);
  // GUARDA DEL PASADO (J8): el MISMO filtro que el motor aplica a su alcance,
  // aquí sobre `staleMicrocycleIds` — una semana vivida con la foto movida
  // encima sigue siendo historia, no un desfase que "arreglar". Se filtra
  // AQUÍ (donde el week_start ya está leído) para que el recuento `weeks` no
  // mienta; el motor lo re-filtra igualmente (doble cinturón).
  const weekStartById = new Map(drift.weeks.map((w) => [w.microcycleId, w.weekStart]));
  const vigentes = drift.staleMicrocycleIds.filter((id) => {
    const ws = weekStartById.get(id);
    return ws == null || !isWeekLived(ws, today);
  });
  const semanasVividasExcluidas = drift.staleMicrocycleIds.length - vigentes.length;
  if (vigentes.length === 0) {
    return { ok: true, weeks: 0, created: 0, generated: 0, preserved: 0, strengthCreated: 0, semanasVividasExcluidas, diasVividosExcluidos: 0 };
  }
  const res = await derivarCalendarioDeSemanas(
    supabase,
    periodizationId,
    coachId,
    vigentes,
    today,
  );
  if (!res.ok) return res;
  return {
    ...res,
    semanasVividasExcluidas: res.semanasVividasExcluidas + semanasVividasExcluidas,
  };
}

/**
 * EL CUERPO del resync, con el ALCANCE inyectado en vez de detectado.
 *
 * Se extrajo de `resyncCalendarWithFotoCore` (que ahora es esta función más la
 * detección de desfase) para que un SEGUNDO llamador pueda reusar exactamente
 * el mismo cableado del motor —volumen, niveles, ficha del atleta, PATH B y
 * fuerza— sobre otras semanas: la MATERIALIZACIÓN AL ABRIR del horizonte
 * (`materializacion-automatica.ts`), que necesita escribir el calendario de las
 * semanas que entran en el horizonte SIN recalcular la foto.
 *
 * Duplicar estas ~90 líneas era la alternativa, y el precedente dice que sale
 * caro: la ficha del atleta (`constraints`) estuvo meses sin llegar por este
 * camino justo porque el cableado vivía dos veces (ver
 * `calendar-drift-ficha.test.ts`). Con una sola copia, lo que se arregle aquí
 * lo heredan los dos.
 *
 * `microcycleIds` NUNCA viene del cliente: los dos llamadores lo calculan en el
 * servidor (desfase detectado / horizonte resuelto contra la fecha de hoy).
 */
export async function derivarCalendarioDeSemanas(
  /** `rpc` incluido: `seedPlanVolumeCore` escribe por el RPC privilegiado. */
  supabase: SeedSupabaseLike,
  periodizationId: string,
  coachId: string,
  /** Las semanas a re-derivar. Vacío = no se toca nada. */
  microcycleIds: readonly string[],
  /**
   * GUARDA DEL PASADO: «hoy» inyectable para tests; en producción se omite.
   * Viaja tal cual a `assignCatalogWorkouts` y `assignStrengthSessions`, cuyas
   * guardas (semana vivida / día vivido) protegen este camino aunque el caller
   * cuele ids vividos — el recuento sale en el resultado.
   */
  today: string = todayIso(),
): Promise<ResyncCalendarResult> {
  if (microcycleIds.length === 0) {
    return { ok: true, weeks: 0, created: 0, generated: 0, preserved: 0, strengthCreated: 0, semanasVividasExcluidas: 0, diasVividosExcluidos: 0 };
  }

  let longSessionTargets: LongSessionTarget[] = [];
  try {
    const seed = await seedPlanVolumeCore(supabase, periodizationId, coachId, "fill-empty");
    if (seed.ok) longSessionTargets = seed.longSessionTargets ?? [];
    else console.error("[resyncCalendarWithFotoCore] seedPlanVolume", seed.error);
  } catch (err) {
    console.error("[resyncCalendarWithFotoCore] seedPlanVolume threw", err);
  }

  let athleteId: string | null = null;
  try {
    const { data: perRow } = await supabase
      .from("periodizations")
      .select("athlete_id")
      .eq("id", periodizationId)
      .maybeSingle();
    athleteId = (perRow as { athlete_id: string } | null)?.athlete_id ?? null;
  } catch (err) {
    console.error("[resyncCalendarWithFotoCore] athlete_id threw", err);
  }

  let levelByDiscipline: Partial<Record<Discipline, number>> = {};
  try {
    if (athleteId) levelByDiscipline = await resolveDisciplineLevels(supabase, athleteId);
  } catch (err) {
    console.error("[resyncCalendarWithFotoCore] resolveDisciplineLevels threw", err);
  }

  // F1 · LESIÓN: MISMO contrato que `fillFotoGridCore` (ver su paso 1d). Sin
  // esto, el resync reintroducía disciplinas excluidas por lesión y sesiones
  // por encima del tope de zona de la ficha: el coach pulsaba "actualizar las
  // sesiones" sobre un plan ya recortado y el recorte desaparecía en silencio.
  // El switch es EXHAUSTIVO a propósito (chequeo `never` en el default), por
  // la misma razón que allí: un estado nuevo de la ficha no puede colarse como
  // "sin restricciones" por descuido.
  let engineConstraints: EngineConstraints | undefined;
  if (athleteId) {
    try {
      const res = await loadEngineConstraints(supabase, athleteId);
      switch (res.status) {
        case "ok":
          engineConstraints = res.constraints;
          break;
        case "not_deployed":
          // Deliberado (fail-soft): la ficha no está desplegada en este
          // entorno — comportamiento idéntico al de antes de que existiera.
          break;
        case "unknown": {
          // Fallo REAL leyendo la ficha. Seguir con `undefined` equivale a
          // decir "sin restricciones", que es EXACTAMENTE el bug que este
          // bloque cierra. No se puede recortar, así que al menos se dice
          // — ver audit/errores-tragados-como-vacio (engram).
          const wErr = await appendPlanWarning(supabase, periodizationId, {
            code: "restriccion_ficha_no_disponible",
            message:
              "No se ha podido leer la ficha del atleta (lesiones y material) al actualizar las sesiones: puede haber restricciones activas que este calendario no tiene en cuenta. Revisa la ficha del atleta a mano y vuelve a actualizar cuando quieras confirmarlo.",
          });
          if (wErr) console.error("[resyncCalendarWithFotoCore] restriccion_ficha_no_disponible", wErr);
          break;
        }
        default: {
          const _exhaustive: never = res;
          throw new Error(`[resyncCalendarWithFotoCore] estado de ficha no manejado: ${JSON.stringify(_exhaustive)}`);
        }
      }
    } catch (err) {
      console.error("[resyncCalendarWithFotoCore] loadEngineConstraints threw", err);
    }
  }

  // PATH B · el MISMO cable que "Rellenar foto" (path-b-wiring.ts). Sin esto,
  // "Actualizar sesiones" borraría las sesiones GENERADAS de la foto —son
  // suyas, luego regenerables— y las sustituiría por degradadas en silencio.
  // Apagado por defecto: `undefined` ⇒ comportamiento idéntico al de hoy.
  const makeGenerateOnMiss = await buildPathBOption(supabase, periodizationId);
  const assigned = await assignCatalogWorkouts(supabase, periodizationId, undefined, longSessionTargets, {
    microcycleIds,
    // GUARDA DEL PASADO: mismo «hoy» en toda la cadena (ver el docblock).
    today,
    levelByDiscipline,
    constraints: engineConstraints,
    ...(makeGenerateOnMiss ? { makeGenerateOnMiss } : {}),
  });
  if (!assigned.ok) return { ok: false, error: assigned.error };

  let strengthCreated = 0;
  try {
    const weekSchedules: WeekSchedule[] = assigned.weekSchedules;
    // `engineConstraints` también aquí (como en fillFotoGridCore): es lo que
    // hace que `sin_fuerza` se IMPONGA y no solo se avise. Y el mismo «hoy»:
    // la fuerza tiene su propia guarda del pasado.
    // ALCANCE: la fuerza va donde acaba de escribir la resistencia, no por el
    // plan entero (la materialización del horizonte la sacaba del horizonte).
    const strength = await assignStrengthSessions(
      supabase,
      periodizationId,
      weekSchedules,
      engineConstraints,
      today,
      assigned.alcanceEscrito,
    );
    if (strength.ok) strengthCreated = strength.created;
    else console.error("[resyncCalendarWithFotoCore] assignStrengthSessions", strength.error);
  } catch (err) {
    console.error("[resyncCalendarWithFotoCore] assignStrengthSessions threw", err);
  }

  return {
    ok: true,
    // Solo las semanas que de verdad entraron al motor: si el caller coló
    // ids vividos, la guarda del motor los excluyó y aquí no se cuentan.
    weeks: microcycleIds.length - (assigned.semanasVividasExcluidas ?? 0),
    created: assigned.created,
    generated: assigned.generated,
    preserved: assigned.preserved,
    strengthCreated,
    // `?? 0`: robustez frente a dobles de test que devuelven el shape viejo.
    semanasVividasExcluidas: assigned.semanasVividasExcluidas ?? 0,
    diasVividosExcluidos: assigned.diasVividosExcluidos ?? 0,
  };
}
