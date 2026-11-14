// ESPEJO de entrenos-atleta/lib/actividades/metrics-sql.ts — adaptado: aquí el «hoy» es la fecha LOCAL de la app (`todayIso` de lib/periodization/utils, 19-oct-2026) y la previsión acepta `hoy`; la copia del atleta debe tomar ese arreglo. El CTL de hoy de las dos apps sale de aquí: un arreglo aquí debe llevarse allí (y al revés).
/**
 * Capa con base de datos de las métricas de `lib/actividades/metrics.ts` (que es
 * pura): umbrales fisiológicos del atleta (`getAthleteThresholds`, los de hoy;
 * `getUmbralesPorFecha`, los de cada día, para el TSS), el PMC
 * (`getAthletePMC`, `getAthletePmcPorDisciplina`), el CTL de hoy
 * (`getCtlDeHoy`) y la previsión del PMC (`getAthletePmcForecast`, sobre
 * `formaPrevista`).
 *
 * ES EL MISMO FICHERO EN LAS DOS APPS (entrenos-atleta lo copia literal,
 * cabecera ESPEJO idéntico). Desde el 2026-10-11 el CTL es un DERIVADO que se
 * calcula al vuelo aquí, con la misma carga (`cargaDiaria`), la misma EWMA
 * (`computePMC`) y el mismo arranque (`PMC_ARRANQUE_DIAS`) para todos: el
 * motor del entrenador, su ficha y la app del atleta. El CTL guardado
 * (`athletes.current_ctl` y `athlete_performance_history`) se quedó congelado
 * el 29-ago mientras el motor lo trataba como «el CTL de hoy», y está retirado.
 */
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { segunLoPlanificadoDeLasMarcadas } from "@/lib/actividades/hecho-del-dia";
import { leerSesionesMarcadas } from "@/lib/actividades/hecho-del-dia-queries";
import {
  esFaltaDeEsquema,
  leerActividades,
  leerTodas,
} from "@/lib/actividades/leer";
import {
  arranqueDelPmc,
  cargaDiaria,
  ctlDeHoyDeLaSerie,
  estimatePlannedTss,
  formaPrevista,
  pmcDesdeElArranque,
  type ActividadConCarga,
  type AnclaDeForma,
  type CorreccionDeCarga,
  type CtlDeHoy,
  type DisciplinaPmc,
  type PhysiologyThresholds,
  type PmcPoint,
} from "./metrics";
import {
  isValidStructure,
  type WorkoutStructure,
} from "@/lib/workouts/structure";
import type { DisciplineCode } from "@/lib/workouts/stringify";
// UN solo «hoy» en la app (fecha local): aquí había otro en UTC y, entre las
// 00:00 y las 02:00 de España, la previsión del PMC arrancaba un día antes
// (19-oct-2026).
import { todayIso } from "@/lib/periodization/utils";

type SC = SupabaseClient<Database>;

const DISCIPLINES: DisciplineCode[] = ["natacion", "ciclismo", "carrera"];
function asDiscipline(code: string | null | undefined): DisciplineCode | null {
  return code && (DISCIPLINES as string[]).includes(code)
    ? (code as DisciplineCode)
    : null;
}

function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

/**
 * Carga los umbrales fisiológicos ACTUALES del atleta. Devuelve nulls si no
 * hay fila. El TSS de una actividad no usa estos, sino los de su día
 * (`getUmbralesPorFecha`).
 */
export async function getAthleteThresholds(
  supabase: SC,
  athleteId: string,
): Promise<PhysiologyThresholds> {
  const { data, error } = await supabase
    .from("athlete_physiology")
    .select(
      "ftp_watts, threshold_hr, max_hr, threshold_pace_s_per_km, css_swim_s_per_100m",
    )
    .eq("athlete_id", athleteId)
    .maybeSingle();

  if (error) console.error("[metrics-sql.getAthleteThresholds]", error);

  return {
    ftpWatts: data?.ftp_watts ?? null,
    thresholdHr: data?.threshold_hr ?? null,
    maxHr: data?.max_hr ?? null,
    thresholdPaceSPerKm: data?.threshold_pace_s_per_km ?? null,
    cssSwimSPer100m: data?.css_swim_s_per_100m ?? null,
  };
}

/* ------------------------------------------------ Los umbrales con fecha --- */

/**
 * Una FOTO de los umbrales del TSS (`athlete_physiology_history`, migración
 * 20261016150000): los valores de `athlete_physiology` vigentes desde
 * `validFrom` (YYYY-MM-DD) hasta la foto siguiente. Las escribe SOLO la base:
 * un disparador en cada cambio de `athlete_physiology` y
 * `athlete_physiology_fechar` para «vigente desde» un día pasado. La primera
 * de cada atleta va al 1900-01-01: el primer valor conocido vale hacia atrás.
 */
export interface FotoDeUmbrales extends PhysiologyThresholds {
  validFrom: string;
}

export type LecturaDeFotos =
  | { ok: true; fotos: FotoDeUmbrales[] }
  | { ok: false; error: string };

/**
 * Las fotos de los umbrales del atleta, de la más vieja a la más nueva. Sin la
 * tabla (migración sin aplicar) es `ok` con ninguna: sin historial, todo como
 * antes. Cualquier otro fallo es `ok: false` — recalcular el pasado con el
 * umbral de hoy es justo lo que el historial existe para evitar.
 */
export async function leerFotosDeUmbrales(
  supabase: SC,
  athleteId: string,
): Promise<LecturaDeFotos> {
  const { data, error } = await supabase
    .from("athlete_physiology_history")
    .select(
      "valid_from, ftp_watts, threshold_hr, max_hr, threshold_pace_s_per_km, css_swim_s_per_100m",
    )
    .eq("athlete_id", athleteId)
    .order("valid_from", { ascending: true });
  if (error) {
    if (esFaltaDeEsquema(error)) return { ok: true, fotos: [] };
    console.error("[metrics-sql.leerFotosDeUmbrales]", error);
    return { ok: false, error: error.message };
  }
  const fotos = (data ?? []).map((f) => ({
    validFrom: String(f.valid_from).slice(0, 10),
    ftpWatts: f.ftp_watts ?? null,
    thresholdHr: f.threshold_hr ?? null,
    maxHr: f.max_hr ?? null,
    thresholdPaceSPerKm: f.threshold_pace_s_per_km ?? null,
    cssSwimSPer100m: f.css_swim_s_per_100m ?? null,
  }));
  fotos.sort((a, b) => a.validFrom.localeCompare(b.validFrom));
  return { ok: true, fotos };
}

/**
 * Los umbrales vigentes el día `dia` (YYYY-MM-DD): la foto con el mayor
 * `validFrom <= dia`; antes de la primera, la primera (vale hacia atrás); sin
 * fotos, `actuales` — exactamente lo de antes del historial. Pura; `fotos`
 * ordenadas de vieja a nueva (`leerFotosDeUmbrales`).
 */
export function umbralesVigentes(
  fotos: readonly FotoDeUmbrales[],
  dia: string,
  actuales: PhysiologyThresholds,
): PhysiologyThresholds {
  if (fotos.length === 0) return actuales;
  let vigente = fotos[0];
  for (const f of fotos) {
    if (f.validFrom > dia) break;
    vigente = f;
  }
  return {
    ftpWatts: vigente.ftpWatts,
    thresholdHr: vigente.thresholdHr,
    maxHr: vigente.maxHr,
    thresholdPaceSPerKm: vigente.thresholdPaceSPerKm,
    cssSwimSPer100m: vigente.cssSwimSPer100m,
  };
}

/** Los umbrales con los que se calcula el TSS de una actividad de ese día. */
export type UmbralesDelDia = (dia: string) => PhysiologyThresholds;

/* ------------------------------------------ Los umbrales de cada temporada --- */

/**
 * Los umbrales de UNA TEMPORADA del histórico (`athlete_physiology_temporadas`,
 * migración 20261020230000): calculados del propio histórico de esa temporada
 * (o corregidos a mano por el entrenador), vigentes en `[desde, hasta]`. Van
 * ENCIMA de las fotos: en su ventana, cada valor que tienen manda; el que no
 * tienen (null) cae al de las fotos. Fuera de su ventana no cuentan: los
 * umbrales de hoy no se tocan. Los escribe `lib/athletes/umbrales-por-temporada-queries.ts`
 * (entrenos-online); aquí solo se leen.
 */
export interface UmbralesDeUnaTemporada extends PhysiologyThresholds {
  desde: string;
  hasta: string;
}

export type LecturaDeTemporadas =
  | { ok: true; temporadas: UmbralesDeUnaTemporada[] }
  | { ok: false; error: string };

/** Las temporadas con umbrales del atleta. Sin la tabla (migración sin aplicar): ninguna. */
export async function leerUmbralesDeTemporadas(
  supabase: SC,
  athleteId: string,
): Promise<LecturaDeTemporadas> {
  // La tabla no está en los tipos generados hasta que se aplique la migración.
  const { data, error } = await (supabase as unknown as SupabaseClient)
    .from("athlete_physiology_temporadas")
    .select("desde, hasta, ftp_watts, threshold_hr, max_hr, threshold_pace_s_per_km, css_swim_s_per_100m")
    .eq("athlete_id", athleteId)
    .order("desde", { ascending: true });
  if (error) {
    if (esFaltaDeEsquema(error)) return { ok: true, temporadas: [] };
    console.error("[metrics-sql.leerUmbralesDeTemporadas]", error);
    return { ok: false, error: error.message };
  }
  const temporadas = ((data ?? []) as Array<Record<string, unknown>>).map((t) => ({
    desde: String(t.desde).slice(0, 10),
    hasta: String(t.hasta).slice(0, 10),
    ftpWatts: (t.ftp_watts as number | null) ?? null,
    thresholdHr: (t.threshold_hr as number | null) ?? null,
    maxHr: (t.max_hr as number | null) ?? null,
    thresholdPaceSPerKm: (t.threshold_pace_s_per_km as number | null) ?? null,
    cssSwimSPer100m: (t.css_swim_s_per_100m as number | null) ?? null,
  }));
  return { ok: true, temporadas };
}

/**
 * Los umbrales de `dia` con la temporada que lo cubra encima: valor a valor, el
 * de la temporada si lo tiene; si no, el de `base` (las fotos). Sin temporada
 * que lo cubra, `base` tal cual. Pura.
 */
export function conLaTemporada(
  base: PhysiologyThresholds,
  temporadas: readonly UmbralesDeUnaTemporada[],
  dia: string,
): PhysiologyThresholds {
  const t = temporadas.find((x) => x.desde <= dia && dia <= x.hasta);
  if (!t) return base;
  return {
    ftpWatts: t.ftpWatts ?? base.ftpWatts,
    thresholdHr: t.thresholdHr ?? base.thresholdHr,
    maxHr: t.maxHr ?? base.maxHr,
    thresholdPaceSPerKm: t.thresholdPaceSPerKm ?? base.thresholdPaceSPerKm,
    cssSwimSPer100m: t.cssSwimSPer100m ?? base.cssSwimSPer100m,
  };
}

/**
 * Los umbrales DE CADA DÍA del atleta: una actividad hecha con 3:40 sigue con
 * 3:40 aunque hoy su umbral sea 3:35. Sin historial (tabla ausente o vacía),
 * los actuales para todo, como siempre. En la ventana de una temporada con
 * umbrales del histórico, los suyos (`conLaTemporada`). `null` si el historial
 * o las temporadas no se pudieron leer: entonces no se recalcula nada.
 */
export async function getUmbralesPorFecha(
  supabase: SC,
  athleteId: string,
): Promise<UmbralesDelDia | null> {
  const [actuales, lectura, deTemporadas] = await Promise.all([
    getAthleteThresholds(supabase, athleteId),
    leerFotosDeUmbrales(supabase, athleteId),
    leerUmbralesDeTemporadas(supabase, athleteId),
  ]);
  if (!lectura.ok || !deTemporadas.ok) return null;
  const { fotos } = lectura;
  const { temporadas } = deTemporadas;
  return (dia) => conLaTemporada(umbralesVigentes(fotos, dia, actuales), temporadas, dia);
}

/* ------------------------------------------------------- La carga (leer) --- */

type Embebido<T> = T | T[] | null;
const uno = <T,>(v: Embebido<T> | undefined): T | null =>
  Array.isArray(v) ? (v[0] ?? null) : (v ?? null);

interface FilaCorreccion {
  id: string;
  scheduled_date: string;
  actual_tss: number | string;
  workouts: Embebido<{ workout_blocks: Embebido<{ discipline_id: number }> }>;
  microcycles: Embebido<{
    mesocycles: Embebido<{ periodizations: Embebido<{ athlete_id: string }> }>;
  }>;
}

/** La carga cruda de un atleta: lo que `cargaDiaria` necesita. */
export interface CargaLeida {
  actividades: ActividadConCarga[];
  correcciones: CorreccionDeCarga[];
}

/**
 * La materia prima del PMC de VARIOS atletas desde `desdeIso`: sus
 * ACTIVIDADES con TSS —de cualquier fuente, ya fundidas: la misma sesión por
 * intervals.icu y por TrainingPeaks cuenta una vez, y la que solo llega por
 * intervals.icu cuenta igual (`lib/actividades/leer.ts`)— y las correcciones a
 * mano de su entrenador (`actual_tss_source = 'coach'`, sesión hecha), y lo
 * MARCADO HECHO sin actividad con su TSS planificado (`hecho-del-dia.ts`, caso
 * (b)). Una lectura de actividades, una de correcciones y una de sesiones
 * hechas para todo el lote. `null` si
 * alguna falla: un PMC con media carga es un CTL falso, no un CTL bajo. Un
 * atleta sin nada sale con las dos listas vacías.
 */
export async function leerCargaDeAtletas(
  supabase: SC,
  athleteIds: string[],
  desdeIso: string,
): Promise<Map<string, CargaLeida> | null> {
  const out = new Map<string, CargaLeida>();
  for (const id of athleteIds) out.set(id, { actividades: [], correcciones: [] });
  if (athleteIds.length === 0) return out;

  const [act, cor, mar] = await Promise.all([
    // Solo las columnas de la carga (14-nov-2026): año y medio de filas en
    // cada visita, de las que el PMC usa día, deporte, duración y TSS.
    leerActividades(supabase, { athleteIds, desde: desdeIso, soloCarga: true }),
    leerCorreccionesDeCarga(supabase, athleteIds, { desde: desdeIso }),
    leerSesionesMarcadas(supabase, athleteIds, { desde: desdeIso }),
  ]);

  if (!act.ok || !cor.ok || !mar.ok) {
    console.error("[metrics-sql.leerCargaDeAtletas]", !act.ok ? act.error : !cor.ok ? cor.error : !mar.ok ? mar.error : null);
    return null;
  }

  const delAtleta = new Map<string, typeof act.actividades>();
  for (const a of act.actividades) {
    (delAtleta.get(a.athlete_id) ?? delAtleta.set(a.athlete_id, []).get(a.athlete_id)!).push(a);
    if (a.tss == null) continue;
    out.get(a.athlete_id)?.actividades.push(a);
  }
  // Lo MARCADO A MANO sin actividad (caso (b), `hecho-del-dia.ts`) cuenta su
  // TSS planificado. Si llega la actividad real de ese día y deporte, deja de
  // ser (b) y cuenta la real.
  for (const [atleta, sesiones] of mar.porAtleta) {
    for (const p of segunLoPlanificadoDeLasMarcadas(sesiones, delAtleta.get(atleta) ?? [])) {
      if (p.tss != null) out.get(atleta)?.actividades.push(p);
    }
  }
  for (const [atleta, suyas] of cor.porAtleta) out.get(atleta)?.correcciones.push(...suyas);
  return out;
}

/**
 * LAS CORRECCIONES A MANO del entrenador (`actual_tss_source = 'coach'`,
 * sesión hecha) de varios atletas, por día de su sesión dentro de la ventana
 * (los dos extremos opcionales e incluidos). Es la lectura que usa
 * `leerCargaDeAtletas` para el PMC, y la tabla de volúmenes
 * (`lib/carga/volumenes-queries.ts`) para que su TSS sea el mismo. Pagina
 * (`leerTodas`): un corte sería un TSS falso.
 */
export async function leerCorreccionesDeCarga(
  supabase: SC,
  athleteIds: readonly string[],
  ventana: { desde?: string | null; hasta?: string | null } = {},
): Promise<{ ok: true; porAtleta: Map<string, CorreccionDeCarga[]> } | { ok: false; error: string }> {
  const porAtleta = new Map<string, CorreccionDeCarga[]>();
  if (athleteIds.length === 0) return { ok: true, porAtleta };
  const cor = await leerTodas<FilaCorreccion>((desde, hasta) => {
    let q = supabase
      .from("workout_assignments")
      .select(
        `id, scheduled_date, actual_tss,
         workouts ( workout_blocks ( discipline_id ) ),
         microcycles!inner ( mesocycles!inner ( periodizations!inner ( athlete_id ) ) )`,
      )
      .in("microcycles.mesocycles.periodizations.athlete_id", [...athleteIds])
      .eq("actual_tss_source", "coach")
      .not("completed_at", "is", null)
      .not("actual_tss", "is", null);
    if (ventana.desde) q = q.gte("scheduled_date", ventana.desde);
    if (ventana.hasta) q = q.lte("scheduled_date", ventana.hasta);
    return q.order("scheduled_date", { ascending: true }).order("id", { ascending: true }).range(desde, hasta);
  });
  if (cor.error) return { ok: false, error: cor.error.message };
  for (const f of cor.filas) {
    const atleta = uno(uno(uno(f.microcycles)?.mesocycles)?.periodizations)?.athlete_id;
    if (!atleta) continue;
    const suyas = porAtleta.get(atleta) ?? [];
    suyas.push({
      assignment_id: f.id,
      scheduled_date: f.scheduled_date,
      discipline_id: uno(uno(f.workouts)?.workout_blocks)?.discipline_id ?? null,
      actual_tss: f.actual_tss,
    });
    porAtleta.set(atleta, suyas);
  }
  return { ok: true, porAtleta };
}

/** `leerCargaDeAtletas` de un solo atleta. */
export async function leerCargaDelAtleta(
  supabase: SC,
  athleteId: string,
  desdeIso: string,
): Promise<CargaLeida | null> {
  const lote = await leerCargaDeAtletas(supabase, [athleteId], desdeIso);
  return lote?.get(athleteId) ?? null;
}

/* --------------------------------------------------------------- El PMC --- */

/** Las cuatro series del PMC, desde el arranque único hasta hoy. */
export interface PmcCompleto {
  global: PmcPoint[];
  porDisciplina: Record<DisciplinaPmc, PmcPoint[]>;
}

/**
 * Las cuatro series del PMC de una carga YA LEÍDA (`leerCargaDeAtletas`),
 * desde el arranque único hasta `hoy`. Pura: la usan `getAthletePmcCompleto`
 * y quien lee la carga de muchos atletas a la vez (el roster del entrenador).
 */
export function pmcCompletoDeLaCarga(leida: CargaLeida, hoy: string): PmcCompleto {
  const carga = cargaDiaria(leida.actividades, leida.correcciones);
  return {
    global: pmcDesdeElArranque(carga, hoy),
    porDisciplina: {
      1: pmcDesdeElArranque(carga, hoy, 1),
      2: pmcDesdeElArranque(carga, hoy, 2),
      3: pmcDesdeElArranque(carga, hoy, 3),
    },
  };
}

/**
 * El PMC entero del atleta: global y por disciplina, desde
 * `PMC_ARRANQUE_DIAS` antes de hoy. `null` si no se ha podido leer la carga.
 */
export async function getAthletePmcCompleto(
  supabase: SC,
  athleteId: string,
): Promise<PmcCompleto | null> {
  const hoy = todayIso();
  const leida = await leerCargaDelAtleta(supabase, athleteId, arranqueDelPmc(hoy));
  if (!leida) return null;
  return pmcCompletoDeLaCarga(leida, hoy);
}

/**
 * La curva PMC global de los últimos `days` días (90 por defecto), ya
 * calentada: se calcula siempre desde el arranque único y se recorta DESPUÉS
 * (el recorte es de lo que se ve, no de lo que se suma). `[]` si no hay
 * ninguna carga o si la lectura falla —el fallo queda en el log—.
 */
export async function getAthletePMC(
  supabase: SC,
  athleteId: string,
  days = 90,
): Promise<PmcPoint[]> {
  const pmc = await getAthletePmcCompleto(supabase, athleteId);
  if (!pmc || !pmc.global.some((p) => p.tss > 0)) return [];
  return pmc.global.slice(-days);
}

/**
 * EL CTL DE HOY — el que usan el motor del entrenador, sus avisos y su IA, y
 * la app del atleta. `null` si no se ha podido leer la carga (no es lo mismo
 * que «sin carga», que da `ctl: 0` con `diasConCarga: 0`). Quien lo use como
 * ancla de una proyección lo pasa antes por `resolveStartCtl`
 * (entrenos-online, `lib/periodization/coach-metrics.ts`).
 */
export async function getCtlDeHoy(
  supabase: SC,
  athleteId: string,
): Promise<CtlDeHoy | null> {
  const pmc = await getAthletePmcCompleto(supabase, athleteId);
  if (!pmc) return null;
  return ctlDeHoyDeLaSerie(pmc.global);
}

/* -------------------------------------------------------- Forecast (A3) ---- */

interface FutureAssignmentRow {
  scheduled_date: string;
  workouts: {
    structure: unknown;
    workout_blocks: {
      structure: unknown;
      disciplines: { code: string } | null;
    } | null;
  } | null;
  workout_sessions: {
    disciplines: { code: string } | null;
  } | null;
}

/**
 * El PMC con su previsión: lo real y, si se pudo, la forma prevista. `estado`
 * dice por qué no hay previsión: `error` = no se pudo leer la carga (lo real
 * o lo puesto) — nunca se proyecta desde un CTL 0 inventado —; `sin_ancla` =
 * no hay con qué anclarla (sin carga real, o la compuerta del llamante dijo
 * que no).
 */
export interface PmcConPrevision {
  estado: "ok" | "sin_ancla" | "error";
  historical: PmcPoint[];
  forecast: PmcPoint[];
  /** El porqué de `error`. */
  mensaje?: string;
}

/**
 * Devuelve histórico real (últimos `historicalDays`, calentados desde el
 * arranque único) + la FORMA PREVISTA de los `futureDays` siguientes
 * (`formaPrevista`, la misma proyección que la Foto y el mapa de temporada).
 *
 *   · `opts.pmc`: el PMC ya calculado (`null` = su lectura falló). Ausente,
 *     se calcula (`getAthletePmcCompleto`): quien ya lo tiene no lo repite.
 *   · `opts.ancla`: el ancla YA pasada por la compuerta del llamante (en
 *     entrenos-online, `formaDeHoy` con `resolveStartCtl`); `null` = no hay.
 *     Ausente, el último punto real, siempre que haya carga real detrás.
 *   · `opts.cargaPorDia`: la carga de cada día futuro (en entrenos-online, la
 *     del mapa del plan: lo puesto en cualquier plan + la estimación de los
 *     bloques). Ausente (la app del atleta, que no tiene el mapa), el TSS de
 *     los `workout_assignments` futuros por `estimatePlannedTss`, sumado por fecha.
 *
 * RLS: filtra por la cadena `periodizations.athlete_id = athleteId` (no hay
 * `athlete_id` directo en `workout_assignments`).
 */
export async function getAthletePmcForecast(
  supabase: SC,
  athleteId: string,
  historicalDays = 30,
  futureDays = 60,
  opts: {
    pmc?: PmcCompleto | null;
    ancla?: AnclaDeForma | null;
    cargaPorDia?: ReadonlyMap<string, number> | null;
    /**
     * El «hoy» del que parte la previsión (`YYYY-MM-DD`). Quien llama con un
     * PMC ya calculado lo pasa: así el primer día previsto es SIEMPRE el
     * siguiente a SU hoy. Sin él, `todayIso()` (fecha local, la de toda la app).
     */
    hoy?: string;
  } = {},
): Promise<PmcConPrevision> {
  const today = opts.hoy ?? todayIso();
  const fromIso = addDaysIso(today, 1);
  const toIso = addDaysIso(today, futureDays);
  const traida = opts.cargaPorDia ?? null;

  // Las lecturas son independientes entre sí: se piden a la vez y se paga la
  // más lenta, no la suma.
  const [pmc, plannedByDate] = await Promise.all([
    opts.pmc !== undefined ? Promise.resolve(opts.pmc) : getAthletePmcCompleto(supabase, athleteId),
    traida ? Promise.resolve(traida) : cargaDeLoPuesto(supabase, athleteId, fromIso, toIso),
  ]);
  if (!pmc) return { estado: "error", historical: [], forecast: [], mensaje: "No se pudo leer la carga del atleta." };
  const historical = pmc.global.some((p) => p.tss > 0) ? pmc.global.slice(-historicalDays) : [];

  const ultimo = pmc.global.at(-1) ?? null;
  const ancla =
    opts.ancla !== undefined
      ? opts.ancla
      : ultimo && historical.length > 0
        ? { fecha: ultimo.date, ctl: ultimo.ctl, atl: ultimo.atl }
        : null;
  if (!ancla) return { estado: "sin_ancla", historical, forecast: [] };
  if (!plannedByDate) {
    return { estado: "error", historical, forecast: [], mensaje: "No se pudieron leer los entrenos puestos." };
  }
  if (!Number.isFinite(futureDays) || futureDays <= 0) return { estado: "ok", historical, forecast: [] };

  const forecast = formaPrevista(ancla, plannedByDate, fromIso, toIso).map((p) => ({
    date: p.fecha,
    tss: r1(plannedByDate.get(p.fecha) ?? 0),
    ctl: r1(p.ctl),
    atl: r1(p.atl),
    tsb: r1(p.tsb),
  }));
  return { estado: "ok", historical, forecast };
}

function r1(x: number): number {
  return Math.round(x * 10) / 10;
}

/**
 * El TSS estimado de lo puesto entre `fromIso` y `toIso`, por fecha (el camino
 * sin `cargaPorDia` de `getAthletePmcForecast`). `null` si la lectura falla:
 * sin la carga no hay previsión, no una previsión de descanso.
 */
async function cargaDeLoPuesto(
  supabase: SC,
  athleteId: string,
  fromIso: string,
  toIso: string,
): Promise<Map<string, number> | null> {
  const [assignmentsRes, thresholds] = await Promise.all([
    supabase
      .from("workout_assignments")
      .select(
        `
        scheduled_date,
        workouts (
          structure,
          workout_blocks ( structure, disciplines ( code ) )
        ),
        workout_sessions!workout_assignments_session_id_fkey (
          disciplines ( code )
        ),
        microcycles!inner (
          mesocycles!inner (
            periodizations!inner ( athlete_id )
          )
        )
      `,
      )
      .gte("scheduled_date", fromIso)
      .lte("scheduled_date", toIso)
      .eq("microcycles.mesocycles.periodizations.athlete_id", athleteId),
    // Los umbrales no se usan en la fórmula relativa, pero forman parte de la
    // API de `estimatePlannedTss`.
    getAthleteThresholds(supabase, athleteId),
  ]);

  const { data, error } = assignmentsRes;
  if (error) {
    console.error("[metrics-sql.getAthletePmcForecast]", error);
    return null;
  }

  // Estimar TSS por assignment y agregar por fecha.
  const plannedByDate = new Map<string, number>();
  for (const row of (data ?? []) as unknown as FutureAssignmentRow[]) {
    if (!row.workouts) continue;
    // Coalesce: usa workouts.structure si es válida; si no, cae a
    // workout_blocks.structure (con las familias de bloques la estructura
    // puede vivir solo en el bloque, `d8e2e69`).
    const structure = isValidStructure(row.workouts.structure)
      ? (row.workouts.structure as WorkoutStructure)
      : isValidStructure(row.workouts.workout_blocks?.structure)
        ? (row.workouts.workout_blocks!.structure as WorkoutStructure)
        : null;
    const discipline =
      asDiscipline(row.workouts.workout_blocks?.disciplines?.code) ??
      asDiscipline(row.workout_sessions?.disciplines?.code);
    if (!structure) continue;
    const tss = estimatePlannedTss(structure, discipline, thresholds);
    if (tss == null || tss <= 0) continue;
    const date = row.scheduled_date.slice(0, 10);
    plannedByDate.set(date, (plannedByDate.get(date) ?? 0) + tss);
  }
  return plannedByDate;
}
