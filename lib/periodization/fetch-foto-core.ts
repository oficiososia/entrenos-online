/**
 * Testable core of the "foto" fetcher.
 *
 * This module deliberately has NO `server-only` import so vitest can exercise
 * it directly. The thin server wrapper lives in `./fetch-foto.ts` and only
 * adds the React `cache` + the real supabase server client.
 */

import { addDays, parseDate, formatDate } from "./utils";
import {
  NIVELES_EMBED,
  nivelesPorDisciplina,
  type FilaNivelEmbebida,
  type NivelDeDisciplina,
} from "@/lib/athletes/niveles-por-disciplina";
import {
  resolverCicloDeRecuperacion,
  type CicloDeRecuperacion,
} from "./ciclo-de-recuperacion";
import { modulateZoneTargetsByType } from "./foto-fill";
import { fetchPertenencia } from "@/lib/grupos/pertenencia";
import { leerObjetivosEfectivos } from "@/lib/carreras/leer-carreras";
import { leerFormaDelPlan } from "./forma-del-plan-queries";
import { formaDelPlanLeido, type FormaDelPlanLeida } from "./forma-del-plan";
import type { MapaDelAtletaLeido } from "./mapa-temporada/fuente-del-atleta";
import { resolveWeekPlansByMicrocycle } from "./mesocycle-progression";
import { planPhaseFromTrainingPhaseCode } from "./discipline-volume";
import { plannedEcoFromZonePct, weeklyEcoLoad, type EcoSession } from "@/lib/planning/eco-load";
import type { PlanPuestoDeSemana } from "./foto-plan-puesto";
import type { WorkoutStructure } from "@/lib/workouts/structure";
import {
  isBrickSession,
  effectiveSegmentDiscipline,
  type BrickSegmentInput,
} from "@/lib/workouts/brick-split";
import {
  classifyTsb,
  computeAcwrSeries,
  estimateLongSessionHours,
  type TsbStatus,
  type AcwrStatus,
} from "./coach-metrics";
import type { FuenteDeCarga } from "./carga-del-plan";

export type PeriodizationFoto = {
  periodization: {
    id: string;
    name: string;
    start_date: string;
    end_date: string;
    methodology_name: string | null;
    recovery_cycle_weeks_override: number | null;
    /**
     * Ciclo de recuperación RESUELTO (cascada plan→atleta) — el valor que el
     * motor USA de verdad para la cadencia de descargas. `null` = doctrina por
     * fase (base→4+1, build→3+1, peak→2+1). Opcional para no romper fixtures
     * que construyen el payload a mano (mismo criterio que
     * `coach_block_objective`).
     */
    ciclo_de_recuperacion?: CicloDeRecuperacion | null;
    /**
     * Lo que daría «Heredar» (sin override del plan): excepción → grupo →
     * ficha. Para que el selector diga de dónde hereda. Opcional (fixtures).
     */
    ciclo_heredado?: CicloDeRecuperacion | null;
    athlete: {
      id: string;
      first_name: string;
      last_name: string;
      weekly_hours_target: number | null;
      min_weekly_hours: number | null;
      max_weekly_hours: number | null;
      recovery_cycle_weeks: number | null;
      /**
       * NIVEL del atleta por disciplina (N1-N10 de `athlete_discipline_levels`,
       * el que usa el motor), ordenado nado → bici → carrera. Opcional para no
       * romper fixtures que construyen el payload a mano.
       */
      niveles?: NivelDeDisciplina[];
      /**
       * El CTL de HOY, el del ancla de la forma prevista (`formaDeHoy`,
       * ctl-de-hoy.ts): calculado al vuelo, `null` si no sostiene una
       * proyeccion. Ya NO es la columna `athletes.current_ctl`.
       */
      current_ctl: number | null;
    };
  };
  weeks: Array<{
    microcycle_id: string;
    week_number: number;
    week_start: string;
    mesocycle_id: string;
    mesocycle_label: string;
    /**
     * `mesocycles.coach_block_objective` — LA fuente única de "Objetivo del
     * bloque" (fusión, ver mesocycle-mode-actions.ts/mesocycle-bar.tsx).
     * Redundante por semana (mismo criterio que `mesocycle_id`/
     * `mesocycle_label`, ya redundantes): así la Foto pinta el objetivo en el
     * primer microciclo de cada bloque con un colSpan, sin una consulta ni un
     * agrupamiento aparte. `null` = el coach no ha escrito objetivo para este
     * bloque todavía — la Foto NUNCA debe rellenar este hueco con la
     * sugerencia de plantilla por fase (NOTE_BY_PHASE): esa sugerencia es un
     * affordance de EDICIÓN en mesocycle-bar.tsx/mesocycle-mode-panel.tsx,
     * nunca un dato — pintarla aquí (una vista de lectura/revisión) sería
     * atribuirle al coach un texto que no escribió. Opcional para no romper
     * fixtures de test que construyen `PeriodizationFoto["weeks"]` a mano sin
     * este campo (mismo motivo que `plan_volume_computed_by_discipline`).
     */
    coach_block_objective?: string | null;
    phase_code: string | null;
    phase_label: string | null;
    /**
     * Tipo de la semana (CARGA/IMPACTO/REC/RECU/AJUSTE). El valor PERSISTIDO en
     * `microcycles.microcycle_type` manda; si está a NULL se DERIVA con el mismo
     * motor determinista que sembró las horas (`resolveWeekPlansByMicrocycle`),
     * de forma que la foto nunca muestra "—" en una semana que el motor sí
     * periodizó. Ver `microcycle_type_is_derived`.
     */
    microcycle_type: string | null;
    /**
     * true cuando `microcycle_type` NO viene de BD sino de la derivación del
     * motor. La UI lo marca para no mentir sobre lo que hay guardado (un
     * "Limpiar" sobre una celda derivada la devuelve al valor derivado, no a
     * vacío).
     */
    microcycle_type_is_derived: boolean;
    target_tss: number | null;
    /** TSS real: suma de workout_assignments.actual_tss del microciclo. null si sin asignaciones. */
    tss_real: number | null;
    /** ECO planeado: calculado desde microcycle_zone_targets + plan_volume por disciplina. */
    eco_planned: number | null;
    /**
     * true cuando la carga PLANEADA (ECO/TSS) es una ESTIMACIÓN del modelo
     * (horas × % de zona) sin entrenos concretos asociados al microciclo →
     * la UI muestra "≈". Pasa a false cuando hay entrenos asignados (Z2+),
     * momento en que la carga está respaldada por trabajo real y se puede ver
     * qué entrenos la componen (drill-down).
     */
    planned_load_is_estimate: boolean;
    /** ECO real: calculado desde las estructuras de los entrenos asignados al microciclo. */
    eco_real: number | null;
    notes: string | null;
    competition: { name: string; priority: string; sport: string | null } | null;
    test: string | null;
    plan_volume_by_discipline: Record<
      string,
      {
        planned_distance_m: number | null;
        planned_duration_s: number | null;
        planned_sessions_count: number | null;
        notes: string | null;
        /** true si el coach edito esta celda a mano (ver migracion plan_volume_manual_override). */
        is_manual_override: boolean;
      }
    >;
    /**
     * Fallback COMPUTADO (sin migracion) de `plan_volume_by_discipline` para
     * cuando la celda no trae dato propio (el coach no ha escrito nada, o
     * "Rellenar foto" no llego a esta semana): `duration_s` = misma fuente que
     * `eco_planned` (horas planeadas por disciplina); `sessions_count` = suma
     * de `zone_distribution[].sessions_by_discipline[disc]` en TODAS las
     * zonas — una fuente INDEPENDIENTE de `microcycle_plan_volume`, asi que
     * rellena el hueco incluso cuando esa tabla esta vacia del todo. Un
     * override manual en `microcycle_plan_volume` SIEMPRE manda; este objeto
     * solo aporta el "plan B" que pinta la UI, nunca sobreescribe BD.
     * Opcional para no romper fixtures de test que construyen
     * `PeriodizationFoto["weeks"]` a mano sin este campo.
     */
    plan_volume_computed_by_discipline?: Record<
      string,
      { duration_s: number | null; sessions_count: number | null }
    >;
    /**
     * LO QUE HAY PUESTO en el calendario de esta semana, contado desde sus
     * entrenos (`workout_assignments`) y no desde la rejilla del motor: sesiones,
     * segundos y metros por disciplina, y sesiones y minutos por zona
     * (`foto-plan-puesto.ts`, sobre la cuenta única de
     * `totales-por-disciplina.ts`). Es lo que enseña la Foto de SOLO LECTURA en
     * sus filas PLAN y de zona. NO lo rellena esta lectura: lo añade
     * `cargarFotoDelPlan` (foto-del-plan.ts). Ausente = no leído (y, con
     * `data_issues` «assignments», no se pudo leer); vacío = ningún entreno
     * puesto.
     */
    plan_puesto?: PlanPuestoDeSemana;
    zone_distribution: Array<{
      zone_code: string;
      sessions_by_discipline: Record<string, number>;
      /**
       * Minutos planeados por disciplina EN ESTA ZONA (vista "tiempo" del
       * toggle sesion/tiempo de la foto): horas planeadas de la disciplina esa
       * semana (segundos) × % de ESTA zona / 100 / 60, redondeado. MISMA
       * fuente que `eco_planned` (hoursByDisc + zonePct via
       * `plannedEcoFromZonePct`) → nunca puede divergir del ECO ni del toggle
       * TSS/ECO. `{}` cuando no hay % de zona sembrado para este microciclo
       * (sin filas en `microcycle_zone_targets`).
       *
       * Deliberadamente NO se fuerza a cuadrar con `sessions_by_discipline`:
       * una zona al 3% del tiempo semanal puede redondear a 0 sesiones y aun
       * asi aparecer aqui con minutos > 0 — es el objetivo de la vista
       * "tiempo" (revela lo que "sesion" esconde por redondeo), no un bug.
       * Opcional por el mismo motivo que `plan_volume_computed_by_discipline`.
       */
      minutes_by_discipline?: Record<string, number>;
    }>;
    /**
     * % objetivo por zona (microcycle_zone_targets) + si esa fila es un
     * override manual del coach (is_manual_override=true). Fase 4: contrato
     * de "tres estados de celda": motor / editado a mano / real. El motor
     * (fillFotoGridCore) nunca reescribe esta tabla; solo `shape_foto_distribution`
     * (via upsertMicrocycleZoneTargets) marca is_manual_override=true al aceptar
     * una propuesta editada por el coach.
     */
    zone_targets: Array<{
      zone_code: string;
      target_pct: number;
      is_manual_override: boolean;
    }>;
    /**
     * Fase 7 (cierre, `plan-implementacion.md`): filas nuevas del coach que
     * `revision-mockup.md` P1.2 marca como ausentes. TSB, CTL y rampa son los
     * del MAPA DE TEMPORADA del plan (`leerFormaDelPlan`,
     * forma-del-plan-queries.ts: `formaPrevista` desde el ancla de hoy con la
     * carga de `cargaDiariaDelPlan`, en TSS — lo puesto + la estimación de lo que falta de los
     * bloques); el ACWR, `computeAcwrSeries` sobre ESA carga semanal. El ECO
     * no entra: es otra moneda y solo se pinta. Ver `v2-fields.md` para el
     * long-ride/long-run (sin modelo de sesion discreta).
     */
    coach_metrics: {
      /**
       * TSB al final del domingo de esta semana (`formaPrevista`, EWMA 42/7; real si ya pasó).
       * `null` tambien cuando NO hay CTL de partida conocido para el atleta
       * (`resolveStartCtl` -> `known: false`): sin ancla no se proyecta nada,
       * en vez de proyectar desde un cero inventado. Lo mismo aplica a
       * `tsb_status`, `ctl_projected` y toda la fila de rampa.
       */
      tsb_projected: number | null;
      tsb_status: TsbStatus | null;
      /** CTL proyectado al final de esta semana (misma serie que tsb_projected). */
      ctl_projected: number | null;
      /**
       * De dónde sale la carga con la que se proyecta la semana: «sesiones»
       * (lo puesto) o «estimación» (las horas de su bloque). `null` sin forma.
       * Opcional para no romper fixtures que construyen la Foto a mano.
       */
      fuente_carga?: FuenteDeCarga | null;
      /** Delta CTL vs la semana anterior. null en la primera semana de la serie
       * y en TODAS las semanas si el CTL de partida es desconocido. */
      ramp_delta_ctl: number | null;
      /** Cap D-B (Fase 2) para esta semana, misma unidad que ramp_delta_ctl. */
      ramp_cap_ctl: number;
      /** true si ramp_delta_ctl supera ramp_cap_ctl: aviso visual en la fila. */
      ramp_exceeds_cap: boolean;
      /** Horas estimadas (heuristica 30% del total semanal) de la tirada larga (carrera). */
      long_run_hours: number | null;
      /** Horas estimadas (heuristica 30% del total semanal) del rodaje largo (ciclismo). */
      long_ride_hours: number | null;
      /** ACWR (agudo:cronico) sobre la carga PLANEADA: SEPARADO del cumplimiento (P0.4). */
      acwr: number | null;
      acwr_status: AcwrStatus | null;
      /** Nº total de sesiones planeadas (todas las disciplinas, incl. gimnasio) esa semana. */
      sessions_total: number | null;
    };
  }>;
  disciplines: Array<{ id: number; code: string; name: string; order_index: number }>;
  zones: Array<{ id: number; code: string; order_index: number }>;
  /**
   * Bugfix (Foto vacía por timeout silencioso, plan 00d6cfc5 "Ironman Vitoria
   * 2027" — 4 bloques/38 semanas/214 asignaciones en BD, pantalla vacía):
   * labels de las consultas SECUNDARIAS (fase de enriquecimiento sobre Q1 —
   * fases/disciplinas/zonas/eventos/volumen/distribución de zona/tests/
   * targets de zona/asignaciones) que FALLARON al construir esta foto, p.ej.
   * 57014 por statement_timeout bajo carga concurrente (confirmado contra los
   * logs de Postgres del proyecto: la RLS de estas tablas usa
   * `fn_microcycle_managed_by_coach`/`fn_microcycle_owned_by_athlete`, SQL
   * SECURITY DEFINER con `SET search_path` — eso IMPIDE que Postgres inlinee
   * la función, así que la paga como llamada opaca UNA VEZ POR FILA; medido
   * directamente contra este plan: ~1.4s solo para filtrar por RLS las 214
   * filas de `workout_assignments`, aislado y sin contar los joins reales de
   * la consulta ni la concurrencia de producción).
   *
   * Vacío = todas las consultas fueron bien. Cuando NO está vacío, los campos
   * derivados de esas fuentes (zone_distribution, zone_targets,
   * plan_volume_by_discipline, tss_real/eco_real, competition, test,
   * phase_label si "phases" falló) pueden estar INCOMPLETOS aunque `weeks`
   * los muestre vacíos: no es "no hay dato", es "no se pudo leer". La UI
   * (periodization-foto.tsx) usa esto para pintar un aviso explícito y marcar
   * las filas afectadas como "no disponible" — nunca como cero/vacío en
   * silencio ("0%" y "no lo sé" no son lo mismo).
   */
  data_issues?: FotoDataIssue[];
};

/** Ver `PeriodizationFoto.data_issues`. */
export interface FotoDataIssue {
  query:
    | "phases"
    | "disciplines"
    | "zones"
    | "events"
    | "plan_volume"
    | "zone_dist"
    | "tests"
    | "zone_targets"
    | "assignments"
    /** Los entrenos puestos de cada semana (`plan_puesto`), que lee `cargarFotoDelPlan`. */
    | "plan_puesto"
    /** La forma prevista del plan (`leerFormaDelPlan`) o su ancla: TSB, CTL, rampa y ACWR no disponibles. */
    | "forma"
    /** Algo que la forma usa y no se pudo leer (lo puesto, las carreras, el grupo): la forma sale a medias. */
    | "forma_parcial";
  /** Mensaje crudo de Postgres/PostgREST (para logging/soporte; la UI lo resume con un label en español). */
  message: string;
}

/**
 * Maps a `training_phases.code` to its Excel-style Spanish row label.
 *
 *   base + build → PREPARATORIO
 *   peak          → ESPECÍFICO
 *   race          → COMP
 *   transition    → TRANSICION
 *   anything else → upper-cased fallback (keeps grouping deterministic).
 */
export function mapPhaseCodeToLabel(code: string | null | undefined): string | null {
  if (!code) return null;
  const c = code.toLowerCase();
  if (c === "base" || c === "build") return "PREPARATORIO";
  if (c === "peak") return "ESPECÍFICO";
  if (c === "race") return "COMP";
  if (c === "transition" || c === "transicion" || c === "transición") return "TRANSICIÓN";
  // Los códigos de `training_phases` van sin tilde; lo que se lee, con ella.
  if (c === "especifico" || c === "específico") return "ESPECÍFICO";
  if (c === "competicion" || c === "competición") return "COMPETICIÓN";
  return code.toUpperCase();
}

export interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

/**
 * Falla real de Postgres/PostgREST (57014 timeout, conexión...) en una
 * consulta FUNDACIONAL (Q1: existe el plan y cuál es su esqueleto de
 * semanas). Se PROPAGA en vez de devolver `null` — `null` aquí significa "el
 * plan no existe", y `app/(app)/periodization/[id]/page.tsx` lo pinta
 * literalmente como "Aún no hay foto. Usa Rellenar foto." (mentira para un
 * plan con 214 asignaciones cuya única culpa fue que la consulta tardó
 * demasiado bajo carga concurrente). Mismo criterio EXACTO que
 * `throwOnQueryError` en `lib/periodization/queries.ts`
 * (`fetchPeriodizationById`, bugfix hermano del mismo día — mismo síntoma,
 * misma familia de RLS): cero filas SÍ es "no existe" (`.maybeSingle()` lo
 * distingue de un error: `data: null, error: null`); un ERROR nunca lo es.
 * Al no capturarse, la excepción sube por `fetch-foto.ts` hasta el
 * `Promise.all` de la página y cae en `app/(app)/error.tsx` (ya existe,
 * mensaje honesto + botón "Reintentar").
 */
function throwOnFotoQueryError(
  context: string,
  periodizationId: string,
  error: unknown,
): void {
  if (!error) return;
  console.error(`[fetchPeriodizationFoto] ${context}`, error);
  const e = error as { message?: string; code?: string };
  throw new Error(
    `[fetchPeriodizationFoto] ${context} (periodización ${periodizationId}): ${e.message ?? String(error)} (código ${e.code ?? "?"})`,
  );
}

export async function fetchPeriodizationFotoWithClient(
  supabase: SupabaseLike,
  periodizationId: string,
  opts: {
    /**
     * El mapa de temporada del atleta YA leído (la página de su temporada lo
     * lee antes): si es el de este plan, la forma sale de él y no se vuelve a
     * leer nada (`leerFormaDelPlan` son ~20 consultas).
     */
    mapa?: MapaDelAtletaLeido | null;
  } = {},
): Promise<PeriodizationFoto | null> {
  // ------------------------------------------------------------------------
  // Q1a/Q1b/Q1c — periodización+atleta / mesociclos / microciclos, en TRES
  // consultas PLANAS en vez del embed anidado de 3 niveles que había aquí
  // antes (`periodizations -> mesocycles -> microcycles`). Ese embed obligaba
  // a PostgREST a resolver, DENTRO de una sola sentencia, la RLS EXISTS
  // correlacionada de `mesocycles_owner` Y `microcycles_owner` anidada — el
  // MISMO "planner expande políticas en cascada" ya diagnosticado y separado
  // en `fetchPeriodizationById` (lib/periodization/queries.ts, bugfix hermano
  // del mismo día: 57014 con `statement_timeout=8s` del rol `authenticated`
  // bajo carga concurrente — confirmado en los logs de Postgres del proyecto,
  // decenas de "canceling statement due to statement timeout" en ~15 min).
  // Aquí se replica la MISMA separación en 3 sentencias, cada una filtrando
  // por columna indexada (verificado vía Supabase MCP — `mesocycles_periodization_idx`
  // en `mesocycles(periodization_id, order_index)` y `microcycles_meso_idx`
  // en `microcycles(mesocycle_id, week_start)` YA EXISTEN, no hace falta
  // migración):
  //   Q1a — periodizations.eq(id) + athletes!inner (igual que antes, sin el
  //         embed de mesociclos/microciclos).
  //   Q1b — mesocycles.eq(periodization_id) → mesocycles_periodization_idx.
  //   Q1c — microcycles.in(mesocycle_id)    → microcycles_meso_idx.
  // Q1c depende de los ids que devuelve Q1b, así que no puede entrar en el
  // mismo Promise.all que Q1a/Q1b (mismo motivo que fetchPeriodizationById).
  // ------------------------------------------------------------------------
  const { data: periodData, error: pErr } = await supabase
    .from("periodizations")
    .select(
      `
      id, name, start_date, end_date,
      recovery_cycle_weeks_override, methodology_id,
      athletes!inner (
        id, first_name, last_name, weekly_hours_target,
        min_weekly_hours, max_weekly_hours,
        recovery_cycle_weeks,
        ${NIVELES_EMBED}
      )
      `,
    )
    .eq("id", periodizationId)
    .maybeSingle();

  throwOnFotoQueryError("Q1a (periodización + atleta)", periodizationId, pErr);
  if (!periodData) return null;

  interface RawPeriodization {
    id: string;
    name: string;
    start_date: string;
    end_date: string;
    recovery_cycle_weeks_override: number | null;
    methodology_id: string | null;
    athletes: {
      id: string;
      first_name: string;
      last_name: string;
      weekly_hours_target: number | null;
      min_weekly_hours: number | null;
      max_weekly_hours: number | null;
      recovery_cycle_weeks: number | null;
      athlete_discipline_levels?: FilaNivelEmbebida[] | null;
    } | null;
    mesocycles: Array<{
      id: string;
      phase_id: number;
      start_date: string;
      end_date: string;
      order_index: number;
      coach_block_objective: string | null;
      microcycles: Array<{
        id: string;
        week_start: string;
        target_tss: number | null;
        notes: string | null;
        microcycle_type: string | null;
      }>;
    }>;
  }
  const raw0 = periodData as unknown as Omit<RawPeriodization, "mesocycles">;
  if (!raw0.athletes) return null;

  // LA FORMA del plan —la del mapa de temporada, con el ancla de hoy y la
  // carga del plan— y el CTL de hoy (su ancla). En paralelo con el resto.
  const mapaYaLeido = opts.mapa?.estado === "ok" && opts.mapa.plan?.id === periodizationId ? opts.mapa : null;
  const formaPromise: Promise<FormaDelPlanLeida> = mapaYaLeido
    ? Promise.resolve(formaDelPlanLeido(mapaYaLeido))
    : leerFormaDelPlan(supabase, raw0.athletes.id, { planId: periodizationId });

  interface RawMesocycleRow {
    id: string;
    phase_id: number;
    start_date: string;
    end_date: string;
    order_index: number;
    coach_block_objective: string | null;
  }
  const { data: mesoData, error: mesoErr } = await supabase
    .from("mesocycles")
    .select("id, phase_id, start_date, end_date, order_index, coach_block_objective")
    .eq("periodization_id", periodizationId)
    .order("order_index", { ascending: true });
  throwOnFotoQueryError("Q1b (mesociclos)", periodizationId, mesoErr);
  const rawMesoFlat = (mesoData ?? []) as unknown as RawMesocycleRow[];
  const mesocycleIds = rawMesoFlat.map((m) => m.id);

  interface RawMicrocycleRow {
    id: string;
    mesocycle_id: string;
    week_start: string;
    target_tss: number | null;
    notes: string | null;
    microcycle_type: string | null;
  }
  let rawMicroFlat: RawMicrocycleRow[] = [];
  if (mesocycleIds.length > 0) {
    const { data: microData, error: microErr } = await supabase
      .from("microcycles")
      .select("id, mesocycle_id, week_start, target_tss, notes, microcycle_type")
      .in("mesocycle_id", mesocycleIds)
      .order("week_start", { ascending: true });
    throwOnFotoQueryError("Q1c (microciclos)", periodizationId, microErr);
    rawMicroFlat = (microData ?? []) as unknown as RawMicrocycleRow[];
  }

  const microsByMeso = new Map<string, RawMicrocycleRow[]>();
  for (const mc of rawMicroFlat) {
    const arr = microsByMeso.get(mc.mesocycle_id);
    if (arr) arr.push(mc);
    else microsByMeso.set(mc.mesocycle_id, [mc]);
  }

  const raw: RawPeriodization = {
    ...raw0,
    mesocycles: rawMesoFlat.map((m) => ({
      ...m,
      microcycles: (microsByMeso.get(m.id) ?? []).map((mc) => ({
        id: mc.id,
        week_start: mc.week_start,
        target_tss: mc.target_tss,
        notes: mc.notes,
        microcycle_type: mc.microcycle_type,
      })),
    })),
  };
  // Redundante en runtime (ya comprobado sobre `raw0` arriba) pero necesario
  // para que TS estreche `raw.athletes` a no-nulo en el resto de la función:
  // el spread `{ ...raw0, mesocycles: [...] }` no propaga el narrowing de
  // `raw0.athletes` a la variable nueva `raw` anotada como `RawPeriodization`.
  if (!raw.athletes) return null;

  const allMicrocycleIds = raw.mesocycles.flatMap((m) =>
    (m.microcycles ?? []).map((mc) => mc.id),
  );

  // Grupo del atleta (fail-soft: sin la migración, null = sin grupo). Lo
  // necesitan el ciclo y las carreras: «si está en un grupo, manda el grupo».
  const fotoAthleteId = raw.athletes.id;
  const pertenenciaPromise = fetchPertenencia(supabase, fotoAthleteId);

  const methodologyPromise = raw.methodology_id
    ? supabase
        .from("training_methodologies")
        .select("id, name")
        .eq("id", raw.methodology_id)
        .maybeSingle()
    : Promise.resolve({ data: null, error: null });

  const [
    phasesResult,
    disciplinesResult,
    zonesResult,
    methodologyResult,
    eventsResult,
    planVolumeResult,
    zoneDistResult,
    testsResult,
    zoneTargetsResult,
    assignmentsResult,
  ] = await Promise.all([
    supabase.from("training_phases").select("id, code, name, order_index"),
    supabase
      .from("disciplines")
      .select("id, code, name, order_index")
      .order("order_index", { ascending: true }),
    supabase.from("zones").select("id, code, discipline_id, order_index"),
    methodologyPromise,
    pertenenciaPromise.then((pertenencia) =>
      leerObjetivosEfectivos(supabase, fotoAthleteId, "name, event_date, priority, sport", {
        pertenencia,
      }),
    ),
    allMicrocycleIds.length > 0
      ? supabase
          .from("microcycle_plan_volume")
          .select(
            "microcycle_id, discipline_id, planned_distance_m, planned_duration_s, planned_sessions_count, notes, is_manual_override",
          )
          .in("microcycle_id", allMicrocycleIds)
      : Promise.resolve({ data: [], error: null }),
    allMicrocycleIds.length > 0
      ? supabase
          .from("microcycle_zone_distribution")
          .select(
            "microcycle_id, zone_id, discipline_id, planned_sessions_count",
          )
          .in("microcycle_id", allMicrocycleIds)
      : Promise.resolve({ data: [], error: null }),
    allMicrocycleIds.length > 0
      ? supabase
          .from("microcycle_tests")
          .select("microcycle_id, description")
          .in("microcycle_id", allMicrocycleIds)
      : Promise.resolve({ data: [], error: null }),
    // ECO planeado: % de zona por microciclo (microcycle_zone_targets).
    allMicrocycleIds.length > 0
      ? supabase
          .from("microcycle_zone_targets")
          .select("microcycle_id, zone_code, target_pct, is_manual_override")
          .in("microcycle_id", allMicrocycleIds)
      : Promise.resolve({ data: [], error: null }),
    // TSS real + ECO real: asignaciones de la semana con disciplina y estructura.
    allMicrocycleIds.length > 0
      ? supabase
          .from("workout_assignments")
          .select(
            // FK explícita: workout_assignments tiene 3 FKs a workout_sessions
            // (session_id + override warmup/cooldown); sin desambiguar, PostgREST
            // aborta el embed y el TSS/ECO REAL de la foto salía vacío.
            //
            // BRICK (docs/specs/entrenos-complejos/transiciones-bricks.md §3.2):
            // se traen los `session_segments` con su disciplina propia y su
            // estructura para poder repartir el ECO real por segmento a su
            // disciplina (bici→carrera cuenta la carrera como carrera, no como
            // ciclismo). Una sesión mono-disciplina da lo mismo que antes.
            `microcycle_id, actual_tss, planned_duration_s,
             workout_sessions!workout_assignments_session_id_fkey ( discipline_id, total_duration_estimate_s,
               disciplines ( code ),
               session_segments ( duration_seconds, volume_meters,
                 disciplines!session_segments_discipline_id_fkey ( code ),
                 workouts ( structure,
                   workout_blocks ( structure ) ) ) ),
             workouts ( structure,
               workout_blocks ( structure, discipline_id,
                 disciplines ( code ) ) )`,
          )
          .in("microcycle_id", allMicrocycleIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  // Bugfix (Foto vacía por timeout silencioso): antes esto SOLO registraba el
  // error en consola y seguía — el resto de la función continuaba con
  // `.data ?? []`, así que una consulta CAÍDA (57014 bajo carga concurrente:
  // ver el comentario de `fn_microcycle_managed_by_coach`/
  // `fn_microcycle_owned_by_athlete` más abajo, y `PeriodizationFoto.data_issues`)
  // se pintaba EXACTAMENTE igual que "no hay datos" — el coach veía "0
  // sesiones"/"sin planear" cuando la verdad era "no se pudo leer".
  //
  // Ahora se COLECTA en `dataIssues` (expuesto como `data_issues` en el
  // objeto devuelto) para que `PeriodizationFotoView` pinte un aviso
  // explícito y marque las filas afectadas como "no disponible" en vez de
  // vacío/cero. Deliberado: a diferencia de Q1 (arriba, que SÍ propaga/aborta
  // — sin ella no hay ni siquiera el esqueleto de semanas que pintar), aquí
  // NO se aborta la función entera: el resto de dimensiones que SÍ llegaron
  // siguen siendo información real y útil (caso mixto: 8 de 9 consultas bien,
  // 1 falla) — la foto sigue siendo la MEJOR foto posible con lo que se pudo
  // leer, marcando con honestidad lo que no se pudo.
  const dataIssues: FotoDataIssue[] = [];
  for (const [label, r] of [
    ["phases", phasesResult],
    ["disciplines", disciplinesResult],
    ["zones", zonesResult],
    ["events", eventsResult],
    ["plan_volume", planVolumeResult],
    ["zone_dist", zoneDistResult],
    ["tests", testsResult],
    ["zone_targets", zoneTargetsResult],
    ["assignments", assignmentsResult],
  ] as const) {
    const err = (r as { error?: unknown }).error;
    if (err) {
      console.error(`[fetchPeriodizationFoto] ${label}`, err);
      const e = err as { message?: string; code?: string };
      dataIssues.push({
        query: label,
        message: `${e.message ?? String(err)}${e.code ? ` (código ${e.code})` : ""}`,
      });
    }
  }

  interface PhaseRow {
    id: number;
    code: string;
    name: string;
    order_index: number;
  }
  interface DisciplineRow {
    id: number;
    code: string;
    name: string;
    order_index: number;
  }
  interface ZoneRow {
    id: number;
    code: string;
    discipline_id: number;
    order_index: number;
  }
  interface EventRow {
    name: string;
    event_date: string;
    priority: string;
    sport: string | null;
  }
  interface PlanVolumeRow {
    microcycle_id: string;
    discipline_id: number;
    planned_distance_m: number | null;
    planned_duration_s: number | null;
    planned_sessions_count: number | null;
    notes: string | null;
    is_manual_override: boolean | null;
  }
  interface ZoneDistRow {
    microcycle_id: string;
    zone_id: number;
    discipline_id: number;
    planned_sessions_count: number;
  }
  interface TestRow {
    microcycle_id: string;
    description: string;
  }
  interface ZoneTargetRow {
    microcycle_id: string;
    zone_code: string;
    target_pct: number;
    is_manual_override: boolean;
  }
  interface AssignmentRow {
    microcycle_id: string;
    actual_tss: number | null;
    workout_sessions: {
      discipline_id: number;
      total_duration_estimate_s: number | null;
      disciplines: { code: string } | null;
      session_segments: Array<{
        duration_seconds: number | null;
        volume_meters: number | null;
        disciplines: { code: string } | null;
        workouts: {
          structure: unknown | null;
          workout_blocks: { structure: unknown | null } | null;
        } | null;
      }> | null;
    } | null;
    workouts: {
      structure: unknown | null;
      workout_blocks: {
        structure: unknown | null;
        discipline_id: number;
        disciplines: { code: string } | null;
      } | null;
    } | null;
  }

  const phases = (phasesResult.data ?? []) as PhaseRow[];
  const phaseById = new Map(phases.map((p) => [p.id, p] as const));

  const disciplines = ((disciplinesResult.data ?? []) as DisciplineRow[])
    .slice()
    .sort((a, b) => a.order_index - b.order_index);
  const disciplineById = new Map(disciplines.map((d) => [d.id, d] as const));

  const zonesAll = (zonesResult.data ?? []) as ZoneRow[];
  const zoneById = new Map(zonesAll.map((z) => [z.id, z] as const));
  const zonesByCode = new Map<string, { id: number; code: string; order_index: number }>();
  for (const z of zonesAll) {
    if (!zonesByCode.has(z.code)) {
      zonesByCode.set(z.code, { id: z.id, code: z.code, order_index: z.order_index });
    }
  }
  const zones = [...zonesByCode.values()].sort((a, b) => a.order_index - b.order_index);

  const methodologyName =
    methodologyResult.data && (methodologyResult.data as { name: string }).name
      ? (methodologyResult.data as { name: string }).name
      : null;

  const events = (eventsResult.data ?? []) as EventRow[];

  const planVolumeByMicrocycle = new Map<
    string,
    Map<
      number,
      {
        planned_distance_m: number | null;
        planned_duration_s: number | null;
        planned_sessions_count: number | null;
        notes: string | null;
        is_manual_override: boolean;
      }
    >
  >();
  for (const r of (planVolumeResult.data ?? []) as PlanVolumeRow[]) {
    let inner = planVolumeByMicrocycle.get(r.microcycle_id);
    if (!inner) {
      inner = new Map();
      planVolumeByMicrocycle.set(r.microcycle_id, inner);
    }
    inner.set(r.discipline_id, {
      planned_distance_m: r.planned_distance_m,
      planned_duration_s: r.planned_duration_s,
      planned_sessions_count: r.planned_sessions_count,
      notes: r.notes,
      is_manual_override: Boolean(r.is_manual_override),
    });
  }

  const zoneDistByMicrocycle = new Map<
    string,
    Map<string, Map<string, number>>
  >();
  for (const r of (zoneDistResult.data ?? []) as ZoneDistRow[]) {
    const zone = zoneById.get(r.zone_id);
    const disc = disciplineById.get(r.discipline_id);
    if (!zone || !disc) continue;
    let byZone = zoneDistByMicrocycle.get(r.microcycle_id);
    if (!byZone) {
      byZone = new Map();
      zoneDistByMicrocycle.set(r.microcycle_id, byZone);
    }
    let byDisc = byZone.get(zone.code);
    if (!byDisc) {
      byDisc = new Map();
      byZone.set(zone.code, byDisc);
    }
    byDisc.set(disc.code, r.planned_sessions_count);
  }

  const testsByMicrocycle = new Map<string, string>();
  for (const r of (testsResult.data ?? []) as TestRow[]) {
    testsByMicrocycle.set(r.microcycle_id, r.description);
  }

  // Tipo de microciclo por id (para modular el % de zona MOSTRADO por semana).
  const typeByMicro = new Map<string, string | null>();
  for (const meso of raw.mesocycles) {
    for (const mc of meso.microcycles ?? []) typeByMicro.set(mc.id, mc.microcycle_type ?? null);
  }

  /* -------------------------------------------------------------------- */
  /* Tipo DERIVADO para las semanas sin `microcycle_type` persistido        */
  /* -------------------------------------------------------------------- */
  // El motor SÍ periodiza (las horas de la semana ya salen moduladas por
  // `resolveWeekPlansByMicrocycle`: una REC baja a ~0.6× y pierde sesiones),
  // pero el tipado se escribe en `microcycles.microcycle_type` con un batch de
  // UPDATEs sueltos (`fillFotoGridCore` paso 3a, Promise.allSettled sin
  // comprobar `error`) que puede quedarse a medias. Resultado observado en
  // producción: planes con 19 de 28 semanas a NULL — la fila TIPO de la foto
  // salía "—" en una semana que baja de 18:52 h a 9:26 h. El motor lo hacía y
  // la interfaz no lo contaba.
  //
  // Aquí la foto lo RECOMPONE con la MISMA función pura que sembró las horas,
  // así que tipo y volumen no pueden divergir. El valor persistido SIEMPRE
  // manda (incluidas las ediciones del coach); la derivación solo rellena los
  // huecos y se marca como derivada para no fingir que está guardada.
  // El ciclo de recuperación RESUELTO (cascada plan→atleta; null = doctrina por
  // fase). Alimenta la derivación de tipos de aquí abajo — la MISMA cadencia
  // que sembró horas/TSS — y viaja en el payload para que la cabecera pinte el
  // valor QUE EL MOTOR USA con su origen, no un campo que nadie miraba.
  const pertenencia = await pertenenciaPromise;
  const cicloDeRecuperacion = resolverCicloDeRecuperacion(
    { recovery_cycle_weeks_override: raw.recovery_cycle_weeks_override },
    { recovery_cycle_weeks: raw.athletes.recovery_cycle_weeks },
    pertenencia,
  );
  const cicloHeredado = resolverCicloDeRecuperacion(
    null,
    { recovery_cycle_weeks: raw.athletes.recovery_cycle_weeks },
    pertenencia,
  );

  const derivedTypeByMicro = new Map<string, string>();
  try {
    const microsNeedingType = raw.mesocycles.flatMap((meso) =>
      (meso.microcycles ?? []).map((mc) => ({
        id: mc.id,
        mesocycle_id: meso.id,
        week_start: mc.week_start,
      })),
    );
    if (microsNeedingType.length > 0) {
      const plans = resolveWeekPlansByMicrocycle(
        raw.mesocycles.map((meso) => ({
          id: meso.id,
          phase: planPhaseFromTrainingPhaseCode(phaseById.get(meso.phase_id)?.code),
        })),
        microsNeedingType,
        { cicloSemanasDeCarga: cicloDeRecuperacion?.semanasDeCarga ?? null },
      );
      for (const [microId, plan] of plans) derivedTypeByMicro.set(microId, plan.type);
    }
  } catch (err) {
    // Nunca bloquear la foto por la derivación: sin ella se vuelve al "—".
    console.error("[fetchPeriodizationFoto] derive microcycle types", err);
  }

  // Zone targets por microciclo (para eco_planned + estado de celda P0.1/P0.2).
  // Se agrupan las filas crudas y se MODULAN por tipo de semana (REC/AJUSTE
  // fácil, IMPACTO más calidad) → la fila de zonas de la foto y el ECO reflejan
  // la intensidad real de la semana, no el % plano de la fase (P2 it02). El %
  // persistido no se toca (idempotente); overrides del coach se respetan.
  const rawRowsByMicro = new Map<
    string,
    Array<{ zone_code: string; target_pct: number; is_manual_override: boolean }>
  >();
  for (const r of (zoneTargetsResult.data ?? []) as ZoneTargetRow[]) {
    const arr = rawRowsByMicro.get(r.microcycle_id) ?? [];
    arr.push({
      zone_code: r.zone_code,
      target_pct: Number(r.target_pct),
      is_manual_override: Boolean(r.is_manual_override),
    });
    rawRowsByMicro.set(r.microcycle_id, arr);
  }
  const zoneTargetsByMicrocycle = new Map<string, Record<string, number>>();
  const zoneTargetRowsByMicrocycle = new Map<
    string,
    Array<{ zone_code: string; target_pct: number; is_manual_override: boolean }>
  >();
  for (const [microId, rawRows] of rawRowsByMicro) {
    const rows = modulateZoneTargetsByType(rawRows, typeByMicro.get(microId));
    const rec: Record<string, number> = {};
    for (const r of rows) rec[r.zone_code] = r.target_pct;
    zoneTargetsByMicrocycle.set(microId, rec);
    zoneTargetRowsByMicrocycle.set(microId, rows);
  }

  // Assignments por microciclo (para tss_real y eco_real).
  const assignmentsByMicrocycle = new Map<string, AssignmentRow[]>();
  for (const r of (assignmentsResult.data ?? []) as AssignmentRow[]) {
    const arr = assignmentsByMicrocycle.get(r.microcycle_id) ?? [];
    arr.push(r);
    assignmentsByMicrocycle.set(r.microcycle_id, arr);
  }

  const mesoSorted = [...raw.mesocycles].sort((a, b) => {
    const oa = a.order_index ?? 0;
    const ob = b.order_index ?? 0;
    if (oa !== ob) return oa - ob;
    return a.start_date.localeCompare(b.start_date);
  });

  const weeks: PeriodizationFoto["weeks"] = [];
  let weekCounter = 0;
  for (let mIdx = 0; mIdx < mesoSorted.length; mIdx += 1) {
    const m = mesoSorted[mIdx];
    // Nº de bloque 1-based POSICIONAL. `mesocycles.order_index` es 0-based en BD
    // (0,1,2,3), así que pintarlo crudo dejaba la fila MESOCICLO de la foto a "0"
    // en todas las semanas del primer bloque. Se numera por posición dentro del
    // orden ya resuelto (order_index → start_date), que además es inmune a
    // order_index nulo o duplicado.
    const mesoLabel = String(mIdx + 1);
    const phase = phaseById.get(m.phase_id);
    const microsSorted = [...(m.microcycles ?? [])].sort((a, b) =>
      a.week_start.localeCompare(b.week_start),
    );

    for (const mc of microsSorted) {
      weekCounter += 1;

      const weekEnd = formatDate(addDays(parseDate(mc.week_start), 6));
      const competitionEvent = events.find(
        (e) => e.event_date >= mc.week_start && e.event_date <= weekEnd,
      );

      const planMap = planVolumeByMicrocycle.get(mc.id) ?? new Map();
      const planByDisc: PeriodizationFoto["weeks"][number]["plan_volume_by_discipline"] = {};
      for (const d of disciplines) {
        const v = planMap.get(d.id);
        if (v) planByDisc[d.code] = v;
      }

      const zdMap = zoneDistByMicrocycle.get(mc.id) ?? new Map();

      // % objetivo por zona + horas planeadas por disciplina (segundos): se
      // calculan ANTES de construir zone_distribution para que la vista
      // "tiempo" (minutes_by_discipline, mas abajo) use EXACTAMENTE la misma
      // fuente que `eco_planned` — un solo calculo, varios consumidores, cero
      // riesgo de que el toggle sesion/tiempo diverja del ECO.
      const zonePct = zoneTargetsByMicrocycle.get(mc.id) ?? {};
      const hoursByDisc: Record<string, number> = {};
      for (const [discCode, vol] of Object.entries(planByDisc)) {
        if (vol.planned_duration_s != null && vol.planned_duration_s > 0) {
          hoursByDisc[discCode] = vol.planned_duration_s;
        }
      }

      const zoneDistribution: PeriodizationFoto["weeks"][number]["zone_distribution"] = zones.map((z) => {
        const inner = zdMap.get(z.code);
        const sessionsByDiscipline: Record<string, number> = {};
        if (inner) {
          for (const [discCode, count] of inner.entries()) {
            sessionsByDiscipline[discCode] = count;
          }
        }
        // Tiempo-en-zona (toggle sesion/tiempo, sin migracion): minutos =
        // horas planeadas de la disciplina × % de ESTA zona / 60. Solo se
        // calcula si hay un % sembrado para la zona (si no, `{}`, igual que
        // sessions_by_discipline cuando no hay fila de la rejilla).
        const pct = zonePct[z.code];
        const minutesByDiscipline: Record<string, number> = {};
        if (pct != null) {
          for (const [discCode, seconds] of Object.entries(hoursByDisc)) {
            minutesByDiscipline[discCode] = Math.round((seconds * (pct / 100)) / 60);
          }
        }
        return {
          zone_code: z.code,
          sessions_by_discipline: sessionsByDiscipline,
          minutes_by_discipline: minutesByDiscipline,
        };
      });

      // ECO planeado: plannedEcoFromZonePct(horas por disciplina, % por zona).
      let eco_planned: number | null = null;
      if (Object.keys(zonePct).length > 0 && Object.keys(hoursByDisc).length > 0) {
        eco_planned = plannedEcoFromZonePct(hoursByDisc, zonePct).totalEco;
      }

      // Fallback COMPUTADO de plan_volume_by_discipline (filas "PLAN … (h:mm)"
      // / "Nº ses …" de la foto): duration_s = hoursByDisc (misma fuente que
      // el ECO); sessions_count = suma de zone_distribution por disciplina en
      // TODAS las zonas — fuente independiente de microcycle_plan_volume, asi
      // que rellena el hueco incluso cuando esa tabla esta vacia del todo. El
      // override manual sigue mandando: lo decide la UI (periodization-foto),
      // esto solo aporta el "plan B".
      const planVolumeComputedByDisc: NonNullable<
        PeriodizationFoto["weeks"][number]["plan_volume_computed_by_discipline"]
      > = {};
      for (const d of disciplines) {
        let sessionsSum = 0;
        for (const z of zones) {
          sessionsSum += zdMap.get(z.code)?.get(d.code) ?? 0;
        }
        planVolumeComputedByDisc[d.code] = {
          duration_s: hoursByDisc[d.code] ?? null,
          sessions_count: sessionsSum > 0 ? sessionsSum : null,
        };
      }

      // TSS real y ECO real: desde las asignaciones del microciclo.
      const assignments = assignmentsByMicrocycle.get(mc.id) ?? [];
      let tss_real: number | null = null;
      let eco_real: number | null = null;
      // "REAL" = COMPLETADO: solo hay carga real cuando al menos una asignación
      // trae actual_tss (el atleta la hizo). Tener entrenos PLANEADOS asignados
      // (sin completar) NO es carga real — antes tss_real salía 0 (parecía "no
      // hizo nada") y planned_load_is_estimate se ponía false (quitaba el ≈
      // sobre datos aún planeados). P2-alto it05: honestidad de la carga.
      const hasActual = assignments.some((a) => a.actual_tss != null);
      if (hasActual) {
        // TSS real: suma de actual_tss de las asignaciones COMPLETADAS.
        let tssSum = 0;
        for (const a of assignments) {
          tssSum += a.actual_tss ?? 0;
        }
        tss_real = tssSum;

        // ECO real: desde estructuras de entreno.
        const ecoSessions: EcoSession[] = [];
        for (const a of assignments) {
          const session = a.workout_sessions ?? null;
          const sessionDiscipline = session?.disciplines?.code ?? null;
          const segments = session?.session_segments ?? null;

          // BRICK: una sesión con ≥2 disciplinas EFECTIVAS entre sus segmentos
          // reparte su ECO POR SEGMENTO, cada uno con su disciplina propia
          // (coalesce(segment, sesión) — regla de la columna nullable). Así la
          // carrera de un bici→carrera cuenta como carrera (factor 1.0), no como
          // ciclismo (factor 0.5). Ver transiciones-bricks.md §3.2: "cero cambios
          // en la fórmula ECO, sólo en cómo se ALIMENTA".
          const brickSegments: BrickSegmentInput[] = (segments ?? []).map((seg) => ({
            disciplineCode: seg.disciplines?.code ?? null,
            durationSeconds: seg.duration_seconds ?? null,
            volumeMeters: seg.volume_meters ?? null,
          }));

          if (segments && isBrickSession(brickSegments, sessionDiscipline)) {
            for (const seg of segments) {
              const segDiscipline = effectiveSegmentDiscipline(
                seg.disciplines?.code ?? null,
                sessionDiscipline,
              );
              const segStructure = (seg.workouts?.structure ??
                seg.workouts?.workout_blocks?.structure) as
                | WorkoutStructure
                | null
                | undefined;
              // Duración real del segmento (natación sin duration_s en structure
              // usa sus metros, que la propia structure ya lleva; el segmento de
              // bici/carrera aporta sus segundos).
              const segDuration = seg.duration_seconds ?? null;
              ecoSessions.push({
                structure: segStructure,
                disciplineCode: segDiscipline,
                plannedDurationSeconds: segDuration,
              });
            }
            continue;
          }

          // Mono-disciplina o workout simple: comportamiento previo, intacto.
          // Determinar disciplina: sesion (session_id) o bloque individual (workout_id).
          const discCode =
            sessionDiscipline ??
            a.workouts?.workout_blocks?.disciplines?.code ??
            null;
          // Estructura: preferir workouts.structure (variacion); fallback workout_blocks.structure.
          const rawStructure = (a.workouts?.structure ?? a.workouts?.workout_blocks?.structure) as WorkoutStructure | null | undefined;
          // Duracion real: la que el PLAN fija para ESTA sesión
          // (`workout_assignments.planned_duration_s`) si la hay — manda sobre
          // cualquier otra, ver `lib/workouts/assignment-duration.ts` —; si no,
          // `total_duration_estimate_s` de la sesión (para natación sin
          // duration_s en la estructura).
          //
          // CONSERVADOR A PROPÓSITO: cuando no hay duración de plan NO se cae a
          // `target_duration_seconds` del bloque. Pasar el objetivo del catálogo
          // aquí cambiaría el ECO de las 2.716 asignaciones (hoy `null` → se usa
          // la duración intrínseca de la estructura, más fina), y eso es otra
          // decisión, no este fallo. Así solo se mueven las 630 que el plan
          // recortó o alargó.
          const plannedDurationSeconds =
            (a as { planned_duration_s?: number | null }).planned_duration_s ??
            a.workout_sessions?.total_duration_estimate_s ??
            null;
          ecoSessions.push({ structure: rawStructure, disciplineCode: discCode, plannedDurationSeconds });
        }
        eco_real = weeklyEcoLoad(ecoSessions).totalEco;
      }

      weeks.push({
        microcycle_id: mc.id,
        week_number: weekCounter,
        week_start: mc.week_start,
        mesocycle_id: m.id,
        mesocycle_label: mesoLabel,
        coach_block_objective: m.coach_block_objective ?? null,
        phase_code: phase?.code ?? null,
        phase_label: mapPhaseCodeToLabel(phase?.code ?? null),
        microcycle_type: mc.microcycle_type ?? derivedTypeByMicro.get(mc.id) ?? null,
        microcycle_type_is_derived:
          mc.microcycle_type == null && derivedTypeByMicro.has(mc.id),
        target_tss: mc.target_tss,
        tss_real,
        eco_planned,
        // La carga PLANEADA sigue siendo estimación (≈) hasta que el atleta
        // COMPLETE entrenos (actual_tss). Enlazar entrenos planeados no la hace
        // "real" — la UI mantiene el ≈ (P2-alto it05, honestidad).
        planned_load_is_estimate: !hasActual,
        eco_real,
        notes: mc.notes,
        competition: competitionEvent
          ? {
              name: competitionEvent.name,
              priority: competitionEvent.priority,
              sport: competitionEvent.sport,
            }
          : null,
        test: testsByMicrocycle.get(mc.id) ?? null,
        plan_volume_by_discipline: planByDisc,
        plan_volume_computed_by_discipline: planVolumeComputedByDisc,
        zone_distribution: zoneDistribution,
        zone_targets: zoneTargetRowsByMicrocycle.get(mc.id) ?? [],
        // Placeholder: se rellena en el post-proceso de abajo (necesita la
        // serie COMPLETA y ordenada de semanas para PMC/ramp/ACWR).
        coach_metrics: {
          tsb_projected: null,
          tsb_status: null,
          ctl_projected: null,
          ramp_delta_ctl: null,
          ramp_cap_ctl: 0,
          ramp_exceeds_cap: false,
          long_run_hours: null,
          long_ride_hours: null,
          acwr: null,
          acwr_status: null,
          sessions_total: null,
        },
      });
    }
  }

  const forma = await formaPromise;
  // Una forma que no se pudo leer (el plan, o la carga real del ancla) es
  // «no disponible», nunca «sin forma»: su aviso y sus celdas lo dicen. Lo que
  // falta a medias (lo puesto, las carreras, el grupo…) va como aviso aparte.
  if (forma.estado === "error") dataIssues.push({ query: "forma", message: forma.mensaje });
  else {
    if (forma.formaDeHoy.estado === "error") dataIssues.push({ query: "forma", message: forma.formaDeHoy.mensaje });
    if (forma.avisos.length > 0) dataIssues.push({ query: "forma_parcial", message: forma.avisos.join(" · ") });
  }
  // El CTL de hoy: el del ancla (sin ancla, o si la lectura falló, `null`).
  const ctlDeHoy = forma.estado === "error" ? null : (forma.ancla?.ctl ?? null);

  // ---------------------------------------------------------------------
  // Fase 7 (cierre): filas del coach. TSB, CTL y rampa NO se calculan aquí:
  // son las semanas del MAPA DE TEMPORADA de este plan (`leerFormaDelPlan`,
  // la misma composición que pinta el mapa al abrirlo), así que la Foto y el
  // mapa no pueden dar otro TSB para la misma semana. El ACWR se calcula aquí
  // sobre la MISMA carga semanal (TSS: lo puesto + la estimación de lo que falta).
  //
  // Antes la Foto proyectaba con el ECO planeado o, sin él, el TSS objetivo
  // (ECO, otra moneda, en una proyección anclada en TSS; y una semana sin
  // dato era carga 0) desde el CTL de hoy puesto en el LUNES del plan con
  // ATL = CTL: semana del 19-oct del plan deea0d1f, TSB +3,2 aquí y −31 en
  // el mapa.
  //
  // Sin ancla (`resolveStartCtl`, dentro de `formaDeHoy`) el mapa no trae
  // forma y las celdas de TSB y rampa quedan vacías (la UI pinta «·»); el
  // motor lo AVISA en `plan_warnings` (`ctl_desconocido`).
  // ---------------------------------------------------------------------
  {
    const semanaDelMapa = new Map(
      forma.estado === "ok" ? forma.mapa.semanas.map((s) => [s.inicio, s] as const) : [],
    );
    const acwr = computeAcwrSeries(weeks.map((w) => semanaDelMapa.get(w.week_start)?.tss_forma ?? null));

    for (let i = 0; i < weeks.length; i += 1) {
      const w = weeks[i]!;
      const s = semanaDelMapa.get(w.week_start) ?? null;
      const acwrPoint = acwr[i];

      const runHours = w.plan_volume_by_discipline["carrera"]?.planned_duration_s ?? null;
      const rideHours = w.plan_volume_by_discipline["ciclismo"]?.planned_duration_s ?? null;

      let sessionsTotal: number | null = null;
      for (const vol of Object.values(w.plan_volume_by_discipline)) {
        if (vol.planned_sessions_count != null) {
          sessionsTotal = (sessionsTotal ?? 0) + vol.planned_sessions_count;
        }
      }

      const tsb = s?.tsb ?? null;
      const delta = s?.delta_ctl ?? null;
      const tope = s?.tope_rampa ?? null;
      w.coach_metrics = {
        tsb_projected: tsb,
        tsb_status: tsb != null ? classifyTsb(tsb) : null,
        ctl_projected: s?.ctl ?? null,
        fuente_carga: s?.origen_forma === "prevista" ? s.fuente_carga : null,
        ramp_delta_ctl: delta,
        ramp_cap_ctl: tope ?? 0,
        ramp_exceeds_cap: delta != null && tope != null && delta > tope,
        long_run_hours: estimateLongSessionHours(runHours != null ? runHours / 3600 : null),
        long_ride_hours: estimateLongSessionHours(rideHours != null ? rideHours / 3600 : null),
        acwr: acwrPoint?.acwr != null ? Math.round(acwrPoint.acwr * 100) / 100 : null,
        acwr_status: acwrPoint?.status ?? null,
        sessions_total: sessionsTotal,
      };
    }
  }

  return {
    periodization: {
      id: raw.id,
      name: raw.name,
      start_date: raw.start_date,
      end_date: raw.end_date,
      methodology_name: methodologyName,
      recovery_cycle_weeks_override: raw.recovery_cycle_weeks_override,
      ciclo_de_recuperacion: cicloDeRecuperacion,
      ciclo_heredado: cicloHeredado,
      athlete: {
        id: raw.athletes.id,
        first_name: raw.athletes.first_name,
        last_name: raw.athletes.last_name,
        weekly_hours_target: raw.athletes.weekly_hours_target,
        min_weekly_hours: raw.athletes.min_weekly_hours,
        max_weekly_hours: raw.athletes.max_weekly_hours,
        recovery_cycle_weeks: raw.athletes.recovery_cycle_weeks,
        niveles: nivelesPorDisciplina(raw.athletes.athlete_discipline_levels),
        current_ctl: ctlDeHoy,
      },
    },
    weeks,
    disciplines,
    zones,
    data_issues: dataIssues,
  };
}
