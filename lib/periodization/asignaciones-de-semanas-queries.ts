/**
 * asignaciones-de-semanas-queries.ts — Lee las SEMANAS de unos bloques
 * (`microcycles`) con sus ASIGNACIONES ya resueltas (`AssignmentRow`: la
 * sesión o el entreno del catálogo con su bloque y sus segmentos, las piezas
 * de calentamiento / vuelta a la calma, los ítems de fuerza y la autoría).
 *
 * Es la ÚNICA lectura de las asignaciones de un plan para pintarlas: no sabe
 * de quién es el plan (atleta, grupo, plantilla) ni de qué pantalla lo pide.
 * Las consultas son planas por columna indexada (Q1c semanas, Q2 asignaciones,
 * Q2b ítems de fuerza, Q3a entrenos, Q3b sesiones) por el mismo motivo que
 * explica `fetchPeriodizationById`: un embed anidado de tres niveles tumba la
 * RLS con el `statement_timeout` de 8 s.
 *
 * Fallo de lectura: las semanas (Q1c) PROPAGAN el error —un plan cuyas semanas
 * no se pudieron leer no es un plan vacío—; las secundarias (Q2/Q3a/Q3b)
 * degradan con gracia pero se COLECCIONAN en `dataIssues`, para que la
 * pantalla diga «no se pudo leer» en vez de pintar «cero entrenos».
 *
 * Lo llaman `fetchPeriodizationById` (queries.ts: el detalle del plan) y
 * `leerSemanasDelAtleta` (mapa-temporada/semanas-del-atleta-queries.ts: las
 * semanas del mes abierto debajo del mapa de temporada, juntas). Lo prueba
 * `queries.test.ts`.
 */
import "server-only";

import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";

import { leerTodas } from "@/lib/actividades/leer";
import { createClient } from "@/lib/supabase/server";
import { isMissingColumnError, isMissingRelationError } from "@/lib/errores-de-esquema";
import { esFilaDelEntrenador } from "./semanas-del-entrenador";
import { leerMarcoEditado } from "@/lib/workouts/marco-editado";
import { COLUMNA_MARCO_EDITADO, faltaElMarcoEditado } from "@/lib/workouts/marco-editado-queries";
import { anotarSinOpcional, COLUMNA_OPCIONAL, faltaLaColumnaOpcional, sinOpcional } from "./sesion-opcional";
import type {
  AssignmentRow,
  GeneratedStatus,
  MicrocycleRow,
  PeriodizationDataIssue,
  SegmentKindCode,
  SessionSegmentSummary,
  SessionSummary,
  StrengthAssignmentItem,
  WorkoutSummary,
} from "./queries";

/**
 * Cuántos ids van en cada `.in()`: una URL con cientos de uuids se pasa de
 * largo (el mismo tope que `lib/actividades/leer.ts` para las asignaciones).
 */
export const IDS_POR_LOTE = 100;

/** Los ids en lotes de `IDS_POR_LOTE`. */
function enLotes<T>(ids: readonly T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < ids.length; i += IDS_POR_LOTE) out.push(ids.slice(i, i + IDS_POR_LOTE));
  return out;
}

/** Una sesión (la asignada o una pieza) con sus segmentos: las tres salen de la MISMA forma. */
const SELECT_SESION_CON_SEGMENTOS = `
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
          `;

/** Una semana con sus asignaciones y el bloque (`mesocycles.id`) al que pertenece. */
export interface SemanaConAsignaciones extends MicrocycleRow {
  mesocycle_id: string;
}

export interface AsignacionesDeSemanas {
  /** Todas las semanas de los bloques, por fecha. */
  semanas: SemanaConAsignaciones[];
  /** Consultas secundarias que fallaron (Q2/Q3a/Q3b): lo leído puede estar incompleto. */
  dataIssues: PeriodizationDataIssue[];
}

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
  /** `numeric` en BD (migración 20261023142638). */
  planned_distance_m: number | string | null;
  /** Ausente (no `undefined` explícito en el objeto — la key falta del todo)
   * cuando la consulta usó ASSIGNMENTS_SELECT_BASE (fallback sin la columna). */
  generated_status?: GeneratedStatus | null;
  /** Ausentes con el SELECT de respaldo (mismo caso que `generated_status`). */
  is_manual_override?: boolean | null;
  actual_tss?: number | string | null;
  completed_by?: string | null;
  /** Ausente sin la migración 20261017200000 (`marco_editado`). */
  marco_editado?: unknown;
  /** Ausente sin la migración 20261220150000 (`opcional`, decisión 15). */
  opcional?: boolean | null;
}

/**
 * Fila cruda de `strength_session_items` con su ejercicio del catálogo embebido
 * (relación to-one `exercise_id → strength_exercises`). El embed es seguro: es
 * una FK simple, no una relación de muchos, así que no dispara los problemas de
 * tipado que motivan la query aparte en el resto del módulo.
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
  notes: string | null;
  target_tss: number | null;
  microcycle_type: string | null;
}

interface RawWorkoutFull {
  id: number;
  description: string;
  variation_index: number;
  structure: unknown | null;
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
    /** Solo lo selecciona la query 3a. */
    is_whole_workout?: boolean | null;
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

function mapWorkoutSummary(w: RawWorkoutFull | null): WorkoutSummary | null {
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
          is_whole_workout: w.workout_blocks.is_whole_workout ?? null,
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

/**
 * Un error de Postgres/PostgREST en la lectura de las semanas NO es lo mismo
 * que «el plan no tiene semanas»: se PROPAGA como excepción (las pantallas la
 * dejan subir al `error.tsx` más cercano, con reintento) en vez de pintar un
 * plan vacío. Ver bugfix/periodizacion-404-fetchperiodizationbyid-q1 (engram,
 * proyecto entrenos-online).
 */
function throwOnQueryError(
  context: string,
  planId: string,
  error: Pick<PostgrestError, "code" | "message"> | null,
): void {
  if (!error) return;
  console.error(`[fetchAsignacionesDeSemanas] ${context}`, error);
  throw new Error(
    `[fetchAsignacionesDeSemanas] ${context} (periodización ${planId}): ${error.message} (código ${error.code ?? "?"})`,
  );
}

/**
 * Las semanas de los bloques `mesocycleIds` (del plan `planId`, que solo sirve
 * para decir de qué plan hablan los errores) con sus asignaciones resueltas.
 * Con `soloSemanas`, solo esas semanas (`microcycles.id`), sean del bloque
 * que sean: el mes abierto debajo del mapa del atleta lee SUS semanas (de una
 * vez), no el plan entero. Sin bloques ni semanas no hace ni una consulta.
 */
export async function fetchAsignacionesDeSemanas(
  planId: string,
  mesocycleIds: readonly string[],
  opts: {
    soloSemanas?: readonly string[];
    /**
     * Con qué sesión se lee. Por defecto la del usuario en cookies; «Mandar a
     * mi reloj» (`lib/publish/mandar-a-mi-reloj.ts`) pasa el cliente con el JWT
     * del ATLETA, para que la RLS lea solo lo suyo.
     */
    supabase?: SupabaseClient;
  } = {},
): Promise<AsignacionesDeSemanas> {
  const dataIssues: PeriodizationDataIssue[] = [];
  const soloSemanas = opts.soloSemanas ?? null;
  if (soloSemanas ? soloSemanas.length === 0 : mesocycleIds.length === 0) return { semanas: [], dataIssues };

  const supabase = opts.supabase ?? (await createClient());

  // Q1c — microcycles.in(mesocycle_id) → microcycles_meso_idx (o por id, la PK).
  const q1c = supabase.from("microcycles").select("id, mesocycle_id, week_start, notes, target_tss, microcycle_type");
  const microcyclesResult = await (soloSemanas ? q1c.in("id", [...soloSemanas]) : q1c.in("mesocycle_id", [...mesocycleIds])).order(
    "week_start",
    { ascending: true },
  );
  throwOnQueryError("query1c (microciclos)", planId, microcyclesResult.error);
  const rawMicrocycles = (microcyclesResult.data ?? []) as unknown as RawMicro[];
  const allMicrocycleIds = rawMicrocycles.map((mc) => mc.id);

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
    "id, microcycle_id, scheduled_date, scheduled_time, workout_id, session_id, custom_description, status, athlete_feedback, athlete_rpe, athlete_feeling, override_warmup_session_id, override_cooldown_session_id, planned_tss, planned_duration_s, planned_distance_m, completed_by";

  // Consultas SECUNDARIAS (Q2, Q3a, Q3b) que fallan degradan con gracia (la
  // regla 2: Q1 ya confirmó que el plan EXISTE, así que un timeout aquí no
  // debe tirar el detalle a 404) pero el fallo se COLECCIONA en vez de
  // desaparecer en un simple console.error — la interfaz lo pinta para que
  // «cero asignaciones» no se lea igual que «no se pudo leer si había
  // asignaciones». Ver `PeriodizationDetail.data_issues`.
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
    // forma real que usa el resto de la función.
    let asgData: unknown[] | null;
    let asgError: Pick<PostgrestError, "code" | "message"> | null;

    // Por lotes de semanas y PAGINADO (`leerTodas`): 40 semanas de un plan con
    // más de 25 sesiones por semana pasan de las 1.000 filas, y PostgREST corta
    // sin avisar. Orden estable (día y luego id) para que las páginas no
    // repitan ni pierdan filas.
    const leerAsignaciones = async (columnas: string) => {
      const filas: unknown[] = [];
      for (const lote of enLotes(allMicrocycleIds)) {
        const r = await leerTodas<unknown>((desde, hasta) =>
          supabase
            .from("workout_assignments")
            .select(columnas)
            .in("microcycle_id", lote)
            .order("scheduled_date", { ascending: true })
            .order("id", { ascending: true })
            .range(desde, hasta),
        );
        if (r.error) return { data: null, error: r.error as Pick<PostgrestError, "code" | "message"> };
        filas.push(...r.filas);
      }
      return { data: filas, error: null };
    };
    // La marca «Opcional» (migración 20261220150000, decisión 15): se pide
    // encima de cada intento; si falta SU columna, se anota y se lee sin ella
    // (ninguna sesión es opcional). Lo demás sigue igual.
    const leerConOpcional = async (columnas: string) => {
      if (!sinOpcional(supabase)) {
        const r = await leerAsignaciones(`${columnas}, ${COLUMNA_OPCIONAL}`);
        if (!(r.error && faltaLaColumnaOpcional(r.error))) return r;
        anotarSinOpcional(supabase);
      }
      return leerAsignaciones(columnas);
    };

    // El marco editado («Pide un entreno», migración 20261017200000): si falta
    // SU columna, se lee sin él y lo demás sigue igual.
    ({ data: asgData, error: asgError } = await leerConOpcional(
      `${ASSIGNMENTS_SELECT_BASE}, generated_status, is_manual_override, actual_tss, ${COLUMNA_MARCO_EDITADO}`,
    ));
    if (asgError && faltaElMarcoEditado(asgError) && (asgError.message ?? "").includes(COLUMNA_MARCO_EDITADO)) {
      ({ data: asgData, error: asgError } = await leerConOpcional(
        `${ASSIGNMENTS_SELECT_BASE}, generated_status, is_manual_override, actual_tss`,
      ));
    }

    if (asgError && isMissingColumnError(asgError)) {
      console.warn(
        "[fetchAsignacionesDeSemanas] columna workout_assignments.generated_status no existe todavía (migración sin aplicar) — sirviendo asignaciones sin ese campo",
      );
      hasGeneratedStatusColumn = false;
      ({ data: asgData, error: asgError } = await leerConOpcional(ASSIGNMENTS_SELECT_BASE));
    }

    if (asgError) {
      console.error("[fetchAsignacionesDeSemanas] query2 (assignments)", asgError);
      // Degrada con gracia (mismo patrón que fetchUserSessions/fetchPeriodizationFoto):
      // Q1 ya confirmó que el plan EXISTE, así que un timeout aquí NO debe tirar
      // todo el detalle a null (la página llama notFound() sobre null -> 404
      // engañoso para un timeout transitorio). Cae a un plan sin asignaciones —
      // misma forma que una periodización recién creada, que la UI ya soporta.
      // REGLA 2: el fallo se colecciona (data_issues) para que la interfaz lo
      // pinte — «cero asignaciones» no puede leerse igual que «no se pudo
      // comprobar si había asignaciones» (bug real: un plan con 214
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
    // Por LOTES de ids (una URL con cientos de uuids se pasa de largo: en
    // «1 año» o «Todo» un trozo de 40 semanas trae cientos de asignaciones) y
    // paginado, por si los ítems de un lote pasan de 1.000.
    const siData: unknown[] = [];
    let siError: Pick<PostgrestError, "code" | "message"> | null = null;
    for (const lote of enLotes(allAssignmentIds)) {
      const r = await leerTodas<unknown>((desde, hasta) =>
        supabase
          .from("strength_session_items")
          .select(
            `
            id, assignment_id, ord, exercise_id, sets, reps, duration_s, pct_1rm, rest_s, principal, note,
            strength_exercises ( code, name, pattern, regimen, note, media_url )
          `,
          )
          .in("assignment_id", lote)
          .order("assignment_id", { ascending: true })
          .order("ord", { ascending: true })
          .order("id", { ascending: true })
          .range(desde, hasta),
      );
      if (r.error) {
        siError = r.error as Pick<PostgrestError, "code" | "message">;
        break;
      }
      siData.push(...r.filas);
    }

    if (siError) {
      if (isMissingRelationError(siError)) {
        console.warn(
          "[fetchAsignacionesDeSemanas] tabla strength_session_items no desplegada todavía — sirviendo asignaciones de fuerza sin detalle (texto libre)",
        );
      } else {
        // Otro error (timeout, etc.): degrada igual, no tira el plan a 404,
        // pero SE COLECCIONA (regla 2): sin sus ítems, una sesión de fuerza
        // escrita solo con ellos deja de contar como fuerza, y eso no puede
        // leerse igual que «no había fuerza».
        console.error("[fetchAsignacionesDeSemanas] query2b (strength_items)", siError);
        dataIssues.push({ query: "strength_items", message: describeQueryError(siError) });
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

  // Por LOTES de ids (`enLotes`): en un trozo largo pueden ser cientos.
  const porLotes = async <T extends string | number>(
    ids: readonly T[],
    consulta: (lote: T[]) => PromiseLike<{ data: unknown; error: Pick<PostgrestError, "code" | "message"> | null }>,
  ): Promise<{ data: unknown[]; error: Pick<PostgrestError, "code" | "message"> | null }> => {
    const filas: unknown[] = [];
    for (const lote of enLotes(ids)) {
      const r = await consulta(lote);
      if (r.error) return { data: filas, error: r.error };
      filas.push(...((r.data ?? []) as unknown[]));
    }
    return { data: filas, error: null };
  };

  const [workoutsResult, sessionsResult] = await Promise.all([
    porLotes(workoutIds, (lote) =>
      supabase
          .from("workouts")
          .select(
            `
            id, description, variation_index, structure, source, parent_workout_id,
            workout_blocks (
              id, target_duration_seconds, target_volume_meters, progression_rules,
              default_warmup_session_id, default_cooldown_session_id, is_whole_workout,
              disciplines ( code ),
              zones ( code ),
              objectives ( code, name ),
              athlete_levels ( n )
            )
          `,
          )
          .in("id", lote),
    ),
    porLotes(sessionIds, (lote) =>
      supabase
          .from("workout_sessions")
          .select(
            SELECT_SESION_CON_SEGMENTOS,
          )
          .in("id", lote),
    ),
  ]);

  if (workoutsResult.error) {
    console.error("[fetchAsignacionesDeSemanas] query3a (workouts)", workoutsResult.error);
    // Degrada con gracia (ver nota en query2 más arriba): las asignaciones que
    // referencian estos ids quedan con workout: null (mapWorkoutSummary ya
    // maneja null) en vez de tirar el detalle entero a 404. REGLA 2: se
    // colecciona — un `workout: null` por error de lectura no puede leerse
    // igual que un `workout_id` que de verdad no resolvió a nada.
    dataIssues.push({ query: "workouts", message: describeQueryError(workoutsResult.error) });
  }
  if (sessionsResult.error) {
    console.error("[fetchAsignacionesDeSemanas] query3b (sessions)", sessionsResult.error);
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
  // Query 3c — las piezas POR DEFECTO del bloque de cada entreno directo
  // (`default_warmup_session_id` / `_cooldown_*`), con sus series: la carga
  // cuenta con ellas el marco que se copia y se publica
  // (`tssDelMarcoDeLaSesion`, carga-del-plan.ts). Solo las que no llegaron ya
  // como override. Si falla, se colecciona: sin ellas la carga no las cuenta.
  // -----------------------------------------------------------------------
  const piezasPorDefecto = [
    ...new Set(
      allAssignments
        .filter((a) => a.session_id == null && a.workout_id != null)
        .flatMap((a) => {
          const b = workoutMap.get(a.workout_id!)?.workout_blocks;
          return [b?.default_warmup_session_id, b?.default_cooldown_session_id];
        })
        .filter((x): x is string => x != null && !sessionMap.has(x)),
    ),
  ];
  if (piezasPorDefecto.length > 0) {
    const piezasResult = await porLotes(piezasPorDefecto, (lote) =>
      supabase.from("workout_sessions").select(SELECT_SESION_CON_SEGMENTOS).in("id", lote),
    );
    if (piezasResult.error) {
      console.error("[fetchAsignacionesDeSemanas] query3c (piezas del bloque)", piezasResult.error);
      dataIssues.push({ query: "piezas_del_bloque", message: describeQueryError(piezasResult.error) });
    }
    for (const s of (piezasResult.data ?? []) as unknown as RawSessionFull[]) sessionMap.set(s.id, s);
  }
  const piezaDe = (id: string | null | undefined) => mapSessionSummary(id != null ? sessionMap.get(id) ?? null : null);

  // -----------------------------------------------------------------------
  // Assemble in-memory
  // -----------------------------------------------------------------------
  const semanas: SemanaConAsignaciones[] = rawMicrocycles
    .map<SemanaConAsignaciones>((mc) => ({
      id: mc.id,
      mesocycle_id: mc.mesocycle_id,
      week_start: mc.week_start,
      notes: mc.notes,
      target_tss: mc.target_tss ?? null,
      microcycle_type: mc.microcycle_type ?? null,
      assignments: (assignmentsByMicro.get(mc.id) ?? []).map<AssignmentRow>((a) => {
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
          planned_distance_m: a.planned_distance_m == null ? null : Number(a.planned_distance_m),
          marco_editado: leerMarcoEditado(a.marco_editado),
          // «Opcional» (decisión 15): sin la columna, ausente (ninguna lo es y no se ofrece marcarla).
          ...("opcional" in a ? { opcional: a.opcional === true } : {}),
          // Obj6 completo: `null` cuando la columna existe (fila normal,
          // sin valor); `undefined` cuando la consulta de arriba tuvo que
          // caer al SELECT sin `generated_status` (columna ausente,
          // pre-deploy) — ver el contrato en AssignmentRow.generated_status.
          generated_status: hasGeneratedStatusColumn ? (a.generated_status ?? null) : undefined,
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
          completed_by: a.completed_by === "athlete" || a.completed_by === "coach" ? a.completed_by : null,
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
            a.override_warmup_session_id != null ? sessionMap.get(a.override_warmup_session_id) ?? null : null,
          ),
          override_cooldown_session: mapSessionSummary(
            a.override_cooldown_session_id != null ? sessionMap.get(a.override_cooldown_session_id) ?? null : null,
          ),
          // Las piezas POR DEFECTO de su bloque (query 3c), para la carga.
          piezas_del_bloque: rawWorkout?.workout_blocks
            ? {
                calentamiento: piezaDe(rawWorkout.workout_blocks.default_warmup_session_id),
                vuelta: piezaDe(rawWorkout.workout_blocks.default_cooldown_session_id),
              }
            : undefined,
        };
      }),
    }))
    .sort((a, b) => a.week_start.localeCompare(b.week_start));

  return { semanas, dataIssues };
}
