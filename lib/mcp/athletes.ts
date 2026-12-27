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

import type { McpSupabase } from "@/lib/mcp/client";
import {
  leerCarrerasEfectivasDeVarios,
  leerObjetivosEfectivos,
  leerPertenenciasDeVarios,
} from "@/lib/carreras/leer-carreras";
import { fetchPertenencia } from "@/lib/grupos/pertenencia";
import { leerLesionesConEtapas } from "@/lib/athletes/injuries-queries";
import { restriccionesQueRigen } from "@/lib/athletes/injuries";
import { notasPrivadasDe } from "@/lib/athletes/notas-privadas";
import { diasDelAtleta, horasDelAtleta, origenDeHorasTexto } from "@/lib/periodization/horas-del-bloque";
import { getAthletePmcCompleto } from "@/lib/actividades/metrics-sql";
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
 * El PMC de HOY (ctl/tsb) de cada atleta, calculado al vuelo con la MISMA
 * función que la ficha del entrenador, su motor y la app del atleta
 * (`getAthletePmcCompleto`, lib/actividades/metrics-sql.ts). Antes se leía la
 * última fila de `athlete_performance_history`, que solo se escribía al pulsar
 * «Recalcular PMC» y llevaba congelada desde el 29-ago.
 *
 * Los ids llegan ya filtrados por `coach_id` (la clave del MCP salta la RLS;
 * la propiedad la impone el caller). Sin carga, el atleta no entra en el mapa:
 * `ctl: null` («sin medir»), no un 0.
 */
async function fetchLatestPmc(
  supabase: McpSupabase,
  athleteIds: string[],
): Promise<Map<string, { ctl: number; tsb: number; fecha: string }>> {
  const out = new Map<string, { ctl: number; tsb: number; fecha: string }>();
  await Promise.all(
    athleteIds.map(async (id) => {
      const pmc = await getAthletePmcCompleto(supabase, id);
      const ultimo = pmc?.global.at(-1);
      if (!pmc || !ultimo || !pmc.global.some((p) => p.tss > 0)) return;
      out.set(id, { ctl: ultimo.ctl, tsb: ultimo.tsb, fecha: ultimo.date });
    }),
  );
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
      "id, first_name, last_name, modality, weekly_hours_target, is_active, is_test",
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

  const [levels, pmc, eventsRes, pertenencias] = await Promise.all([
    fetchLevelsByAthlete(supabase, ids, catalogs),
    fetchLatestPmc(supabase, ids),
    // Las carreras que CUENTAN (las de su grupo ∪ las suyas, lib/carreras/):
    // las mismas que lee el motor, no solo las que llevan su athlete_id.
    leerCarrerasEfectivasDeVarios<Parameters<typeof toGoalEvent>[0]>(
      supabase,
      ids,
      "id, athlete_id, name, event_date, priority, distance, sport, target_ctl",
      { desde: hoy },
    ),
    // Las horas que MANDAN (excepción → grupo → ficha), no las de la ficha.
    leerPertenenciasDeVarios(supabase, ids),
  ]);

  // Primer evento A futuro de cada atleta.
  const eventoA = new Map<string, GoalEventItem>();
  for (const [athleteId, eventos] of eventsRes.porAtleta) {
    const a = [...eventos].filter((e) => e.priority === "A").sort((x, y) => x.event_date.localeCompare(y.event_date))[0];
    if (a) eventoA.set(athleteId, toGoalEvent(a, hoy));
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
      horas_semana_objetivo: horasDelAtleta(a.weekly_hours_target, pertenencias.get(a.id)).horas,
      evento_a: eventoA.get(a.id) ?? null,
      ctl: snap?.ctl ?? null,
      tsb: snap?.tsb ?? null,
      pmc_fecha: snap?.fecha ?? null,
    };
  });

  return { atletas, pagina: pageMeta(atletas.length, limite) };
}

function positivoOnull(n: number | null | undefined): number | null {
  return n != null && Number.isFinite(n) && n > 0 ? n : null;
}

/** Pone el FTP en vatios en la fila de ciclismo (la crea si solo hay vatios). */
function umbralesConFtp(umbrales: ThresholdItem[], ftpW: number | null): ThresholdItem[] {
  if (ftpW == null) return umbrales;
  const hayBici = umbrales.some((u) => u.disciplina === "ciclismo");
  if (hayBici) {
    return umbrales.map((u) => (u.disciplina === "ciclismo" ? { ...u, ftp_w: ftpW } : u));
  }
  return [
    ...umbrales,
    { disciplina: "ciclismo", ritmo_umbral_s: null, ftp_w: ftpW, ftp_w_kg: null, actualizado: null },
  ];
}

/* -------------------------------------------------------------------------- */
/* get_athlete_context                                                        */
/* -------------------------------------------------------------------------- */

export interface ThresholdItem {
  disciplina: string;
  /** Natación: s/100m. Carrera: s/km. null si no aplica. */
  ritmo_umbral_s: number | null;
  /** Ciclismo: FTP en VATIOS (`athlete_physiology.ftp_watts`, la moneda de la bici). */
  ftp_w?: number | null;
  /** Ciclismo: el mismo FTP en W/kg (secundario: solo si hay peso). */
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
  /** Las de la etapa en la que está HOY (las restricciones viven en sus etapas). */
  restricciones: string[];
  /** La etapa en la que está (aguda · controlada · vuelta · alta); null = sin etapas. */
  etapa: string | null;
  desde: string | null;
}

export interface AthleteContext {
  id: string;
  nombre: string;
  modalidad: string;
  activo: boolean;
  niveles: Record<string, number>;
  dias_disponibles: number[] | null;
  /**
   * Las horas/semana que MANDAN (excepción → grupo → ficha, los tres juntos,
   * `horasDelAtleta`) y quién las decide («atleta», «grupo Adarraga»…).
   */
  horas_semana: {
    objetivo: number | null;
    minimo: number | null;
    maximo: number | null;
    decide: string;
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
      "id, first_name, last_name, modality, is_active, available_days, weekly_hours_target, min_weekly_hours, max_weekly_hours, includes_gym, body_weight_kg, gender, menstrual_cycle_tracking, performance_limiter_swim, performance_limiter_bike, performance_limiter_run, recovery_cycle_weeks, athlete_coach_notes ( notes )",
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
  // Su grupo (fail-soft: sin grupos ⇒ null): manda en días y horas salvo excepción.
  const pertenencia = await fetchPertenencia(supabase, athleteId);
  const horas = horasDelAtleta(athlete, pertenencia);

  const [levels, pmc, thresholdsRes, overridesRes, eventsRes, injuriesRes, yearsRes] =
    await Promise.all([
      fetchLevelsByAthlete(supabase, [athleteId], catalogs),
      fetchLatestPmc(supabase, [athleteId]),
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
      // Las que CUENTAN (grupo ∪ suyas), por fecha, las 20 primeras.
      leerObjetivosEfectivos<Parameters<typeof toGoalEvent>[0]>(
        supabase,
        athleteId,
        "id, name, event_date, priority, distance, sport, target_ctl",
        { pertenencia },
      ).then((r) => ({
        data: r.data ? [...r.data].sort((x, y) => x.event_date.localeCompare(y.event_date)).slice(0, 20) : null,
        error: r.error,
      })),
      // FAIL-SOFT: un fallo leyendo `athlete_injuries` NO puede tumbar la
      // ficha: se devuelve `lesiones_activas: null` + un aviso, que es
      // información honesta ("no lo sé") y no un array vacío mintiendo ("no
      // tiene").
      leerLesionesConEtapas(supabase, (q) =>
        q.eq("athlete_id", athleteId).in("status", ["activa", "recuperandose"]).limit(20),
      ),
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
    lesiones = injuriesRes.rows.map((i) => {
      const rige = restriccionesQueRigen(i);
      return {
        id: i.id,
        zona: i.body_zone,
        lado: i.side ?? null,
        estado: i.status,
        gravedad: i.severity ?? null,
        titulo: i.title ?? null,
        restricciones: rige.codes,
        etapa: rige.etapa?.etapa ?? null,
        desde: i.started_on ?? null,
      };
    });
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

  // El FTP de bici en VATIOS (la moneda de la bici; el W/kg es secundario).
  const fisio = await supabase
    .from("athlete_physiology")
    .select("ftp_watts")
    .eq("athlete_id", athleteId)
    .maybeSingle();
  const ftpW = positivoOnull(fisio?.data?.ftp_watts);

  const snap = pmc.get(athleteId);
  const code = (id: number) => catalogs.disciplineCodeById.get(id) ?? String(id);

  return {
    id: athlete.id,
    nombre: `${athlete.first_name} ${athlete.last_name}`.trim(),
    modalidad: athlete.modality,
    activo: athlete.is_active,
    niveles: levels.get(athleteId) ?? {},
    dias_disponibles: diasDelAtleta(athlete.available_days, pertenencia).dias,
    horas_semana: {
      objetivo: horas.horas,
      minimo: horas.minimo,
      maximo: horas.maximo,
      decide: origenDeHorasTexto(horas),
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
    notas_coach: notasPrivadasDe(athlete),
    umbrales: umbralesConFtp(
      (thresholdsRes.data ?? []).map((t) => ({
        disciplina: code(t.discipline_id),
        ritmo_umbral_s: t.threshold_pace_seconds,
        ftp_w_kg: t.threshold_cycling_decimal,
        actualizado: t.updated_at ?? null,
      })),
      ftpW,
    ),
    overrides_zona: (overridesRes.data ?? []).map((o) => ({
      disciplina: code(o.discipline_id),
      zona: o.zone_code,
      valor_bajo: o.low_value,
      valor_alto: o.high_value,
    })),
    eventos: (eventsRes.data ?? []).map((e) => toGoalEvent(e, hoy)),
    ctl: snap?.ctl ?? null,
    tsb: snap?.tsb ?? null,
    pmc_fecha: snap?.fecha ?? null,
    lesiones_activas: lesiones,
    avisos,
  };
}
