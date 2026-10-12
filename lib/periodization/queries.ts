/**
 * Consultas server-only de periodización: listas y detalle de periodizaciones, mesociclos, microciclos,
 * asignaciones y sesiones, con los tipos de fila que consumen las pantallas.
 * Lo llaman app/(app)/periodization/page.tsx, app/(app)/periodization/nueva/page.tsx, app/(app)/periodization/comparar/page.tsx
 * y app/(app)/athletes/[id]/page.tsx.
 */
import "server-only";

import type { PostgrestError } from "@supabase/supabase-js";

import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { daysBetween, parseDate, todayIso } from "./utils";
import { isMissingColumnError, isMissingRelationError } from "./validation-queue";
import { selectRecentDistinctWorkoutIds } from "./recent-workouts";
import { esFilaDelEntrenador } from "./semanas-del-entrenador";
import type { WorkoutStructure } from "@/lib/workouts/structure";

export interface TrainingPhaseRow {
  id: number;
  code: string;
  name: string;
  order_index: number;
  color_hex: string;
}

export interface PeriodizationListRow {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  created_at: string;
  athlete: {
    id: string;
    first_name: string;
    last_name: string;
  };
  // Pre-computed
  total_days: number;
  current_phase: TrainingPhaseRow | null;
  /**
   * Horas/semana objetivo VIGENTES: las del mesociclo actual (el mismo que
   * resuelve `current_phase`) y, si ese mesociclo no las fija, las del atleta
   * (`athletes.weekly_hours_target`, el default de temporada). `null` = nadie
   * las ha fijado.
   *
   * Sale de las relaciones que la consulta YA embebe (`mesocycles`/`athletes`),
   * así que no añade ni una llamada extra.
   */
  weekly_hours_target: number | null;
}

export interface WorkoutSummary {
  id: number;
  description: string;
  variation_index: number;
  /** Esqueleto de laps (jsonb crudo) para "Copiar para TrainingPeaks". */
  structure: unknown | null;
  /**
   * Linaje de la variación (lib/library/version-lineage.ts): `source`
   * ('coach'|'llm_variation'|'voice'|null) + el workout del que deriva. Con
   * ellos `isCoachEditedCopy` (lib/periodization/assignment-structure-edit.ts)
   * distingue la copia PRIVADA que creó "Editar sesión" en el calendario —
   * la señal "Editada por ti" del assignment-detail-sheet. OPCIONALES a
   * propósito: solo los rellena la query de workouts asignados (3a); los
   * workouts embebidos en segmentos de sesión (3b) y las construcciones
   * parciales de tests no los traen — mismo criterio que `generated_status`
   * en AssignmentRow.
   */
  source?: string | null;
  parent_workout_id?: number | null;
  block: {
    id: number;
    target_duration_seconds: number | null;
    target_volume_meters: number | null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    progression_rules: any | null;
    default_warmup_session_id: string | null;
    default_cooldown_session_id: string | null;
    disc_code: string;
    zone_code: string;
    obj_code: string;
    obj_name: string;
    level_n: number;
  } | null;
}

export type SegmentKindCode =
  | "warmup"
  | "main"
  | "cooldown"
  | "transition"
  | "free";

export interface SessionSegmentSummary {
  id: string;
  position: number;
  segment_kind: SegmentKindCode;
  workout: WorkoutSummary | null;
  custom_description: string | null;
  duration_seconds: number | null;
  volume_meters: number | null;
  notes: string | null;
  /**
   * Código de disciplina PROPIA del segmento (`session_segments.discipline_id`).
   * `null` ⇒ el segmento HEREDA la disciplina de la sesión (regla de la columna
   * nullable): un brick tiene segmentos con este campo distinto de la líder
   * (p. ej. un tramo `carrera` en una sesión `ciclismo`). El reparto de carga /
   * horas por disciplina usa `coalesce(discipline_code, session.discipline.code)`
   * (ver lib/workouts/brick-split.ts). Sesiones mono-disciplina lo dejan `null`
   * y se comportan igual que antes.
   */
  discipline_code?: string | null;
  /**
   * `session_segments.swim_role` — rol de esta serie dentro de la pieza.
   * `'preset'` = ACTIVACIÓN (la serie que empalma con el principal), `'warmup'`
   * = preparación. Lo consume `ajustarCalentamiento`
   * (lib/library/warmup-cooldown-resolver.ts) para aplicar su regla de zona:
   * Z1 no lleva activación, de Z2 para arriba sí. Sin este campo la regla
   * existía y no se ejecutaba.
   */
  swim_role?: string | null;
  /**
   * Estructura parseada del segmento (árbol de pasos con zonas). Casi siempre
   * `undefined`: los segmentos de catálogo llevan su estructura EN
   * `workout.structure` (jsonb crudo). Este campo lo rellena la RAMPA
   * (`assignmentEffectiveSegments`, lib/workouts/assignment-segments.ts) en los
   * segmentos SINTÉTICOS que inserta (puente/piso/bajada): esos no tienen
   * `workout`, así que su zona/dosis viven aquí. Es también la forma que exige
   * `RampSegmentLike` (lib/workouts/warmup-ramp.ts) para razonar zonas.
   */
  structure?: WorkoutStructure | null;
  /**
   * Origen del segmento. `AUTO_RAMP_SOURCE` ('auto-ramp') en los segmentos
   * sintéticos que inserta la rampa; ausente/`null` en los reales del catálogo.
   * Auditable y usado para idempotencia (no re-insertar en una segunda pasada).
   */
  source?: string | null;
}

export interface SessionSummary {
  id: string;
  name: string;
  notes: string | null;
  total_duration_estimate_s: number | null;
  discipline: {
    id: number;
    code: string;
    name: string;
  };
  segments: SessionSegmentSummary[];
}

/** Obj6 completo — estado de validación de una asignación GENERADA. Ver lib/periodization/validation-queue.ts. */
export type GeneratedStatus = "pending" | "accepted" | "rejected";

/**
 * Una línea de una sesión de FUERZA (`strength_session_items`), lista para
 * pintar en el sheet del coach (spec-v3 §2.2). ESPEJO de `StrengthSessionItem`
 * (lib/strength/session-plan.ts) más el `id` de BD (clave para editar/borrar) y
 * el `catalog_note` (aviso genérico del ejercicio). No introduce régimen ni
 * columna nueva: reutiliza el vocabulario del catálogo.
 */
export interface StrengthAssignmentItem {
  /** `strength_session_items.id` — clave para editar/borrar. */
  id: number;
  /** Orden dentro de la sesión, 1-based. */
  ord: number;
  /** `strength_exercises.id`. */
  exercise_id: number;
  /** `strength_exercises.code` — join al catálogo, para linaje/depuración. */
  exercise_code: string;
  /** `strength_exercises.name` — listo para pintar. */
  name: string;
  /** `strength_exercises.pattern` — badge de patrón (opcional en la UI). */
  pattern: string;
  regimen: "carga" | "reps" | "tiempo" | "contactos";
  sets: number;
  /** `null` en régimen `tiempo`. */
  reps: number | null;
  /** Solo `tiempo`. */
  duration_s: number | null;
  /** Solo `carga`. */
  pct_1rm: number | null;
  rest_s: number;
  principal: boolean;
  /** Nota específica del coach para esta prescripción. */
  note: string | null;
  /** `strength_exercises.note` — aviso genérico de ejecución. */
  catalog_note: string | null;
  /**
   * `strength_exercises.media_url` — foto o vídeo del ejercicio CANÓNICO
   * (uno por movimiento, compartido en todas las prescripciones — no hay
   * variante por nivel). `null` mientras el catálogo no tenga media para este
   * ejercicio (hoy la mayoría). Bucket `strength-media`, público — la URL ya
   * es servible tal cual, sin firmar.
   */
  media_url: string | null;
}

export interface AssignmentRow {
  id: string;
  microcycle_id: string;
  scheduled_date: string;
  scheduled_time: string | null;
  workout_id: number | null;
  session_id: string | null;
  custom_description: string | null;
  status: "planned" | "completed" | "skipped";
  athlete_feedback: string | null;
  /** RPE 0-10 que el atleta reporta desde `entrenos-atleta` (CHECK 0-10 en BD,
   * migración `20260530193219_athlete_rpe_feeling.sql` del repo atleta — no
   * hay migración propia en ESTE repo, la columna ya existía). Formatea con
   * `formatAthleteRpe` (lib/periodization/utils.ts). */
  athlete_rpe: number | null;
  /** Enum `'very_bad'|'bad'|'normal'|'good'|'very_good'` (CHECK en BD, misma
   * migración que athlete_rpe). Formatea con `formatAthleteFeeling`
   * (lib/periodization/utils.ts) — mismos textos/emojis que usa
   * `entrenos-atleta` (components/agenda/_shared.tsx), duplicado cross-repo a
   * propósito (mismo patrón que lib/strava/zones.ts). */
  athlete_feeling: string | null;
  /**
   * NOTA (verificado antes de implementar): `workout_assignments` NO tiene
   * una columna "fecha del feedback" fiable. `completed_at` existe pero la
   * escribe EXCLUSIVAMENTE `upsertActualTss`
   * (app/(app)/athletes/[id]/pmc-actions.ts) cuando el COACH marca
   * actual_tss — la RPC `athlete_log_assignment` que usa el atleta
   * (`entrenos-atleta`) para status/rpe/feeling/feedback nunca la toca.
   * Mostrarla como "cuándo dejó el feedback el atleta" sería engañoso (puede
   * ser null con feedback presente, o traer una fecha del coach sin relación
   * con cuándo el atleta escribió su nota). Por eso NO se selecciona aquí ni
   * se muestra en assignment-detail-sheet.tsx junto al feedback.
   */
  override_warmup_session_id: string | null;
  override_cooldown_session_id: string | null;
  /**
   * Sesión-pieza (`workout_sessions.piece_kind = 'warmup'`) a la que apunta
   * `override_warmup_session_id`, YA con sus `session_segments` resueltos. Es lo
   * que permite APLICAR el override (no solo guardarlo): `effectiveSegments`
   * (lib/workouts/effective-segments.ts) sustituye con ella el segmento de
   * calentamiento de la sesión, tanto al renderizar como al exportar.
   *
   * `null` = sin override (o la pieza ya no existe). OPCIONAL a propósito: la
   * rellena `fetchPeriodizationById`, pero hay construcciones parciales de
   * `AssignmentRow` (tests, factories) que no la traen — mismo criterio que
   * `generated_status`.
   */
  override_warmup_session?: SessionSummary | null;
  /** Ídem para `override_cooldown_session_id` (`piece_kind = 'cooldown'`). */
  override_cooldown_session?: SessionSummary | null;
  /**
   * TSS planificado (workout_assignments.planned_tss, `numeric(6,1)`). `null`
   * cuando nadie lo ha calculado — NO es 0: para un entrenador "sin TSS" y
   * "TSS cero" son cosas distintas, y el export a TrainingPeaks las distingue.
   */
  planned_tss: number | null;
  /**
   * Duración PLANIFICADA de esta sesión (`workout_assignments.planned_duration_s`),
   * en segundos. `null` = hereda la del catálogo — el motor lo dice así de
   * literal al escribirla: «planned_duration_s null → target_duration_seconds
   * manda» (assign-catalog-workouts.ts). Cuando NO es null, es porque el plan
   * recortó o alargó la pieza compartida para ESTE atleta y ESTA semana (el
   * largo que escala con la distancia del objetivo, el tope de la víspera
   * blindada), así que manda sobre la del bloque.
   *
   * Se selecciona porque el panel de cumplimiento la ignoraba y sumaba la del
   * catálogo: en 630 de las 2.716 asignaciones de la base son distintas, y
   * siempre a favor de la equivocada.
   *
   * OPCIONAL a propósito, mismo criterio que `override_warmup_session?` y
   * `generated_status?`: la rellena siempre `fetchPeriodizationById`, pero hay
   * construcciones parciales de `AssignmentRow` (tests, factories) que no la
   * traen. Ausente y `null` significan lo mismo aquí — «hereda la del catálogo».
   */
  planned_duration_s?: number | null;
  /**
   * Obj6 completo (workout_assignments.generated_status, supabase/migrations/
   * 20260718090000_workout_assignments_generated_status.sql):
   *  - 'pending'|'accepted'|'rejected' — columna presente y con valor.
   *  - `null` — columna presente, fila NORMAL (no generada).
   *  - `undefined` — la consulta que produjo esta fila NO pudo seleccionar la
   *    columna (todavía no existe en BD, pre-deploy). SOLO en este caso
   *    `isGeneratedPendingAssignment` (lib/periodization/validation-queue.ts)
   *    cae al marcador de texto en `custom_description`.
   */
  generated_status?: GeneratedStatus | null;
  /**
   * Ítems de una sesión de fuerza (`strength_session_items`), ordenados por
   * `ord`. OPCIONAL a propósito (mismo criterio que `override_warmup_session?` y
   * `generated_status?`): solo lo rellena `fetchPeriodizationById`.
   *  - `undefined` — la consulta no los pidió (pre-deploy 42P01, o fila
   *    no-fuerza sin ítems): el sheet cae a la rama de texto (`custom_description`).
   *  - `[]` — fuerza sin ítems detallados (backfill pendiente, decisión D):
   *    el sheet pinta el estado vacío de `StrengthBody`.
   *  - `[...]` — la sesión de fuerza con sus líneas.
   * Ver spec-v3 §2.2.
   */
  strength_items?: StrengthAssignmentItem[];
  /**
   * `workout_assignments.is_manual_override` — la marca de autoría que
   * escriben todos los caminos del entrenador (asignar, mover, duplicar,
   * clonar, aceptar). OPCIONAL, mismo contrato que `generated_status?`:
   * `undefined` = la consulta cayó al SELECT sin columnas nuevas.
   */
  is_manual_override?: boolean | null;
  /**
   * DE QUIÉN ES esta fila, ya resuelto en el servidor con la MISMA regla que
   * usa el motor para no pisar (`esFilaDelEntrenador`,
   * lib/periodization/semanas-del-entrenador.ts): `"tuya"` la puso él (o la
   * movió, duplicó, clonó o aceptó); `"maquina"` la sembró un motor. Se
   * resuelve aquí y no en el cliente para no arrastrar el motor al bundle.
   * `undefined` en construcciones parciales (tests, factories).
   */
  autoria?: "tuya" | "maquina";
  /** `workout_assignments.actual_tss` — TSS hecho que apuntó el entrenador. `null` = no apuntado. */
  actual_tss?: number | null;
  workout: WorkoutSummary | null;
  session: SessionSummary | null;
}

export interface MicrocycleRow {
  id: string;
  week_start: string;
  intensity_target: string | null;
  notes: string | null;
  target_tss: number | null;
  /**
   * Tipo de semana PROGRAMADO (`CARGA|IMPACTO|AJUSTE|REC|RECU`, la fila TIPO de
   * la foto). `null` cuando no se ha persistido — se DERIVA aguas arriba con
   * `resolveWeekPlansByMicrocycle`, igual que hace `fetch-foto-core.ts`.
   *
   * Lo lee el panel de avisos (`lib/coaching/analysis-queries.ts`): sin él, la
   * regla de recuperación solo veía la fase del MESOCICLO y pedía programar una
   * descarga que ya estaba programada como microciclo REC.
   */
  microcycle_type: string | null;
  assignments: AssignmentRow[];
}

export interface MesocycleRow {
  id: string;
  phase_id: number;
  start_date: string;
  end_date: string;
  order_index: number;
  notes: string | null;
  weekly_hours_target: number | null;
  /** Increment 2 (modos de bloque, lib/periodization/block-modes.ts). NULL = sin modo declarado (hereda los diales del plan). Solo lectura aqui -- se edita desde MesocycleModePanel. */
  coach_block_mode: string | null;
  phase: TrainingPhaseRow;
  microcycles: MicrocycleRow[];
}

/**
 * Ver `PeriodizationDetail.data_issues`. Mismo contrato que `FotoDataIssue`
 * (lib/periodization/fetch-foto-core.ts): una consulta SECUNDARIA (no Q1 — Q1
 * ya se propaga como excepción vía `throwOnQueryError`, así que si llegamos a
 * construir un `PeriodizationDetail` es porque el ESQUELETO del plan es de
 * fiar) que falló y degradó con gracia en vez de tumbar la carga entera.
 */
export interface PeriodizationDataIssue {
  query: "assignments" | "workouts" | "sessions";
  /** Mensaje crudo de Postgres/PostgREST (logging/soporte; la UI lo resume con un label en español). */
  message: string;
}

export interface PeriodizationDetail {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  notes: string | null;
  /**
   * Preferencias/restricciones que SÍ alimentan el prompt del copiloto que
   * diseña el plan (`lib/ai/periodization-draft-prompt.ts`) — DISTINTO de
   * `notes` (memoria libre del coach, la IA nunca la lee). Columna
   * `periodizations.preferences_text`, migración
   * 20260809125251_periodization_preferences_text.sql. `null` tanto si el
   * coach no ha escrito nada como si la migración aún no está aplicada en
   * este entorno (fallback defensivo en el SELECT, ver Q1a más abajo).
   */
  preferences_text: string | null;
  created_at: string;
  methodology_id: string | null;
  athlete: {
    id: string;
    first_name: string;
    last_name: string;
    levels: Record<string, number>;
    weekly_hours_target: number | null;
    /** Días entrenables del atleta (1=lun..7=dom); null = sin restricción. */
    available_days: number[] | null;
  };
  mesocycles: MesocycleRow[];
  /**
   * Bugfix (mismo síntoma que `PeriodizationFoto.data_issues`, hermano del
   * mismo día — ver fetch-foto-core.ts): labels de las consultas SECUNDARIAS
   * de `fetchPeriodizationById` (Q2 asignaciones, Q3a workouts, Q3b sesiones)
   * que FALLARON, p.ej. 57014 por statement_timeout. Antes esto degradaba EN
   * SILENCIO — un plan real con 214 asignaciones podía pintarse con
   * `assignments: []` en cada microciclo, EXACTAMENTE igual que un plan recién
   * creado sin nada asignado todavía. Vacío = todas las consultas fueron
   * bien. Cuando NO está vacío, `assignments`/`workout`/`session` en las filas
   * afectadas pueden estar INCOMPLETOS (no es "no hay dato", es "no se pudo
   * leer") — la UI (`app/(app)/periodization/[id]/page.tsx`) lo pinta con un
   * aviso explícito en vez de dejar que se lea como "plan vacío".
   */
  data_issues?: PeriodizationDataIssue[];
}

/**
 * Un ejercicio del catálogo (`strength_exercises`), para el SELECTOR de ejercicio
 * del sheet de fuerza (spec-v3 §2.5). Lectura libre (RLS
 * `strength_exercises_read_authenticated`). El `regimen` derive qué campos de
 * dosis pedir (%1RM solo en `carga`); `pattern` permite filtrar.
 */
export interface StrengthExerciseOption {
  id: number;
  code: string;
  name: string;
  pattern: string;
  priority: number;
  equipment: string;
  regimen: "carga" | "reps" | "tiempo" | "contactos";
  note: string | null;
}

/**
 * Catálogo de fuerza para el selector. Fail-soft: `[]` si la tabla no está
 * desplegada (42P01) — el selector queda vacío y el coach no puede añadir, pero
 * el resto del sheet sigue.
 */
export const fetchStrengthExercises = cache(
  async function fetchStrengthExercises(): Promise<StrengthExerciseOption[]> {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("strength_exercises")
      .select("id, code, name, pattern, priority, equipment, regimen, note")
      .order("pattern", { ascending: true })
      .order("priority", { ascending: true });
    if (error || !data) {
      if (error && !isMissingRelationError(error)) {
        console.error("[fetchStrengthExercises]", error);
      }
      return [];
    }
    return data as unknown as StrengthExerciseOption[];
  },
);

export const fetchTrainingPhases = cache(
  async function fetchTrainingPhases(): Promise<TrainingPhaseRow[]> {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("training_phases")
      .select("id, code, name, order_index, color_hex")
      .order("order_index", { ascending: true });
    if (error || !data) {
      if (error) console.error("[fetchTrainingPhases]", error);
      return [];
    }
    return data as TrainingPhaseRow[];
  },
);

interface RawListRow {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  created_at: string;
  athletes: {
    id: string;
    first_name: string;
    last_name: string;
    weekly_hours_target: number | null;
  } | null;
  mesocycles: Array<{
    start_date: string;
    end_date: string;
    phase_id: number;
    weekly_hours_target: number | null;
  }>;
}

/**
 * Resultado de `fetchPeriodizationsByCoach`. Misma forma que
 * `CatalogSheetResult` (lib/library/queries.ts) — el patrón de la casa, no uno
 * nuevo.
 */
export interface PeriodizationListResult {
  rows: PeriodizationListRow[];
  /**
   * `true` = la lectura falló de verdad. `rows` queda `[]`, pero ese `[]` NO
   * significa «no tienes planes»: significa «no se pudo leer», y la pantalla
   * tiene que pintar el aviso en lugar del estado vacío.
   *
   * Aquí estaba la avería que nombra el encargo: esta función devolvía `[]` a
   * secas ante un error y `/periodization` lo pintaba como «Sin
   * periodizaciones activas — crea la primera», con el contador a 0 al lado.
   * Para un entrenador con 26 planes vivos eso no es un hueco: es la pantalla
   * diciéndole que su trabajo no existe.
   */
  readError: boolean;
  /**
   * Cuántos planes hay DE VERDAD (`count: exact`, que PostgREST devuelve en la
   * misma respuesta y no cuesta un viaje extra), contra los 100 que pide el
   * `.limit`. Sirve para lo mismo que el `.range()` de la biblioteca: un tope
   * que recorta en silencio es la otra cara de esta misma avería — la lista se
   * vería corta y completa a la vez. Hoy son 26; si esto llega a 100, hay que
   * paginar con `leerTodasLasPaginas` (lib/library/queries.ts).
   */
  total: number | null;
}

/** Lists every periodization the current coach has access to (RLS-scoped). */
export async function fetchPeriodizationsByCoach(): Promise<PeriodizationListResult> {
  const supabase = await createClient();
  const phases = await fetchTrainingPhases();
  const phaseById = new Map(phases.map((p) => [p.id, p] as const));

  const { data, error, count } = await supabase
    .from("periodizations")
    .select(
      `
      id, name, start_date, end_date, created_at,
      athletes!inner ( id, first_name, last_name, weekly_hours_target ),
      mesocycles ( start_date, end_date, phase_id, weekly_hours_target )
    `,
      { count: "exact" },
    )
    .limit(100)
    .order("start_date", { ascending: false });

  if (error || !data) {
    if (error) console.error("[fetchPeriodizationsByCoach]", error);
    return { rows: [], readError: true, total: null };
  }

  const today = todayIso();
  const rows = (data as unknown as RawListRow[])
    .filter((r) => r.athletes != null)
    .map<PeriodizationListRow>((r) => {
      // Pick the mesocycle containing today, else the next one.
      let current = r.mesocycles.find(
        (m) => today >= m.start_date && today <= m.end_date,
      );
      if (!current) {
        const upcoming = [...r.mesocycles]
          .filter((m) => m.start_date >= today)
          .sort((a, b) => a.start_date.localeCompare(b.start_date));
        current = upcoming[0];
      }
      const phase = current ? phaseById.get(current.phase_id) ?? null : null;

      return {
        id: r.id,
        name: r.name,
        start_date: r.start_date,
        end_date: r.end_date,
        created_at: r.created_at,
        athlete: {
          id: r.athletes!.id,
          first_name: r.athletes!.first_name,
          last_name: r.athletes!.last_name,
        },
        total_days: daysBetween(parseDate(r.start_date), parseDate(r.end_date)),
        current_phase: phase,
        weekly_hours_target:
          current?.weekly_hours_target ??
          r.athletes!.weekly_hours_target ??
          null,
      };
    });

  return { rows, readError: false, total: count ?? null };
}

// ---------------------------------------------------------------------------
// Raw types for the deep-query approach
// ---------------------------------------------------------------------------

interface RawAssignment {
  id: string;
  microcycle_id: string;
  scheduled_date: string;
  scheduled_time: string | null;
  workout_id: number | null;
  session_id: string | null;
  custom_description: string | null;
  status: string;
  athlete_feedback: string | null;
  athlete_rpe: number | null;
  athlete_feeling: string | null;
  override_warmup_session_id: string | null;
  override_cooldown_session_id: string | null;
  /** `numeric(6,1)` en BD → puede venir con decimal. */
  planned_tss: number | null;
  planned_duration_s: number | null;
  /** Ausente (no `undefined` explícito en el objeto — la key falta del todo)
   * cuando la consulta usó ASSIGNMENTS_SELECT_BASE (fallback sin la columna). */
  generated_status?: GeneratedStatus | null;
  /** Ausentes con el SELECT de respaldo (mismo caso que `generated_status`). */
  is_manual_override?: boolean | null;
  actual_tss?: number | string | null;
}

/**
 * Fila cruda de `strength_session_items` con su ejercicio del catálogo embebido
 * (relación to-one `exercise_id → strength_exercises`). El embed es seguro: es
 * una FK simple, no una relación de muchos, así que no dispara los problemas de
 * tipado que motivan la query aparte en el resto del fichero.
 */
interface RawStrengthItem {
  id: number;
  assignment_id: string;
  ord: number;
  exercise_id: number;
  sets: number;
  reps: number | null;
  duration_s: number | null;
  pct_1rm: number | null;
  rest_s: number;
  principal: boolean;
  note: string | null;
  strength_exercises: {
    code: string;
    name: string;
    pattern: string;
    regimen: string;
    note: string | null;
    media_url: string | null;
  } | null;
}

interface RawMicro {
  id: string;
  mesocycle_id: string;
  week_start: string;
  intensity_target: string | null;
  notes: string | null;
  target_tss: number | null;
  microcycle_type: string | null;
  workout_assignments: RawAssignment[];
}

interface RawPeriodMeta {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  notes: string | null;
  /** Ver PeriodizationDetail.preferences_text. Ausente del objeto (no
   * `undefined` explícito) cuando Q1a tuvo que caer al SELECT sin la columna
   * — el fallback de más abajo la deja `undefined` y el mapeo final la
   * normaliza a `null`. */
  preferences_text?: string | null;
  created_at: string;
  methodology_id: string | null;
  athletes: {
    id: string;
    first_name: string;
    last_name: string;
    weekly_hours_target: number | null;
    available_days: number[] | null;
    athlete_discipline_levels: Array<{
      discipline_id: number;
      level_id: number;
    }>;
  } | null;
  mesocycles: Array<{
    id: string;
    phase_id: number;
    start_date: string;
    end_date: string;
    order_index: number;
    notes: string | null;
    weekly_hours_target: number | null;
    coach_block_mode: string | null;
    microcycles: RawMicro[];
  }>;
}

interface RawWorkoutFull {
  id: number;
  description: string;
  variation_index: number;
  structure: unknown | null;
  workout_blocks: {
    id: number;
    target_duration_seconds: number | null;
    target_volume_meters: number | null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    progression_rules: any | null;
    default_warmup_session_id: string | null;
    default_cooldown_session_id: string | null;
    disciplines: { code: string } | null;
    zones: { code: string } | null;
    objectives: { code: string; name: string } | null;
    athlete_levels: { n: number } | null;
  } | null;
}

interface RawSessionFull {
  id: string;
  name: string;
  notes: string | null;
  total_duration_estimate_s: number | null;
  disciplines: { id: number; code: string; name: string } | null;
  session_segments: Array<{
    id: string;
    position: number;
    segment_kind: string;
    custom_description: string | null;
    duration_seconds: number | null;
    volume_meters: number | null;
    notes: string | null;
    swim_role: string | null;
    disciplines: { code: string } | null;
    workouts: RawWorkoutFull | null;
  }>;
}

/**
 * Nombre del plan (un SELECT de una sola columna) — para resolver la migaja
 * de pan del segmento `[id]` desde `app/(app)/periodization/[id]/layout.tsx`
 * SIN pagar el coste de `fetchPeriodizationById` (mesociclos + microciclos +
 * asignaciones enteras). El layout corre para TODA la subruta
 * (`/periodization/[id]`, `/objetivos`, futuras rutas hijas) y sobrevive a
 * que la page hija haga `notFound()` (o aún no haya hidratado), así que el
 * nombre llega a la migaja aunque la page nunca registre su propio
 * `<SetBreadcrumbLabel>` — el bug de fondo del uuid crudo en la cabecera
 * (P1 Review 2.0).
 */
export const fetchPeriodizationName = cache(
  async function fetchPeriodizationName(
    id: string,
  ): Promise<{ id: string; name: string } | null> {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("periodizations")
      .select("id, name")
      .eq("id", id)
      .maybeSingle();
    if (error) {
      console.error("[fetchPeriodizationName]", error);
      return null;
    }
    return data;
  },
);

/**
 * Un error de Postgres/PostgREST en las consultas Q1 de
 * `fetchPeriodizationById` (timeout 57014, fallo de conexión, lo que sea) NO
 * es lo mismo que "el plan no existe": antes `fetchPeriodizationById`
 * devolvía `null` en AMBOS casos y las pages
 * (`app/(app)/periodization/[id]/page.tsx`, `.../objetivos/page.tsx`)
 * llamaban `notFound()` sobre ese `null` sin distinguir — un timeout
 * transitorio bajo carga se disfrazaba de "Página no encontrada" para un
 * plan real, del coach, con RLS correcta. Este helper hace la distinción
 * explícita: un error de verdad se PROPAGA como excepción (las pages la
 * dejan subir sin capturarla → cae en el `error.tsx` más cercano, con
 * reintento) — `null` queda reservado EXCLUSIVAMENTE para "de verdad no hay
 * fila" (id inexistente, o el atleta oculto por RLS). Ver
 * bugfix/periodizacion-404-fetchperiodizationbyid-q1 (engram, proyecto
 * entrenos-online).
 */
function throwOnQueryError(
  context: string,
  periodizationId: string,
  error: Pick<PostgrestError, "code" | "message"> | null,
): void {
  if (!error) return;
  console.error(`[fetchPeriodizationById] ${context}`, error);
  throw new Error(
    `[fetchPeriodizationById] ${context} (periodización ${periodizationId}): ${error.message} (código ${error.code ?? "?"})`,
  );
}

export async function fetchPeriodizationById(
  id: string,
): Promise<PeriodizationDetail | null> {
  const supabase = await createClient();

  // -----------------------------------------------------------------------
  // Q1a/Q1b/Q1c — periodization+athlete / mesocycles / microcycles, en TRES
  // consultas PLANAS en vez de un embed anidado de 3 niveles (NO assignments
  // todavía — igual que antes, ver Q2 más abajo). Mismo tratamiento que
  // `fetchUserSessions` (más abajo en este módulo, comentario "root cause of
  // the 57014 timeout"): el embed `periodizations -> mesocycles ->
  // microcycles` obligaba a PostgREST a resolver, DENTRO de una única
  // sentencia, la RLS EXISTS correlacionada de `mesocycles_owner` Y
  // `microcycles_owner` (cada policy es su propio JOIN periodizations+
  // athletes — ver `pg_policies`, `auth.uid()` sin envolver en `(select …)`)
  // anidada 3 niveles de profundidad — el planner "expande políticas en
  // cascada" (mismo síntoma que ya diagnosticó y arregló
  // supabase/migrations/20260629110000_rls_security_definer_helpers_fix_plan_explosion.sql
  // para otras tablas) y el rol `authenticated` tiene `statement_timeout=8s`.
  //
  // Separado en 3 sentencias planas, cada una con como mucho un nivel de RLS
  // que resolver y filtrando por columna indexada (verificado contra el
  // proyecto Supabase vía MCP — ambos índices ya existen, no hace falta
  // migración):
  //   Q1a — periodizations.eq(id) + athletes!inner (igual que antes).
  //   Q1b — mesocycles.eq(periodization_id) → mesocycles_periodization_idx.
  //   Q1c — microcycles.in(mesocycle_id)    → microcycles_meso_idx.
  // Q1c depende de los ids que devuelve Q1b, así que no puede ir en el mismo
  // Promise.all — Q1a y Q1b sí (ninguna depende de la otra).
  //
  // El orden de mesociclos/microciclos NO depende de la BD: el ensamblado de
  // más abajo ya reordena en memoria por `start_date`/`week_start` — el
  // `.order()` de aquí abajo es gratis con estos índices, no una garantía
  // que el resto de la función necesite.
  // -----------------------------------------------------------------------

  interface RawMesocycleMetaRow {
    id: string;
    phase_id: number;
    start_date: string;
    end_date: string;
    order_index: number;
    notes: string | null;
    weekly_hours_target: number | null;
    coach_block_mode: string | null;
  }
  type RawMicroNoAssignments = Omit<RawMicro, "workout_assignments">;
  // Reuse RawPeriodMeta but omit workout_assignments from the microcycles shape
  type RawPeriodMetaNoAssignments = Omit<RawPeriodMeta, "mesocycles"> & {
    mesocycles: Array<RawMesocycleMetaRow & { microcycles: RawMicroNoAssignments[] }>;
  };

  // Select de Q1a con `preferences_text` (periodizations.preferences_text,
  // migración 20260809125251_periodization_preferences_text.sql) + fallback
  // defensivo si esa columna no existe todavía en algún entorno (42703) —
  // mismo patrón que `generated_status` en Q2 más abajo
  // (`hasGeneratedStatusColumn`): reintenta SIN la columna en vez de tirar
  // toda la ficha del plan a un error por un SELECT con una columna ausente.
  // IIFE (no una función aparte) para poder cerrar sobre `supabase`/`id` y
  // seguir siendo UNA promesa dentro del Promise.all de abajo — Q1a corre en
  // paralelo con Q1b/phases/disciplines/levelMap en el caso normal (columna
  // presente, sin reintento) igual que antes de este cambio.
  const periodizationMetaQuery = (async () => {
    const BASE_SELECT = `
      id, name, start_date, end_date, notes, created_at, methodology_id,
      athletes!inner (
        id, first_name, last_name, weekly_hours_target, available_days,
        athlete_discipline_levels ( discipline_id, level_id )
      )
    `;
    let data: unknown;
    let error: Pick<PostgrestError, "code" | "message"> | null;
    ({ data, error } = await supabase
      .from("periodizations")
      .select(`preferences_text, ${BASE_SELECT}`)
      .eq("id", id)
      .maybeSingle());

    if (error && isMissingColumnError(error)) {
      console.warn(
        "[fetchPeriodizationById] columna periodizations.preferences_text no existe todavía (migración sin aplicar) — sirviendo el plan sin preferencias",
      );
      ({ data, error } = await supabase
        .from("periodizations")
        .select(BASE_SELECT)
        .eq("id", id)
        .maybeSingle());
    }
    return { data, error };
  })();

  const [periodizationResult, mesocyclesResult, phases, disciplines, levelMap] =
    await Promise.all([
      periodizationMetaQuery,
      supabase
        .from("mesocycles")
        .select(
          "id, phase_id, start_date, end_date, order_index, notes, weekly_hours_target, coach_block_mode",
        )
        .eq("periodization_id", id)
        .order("order_index", { ascending: true }),
      fetchTrainingPhases(),
      fetchDisciplinesByIdMap(),
      fetchLevelIdToNMap(),
    ]);

  // Un error aquí es un FALLO de la consulta (timeout 57014, conexión...), no
  // una señal de que el plan no existe: se PROPAGA (throwOnQueryError) para
  // que la page caiga en error.tsx en vez de mentir con notFound(). Cero
  // filas SÍ es "no existe" (id inexistente, o el atleta oculto por RLS):
  // `.maybeSingle()` las distingue de un error — devuelve `data: null, error:
  // null`, nunca lanza por "0 filas".
  throwOnQueryError("query1a (periodización + atleta)", id, periodizationResult.error);
  if (!periodizationResult.data) return null;
  throwOnQueryError("query1b (mesociclos)", id, mesocyclesResult.error);

  const periodizationMeta = periodizationResult.data as unknown as Omit<
    RawPeriodMeta,
    "mesocycles"
  >;
  if (!periodizationMeta.athletes) return null;

  const rawMesocyclesFlat = (mesocyclesResult.data ??
    []) as unknown as RawMesocycleMetaRow[];
  const mesocycleIds = rawMesocyclesFlat.map((m) => m.id);

  let rawMicrocyclesFlat: RawMicroNoAssignments[] = [];
  if (mesocycleIds.length > 0) {
    const microcyclesResult = await supabase
      .from("microcycles")
      .select(
        "id, mesocycle_id, week_start, intensity_target, notes, target_tss, microcycle_type",
      )
      .in("mesocycle_id", mesocycleIds)
      .order("week_start", { ascending: true });

    throwOnQueryError("query1c (microciclos)", id, microcyclesResult.error);
    rawMicrocyclesFlat = (microcyclesResult.data ??
      []) as unknown as RawMicroNoAssignments[];
  }

  const microsByMesocycle = new Map<string, RawMicroNoAssignments[]>();
  for (const mc of rawMicrocyclesFlat) {
    const arr = microsByMesocycle.get(mc.mesocycle_id);
    if (arr) arr.push(mc);
    else microsByMesocycle.set(mc.mesocycle_id, [mc]);
  }

  const rawMeta: RawPeriodMetaNoAssignments = {
    ...periodizationMeta,
    mesocycles: rawMesocyclesFlat.map((m) => ({
      ...m,
      microcycles: microsByMesocycle.get(m.id) ?? [],
    })),
  };

  // Collect all microcycle IDs so we can fetch their assignments separately.
  const allMicrocycleIds = rawMeta.mesocycles.flatMap((m) =>
    (m.microcycles ?? []).map((mc) => mc.id),
  );

  // -----------------------------------------------------------------------
  // Q2 — workout_assignments for these microcycles (direct .in() on top-level
  // column — no nested path, safe and fast).
  //
  // Obj6 completo: intenta traer `generated_status` (columna nueva, supabase/
  // migrations/20260718090000_workout_assignments_generated_status.sql).
  // DEFENSIVO pre-deploy — si la columna no existe todavía (42703), reintenta
  // SIN ella. `hasGeneratedStatusColumn` decide, al mapear más abajo, si cada
  // fila lleva `generated_status: null` (columna presente, fila normal) o
  // `undefined` (columna ausente) — esa distinción es la que permite el
  // fallback al marcador de texto en `isGeneratedPendingAssignment`
  // (lib/periodization/validation-queue.ts).
  // -----------------------------------------------------------------------
  const ASSIGNMENTS_SELECT_BASE =
    "id, microcycle_id, scheduled_date, scheduled_time, workout_id, session_id, custom_description, status, athlete_feedback, athlete_rpe, athlete_feeling, override_warmup_session_id, override_cooldown_session_id, planned_tss, planned_duration_s";

  // Ver `PeriodizationDetail.data_issues`: consultas SECUNDARIAS (Q2, Q3a,
  // Q3b) que fallan degradan con gracia (regla 2: Q1 ya confirmó que el plan
  // EXISTE, así que un timeout aquí no debe tirar el detalle a 404) pero el
  // fallo se COLECCIONA en vez de desaparecer en un simple console.error —
  // la interfaz lo pinta para que "cero asignaciones" no se lea igual que
  // "no se pudo leer si había asignaciones".
  const dataIssues: PeriodizationDataIssue[] = [];
  function describeQueryError(error: Pick<PostgrestError, "code" | "message">): string {
    return `${error.message}${error.code ? ` (código ${error.code})` : ""}`;
  }

  let allAssignments: RawAssignment[] = [];
  let hasGeneratedStatusColumn = true;
  if (allMicrocycleIds.length > 0) {
    // Nota de tipos: las dos llamadas a `.select(...)` de abajo usan strings
    // DISTINTOS ("BASE, generated_status" vs "BASE" a secas), así que
    // supabase-js les infiere formas de retorno DISTINTAS a nivel de tipos
    // (parsea el string del select de forma literal). Anotar `asgData`/
    // `asgError` con un tipo ancho ANTES de la primera asignación evita que
    // TS intente unificar esas dos formas al reasignar en el fallback —
    // el cast a `RawAssignment[]` de más abajo sigue siendo quien fija la
    // forma real que usa el resto de la función (igual que antes).
    let asgData: unknown[] | null;
    let asgError: Pick<PostgrestError, "code" | "message"> | null;

    ({ data: asgData, error: asgError } = await supabase
      .from("workout_assignments")
      .select(`${ASSIGNMENTS_SELECT_BASE}, generated_status, is_manual_override, actual_tss`)
      .in("microcycle_id", allMicrocycleIds)
      .order("scheduled_date", { ascending: true }));

    if (asgError && isMissingColumnError(asgError)) {
      console.warn(
        "[fetchPeriodizationById] columna workout_assignments.generated_status no existe todavía (migración sin aplicar) — sirviendo asignaciones sin ese campo",
      );
      hasGeneratedStatusColumn = false;
      ({ data: asgData, error: asgError } = await supabase
        .from("workout_assignments")
        .select(ASSIGNMENTS_SELECT_BASE)
        .in("microcycle_id", allMicrocycleIds)
        .order("scheduled_date", { ascending: true }));
    }

    if (asgError) {
      console.error("[fetchPeriodizationById] query2 (assignments)", asgError);
      // Degrada con gracia (mismo patrón que fetchUserSessions/fetchPeriodizationFoto
      // más abajo en este mismo módulo): Q1 ya confirmó que la periodización EXISTE,
      // así que un timeout aquí NO debe tirar todo el detalle a null (page.tsx llama
      // notFound() sobre null -> 404 engañoso para un timeout transitorio). Cae a un
      // plan sin asignaciones — misma forma que una periodización recién creada, que
      // la UI ya soporta. REGLA 2: el fallo se colecciona (data_issues) para que la
      // interfaz lo pinte — "cero asignaciones" no puede leerse igual que "no se
      // pudo comprobar si había asignaciones" (bug real: un plan con 214
      // asignaciones se pintaba idéntico a uno recién creado bajo un 57014).
      dataIssues.push({ query: "assignments", message: describeQueryError(asgError) });
      asgData = [];
    }
    allAssignments = (asgData ?? []) as unknown as RawAssignment[];
  }

  // Group assignments by microcycle_id so we can attach them below.
  const assignmentsByMicro = new Map<string, RawAssignment[]>();
  for (const a of allAssignments) {
    let arr = assignmentsByMicro.get(a.microcycle_id);
    if (!arr) {
      arr = [];
      assignmentsByMicro.set(a.microcycle_id, arr);
    }
    arr.push(a);
  }

  // -----------------------------------------------------------------------
  // Q2b — ítems de FUERZA (strength_session_items) por LOTE de assignment_id.
  //
  // Query APARTE (no embed en ASSIGNMENTS_SELECT_BASE): AssignmentRow es un tipo
  // mapeado con select literal, y meter el embed ahí obligaría a duplicar la
  // rama de fallback `generated_status`. Aquí es una tabla propia con FK simple
  // al catálogo, así que el embed to-one es seguro.
  //
  // FAIL-SOFT (spec-v3 §2.3): si `strength_session_items` no está desplegada
  // (42P01 / PGRST205), degrada a `strengthItemsByAssignment` VACÍO → cada fila
  // queda con `strength_items: undefined` y el sheet cae a la rama de texto. Un
  // catálogo sin desplegar nunca tumba la carga del plan.
  // -----------------------------------------------------------------------
  const strengthItemsByAssignment = new Map<string, StrengthAssignmentItem[]>();
  const allAssignmentIds = allAssignments.map((a) => a.id);
  if (allAssignmentIds.length > 0) {
    const { data: siData, error: siError } = await supabase
      .from("strength_session_items")
      .select(
        `
        id, assignment_id, ord, exercise_id, sets, reps, duration_s, pct_1rm, rest_s, principal, note,
        strength_exercises ( code, name, pattern, regimen, note, media_url )
      `,
      )
      .in("assignment_id", allAssignmentIds)
      .order("ord", { ascending: true });

    if (siError) {
      if (isMissingRelationError(siError)) {
        console.warn(
          "[fetchPeriodizationById] tabla strength_session_items no desplegada todavía — sirviendo asignaciones de fuerza sin detalle (texto libre)",
        );
      } else {
        // Otro error (timeout, etc.): degrada igual, no tira el plan a 404.
        console.error("[fetchPeriodizationById] query2b (strength_items)", siError);
      }
    } else {
      for (const raw of (siData ?? []) as unknown as RawStrengthItem[]) {
        const ex = raw.strength_exercises;
        const item: StrengthAssignmentItem = {
          id: raw.id,
          ord: raw.ord,
          exercise_id: raw.exercise_id,
          exercise_code: ex?.code ?? "",
          name: ex?.name ?? "",
          pattern: ex?.pattern ?? "",
          regimen: (ex?.regimen as StrengthAssignmentItem["regimen"]) ?? "reps",
          sets: raw.sets,
          reps: raw.reps,
          duration_s: raw.duration_s,
          pct_1rm: raw.pct_1rm,
          rest_s: raw.rest_s,
          principal: raw.principal,
          note: raw.note,
          catalog_note: ex?.note ?? null,
          media_url: ex?.media_url ?? null,
        };
        const arr = strengthItemsByAssignment.get(raw.assignment_id);
        if (arr) arr.push(item);
        else strengthItemsByAssignment.set(raw.assignment_id, [item]);
      }
      // La query ya ordena por `ord`, pero el agrupado por assignment no lo
      // garantiza fila a fila: se reordena en memoria por seguridad.
      for (const arr of strengthItemsByAssignment.values()) {
        arr.sort((a, b) => a.ord - b.ord);
      }
    }
  }

  // Reconstruct RawPeriodMeta shape for the rest of the function.
  // We already returned null above if rawMeta.athletes is null, so assert non-null here.
  const raw: RawPeriodMeta = {
    ...rawMeta,
    athletes: rawMeta.athletes!,
    mesocycles: rawMeta.mesocycles.map((m) => ({
      ...m,
      microcycles: (m.microcycles ?? []).map((mc) => ({
        ...mc,
        workout_assignments: assignmentsByMicro.get(mc.id) ?? [],
      })),
    })),
  };

  const workoutIds = [...new Set(allAssignments.map((a) => a.workout_id).filter((x): x is number => x != null))];
  // Sesiones a cargar CON sus segmentos: la asignada + las piezas de override de
  // calentamiento/vuelta a la calma (`workout_sessions.piece_kind`). Sin las
  // piezas del override solo tendríamos el id y el override quedaría guardado
  // pero SIN aplicar (era el bug) — van en la MISMA query, no añaden round-trip.
  const sessionIds = [
    ...new Set(
      allAssignments
        .flatMap((a) => [
          a.session_id,
          a.override_warmup_session_id,
          a.override_cooldown_session_id,
        ])
        .filter((x): x is string => x != null),
    ),
  ];

  // -----------------------------------------------------------------------
  // Query 3a — workouts with blocks (only those referenced)
  // Query 3b — sessions with segments (only those referenced)
  // -----------------------------------------------------------------------
  const workoutMap = new Map<number, RawWorkoutFull>();
  const sessionMap = new Map<string, RawSessionFull>();

  const [workoutsResult, sessionsResult] = await Promise.all([
    workoutIds.length > 0
      ? supabase
          .from("workouts")
          .select(
            `
            id, description, variation_index, structure, source, parent_workout_id,
            workout_blocks (
              id, target_duration_seconds, target_volume_meters, progression_rules,
              default_warmup_session_id, default_cooldown_session_id,
              disciplines ( code ),
              zones ( code ),
              objectives ( code, name ),
              athlete_levels ( n )
            )
          `,
          )
          .in("id", workoutIds)
      : Promise.resolve({ data: [], error: null }),
    sessionIds.length > 0
      ? supabase
          .from("workout_sessions")
          .select(
            `
            id, name, notes, total_duration_estimate_s,
            disciplines ( id, code, name ),
            session_segments (
              id, position, segment_kind, custom_description,
              duration_seconds, volume_meters, notes, swim_role,
              disciplines!session_segments_discipline_id_fkey ( code ),
              workouts (
                id, description, variation_index, structure,
                workout_blocks (
                  id, target_duration_seconds, target_volume_meters, progression_rules,
                  default_warmup_session_id, default_cooldown_session_id,
                  disciplines ( code ),
                  zones ( code ),
                  objectives ( code, name ),
                  athlete_levels ( n )
                )
              )
            )
          `,
          )
          .in("id", sessionIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (workoutsResult.error) {
    console.error("[fetchPeriodizationById] query3a (workouts)", workoutsResult.error);
    // Degrada con gracia (ver nota en query2 más arriba): las asignaciones que
    // referencian estos ids quedan con workout: null (mapWorkoutSummary ya
    // maneja null) en vez de tirar el detalle entero a 404. REGLA 2: se
    // colecciona — un `workout: null` por error de lectura no puede leerse
    // igual que un `workout_id` que de verdad no resolvió a nada.
    dataIssues.push({ query: "workouts", message: describeQueryError(workoutsResult.error) });
  }
  if (sessionsResult.error) {
    console.error("[fetchPeriodizationById] query3b (sessions)", sessionsResult.error);
    // Idem: las asignaciones afectadas quedan con session: null.
    dataIssues.push({ query: "sessions", message: describeQueryError(sessionsResult.error) });
  }

  for (const w of (workoutsResult.data ?? []) as unknown as RawWorkoutFull[]) {
    workoutMap.set(w.id, w);
  }
  for (const s of (sessionsResult.data ?? []) as unknown as RawSessionFull[]) {
    sessionMap.set(s.id, s);
  }

  // -----------------------------------------------------------------------
  // Assemble in-memory
  // -----------------------------------------------------------------------
  const phaseById = new Map(phases.map((p) => [p.id, p] as const));

  // raw.athletes is guaranteed non-null (we returned null above if it was null).
  const rawAthletes = raw.athletes!;

  const athleteLevels: Record<string, number> = {};
  for (const lvl of rawAthletes.athlete_discipline_levels ?? []) {
    const code = disciplines.get(lvl.discipline_id);
    const n = levelMap.get(lvl.level_id);
    if (code && n != null) {
      athleteLevels[code] = n;
    }
  }

  const mesocycles: MesocycleRow[] = raw.mesocycles
    .map((m) => {
      const phase = phaseById.get(m.phase_id);
      if (!phase) return null;

      const microcycles: MicrocycleRow[] = (m.microcycles ?? [])
        .map<MicrocycleRow>((mc) => ({
          id: mc.id,
          week_start: mc.week_start,
          intensity_target: mc.intensity_target,
          notes: mc.notes,
          target_tss: mc.target_tss ?? null,
          microcycle_type: mc.microcycle_type ?? null,
          assignments: (mc.workout_assignments ?? []).map<AssignmentRow>((a) => {
            const rawWorkout = a.workout_id != null ? workoutMap.get(a.workout_id) ?? null : null;
            const rawSession = a.session_id != null ? sessionMap.get(a.session_id) ?? null : null;

            return {
              id: a.id,
              microcycle_id: a.microcycle_id,
              scheduled_date: a.scheduled_date,
              scheduled_time: a.scheduled_time,
              workout_id: a.workout_id,
              session_id: a.session_id,
              custom_description: a.custom_description,
              status: (a.status as AssignmentRow["status"]) ?? "planned",
              athlete_feedback: a.athlete_feedback,
              athlete_rpe: a.athlete_rpe ?? null,
              athlete_feeling: a.athlete_feeling ?? null,
              override_warmup_session_id: a.override_warmup_session_id ?? null,
              override_cooldown_session_id: a.override_cooldown_session_id ?? null,
              planned_tss: a.planned_tss ?? null,
              planned_duration_s: a.planned_duration_s ?? null,
              // Obj6 completo: `null` cuando la columna existe (fila normal,
              // sin valor); `undefined` cuando la consulta de arriba tuvo que
              // caer al SELECT sin `generated_status` (columna ausente,
              // pre-deploy) — ver el contrato en AssignmentRow.generated_status.
              generated_status: hasGeneratedStatusColumn
                ? (a.generated_status ?? null)
                : undefined,
              // Autoría y TSS hecho: con el SELECT de respaldo no llegan y se
              // quedan `undefined` (la autoría cae al criterio heredado de
              // `esFilaDelEntrenador`, el mismo que usa el motor).
              is_manual_override: hasGeneratedStatusColumn ? (a.is_manual_override ?? null) : undefined,
              autoria: esFilaDelEntrenador({
                microcycle_id: a.microcycle_id,
                workout_id: a.workout_id,
                session_id: a.session_id,
                scheduled_time: a.scheduled_time,
                custom_description: a.custom_description,
                planned_tss: a.planned_tss,
                generated_status: hasGeneratedStatusColumn ? (a.generated_status ?? null) : undefined,
                override_warmup_session_id: a.override_warmup_session_id,
                override_cooldown_session_id: a.override_cooldown_session_id,
                is_manual_override: hasGeneratedStatusColumn ? (a.is_manual_override ?? null) : undefined,
              })
                ? "tuya"
                : "maquina",
              actual_tss: a.actual_tss == null || !Number.isFinite(Number(a.actual_tss)) ? null : Number(a.actual_tss),
              // Ítems de fuerza: `undefined` si la fila no tiene ninguno (no es
              // fuerza, o la tabla no está desplegada — ver el contrato en
              // AssignmentRow.strength_items). El StrengthBody del sheet usa esa
              // ausencia para caer a texto, y `[]` para el estado vacío.
              strength_items: strengthItemsByAssignment.get(a.id),
              workout: mapWorkoutSummary(rawWorkout),
              session: mapSessionSummary(rawSession),
              // Piezas de override YA resueltas (con sus segmentos): sin esto el
              // override se guardaba pero no había con qué sustituir el
              // calentamiento / la vuelta a la calma. Las aplica
              // `effectiveSegments` (lib/workouts/effective-segments.ts).
              override_warmup_session: mapSessionSummary(
                a.override_warmup_session_id != null
                  ? sessionMap.get(a.override_warmup_session_id) ?? null
                  : null,
              ),
              override_cooldown_session: mapSessionSummary(
                a.override_cooldown_session_id != null
                  ? sessionMap.get(a.override_cooldown_session_id) ?? null
                  : null,
              ),
            };
          }),
        }))
        .sort((a, b) => a.week_start.localeCompare(b.week_start));

      return {
        id: m.id,
        phase_id: m.phase_id,
        start_date: m.start_date,
        end_date: m.end_date,
        order_index: m.order_index,
        notes: m.notes,
        weekly_hours_target: m.weekly_hours_target ?? null,
        coach_block_mode: m.coach_block_mode ?? null,
        phase,
        microcycles,
      } satisfies MesocycleRow;
    })
    .filter((m): m is MesocycleRow => m !== null)
    .sort((a, b) => a.start_date.localeCompare(b.start_date));

  return {
    id: raw.id,
    name: raw.name,
    start_date: raw.start_date,
    end_date: raw.end_date,
    notes: raw.notes,
    preferences_text: raw.preferences_text ?? null,
    created_at: raw.created_at,
    methodology_id: raw.methodology_id,
    athlete: {
      id: rawAthletes.id,
      first_name: rawAthletes.first_name,
      last_name: rawAthletes.last_name,
      levels: athleteLevels,
      weekly_hours_target: rawAthletes.weekly_hours_target ?? null,
      available_days: rawAthletes.available_days ?? null,
    },
    mesocycles,
    data_issues: dataIssues,
  };
}

type RawWorkoutFromJoin = {
  id: number;
  description: string;
  variation_index: number;
  structure?: unknown | null;
  /** Linaje — solo lo selecciona la query 3a (ver WorkoutSummary.source). */
  source?: string | null;
  parent_workout_id?: number | null;
  workout_blocks: {
    id: number;
    target_duration_seconds: number | null;
    target_volume_meters: number | null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    progression_rules: any | null;
    default_warmup_session_id: string | null;
    default_cooldown_session_id: string | null;
    disciplines: { code: string } | null;
    zones: { code: string } | null;
    objectives: { code: string; name: string } | null;
    athlete_levels: { n: number } | null;
  } | null;
} | null;

function mapWorkoutSummary(w: RawWorkoutFromJoin): WorkoutSummary | null {
  if (!w) return null;
  return {
    id: w.id,
    description: w.description,
    variation_index: w.variation_index,
    structure: w.structure ?? null,
    source: w.source ?? null,
    parent_workout_id: w.parent_workout_id ?? null,
    block: w.workout_blocks
      ? {
          id: w.workout_blocks.id,
          target_duration_seconds: w.workout_blocks.target_duration_seconds,
          target_volume_meters: w.workout_blocks.target_volume_meters,
          progression_rules: w.workout_blocks.progression_rules ?? null,
          default_warmup_session_id: w.workout_blocks.default_warmup_session_id ?? null,
          default_cooldown_session_id: w.workout_blocks.default_cooldown_session_id ?? null,
          disc_code: w.workout_blocks.disciplines?.code ?? "",
          zone_code: w.workout_blocks.zones?.code ?? "",
          obj_code: w.workout_blocks.objectives?.code ?? "",
          obj_name: w.workout_blocks.objectives?.name ?? "",
          level_n: w.workout_blocks.athlete_levels?.n ?? 0,
        }
      : null,
  };
}

/**
 * `RawSessionFull` → `SessionSummary` (segmentos ordenados por `position`).
 *
 * Compartida por la sesión ASIGNADA y por las piezas de override de
 * calentamiento / vuelta a la calma: las tres salen de la misma query y deben
 * tener exactamente la misma forma, porque `effectiveSegments`
 * (lib/workouts/effective-segments.ts) intercambia segmentos entre ellas.
 */
function mapSessionSummary(s: RawSessionFull | null): SessionSummary | null {
  if (!s) return null;
  return {
    id: s.id,
    name: s.name,
    notes: s.notes,
    total_duration_estimate_s: s.total_duration_estimate_s,
    discipline: {
      id: s.disciplines?.id ?? 0,
      code: s.disciplines?.code ?? "",
      name: s.disciplines?.name ?? "",
    },
    segments: (s.session_segments ?? [])
      .map<SessionSegmentSummary>((seg) => ({
        id: seg.id,
        position: seg.position,
        segment_kind: (seg.segment_kind as SegmentKindCode) ?? "free",
        workout: mapWorkoutSummary(seg.workouts),
        custom_description: seg.custom_description,
        duration_seconds: seg.duration_seconds,
        volume_meters: seg.volume_meters,
        notes: seg.notes,
        // Disciplina PROPIA del segmento (null ⇒ hereda la de la sesión). La
        // aprovecha el reparto por disciplina de un brick (brick-split.ts).
        discipline_code: seg.disciplines?.code ?? null,
        // Rol de la serie dentro de la pieza (`preset` = activación). Lo usa el
        // ajuste del calentamiento para aplicar su regla de zona: Z1 no lleva
        // activación, de Z2 para arriba sí.
        swim_role: seg.swim_role ?? null,
      }))
      .sort((s1, s2) => s1.position - s2.position),
  };
}

const fetchDisciplinesByIdMap = cache(
  async function fetchDisciplinesByIdMap(): Promise<Map<number, string>> {
    const supabase = await createClient();
    const { data } = await supabase.from("disciplines").select("id, code");
    const map = new Map<number, string>();
    for (const d of data ?? []) map.set(d.id, d.code);
    return map;
  },
);

const fetchLevelIdToNMap = cache(
  async function fetchLevelIdToNMap(): Promise<Map<number, number>> {
    const supabase = await createClient();
    const { data } = await supabase.from("athlete_levels").select("id, n");
    const map = new Map<number, number>();
    for (const r of data ?? []) map.set(r.id, r.n);
    return map;
  },
);

/**
 * Periodizations belonging to a single athlete (used in athlete profile).
 *
 * Devuelve `readError` por la misma razón que su hermana de la lista: la ficha
 * del atleta pinta «Sin periodizaciones todavía. Crea un plan para empezar» en
 * cuanto esto sale vacío, y ese cartel, dicho sobre un atleta que SÍ tiene
 * plan, es de los que le hacen crear uno duplicado.
 */
export async function fetchPeriodizationsByAthlete(
  athleteId: string,
): Promise<PeriodizationListResult> {
  const supabase = await createClient();
  const phases = await fetchTrainingPhases();
  const phaseById = new Map(phases.map((p) => [p.id, p] as const));

  const { data, error } = await supabase
    .from("periodizations")
    .select(
      `
      id, name, start_date, end_date, created_at,
      athletes!inner ( id, first_name, last_name, weekly_hours_target ),
      mesocycles ( start_date, end_date, phase_id, weekly_hours_target )
    `,
    )
    .eq("athlete_id", athleteId)
    .limit(50)
    .order("start_date", { ascending: false });

  if (error || !data) {
    if (error) console.error("[fetchPeriodizationsByAthlete]", error);
    return { rows: [], readError: true, total: null };
  }

  const today = todayIso();
  const rows = (data as unknown as RawListRow[])
    .filter((r) => r.athletes != null)
    .map<PeriodizationListRow>((r) => {
      let current = r.mesocycles.find(
        (m) => today >= m.start_date && today <= m.end_date,
      );
      if (!current) {
        const upcoming = [...r.mesocycles]
          .filter((m) => m.start_date >= today)
          .sort((a, b) => a.start_date.localeCompare(b.start_date));
        current = upcoming[0];
      }
      const phase = current ? phaseById.get(current.phase_id) ?? null : null;
      return {
        id: r.id,
        name: r.name,
        start_date: r.start_date,
        end_date: r.end_date,
        created_at: r.created_at,
        athlete: {
          id: r.athletes!.id,
          first_name: r.athletes!.first_name,
          last_name: r.athletes!.last_name,
        },
        total_days: daysBetween(parseDate(r.start_date), parseDate(r.end_date)),
        current_phase: phase,
        weekly_hours_target:
          current?.weekly_hours_target ??
          r.athletes!.weekly_hours_target ??
          null,
      };
    });

  return { rows, readError: false, total: rows.length };
}

/** Athletes belonging to the current coach (for selects). */
export interface CoachAthletesResult {
  rows: Array<{ id: string; first_name: string; last_name: string }>;
  /**
   * `true` = no se pudo leer. Un `[]` aquí deja los selectores de atleta
   * vacíos en «Nueva periodización», «Nueva sesión» y el diálogo de clonar —
   * que es indistinguible de «no tienes atletas», y encima le bloquea el paso
   * sin decirle por qué. Ni siquiera hacía `console.error`: el fallo no
   * dejaba rastro en ningún sitio.
   */
  readError: boolean;
}

export async function fetchCoachAthletes(): Promise<CoachAthletesResult> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("athletes")
    .select("id, first_name, last_name")
    .eq("is_active", true)
    .order("first_name", { ascending: true });
  if (error || !data) {
    if (error) console.error("[fetchCoachAthletes]", error);
    return { rows: [], readError: true };
  }
  return { rows: data, readError: false };
}

export interface SuggestedWorkout {
  id: number;
  variation_index: number;
  description: string;
  disc_code: string;
  zone_code: string;
  obj_code: string;
  obj_name: string;
  level_n: number;
  target_duration_seconds: number | null;
  target_volume_meters: number | null;
  /** True when the block has progression_rules (auto-progression enabled). */
  has_auto_progression: boolean;
}

/**
 * Forma cruda que devuelve Supabase para `workouts` embebido con su
 * `workout_blocks` (mismo `select` que usan tanto `fetchSuggestedWorkouts`
 * como `fetchRecentAssignedWorkouts` — hoisted aquí para no duplicar la
 * interfaz ni el mapeo en dos sitios).
 */
interface WorkoutBlockJoinRow {
  id: number;
  variation_index: number;
  description: string;
  workout_blocks: {
    id: number;
    target_duration_seconds: number | null;
    target_volume_meters: number | null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    progression_rules: any | null;
    disciplines: { code: string } | null;
    zones: { code: string } | null;
    objectives: { code: string; name: string } | null;
    athlete_levels: { n: number } | null;
  } | null;
}

/** Mapea una fila cruda `workouts + workout_blocks` a `SuggestedWorkout`. `null` si falta algún join requerido (`!inner` debería garantizarlo, pero el tipado de Supabase no lo refleja). */
function mapWorkoutBlockJoinRow(r: WorkoutBlockJoinRow): SuggestedWorkout | null {
  const b = r.workout_blocks;
  if (!b || !b.disciplines || !b.zones || !b.objectives || !b.athlete_levels) {
    return null;
  }
  return {
    id: r.id,
    variation_index: r.variation_index,
    description: r.description,
    disc_code: b.disciplines.code,
    zone_code: b.zones.code,
    obj_code: b.objectives.code,
    obj_name: b.objectives.name,
    level_n: b.athlete_levels.n,
    target_duration_seconds: b.target_duration_seconds,
    target_volume_meters: b.target_volume_meters,
    has_auto_progression: b.progression_rules != null,
  };
}

/**
 * Suggest workouts for the side panel. Filters by athlete level per
 * discipline if available, otherwise unfiltered. Capped at `limit`.
 * Optionally filters by tag codes (blocks must have ALL specified tags).
 *
 * `searchText` Y `zoneCode` SE APLICAN EN LA CONSULTA, no después (2026-09-21).
 * Antes el texto se filtraba en JS sobre lo que ya había devuelto el `.limit()`:
 * con 94 entrenos cuya descripción contiene "continuo" en el catálogo, la
 * búsqueda del quick-add (`limit=20`) devolvía CERO — la interfaz decía
 * honestamente "no hay coincidencias" sobre una respuesta falsa, y acotar por
 * disciplina ENSANCHABA el resultado (otra rebanada, más aciertos dentro).
 * Mismo pecado que el barrido que vio el 29% del catálogo (PostgREST corta y no
 * avisa): un `.limit()` sin predicado no es una muestra, es una rebanada
 * arbitraria — la tabla no lleva `ORDER BY`.
 *
 * `ilike '%texto%'` y no la FTS de `filter_workouts` a propósito: esto alimenta
 * un buscador que se teclea letra a letra, y `to_tsvector`/`plainto_tsquery`
 * no casan palabras a medias ("contin" no encontraría "continuo"). La RPC
 * tampoco sabe excluir las alternativas colgadas (`variation_index is null`) ni
 * devuelve `progression_rules`, que esta consulta sí necesita.
 */
export async function fetchSuggestedWorkouts(args: {
  athleteLevels: Record<string, number>;
  disciplineCode?: string | null;
  /** Código de zona ("Z1"…"Z8"). Se filtra en la consulta, igual que el texto. */
  zoneCode?: string | null;
  /** Texto libre: casa contra `workouts.description` u `objectives.name`. */
  searchText?: string | null;
  limit?: number;
  tagCodes?: string[];
}): Promise<SuggestedWorkout[]> {
  const supabase = await createClient();
  const limit = args.limit ?? 80;
  const tagCodes = args.tagCodes ?? [];

  // If tags are specified, ask the get_blocks_with_all_tags RPC for the
  // block_ids that carry ALL the requested tags, then filter workouts by them.
  let allowedBlockIds: number[] | null = null;
  if (tagCodes.length > 0) {
    const { data: tagData, error: tagError } = await supabase.rpc(
      "get_blocks_with_all_tags",
      { p_tags: tagCodes } as unknown as Record<string, unknown>,
    );
    if (tagError) {
      console.error("[fetchSuggestedWorkouts] tag filter RPC error", tagError);
      // Non-fatal: skip tag filter
    } else {
      allowedBlockIds = (tagData as Array<{ block_id: number }> | null)?.map(
        (r) => r.block_id,
      ) ?? [];
    }
  }

  // If tag filter is active but no blocks match, return early
  if (allowedBlockIds !== null && allowedBlockIds.length === 0) {
    return [];
  }

  // Una consulta base, construida de cero cada vez: el builder de PostgREST es
  // MUTABLE (cada `.eq()` acumula sobre el mismo objeto), así que las dos
  // variantes de la busqueda por texto no pueden compartir instancia.
  function baseQuery() {
    let q = supabase
      .from("workouts")
      .select(
        `
      id, variation_index, description,
      workout_blocks!inner (
        id, target_duration_seconds, target_volume_meters, progression_rules,
        disciplines!inner ( code ),
        zones!inner ( code ),
        objectives!inner ( code, name ),
        athlete_levels!inner ( n )
      )
    `,
      )
      // Sugerencias = seleccion automatica: solo la ESPINA del catalogo. Las
      // alternativas colgadas (variation_index NULL, migracion 20260804193000)
      // no se sugieren — viven en el popover de su celda hasta promocionarse.
      .not("variation_index", "is", null)
      .limit(limit);

    if (args.disciplineCode) {
      q = q.eq("workout_blocks.disciplines.code", args.disciplineCode);
      const lvl = args.athleteLevels[args.disciplineCode];
      if (typeof lvl === "number") {
        q = q.eq("workout_blocks.athlete_levels.n", lvl);
      }
    }

    if (args.zoneCode) {
      q = q.eq("workout_blocks.zones.code", args.zoneCode);
    }

    if (allowedBlockIds !== null) {
      q = q.in("workout_blocks.id", allowedBlockIds);
    }

    return q;
  }

  function mapRows(data: unknown): SuggestedWorkout[] {
    return (data as WorkoutBlockJoinRow[])
      .map(mapWorkoutBlockJoinRow)
      .filter((r): r is SuggestedWorkout => r !== null);
  }

  const search = (args.searchText ?? "").trim();

  if (search.length === 0) {
    const { data, error } = await baseQuery();
    if (error || !data) {
      if (error) console.error("[fetchSuggestedWorkouts]", error);
      return [];
    }
    return mapRows(data);
  }

  // El texto casa contra DOS columnas de tablas distintas (`workouts.description`
  // y `objectives.name`, esta al otro lado de dos joins). PostgREST no sabe
  // expresar ese OR a traves del embed, asi que van dos consultas EN PARALELO y
  // se funden por id. Lo que NO se hace es traer primero y filtrar despues: cada
  // una lleva su predicado dentro, y el `.limit()` recorta coincidencias, no
  // candidatas.
  const pattern = `%${search}%`;
  const [byDescription, byObjective] = await Promise.all([
    baseQuery().ilike("description", pattern),
    baseQuery().ilike("workout_blocks.objectives.name", pattern),
  ]);

  if (byDescription.error) console.error("[fetchSuggestedWorkouts] q/description", byDescription.error);
  if (byObjective.error) console.error("[fetchSuggestedWorkouts] q/obj_name", byObjective.error);
  // Las dos rotas = no hay resultado que dar. Con una sola rota se devuelve lo
  // que la otra sí encontró: media respuesta es mejor que un "no hay ninguno"
  // que el coach leería como "el catálogo no lo tiene".
  if (byDescription.error && byObjective.error) return [];

  const merged = new Map<number, SuggestedWorkout>();
  for (const w of mapRows(byDescription.data ?? [])) merged.set(w.id, w);
  for (const w of mapRows(byObjective.data ?? [])) merged.set(w.id, w);
  return [...merged.values()].slice(0, limit);
}

/**
 * "Recientes" del quick-add (Fase 2 autoría directa,
 * docs/specs/autoria-directa-entrenador/diagnostico.md fricción #5): últimos
 * workouts de CATÁLOGO distintos asignados en ESTE plan
 * (`workout_assignments.created_at` desc). Solo cuenta asignaciones con
 * `workout_id` — sesiones completas y descripciones libres no tienen ficha
 * de catálogo que reabrir desde "Recientes".
 *
 * Query ACOTADA a propósito (a diferencia de `fetchSuggestedWorkouts`, que
 * trae el catálogo entero filtrado): primero trae solo `workout_id,
 * created_at` — barata, sin joins de catálogo — para deduplicar en memoria
 * (`selectRecentDistinctWorkoutIds`, lib/periodization/recent-workouts.ts), y
 * solo entonces pide la metadata completa de los `<= limit` ids resultantes.
 */
export async function fetchRecentAssignedWorkouts(args: {
  periodizationId: string;
  limit?: number;
}): Promise<SuggestedWorkout[]> {
  const limit = args.limit ?? 6;
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("workout_assignments")
    .select(
      "workout_id, created_at, microcycles!inner ( mesocycle_id, mesocycles!inner ( periodization_id ) )",
    )
    .eq("microcycles.mesocycles.periodization_id", args.periodizationId)
    .not("workout_id", "is", null)
    .order("created_at", { ascending: false })
    // Buffer generoso: varias asignaciones pueden repetir el mismo workout_id,
    // así que traemos más filas de las que hacen falta para poder deduplicar
    // y aun así llegar a `limit` distintos.
    .limit(limit * 5);

  if (error || !data) {
    if (error) console.error("[fetchRecentAssignedWorkouts]", error);
    return [];
  }

  const ids = selectRecentDistinctWorkoutIds(
    data as unknown as Array<{ workout_id: number | null; created_at: string }>,
    limit,
  );
  if (ids.length === 0) return [];

  const { data: workoutRows, error: workoutError } = await supabase
    .from("workouts")
    .select(
      `
      id, variation_index, description,
      workout_blocks!inner (
        id, target_duration_seconds, target_volume_meters, progression_rules,
        disciplines!inner ( code ),
        zones!inner ( code ),
        objectives!inner ( code, name ),
        athlete_levels!inner ( n )
      )
    `,
    )
    .in("id", ids);

  if (workoutError || !workoutRows) {
    if (workoutError) {
      console.error("[fetchRecentAssignedWorkouts] metadata", workoutError);
    }
    return [];
  }

  // `.in()` no garantiza el orden — reordenamos según `ids` (ya en orden de
  // "más reciente primero" por `selectRecentDistinctWorkoutIds`).
  const orderIndex = new Map(ids.map((id, i) => [id, i]));
  return (workoutRows as unknown as WorkoutBlockJoinRow[])
    .map(mapWorkoutBlockJoinRow)
    .filter((r): r is SuggestedWorkout => r !== null)
    .sort((a, b) => (orderIndex.get(a.id) ?? 0) - (orderIndex.get(b.id) ?? 0));
}

export interface UserSessionSummary {
  id: string;
  name: string;
  notes: string | null;
  total_duration_estimate_s: number | null;
  discipline_code: string;
  discipline_name: string;
  segments_count: number;
}

/**
 * Lists sessions owned by the current user (kind = 'session'), for assignment.
 *
 * Split into 2 queries to avoid statement timeout:
 *   Q1 — session metadata + discipline (no segment join).
 *        Passes owner_user_id explicitly so the planner uses the
 *        workout_sessions_owner_idx and skips the expensive
 *        workout_sessions_athlete_read RLS correlated subquery (57014 fix).
 *   Q2 — segment counts per session_id
 */
export async function fetchUserSessions(): Promise<UserSessionSummary[]> {
  const supabase = await createClient();

  // Q1 — session metadata only (no nested relation that could blow up).
  // Explicitly filter by owner_user_id so the planner uses workout_sessions_owner_idx
  // and avoids evaluating the workout_sessions_athlete_read RLS policy's 5-table
  // correlated subquery on every scanned row (root cause of the 57014 timeout).
  interface SessionRow {
    id: string;
    name: string;
    notes: string | null;
    total_duration_estimate_s: number | null;
    disciplines: { code: string; name: string } | null;
  }
  const { data: { user } } = await supabase.auth.getUser();
  const { data: sessions, error: sessionsError } = await supabase
    .from("workout_sessions")
    .select(
      "id, name, notes, total_duration_estimate_s, disciplines ( code, name )",
    )
    .eq("kind", "session")
    .eq("owner_user_id", user?.id ?? "")
    .order("created_at", { ascending: false })
    .limit(100);

  if (sessionsError || !sessions) {
    if (sessionsError) console.error("[fetchUserSessions]", sessionsError);
    return [];
  }

  const sessionIds = (sessions as unknown as SessionRow[]).map((s) => s.id);
  if (sessionIds.length === 0) return [];

  // Q2 — segment counts per session (lightweight: only session_id column)
  const { data: segments, error: segmentsError } = await supabase
    .from("session_segments")
    .select("session_id")
    .in("session_id", sessionIds);

  if (segmentsError) {
    console.error("[fetchUserSessions] segments", segmentsError);
    // Non-fatal — return sessions with 0 count rather than failing
  }

  const countMap = new Map<string, number>();
  for (const seg of segments ?? []) {
    const s = seg as { session_id: string };
    countMap.set(s.session_id, (countMap.get(s.session_id) ?? 0) + 1);
  }

  return (sessions as unknown as SessionRow[]).map<UserSessionSummary>((r) => ({
    id: r.id,
    name: r.name,
    notes: r.notes,
    total_duration_estimate_s: r.total_duration_estimate_s,
    discipline_code: r.disciplines?.code ?? "",
    discipline_name: r.disciplines?.name ?? "",
    segments_count: countMap.get(r.id) ?? 0,
  }));
}

/* -------------------------------------------------------------------------- */
/* AI Proposals                                                                */
/* -------------------------------------------------------------------------- */

export interface PeriodizationProposal {
  id: string;
  scheduled_date: string;
  scheduled_time: string | null;
  rationale: string | null;
  status: string;
  batch_id: string | null;
  microcycle_id: string;
  workout_id: number | null;
  proposed_workout_structure: unknown | null;
  proposed_workout_meta: unknown | null;
  created_at: string;
  /** Hydrated when workout_id is set */
  workout?: { id: number; description: string | null } | null;
}

interface RawProposal {
  id: string;
  scheduled_date: string;
  scheduled_time: string | null;
  rationale: string | null;
  status: string;
  batch_id: string | null;
  microcycle_id: string;
  workout_id: number | null;
  proposed_workout_structure: unknown | null;
  proposed_workout_meta: unknown | null;
  created_at: string;
}

/**
 * Returns all pending AI workout proposals for a given periodization,
 * sorted by scheduled_date ascending.
 *
 * Strategy:
 *   Q1 — proposals with status='pending' whose microcycle_id belongs to this
 *        periodization (one flat query using .in() on microcycle_id).
 *   Q2 — if any proposal has workout_id set, hydrate workout description.
 */
export const fetchPendingProposalsByPeriodization = cache(
  async function fetchPendingProposalsByPeriodization(
    periodizationId: string,
  ): Promise<PeriodizationProposal[]> {
    const supabase = await createClient();

    // Q1a — get mesocycle IDs for this periodization (simple, indexed lookup)
    const { data: mesoData, error: msError } = await supabase
      .from("mesocycles")
      .select("id")
      .eq("periodization_id", periodizationId);

    if (msError) {
      console.error("[fetchPendingProposalsByPeriodization] mesocycles", msError);
      return [];
    }
    const mesoIds = (mesoData ?? []).map((m) => m.id);
    if (mesoIds.length === 0) return [];

    // Q1b — get microcycle IDs for those mesocycles
    const { data: microcycleData, error: mcError } = await supabase
      .from("microcycles")
      .select("id")
      .in("mesocycle_id", mesoIds);

    if (mcError) {
      console.error("[fetchPendingProposalsByPeriodization] microcycles", mcError);
      return [];
    }

    const microcycleIds = (microcycleData ?? []).map((m) => m.id);
    if (microcycleIds.length === 0) return [];

    // Q1 — fetch pending proposals for these microcycles
    const { data: proposalsData, error: propError } = await supabase
      .from("ai_workout_proposals")
      .select(
        "id, scheduled_date, scheduled_time, rationale, status, batch_id, microcycle_id, workout_id, proposed_workout_structure, proposed_workout_meta, created_at",
      )
      .eq("status", "pending")
      .in("microcycle_id", microcycleIds)
      .order("scheduled_date", { ascending: true });

    if (propError) {
      console.error("[fetchPendingProposalsByPeriodization] proposals", propError);
      return [];
    }

    const proposals = (proposalsData ?? []) as unknown as RawProposal[];
    if (proposals.length === 0) return [];

    // Q2 — hydrate workout info for proposals that have workout_id
    const workoutIds = [
      ...new Set(
        proposals
          .map((p) => p.workout_id)
          .filter((id): id is number => id != null),
      ),
    ];

    const workoutMap = new Map<number, { id: number; description: string | null }>();
    if (workoutIds.length > 0) {
      const { data: workoutsData, error: wError } = await supabase
        .from("workouts")
        .select("id, description")
        .in("id", workoutIds);

      if (wError) {
        console.error("[fetchPendingProposalsByPeriodization] workouts", wError);
        // Non-fatal — continue without hydrated descriptions
      }
      for (const w of workoutsData ?? []) {
        const wr = w as { id: number; description: string | null };
        workoutMap.set(wr.id, wr);
      }
    }

    return proposals.map<PeriodizationProposal>((p) => ({
      id: p.id,
      scheduled_date: p.scheduled_date,
      scheduled_time: p.scheduled_time,
      rationale: p.rationale,
      status: p.status,
      batch_id: p.batch_id,
      microcycle_id: p.microcycle_id,
      workout_id: p.workout_id,
      proposed_workout_structure: p.proposed_workout_structure,
      proposed_workout_meta: p.proposed_workout_meta,
      created_at: p.created_at,
      workout: p.workout_id != null ? (workoutMap.get(p.workout_id) ?? null) : null,
    }));
  },
);

/* -------------------------------------------------------------------------- */
/* getCurrentPhase                                                             */
/* -------------------------------------------------------------------------- */

/** Returns the current phase for a periodization (or next upcoming). */
export function getCurrentPhase(
  periodization: PeriodizationDetail,
): MesocycleRow | null {
  const today = todayIso();
  return (
    periodization.mesocycles.find(
      (m) => today >= m.start_date && today <= m.end_date,
    ) ??
    [...periodization.mesocycles]
      .filter((m) => m.start_date >= today)
      .sort((a, b) => a.start_date.localeCompare(b.start_date))[0] ??
    null
  );
}

/* -------------------------------------------------------------------------- */
/* fetchPeriodizationsByAthleteId — for the assign-sheet cascade selector     */
/* -------------------------------------------------------------------------- */

export interface MicrocycleOption {
  id: string;
  week_start: string; // ISO date "YYYY-MM-DD"
}

export interface MesocycleOption {
  id: string;
  phase_name: string;
  start_date: string;
  end_date: string;
  microcycles: MicrocycleOption[];
}

export interface PeriodizationOption {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  mesocycles: MesocycleOption[];
}

interface RawPeriodForSelector {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  mesocycles: Array<{
    id: string;
    phase_id: number;
    start_date: string;
    end_date: string;
    order_index: number;
    microcycles: Array<{
      id: string;
      week_start: string;
    }>;
  }>;
}

/**
 * Fetches periodizations for an athlete, with nested mesocycles + microcycles.
 * Intended for the cascading selector in AssignSheet (client calls via server action).
 * Returns a lightweight shape: just the IDs, names and dates needed for the UI.
 */
export async function fetchPeriodizationsByAthleteId(
  athleteId: string,
): Promise<PeriodizationOption[]> {
  const supabase = await createClient();
  const phases = await fetchTrainingPhases();
  const phaseById = new Map(phases.map((p) => [p.id, p] as const));

  const { data, error } = await supabase
    .from("periodizations")
    .select(
      `
      id, name, start_date, end_date,
      mesocycles (
        id, phase_id, start_date, end_date, order_index,
        microcycles ( id, week_start )
      )
    `,
    )
    .eq("athlete_id", athleteId)
    .order("start_date", { ascending: false })
    .limit(20);

  if (error || !data) {
    if (error) console.error("[fetchPeriodizationsByAthleteId]", error);
    return [];
  }

  return (data as unknown as RawPeriodForSelector[]).map((p) => ({
    id: p.id,
    name: p.name,
    start_date: p.start_date,
    end_date: p.end_date,
    mesocycles: [...(p.mesocycles ?? [])]
      .sort((a, b) => a.order_index - b.order_index)
      .map((m) => ({
        id: m.id,
        phase_name: phaseById.get(m.phase_id)?.name ?? "Fase",
        start_date: m.start_date,
        end_date: m.end_date,
        microcycles: [...(m.microcycles ?? [])]
          .sort((a, b) => a.week_start.localeCompare(b.week_start))
          .map((mc) => ({
            id: mc.id,
            week_start: mc.week_start,
          })),
      })),
  }));
}
