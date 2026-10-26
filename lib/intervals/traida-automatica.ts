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
 *  · **La carga cuenta en el acto con la de intervals.icu** (`icu_training_load`,
 *    `TSS_RESPALDO_CARGA_INTERVALS`): el recálculo con NUESTROS umbrales
 *    (`backfillTssForAthlete`) lee umbrales por la RLS y aquí no se puede. Se
 *    hace al pulsar «Traer actividades» o «Recalcular TSS».
 *  · **El detalle, solo de carreras y bicis** (26-oct): sus streams y vueltas
 *    (`pedirDetalleIcu`, dos llamadas a su API por actividad, como mucho
 *    `DETALLE_SIN_SESION_POR_ATLETA` por pasada y solo de las que aún no los
 *    tienen) por la RPC `icu_traida_detalle` (migración 20261026160000). De
 *    ahí salen los picos de ritmo y la MMP, igual que de lo que trae el botón.
 *    Sin la migración, no se piden.
 *
 * La credencial es la clave del entrenador (`INTERVALS_ICU_API_KEY`): sin
 * sesión no se puede leer el token OAuth de cada atleta (su RPC comprueba
 * quién pregunta). Vale para todo atleta que haya aceptado al entrenador como
 * coach EN intervals.icu.
 *
 * Idempotente: cada actividad se guarda por su id (`on conflict`), y dos
 * pasadas del cron no se pisan (`icu_traida_turno`). Un atleta que falla no
 * tumba a los demás: su fallo va en su línea del resultado.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database, Json } from "@/lib/database.types";
import { deActividadIcu, fetchIcuActivities, type IcuActividadTraida, type RawIcuActivity } from "@/lib/intervals/activities";
import type { IcuCredential } from "@/lib/intervals/auth";
import { icuGet } from "@/lib/intervals/http";
import { pedirDetalleIcu, picoDeVatios } from "@/lib/intervals/detalle";
import { sportToDiscipline } from "@/lib/actividades/discipline";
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
 * El detalle (streams y vueltas) de las carreras y bicis traídas que aún no lo
 * tienen, por la RPC con secreto. Devuelve a cuántas se les guardó. Nunca lanza;
 * sin la migración no pide nada a su API.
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
      if (g.data === true) guardadas++;
    }
    return guardadas;
  } catch (e) {
    console.error("[icu.traida] detalle", e instanceof Error ? e.message : "error");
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
      recibidas: number;
      deStrava: number;
      guardadas: number;
      /** Los ids de intervals.icu de lo guardado (lo de Strava no está). */
      ids: string[];
      /** Carreras y bicis a las que se les guardó el detalle (streams) en esta pasada. */
      conDetalle: number;
    }
  | { athleteId: string; ok: false; motivo: string };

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

/** Trae y guarda la ventana de UN atleta. Nunca lanza. */
export async function traerDelAtletaSinSesion(input: {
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
}): Promise<ResultadoDelAtleta> {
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
    if (!traida.ok) return { athleteId, ok: false, motivo: `intervals.icu: ${traida.message}` };
    const propias = traida.data.filter((t) => !esDeStrava(t));
    const g = await guardar(input.supabase, input.secreto, athleteId, propias);
    if (!g.ok) return { athleteId, ok: false, motivo: g.motivo };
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
    return {
      athleteId,
      ok: true,
      recibidas: traida.data.length,
      deStrava: traida.data.length - propias.length,
      guardadas: g.guardadas,
      ids: propias.map((t) => t.fila.id),
      conDetalle,
    };
  } catch (e) {
    return { athleteId, ok: false, motivo: e instanceof Error ? e.message : "error desconocido" };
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
  credential: IcuCredential;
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
      const r = await traerDelAtletaSinSesion({
        supabase,
        secreto,
        athleteId: a.athlete_id,
        icuAthleteId: a.icu_athlete_id,
        credential: input.credential,
        dias: input.dias,
        hoy: input.hoy,
        fetchImpl: input.fetchImpl,
      });
      if (!r.ok) console.error("[icu.cron]", a.athlete_id, r.motivo);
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
      if (!raw && a.actividadId && input.credential) {
        const r = await icuGet<RawIcuActivity>(
          `/api/v1/activity/${encodeURIComponent(a.actividadId)}`,
          input.credential,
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
