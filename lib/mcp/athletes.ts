/**
 * Tools de ATLETA: `list_athletes` (el roster) y `get_athlete_context` (la
 * ficha que necesita cualquiera que vaya a prescribir).
 *
 * Cada query lleva su filtro de propiedad EXPLÍCITO (`athletes.coach_id`), no
 * heredado de la RLS — ver la postura de seguridad en `lib/mcp/config.ts`. Los
 * tests de este directorio comprueban que ese filtro sigue en pie.
 *
 * Los catálogos (disciplinas, niveles) se leen aparte y se cruzan en memoria en
 * vez de con joins embebidos de PostgREST: son dos tablas diminutas y fijas, y
 * evita depender de cómo resuelve PostgREST un embed con dos FKs posibles
 * (`athlete_discipline_levels` apunta a `disciplines` y a `athlete_levels`).
 */

import { untyped, type McpSupabase } from "@/lib/mcp/client";
import {
  clampLimit,
  dbError,
  pageMeta,
  todayIso,
  type McpPage,
  type McpToolError,
} from "@/lib/mcp/contract";

/* -------------------------------------------------------------------------- */
/* Catálogos auxiliares                                                        */
/* -------------------------------------------------------------------------- */

interface Catalogs {
  disciplineCodeById: Map<number, string>;
  levelNById: Map<number, number>;
}

async function fetchCatalogs(
  supabase: McpSupabase,
): Promise<Catalogs | McpToolError> {
  const [disc, levels] = await Promise.all([
    supabase.from("disciplines").select("id, code"),
    supabase.from("athlete_levels").select("id, n"),
  ]);
  if (disc.error) return dbError(disc.error, "catálogo de disciplinas");
  if (levels.error) return dbError(levels.error, "catálogo de niveles");

  return {
    disciplineCodeById: new Map((disc.data ?? []).map((d) => [d.id, d.code])),
    levelNById: new Map((levels.data ?? []).map((l) => [l.id, l.n])),
  };
}

/** Nivel N por código de disciplina, para un conjunto de atletas. */
async function fetchLevelsByAthlete(
  supabase: McpSupabase,
  athleteIds: string[],
  catalogs: Catalogs,
): Promise<Map<string, Record<string, number>>> {
  const out = new Map<string, Record<string, number>>();
  if (athleteIds.length === 0) return out;

  const { data, error } = await supabase
    .from("athlete_discipline_levels")
    .select("athlete_id, discipline_id, level_id")
    .in("athlete_id", athleteIds);
  if (error || !data) return out;

  for (const row of data) {
    const code = catalogs.disciplineCodeById.get(row.discipline_id);
    const n = catalogs.levelNById.get(row.level_id);
    if (!code || n == null) continue;
    const bucket = out.get(row.athlete_id) ?? {};
    bucket[code] = n;
    out.set(row.athlete_id, bucket);
  }
  return out;
}

export interface GoalEventItem {
  id: string;
  nombre: string;
  fecha: string;
  prioridad: string;
  distancia: string | null;
  deporte: string | null;
  dias_restantes: number;
  ctl_objetivo: number | null;
}

function toGoalEvent(
  row: {
    id: string;
    name: string;
    event_date: string;
    priority: string;
    distance: string | null;
    sport: string | null;
    target_ctl: number | null;
  },
  hoy: string,
): GoalEventItem {
  const dias = Math.round(
    (new Date(`${row.event_date}T00:00:00Z`).getTime() -
      new Date(`${hoy}T00:00:00Z`).getTime()) /
      86_400_000,
  );
  return {
    id: row.id,
    nombre: row.name,
    fecha: row.event_date,
    prioridad: row.priority,
    distancia: row.distance,
    deporte: row.sport,
    dias_restantes: dias,
    ctl_objetivo: row.target_ctl,
  };
}

/**
 * Última foto del PMC (ctl/atl/tsb) de cada atleta. Se pide SOLO la fila
 * global (`discipline_id IS NULL`, ver DATABASE_SCHEMA §2: hay 4 filas al día
 * por atleta) y se acota a los últimos 30 días — más viejo que eso no
 * describe el estado de hoy y conviene que el modelo lo sepa (`fecha` viaja
 * en la respuesta).
 */
async function fetchLatestPmc(
  supabase: McpSupabase,
  athleteIds: string[],
  hoy: string,
): Promise<Map<string, { ctl: number; tsb: number; fecha: string }>> {
  const out = new Map<string, { ctl: number; tsb: number; fecha: string }>();
  if (athleteIds.length === 0) return out;

  const desde = new Date(new Date(`${hoy}T00:00:00Z`).getTime() - 30 * 86_400_000)
    .toISOString()
    .slice(0, 10);

  const { data, error } = await supabase
    .from("athlete_performance_history")
    .select("athlete_id, snapshot_date, ctl, tsb")
    .in("athlete_id", athleteIds)
    .is("discipline_id", null)
    .gte("snapshot_date", desde)
    .order("snapshot_date", { ascending: false })
    .limit(athleteIds.length * 31);
  if (error || !data) return out;

  // Viene ordenado descendente: la PRIMERA fila de cada atleta es la más nueva.
  for (const row of data) {
    if (out.has(row.athlete_id)) continue;
    out.set(row.athlete_id, {
      ctl: row.ctl,
      tsb: row.tsb,
      fecha: row.snapshot_date,
    });
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* list_athletes                                                              */
/* -------------------------------------------------------------------------- */

export interface AthleteRosterItem {
  id: string;
  nombre: string;
  modalidad: string;
  activo: boolean;
  es_test: boolean;
  niveles: Record<string, number>;
  horas_semana_objetivo: number | null;
  evento_a: GoalEventItem | null;
  ctl: number | null;
  tsb: number | null;
  pmc_fecha: string | null;
}

export interface ListAthletesOptions {
  limite?: number;
  /** Por defecto false: el roster útil es el de atletas en activo. */
  incluir_inactivos?: boolean;
  /** Por defecto false: `is_test` marca atletas de prueba, ruido para un modelo. */
  incluir_test?: boolean;
}

export async function listAthletes(
  supabase: McpSupabase,
  coachId: string,
  opts: ListAthletesOptions = {},
  hoy: string = todayIso(),
): Promise<{ atletas: AthleteRosterItem[]; pagina: McpPage } | McpToolError> {
  const limite = clampLimit(opts.limite);

  let query = supabase
    .from("athletes")
    .select(
      "id, first_name, last_name, modality, weekly_hours_target, current_ctl, is_active, is_test",
    )
    // Filtro de propiedad EXPLÍCITO — no confiamos solo en la RLS (ver config.ts).
    .eq("coach_id", coachId);

  if (!opts.incluir_inactivos) query = query.eq("is_active", true);
  if (!opts.incluir_test) query = query.eq("is_test", false);

  const { data, error } = await query
    .order("first_name", { ascending: true })
    .limit(limite);

  if (error) return dbError(error, "list_athletes");

  const rows = data ?? [];
  const ids = rows.map((a) => a.id);

  const catalogs = await fetchCatalogs(supabase);
  if ("error" in catalogs) return catalogs;

  const [levels, pmc, eventsRes] = await Promise.all([
    fetchLevelsByAthlete(supabase, ids, catalogs),
    fetchLatestPmc(supabase, ids, hoy),
    ids.length === 0
      ? Promise.resolve({ data: [], error: null })
      : supabase
          .from("athlete_goal_events")
          .select(
            "id, athlete_id, name, event_date, priority, distance, sport, target_ctl",
          )
          .in("athlete_id", ids)
          .eq("priority", "A")
          .gte("event_date", hoy)
          .order("event_date", { ascending: true }),
  ]);

  // Primer evento A futuro de cada atleta (la lista viene ordenada por fecha).
  const eventoA = new Map<string, GoalEventItem>();
  for (const row of (eventsRes.data ?? []) as Array<
    Parameters<typeof toGoalEvent>[0] & { athlete_id: string }
  >) {
    if (!eventoA.has(row.athlete_id)) {
      eventoA.set(row.athlete_id, toGoalEvent(row, hoy));
    }
  }

  const atletas: AthleteRosterItem[] = rows.map((a) => {
    const snap = pmc.get(a.id);
    return {
      id: a.id,
      nombre: `${a.first_name} ${a.last_name}`.trim(),
      modalidad: a.modality,
      activo: a.is_active,
      es_test: a.is_test,
      niveles: levels.get(a.id) ?? {},
      horas_semana_objetivo: a.weekly_hours_target,
      evento_a: eventoA.get(a.id) ?? null,
      // `current_ctl` es el valor que mantiene el coach en la ficha; el PMC
      // diario manda cuando existe porque es el calculado con los datos reales.
      ctl: snap?.ctl ?? a.current_ctl ?? null,
      tsb: snap?.tsb ?? null,
      pmc_fecha: snap?.fecha ?? null,
    };
  });

  return { atletas, pagina: pageMeta(atletas.length, limite) };
}

/* -------------------------------------------------------------------------- */
/* get_athlete_context                                                        */
/* -------------------------------------------------------------------------- */

export interface ThresholdItem {
  disciplina: string;
  /** Natación: s/100m. Carrera: s/km. null si no aplica. */
  ritmo_umbral_s: number | null;
  /** Ciclismo: FTP en W/kg. */
  ftp_w_kg: number | null;
  actualizado: string | null;
}

export interface ZoneOverrideItem {
  disciplina: string;
  zona: string;
  valor_bajo: number | null;
  valor_alto: number | null;
}

export interface InjuryItem {
  id: string;
  zona: string;
  lado: string | null;
  estado: string;
  gravedad: string | null;
  titulo: string | null;
  restricciones: string[];
  desde: string | null;
}

export interface AthleteContext {
  id: string;
  nombre: string;
  modalidad: string;
  activo: boolean;
  niveles: Record<string, number>;
  dias_disponibles: number[] | null;
  horas_semana: {
    objetivo: number | null;
    minimo: number | null;
    maximo: number | null;
  };
  incluye_gimnasio: boolean;
  /**
   * Años de experiencia por disciplina (solo los declarados). Sustituye al
   * antiguo `anios_entrenando` global: la ficha ya solo pide los años por
   * disciplina.
   */
  anios_por_disciplina: Record<string, number>;
  peso_kg: number | null;
  genero: string | null;
  ciclo_menstrual_seguimiento: boolean;
  limitadores: Record<string, string | null>;
  semanas_ciclo_recuperacion: number | null;
  notas_coach: string | null;
  notas_restricciones: string | null;
  umbrales: ThresholdItem[];
  overrides_zona: ZoneOverrideItem[];
  eventos: GoalEventItem[];
  ctl: number | null;
  tsb: number | null;
  pmc_fecha: string | null;
  /** null = la tabla de lesiones no existe en esta BD (fail-soft, ver más abajo). */
  lesiones_activas: InjuryItem[] | null;
  avisos: string[];
}

/**
 * Ficha completa del atleta. Un solo salto de propiedad: se busca por
 * `id = athleteId AND coach_id = coachId`, así que un atleta de otro coach
 * devuelve `no_encontrado` (indistinguible de inexistente a propósito — no
 * confirmamos la existencia de recursos ajenos).
 */
export async function getAthleteContext(
  supabase: McpSupabase,
  coachId: string,
  athleteId: string,
  hoy: string = todayIso(),
): Promise<AthleteContext | McpToolError> {
  const { data: athlete, error } = await supabase
    .from("athletes")
    .select(
      "id, first_name, last_name, modality, is_active, available_days, weekly_hours_target, min_weekly_hours, max_weekly_hours, includes_gym, body_weight_kg, gender, menstrual_cycle_tracking, performance_limiter_swim, performance_limiter_bike, performance_limiter_run, recovery_cycle_weeks, coach_notes, constraints_notes, current_ctl",
    )
    .eq("id", athleteId)
    .eq("coach_id", coachId)
    .maybeSingle();

  if (error) return dbError(error, "get_athlete_context");
  if (!athlete) {
    return {
      error: {
        codigo: "no_encontrado",
        mensaje: `No hay ningún atleta ${athleteId} en el roster de este coach.`,
        pista: "Llama antes a list_athletes para obtener ids válidos.",
      },
    };
  }

  const catalogs = await fetchCatalogs(supabase);
  if ("error" in catalogs) return catalogs;

  const avisos: string[] = [];

  const [levels, pmc, thresholdsRes, overridesRes, eventsRes, injuriesRes, yearsRes] =
    await Promise.all([
      fetchLevelsByAthlete(supabase, [athleteId], catalogs),
      fetchLatestPmc(supabase, [athleteId], hoy),
      supabase
        .from("athlete_thresholds")
        .select(
          "discipline_id, threshold_pace_seconds, threshold_cycling_decimal, updated_at",
        )
        .eq("athlete_id", athleteId),
      supabase
        .from("athlete_zone_overrides")
        .select("discipline_id, zone_code, low_value, high_value")
        .eq("athlete_id", athleteId),
      supabase
        .from("athlete_goal_events")
        .select("id, name, event_date, priority, distance, sport, target_ctl")
        .eq("athlete_id", athleteId)
        .order("event_date", { ascending: true })
        .limit(20),
      // FAIL-SOFT: `athlete_injuries` es reciente (migración 20260803160000),
      // no está en database.types.ts y puede no existir en esta BD. Un fallo
      // aquí NO puede tumbar la ficha: se devuelve `lesiones_activas: null` +
      // un aviso, que es información honesta ("no lo sé") y no un array vacío
      // mintiendo ("no tiene").
      untyped(supabase)
        .from("athlete_injuries")
        .select(
          "id, body_zone, side, status, severity, title, restrictions, started_on",
        )
        .eq("athlete_id", athleteId)
        .in("status", ["activa", "recuperandose"])
        .limit(20),
      supabase
        .from("athlete_discipline_levels")
        .select("discipline_id, years_experience")
        .eq("athlete_id", athleteId),
    ]);

  if (thresholdsRes.error) avisos.push("No se han podido leer los umbrales.");
  if (overridesRes.error) avisos.push("No se han podido leer los overrides de zona.");
  if (eventsRes.error) avisos.push("No se han podido leer los eventos objetivo.");
  if (yearsRes.error) {
    avisos.push("No se han podido leer los años de experiencia por disciplina.");
  }

  let lesiones: InjuryItem[] | null = null;
  if (injuriesRes.error) {
    avisos.push(
      "Lesiones no disponibles en esta base de datos (tabla athlete_injuries ausente o sin permiso).",
    );
  } else {
    lesiones = (injuriesRes.data ?? []).map((i) => ({
      id: i.id,
      zona: i.body_zone,
      lado: i.side ?? null,
      estado: i.status,
      gravedad: i.severity ?? null,
      titulo: i.title ?? null,
      restricciones: i.restrictions ?? [],
      desde: i.started_on ?? null,
    }));
  }

  const aniosPorDisciplina: Record<string, number> = {};
  for (const row of (yearsRes.data ?? []) as Array<{
    discipline_id: number;
    years_experience: number | null;
  }>) {
    const disc = catalogs.disciplineCodeById.get(row.discipline_id);
    if (disc && row.years_experience != null) {
      aniosPorDisciplina[disc] = row.years_experience;
    }
  }

  const snap = pmc.get(athleteId);
  const code = (id: number) => catalogs.disciplineCodeById.get(id) ?? String(id);

  return {
    id: athlete.id,
    nombre: `${athlete.first_name} ${athlete.last_name}`.trim(),
    modalidad: athlete.modality,
    activo: athlete.is_active,
    niveles: levels.get(athleteId) ?? {},
    dias_disponibles: athlete.available_days ?? null,
    horas_semana: {
      objetivo: athlete.weekly_hours_target,
      minimo: athlete.min_weekly_hours,
      maximo: athlete.max_weekly_hours,
    },
    incluye_gimnasio: athlete.includes_gym,
    anios_por_disciplina: aniosPorDisciplina,
    peso_kg: athlete.body_weight_kg,
    genero: athlete.gender,
    ciclo_menstrual_seguimiento: athlete.menstrual_cycle_tracking,
    limitadores: {
      natacion: athlete.performance_limiter_swim,
      ciclismo: athlete.performance_limiter_bike,
      carrera: athlete.performance_limiter_run,
    },
    semanas_ciclo_recuperacion: athlete.recovery_cycle_weeks,
    notas_coach: athlete.coach_notes,
    notas_restricciones: athlete.constraints_notes,
    umbrales: (thresholdsRes.data ?? []).map((t) => ({
      disciplina: code(t.discipline_id),
      ritmo_umbral_s: t.threshold_pace_seconds,
      ftp_w_kg: t.threshold_cycling_decimal,
      actualizado: t.updated_at ?? null,
    })),
    overrides_zona: (overridesRes.data ?? []).map((o) => ({
      disciplina: code(o.discipline_id),
      zona: o.zone_code,
      valor_bajo: o.low_value,
      valor_alto: o.high_value,
    })),
    eventos: (eventsRes.data ?? []).map((e) => toGoalEvent(e, hoy)),
    ctl: snap?.ctl ?? athlete.current_ctl ?? null,
    tsb: snap?.tsb ?? null,
    pmc_fecha: snap?.fecha ?? null,
    lesiones_activas: lesiones,
    avisos,
  };
}
