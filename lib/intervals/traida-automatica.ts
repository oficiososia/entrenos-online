import "server-only";

/**
 * LA TRAÍDA AUTOMÁTICA de intervals.icu: lo que corre SIN sesión de usuario —
 * el cron de Vercel (`app/api/cron/intervals/route.ts`) y el webhook de
 * intervals.icu (`app/api/intervals/webhook/route.ts`). Su traída por atleta
 * (`traerDelAtletaSinSesion`) es también la de «traer al momento»
 * (`traer-al-momento.ts`), al abrir una pantalla de las dos apps.
 *
 * Sin sesión, la RLS no deja escribir nada, y la app no usa la clave de
 * servicio en runtime (a propósito: `lib/supabase/no-service-role-in-runtime.test.ts`).
 * Por eso se guarda por las RPC SECURITY DEFINER con secreto de la migración
 * `20261024170000_icu_traida_automatica.sql` (`icu_traida_*`), que validan el
 * secreto `ICU_TRAIDA_DB_SECRET` contra su sha256 en `private.webhook_secrets`.
 *
 * Lo que hace es lo mismo que el botón (`traer-actividades.ts`) y con las
 * mismas piezas: `fetchIcuActivities`/`deActividadIcu` para traer y mapear,
 * `esDeStrava` para descartar lo que vino de Strava, y la lectura única
 * (`leerActividades`) para contar. Dos diferencias, las dos por no tener
 * sesión:
 *
 *  · **La carga, la NUESTRA, en el acto** (28-oct-2026): TSS y ECO con los
 *    umbrales del atleta de cada día y la misma función que el botón
 *    (`cargaDeActividad`, lib/actividades/eco-de-actividad.ts), con los
 *    streams guardados si los hay (`cargaSinSesion`). Los umbrales y los
 *    streams se leen, y la carga se guarda, por dos RPC con el secreto
 *    (`icu_traida_contexto_carga`, `icu_traida_carga`, migración
 *    20261028140000). Nunca la carga de intervals.icu. Sin la migración, la
 *    actividad se queda sin TSS hasta «Traer actividades» o «Recalcular TSS».
 *  · **El detalle, solo de carreras y bicis** (26-oct): sus streams y vueltas
 *    (`pedirDetalleIcu`, dos llamadas a su API por actividad, como mucho
 *    `DETALLE_SIN_SESION_POR_ATLETA` por pasada y solo de las que aún no los
 *    tienen) por la RPC `icu_traida_detalle` (migración 20261026160000). De
 *    ahí salen los picos de ritmo y la MMP, igual que de lo que trae el botón.
 *    Sin la migración, no se piden. Con los mismos streams se guarda la TRAZA
 *    RESUMIDA de la actividad (`trazaParaGuardar`, la misma función que con
 *    sesión) por la RPC `icu_traida_traza` (migración 20261118110000); sin
 *    ella, el detalle se guarda igual y la traza no.
 *  · **Los segmentos** (18-nov): al acabar la traída de cada atleta se miden
 *    sus trazas de las últimas 48 h contra sus segmentos y los de su entrenador
 *    (`segmentosSinSesion`, `lib/segmentos/sin-sesion.ts`; migración
 *    20261119100000). Un atleta sin segmentos cuesta una llamada; sin la
 *    migración, nada.
 *
 * La credencial es el permiso de CADA atleta (`token-sin-sesion.ts`); la clave
 * del entrenador queda para emparejar.
 *
 * Cada pasada dice QUÉ pasó con cada atleta (`resultado-de-la-traida.ts`: N
 * importadas, nada nuevo, sin permiso, permiso rechazado, fallo de
 * intervals.icu, fallo nuestro) y lo deja apuntado (`apuntar-resultado.ts`),
 * que es de donde sale el aviso al entrenador. Del 21 al 27-dic-2026 «sin
 * permiso» acababa como si todo fuera bien, y nadie se enteró.
 *
 * Idempotente: cada actividad se guarda por su id (`on conflict`), y dos
 * pasadas del cron no se pisan (`icu_traida_turno`). Un atleta que falla no
 * tumba a los demás: su fallo va en su línea del resultado.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database, Json } from "@/lib/database.types";
import { deActividadIcu, fetchIcuActivities, type IcuActividadTraida, type RawIcuActivity } from "@/lib/intervals/activities";
import type { IcuCredential } from "@/lib/intervals/auth";
import { apuntarResultado, idsConocidos } from "@/lib/intervals/apuntar-resultado";
import { resultadoDelFalloDeIcu, type ResultadoConExito, type ResultadoSinExito } from "@/lib/intervals/resultado-de-la-traida";
import type { CredencialPorAtleta, PermisoPorAtleta } from "@/lib/intervals/token-sin-sesion";
import { icuGet } from "@/lib/intervals/http";
import { pedirDetalleIcu, picoDeVatios } from "@/lib/intervals/detalle";
import { sportToDiscipline } from "@/lib/actividades/discipline";
import { cargaDeActividad } from "@/lib/actividades/eco-de-actividad";
import type { PhysiologyThresholds } from "@/lib/actividades/metrics";
import {
  conLaTemporada,
  umbralesVigentes,
  type FotoDeUmbrales,
  type UmbralesDeUnaTemporada,
} from "@/lib/actividades/metrics-sql";
import { serieDeStreams } from "@/lib/actividades/serie";
import type { StreamsCompactos } from "@/lib/actividades/streams";
import { trazaParaGuardar } from "@/lib/actividades/traza-resumida";
import { segmentosSinSesion } from "@/lib/segmentos/sin-sesion";
import { emparejarPendientes, puertoSinSesion } from "@/lib/intervals/emparejado-automatico";
import { esDeStrava, ventanaDeDias } from "@/lib/intervals/traer-actividades";

/** El cliente sin sesión (anon): solo llama a las RPC con secreto. */
type ClienteSinSesion = Pick<SupabaseClient<Database>, "rpc">;

/** Actividades por atleta y pasada a las que, como mucho, se les pide el detalle. */
export const DETALLE_SIN_SESION_POR_ATLETA = 10;
/** Los deportes cuyo detalle da picos: el ritmo (carrera) y la potencia (bici). */
const DISCIPLINAS_CON_PICOS = new Set(["carrera", "ciclismo"]);

/** ¿El error es que la función de la migración aún no existe? Pura. */
function faltaFuncion(error: { code?: string | null; message?: string | null }, nombre: string): boolean {
  return error.code === "PGRST202" || error.code === "42883" || (error.message ?? "").includes(nombre);
}

/** De lo traído, las carreras y bicis, de la más reciente a la más vieja. Pura. */
export function idsConPicos(traidas: readonly IcuActividadTraida[]): string[] {
  return traidas
    .filter((t) => DISCIPLINAS_CON_PICOS.has(sportToDiscipline(t.fila.type) ?? ""))
    .sort((a, b) => b.fila.start_date_local.localeCompare(a.fila.start_date_local))
    .map((t) => t.fila.id);
}

/**
 * La traza resumida de UNA actividad recién traída, por la RPC con secreto.
 * Accesoria: un fallo se registra y la traída sigue; sin la migración
 * 20261118110000 no hace nada. Devuelve si la guardó.
 */
export async function trazaSinSesion(input: {
  supabase: ClienteSinSesion;
  secreto: string;
  athleteId: string;
  actividad: Pick<IcuActividadTraida["fila"], "id" | "type" | "trainer">;
  streams: StreamsCompactos | null;
}): Promise<boolean> {
  const fila = trazaParaGuardar({
    actividadId: input.actividad.id,
    athleteId: input.athleteId,
    tipo: input.actividad.type,
    rodillo: input.actividad.trainer,
    serie: serieDeStreams(input.streams),
  });
  if (!fila) return false;
  const g = await input.supabase.rpc("icu_traida_traza", {
    p_secret: input.secreto,
    p_athlete_id: input.athleteId,
    p_activity_id: input.actividad.id,
    p_traza: fila as unknown as Json,
  });
  if (g.error) {
    if (!faltaFuncion(g.error, "icu_traida_traza")) console.error("[icu.traida] traza", input.actividad.id, g.error.message);
    return false;
  }
  return g.data === true;
}

/**
 * El detalle (streams y vueltas) de las carreras y bicis traídas que aún no lo
 * tienen, por la RPC con secreto, y con sus streams, su traza resumida.
 * Devuelve a cuántas se les guardó el detalle. Nunca lanza; sin la migración no
 * pide nada a su API.
 */
export async function detalleSinSesion(input: {
  supabase: ClienteSinSesion;
  secreto: string;
  athleteId: string;
  traidas: readonly IcuActividadTraida[];
  credential: IcuCredential;
  fetchImpl?: typeof fetch;
}): Promise<number> {
  const candidatas = idsConPicos(input.traidas);
  if (candidatas.length === 0) return 0;
  try {
    const sin = await input.supabase.rpc("icu_traida_sin_streams", {
      p_secret: input.secreto,
      p_athlete_id: input.athleteId,
      p_ids: candidatas,
    });
    if (sin.error) {
      if (!faltaFuncion(sin.error, "icu_traida_sin_streams")) console.error("[icu.traida] sin streams", sin.error.message);
      return 0;
    }
    const faltan = new Set((Array.isArray(sin.data) ? sin.data : []) as string[]);
    const pendientes = candidatas.filter((id) => faltan.has(id)).slice(0, DETALLE_SIN_SESION_POR_ATLETA);
    let guardadas = 0;
    for (const id of pendientes) {
      const d = await pedirDetalleIcu({ icuActivityId: id, credential: input.credential, fetchImpl: input.fetchImpl });
      if (!d.ok || (!d.streams && !d.vueltas)) continue;
      const pico = picoDeVatios(d.streams);
      const g = await input.supabase.rpc("icu_traida_detalle", {
        p_secret: input.secreto,
        p_athlete_id: input.athleteId,
        p_activity_id: id,
        p_streams: (d.streams ?? null) as unknown as Json,
        p_laps: (d.vueltas ?? null) as unknown as Json,
        p_max_watts: pico > 0 ? Math.round(pico) : undefined,
      });
      if (g.error) {
        console.error("[icu.traida] detalle", id, g.error.message);
        continue;
      }
      if (g.data !== true) continue;
      guardadas++;
      const actividad = input.traidas.find((t) => t.fila.id === id)?.fila;
      if (actividad && d.streams) {
        await trazaSinSesion({ supabase: input.supabase, secreto: input.secreto, athleteId: input.athleteId, actividad, streams: d.streams });
      }
    }
    return guardadas;
  } catch (e) {
    console.error("[icu.traida] detalle", e instanceof Error ? e.message : "error");
    return 0;
  }
}

/** Lo que devuelve `icu_traida_contexto_carga`: umbrales, fotos, temporadas y streams. */
export interface ContextoDeCarga {
  actuales: Record<string, unknown> | null;
  fotos: Array<Record<string, unknown>>;
  temporadas: Array<Record<string, unknown>>;
  streams: Record<string, StreamsCompactos | null>;
}

const n = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const umbralesDe = (f: Record<string, unknown> | null | undefined): PhysiologyThresholds => ({
  ftpWatts: n(f?.ftp_watts),
  thresholdHr: n(f?.threshold_hr),
  maxHr: n(f?.max_hr),
  thresholdPaceSPerKm: n(f?.threshold_pace_s_per_km),
  cssSwimSPer100m: n(f?.css_swim_s_per_100m),
});

/**
 * La carga NUESTRA de lo traído (TSS, IF, ECO, base y motivo), con los
 * umbrales del día de cada actividad —la misma regla que `getUmbralesPorFecha`:
 * la foto vigente y, encima, la temporada que lo cubra— y sus streams. Pura.
 */
export function cargasParaGuardar(
  traidas: readonly IcuActividadTraida[],
  ctx: ContextoDeCarga,
): Array<{ id: string; tss: number | null; if_factor: number | null; eco: number | null; carga_base: string | null; carga_motivo: string | null }> {
  const actuales = umbralesDe(ctx.actuales);
  const fotos: FotoDeUmbrales[] = (ctx.fotos ?? []).map((f) => ({ validFrom: String(f.valid_from).slice(0, 10), ...umbralesDe(f) }));
  const temporadas: UmbralesDeUnaTemporada[] = (ctx.temporadas ?? []).map((t) => ({
    desde: String(t.desde).slice(0, 10),
    hasta: String(t.hasta).slice(0, 10),
    ...umbralesDe(t),
  }));
  return traidas.map(({ fila }) => {
    const dia = fila.start_date_local.slice(0, 10);
    const c = cargaDeActividad(
      {
        sportType: fila.type,
        movingTimeS: fila.moving_time_s,
        distanceM: fila.distance_m,
        averageHeartrate: fila.average_heartrate,
        weightedAverageWatts: fila.weighted_average_watts,
        averageWatts: fila.average_watts,
      },
      conLaTemporada(umbralesVigentes(fotos, dia, actuales), temporadas, dia),
      ctx.streams?.[fila.id] ?? null,
    );
    return { id: fila.id, tss: c.tss, if_factor: c.ifFactor, eco: c.eco, carga_base: c.etiquetaBase, carga_motivo: c.motivo };
  });
}

/**
 * Calcula y guarda la carga NUESTRA de lo traído de un atleta por las RPC con
 * secreto. Devuelve a cuántas se les guardó. Nunca lanza; sin la migración,
 * no guarda nada (y no es un error).
 */
export async function cargaSinSesion(input: {
  supabase: ClienteSinSesion;
  secreto: string;
  athleteId: string;
  traidas: readonly IcuActividadTraida[];
}): Promise<number> {
  if (input.traidas.length === 0) return 0;
  try {
    const ctx = await input.supabase.rpc("icu_traida_contexto_carga", {
      p_secret: input.secreto,
      p_athlete_id: input.athleteId,
      p_ids: input.traidas.map((t) => t.fila.id),
    });
    if (ctx.error) {
      if (!faltaFuncion(ctx.error, "icu_traida_contexto_carga")) console.error("[icu.traida] contexto de carga", ctx.error.message);
      return 0;
    }
    const cargas = cargasParaGuardar(input.traidas, ctx.data as unknown as ContextoDeCarga);
    const g = await input.supabase.rpc("icu_traida_carga", {
      p_secret: input.secreto,
      p_athlete_id: input.athleteId,
      p_cargas: cargas as unknown as Json,
    });
    if (g.error) {
      if (!faltaFuncion(g.error, "icu_traida_carga")) console.error("[icu.traida] carga", g.error.message);
      return 0;
    }
    return typeof g.data === "number" ? g.data : 0;
  } catch (e) {
    console.error("[icu.traida] carga", e instanceof Error ? e.message : "error");
    return 0;
  }
}

/** Días hacia atrás del cron: cubre un fin de semana sin traer y una corrección tardía. */
export const DIAS_DEL_CRON = 7;
/** Vida del turno del cron, en segundos (más que su `maxDuration`). */
export const TURNO_S = 15 * 60;

/** Compara el secreto en tiempo constante (no da pistas por lo que tarda). Pura. */
export function secretoValido(recibido: string | null | undefined, esperado: string | null | undefined): boolean {
  if (!recibido || !esperado) return false;
  const a = new TextEncoder().encode(recibido);
  const b = new TextEncoder().encode(esperado);
  let diferencia = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) diferencia |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diferencia === 0;
}

/** Lo traído → lo que reciben las RPC (filas de `intervals_activities` y sus zonas). Pura. */
export function filasParaGuardar(traidas: readonly IcuActividadTraida[]): {
  filas: Array<Record<string, unknown>>;
  zonas: Array<Record<string, unknown>>;
} {
  return {
    filas: traidas.map((t) => ({ ...t.fila, ...t.extra })),
    zonas: traidas
      .filter((t) => t.zonas.hr_zone_buckets || t.zonas.power_zone_buckets || t.zonas.pace_zone_times)
      .map((t) => ({ activity_id: t.fila.id, ...t.zonas })),
  };
}

export type ResultadoDelAtleta =
  | {
      athleteId: string;
      ok: true;
      resultado: ResultadoConExito;
      recibidas: number;
      deStrava: number;
      /** Filas escritas: las nuevas y las que ya estaban en la ventana. */
      guardadas: number;
      /** Las que no estaban. Sin la migración 20261228100000 no se sabe: cuenta las guardadas. */
      nuevas: number;
      /** Los ids de intervals.icu de lo guardado (lo de Strava no está). */
      ids: string[];
      /** Carreras y bicis a las que se les guardó el detalle (streams) en esta pasada. */
      conDetalle: number;
      /** Actividades a las que se les guardó la carga NUESTRA (TSS/ECO o su motivo). */
      conCarga: number;
    }
  | {
      athleteId: string;
      ok: false;
      resultado: ResultadoSinExito;
      /** El detalle, para quien llama. Puede traer texto de su API: NO va a los registros. */
      motivo: string;
      /** El código HTTP de intervals.icu, si contestó. */
      http?: number;
    };

/** Guarda lo traído de un atleta por la RPC. `guardadas` = filas escritas. */
async function guardar(
  supabase: ClienteSinSesion,
  secreto: string,
  athleteId: string,
  traidas: readonly IcuActividadTraida[],
): Promise<{ ok: true; guardadas: number } | { ok: false; motivo: string }> {
  if (traidas.length === 0) return { ok: true, guardadas: 0 };
  const { filas, zonas } = filasParaGuardar(traidas);
  const { data, error } = await supabase.rpc("icu_traida_guardar", {
    p_secret: secreto,
    p_athlete_id: athleteId,
    p_filas: filas as unknown as Json,
    p_zonas: zonas as unknown as Json,
  });
  if (error) return { ok: false, motivo: `base: ${error.message}` };
  return { ok: true, guardadas: typeof data === "number" ? data : traidas.length };
}

interface EntradaDelAtleta {
  supabase: ClienteSinSesion;
  secreto: string;
  athleteId: string;
  icuAthleteId: string;
  credential: IcuCredential;
  dias?: number;
  hoy?: Date;
  fetchImpl?: typeof fetch;
  /** Pedir el detalle de carreras y bicis (sí por defecto). */
  conDetalle?: boolean;
}

/** Trae y guarda la ventana de UN atleta, y apunta cómo ha ido. Nunca lanza. */
export async function traerDelAtletaSinSesion(input: EntradaDelAtleta): Promise<ResultadoDelAtleta> {
  const r = await traerYGuardar(input);
  await apuntarResultado(input.supabase, input.secreto, input.athleteId, r.resultado);
  return r;
}

async function traerYGuardar(input: EntradaDelAtleta): Promise<ResultadoDelAtleta> {
  const { athleteId } = input;
  try {
    const ventana = ventanaDeDias(input.hoy ?? new Date(), input.dias ?? DIAS_DEL_CRON);
    const traida = await fetchIcuActivities({
      icuAthleteId: input.icuAthleteId,
      athleteId,
      credential: input.credential,
      oldest: ventana.oldest,
      newest: ventana.newest,
      fetchImpl: input.fetchImpl,
    });
    if (!traida.ok) {
      return {
        athleteId,
        ok: false,
        resultado: resultadoDelFalloDeIcu(traida.reason),
        motivo: `intervals.icu: ${traida.message}`,
        ...(traida.status ? { http: traida.status } : {}),
      };
    }
    const propias = traida.data.filter((t) => !esDeStrava(t));
    const ids = propias.map((t) => t.fila.id);
    // Antes de guardar: después ya estarían todas.
    const conocidas = await idsConocidos(input.supabase, input.secreto, athleteId, ids);
    const g = await guardar(input.supabase, input.secreto, athleteId, propias);
    if (!g.ok) return { athleteId, ok: false, resultado: "error_nexo", motivo: g.motivo };
    const nuevas = conocidas ? ids.filter((id) => !conocidas.has(id)).length : g.guardadas;
    const conDetalle =
      input.conDetalle === false
        ? 0
        : await detalleSinSesion({
            supabase: input.supabase,
            secreto: input.secreto,
            athleteId,
            traidas: propias,
            credential: input.credential,
            fetchImpl: input.fetchImpl,
          });
    // La carga, DESPUÉS del detalle: así entran los streams recién guardados.
    const conCarga = await cargaSinSesion({ supabase: input.supabase, secreto: input.secreto, athleteId, traidas: propias });
    // Los pasos por sus segmentos, DESPUÉS del detalle: así entran las trazas recién guardadas (y las que quedaran sin medir).
    await segmentosSinSesion({ supabase: input.supabase, secreto: input.secreto, athleteId, hoy: input.hoy });
    return {
      athleteId,
      ok: true,
      resultado: nuevas > 0 ? "importadas" : "nada_nuevo",
      recibidas: traida.data.length,
      deStrava: traida.data.length - propias.length,
      guardadas: g.guardadas,
      nuevas,
      ids,
      conDetalle,
      conCarga,
    };
  } catch (e) {
    return { athleteId, ok: false, resultado: "error_nexo", motivo: e instanceof Error ? e.message : "error desconocido" };
  }
}

export type ResultadoDelCron =
  | { ok: true; atletas: ResultadoDelAtleta[]; /** Emparejados solos en esta pasada. */ emparejados: number }
  | { ok: false; motivo: "ocupado" | "base"; mensaje: string };

/**
 * Una pasada del cron: primero EMPAREJA a quien ya aparece en la lista del
 * entrenador de intervals.icu y sigue sin id (`emparejarPendientes`: el
 * respaldo del «Ya lo he hecho» del atleta, que es el camino principal), y
 * luego trae a todos los emparejados, uno a uno (la cuota de su API es por
 * usuario y día; en serie no se dispara), con el turno tomado. Un fallo al
 * emparejar no impide traer.
 */
export async function pasadaDelCron(input: {
  supabase: ClienteSinSesion;
  secreto: string;
  /** La clave del entrenador: SOLO para emparejar (la lista de sus atletas) y de respaldo sin la migración del token. */
  credential: IcuCredential;
  /**
   * Con qué se le trae a cada atleta: su permiso (`permisoSinSesion`,
   * lib/intervals/token-sin-sesion.ts). Sin esto, la `credential` de arriba
   * para todos, como antes de la revisión del 20-dic.
   */
  permisoDe?: PermisoPorAtleta;
  dias?: number;
  hoy?: Date;
  fetchImpl?: typeof fetch;
  /** Inyectable para los tests; por defecto `emparejarPendientes`. */
  emparejar?: typeof emparejarPendientes;
}): Promise<ResultadoDelCron> {
  const { supabase, secreto } = input;
  const turno = await supabase.rpc("icu_traida_turno", { p_secret: secreto, p_segundos: TURNO_S });
  if (turno.error) return { ok: false, motivo: "base", mensaje: turno.error.message };
  if (turno.data !== true) return { ok: false, motivo: "ocupado", mensaje: "Otra pasada sigue en marcha." };

  try {
    let emparejados = 0;
    if (input.credential.kind === "coach-key") {
      const emp = await (input.emparejar ?? emparejarPendientes)({
        puerto: puertoSinSesion(supabase, secreto),
        apiKey: input.credential.apiKey,
        fetchImpl: input.fetchImpl,
      });
      if (emp.ok) emparejados = emp.atletas.filter((a) => a.desenlace === "emparejado").length;
      else console.error("[icu.cron] emparejar", emp.motivo === "intervals" ? emp.reason : emp.motivo);
    }

    const lista = await supabase.rpc("icu_traida_atletas", { p_secret: secreto });
    if (lista.error) return { ok: false, motivo: "base", mensaje: lista.error.message };
    const atletas = (Array.isArray(lista.data) ? lista.data : []) as Array<{ athlete_id: string; icu_athlete_id: string }>;

    const resultados: ResultadoDelAtleta[] = [];
    for (const a of atletas) {
      const permiso = input.permisoDe ? await input.permisoDe(a.athlete_id) : ({ estado: "ok", credential: input.credential } as const);
      if (permiso.estado !== "ok") {
        // Sin su permiso no se le habla (condiciones de intervals.icu, 31-dic-2026).
        const resultado = permiso.estado === "sin_permiso" ? "sin_permiso" : "error_nexo";
        await apuntarResultado(supabase, secreto, a.athlete_id, resultado);
        console.error("[icu.cron]", a.athlete_id, resultado);
        resultados.push({ athleteId: a.athlete_id, ok: false, resultado, motivo: resultado });
        continue;
      }
      const r = await traerDelAtletaSinSesion({
        supabase,
        secreto,
        athleteId: a.athlete_id,
        icuAthleteId: a.icu_athlete_id,
        credential: permiso.credential,
        dias: input.dias,
        hoy: input.hoy,
        fetchImpl: input.fetchImpl,
      });
      if (!r.ok) console.error("[icu.cron]", a.athlete_id, r.resultado, r.http ?? "");
      resultados.push(r);
    }
    return { ok: true, atletas: resultados, emparejados };
  } finally {
    const { error } = await supabase.rpc("icu_traida_turno", { p_secret: secreto, p_segundos: 0, p_soltar: true });
    if (error) console.error("[icu.cron] soltar el turno", error.message);
  }
}

/* ----------------------------------------------------------- El webhook */

/**
 * Lo que manda intervals.icu (su cookbook del foro, leído el 24-oct-2026):
 * `{ secret, events: [{ athlete_id, type, timestamp, activity? }] }`.
 */
export interface CuerpoWebhookIcu {
  secret?: unknown;
  events?: unknown;
}

interface EventoIcu {
  athlete_id?: unknown;
  type?: unknown;
  activity?: unknown;
}

/** Los eventos que traen o anuncian una actividad nueva o rehecha. */
export const EVENTOS_DE_ACTIVIDAD: readonly string[] = ["ACTIVITY_UPLOADED", "ACTIVITY_ANALYZED"];

/** Las actividades a guardar de un cuerpo de webhook, por atleta de intervals.icu. Pura. */
export function actividadesDelWebhook(cuerpo: CuerpoWebhookIcu): Array<{
  icuAthleteId: string;
  /** La actividad si vino dentro; si no, su id para pedirla. */
  actividad: RawIcuActivity | null;
  actividadId: string | null;
}> {
  const eventos = Array.isArray(cuerpo.events) ? (cuerpo.events as EventoIcu[]) : [];
  const out: Array<{ icuAthleteId: string; actividad: RawIcuActivity | null; actividadId: string | null }> = [];
  const vistas = new Set<string>();
  for (const e of eventos) {
    if (typeof e?.type !== "string" || !EVENTOS_DE_ACTIVIDAD.includes(e.type)) continue;
    const atleta = typeof e.athlete_id === "string" ? e.athlete_id.trim() : typeof e.athlete_id === "number" ? `i${e.athlete_id}` : "";
    if (!atleta) continue;
    const act = e.activity && typeof e.activity === "object" ? (e.activity as RawIcuActivity) : null;
    const id = act && (typeof act.id === "string" || typeof act.id === "number") ? String(act.id) : null;
    // UPLOADED y ANALYZED de la misma actividad llegan juntos a menudo: una vez basta.
    const clave = `${atleta}|${id ?? "?"}`;
    if (id && vistas.has(clave)) continue;
    vistas.add(clave);
    out.push({ icuAthleteId: atleta, actividad: act && act.start_date_local ? act : null, actividadId: id });
  }
  return out;
}

/**
 * Procesa un webhook YA verificado: cada actividad se resuelve a nuestro
 * atleta, se completa si vino sin datos (`GET /api/v1/activity/{id}`) y se
 * guarda. Devuelve una línea por actividad; nunca lanza.
 */
export async function procesarWebhook(input: {
  supabase: ClienteSinSesion;
  secreto: string;
  credential: IcuCredential | null;
  /** El token de cada atleta para completar la actividad; sin esto, `credential` para todos. */
  credencialDe?: CredencialPorAtleta;
  cuerpo: CuerpoWebhookIcu;
  fetchImpl?: typeof fetch;
}): Promise<Array<{ actividadId: string | null; ok: boolean; motivo?: string }>> {
  const out: Array<{ actividadId: string | null; ok: boolean; motivo?: string }> = [];
  for (const a of actividadesDelWebhook(input.cuerpo)) {
    try {
      const res = await input.supabase.rpc("icu_traida_resolver", {
        p_secret: input.secreto,
        p_icu_athlete_id: a.icuAthleteId,
      });
      if (res.error) {
        out.push({ actividadId: a.actividadId, ok: false, motivo: `base: ${res.error.message}` });
        continue;
      }
      const athleteId = typeof res.data === "string" ? res.data : null;
      if (!athleteId) {
        out.push({ actividadId: a.actividadId, ok: false, motivo: "atleta desconocido" });
        continue;
      }

      let raw = a.actividad;
      const credential = raw || !a.actividadId ? null : input.credencialDe ? await input.credencialDe(athleteId) : input.credential;
      if (!raw && a.actividadId && credential) {
        const r = await icuGet<RawIcuActivity>(
          `/api/v1/activity/${encodeURIComponent(a.actividadId)}`,
          credential,
          input.fetchImpl,
        );
        raw = r.ok ? r.data : null;
      }
      const traida = raw ? deActividadIcu(raw, athleteId) : null;
      if (!traida) {
        out.push({ actividadId: a.actividadId, ok: false, motivo: "sin datos de la actividad" });
        continue;
      }
      if (esDeStrava(traida)) {
        out.push({ actividadId: a.actividadId, ok: true, motivo: "de Strava: no se guarda" });
        continue;
      }
      const g = await guardar(input.supabase, input.secreto, athleteId, [traida]);
      out.push(g.ok ? { actividadId: a.actividadId, ok: true } : { actividadId: a.actividadId, ok: false, motivo: g.motivo });
    } catch (e) {
      out.push({ actividadId: a.actividadId, ok: false, motivo: e instanceof Error ? e.message : "error" });
    }
  }
  return out;
}
