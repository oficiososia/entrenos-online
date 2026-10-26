/**
 * seed-plan-volume-core.ts — Seeds microcycle_plan_volume (planned_sessions_count
 * + planned_duration_s) for every week of a periodization, deterministically,
 * when the coach accepts the macro (the hybrid resolver's "rule" half; the
 * AI/coach refine afterwards).
 *
 * Resolves, per microcycle: the plan phase (from its mesocycle), then both
 *   • FREQUENCY — sessions/discipline (resolveWeeklySessionsByDiscipline), and
 *   • HOURS — duration/discipline (resolveDisciplineHours): the weekly-hours
 *     budget of the BLOCK (mesocycles.weekly_hours_target, NULL = inherits the
 *     group's, then athletes.weekly_hours_target — horasDelBloque) split by the %-time table per phase,
 * each scaled by the microcycle type factor. A week whose hours the coach set
 * by hand (`microcycles.planned_hours_override`, horas-a-mano.ts; fail-soft
 * without its migration) gets EXACTLY those hours, split in the same
 * proportion — over the ramp, the deload, the races and the declared max.
 * Computes the rows here (resolver in
 * TS = single source of truth) and writes them via the SECURITY DEFINER RPC
 * seed_microcycle_plan_volume, which re-checks ownership and does a fill-empty
 * upsert privileged — fast, never clobbers coach edits, and needs NO service_role
 * key in the app runtime (the coach session would otherwise hit statement_timeout).
 *
 * No `server-only`, no revalidate: takes a Supabase-like client so the macro
 * accept (SSR client) and the integration harness (service-role) both drive it.
 */

import { fetchPertenencia } from "@/lib/grupos/pertenencia";
import { leerObjetivosEfectivos } from "@/lib/carreras/leer-carreras";
import { efectoDeCarrerasEnLaSemana, type CarreraEnElPlan, type VentanaDeCarrera } from "@/lib/carreras/ventana-de-carrera";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  resolveWeeklySessionsByDiscipline,
  resolveDisciplineHours,
  resolveLongSessionDuration,
  resolveLongSessionCeiling,
  planPhaseFromTrainingPhaseCode,
  computeLimiterVolumeBonus,
  resolveEffectiveLimiterDiscipline,
  fallbackWeeklyHours,
  topeSesionesDurasPorAgenda,
  timeShareFor,
  type EventDistance,
  type Discipline,
  type Modality,
} from "./discipline-volume";
import { diasEfectivosDeEntreno, minimoDeGymPorSemana, sesionesDeGymPorSemana } from "./doctrina-gimnasio";
import { diasDelAtleta, horasDelAtleta, horasDelBloque } from "./horas-del-bloque";
import {
  appendPlanWarning,
  trainingDaysCappedWarning,
  DIAS_ENTRENO_RECORTADOS_CODE,
} from "./plan-warnings";
import {
  acumularCesiones,
  cesionesGimnasioVacias,
  hayCesiones,
  repartirSemana,
  sesionesSuavesEstimadas,
  type CesionesGimnasio,
} from "./reparto-gimnasio";
import { MICROCYCLE_TYPE_FACTORS } from "./microcycle-type-factors";
import { fetchCicloDeRecuperacion } from "./ciclo-de-recuperacion";
import { resolveWeekPlansByMicrocycle } from "./mesocycle-progression";
import { conFactoresDeDescarga } from "./factor-de-descarga-queries";
import { leerSubidaDelPlan } from "./subida-del-plan-queries";
import { leerHorasAMano } from "./horas-a-mano-queries";
import { horasALaSemana } from "./horas-a-mano";
import { selectPlanTargetEvent } from "./resolve-target-event";
import { resolverModalidad } from "./modalidad";
import { resolveLevelN } from "@/lib/orchestrator/resolve-athlete-context";

const DISCIPLINES: Discipline[] = ["natacion", "ciclismo", "carrera"];

export interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rpc: (...args: any[]) => any;
}

/**
 * Duración objetivo del LARGO (rodaje/salida larga) de una disciplina en una
 * semana — la "sesión firma" que escala con la DISTANCIA del objetivo, no con el
 * nivel del atleta (veredicto de realismo it13). Computada aquí (fuente única,
 * mismo input que las horas) para que la capa de asignación de catálogo dimensione
 * el largo real por esta coordenada en vez de heredar la duración plana del bloque
 * indexado al nivel. Ver resolveLongSessionDuration en discipline-volume.ts.
 */
export interface LongSessionTarget {
  microcycle_id: string;
  discipline: Discipline;
  duration_s: number;
  /**
   * TECHO del largo esa semana (`resolveLongSessionCeiling`): lo que mediría
   * por distancia y progresión SIN recortarlo por las horas. `duration_s` ya
   * viene recortado suponiendo que las demás sesiones se llevan su reserva; si
   * al repartir de verdad (`duracion-al-presupuesto.ts`) sobran horas, el
   * largo puede crecer hasta aquí y no más. Ausente = sin margen (techo =
   * `duration_s`).
   */
  max_s?: number;
}

export type SeedPlanVolumeResult =
  | {
      ok: true;
      seededMicrocycles: number;
      rows: number;
      /**
       * Rationale del sesgo del limitador (D-A) aplicado a este seed, SIEMPRE
       * con marcador [heuristica] (R4) - nunca [evidencia]. Solo presente en
       * modalidad triatlon; ausente en mono-deporte.
       */
      limiterRationale?: string;
      /**
       * Objetivo de duración del LARGO por (microciclo, disciplina-larga),
       * escalado a la DISTANCIA del objetivo y progresando por bloque hasta el
       * pico (capado por el presupuesto de horas). La capa de asignación lo
       * consume para que el rodaje/salida larga crezca con la carrera en vez de
       * quedar plano al nivel del catálogo (raíz del veredicto it13).
       */
      longSessionTargets?: LongSessionTarget[];
      /**
       * REPARTO DEL GIMNASIO: qué se cedió, en todo el plan, para que la
       * resistencia y el gimnasio cupieran en los días del atleta — y en qué
       * orden (doctrina del entrenador 2026-08-16, ver `reparto-gimnasio.ts`).
       *
       * `undefined` cuando el seed no llegó a repartir nada. Con todas las
       * cuentas a 0 significa que la semana cupo entera y NO hay nada que
       * avisar: `fillFotoGridCore` lo traduce a avisos (`gym_comparte_dia`,
       * `gym_recortado`, `volumen_recortado`, `frecuencia_recortada`) que por
       * eso pueden no dispararse nunca en un plan holgado.
       */
      cesionesGimnasio?: CesionesGimnasio;
    }
  | { ok: false; error: string };

/**
 * Per-discipline weakest-link: the single strictly-lowest discipline, else null.
 * Exported (Fase 3) so the zone-emphasis seed path (app/(app)/periodization/actions.ts,
 * via lib/methodologies/seed-zone-targets.ts) can share the exact same weakest-link
 * resolution instead of re-implementing it.
 */
export async function resolveWeakestDiscipline(
  supabase: SupabaseLike,
  athleteId: string,
): Promise<Discipline | null> {
  // `disciplines` es un catálogo estático: no depende de `athlete_discipline_levels`
  // ni de sus level_ids, así que se dispara A LA VEZ que esa primera consulta en
  // vez de esperarla (antes: 3 round trips en serie; ahora 2, porque `athlete_levels`
  // SÍ depende de los level_id que devuelve `adl`).
  const [{ data: adl }, { data: discs }] = await Promise.all([
    supabase
      .from("athlete_discipline_levels")
      .select("discipline_id, level_id")
      .eq("athlete_id", athleteId),
    supabase.from("disciplines").select("id, code"),
  ]);
  const rows = (adl ?? []) as Array<{ discipline_id: number; level_id: number }>;
  if (rows.length < 2) return null;

  const { data: levels } = await supabase
    .from("athlete_levels")
    .select("id, n")
    .in("id", rows.map((r) => r.level_id));
  const nById = new Map<number, number>(
    ((levels ?? []) as Array<{ id: number; n: number }>).map((l) => [l.id, l.n]),
  );
  const codeById = new Map<number, string>(
    ((discs ?? []) as Array<{ id: number; code: string }>).map((d) => [d.id, d.code]),
  );

  const byCode: Record<string, number> = {};
  for (const r of rows) {
    const code = codeById.get(r.discipline_id);
    const n = nById.get(r.level_id);
    if (code && typeof n === "number" && (DISCIPLINES as string[]).includes(code)) {
      byCode[code] = n;
    }
  }
  const entries = Object.entries(byCode);
  if (entries.length < 2) return null;
  const minN = Math.min(...entries.map(([, n]) => n));
  const maxN = Math.max(...entries.map(([, n]) => n));
  const weakest = entries.filter(([, n]) => n === minN);
  if (weakest.length === 1 && minN < maxN) return weakest[0]![0] as Discipline;
  return null;
}

/** Maps athletes.performance_limiter_{swim,bike,run} to the catalog Discipline codes. */
const LIMITER_COLUMN_TO_DISCIPLINE: Record<string, Discipline> = {
  swim: "natacion",
  bike: "ciclismo",
  run: "carrera",
};

/**
 * Resolves the athlete's per-discipline levels (athlete_levels.n) for the D-A
 * proportional limiter bias. Independent from resolveWeakestDiscipline (which
 * only returns the single strictly-weakest code) because the bonus formula
 * needs the actual numeric gap, not just "who is weakest".
 *
 * Exported (Fase 3): shared with the zone-emphasis seed path (P1.3, limitador
 * -> zona), which needs the SAME gap_normalizado as the volume bias (D-A).
 */
export async function resolveDisciplineLevels(
  supabase: SupabaseLike,
  athleteId: string,
): Promise<Partial<Record<Discipline, number>>> {
  // Mismo patrón que resolveWeakestDiscipline arriba: `disciplines` es estático
  // y no depende de `athlete_discipline_levels`, así que se lanza en paralelo
  // con esa consulta en vez de encadenarse detrás (3 round trips en serie → 2).
  const [{ data: adl }, { data: discs }] = await Promise.all([
    supabase
      .from("athlete_discipline_levels")
      .select("discipline_id, level_id")
      .eq("athlete_id", athleteId),
    supabase.from("disciplines").select("id, code"),
  ]);
  const rows = (adl ?? []) as Array<{ discipline_id: number; level_id: number }>;
  if (rows.length === 0) return {};

  const { data: levels } = await supabase
    .from("athlete_levels")
    .select("id, n")
    .in("id", rows.map((r) => r.level_id));
  const nById = new Map<number, number>(
    ((levels ?? []) as Array<{ id: number; n: number }>).map((l) => [l.id, l.n]),
  );
  const codeById = new Map<number, string>(
    ((discs ?? []) as Array<{ id: number; code: string }>).map((d) => [d.id, d.code]),
  );

  const byCode: Partial<Record<Discipline, number>> = {};
  for (const r of rows) {
    const code = codeById.get(r.discipline_id);
    const n = nById.get(r.level_id);
    if (code && typeof n === "number" && (DISCIPLINES as string[]).includes(code)) {
      byCode[code as Discipline] = n;
    }
  }
  return byCode;
}

/**
 * Resolves the coach-declared performance limiter for the athlete, mapped
 * from `athletes.performance_limiter_{swim,bike,run}` (F1 vector rico) to the
 * catalog Discipline code. Returns "none" when explicitly none/null for all
 * three columns, or when the athlete row is missing.
 *
 * Exported (Fase 3): the zone-emphasis seed path (limitador -> zona, P1.3)
 * reuses this SAME resolution so the declared limiter never diverges between
 * the volume bias (D-A, this file) and the zone bias (zone-emphasis.ts).
 */
export async function resolveDeclaredLimiter(
  supabase: SupabaseLike,
  athleteId: string,
): Promise<Discipline | "none"> {
  const { data } = await supabase
    .from("athletes")
    .select("performance_limiter_swim, performance_limiter_bike, performance_limiter_run")
    .eq("id", athleteId)
    .maybeSingle();
  return limitadorDeLaFicha(data as FichaLimitador | null);
}

/** Las tres columnas del limitador de la ficha (`athletes.performance_limiter_*`). */
export interface FichaLimitador {
  performance_limiter_swim: string | null;
  performance_limiter_bike: string | null;
  performance_limiter_run: string | null;
}

/**
 * La regla de `resolveDeclaredLimiter`, pura, para quien ya tiene la fila de la
 * ficha (el MCP la lee junto con las horas): de los tres FACTORES por
 * disciplina a UNA disciplina limitante, o "none".
 */
export function limitadorDeLaFicha(row: FichaLimitador | null | undefined): Discipline | "none" {
  if (!row) return "none";
  // Each column holds the LIMITING FACTOR (vo2max/economy/strength/none) for
  // that discipline, not a boolean "is this the limiter". A discipline is the
  // athlete's overall limiter when the coach flagged it with a non-"none"
  // factor. If more than one is flagged, prefer swim > bike > run is
  // arbitrary; instead we require exactly one flagged discipline to avoid
  // guessing - ambiguous cases fall back to "none" (bonus = 0).
  const flagged = (Object.entries({
    swim: row.performance_limiter_swim,
    bike: row.performance_limiter_bike,
    run: row.performance_limiter_run,
  }) as Array<[string, string | null]>).filter(([, v]) => v != null && v !== "none");
  if (flagged.length !== 1) return "none";
  return LIMITER_COLUMN_TO_DISCIPLINE[flagged[0]![0]] ?? "none";
}

/**
 * Seeds microcycle_plan_volume (sessions + hours) for every week.
 *
 * mode:
 *   - "fill-empty" (default): only fills weeks/disciplines whose seeded columns
 *     are still null — never clobbers coach edits. Used by the macro accept.
 *   - "overwrite": regenerates the seeded columns for every week. Used by the
 *     "Rellenar foto" overwrite mode. planned_distance_m and notes are always
 *     preserved (the RPC only ever touches sessions + duration).
 */
export async function seedPlanVolumeCore(
  supabase: SupabaseLike,
  periodizationId: string,
  coachId: string,
  mode: "fill-empty" | "overwrite" = "fill-empty",
): Promise<SeedPlanVolumeResult> {
  // 1. Periodization → athlete.
  const { data: perio } = await supabase
    .from("periodizations")
    .select("id, athlete_id, start_date, end_date")
    .eq("id", periodizationId)
    .maybeSingle();
  if (!perio) return { ok: false, error: "Periodización no encontrada." };
  const athleteId = (perio as { athlete_id: string }).athlete_id;
  // Ventana del plan -- selectPlanTargetEvent (mas abajo) la usa para elegir
  // el evento del atleta por proximidad de fecha en vez de un fallback
  // arbitrario (mismo criterio que createPeriodization/reseedPlanZoneTargets).
  const planStartDate = (perio as { start_date: string }).start_date;
  const planEndDate = (perio as { end_date: string }).end_date;

  // 2. Resolve athlete context: level (weakest-link), event distance, modality, limiter.
  // resolveLevelN (canonica, lib/orchestrator/resolve-athlete-context.ts) en vez
  // de una reimplementacion propia (audit motores-duplicados, 2026-08-11): la
  // copia local que vivia aqui (`resolveLevelNInline`) daba el MISMO resultado
  // pero ignoraba `error` de ambas consultas por completo -- un fallo real de
  // BD (RLS, columna movida, timeout) se leia igual que "atleta sin niveles" y
  // caia en silencio al default N5, sin log ni rastro. La canonica SI hace
  // `console.warn` en cada camino de fallback, para que el error se vea en vez
  // de tragarse. Cast: esta funcion recibe `SupabaseLike` (duck-typed, para
  // aceptar tanto el cliente SSR real como el mock de test/harness de
  // service-role) y `resolveLevelN` pide el tipo concreto `SupabaseClient` --
  // mismo patron de cast que ya usan sus propios tests
  // (resolve-athlete-context.test.ts) para pasarle un mock.
  const levelN = await resolveLevelN(supabase as unknown as SupabaseClient, athleteId);

  // Carreras que cuentan (con grupo, las del grupo): lib/grupos/pertenencia.ts.
  const { data: events } = await leerObjetivosEfectivos(
    supabase,
    athleteId,
    "distance, periodization_id, sport, event_date",
  );
  const evRows = (events ?? []) as Array<{
    id?: string | null;
    distance: string | null;
    periodization_id: string | null;
    sport: string | null;
    event_date: string | null;
    ventana?: VentanaDeCarrera;
  }>;
  // Evento objetivo del plan por proximidad de fecha (selectPlanTargetEvent,
  // lib/periodization/resolve-target-event.ts) -- mismo criterio que
  // createPeriodization/reseedPlanZoneTargets; antes caia a evRows[0]
  // arbitrario, lo que podia sembrar horas/volumen con la distancia/modalidad
  // de un evento equivocado del atleta.
  const linked = selectPlanTargetEvent(evRows, periodizationId, planStartDate, planEndDate);
  // Las demás carreras que cuentan (no la objetivo: ni por id ni por fecha).
  const carrerasEnElPlan: CarreraEnElPlan[] = evRows.flatMap((e) =>
    e.ventana && e.event_date && e !== linked && e.event_date !== linked?.event_date
      ? [{ id: e.id ?? null, event_date: e.event_date, ventana: e.ventana }]
      : [],
  );
  const distance = (linked?.distance ?? "custom") as EventDistance;

  // FICHA del atleta. Se lee AQUÍ —antes que nada— porque de ella cuelgan las
  // dos cosas que dimensionan el plan: la MODALIDAD (qué disciplinas se
  // reparten) y las HORAS (cuántas). Estaba 15 líneas más abajo y por eso la
  // modalidad se resolvía sin ella.
  const { data: ath } = await supabase
    .from("athletes")
    .select("modality, weekly_hours_target, includes_gym, available_days, min_weekly_hours, max_weekly_hours")
    .eq("id", athleteId)
    .maybeSingle();
  const athRow = ath as {
    modality: string | null;
    weekly_hours_target: number | null;
    includes_gym: boolean | null;
    available_days: number[] | null;
    min_weekly_hours?: number | null;
    max_weekly_hours: number | null;
  } | null;

  // MODALIDAD: manda la FICHA, el evento afina (decisión del entrenador
  // 2026-08-29, `resolverModalidad` en modalidad.ts). Hasta hoy salía SOLO del
  // evento — `resolveModality(linked?.sport, distance)` — y `athletes.modality`
  // no se leía en NINGÚN punto de lib/periodization/*: a un corredor puro sin
  // evento vinculado se le sembraba un reparto de horas de triatlón, en
  // silencio. El aviso al coach (`modalidad_asumida` / `modalidad_contradictoria`)
  // lo emite computePlanWarnings desde fillFotoGridCore, que resuelve la misma
  // modalidad con la misma función y por tanto no puede divergir de esta.
  const modality: Modality = resolverModalidad({
    fichaModality: athRow?.modality,
    eventSport: linked?.sport,
    eventDistance: linked?.distance,
  }).modality;
  const weakest = modality === "triathlon" ? await resolveWeakestDiscipline(supabase, athleteId) : null;

  // D-A: sesgo del limitador proporcional a la brecha (solo aplica en reparto
  // real de 3 disciplinas - triatlon). Sin limitador declarado o sin niveles
  // suficientes, computeLimiterVolumeBonus (llamado dentro de
  // resolveDisciplineHours) devuelve bonus=0 y lo dice en el rationale (R4).
  const declaredLimiter: Discipline | "none" = modality === "triathlon"
    ? await resolveDeclaredLimiter(supabase, athleteId)
    : "none";
  const disciplineLevels: Partial<Record<Discipline, number>> = modality === "triathlon"
    ? await resolveDisciplineLevels(supabase, athleteId)
    : {};

  // Weekly-hours budget: the athlete's own target drives the HOURS dimension
  // (never derived from level; resolveDisciplineHours falls back by tier if null).
  // La ficha (`athRow`) ya se leyó arriba, junto con la modalidad. Es el valor
  // POR DEFECTO: cada bloque puede fijar las suyas (`mesocycles.weekly_hours_
  // target`, NULL = hereda) y se resuelven por bloque con `horasDelBloque`,
  // más abajo, ya con los mesociclos leídos.
  //
  // Con GRUPO, el grupo fija días y horas de referencia (salvo la excepción
  // `dias_horas_propios`): `horasDelBloque`/`diasDelAtleta` lo resuelven con
  // `quienManda`, el resolvedor único. Pertenencia fail-soft: sin grupos ⇒ null.
  const pertenencia = await fetchPertenencia(supabase, athleteId);
  const diasEfectivosDelAtleta = diasDelAtleta(athRow?.available_days, pertenencia).dias;
  const includesGym = athRow?.includes_gym ?? false;
  // Techo declarado: la semana IMPACTO (la cima de la rampa, rampa-del-ciclo.ts) puede superar la
  // referencia (es su semana pico), pero NUNCA el máximo (P2 it01:
  // max_weekly_hours existía y nadie lo consultaba). El máximo de QUIEN MANDA,
  // resuelto con su referencia (`horasDelAtleta`, los tres juntos): con grupo y
  // sin excepción, el del grupo — hasta el 16-oct era el de la ficha aunque
  // las horas fueran las del grupo (15 h del grupo recortadas a los 13 h de la
  // ficha). Un 0 no es un techo (no se puede re-escalar a nada).
  const maximoQueManda = horasDelAtleta(athRow, pertenencia).maximo;
  const maxWeeklyHours = maximoQueManda != null && maximoQueManda > 0 ? maximoQueManda : null;
  // Capacidad real de la agenda: días disponibles × 2 (tope del scheduler).
  // El conteo de sesiones se capará a esto (capSessionsByDays) para que la
  // foto nunca prescriba más de lo colocable en el calendario (P1 it01).
  const availableDaysCount = diasEfectivosDelAtleta ? diasEfectivosDelAtleta.length : 7;
  // J3 · EL PLAN RESPIRA: los días disponibles son un TECHO que el atleta
  // ofrece, no una cuota a agotar. El seed dimensiona TODA la semana sobre
  // min(disponibles, techo de doctrina) — ≥2 días de descanso, Ristolainen
  // 2014 — y cuando eso recorta (7→5, 6→5) lo AVISA más abajo, nunca en
  // silencio. La regla vivía escrita en doctrina-gimnasio.ts sin un solo
  // caller (cuarta aparición del patrón «motor que nadie llama»).
  const diasEfectivos = diasEfectivosDeEntreno(availableDaysCount);

  // 3. Mesocycles (phase) → microcycles.
  const { data: mesos } = await supabase
    .from("mesocycles")
    .select("id, phase_id, coach_limiter_discipline, weekly_hours_target")
    .eq("periodization_id", periodizationId);
  const mesoRows = (mesos ?? []) as Array<{
    id: string;
    phase_id: number;
    /** Override del limitador para este bloque; NULL = hereda la ficha. */
    coach_limiter_discipline?: string | null;
    /** Override de las horas semanales para este bloque; NULL = hereda la ficha. */
    weekly_hours_target?: number | null;
  }>;
  if (mesoRows.length === 0) return { ok: false, error: "La periodización no tiene mesociclos." };
  const mesoIds = mesoRows.map((m) => m.id);

  // HORAS DE CADA BLOQUE: las del bloque si el entrenador las fijó y, si no,
  // las de la ficha (`horasDelBloque`, la regla única). Hasta el 12-oct este
  // sembrado leía SOLO la ficha y las horas del bloque, que la pantalla deja
  // editar y enseña, no movían el volumen.
  //
  // Dial volume_vs_intensity → PRESUPUESTO DE HORAS. Hasta it04 el dial solo
  // movía el %zona y el nombre mentía (P2 persistente): "volume_vs_intensity" a
  // −1 debe QUITAR volumen (más intensidad), a +1 AÑADIR volumen. Aquí toca las
  // horas ±12%; el énfasis de zona lo sigue moviendo applyZoneEmphasis (ejes
  // distintos, se componen). Solo sobre horas DECLARADAS (ficha o bloque; sobre
  // el fallback prudente no se aplica). [heuristica] ±12% de ingeniería.
  const horasDeclaradasPorMeso = new Map(
    mesoRows.map((m) => [m.id, horasDelBloque(m.weekly_hours_target, athRow, pertenencia).horas] as const),
  );
  let factorDialHoras = 1;
  if ([...horasDeclaradasPorMeso.values()].some((h) => h != null)) {
    const { data: dialRow } = await supabase
      .from("coach_dial_overrides")
      .select("value")
      .eq("plan_id", periodizationId)
      .eq("dial_name", "volume_vs_intensity")
      .maybeSingle();
    const dial = (dialRow as { value: number } | null)?.value;
    if (dial != null && Number.isFinite(dial) && dial !== 0) {
      factorDialHoras = 1 + Math.max(-1, Math.min(1, dial)) * 0.12;
    }
  }
  const weeklyHoursByMeso = new Map(
    [...horasDeclaradasPorMeso].map(([id, h]) => [
      id,
      h == null ? null : Math.round(h * factorDialHoras * 100) / 100,
    ] as const),
  );

  const { data: phases } = await supabase.from("training_phases").select("id, code");
  const phaseCodeById = new Map<number, string>(
    ((phases ?? []) as Array<{ id: number; code: string }>).map((p) => [p.id, p.code]),
  );
  // UNA sola fase por mesociclo para TODO lo que se siembra aquí — horas de
  // resistencia, sesiones y gimnasio. El gimnasio usaba antes su propio
  // vocabulario (`MotorPhase`), que colapsa "mantenimiento" -> "base" y por eso
  // necesitaba un parámetro extra para no heredar el máximo de la tabla; con la
  // doctrina de gimnasio leyendo `PlanPhase` directamente, ese rodeo desaparece.
  const phaseByMeso = new Map(
    mesoRows.map((m) => [m.id, planPhaseFromTrainingPhaseCode(phaseCodeById.get(m.phase_id))] as const),
  );
  // LIMITADOR EFECTIVO de cada bloque: el override del bloque si lo hay y, si
  // no, el de la ficha — `resolveEffectiveLimiterDiscipline`, la MISMA
  // precedencia que la siembra de zona, la foto y el recálculo de diales.
  // Hasta el 12-oct el sesgo de HORAS usaba siempre el de la ficha e ignoraba
  // el del bloque. Solo en triatlón: en el resto no hay reparto entre tres.
  const limiterByMeso = new Map(
    mesoRows.map((m) => [
      m.id,
      modality === "triathlon"
        ? resolveEffectiveLimiterDiscipline((m.coach_limiter_discipline ?? null) as Discipline | null, declaredLimiter)
        : ("none" as const),
    ] as const),
  );

  const { data: discs } = await supabase.from("disciplines").select("id, code");
  const discIdByCode = new Map<string, number>(
    ((discs ?? []) as Array<{ id: number; code: string }>).map((d) => [d.code, d.id]),
  );

  const { data: micros } = await supabase
    .from("microcycles")
    .select("id, mesocycle_id, microcycle_type, week_start")
    .in("mesocycle_id", mesoIds);
  const microRows = (micros ?? []) as Array<{ id: string; mesocycle_id: string; microcycle_type: string | null; week_start: string | null }>;
  if (microRows.length === 0) return { ok: false, error: "La periodización no tiene microciclos." };

  // AVISO del recorte de días (J3) — al canal de siempre, UNA vez por plan.
  // Se emite desde aquí (y no desde fillFotoGridCore) para que TODOS los
  // caminos que siembran volumen lo lleven: macro accept, "Rellenar foto",
  // clonado, plantillas y drift. `appendPlanWarning` es un upsert por
  // (periodization_id, code), así que re-sembrar no duplica; y cuando el
  // recorte desaparece (el atleta pasa a declarar ≤ techo) el aviso se RETIRA
  // — mismo patrón que `syncDayAvailabilityWarning`. No-fatal por contrato:
  // un fallo del aviso jamás bloquea la siembra (hay fakes/harnesses sin
  // `.upsert`/`.delete`, y el aviso es el rastro, no el dato).
  try {
    const avisoDias = trainingDaysCappedWarning({
      diasDisponibles: availableDaysCount,
      diasUsados: diasEfectivos.dias,
      declarados: diasEfectivosDelAtleta != null,
    });
    if (avisoDias) {
      const wErr = await appendPlanWarning(supabase, periodizationId, avisoDias);
      if (wErr) console.error("[seedPlanVolumeCore] plan_warnings", wErr);
    } else {
      await supabase
        .from("plan_warnings")
        .delete()
        .eq("periodization_id", periodizationId)
        .eq("code", DIAS_ENTRENO_RECORTADOS_CODE);
    }
  } catch (err) {
    console.error("[seedPlanVolumeCore] aviso dias_entreno_recortados", err);
  }

  // RAMPA PROGRESIVA intra-mesociclo: factor de HORAS por semana según su
  // posición en el bloque (cargas +4 % por semana con la suya, la subida del plan, rampa-del-ciclo.ts → 0.70 (REC de un 3+1)),
  // re-anclado a media(no-deload)=1.0 para preservar el presupuesto. Reemplaza
  // el factor plano por tipo que hacía que todas las semanas de carga salieran
  // idénticas. Fuente: mesocycle-progression.ts (forma [heuristica]; onda>plano
  // [evidencia] Hellard 2017); la profundidad de la descarga, de
  // factor-de-descarga.ts, con el ajuste del entrenador por bloque
  // (`mesocycles.deload_factor`, fail-soft sin su migración).
  const cicloDeRecuperacion = await fetchCicloDeRecuperacion(supabase, periodizationId);
  const [mesosConFactor, subidaDelPlan] = await Promise.all([
    conFactoresDeDescarga(supabase, mesoRows),
    // La subida por semana de carga del plan (o de su plan de grupo); fail-soft.
    leerSubidaDelPlan(supabase, periodizationId),
  ]);
  const weekPlans = resolveWeekPlansByMicrocycle(
    mesosConFactor.map((m) => ({ id: m.id, phase: phaseByMeso.get(m.id) ?? "base", factorDescarga: m.factorDescarga })),
    microRows,
    { cicloSemanasDeCarga: cicloDeRecuperacion?.semanasDeCarga ?? null, subidaPorSemana: subidaDelPlan },
  );
  // HORAS A MANO de una semana suelta (la celda «Horas» del mapa de temporada,
  // `microcycles.planned_hours_override`): mandan sobre lo calculado.
  // Fail-soft: sin la columna, ninguna.
  const horasAManoPorMicro = (await leerHorasAMano(supabase, microRows.map((m) => m.id))).porSemana;

  // 4. Resolve per microcycle (phase × type factor) → desired rows.
  //    FREQUENCY: planned_sessions_count (sessions resolver).
  //    HOURS:     planned_duration_s = weekly_hours × %time[disc][phase] × factor.
  // Fill-empty (don't clobber coach edits) is enforced in SQL by the RPC.
  const rows: Array<{
    microcycle_id: string;
    discipline_id: number;
    planned_sessions_count: number | null;
    planned_duration_s: number | null;
  }> = [];
  const seeded = new Set<string>();

  // Disciplinas que llevan una SESIÓN LARGA (rodaje/salida larga: el "día largo"
  // que build-week-schedule reserva al finde). En triatlón/duatlón = bici +
  // carrera (en días distintos); en mono-deporte, la única disciplina. Su
  // DURACIÓN escala con la DISTANCIA del objetivo (resolveLongSessionDuration),
  // no con el nivel — que gobierna frecuencia/complejidad, no la duración firma.
  const longDisciplines: Discipline[] =
    modality === "running" ? ["carrera"]
    : modality === "cycling" ? ["ciclismo"]
    : modality === "swimming" ? ["natacion"]
    : ["ciclismo", "carrera"]; // triatlón / duatlón (duatlón no nada)
  const longSessionTargets: LongSessionTarget[] = [];

  // REPARTO DEL GIMNASIO: lo que se cede semana a semana, acumulado para todo
  // el plan. Empieza a CERO en todas sus cuentas, y con una agenda holgada se
  // queda a cero — que es lo que hace que los cuatro avisos de cesión puedan no
  // dispararse (ver `hayCesiones`).
  const cesionesGimnasio = cesionesGimnasioVacias();

  for (const mc of microRows) {
    const phase = phaseByMeso.get(mc.mesocycle_id) ?? "base";
    // Presupuesto de ESTE bloque (override o ficha, ya con el dial); `null` =
    // nadie lo declaró y resolveDisciplineHours usa el fallback por nivel.
    const weeklyHours = weeklyHoursByMeso.get(mc.mesocycle_id) ?? null;
    const wp = weekPlans.get(mc.id);
    // Factor de SESIONES: por tipo de semana (mismas sesiones en las de carga;
    // menos en REC). El nº de sesiones no ondula con la rampa fina — "mismas
    // sesiones, volumen creciente" (comportamiento de entrenador; el riesgo real
    // está en el pico de sesión, no en el conteo — Frandsen 2025 [evidencia]).
    const sessionFactor = wp
      ? (MICROCYCLE_TYPE_FACTORS[wp.type] ?? 1.0)
      : mc.microcycle_type != null
        ? (MICROCYCLE_TYPE_FACTORS[mc.microcycle_type] ?? 1.0)
        : 1.0;
    // Factor de HORAS: rampa progresiva re-anclada (posición en el mesociclo).
    // CARRERAS INTERMEDIAS (la liga A cada 3-4 semanas): sus días de
    // afinamiento y de transición —SOLO los que el entrenador fijó carrera a
    // carrera; sin fijar, la semana queda como está («solo si fijo los días»,
    // 14-oct)— recortan las horas de la semana en la que caen
    // (lib/carreras/ventana-de-carrera.ts). La carrera objetivo no: su
    // afinamiento y su transición son bloques del macro.
    const efectoCarreras = mc.week_start
      ? efectoDeCarrerasEnLaSemana(mc.week_start, carrerasEnElPlan, null)
      : null;
    const hoursFactor = (wp?.hoursFactor ?? sessionFactor) * (efectoCarreras?.factor ?? 1);
    // La larga lleva su propio paso dentro del ciclo (+7,5 % por semana de
    // carga, `WeekPlan.factorLarga`, rampa-del-ciclo.ts), con el mismo efecto
    // de las carreras de la semana.
    const longFactor = (wp?.factorLarga ?? wp?.hoursFactor ?? sessionFactor) * (efectoCarreras?.factor ?? 1);
    const sessions = resolveWeeklySessionsByDiscipline({
      modality,
      distance,
      phase,
      level_n: levelN,
      weakest_discipline: weakest,
    });
    const hours = resolveDisciplineHours({
      modality,
      distance,
      phase,
      weekly_hours: weeklyHours,
      level_n: levelN,
      micro_type_factor: hoursFactor,
      limiter_discipline: limiterByMeso.get(mc.mesocycle_id) ?? declaredLimiter,
      levels_by_discipline: disciplineLevels,
    });
    // Horas puestas a mano para ESTA semana: la semana suma esas, en la misma
    // proporción entre disciplinas (sesgo del limitador incluido). Mandan sobre
    // la rampa, la descarga, las carreras y el techo declarado: las fijó él.
    const horasAMano = horasAManoPorMicro.get(mc.id);
    if (horasAMano != null) {
      const escaladas = horasALaSemana(
        Object.fromEntries(DISCIPLINES.map((d) => [d, hours[d] ?? 0])) as Record<Discipline, number>,
        horasAMano,
        timeShareFor(modality, distance, phase),
      );
      for (const d of DISCIPLINES) hours[d] = escaladas[d];
    }
    // Clamp al techo declarado: si la semana (rampa incluida) supera
    // max_weekly_hours, se re-escala TODO el reparto proporcionalmente.
    if (maxWeeklyHours != null && horasAMano == null) {
      const weekTotal = DISCIPLINES.reduce((a, d) => a + (hours[d] ?? 0), 0);
      if (weekTotal > maxWeeklyHours) {
        const scale = maxWeeklyHours / weekTotal;
        for (const d of DISCIPLINES) hours[d] = (hours[d] ?? 0) * scale;
      }
    }

    // Cap por agenda: el total semanal nunca supera días_disponibles × maxPerDay.
    // En el TAPER, maxPerDay=1 (1 sesión/día, algo más largas): afilar con 6
    // micro-sesiones de ~28 min en 4 días no es realista — la semana de
    // afilamiento reduce frecuencia, no la multiplica (P2 it03, sprint novato).
    const scaledByDisc = {} as Record<Discipline, number>;
    for (const disc of DISCIPLINES) {
      scaledByDisc[disc] = Math.max(0, Math.round(sessions[disc] * sessionFactor));
    }
    const maxPerDay = phase === "taper" ? 1 : 2;

    // ── GIMNASIO: LOS DOS DIALES DEL ENTRENADOR ──────────────────────────────
    // «Se puede ajustar la carga de gimnasio en función de las horas: uno, dos
    //  o tres días máximo de gym a la semana, y en función de la parte de la
    //  temporada» (2026-08-16). Los dos diales viven juntos en
    // `sesionesDeGymPorSemana` (doctrina-gimnasio.ts) con su procedencia; aquí
    // solo se le pasan los datos del atleta y de la semana.
    //
    // HORAS: se usa el presupuesto REAL del atleta y, si no lo declaró, el
    // MISMO fallback que ya usa el reparto de horas de resistencia
    // (`fallbackWeeklyHours`) — no un cero que colapsaría el dial al escalón
    // más bajo por un dato ausente. El plan ya avisa de la suposición
    // (`horas_asumidas`).
    //
    // FASE: `phase` es la PlanPhase ya resuelta arriba en este mismo bucle
    // para las horas de resistencia, y SÍ distingue "maintenance" — que es
    // justo lo que MotorPhase no puede (phase-map.ts colapsa mantenimiento ->
    // base, fix motores-duplicados 2026-08-11).
    const gymInput = {
      horasSemanales: weeklyHours ?? fallbackWeeklyHours(modality),
      fase: phase,
      incluyeGym: includesGym,
      tipoMicrociclo: mc.microcycle_type,
    };
    const gymPedido = sesionesDeGymPorSemana(gymInput);
    const gymMinimo = minimoDeGymPorSemana(gymInput);

    // ── ORDEN DE CESIÓN cuando resistencia + gimnasio no caben ───────────────
    // Antes esto era una sola línea: `capSessionsByDays(..., gymSessions)`, que
    // reservaba un hueco entero por sesión de gimnasio y hacía ceder SIEMPRE la
    // FRECUENCIA de resistencia manteniendo las horas — es decir, menos
    // sesiones y más largas. El entrenador lo rechazó («hacer menos sesiones
    // pero más largas es pésimo») y dictó un orden: (a) la fuerza comparte día
    // con una sesión suave, (b) se recorta el gimnasio al suelo de la fase,
    // (c) se recortan horas 10-20% preservando intensidad, (d) solo entonces
    // baja la frecuencia — y con aviso. `repartirSemana` lo aplica entero;
    // `capSessionsByDays` sigue siendo el mecanismo del paso (d), dentro.
    const totalResistenciaPedida = DISCIPLINES.reduce((a, d) => a + scaledByDisc[d], 0);
    const reparto = repartirSemana({
      sesionesResistencia: scaledByDisc,
      gymPedido,
      gymMinimo,
      // J3: los días EFECTIVOS (min(declarados, techo de doctrina)), no los
      // declarados a secas — repartirSemana capa igual por dentro (defensa en
      // profundidad), pero pasar los efectivos mantiene coherentes esta capa
      // y la estimación de suaves de abajo.
      diasDisponibles: diasEfectivos.dias,
      maxPorDia: maxPerDay,
      // Cota inferior de sesiones SUAVES (Z1/Z2), las únicas con las que la
      // fuerza puede compartir día sin comprometerlas (Doma & Deakin 2014).
      // Se deriva del techo de duras por agenda que ya usa el reparto de zonas
      // (`topeSesionesDurasPorAgenda`, fuente única con foto-fill.ts) — sobre
      // los días EFECTIVOS. PENDIENTE (carril J1, en obra): la LISTA de días
      // que reparte el scheduler (`buildWeekSchedule`/`scheduleWeek` y la
      // colocación de fuerza) aún recibe los días declarados crudos; hasta que
      // ese carril cablee el mismo techo, el CONTEO ya no desborda 5×2 pero la
      // colocación puede esparcirlo en más días.
      sesionesCompartibles: sesionesSuavesEstimadas(
        totalResistenciaPedida,
        topeSesionesDurasPorAgenda(diasEfectivos.dias, longDisciplines.length),
      ),
    });
    acumularCesiones(cesionesGimnasio, reparto.cesiones);
    const cappedByDisc = reparto.sesionesResistencia;
    const gymSessions = reparto.gym;

    // (c) RECORTE DE HORAS — APLICADO, no solo calculado. Es lo que impide que
    // el recorte de frecuencia del paso (d) alargue las sesiones que quedan
    // (Frandsen 2025: +10% sobre la más larga de los últimos 30 días → HR de
    // lesión 1,64). `factorHoras` vale 1 —y esto no hace nada— siempre que la
    // semana quepa sin bajar frecuencia, que es el caso normal.
    if (reparto.factorHoras < 1) {
      for (const d of DISCIPLINES) hours[d] = (hours[d] ?? 0) * reparto.factorHoras;
    }

    for (const disc of DISCIPLINES) {
      const discId = discIdByCode.get(disc);
      if (discId == null) continue;
      const scaledSessions = cappedByDisc[disc] ?? 0;
      const durationS = Math.max(0, Math.round(hours[disc] * 3600));
      if (scaledSessions <= 0 && durationS <= 0) continue;
      rows.push({
        microcycle_id: mc.id,
        discipline_id: discId,
        planned_sessions_count: scaledSessions > 0 ? scaledSessions : null,
        planned_duration_s: durationS > 0 ? durationS : null,
      });
      seeded.add(mc.id);
    }

    // LARGO por disciplina: duración objetivo de la sesión firma esta semana,
    // escalada a la DISTANCIA del objetivo y progresando por bloque hasta el pico
    // (fase × rampa hoursFactor), capada por las horas semanales de la disciplina
    // (el largo es una tajada de ese presupuesto, no un extra). Corrige la raíz
    // del veredicto it13: el largo dejaba de crecer porque heredaba la duración
    // del bloque de catálogo, indexado al NIVEL. Las horas semanales NO cambian
    // (mismo presupuesto y reparto); esto es un objetivo adicional que la capa de
    // asignación consume para dimensionar el rodaje/salida larga real.
    for (const disc of longDisciplines) {
      const weeklyHoursDisc = hours[disc] ?? 0;
      const weeklySessionsDisc = cappedByDisc[disc] ?? 0;
      if (weeklyHoursDisc <= 0 || weeklySessionsDisc <= 0) continue;
      const longInput = {
        modality,
        distance,
        discipline: disc,
        phase,
        weekly_discipline_hours: weeklyHoursDisc,
        weekly_sessions: weeklySessionsDisc,
        micro_type_factor: longFactor,
      };
      const longS = resolveLongSessionDuration(longInput);
      if (longS > 0) {
        longSessionTargets.push({
          microcycle_id: mc.id,
          discipline: disc,
          duration_s: longS,
          max_s: Math.max(longS, resolveLongSessionCeiling(longInput)),
        });
      }
    }

    // GYM: la fila de fuerza. El CONTEO (`gymSessions`) sale del reparto de
    // arriba (`repartirSemana`), que ya aplicó los dos diales del entrenador y
    // el orden de cesión — puede ser MENOR que `gymPedido` si hubo que
    // recortarlo para que la semana cupiera (paso b), y eso se avisa.
    // `planned_duration_s = null` en v1 (la fila solo muestra nº de sesiones).
    if (gymSessions > 0) {
      const gymDiscId = discIdByCode.get("gimnasio");
      if (gymDiscId != null) {
        rows.push({
          microcycle_id: mc.id,
          discipline_id: gymDiscId,
          planned_sessions_count: gymSessions,
          planned_duration_s: null,
        });
        seeded.add(mc.id);
      }
    }
  }

  // D-A: rationale del sesgo del limitador para este seed (comparte
  // gap_normalizado/rationale con las N fases; el share de referencia solo
  // afecta al pp exacto, no al veredicto applied/rationale). Ausente en
  // mono-deporte (declaredLimiter siempre "none" ahí).
  const REFERENCE_SHARE = { natacion: 1 / 3, ciclismo: 1 / 3, carrera: 1 / 3 };
  const limiterRationale =
    modality === "triathlon"
      ? computeLimiterVolumeBonus(REFERENCE_SHARE, declaredLimiter, disciplineLevels).rationale
      : undefined;

  // Cesiones del reparto del gimnasio: solo se devuelven si hubo alguna. Un
  // objeto con todo a cero significaría lo mismo, pero `undefined` deja el
  // contrato explícito para el caller: NADA que avisar (ver `hayCesiones`).
  const cesionesResultado = hayCesiones(cesionesGimnasio) ? cesionesGimnasio : undefined;

  if (rows.length === 0) {
    return {
      ok: true,
      seededMicrocycles: 0,
      rows: 0,
      limiterRationale,
      longSessionTargets,
      cesionesGimnasio: cesionesResultado,
    };
  }

  // 5. Privileged fill-empty upsert via the SECURITY DEFINER RPC. Runs as the
  // function owner (bypasses RLS + the authenticated role's statement_timeout
  // that was silently cancelling this write), so NO service_role key is needed
  // in the app runtime. The RPC re-checks coach ownership in SQL.
  const { data: written, error } = await supabase.rpc("seed_microcycle_plan_volume", {
    p_periodization_id: periodizationId,
    p_coach_id: coachId,
    p_rows: rows,
    p_overwrite: mode === "overwrite",
  });
  if (error) return { ok: false, error: error.message };

  return {
    ok: true,
    seededMicrocycles: seeded.size,
    rows: typeof written === "number" ? written : Number(written ?? 0),
    limiterRationale,
    longSessionTargets,
    cesionesGimnasio: cesionesResultado,
  };
}
