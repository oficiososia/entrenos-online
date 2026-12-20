/**
 * foto-fill-core.ts — Testable core of the deterministic "Rellenar foto" action.
 *
 * No `server-only`, no `revalidatePath`: takes a Supabase-like client so it can
 * be driven by the SSR client (the server action) AND by the service-role client
 * (the integration harness) for real end-to-end verification.
 *
 * The thin server wrapper lives in app/(app)/periodization/[id]/foto-actions.ts
 * (fillFotoGrid) and only adds auth + revalidation.
 */

import { fetchPertenencia, type PertenenciaAGrupo } from "@/lib/grupos/pertenencia";
import { leerObjetivosEfectivos } from "@/lib/carreras/leer-carreras";
import {
  computeZoneDistribution,
  type FotoFillWeekInput,
} from "./foto-fill";
import { disciplinesForModality, resolverModalidad } from "./modalidad";
import { selectPlanLinkedEvent } from "./resolve-target-event";
import { distanceToBand } from "./zone-emphasis";
import { composeDisciplineIntentHooks } from "./discipline-intent-bias";
import {
  clampQualityEmphasis,
  type BlockDisciplineIntent,
  type IntentDisciplineCode,
  type QualityBand,
} from "./discipline-intent";
import { getAllPhaseDirectives } from "./phase-directive";
import { isMissingColumnError, isMissingRelationError } from "@/lib/errores-de-esquema";
import {
  seedPlanVolumeCore,
  resolveDeclaredLimiter,
  resolveDisciplineLevels,
  type SupabaseLike as SeedSupabaseLike,
  type LongSessionTarget,
} from "./seed-plan-volume-core";
import { seedTargetTssCore } from "./seed-target-tss-core";
import { resolverHorizonte } from "./doctrina-horizonte";
import { horizonteActivoDelPlan } from "./horizonte-del-plan";
import { isWeekLived } from "./plan-temporal-state";
import { todayIso } from "./utils";
import { resolverAlcanceMaterializacion } from "./horizonte-materializacion";
import { fetchCicloDeRecuperacion } from "./ciclo-de-recuperacion";
import { resolveWeekPlansByMicrocycle } from "./mesocycle-progression";
import {
  planPhaseFromTrainingPhaseCode,
  resolveEffectiveLimiterDiscipline,
  type Discipline,
} from "./discipline-volume";
import { computePlanWarnings, persistPlanWarnings, generatedContentWarning, generatedNewSessionsWarning, appendPlanWarning, schedulerAdjustedWarning, levelGapWarning, noLadderBlockWarning, repeatedWorkoutWarning, catalogAssignmentFailedWarning, calendarCoverageGapDetail, restrictionContentAdjustedWarning, gymSharedDayWarning, gymTrimmedWarning, volumeTrimmedWarning, frequencyTrimmedWarning, type CalendarCoverageWeek, type SchedulerAdjustments } from "./plan-warnings";
import { diasDelAtleta, horasDelAtleta, horasDelBloque } from "./horas-del-bloque";
import { assignCatalogWorkouts } from "./assign-catalog-workouts";
import { buildPathBOption } from "./path-b-wiring";
import { assignStrengthSessions, type WeekSchedule } from "./assign-strength-sessions";
import { isStrengthDoseTitle } from "./strength-volume";
import { computeRestrictionWarnings, ENGINE_ENFORCED_RESTRICTION_KINDS, type EngineConstraints } from "@/lib/athletes/injuries";
import { loadEngineConstraints } from "@/lib/athletes/injuries-queries";
import { ctlAnclaDeHoy } from "./ctl-de-hoy";
import { leerMiniSemanasDelPlan } from "./mini-semana-queries";
import type { SesionTipo } from "./mini-semana";
import { fotoDelPlanConLasMiniSemanas } from "./motor-de-la-mini-semana";

export type FillFotoMode = "fill-empty" | "overwrite";

export type FillFotoResult =
  | {
      ok: true;
      filledMicrocycles: number;
      cells: number;
      /** Rows written to microcycle_plan_volume (hours/sessions). 0 if no coachId. */
      planVolumeRows: number;
      /** Microcycles whose target_tss (PLANNED TSS) was written. 0 when no methodology/range. */
      tssRows: number;
      /** Capa 3: workout_assignments creadas enlazando cada sesión con un entreno. */
      assignmentsCreated?: number;
      /** De esas asignaciones, cuántas son GENERADAS (adaptadas de zona adyacente, provisionales). */
      assignmentsGenerated?: number;
      /** Sesiones que NO se pudieron enlazar ni generar (disciplina sin catálogo). Debe ser 0. */
      assignmentsUnresolved?: number;
      /**
       * Fase 2b: asignaciones de FUERZA creadas (workout_id null + dosis en
       * `custom_description`). `undefined` cuando el paso no llegó a correr;
       * 0 cuando el atleta no hace gimnasio o ya estaban puestas.
       */
      strengthAssignmentsCreated?: number;
      /**
       * P0 (§ "QUÉ SE BORRA Y QUÉ NO" de assign-catalog-workouts.ts):
       * asignaciones planificadas del alcance que NO eran del motor y por tanto
       * NO se tocaron — trabajo del coach o de la IA. Antes este número era
       * siempre 0 porque el rellenado se lo llevaba todo por delante.
       */
      assignmentsPreserved?: number;
      /**
       * Celdas de `microcycle_zone_distribution` marcadas `is_manual_override`
       * que esta pasada NO tocó (ni borró ni reescribió). `undefined` cuando la
       * columna todavía no existe en la BD (migración
       * 20260809120000 sin aplicar) — ver `readZoneOverrideKeys`.
       */
      zoneOverridesPreserved?: number;
      /**
       * GUARDA DEL PASADO (J8 — assign-catalog-workouts.ts § GUARDA DEL
       * PASADO): semanas VIVIDAS que quedaron fuera del alcance del CALENDARIO
       * en esta pasada (las que quitó esta capa + las que quitara el propio
       * motor). Es lo que el toast debe decir cuando «Regenerar» cae sobre un
       * plan con historia. `undefined` = la Capa 3 ni llegó a correr.
       */
      semanasVividasExcluidas?: number;
      /**
       * GUARDA DEL PASADO: días ya vividos de la semana EN CURSO que el motor
       * dejó intactos (ni borró ni escribió). Ver AssignResult.
       */
      diasVividosExcluidos?: number;
      /**
       * SEMANAS DEL ENTRENADOR (semanas-del-entrenador.ts): semanas que el
       * motor NO tocó porque ya tenían algún entreno suyo. Es el «salté N
       * semanas tuyas» del toast. `undefined` = la Capa 3 no llegó a correr.
       */
      semanasDelEntrenadorExcluidas?: number;
      /** `week_start` de esas semanas, ordenados, para poder nombrarlas. */
      semanasDelEntrenadorWeekStarts?: string[];
    }
  | { ok: false; error: string };

export interface SupabaseLike extends SeedSupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

export interface FillFotoOptions {
  /**
   * Microciclos cuyo CALENDARIO (`workout_assignments`) puede rehacer esta
   * llamada. Ausente = los que esta pasada rellena (en "overwrite", todos).
   *
   * Existe porque no todo disparo del rellenado cambia el plan entero: guardar
   * los targets de UNA semana (`upsertMicrocycleZoneTargets`) o aceptar un
   * objetivo de UN tramo (`acceptPeriodObjective`) no tiene por qué rehacer el
   * calendario de las otras 50. Acota SOLO el calendario, NO la rejilla:
   *   - la rejilla (`microcycle_zone_distribution`) se sigue recomputando con
   *     TODAS las semanas del plan porque `computeZoneDistribution` usa la
   *     POSICIÓN de la semana en el array como semilla de su rotación
   *     determinista (foto-fill.ts:672) — trocearla cambiaría los valores;
   *   - los recomputos deterministas (horas, TSS, tipado) dan lo mismo semana a
   *     semana, así que las semanas fuera del alcance conservan exactamente la
   *     rejilla que ya tenían y su calendario no queda desfasado.
   *
   * Quien SÍ cambia el plan entero (los diales: `volume_vs_intensity` mueve el
   * presupuesto de horas ±12% de todo el plan en
   * seed-plan-volume-core.ts:313-326, y con él el nº de sesiones de cada
   * semana) NO debe pasar esto: ahí el re-render completo es correcto, y lo que
   * protege el trabajo del coach es el criterio de propiedad de
   * `isEngineSeededAssignment`.
   */
  calendarMicrocycleIds?: readonly string[];
  /**
   * «RELLENAR DESDE LA SEMANA X» — `week_start` (`YYYY-MM-DD`, un lunes) de la
   * primera semana que esta pasada puede ESCRIBIR. Las anteriores no se tocan:
   * ni su rejilla ni su calendario. Ausente = todo el plan (lo de siempre).
   *
   * A diferencia de `calendarMicrocycleIds`, acota TAMBIÉN la rejilla: quien
   * pide «desde la semana 3» espera que las semanas 1-2 (las que hizo a mano)
   * se queden como están, también en la Foto. Trocear la ESCRITURA no cambia
   * los valores: `computeZoneDistribution` sigue viendo el plan entero (la
   * semilla de su rotación es la posición GLOBAL de la semana) y solo se
   * escriben las filas del tramo. Los recomputos deterministas de horas, TSS y
   * tipado siguen siendo de todo el plan (en «Rellenar» solo rellenan huecos).
   */
  desdeWeekStart?: string;
  /**
   * «COMPLETAR ESTA SEMANA» (completar-semana.ts): id de UNA semana que el
   * entrenador ha empezado y quiere que la máquina complete. La pasada se
   * acota a ella (rejilla solo si no tenía; calendario solo de ella) y es la
   * única que entra aunque tenga entrenos suyos: se rellenan SOLO los días
   * libres, descontando lo que ya hay y sin borrar nada. Ignora el horizonte
   * y los demás acotados: es una petición explícita sobre esa semana.
   */
  completarSemanaId?: string;
  /**
   * GUARDA DEL PASADO (J8): «hoy» en `YYYY-MM-DD`, inyectable SOLO para tests
   * (mismo patrón que `weekTemporalState`). En producción se omite y vale
   * `todayIso()`. NO es un opt-out — solo mueve el reloj. Acota el CALENDARIO,
   * nunca la rejilla: ver `calcularAlcanceDelCalendario`.
   */
  today?: string;
}

/* -------------------------------------------------------------------------- */
/* Celdas EDITADAS A MANO de la rejilla (microcycle_zone_distribution)         */
/* -------------------------------------------------------------------------- */

/**
 * true si el error significa "la columna `is_manual_override` todavía no existe
 * en esta base de datos".
 *
 * POR QUÉ NO BASTA `isMissingColumnError`: ese guard cubre el camino de LECTURA
 * (SQLSTATE 42703 / "column … does not exist"), pero al ESCRIBIR una columna
 * desconocida PostgREST no llega a Postgres: responde `PGRST204` con "Could not
 * find the 'is_manual_override' column of 'microcycle_zone_distribution' in the
 * schema cache". Los dos casos son la MISMA situación (migración
 * `20260809120000_zone_distribution_manual_override.sql` sin aplicar) y el
 * código debe degradar igual en ambos: guardar/borrar como antes, sin marca.
 */
export function isMissingManualOverrideColumn(
  error: { code?: string | null; message?: string | null } | null | undefined,
): boolean {
  if (!error) return false;
  if (isMissingColumnError({ code: error.code ?? "", message: error.message ?? "" })) return true;
  if (error.code === "PGRST204") return true;
  return /could not find the .*is_manual_override.* column/i.test(error.message ?? "");
}

/** Identidad de una celda de la rejilla (la PK lógica: mc × zona × disciplina). */
function zoneCellKey(microcycleId: string, zoneId: number, disciplineId: number): string {
  return `${microcycleId}|${zoneId}|${disciplineId}`;
}

type ZoneOverrideRead =
  /** Columna presente: estas son las celdas que el coach marcó a mano. */
  | { status: "ok"; keys: Set<string> }
  /** Migración sin aplicar: no hay marcas que respetar (comportamiento previo). */
  | { status: "sin-columna" }
  /** Fallo real de BD: no sabemos qué proteger. */
  | { status: "error"; message: string };

/**
 * Lee las celdas de la rejilla marcadas como override manual (las escribía el
 * popover de la celda de la Foto editable, retirada el 16-oct-2026; las que
 * queden en la BD se siguen respetando).
 *
 * DEGRADACIÓN SUAVE (mismo patrón que `listStrengthExercises` con el catálogo
 * sin desplegar): si la columna no existe todavía devuelve `sin-columna` y el
 * motor se comporta EXACTAMENTE como antes de la migración — nada que
 * preservar, borrado incondicional. Un fallo distinto sí se propaga: es la
 * única lectura de la que depende un DELETE destructivo, y regenerar a ciegas
 * volvería a borrar en silencio lo que el coach escribió.
 */
async function readZoneOverrideKeys(
  supabase: SupabaseLike,
  microcycleIds: readonly string[],
): Promise<ZoneOverrideRead> {
  const { data, error } = await supabase
    .from("microcycle_zone_distribution")
    .select("microcycle_id, zone_id, discipline_id")
    .in("microcycle_id", microcycleIds)
    .eq("is_manual_override", true);

  if (error) {
    if (isMissingManualOverrideColumn(error)) {
      console.warn(
        "[fillFotoGridCore] microcycle_zone_distribution.is_manual_override no existe todavía (migración 20260809120000 sin aplicar) — la rejilla se regenera entera, como antes",
      );
      return { status: "sin-columna" };
    }
    return { status: "error", message: error.message };
  }

  const keys = new Set<string>();
  for (const r of (data ?? []) as Array<{
    microcycle_id: string;
    zone_id: number;
    discipline_id: number;
  }>) {
    keys.add(zoneCellKey(r.microcycle_id, r.zone_id, r.discipline_id));
  }
  return { status: "ok", keys };
}

/**
 * GUARDA DEL PASADO (J8 · invariante F3) + intersección de acotados: el
 * ALCANCE del CALENDARIO de una pasada. PURA, exportada para poder fijarla por
 * test (y que quitar la guarda de ESTE camino tumbe un test propio, no solo el
 * del motor).
 *
 * Las semanas VIVIDAS se filtran ANTES de intersectar con los acotados del
 * caller y del horizonte — la guarda vive en el ALCANCE, no en el borde: ni un
 * `calendarMicrocycleIds` explícito ni el suelo del horizonte pueden re-meter
 * una semana vivida.
 *
 * LA REJILLA (la intención) queda FUERA de esta guarda A PROPÓSITO: reescribir
 * la intención pasada es cosmético; el histórico real del atleta son las
 * `workout_assignments`, y eso es lo que se protege. La Foto sigue pintando
 * (y recomputando) el plan entero, vividas incluidas.
 *
 * Una semana sin `week_start` conocido NO se excluye aquí (no se puede juzgar;
 * la columna es NOT NULL en BD): se deja pasar y la juzga la guarda del propio
 * motor (assign-catalog-workouts.ts § GUARDA DEL PASADO), que relee
 * `week_start` de BD — doble cinturón, mismo criterio.
 */
export function calcularAlcanceDelCalendario(args: {
  /** Semanas cuya rejilla esta pasada ha rellenado (el techo del calendario). */
  microIdsToFill: readonly string[];
  /** `week_start` por microciclo, para juzgar qué está ya vivido. */
  weekStartById: ReadonlyMap<string, string>;
  /** Acotados a INTERSECTAR (del caller y/o del horizonte), ya no-nulos. */
  acotados: ReadonlyArray<ReadonlySet<string>>;
  /** «Hoy», `YYYY-MM-DD` (inyectable en tests; en producción, `todayIso()`). */
  today: string;
}): { ids: string[]; semanasVividasExcluidas: number } {
  const vivos = args.microIdsToFill.filter((id) => {
    const ws = args.weekStartById.get(id);
    return ws == null || !isWeekLived(ws, args.today);
  });
  const semanasVividasExcluidas = args.microIdsToFill.length - vivos.length;
  const ids =
    args.acotados.length === 0
      ? vivos
      : vivos.filter((id) => args.acotados.every((set) => set.has(id)));
  return { ids, semanasVividasExcluidas };
}

/**
 * HORIZONTE DE MATERIALIZACIÓN (R2) · qué semanas puede escribir el calendario.
 *
 * Devuelve `null` cuando el horizonte está APAGADO —que es el default— y ese
 * `null` es el que hace que el comportamiento sea BIT A BIT el de hoy: no se
 * lee ninguna asignación de más, no se acota nada y `calendarMicrocycleIds`
 * sale exactamente igual que antes de existir esta función. La única lectura
 * que añade el apagado es la marca POR PLAN (`horizonteActivoDelPlan`, una
 * fila de `periodizations`), que sin la columna cuenta como apagado.
 *
 * Encendido, devuelve el conjunto de ids que pueden recibir calendario:
 * las semanas DENTRO del horizonte (la de hoy y las siguientes, según
 * `resolverHorizonte`) MÁS las que YA tienen entrenos escritos, caigan donde
 * caigan. Esa unión es lo que hace del horizonte un SUELO y no un techo:
 * **nada se desmaterializa nunca**. Una semana que se queda fuera es una semana
 * que el motor ni lee ni toca — su intención (rejilla, horas, zonas, tipo) se
 * sigue recomputando y la Foto la sigue pintando entera.
 *
 * Si la lectura de qué semanas están materializadas falla, se DEVUELVE `null`
 * (comportamiento de hoy) en vez de asumir «ninguna»: asumir vacío dejaría
 * fuera del alcance el futuro ya escrito, que es desmaterializar de hecho.
 */
async function resolverHorizonteDelCalendario(
  supabase: SupabaseLike,
  periodizationId: string,
  microRows: ReadonlyArray<{ id: string; week_start: string }>,
  microIds: readonly string[],
): Promise<Set<string> | null> {
  if (!(await horizonteActivoDelPlan(supabase, periodizationId))) return null;

  // Qué semanas tienen YA calendario escrito. Cualquier asignación cuenta,
  // sea del motor o del coach: el suelo protege el trabajo de los dos.
  const { data, error } = await supabase
    .from("workout_assignments")
    .select("microcycle_id")
    .in("microcycle_id", microIds);
  if (error) {
    console.error("[fillFotoGridCore] horizonte: no se pudo leer qué semanas están materializadas — se rellena el plan entero como siempre:", error.message);
    return null;
  }
  const materializadas = new Set(
    ((data ?? []) as Array<{ microcycle_id: string | null }>)
      .map((r) => r.microcycle_id)
      .filter((id): id is string => id != null),
  );

  // Cascada doctrina → atleta → plan. Las columnas `horizonte_semanas` de
  // `athletes` y `periodizations` todavía NO existen (el entrenador aún no ha
  // pedido cambiarlo por atleta), así que hoy el origen es siempre "doctrina";
  // el día que existan, esta es la única línea que cambia.
  const horizonte = resolverHorizonte();
  const alcance = resolverAlcanceMaterializacion(microRows, { horizonte, materializadas });
  console.info(
    `[fillFotoGridCore] horizonte ${horizonte.semanas} semanas (${horizonte.origen}): ${alcance.dentroDelHorizonte.length} dentro + ${alcance.yaMaterializadasFuera.length} ya materializadas fuera · ${alcance.fueraDelHorizonte.length} se quedan como intención`,
  );
  return new Set(alcance.microcycleIds);
}

/**
 * Deterministically fills `microcycle_zone_distribution` for ALL weeks of a
 * periodization from the per-zone % targets (the coach's methodology) and the
 * per-discipline weekly session counts (coach's plan volume when present, else a
 * tunable baseline).
 */
export async function fillFotoGridCore(
  supabase: SupabaseLike,
  periodizationId: string,
  mode: FillFotoMode,
  /**
   * Coach id (owner). Required to ALSO seed the HOURS dimension
   * (microcycle_plan_volume) via the seed_microcycle_plan_volume RPC, which
   * re-checks ownership. When omitted the zone grid is still filled but no plan
   * volume is written (e.g. callers that cannot supply the owner).
   */
  coachId?: string,
  options?: FillFotoOptions,
): Promise<FillFotoResult> {
  // 1. Mesocycles → microcycles of this periodization (RLS-restricted for SSR).
  const { data: mesos, error: mesoErr } = await supabase
    .from("mesocycles")
    .select("id, loading_pattern, phase_id, coach_limiter_discipline, weekly_hours_target")
    .eq("periodization_id", periodizationId);
  if (mesoErr) return { ok: false, error: mesoErr.message };
  const mesoRows = (mesos ?? []) as Array<{
    id: string;
    loading_pattern: string | null;
    phase_id: number | null;
    /** Prioridad de disciplina de ESTE bloque (null = hereda la declarada del atleta). */
    coach_limiter_discipline: string | null;
    /** Horas semanales de ESTE bloque (null = hereda las del grupo o la ficha, `horasDelBloque`). */
    weekly_hours_target?: number | null;
  }>;
  const mesoIds = mesoRows.map((m) => m.id);
  if (mesoIds.length === 0) {
    return { ok: false, error: "La periodización no tiene mesociclos. Genera y acepta el macrociclo primero." };
  }

  // Fase (PlanPhase) por mesociclo → mesocycleWeekPlan deriva de ella el tipado y
  // el factor de horas/TSS (misma fuente, siempre sincronizados). El wizard
  // `createPeriodization` deja loading_pattern null; la fase manda. base→4+1,
  // build→3+1, peak→2+1.
  const { data: phaseRows } = await supabase.from("training_phases").select("id, code");
  const phaseCodeById = new Map<number, string>(
    ((phaseRows ?? []) as Array<{ id: number; code: string }>).map((p) => [p.id, p.code]),
  );
  const planPhaseByMeso = new Map(
    mesoRows.map(
      (m) => [m.id, planPhaseFromTrainingPhaseCode(m.phase_id != null ? phaseCodeById.get(m.phase_id) : undefined)] as const,
    ),
  );

  const { data: micros, error: microErr } = await supabase
    .from("microcycles")
    .select("id, microcycle_type, mesocycle_id, week_start")
    .in("mesocycle_id", mesoIds);
  if (microErr) return { ok: false, error: microErr.message };
  const microRows = (micros ?? []) as Array<{
    id: string;
    microcycle_type: string | null;
    mesocycle_id: string;
    week_start: string;
  }>;
  if (microRows.length === 0) {
    return { ok: false, error: "La periodización no tiene microciclos todavía." };
  }
  // ORDEN CRONOLÓGICO ESTABLE — H4 del diff de baterías (docs/specs/
  // nucleo-rediseno/diff-baterias.md): el SELECT de arriba no lleva ORDER BY y
  // Postgres NO garantiza el orden del scan; los UPDATE que esta misma función
  // hace sobre `microcycles` (tipado del paso 3a, target_tss del 3c) recolocan
  // tuplas, así que la pasada siguiente puede leer las semanas en OTRO orden
  // (verificado en vivo: el plan im-ancla de la batería v2 devolvía 6 filas
  // recolocadas al frente). Como `computeZoneDistribution` usa la POSICIÓN de
  // la semana en el array (`weekIndex`) como semilla de sus rotaciones — la del
  // duelo Z1↔Z2 por la plaza aeróbica única la decide la PARIDAD — un cambio de
  // orden entre pasadas hacía que «Regenerar» intercambiara sesiones entre Z1 y
  // Z2 (invariante D4 violada). Ordenar aquí hace que `weekIndex` sea el índice
  // CRONOLÓGICO global (lo que la rotación siempre quiso decir, y lo mismo que
  // `assignCatalogWorkouts` ya hacía con su `weekIndexByMicro`). Para un plan
  // recién creado la inserción ya es cronológica: la primera pasada no cambia
  // (contrato congelado de foto-fill-regression.test.ts). Pin:
  // foto-fill-idempotencia.test.ts.
  microRows.sort(
    (a, b) => a.week_start.localeCompare(b.week_start) || a.id.localeCompare(b.id),
  );
  const microIds = microRows.map((m) => m.id);

  // 1b. Resolve the athlete's sport code from the goal event linked to this periodization.
  //     Used to restrict the zone grid to relevant disciplines (e.g. cycling-only → no swim/run).
  const { data: perioRow } = await supabase
    .from("periodizations")
    .select("athlete_id, methodology_id")
    .eq("id", periodizationId)
    .maybeSingle();
  const athleteId = (perioRow as { athlete_id: string } | null)?.athlete_id ?? null;
  const methodologyId = (perioRow as { methodology_id: string | null } | null)?.methodology_id ?? null;
  let sportCode: string | null = null;
  let linkedDistance: string | null = null;
  let hasEvent = false;
  // MODALIDAD del plan (ficha → evento → aviso). Se resuelve una sola vez y
  // gobierna DOS cosas que antes decidía el evento a solas: qué disciplinas
  // tiene la rejilla (`disciplines`, aquí debajo) y qué avisa el plan
  // (`modalidad_asumida` / `modalidad_contradictoria`, paso 1c).
  let fichaModality: string | null = null;
  if (athleteId) {
    // Carreras que cuentan (con grupo, las del grupo): lib/grupos/pertenencia.ts.
    const { data: evRows } = await leerObjetivosEfectivos(
      supabase,
      athleteId,
      "sport, distance, periodization_id",
    );
    const evs = (evRows ?? []) as Array<{ sport: string | null; distance: string | null; periodization_id: string | null }>;
    // La carrera de este plan es la VINCULADA, y ninguna otra
    // (selectPlanLinkedEvent — fuente única, ver su docblock). El `?? evs[0]`
    // que había aquí cogía un evento ARBITRARIO del atleta (la consulta no
    // lleva `ORDER BY`) y, peor, ponía `hasEvent = true`: un plan SIN evento
    // objetivo acababa avisando «El plan tiene 8 semanas para un objetivo de
    // tipo "ironman", por debajo del mínimo razonable (~20)» tomando prestada
    // la carrera de OTRA periodización. Sin vinculado, `hasEvent` es false y el
    // motor emite `sin_evento` — que es la verdad, y además accionable.
    const linked = selectPlanLinkedEvent(evs, periodizationId);
    sportCode = linked?.sport ?? null;
    linkedDistance = linked?.distance ?? null;
    hasEvent = linked != null;
    const { data: fichaRow } = await supabase
      .from("athletes")
      .select("modality")
      .eq("id", athleteId)
      .maybeSingle();
    fichaModality = (fichaRow as { modality: string | null } | null)?.modality ?? null;
  }
  // Las filas de la rejilla salen de la MODALIDAD resuelta, no del deporte del
  // evento a secas: un corredor puro sin evento vinculado tenía tres filas
  // (nado/bici/carrera) porque `getEnduranceDisciplines(null)` devolvía las
  // tres. Misma función que usa el sembrado de volumen (`seedPlanVolumeCore`),
  // así que la foto y las horas sembradas no pueden discrepar de disciplina.
  const modalidad = resolverModalidad({
    fichaModality,
    eventSport: sportCode,
    eventDistance: linkedDistance,
  });
  const disciplines = disciplinesForModality(modalidad.modality);

  // CICLO DE RECUPERACIÓN del atleta (cascada plan→atleta; null = doctrina por
  // fase, HOY bit a bit). Se resuelve UNA vez y alimenta el tipado del paso 3a;
  // los seeds 3b/3c (seedPlanVolumeCore/seedTargetTssCore) lo resuelven igual
  // por su cuenta — misma cascada fail-soft, así que no pueden divergir.
  const cicloDeRecuperacion = await fetchCicloDeRecuperacion(supabase, periodizationId);

  // NIVEL REAL POR DISCIPLINA (nado N9 / bici N8 / carrera N6…). Se resuelve en
  // el paso 1c de abajo y se declara AQUÍ, fuera de aquel try, porque además de
  // los avisos lo consume `assignCatalogWorkouts` al final (Capa 3): antes se
  // resolvía, se usaba solo para el aviso y se tiraba, y el sembrado volvía a
  // leerlo para hacer la MEDIA — un N9 en nado y N3 en carrera acababa con N6
  // en las dos. Vacío = no se pudo resolver → el sembrado usa su fallback.
  let disciplineLevels: Partial<Record<Discipline, number>> = {};

  // F1 · LESIÓN: restricciones YA compiladas de la ficha del atleta
  // (resuelto dentro del bloque de avisos de abajo, paso 1c). `undefined` =
  // no se pudo resolver (sin athleteId, ficha no desplegada, o lectura
  // FALLIDA de verdad) → la Capa 3 de más abajo recibe `constraints:
  // undefined` y se comporta EXACTAMENTE como antes de F1 — mismo criterio
  // fail-soft que el resto de este módulo. Declarada aquí (fuera del try de
  // abajo) porque sobrevive hasta la Capa 3, que es quien de verdad APLICA
  // sin_disciplina/tope_zona/poolDays/sin_fuerza; el bloque de abajo solo
  // computa los AVISOS.
  let engineConstraints: EngineConstraints | undefined;

  // 1c. AVISOS del plan (P1 it01: degradación silenciosa). El motor computa y
  //     PERSISTE los avisos de honestidad (ventana insuficiente por distancia,
  //     horas/nivel asumidos, sin evento, limitador elegido pero sin efecto) en
  //     plan_warnings — cada regeneración los recalcula. Non-fatal: un fallo
  //     aquí no bloquea la foto.
  //     De paso resuelve los días entrenables (cap de duras del paso 6).
  let availableDaysCount = 7;
  try {
    let weeklyHoursTarget: number | null = null;
    let declaredLevelsCount = 0;
    // Días entrenables CRUDOS: los necesita el aviso de conflicto de la ficha
    // (pool_days ∩ available_days = ∅), que no se puede detectar con el mero
    // recuento de `availableDaysCount`.
    let availableDays: number[] | null = null;
    // ¿Se consultó al atleta y NO tenía días declarados? Distinto de
    // `availableDays === null` de arriba, que también vale cuando no hay
    // atleta que consultar. Solo esto genera `dias_asumidos`.
    let availableDaysAssumed = false;
    // Limitador EFECTIVO de cada bloque + niveles del atleta: son exactamente
    // los dos inputs de computeGapNormalizado, y sirven para avisar cuando el
    // coach prioriza una disciplina que el motor no puede sesgar por falta de
    // niveles (aviso `limitador_sin_efecto`). Se resuelven con las MISMAS
    // funciones que usa el sembrado (resolveDeclaredLimiter /
    // resolveDisciplineLevels / resolveEffectiveLimiterDiscipline) para que el
    // aviso no pueda divergir de lo que realmente se aplica.
    let limiterDisciplines: Array<Discipline | "none"> = [];
    // `undefined` mientras no se haya podido consultar el atleta: distinto de
    // `null` (consultado y sin dato) — solo el segundo genera aviso.
    let currentCtl: number | null | undefined;
    // Pertenencia a grupo: con grupo, sus días y horas de referencia mandan
    // sobre la ficha (salvo excepción `dias_horas_propios`) — la MISMA
    // resolución que el sembrado (`diasDelAtleta` / `horasDelBloque`).
    let pertenencia: PertenenciaAGrupo | null = null;
    if (athleteId) {
      const [{ data: athRow }, ctlDeHoy, pertenenciaLeida] = await Promise.all([
        supabase
          .from("athletes")
          .select("weekly_hours_target, available_days")
          .eq("id", athleteId)
          .maybeSingle(),
        // El CTL de HOY, al vuelo (antes `athletes.current_ctl`, congelado).
        ctlAnclaDeHoy(supabase, athleteId),
        fetchPertenencia(supabase, athleteId),
      ]);
      pertenencia = pertenenciaLeida;
      const a = athRow as {
        weekly_hours_target: number | null;
        available_days: number[] | null;
      } | null;
      // Horas del ATLETA (grupo → ficha); las del bloque se aplican abajo.
      weeklyHoursTarget = horasDelAtleta(a?.weekly_hours_target, pertenencia).horas;
      const diasQueMandan = diasDelAtleta(a?.available_days, pertenencia).dias;
      // Ancla de la proyección de carga: si falta, la foto no proyecta TSB ni
      // rampa y el motor lo avisa en vez de callarlo (aviso `ctl_desconocido`).
      if (a) currentCtl = ctlDeHoy;
      if (diasQueMandan) {
        availableDaysCount = diasQueMandan.length;
        availableDays = diasQueMandan;
      } else if (a) {
        // Atleta CONSULTADO y sin días declarados (columna anulable desde
        // 20260815140000). Se asume la semana entera para poder planificar —
        // `availableDaysCount` ya vale 7 — y se DECLARA con `null` para que
        // `computePlanWarnings` emita `dias_asumidos`. Antes esta rama no
        // existía: el default de la BD hacía que este caso llegara aquí
        // indistinguible de un atleta que sí entrena los siete días.
        availableDaysAssumed = true;
      }
      const { data: lvlRows } = await supabase
        .from("athlete_discipline_levels")
        .select("discipline_id")
        .eq("athlete_id", athleteId);
      declaredLevelsCount = ((lvlRows ?? []) as unknown[]).length;

      const declaredLimiter = await resolveDeclaredLimiter(supabase, athleteId);
      disciplineLevels = await resolveDisciplineLevels(supabase, athleteId);
      limiterDisciplines = mesoRows.map((m) =>
        resolveEffectiveLimiterDiscipline(
          (m.coach_limiter_discipline ?? null) as Discipline | null,
          declaredLimiter,
        ),
      );
    }
    // Diales de intensidad + Z5+ máximo proyectado: si el coach empujó a
    // intensidad y el % de tiempo Z5+ de alguna semana cruza el techo doctrinal,
    // el motor lo AVISA (respeta el dial, no calla que salió de Cejuela). P2 it02.
    const { data: dialRows } = await supabase
      .from("coach_dial_overrides")
      .select("dial_name, value")
      .eq("plan_id", periodizationId);
    const hasIntensityDial = ((dialRows ?? []) as Array<{ dial_name: string; value: number }>).some(
      (d) =>
        (d.dial_name === "volume_vs_intensity" && Number(d.value) < 0) ||
        (d.dial_name === "progresion_base_vs_especifico" && Number(d.value) > 0),
    );
    // Z5+ MÁXIMO PROYECTADO. Se calcula SIEMPRE, haya diales o no.
    //
    // Antes esta consulta estaba dentro de `if (hasIntensityDial)`, así que sin
    // diales `maxZ5PlusPct` se quedaba en 0 y el techo doctrinal NO PODÍA
    // saltar. El guardarraíl solo miraba una de las dos formas de romperlo: la
    // del coach. Un plan cuya METODOLOGÍA ya prescribe >13% en Z5+ pasaba mudo.
    // `computePlanWarnings` distingue los dos casos (`dial_fuera_doctrina` vs
    // `z5_fuera_doctrina`) porque la acción del coach es distinta; lo que no
    // puede depender del dial es el DATO.
    let maxZ5PlusPct = 0;
    {
      const { data: z5Rows } = await supabase
        .from("microcycle_zone_targets")
        .select("microcycle_id, zone_code, target_pct")
        .in("microcycle_id", microIds);
      const byMicro = new Map<string, number>();
      for (const r of (z5Rows ?? []) as Array<{ microcycle_id: string; zone_code: string; target_pct: number }>) {
        if (/^Z[5-8]$/.test(r.zone_code)) {
          byMicro.set(r.microcycle_id, (byMicro.get(r.microcycle_id) ?? 0) + Number(r.target_pct));
        }
      }
      maxZ5PlusPct = Math.max(0, ...byMicro.values());
    }
    // ¿Hay meso de descarga/taper? (planPhase "taper" = training_phase "descarga").
    const hasTaperMeso = [...planPhaseByMeso.values()].some((p) => p === "taper");
    const warnings = computePlanWarnings({
      weeks: microRows.length,
      distance: linkedDistance,
      hasEvent,
      weeklyHoursTarget,
      // Las horas que el sembrado usa de verdad, bloque a bloque (la misma
      // regla, `horasDelBloque`): un bloque con horas propias no está
      // «asumido» aunque la ficha esté vacía.
      horasPorBloque: mesoRows.map((m) => horasDelBloque(m.weekly_hours_target, weeklyHoursTarget).horas),
      // `null` SOLO cuando se consultó al atleta y no tenía días declarados
      // (→ aviso `dias_asumidos`); `undefined` cuando no hubo atleta que
      // consultar (→ sin aviso, no hay nada que el coach pueda accionar).
      availableDays: availableDaysAssumed ? null : (availableDays ?? undefined),
      declaredLevelsCount,
      hasIntensityDial,
      maxZ5PlusPct,
      hasTaperMeso,
      limiterDisciplines,
      disciplineLevels,
      currentCtl,
      // La MISMA resolución que gobierna las filas de la rejilla y el sembrado
      // de horas: el aviso no puede contar una modalidad distinta de la que se
      // usó para planificar.
      modalidadOrigen: athleteId ? modalidad.origen : undefined,
      modalidadContradiccion: modalidad.contradiccion,
    });

    // FICHA DEPORTIVA (lesiones + material) — F1 PARCIAL de
    // docs/specs/ficha-deportiva-adaptador/spec.md §3.3 y §5.
    //
    // El motor determinista YA impone sin_disciplina/tope_zona (elección de
    // contenido, Capa 3 más abajo → assignCatalogWorkouts) y sin_fuerza
    // (assignStrengthSessions) — ver `ENGINE_ENFORCED_RESTRICTION_KINDS` en
    // injuries.ts. tope_duracion y tope_bloque siguen siendo F0 (solo
    // aviso): por eso `enforced: true` va SIEMPRE acompañado de
    // `enforcedKinds` — el flag global, solo, mentiría sobre esos dos
    // últimos ("ya lo impongo" cuando no es cierto). Los CONFLICTOS
    // (`restriccion_conflicto`) se computan igual en F0 y F1: son
    // incoherencias de la propia ficha, no dependen de que el motor imponga
    // nada.
    if (athleteId) {
      const engineConstraintsResult = await loadEngineConstraints(supabase, athleteId);
      // Switch EXHAUSTIVO (con chequeo `never` en el default): añadir un
      // cuarto estado a `EngineConstraintsStatus` sin tocar este bloque deja
      // de compilar — es la garantía de que ningún estado futuro puede colarse
      // como "sano" por descuido (ver injuries-queries.ts).
      switch (engineConstraintsResult.status) {
        case "ok":
          // Sobrevive al try/catch: la Capa 3 de más abajo la necesita para
          // aplicar (no solo avisar) sin_disciplina/tope_zona/poolDays/sin_fuerza.
          engineConstraints = engineConstraintsResult.constraints;
          warnings.push(
            ...computeRestrictionWarnings({
              constraints: engineConstraintsResult.constraints,
              availableDays,
              enforced: true,
              enforcedKinds: ENGINE_ENFORCED_RESTRICTION_KINDS,
            }),
          );
          break;
        case "not_deployed":
          // Deliberado (fail-soft): la migración de la ficha no está aplicada
          // todavía en este entorno — nada que avisar, comportamiento idéntico
          // al de antes de que existiera la ficha.
          break;
        case "unknown": {
          // Fallo REAL leyendo la ficha (timeout, conexión, RLS…): el atleta
          // puede tener lesiones o material que este plan NO ha tenido en
          // cuenta. Decirlo explícitamente en vez de tragárselo como "sin
          // restricciones" — ver audit/errores-tragados-como-vacio (engram).
          warnings.push({
            code: "restriccion_ficha_no_disponible",
            message:
              "No se ha podido leer la ficha del atleta (lesiones y material) al generar este plan: puede haber restricciones activas que este plan no tiene en cuenta. Revisa la ficha del atleta a mano y vuelve a generar la foto cuando quieras confirmarlo.",
          });
          break;
        }
        default: {
          const _exhaustive: never = engineConstraintsResult;
          throw new Error(`[fillFotoGridCore] estado de ficha no manejado: ${JSON.stringify(_exhaustive)}`);
        }
      }
    }

    const warnErr = await persistPlanWarnings(supabase, periodizationId, warnings);
    if (warnErr) console.error("[fillFotoGridCore] plan_warnings", warnErr);
  } catch (err) {
    console.error("[fillFotoGridCore] plan_warnings threw", err);
  }

  // 2. Per-zone % targets (the methodology).
  const { data: ztRows } = await supabase
    .from("microcycle_zone_targets")
    .select("microcycle_id, zone_code, target_pct")
    .in("microcycle_id", microIds);
  const zoneTargetsByMicro = new Map<string, Array<{ zone_code: string; target_pct: number }>>();
  for (const r of (ztRows ?? []) as Array<{ microcycle_id: string; zone_code: string; target_pct: number }>) {
    const arr = zoneTargetsByMicro.get(r.microcycle_id) ?? [];
    arr.push({ zone_code: r.zone_code, target_pct: Number(r.target_pct) });
    zoneTargetsByMicro.set(r.microcycle_id, arr);
  }
  if (zoneTargetsByMicro.size === 0) {
    return {
      ok: false,
      error:
        "No hay objetivos de zona (%): el plan necesita una metodología con plantilla de zonas para poder repartir. " +
        "Asígnasela en «Editar» (cabecera del plan) y vuelve a pulsar «Rellenar foto».",
    };
  }

  // 3. Discipline + zone lookups (zones are per-discipline).
  const { data: discs } = await supabase.from("disciplines").select("id, code");
  const disciplineIdByCode = new Map<string, number>();
  const disciplineCodeById = new Map<number, string>();
  for (const d of (discs ?? []) as Array<{ id: number; code: string }>) {
    disciplineIdByCode.set(d.code, d.id);
    disciplineCodeById.set(d.id, d.code);
  }

  const { data: zonesRows } = await supabase.from("zones").select("id, code, discipline_id");
  const zoneIdByCodeDisc = new Map<string, number>();
  for (const z of (zonesRows ?? []) as Array<{ id: number; code: string; discipline_id: number }>) {
    zoneIdByCodeDisc.set(`${z.code}|${z.discipline_id}`, z.id);
  }

  // 3a. TIPADO por mesociclo desde mesocycleWeekPlan (misma fuente que horas/TSS).
  //     MUST run BEFORE the hours (3b) and TSS (3c) seeds: both modulate volume/TSS
  //     by microcycle_type, so on the FIRST fill (types still NULL) they would use a
  //     flat factor and NOT reflect the deload. Assigning the types first lets
  //     3b/3c read the freshly written types and modulate from the very first fill.
  //     fill-empty: only write where microcycle_type IS NULL (preserves macro-pipeline
  //     assignments and manual edits). overwrite: reassigns all microcycles in the plan.
  //     Non-fatal: a failure here must not block zones/hours/TSS.
  try {
    // Tipado desde la MISMA fuente que las horas/TSS: resolveWeekPlansByMicrocycle
    // (que además detecta la adyacencia meso-de-carga→taper para no cerrar el
    // pico en una REC redundante — endsInImpact, P1 it02). Tipo y factor de
    // carga SIEMPRE sincronizados sobre TODA la periodización (no meso a meso).
    const weekPlansForType = resolveWeekPlansByMicrocycle(
      mesoRows.map((m) => ({ id: m.id, phase: planPhaseByMeso.get(m.id) ?? "base" })),
      microRows,
      { cicloSemanasDeCarga: cicloDeRecuperacion?.semanasDeCarga ?? null },
    );
    const typeUpdates: Array<{ id: string; microcycle_type: string }> = [];
    for (const mc of microRows) {
      const assignedType = weekPlansForType.get(mc.id)?.type;
      if (!assignedType) continue;
      if (mode === "fill-empty" && mc.microcycle_type != null) continue;
      typeUpdates.push({ id: mc.id, microcycle_type: assignedType });
    }

    if (typeUpdates.length > 0) {
      // Batch update: Supabase requires individual updates or RPC; use Promise.allSettled
      // to avoid blocking the fill on individual row failures.
      await Promise.allSettled(
        typeUpdates.map((u) =>
          supabase
            .from("microcycles")
            .update({ microcycle_type: u.microcycle_type })
            .eq("id", u.id),
        ),
      );
      // CRÍTICO: refresca también el array EN MEMORIA. El paso 6 (reparto de
      // zonas) lee m.microcycle_type de microRows, fetch-eado ANTES de este
      // tipado — sin este refresh, el PRIMER fill reparte con type=null y una
      // semana REC recibe HIT (ZONE_TYPE_SHIFT.REC y QUALITY_FRACTION_BY_TYPE.REC
      // de foto-fill.ts jamás se aplican). (P1 del veredicto it01; el gate
      // recWeeksWithHit de scripts/eval/build-plans.ts lo vigila.)
      const typeById = new Map(typeUpdates.map((u) => [u.id, u.microcycle_type] as const));
      for (const m of microRows) {
        const t = typeById.get(m.id);
        if (t) m.microcycle_type = t;
      }
    }
  } catch (err) {
    console.error("[fillFotoGridCore] microcycle typing (mesocycleWeekPlan) threw", err);
  }

  // 3b. HOURS dimension: seed microcycle_plan_volume (planned_duration_s +
  //     planned_sessions_count) using the SAME deterministic engine the macro
  //     accept uses (seedPlanVolumeCore → seed_microcycle_plan_volume RPC). This
  //     is what makes HORAS PLANEADAS appear in the foto; the zone grid alone
  //     never wrote it. Runs BEFORE step 4 so the freshly seeded session counts
  //     feed the zone distribution (single source of truth). Respects the mode
  //     (fill-empty vs overwrite). Skipped when no coachId is supplied; non-fatal
  //     (a seed failure must not block the zone grid the coach asked for).
  let planVolumeRows = 0;
  // LARGO por disciplina: seedPlanVolumeCore ya computa, junto con las horas,
  // el objetivo de duración del rodaje/salida larga escalado a la DISTANCIA
  // del objetivo (resolveLongSessionDuration, discipline-volume.ts) — se hila
  // aquí hasta assignCatalogWorkouts (más abajo) para que la sesión LARGA real
  // (isLong) se dimensione por esa distancia en vez de heredar la duración
  // plana del catálogo indexada al NIVEL (raíz del veredicto de realismo it13:
  // maratón/IM con el largo tope en 1h37/3h28 durante toda la prep). Vacío si
  // no hay coachId (el seed de horas tampoco corre) → degrada al
  // comportamiento anterior sin romper nada.
  let longSessionTargets: LongSessionTarget[] = [];
  if (coachId) {
    try {
      const seed = await seedPlanVolumeCore(supabase, periodizationId, coachId, mode);
      if (seed.ok) {
        planVolumeRows = seed.rows;
        longSessionTargets = seed.longSessionTargets ?? [];
        // REPARTO DEL GIMNASIO: qué cedió el motor para que la resistencia y el
        // gimnasio cupieran en los días del atleta, y en qué orden (doctrina
        // del entrenador 2026-08-16, ver reparto-gimnasio.ts). Se avisa AQUÍ y
        // no en el paso 1c porque el dato solo existe DESPUÉS de repartir — y
        // por `appendPlanWarning`, porque `persistPlanWarnings` (1c) ya corrió
        // y borró. Con la agenda holgada `cesionesGimnasio` llega `undefined`
        // y no se emite ninguno: los cuatro avisos PUEDEN no dispararse.
        const ces = seed.cesionesGimnasio;
        if (ces) {
          const cesionWarnings = [
            gymSharedDayWarning({
              semanas: ces.semanasComparteDia,
              sesiones: ces.sesionesCompartidas,
            }),
            gymTrimmedWarning({
              semanas: ces.semanasGymRecortado,
              sesionesRecortadas: ces.sesionesGymRecortadas,
            }),
            volumeTrimmedWarning({
              semanas: ces.semanasVolumenRecortado,
              recortePctMax: ces.recorteHorasPctMax,
              crecimientoSesionPctMax: ces.crecimientoSesionPctMax,
            }),
            frequencyTrimmedWarning({
              semanas: ces.semanasFrecuenciaRecortada,
              sesionesPerdidas: ces.sesionesResistenciaPerdidas,
            }),
          ];
          for (const w of cesionWarnings) {
            if (!w) continue;
            const wErr = await appendPlanWarning(supabase, periodizationId, w);
            if (wErr) console.error("[fillFotoGridCore] plan_warnings reparto-gimnasio", wErr);
          }
        }
      } else {
        console.error("[fillFotoGridCore] seedPlanVolume", seed.error);
      }
    } catch (err) {
      console.error("[fillFotoGridCore] seedPlanVolume threw", err);
    }
  }

  // 3c. PLANNED TSS dimension: compute + persist microcycles.target_tss from the
  //     methodology's per-phase TSS range (methodology_phase_guidance), modulated
  //     by the microcycle type. This is what fills the "TSS PLANEADO" row of the
  //     foto (fetch-foto-core reads microcycles.target_tss directly). Respects the
  //     mode (fill-empty only writes NULLs → never clobbers the macro commit's TSS;
  //     overwrite recomputes all). Non-fatal: a failure here must not block the
  //     hours/zones the coach asked for. Skipped silently when the periodization
  //     has no methodology or no TSS range for the phase.
  let tssRows = 0;
  try {
    const tss = await seedTargetTssCore(supabase, periodizationId, mode);
    if (tss.ok) tssRows = tss.rows;
    else console.error("[fillFotoGridCore] seedTargetTss", tss.error);
  } catch (err) {
    console.error("[fillFotoGridCore] seedTargetTss threw", err);
  }

  // 4. Coach-entered planned sessions per discipline (override the baseline).
  const { data: pvRows } = await supabase
    .from("microcycle_plan_volume")
    .select("microcycle_id, discipline_id, planned_sessions_count")
    .in("microcycle_id", microIds);
  const plannedByMicro = new Map<string, Record<string, number>>();
  for (const r of (pvRows ?? []) as Array<{ microcycle_id: string; discipline_id: number; planned_sessions_count: number | null }>) {
    if (r.planned_sessions_count == null) continue;
    const code = disciplineCodeById.get(r.discipline_id);
    if (!code) continue;
    const rec = plannedByMicro.get(r.microcycle_id) ?? {};
    rec[code] = r.planned_sessions_count;
    plannedByMicro.set(r.microcycle_id, rec);
  }

  // 5. fill-empty: skip microcycles that already have any distribution.
  let microIdsToFill = microIds;
  if (mode === "fill-empty") {
    const { data: existing } = await supabase
      .from("microcycle_zone_distribution")
      .select("microcycle_id")
      .in("microcycle_id", microIds);
    const haveDist = new Set((existing ?? []).map((r: { microcycle_id: string }) => r.microcycle_id));
    microIdsToFill = microIds.filter((id) => !haveDist.has(id));
    if (microIdsToFill.length === 0 && !options?.completarSemanaId) {
      return { ok: true, filledMicrocycles: 0, cells: 0, planVolumeRows, tssRows };
    }
  }
  // 5a. «DESDE LA SEMANA X»: lo anterior al tramo pedido no se escribe —
  //     ni rejilla ni calendario (ver FillFotoOptions.desdeWeekStart). El
  //     CÁLCULO de la rejilla sigue viendo las mismas semanas que sin el
  //     tramo (`computeSet`): `computeZoneDistribution` usa la posición de la
  //     semana en su entrada como semilla de sus rotaciones, así que trocear
  //     la entrada cambiaría los valores; se trocea solo la ESCRITURA.
  const computeSet = new Set(microIdsToFill);
  const desde = options?.desdeWeekStart;
  if (desde) {
    const weekStartById = new Map(microRows.map((m) => [m.id, m.week_start] as const));
    microIdsToFill = microIdsToFill.filter((id) => (weekStartById.get(id) ?? "") >= desde);
    if (microIdsToFill.length === 0) {
      return { ok: true, filledMicrocycles: 0, cells: 0, planVolumeRows, tssRows };
    }
  }
  // 5a'. COMPLETAR UNA SEMANA: la rejilla solo se escribe en ESA semana (y
  //      solo si no la tenía); su calendario entra aunque ya tuviera rejilla.
  const completarId = options?.completarSemanaId ?? null;
  if (completarId != null) {
    if (!microIds.includes(completarId)) {
      return { ok: false, error: "Esa semana no es de este plan." };
    }
    microIdsToFill = microIdsToFill.filter((id) => id === completarId);
  }
  const fillSet = new Set(microIdsToFill);

  // 5b. INTENCIÓN POR DISCIPLINA (Fase 2c,
  //     docs/specs/intencion-mesociclo/fase2-disciplinas-y-fuerza.md §2.3). Este
  //     era el ÚNICO sitio del repo que no pasaba los hooks
  //     `disciplineZoneBias`/`disciplineQualityFreq`, así que el énfasis que el
  //     coach declaraba en /objetivos se persistía y no movía nada.
  //
  //     Cadena: mesocycle_discipline_intent → intentsByMesocycle + microToMeso →
  //     closures compuestas (doctrina base × factor de intención) →
  //     computeZoneDistribution → microcycle_zone_distribution (que sí lleva
  //     discipline_id). `microcycle_zone_targets` (el % de TIEMPO) NO se toca:
  //     ahí manda `coach_block_mode` — dos niveles, dos tablas, sin doble
  //     conteo (§3.2).
  //
  //     Las semanas NO se trocean por mesociclo (alternativa descartada en
  //     §2.2): la rotación determinista del suelo protegido depende del
  //     `weekIndex` GLOBAL, y trocear cambiaría planes SIN intención declarada.
  //     Por eso el mesociclo viaja como 3er argumento del hook, no como corte.
  //
  //     DEFENSIVO (§7, "Migración sin aplicar"): con una TABLA nueva el error es
  //     42P01, no 42703. Sin la migración aplicada esto devuelve un mapa vacío y
  //     el reparto es exactamente el de siempre.
  const intentsByMesocycle = new Map<string, BlockDisciplineIntent[]>();
  try {
    const { data: intentRows, error: intentErr } = await supabase
      .from("mesocycle_discipline_intent")
      .select("mesocycle_id, discipline_code, intent_text, quality_emphasis, quality_band")
      .in("mesocycle_id", mesoIds);
    if (intentErr) {
      if (isMissingRelationError(intentErr)) {
        console.warn(
          "[fillFotoGridCore] mesocycle_discipline_intent no existe todavía (migración 20260722120000 sin aplicar) — la foto se reparte con la doctrina por defecto",
        );
      } else {
        console.error("[fillFotoGridCore] mesocycle_discipline_intent", intentErr);
      }
    } else {
      for (const r of (intentRows ?? []) as Array<{
        mesocycle_id: string;
        discipline_code: string;
        intent_text: string | null;
        quality_emphasis: number | null;
        quality_band: string | null;
      }>) {
        const list = intentsByMesocycle.get(r.mesocycle_id) ?? [];
        list.push({
          disciplineCode: r.discipline_code as IntentDisciplineCode,
          intentText: r.intent_text ?? null,
          qualityEmphasis: clampQualityEmphasis(r.quality_emphasis ?? 0),
          qualityBand: (r.quality_band ?? null) as QualityBand | null,
        });
        intentsByMesocycle.set(r.mesocycle_id, list);
      }
    }
  } catch (err) {
    console.error("[fillFotoGridCore] mesocycle_discipline_intent threw", err);
  }
  const microcycleToMesocycle = new Map(microRows.map((m) => [m.id, m.mesocycle_id] as const));
  const intentHooks = composeDisciplineIntentHooks({ intentsByMesocycle, microcycleToMesocycle });

  // 5c. `quality_sessions_per_week` DE LA METODOLOGÍA, por fase (Fase 3, paso 3
  //     de docs/specs/intencion-mesociclo/fase3-reparto-por-bloque.md).
  //
  //     Estaba sembrado para las 9 metodologías × sus fases, con valores
  //     realmente distintos (pirámide build 3, polarizado 2, cejuela base 1) —
  //     doctrina escrita, diferenciada y persistida— y el ÚNICO consumidor en
  //     todo el motor lo pedía solo para la fase "descarga" y solo para sacar el
  //     taper. Nadie leía este campo. Éste es su punto de llamada.
  //
  //     `getAllPhaseDirectives` ya hace fetch por lotes: la lectura es una sola
  //     consulta. Sin metodología (plan sin doctrina) el mapa queda vacío y el
  //     reparto lo decide la cuota de calidad del % sembrado — que es el
  //     comportamiento correcto de "sin juez, no sin números".
  const qspwByMeso = new Map<string, number | null>();
  if (methodologyId) {
    try {
      const directives = await getAllPhaseDirectives(supabase as never, methodologyId);
      for (const m of mesoRows) {
        const phaseCode = m.phase_id != null ? phaseCodeById.get(m.phase_id) : undefined;
        const directive = phaseCode ? directives.get(phaseCode) : undefined;
        qspwByMeso.set(m.id, directive?.qualitySessionsPerWeek ?? null);
      }
    } catch (err) {
      console.error("[fillFotoGridCore] getAllPhaseDirectives", err);
    }
  }

  // 6. Compute the deterministic grid.
  const weeks: FotoFillWeekInput[] = microRows
    .filter((m) => computeSet.has(m.id))
    .map((m) => ({
      microcycle_id: m.id,
      microcycle_type: m.microcycle_type,
      phase: planPhaseByMeso.get(m.mesocycle_id) ?? "base",
      zone_targets: zoneTargetsByMicro.get(m.id) ?? [],
      methodology_quality_sessions_per_week: qspwByMeso.get(m.mesocycle_id) ?? null,
      planned_sessions_by_discipline: plannedByMicro.get(m.id),
    }));
  // Reservas de día para largas = nº de disciplinas con larga real (bici+carrera
  // en días distintos). DEBE coincidir con lo que reserva el scheduler
  // (session-scheduler) o la foto prescribe duras que no caben (sinColocar).
  // [it03: reducirlo por banda rompía esa coincidencia; la Z4 de carrera en
  //  corta la cubre el opener del taper — G3.]
  const longDayReservations = disciplines.filter((d) => d === "ciclismo" || d === "carrera").length;
  // F6 · LA FOTO DERIVADA DE LA MINI SEMANA (propuesta mini-semana-mesociclo
  // §5.1.1): en las semanas de un bloque con mini semana PROPIA, las celdas de
  // los deportes de los que ella habla salen de sus sesiones (una sesión tipo
  // = una sesión en su disciplina × zona), no de la doctrina — así no hay dos
  // Fotos. Las celdas editadas a mano (`is_manual_override`) siguen mandando:
  // las protege el paso 8, igual que siempre. FAIL-SOFT: sin la migración, o si
  // no se puede leer, ningún bloque la tiene y la Foto es la de siempre.
  const miniPorMeso = new Map<string, SesionTipo[]>();
  {
    const r = await leerMiniSemanasDelPlan(supabase, periodizationId);
    if (r.estado === "error") {
      console.error("[fillFotoGridCore] mini semanas sin leer — la Foto sale de la doctrina en todos los bloques", r.mensaje);
    } else {
      for (const b of r.bloques) if (b.propia && b.sesiones.length > 0) miniPorMeso.set(b.mesocicloId, b.sesiones);
    }
  }
  const cellsDeLaDoctrina = computeZoneDistribution(weeks, {
    disciplines: [...disciplines],
    availableDaysCount,
    longDayReservations,
    // Banda de distancia del evento → activa el SUELO DE VO2 en pico/build SOLO
    // en corta (sprint/olímpico): el pico corto no puede quedarse sin Z5+.
    distanceBand: distanceToBand(linkedDistance),
    // Paso 5b: sin intención declarada estas dos SON los defaults de doctrina.
    disciplineZoneBias: intentHooks.disciplineZoneBias,
    disciplineQualityFreq: intentHooks.disciplineQualityFreq,
  });
  const cells = fotoDelPlanConLasMiniSemanas(
    cellsDeLaDoctrina,
    microRows.filter((m) => computeSet.has(m.id)).map((m) => ({ microcycle_id: m.id, mesocycle_id: m.mesocycle_id })),
    miniPorMeso,
  );

  // 7. Map cells → rows (resolve discipline-specific zone_id).
  const now = new Date().toISOString();
  const rows: Array<{
    microcycle_id: string;
    zone_id: number;
    discipline_id: number;
    planned_sessions_count: number;
    updated_at: string;
  }> = [];
  for (const c of cells) {
    // «Desde la semana X»: se calcula con todas, se escribe solo el tramo.
    if (!fillSet.has(c.microcycle_id)) continue;
    const discId = disciplineIdByCode.get(c.discipline_code);
    if (discId == null) continue;
    const zoneId = zoneIdByCodeDisc.get(`${c.zone_code}|${discId}`);
    if (zoneId == null) continue;
    rows.push({
      microcycle_id: c.microcycle_id,
      zone_id: zoneId,
      discipline_id: discId,
      planned_sessions_count: c.sessions,
      updated_at: now,
    });
  }

  // 8. overwrite: clear the grid for the target weeks first — SALVO las celdas
  //    que el coach editó a mano (`is_manual_override = true`), que se
  //    preservan intactas igual que ya hacían sus hermanas
  //    `microcycle_plan_volume` (RPC seed_microcycle_plan_volume, migración
  //    20260701150000) y `microcycle_zone_targets`.
  //
  //    Son DOS guardas, no una: no basta con no borrarlas, porque el upsert de
  //    abajo tiene el mismo onConflict y las pisaría igualmente. Por eso la
  //    misma lectura sirve para (a) acotar el DELETE y (b) sacar esas
  //    coordenadas del payload que se reescribe.
  //
  //    En "fill-empty" no hace falta leer nada: ese modo solo toca semanas SIN
  //    ninguna fila de rejilla, así que no puede haber override que pisar.
  let zoneOverrideKeys: Set<string> | null = null;
  let overrideColumnMissing = false;
  if (mode === "overwrite") {
    const read = await readZoneOverrideKeys(supabase, microIdsToFill);
    if (read.status === "error") {
      return {
        ok: false,
        error: `No se pudo comprobar qué celdas están editadas a mano: ${read.message}`,
      };
    }
    if (read.status === "sin-columna") overrideColumnMissing = true;
    else zoneOverrideKeys = read.keys;

    const del = supabase
      .from("microcycle_zone_distribution")
      .delete()
      .in("microcycle_id", microIdsToFill);
    // `IS NOT TRUE` (no `= false`): cubre false Y null, así que da igual si
    // alguna fila viejísima quedara sin valor. Sin columna desplegada, borrado
    // incondicional: el comportamiento de antes de la migración.
    const { error: delErr } = await (overrideColumnMissing
      ? del
      : del.not("is_manual_override", "is", true));
    if (delErr) {
      return { ok: false, error: `No se pudo limpiar la rejilla previa: ${delErr.message}` };
    }
  }

  const rowsToWrite =
    zoneOverrideKeys != null && zoneOverrideKeys.size > 0
      ? rows.filter((r) => !zoneOverrideKeys.has(zoneCellKey(r.microcycle_id, r.zone_id, r.discipline_id)))
      : rows;

  if (rowsToWrite.length > 0) {
    const { error: insErr } = await supabase
      .from("microcycle_zone_distribution")
      .upsert(rowsToWrite, { onConflict: "microcycle_id,zone_id,discipline_id" });
    if (insErr) {
      return { ok: false, error: insErr.message };
    }
  }

  // CAPA 3 (docs/specs/planificacion-3-capas): tras sembrar rejilla + horas +
  // TSS, enlaza cada sesión con un entreno REAL del catálogo (o genera uno
  // adaptando la zona adyacente). No-fatal: la rejilla es el producto primario;
  // si el catálogo falla, el plan sigue siendo válido (solo sin entrenos aún).
  let assignmentsCreated: number | undefined;
  let assignmentsGenerated: number | undefined;
  let assignmentsUnresolved: number | undefined;
  let assignmentsPreserved: number | undefined;
  let strengthAssignmentsCreated: number | undefined;
  /** GUARDA DEL PASADO — ver FillFotoResult. `undefined` = Capa 3 no corrió. */
  let semanasVividasExcluidas: number | undefined;
  let diasVividosExcluidos: number | undefined;
  /** SEMANAS DEL ENTRENADOR — ver FillFotoResult. */
  let semanasDelEntrenadorExcluidas: number | undefined;
  let semanasDelEntrenadorWeekStarts: string[] | undefined;
  // Motivos de fallo de Capa 3 (calendario / fuerza) — ver
  // catalogAssignmentFailedWarning (plan-warnings.ts). Antes un `ok: false` de
  // assignCatalogWorkouts/assignStrengthSessions, o una excepción cualquiera,
  // desaparecía sin dejar NINGÚN rastro visible mientras el resultado seguía
  // anunciando éxito (`ok: true`, "N semanas · M celdas"). `capa3Stage` marca
  // en qué paso estamos por si el `catch` de abajo dispara SIN haber podido
  // distinguir cuál de las dos llamadas lanzó.
  const capa3Failures: Array<{ step: "calendario" | "fuerza"; detail: string }> = [];
  let capa3Stage: "calendario" | "fuerza" = "calendario";
  /**
   * Reglas de separacion rotas en el reparto final: se llena con lo del
   * endurance y luego con lo de la fuerza, y se emite UN aviso al cerrar la
   * Capa 3 (ver schedulerAdjustedWarning).
   */
  let schedulerAdjustments: SchedulerAdjustments | null = null;
  /**
   * HORIZONTE: semanas que esta pasada deja como INTENCIÓN a propósito (fuera
   * del horizonte y sin calendario previo). `null` con el horizonte apagado.
   */
  let semanasComoIntencion: Set<string> | null = null;
  try {
    // ALCANCE del calendario (P0): como MÁXIMO, las semanas que esta pasada ha
    // rellenado — así "Rellenar" (fill-empty) no puede tocar el calendario de
    // una semana cuya rejilla ni ha mirado. Si el caller acota más
    // (calendarMicrocycleIds), se intersecta: nunca puede AMPLIAR el alcance.
    const requested = options?.calendarMicrocycleIds;
    const requestedSet = requested == null ? null : new Set(requested);
    // HORIZONTE (R2): un acotado MÁS, del mismo tipo y en el mismo punto que el
    // del caller. `null` con el interruptor apagado (el default) → esta línea no
    // cambia nada. Los acotados se INTERSECTAN entre sí y con microIdsToFill:
    // como el del caller, el horizonte solo puede reducir el alcance, nunca
    // ampliarlo.
    const horizonteSet = await resolverHorizonteDelCalendario(supabase, periodizationId, microRows, microIds);
    // Lo que el horizonte deja como INTENCIÓN a propósito: el seguro de
    // cobertura de más abajo no lo puede contar como hueco de calendario.
    if (horizonteSet) semanasComoIntencion = new Set(microIds.filter((id) => !horizonteSet.has(id)));
    // Completar es una petición explícita sobre UNA semana: ni el horizonte
    // ni otro acotado la quitan (la guarda del pasado, sí).
    const acotados =
      completarId != null
        ? []
        : [requestedSet, horizonteSet].filter((s): s is Set<string> => s != null);
    // GUARDA DEL PASADO (J8): las semanas VIVIDAS se filtran ANTES de
    // intersectar — la guarda vive en el alcance, no en el borde. Ver
    // `calcularAlcanceDelCalendario` (y su § sobre por qué la REJILLA queda
    // fuera a propósito).
    const today = options?.today ?? todayIso();
    const alcance = calcularAlcanceDelCalendario({
      microIdsToFill: completarId != null ? [completarId] : microIdsToFill,
      weekStartById: new Map(microRows.map((m) => [m.id, m.week_start])),
      acotados,
      today,
    });
    const calendarMicrocycleIds = alcance.ids;
    // La capa cuenta lo suyo YA (aunque la asignación de abajo falle): las
    // vividas quedaron fuera igual, y el toast debe poder decirlo.
    semanasVividasExcluidas = alcance.semanasVividasExcluidas;
    // PATH B · GENERACIÓN ON-DEMAND (docs: lib/periodization/path-b-config.ts).
    // APAGADO por defecto: sin `MOTOR_PATH_B_GENERAR`, `buildPathBOption`
    // devuelve `undefined`, `assignCatalogWorkouts` no construye ningún hook y
    // `resolveOrGenerateAsync` delega en el `resolveOrGenerate` de siempre —
    // el plan que sale es bit a bit el de hoy, sin una sola llamada al LLM.
    // Encendido, las coordenadas sin NADA en el catálogo (nado Z4, bici Z3…)
    // reciben una sesión GENERADA en la zona CORRECTA, marcada
    // `generated_status:'pending'` para la cola "Por validar" del coach.
    const makeGenerateOnMiss = await buildPathBOption(supabase, periodizationId);
    const assigned = await assignCatalogWorkouts(supabase, periodizationId, undefined, longSessionTargets, {
      microcycleIds: calendarMicrocycleIds,
      // GUARDA DEL PASADO: el MISMO «hoy» que acotó el alcance de arriba — dos
      // relojes podrían discrepar justo en la medianoche de un lunes.
      today,
      ...(makeGenerateOnMiss ? { makeGenerateOnMiss } : {}),
      // El nivel REAL de cada disciplina, ya resuelto arriba (paso 1c). Sin
      // esto, assignCatalogWorkouts volvía a leerlo y lo promediaba.
      levelByDiscipline: disciplineLevels,
      // F1 · LESIÓN: `undefined` cuando no se pudo resolver (sin atleta,
      // ficha no desplegada, o lectura fallida) → comportamiento idéntico a
      // antes de F1. Con datos, recorta la elección de contenido y traduce
      // los días de piscina al scheduler (ver AssignCatalogOptions.constraints).
      constraints: engineConstraints,
      ...(completarId != null ? { completarSemanaId: completarId } : {}),
    });
    let weekSchedules: WeekSchedule[] = [];
    if (assigned.ok) {
      assignmentsCreated = assigned.created;
      assignmentsGenerated = assigned.generated;
      assignmentsUnresolved = assigned.unresolved;
      assignmentsPreserved = assigned.preserved;
      // GUARDA DEL PASADO: lo que quitó ESTA capa + lo que quitara el motor
      // (0 en el flujo normal, porque el alcance ya llega limpio; >0 solo si
      // un caller le pasara vividas directamente). Y el grano de día de la
      // semana en curso, que solo el motor conoce.
      semanasVividasExcluidas =
        alcance.semanasVividasExcluidas + (assigned.semanasVividasExcluidas ?? 0);
      diasVividosExcluidos = assigned.diasVividosExcluidos ?? 0;
      // SEMANAS DEL ENTRENADOR: el motor las dejó fuera enteras; se devuelven
      // con fecha para que la pantalla diga cuáles («salté 2 semanas tuyas»).
      semanasDelEntrenadorExcluidas = assigned.semanasDelEntrenadorExcluidas ?? 0;
      {
        const weekStartById = new Map(microRows.map((m) => [m.id, m.week_start] as const));
        semanasDelEntrenadorWeekStarts = (assigned.semanasDelEntrenadorIds ?? [])
          .map((id) => weekStartById.get(id))
          .filter((w): w is string => w != null)
          .sort();
      }
      weekSchedules = assigned.weekSchedules;
      // Honestidad: si hubo contenido generado (adaptado de zona adyacente),
      // avísalo al coach en el mismo panel de avisos que ya lee (F2 · Capa 3).
      const genWarn = generatedContentWarning(assigned.generated);
      if (genWarn) {
        const wErr = await appendPlanWarning(supabase, periodizationId, genWarn);
        if (wErr) console.error("[fillFotoGridCore] contenido_generado", wErr);
      }
      // PATH B: sesiones GENERADAS enteras (zona CORRECTA), canal propio para
      // no confundirlas con lo ADAPTADO de la zona vecina. Siempre 0 con el
      // interruptor apagado.
      const genNewWarn = generatedNewSessionsWarning(assigned.generatedNew);
      if (genNewWarn) {
        const wErr = await appendPlanWarning(supabase, periodizationId, genNewWarn);
        if (wErr) console.error("[fillFotoGridCore] sesion_generada_nueva", wErr);
      }
      // Avisos del scheduler (semanas donde no cupieron todas las reglas): antes se
      // descartaban; ahora llegan al panel del coach (P2 it12). El aviso se
      // EMITE más abajo, después de colocar la fuerza: la fuerza también puede
      // romper reglas de separación (es la que tiene evidencia de verdad) y el
      // coach debe leer UN solo aviso con todo, no dos a medias.
      schedulerAdjustments = {
        weeksWithWarnings: assigned.schedWarningWeeks,
        twoHardSameDay: assigned.placementBreaches.twoHardSameDay,
        overCapacity: assigned.placementBreaches.overCapacity,
        strengthWithHard: assigned.placementBreaches.strengthWithHard,
        sameSystemTooClose: assigned.placementBreaches.sameSystemTooClose,
        outsideAllowedDays: assigned.placementBreaches.outsideAllowedDays,
        details: [...assigned.placementBreaches.details],
      };
      // BRECHA DE NIVEL: coordenadas servidas con un nivel que no es el del
      // atleta porque la biblioteca no lo tiene (el fallback de nivel de
      // resolveCatalogWorkout, hasta ahora mudo). Agregado por coordenada, con
      // la acción según el caso. Idempotente por el upsert (periodization_id,
      // code) de appendPlanWarning + el delete+insert del paso 1c.
      const gapWarn = levelGapWarning(assigned.levelGaps);
      if (gapWarn) {
        const wErr = await appendPlanWarning(supabase, periodizationId, gapWarn);
        if (wErr) console.error("[fillFotoGridCore] brecha_nivel", wErr);
      }
      // BLOQUE SIN ESCALERA: mismo patrón — el motor ya sabía esto sesión a
      // sesión (assignCatalogWorkouts) y hasta ahora se perdía al volver. Solo
      // cuenta como hueco lo de Z3+; los rodajes de Z1/Z2 van nombrados aparte
      // dentro del propio mensaje. Ver plan-warnings.ts § "BLOQUE SIN ESCALERA".
      const ladderWarn = noLadderBlockWarning({
        noLadderCount: assigned.noLadderCount,
        noLadderByDesignCount: assigned.noLadderByDesignCount,
      });
      if (ladderWarn) {
        const wErr = await appendPlanWarning(supabase, periodizationId, ladderWarn);
        if (wErr) console.error("[fillFotoGridCore] bloque_sin_escalera", wErr);
      }
      // ENTRENO REPETIDO: comparte raíz con el anterior (poca profundidad de
      // catálogo) pero es otro hecho y otra lectura, así que va en su propio
      // código desde que el de escalera se recalcula al LEER el plan.
      const repeatWarn = repeatedWorkoutWarning({
        repeatedCount: assigned.repeatedCount,
      });
      if (repeatWarn) {
        const wErr = await appendPlanWarning(supabase, periodizationId, repeatWarn);
        if (wErr) console.error("[fillFotoGridCore] entreno_repetido", wErr);
      }
      // F1 · LESIÓN: qué se ha adaptado DE VERDAD en este calendario por las
      // restricciones de la ficha — complementa a `restriccion_lesion`
      // (QUÉ restricción manda y POR QUÉ lesión, calculado en el paso 1c)
      // con el QUÉ pasó realmente con las sesiones de ESTE plan.
      const restrictionWarn = restrictionContentAdjustedWarning({
        excludedCount: assigned.restrictedExcludedCount,
        zoneCappedCount: assigned.restrictedZoneCappedCount,
        zoneCapGapCount: assigned.restrictedZoneCapGapCount,
      });
      if (restrictionWarn) {
        const wErr = await appendPlanWarning(supabase, periodizationId, restrictionWarn);
        if (wErr) console.error("[fillFotoGridCore] restriccion_adaptada", wErr);
      }
    } else {
      // Antes esto no dejaba NINGÚN rastro: `ok: true` seguía saliendo del
      // todo con "N semanas · M celdas" sin que nada dijera que el calendario
      // se quedó exactamente como estaba. Ver catalogAssignmentFailedWarning.
      capa3Failures.push({ step: "calendario", detail: assigned.error });
    }

    // FASE 2b — la FUERZA llega al calendario. Hermana de assignCatalogWorkouts
    // y en su MISMO bloque no-fatal: la fuerza no vive en
    // `microcycle_zone_distribution` (no tiene zonas), sino en las sesiones de
    // gym que seedPlanVolumeCore ya sembró en `microcycle_plan_volume`. Corre
    // DESPUÉS para poder esquivar los días duros que acaba de colocar el
    // endurance (weekSchedules) y porque su hermana borra y recrea las
    // asignaciones planificadas del plan. Si `assignCatalogWorkouts` devolvió
    // ok:false (p.ej. catálogo vacío) la fuerza SIGUE colocándose: solo pierde
    // la información de días duros.
    capa3Stage = "fuerza";
    // F1 · LESIÓN: `constraints.noStrength` (sin_fuerza) hace que esta
    // llamada no cree fuerza nueva — `undefined` cuando no se pudo resolver
    // (comportamiento idéntico a antes de F1).
    // GUARDA DEL PASADO: mismo «hoy» también para la fuerza (recorre el plan
    // entero por su cuenta — sin esto resembraba gym en semanas ya vividas).
    // ALCANCE: el MISMO que el de la resistencia. Antes la fuerza recorría el
    // plan entero por libre: con el horizonte encendido escribía gimnasio en
    // las 52 semanas, y esas semanas entraban luego por el suelo del
    // horizonte (horizonte-encendido.test.ts). Si la resistencia falló, el
    // alcance calculado aquí arriba (la fuerza aplica su propia guarda de las
    // semanas del entrenador).
    const alcanceFuerza = assigned.ok ? assigned.alcanceEscrito : calendarMicrocycleIds;
    const strength = await assignStrengthSessions(
      supabase,
      periodizationId,
      weekSchedules,
      engineConstraints,
      today,
      alcanceFuerza,
      completarId ?? undefined,
    );
    if (strength.ok) {
      strengthAssignmentsCreated = strength.created;
      // La fuerza junto a una dura es la regla CON evidencia (Robineau 2016);
      // hasta ahora su colocador la rompía en silencio cuando no le quedaba
      // día libre. Se acumula en el MISMO aviso que el resto del reparto.
      if (schedulerAdjustments) {
        schedulerAdjustments.strengthWithHard += strength.placementBreaches.strengthWithHard;
        schedulerAdjustments.overCapacity += strength.placementBreaches.overCapacity;
        schedulerAdjustments.details = [
          ...schedulerAdjustments.details,
          ...strength.placementBreaches.details,
        ];
      } else if (
        strength.placementBreaches.strengthWithHard > 0 ||
        strength.placementBreaches.overCapacity > 0
      ) {
        schedulerAdjustments = {
          weeksWithWarnings: 0,
          twoHardSameDay: 0,
          overCapacity: strength.placementBreaches.overCapacity,
          strengthWithHard: strength.placementBreaches.strengthWithHard,
          sameSystemTooClose: 0,
          outsideAllowedDays: 0,
          details: [...strength.placementBreaches.details],
        };
      }
    } else {
      console.error("[fillFotoGridCore] assignStrengthSessions", strength.error);
      capa3Failures.push({ step: "fuerza", detail: strength.error });
    }

    // UN SOLO aviso de calendario, con endurance + fuerza dentro.
    if (schedulerAdjustments) {
      const schedWarn = schedulerAdjustedWarning(schedulerAdjustments);
      if (schedWarn) {
        const wErr = await appendPlanWarning(supabase, periodizationId, schedWarn);
        if (wErr) console.error("[fillFotoGridCore] calendario_ajustado", wErr);
      }
    }
  } catch (err) {
    // Antes esto era mudo del todo (ni console.error): un fallo aquí
    // desaparecía sin dejar rastro y el resultado seguía anunciando éxito.
    // Sigue siendo NO-FATAL (enlazar entrenos es aditivo, nunca tumba el
    // rellenado) pero ahora se registra Y se avisa al coach — mismo criterio
    // que el resto de esta Capa 3.
    console.error(`[fillFotoGridCore] Capa 3 (${capa3Stage}) threw`, err);
    capa3Failures.push({
      step: capa3Stage,
      detail: err instanceof Error ? err.message : String(err),
    });
  }

  // SEGURO DE COBERTURA (ver § "COBERTURA DE CALENDARIO" en plan-warnings.ts):
  // ni `ok:false` ni `unresolved` cazan el caso real de "Ironman Vitoria
  // 2027" — 19 semanas con la rejilla perfectamente sembrada (8
  // sesiones/semana) y CERO asignaciones de catálogo, porque esas semanas
  // quedaron fuera de `calendarMicrocycleIds` mientras la rejilla SÍ las
  // cubría (assign-catalog-workouts.ts, "Semana fuera del alcance… no se le
  // crean filas"). La pregunta aquí no es "¿falló la llamada?" sino "¿el
  // calendario de lo que ESTA pasada acaba de escribir en la rejilla tiene de
  // verdad algo?". Se salta si `capa3Failures` YA tiene un motivo de
  // "calendario" (el mensaje de `ok:false`/excepción ya es más específico) y
  // corre SIEMPRE que haya rejilla nueva que comprobar — gane o pierda el
  // try de arriba, exactamente igual que el resto de esta Capa 3.
  if (!capa3Failures.some((f) => f.step === "calendario")) {
    try {
      const gridSessionsByMicro = new Map<string, number>();
      for (const r of rowsToWrite) {
        // HORIZONTE: una semana que se quedó como intención A PROPÓSITO no es
        // un hueco — no tener calendario es justo lo que se pidió.
        if (semanasComoIntencion?.has(r.microcycle_id)) continue;
        gridSessionsByMicro.set(
          r.microcycle_id,
          (gridSessionsByMicro.get(r.microcycle_id) ?? 0) + r.planned_sessions_count,
        );
      }
      if (gridSessionsByMicro.size > 0) {
        const { data: covRows, error: covErr } = await supabase
          .from("workout_assignments")
          .select("microcycle_id, workout_id, session_id, custom_description")
          .in("microcycle_id", [...gridSessionsByMicro.keys()])
          .eq("status", "planned");
        if (covErr) {
          console.error("[fillFotoGridCore] coverage check", covErr);
        } else {
          const realByMicro = new Map<string, number>();
          for (const a of (covRows ?? []) as Array<{
            microcycle_id: string;
            workout_id: number | null;
            session_id: string | null;
            custom_description: string | null;
          }>) {
            // Fuerza: no cubre una sesión de la rejilla (que no tiene zonas
            // de gimnasio) — mismo reconocimiento que assign-strength-
            // sessions.ts usa para no duplicarse a sí mismo.
            if (a.workout_id == null && a.session_id == null && isStrengthDoseTitle(a.custom_description)) {
              continue;
            }
            realByMicro.set(a.microcycle_id, (realByMicro.get(a.microcycle_id) ?? 0) + 1);
          }
          const coverageWeeks: CalendarCoverageWeek[] = [...gridSessionsByMicro.entries()].map(
            ([microcycleId, gridSessions]) => ({
              microcycleId,
              gridSessions,
              realAssignments: realByMicro.get(microcycleId) ?? 0,
            }),
          );
          const detail = calendarCoverageGapDetail(coverageWeeks);
          if (detail) capa3Failures.push({ step: "calendario", detail });
        }
      }
    } catch (err) {
      // No-fatal como el resto de Capa 3: un fallo AQUÍ (comprobando si algo
      // falló) no puede tumbar un rellenado que sí funcionó.
      console.error("[fillFotoGridCore] coverage check threw", err);
    }
  }

  if (capa3Failures.length > 0) {
    const capa3Warn = catalogAssignmentFailedWarning(capa3Failures);
    if (capa3Warn) {
      const wErr = await appendPlanWarning(supabase, periodizationId, capa3Warn);
      if (wErr) console.error("[fillFotoGridCore] capa3_fallida", wErr);
    }
  }

  return {
    ok: true,
    filledMicrocycles: microIdsToFill.length,
    // Celdas REALMENTE escritas: las editadas a mano no se cuentan porque no se
    // han tocado (el toast de la foto no puede apuntarse un trabajo que no hizo).
    cells: rowsToWrite.length,
    zoneOverridesPreserved: overrideColumnMissing ? undefined : (zoneOverrideKeys?.size ?? 0),
    planVolumeRows,
    tssRows,
    assignmentsCreated,
    assignmentsGenerated,
    assignmentsUnresolved,
    assignmentsPreserved,
    strengthAssignmentsCreated,
    semanasVividasExcluidas,
    diasVividosExcluidos,
    semanasDelEntrenadorExcluidas,
    semanasDelEntrenadorWeekStarts,
  };
}
