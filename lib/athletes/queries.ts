/**
 * Consultas de atletas del lado del coach: listado con filtros, ficha por id,
 * nombre, disciplinas, niveles y umbrales por nivel. La carga del roster con
 * métricas vive aparte, en `lib/athletes/roster-queries.ts`.
 *
 * Lo llaman `app/(app)/athletes/page.tsx`, `app/(app)/athletes/[id]/page.tsx` y
 * `app/(app)/athletes/[id]/layout.tsx`.
 */
import "server-only";

import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { throwOnQueryError } from "@/lib/athletes/query-errors";
import { getAthletePhotoUrl } from "@/lib/athletes/photo";
import { isMissingColumnError } from "@/lib/athletes/test-visibility";
import { availableDaysOrAssumed } from "@/lib/periodization/discipline-volume";

/**
 * Un error de verdad (timeout 57014, conexión…) en una query ANCLA de este
 * módulo se PROPAGA como excepción — nunca se convierte en `null`/`[]`. `null`
 * (una fila) y `[]` (una lista) quedan reservados EXCLUSIVAMENTE para "de
 * verdad no hay nada" (id inexistente, RLS, o cero resultados confirmados).
 *
 * Mismo patrón que `throwOnQueryError` en `lib/periodization/queries.ts`
 * (bugfix/periodizacion-404-fetchperiodizationbyid-q1): antes de esto,
 * `fetchAthleteById` devolvía `null` ante CUALQUIER error, y sus dos páginas
 * (`/athletes/[id]`, `/athletes/[id]/analysis`) hacen `if (!athlete)
 * notFound()` — un timeout producía "Página no encontrada" para un atleta
 * real, del coach, con RLS correcta. Igual de grave: `fetchAthletesList`
 * devolvía `{rows: [], totalActive: 0, ...}` ante un error, indistinguible de
 * "no tienes atletas" para un coach que sí los tiene. Ver
 * audit/errores-tragados-como-vacio (engram, proyecto entrenos-online).
 *
 * La función vive ahora en `lib/athletes/query-errors.ts`, compartida con
 * `lib/athletes/roster-queries.ts` (que tenía una copia literal). Allí está
 * documentado por qué un error podía llegar con el mensaje VACÍO y qué dice
 * el mensaje en ese caso.
 */

export interface AthleteRow {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  birthdate: string | null;
  notes: string | null;
  is_active: boolean;
  created_at: string;
  levels: Record<string, number>; // discipline_code → level n
  /**
   * Días entrenables YA RESUELTOS: los declarados, o los ASUMIDOS (los 7)
   * si el atleta no los ha declarado (`athletes.available_days` es NULL
   * desde la migración 20260815140000). Nunca null aquí — este es un VM
   * de pantalla y la UI necesita algo que pintar. Quien tiene que
   * distinguir «declarado» de «asumido» es el MOTOR, que lee la columna
   * cruda y emite `dias_asumidos` (plan-warnings.ts).
   */
  available_days: number[];
  weekly_hours_target: number | null;
  constraints_notes: string | null;
  photo_path: string | null;
  photo_url: string | null;
}

export interface DisciplineLite {
  id: number;
  code: string;
  name: string;
  order_index: number;
}

export interface LevelThresholdRow {
  discipline_id: number;
  level_id: number;
  z4_pace_seconds: number | null;
  z6_pace_seconds: number | null;
  z4_cycling_decimal: number | null;
  z6_cycling_decimal: number | null;
}

interface AthleteRawLevel {
  discipline_id: number;
  level_id: number;
}

interface RawAthleteWithLevels {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  birthdate: string | null;
  notes: string | null;
  coach_notes: string | null;
  is_active: boolean;
  created_at: string;
  available_days: number[] | null;
  weekly_hours_target: number | null;
  constraints_notes: string | null;
  current_fitness_level: string | null;
  recovery_cycle_weeks: number | null;
  min_weekly_hours: number | null;
  max_weekly_hours: number | null;
  modality: string | null;
  includes_gym: boolean | null;
  photo_path: string | null;
  // Fase 1 copiloto de individualizacion — vector rico del atleta.
  years_training: number | null;
  body_weight_kg: number | null;
  performance_limiter_swim: string | null;
  performance_limiter_bike: string | null;
  performance_limiter_run: string | null;
  gender: string | null;
  menstrual_cycle_tracking: boolean | null;
  intervals_icu_athlete_id: string | null;
  athlete_discipline_levels: AthleteRawLevel[] | null;
}

export interface AthletesListFilters {
  q: string;
  onlyActive: boolean;
  /**
   * false (por defecto) = oculta los atletas `is_test` (los escenarios de la
   * batería de evaluación). Ver `lib/athletes/test-visibility.ts`.
   */
  includeTest?: boolean;
}

export interface AthletesListResult {
  rows: AthleteRow[];
  totalActive: number;
  totalAll: number;
  /**
   * Cuántos atletas `is_test` hay bajo el mismo filtro `onlyActive` — alimenta
   * la etiqueta del interruptor «Mostrar atletas de prueba (N)». 0 cuando la
   * columna aún no existe (pre-deploy) o cuando ya se están mostrando.
   */
  totalTest: number;
}

export const fetchDisciplines = cache(
  async function fetchDisciplines(): Promise<DisciplineLite[]> {
    const supabase = await createClient();
    const { data, error, status } = await supabase
      .from("disciplines")
      .select("id, code, name, order_index")
      .order("order_index", { ascending: true });
    // `disciplines` es un catálogo de referencia: si la lectura va bien SIEMPRE
    // trae filas. Un `[]` aquí vacía a la vez las cinco regiones de la ficha
    // (niveles fisiológicos, editor de niveles, zonas, experiencia) y el atleta
    // parece «sin configurar». Es una query ANCLA: el error se propaga.
    throwOnQueryError("fetchDisciplines", error, {
      tabla: "disciplines",
      status,
    });
    return (data ?? []) as DisciplineLite[];
  },
);

/**
 * Map of `athlete_levels.id` → `n`. The `id` is the FK used in
 * `athlete_discipline_levels.level_id` (NOT the visible 1..10 number).
 * Memoizado con React.cache: Map no es serializable para 'use cache'.
 */
export const fetchLevelIdToN = cache(
  async function fetchLevelIdToN(): Promise<Map<number, number>> {
    const supabase = await createClient();
    const { data, error, status } = await supabase
      .from("athlete_levels")
      .select("id, n");
    // Un mapa vacío pinta «—» en el nivel de TODOS los atletas (listado y
    // ficha): todos parecerían recién creados y sin clasificar. Y al estar
    // memoizado con `cache()`, un solo fallo envenena el request entero.
    throwOnQueryError("fetchLevelIdToN", error, {
      tabla: "athlete_levels",
      status,
    });
    const map = new Map<number, number>();
    if (!data) return map;
    for (const r of data) {
      map.set(r.id, r.n);
    }
    return map;
  },
);

type AthletesListQueryClient = Awaited<ReturnType<typeof createClient>>;

/**
 * Construye la consulta del listado. Extraída para poder REPETIRLA sin el
 * filtro `is_test` cuando la columna todavía no existe (base pre-deploy,
 * `isMissingColumnError`) — el listado degrada a "sin ocultar nada" en vez de
 * quedarse en blanco.
 */
function buildAthletesListQuery(
  supabase: AthletesListQueryClient,
  filters: AthletesListFilters,
  hideTest: boolean,
) {
  // RLS scopes results to current coach automatically.
  let query = supabase
    .from("athletes")
    .select(
      `
      id, first_name, last_name, email, birthdate, notes,
      is_active, created_at,
      available_days, weekly_hours_target, constraints_notes,
      photo_path,
      athlete_discipline_levels (discipline_id, level_id)
    `,
    )
    .order("created_at", { ascending: false });

  if (hideTest) {
    query = query.eq("is_test", false);
  }

  if (filters.onlyActive) {
    query = query.eq("is_active", true);
  }

  if (filters.q.trim().length > 0) {
    const term = filters.q.trim().replace(/[%_]/gu, "\\$&");
    const pattern = `%${term}%`;
    query = query.or(
      `first_name.ilike.${pattern},last_name.ilike.${pattern},email.ilike.${pattern}`,
    );
  }

  return query;
}

/**
 * Cuenta atletas del coach (RLS) aplicando el mismo criterio de visibilidad que
 * el listado, para que la cabecera no anuncie 14 atletas cuando se ven 1.
 * `testOnly` invierte el filtro (cuántos hay ocultos). Defensiva: sin columna
 * `is_test`, "de prueba" son 0 y el resto se cuenta sin filtrar.
 *
 * Un error GENUINO (no columna ausente) se PROPAGA: este total decide si
 * `/athletes` pinta la tabla o el empty state (`totalAll > 0 ? <tabla> :
 * ...`), así que "0" tiene que ser un cero CONFIRMADO — nunca el resultado de
 * un timeout. Ver `throwOnQueryError` arriba.
 */
async function countAthletes(
  supabase: AthletesListQueryClient,
  opts: { onlyActive: boolean; hideTest: boolean; testOnly?: boolean },
): Promise<number> {
  const base = () => {
    let q = supabase.from("athletes").select("id", { count: "exact", head: true });
    if (opts.onlyActive) q = q.eq("is_active", true);
    return q;
  };

  let query = base();
  if (opts.testOnly) query = query.eq("is_test", true);
  else if (opts.hideTest) query = query.eq("is_test", false);

  let { count, error, status } = await query;

  if (error && isMissingColumnError(error)) {
    if (opts.testOnly) return 0;
    ({ count, error, status } = await base());
  }

  throwOnQueryError("fetchAthletesList count", error, {
    tabla: "athletes",
    status,
  });
  return count ?? 0;
}

/**
 * El listado de `/athletes`. La lista de filas ES el contenido de la página
 * (no una decoración sobre algo más grande) — un error genuino aquí se
 * PROPAGA (`throwOnQueryError`) para que la page caiga en
 * `app/(app)/error.tsx` con un mensaje honesto y "Reintentar", en vez de
 * devolver `{rows: [], totalActive: 0, ...}` y dejar que la page pinte el
 * empty state "Sin atletas todavía. Crea el primero" — que MIENTE para un
 * coach que sí tiene atletas y solo tuvo un timeout. Ver
 * audit/errores-tragados-como-vacio (engram, proyecto entrenos-online).
 */
export async function fetchAthletesList(
  filters: AthletesListFilters,
): Promise<AthletesListResult> {
  const supabase = await createClient();
  const hideTest = !(filters.includeTest ?? false);

  const [primary, levelMap, disciplineMap] = await Promise.all([
    buildAthletesListQuery(supabase, filters, hideTest),
    fetchLevelIdToN(),
    fetchDisciplinesById(),
  ]);

  let { data: rows, error, status } = primary;

  if (error && isMissingColumnError(error)) {
    console.warn(
      "[fetchAthletesList] columna athletes.is_test no existe todavía (migración sin aplicar) — sirviendo el listado sin filtrar",
    );
    ({ data: rows, error, status } = await buildAthletesListQuery(
      supabase,
      filters,
      false,
    ));
  }

  throwOnQueryError("fetchAthletesList", error, { tabla: "athletes", status });
  const safeRows = rows ?? [];

  const list: AthleteRow[] = await Promise.all(
    (safeRows as RawAthleteWithLevels[]).map(async (r) => {
      const levels: Record<string, number> = {};
      for (const lvl of r.athlete_discipline_levels ?? []) {
        const discCode = disciplineMap.get(lvl.discipline_id);
        const n = levelMap.get(lvl.level_id);
        if (discCode && n != null) {
          levels[discCode] = n;
        }
      }
      const photo_url = await getAthletePhotoUrl(r.photo_path);
      return {
        id: r.id,
        first_name: r.first_name,
        last_name: r.last_name,
        email: r.email,
        birthdate: r.birthdate,
        notes: r.notes,
        is_active: r.is_active,
        created_at: r.created_at,
        levels,
        available_days: availableDaysOrAssumed(r.available_days),
        weekly_hours_target: r.weekly_hours_target,
        constraints_notes: r.constraints_notes,
        photo_path: r.photo_path,
        photo_url,
      };
    }),
  );

  // Totals are over the coach's athletes (RLS-scoped). We need active vs all
  // regardless of the q filter to keep the header counter stable — pero SÍ
  // respetan la visibilidad de los de prueba, o la cabecera mentiría.
  const [activeCount, allCount, testCount] = await Promise.all([
    countAthletes(supabase, { onlyActive: true, hideTest }),
    countAthletes(supabase, { onlyActive: false, hideTest }),
    countAthletes(supabase, {
      onlyActive: filters.onlyActive,
      hideTest,
      testOnly: true,
    }),
  ]);

  return {
    rows: list,
    totalActive: activeCount,
    totalAll: allCount,
    totalTest: testCount,
  };
}

async function fetchDisciplinesById(): Promise<Map<number, string>> {
  const list = await fetchDisciplines();
  const map = new Map<number, string>();
  for (const d of list) {
    map.set(d.id, d.code);
  }
  return map;
}

/**
 * Nombre del atleta (un SELECT de first_name/last_name) — para resolver la
 * migaja de pan del segmento `[id]` desde
 * `app/(app)/athletes/[id]/layout.tsx` SIN pagar el coste de
 * `fetchAthleteById` (niveles, umbrales, ficha deportiva...). Mismo patrón
 * que `fetchPeriodizationName` en `lib/periodization/queries.ts`: el layout
 * corre para TODA la subruta (`/athletes/[id]`, `/analysis`, futuras rutas
 * hijas) y sobrevive a que la page hija haga `notFound()` o falle.
 *
 * Si el atleta no existe o no es visible para este coach (RLS), devuelve
 * `null` — el layout no registra ninguna etiqueta y la migaja cae al
 * fallback `OPAQUE_ID` de `components/layout/breadcrumbs.tsx`.
 */
export const fetchAthleteName = cache(
  async function fetchAthleteName(
    id: string,
  ): Promise<{ id: string; first_name: string; last_name: string } | null> {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("athletes")
      .select("id, first_name, last_name")
      .eq("id", id)
      .maybeSingle();
    if (error) {
      console.error("[fetchAthleteName]", error);
      return null;
    }
    return data;
  },
);

export interface AthleteDetail {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  birthdate: string | null;
  notes: string | null;
  coach_notes: string | null;
  is_active: boolean;
  created_at: string;
  /** discipline_code → level n */
  levels: Record<string, number>;
  /**
   * Días entrenables YA RESUELTOS: los declarados, o los ASUMIDOS (los 7)
   * si el atleta no los ha declarado (`athletes.available_days` es NULL
   * desde la migración 20260815140000). Nunca null aquí — este es un VM
   * de pantalla y la UI necesita algo que pintar. Quien tiene que
   * distinguir «declarado» de «asumido» es el MOTOR, que lee la columna
   * cruda y emite `dias_asumidos` (plan-warnings.ts).
   */
  available_days: number[];
  weekly_hours_target: number | null;
  constraints_notes: string | null;
  photo_path: string | null;
  photo_url: string | null;
  // ATP — curva de volumen y recuperación (TrainingPeaks).
  current_fitness_level: string | null;
  recovery_cycle_weeks: number | null;
  min_weekly_hours: number | null;
  max_weekly_hours: number | null;
  // MM — modalidad + entrenamiento de fuerza.
  modality: string | null;
  includes_gym: boolean;
  // Fase 1 copiloto de individualizacion — vector rico del atleta.
  years_training: number | null;
  body_weight_kg: number | null;
  performance_limiter_swim: string | null;
  performance_limiter_bike: string | null;
  performance_limiter_run: string | null;
  gender: string | null;
  menstrual_cycle_tracking: boolean;
  /** Id en intervals.icu — para publicarle la semana en su reloj. */
  intervals_icu_athlete_id: string | null;
}

/**
 * Query ANCLA de `/athletes/[id]` y `/athletes/[id]/analysis`: las dos pages
 * hacen `if (!athlete) notFound()`. Un error genuino (57014, conexión…) se
 * PROPAGA como excepción — nunca se convierte en `null` — para que
 * `app/(app)/error.tsx` lo recoja con un mensaje honesto y "Reintentar" en
 * vez de un 404 engañoso para un atleta real, del coach, con RLS correcta.
 * `null` queda reservado a "de verdad no hay fila" (`.maybeSingle()` sin
 * error = id inexistente o atleta oculto por RLS). Calco de
 * `throwOnQueryError`/Q1 en `lib/periodization/queries.ts`
 * (bugfix/periodizacion-404-fetchperiodizationbyid-q1). Ver
 * audit/errores-tragados-como-vacio (engram, proyecto entrenos-online).
 */
export async function fetchAthleteById(
  id: string,
): Promise<AthleteDetail | null> {
  const supabase = await createClient();
  const [{ data, error, status }, levelMap, disciplineMap] = await Promise.all([
    supabase
      .from("athletes")
      .select(
        `
        id, first_name, last_name, email, birthdate, notes, coach_notes,
        is_active, created_at,
        available_days, weekly_hours_target, constraints_notes,
        current_fitness_level, recovery_cycle_weeks,
        min_weekly_hours, max_weekly_hours,
        modality, includes_gym,
        years_training, body_weight_kg,
        performance_limiter_swim, performance_limiter_bike, performance_limiter_run,
        gender, menstrual_cycle_tracking,
        intervals_icu_athlete_id,
        photo_path,
        athlete_discipline_levels (discipline_id, level_id)
      `,
      )
      .eq("id", id)
      .maybeSingle(),
    fetchLevelIdToN(),
    fetchDisciplinesById(),
  ]);

  throwOnQueryError("fetchAthleteById", error, { tabla: "athletes", status });
  if (!data) return null;

  const row = data as RawAthleteWithLevels;
  const levels: Record<string, number> = {};
  for (const lvl of row.athlete_discipline_levels ?? []) {
    const discCode = disciplineMap.get(lvl.discipline_id);
    const n = levelMap.get(lvl.level_id);
    if (discCode && n != null) {
      levels[discCode] = n;
    }
  }

  const photo_url = await getAthletePhotoUrl(row.photo_path);

  return {
    id: row.id,
    first_name: row.first_name,
    last_name: row.last_name,
    email: row.email,
    birthdate: row.birthdate,
    notes: row.notes,
    coach_notes: row.coach_notes,
    is_active: row.is_active,
    created_at: row.created_at,
    levels,
    available_days: availableDaysOrAssumed(row.available_days),
    weekly_hours_target: row.weekly_hours_target,
    constraints_notes: row.constraints_notes,
    photo_path: row.photo_path,
    photo_url,
    current_fitness_level: row.current_fitness_level,
    recovery_cycle_weeks: row.recovery_cycle_weeks,
    min_weekly_hours: row.min_weekly_hours,
    max_weekly_hours: row.max_weekly_hours,
    modality: row.modality,
    includes_gym: row.includes_gym ?? false,
    years_training: row.years_training,
    body_weight_kg: row.body_weight_kg,
    performance_limiter_swim: row.performance_limiter_swim,
    performance_limiter_bike: row.performance_limiter_bike,
    performance_limiter_run: row.performance_limiter_run,
    gender: row.gender,
    menstrual_cycle_tracking: row.menstrual_cycle_tracking ?? false,
    intervals_icu_athlete_id: row.intervals_icu_athlete_id ?? null,
  };
}

export async function fetchLevelThresholds(): Promise<LevelThresholdRow[]> {
  const supabase = await createClient();
  const { data, error, status } = await supabase
    .from("level_thresholds")
    .select(
      "discipline_id, level_id, z4_pace_seconds, z6_pace_seconds, z4_cycling_decimal, z6_cycling_decimal",
    );
  // Igual que `disciplines`: catálogo de referencia. Con `[]` la tabla de
  // niveles fisiológicos pinta «—» en Z4 y Z6 como si no estuvieran definidos.
  throwOnQueryError("fetchLevelThresholds", error, {
    tabla: "level_thresholds",
    status,
  });
  return (data ?? []) as LevelThresholdRow[];
}

export function computeAgeYears(birthdate: string | null): number | null {
  if (!birthdate) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthdate);
  if (!m) return null;
  const y = Number.parseInt(m[1], 10);
  const mo = Number.parseInt(m[2], 10);
  const d = Number.parseInt(m[3], 10);
  if (!Number.isFinite(y) || !Number.isFinite(mo) || !Number.isFinite(d)) {
    return null;
  }
  const today = new Date();
  let age = today.getFullYear() - y;
  const mDelta = today.getMonth() + 1 - mo;
  if (mDelta < 0 || (mDelta === 0 && today.getDate() < d)) {
    age -= 1;
  }
  return age >= 0 && age < 150 ? age : null;
}
