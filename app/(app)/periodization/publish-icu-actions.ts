"use server";

/**
 * publish-icu-actions.ts — publicar una semana del plan en intervals.icu, que
 * a su vez la empuja al reloj del atleta (Garmin, COROS, Wahoo, Suunto, Zwift),
 * y leer el estado de cada sesión allí (publicada / cambiada / pendiente /
 * error).
 *
 * Por qué esta vía y no TrainingPeaks: TrainingPeaks no tiene ninguna forma de
 * auto-servicio de colocar un plan en el calendario. Garmin reabrió su programa
 * de desarrolladores el 21-oct-2026 y la conexión directa (Training API) está
 * diseñada en docs/specs/apis-integracion/garmin/; hasta que exista, y para
 * COROS, Wahoo, Suunto y Zwift después, la vía es esta.
 *
 * Fina a propósito (docs/ESTRUCTURA.md): auth + lee de la BD + delega. Cada
 * sesión se compone con `lib/publish/eventos-de-la-semana.ts` —el MISMO
 * compositor de «Copiar», y el mismo que usa «Mandar a mi reloj» del atleta—,
 * el evento con `lib/publish/icu-payload.ts` (puro, testeado), la llamada HTTP
 * en `lib/publish/icu-client.ts` y el estado en `lib/publish/estado-en-icu.ts`.
 */

import { getCurrentCoach, requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fetchPeriodizationById } from "@/lib/periodization/queries";
import { sesionesDeLosEventos, type IcuEvent } from "@/lib/publish/icu-payload";
import { borrarEventoDeIcu, leerEventosDeIcu, publishWeekToIcu } from "@/lib/publish/icu-client";
import { asignacionesEnIcu, sobrantesEnIcu } from "@/lib/publish/sobrantes-en-icu";
import { puedeQuitarSobrantes } from "@/lib/publish/sobrantes-en-icu-queries";
import { eventosDeLaSemana, LesionesIlegibles, type EstadosPorSesion } from "@/lib/publish/eventos-de-la-semana";
import { estadosDeLaSemana, estadosPorAsignacion, resumenDeEstados, type EstadoEnIcu } from "@/lib/publish/estado-en-icu";
import { fetchIcuLinkStatus } from "@/lib/intervals/queries";
import { resolveIcuCredential, SIN_CREDENCIAL_MENSAJE } from "@/lib/intervals/credentials";
import { avisoDeCadena } from "@/lib/intervals/platforms";
import { addDays, formatDate, hoyEnMadrid, parseDate } from "@/lib/periodization/utils";
import type { IcuCredential } from "@/lib/intervals/auth";

export type { EstadosPorSesion };

/** Lo que la UI necesita para decirle al entrenador qué ha pasado. */
export interface PublishWeekResult {
  ok: boolean;
  /** Mensaje listo para enseñar, siempre en cristiano. */
  message: string;
  published?: number;
  /** El estado de cada sesión tras publicar (las que no se pudieron componer, con su error). */
  sesiones?: EstadosPorSesion;
}

/** Lo que dice «Comprobar»: el estado de cada sesión SIN publicar nada. */
export type EstadoSemanaResult =
  | { ok: true; sesiones: EstadosPorSesion; resumen: string }
  | { ok: false; message: string; sinConexion?: boolean };

type Preparada =
  | { ok: false; message: string; sinConexion?: boolean }
  | {
      ok: true;
      athleteId: string;
      icuAthleteId: string;
      credential: IcuCredential;
      events: IcuEvent[];
      /** Las sesiones que no se pudieron componer: NO se publican (saldrían amputadas). */
      fallidas: EstadosPorSesion;
      aviso: string;
      lunes: string;
    };

/**
 * Lo común a publicar y a comprobar: el plan, el enlace con intervals.icu, la
 * credencial y los eventos de la semana compuestos con el compositor de
 * «Copiar».
 */
async function prepararSemana(periodizationId: string, microcycleId: string): Promise<Preparada> {
  const user = await getCurrentCoach();
  if (!user) return { ok: false, message: "No autenticado." };

  // La lectura pasa por RLS del coach: si el plan no es suyo, no hay plan.
  // `fetchPeriodizationById` LANZA ante un error real de Postgres; aquí se
  // traduce a un mensaje propio, distinto de «Plan no encontrado».
  let periodization;
  try {
    periodization = await fetchPeriodizationById(periodizationId);
  } catch (err) {
    console.error("[publish-icu] fetchPeriodizationById", err);
    return {
      ok: false,
      message: "No se pudo leer el plan (fallo temporal de la base de datos). Inténtalo de nuevo en unos segundos.",
    };
  }
  if (!periodization) return { ok: false, message: "Plan no encontrado." };

  const meso = periodization.mesocycles.find((m) => m.microcycles.some((mc) => mc.id === microcycleId));
  const microcycle = meso?.microcycles.find((mc) => mc.id === microcycleId);
  if (!meso || !microcycle) return { ok: false, message: "Semana no encontrada." };

  const icuLink = await fetchIcuLinkStatus(periodization.athlete.id);
  const icuAthleteId = icuLink.icuAthleteId;
  if (!icuAthleteId) {
    return {
      ok: false,
      sinConexion: true,
      message: "Este atleta no tiene id de intervals.icu. Añádelo en su ficha: lo ve en intervals.icu → Settings.",
    };
  }

  const { credential } = await resolveIcuCredential(periodization.athlete.id);
  if (!credential) return { ok: false, sinConexion: true, message: SIN_CREDENCIAL_MENSAJE };

  let compuesta: Awaited<ReturnType<typeof eventosDeLaSemana>>;
  try {
    compuesta = await eventosDeLaSemana(await createClient(), microcycle.assignments, meso.phase?.name ?? null, {
      athleteId: periodization.athlete.id,
      quien: "entrenador",
    });
  } catch (err) {
    if (err instanceof LesionesIlegibles) return { ok: false, message: err.message };
    throw err;
  }
  const { events, fallidas } = compuesta;

  return {
    ok: true,
    athleteId: periodization.athlete.id,
    icuAthleteId,
    credential,
    events,
    fallidas,
    aviso: avisoDeCadena(icuLink.estado),
    lunes: microcycle.week_start,
  };
}

/** `external_id` → id de asignación (los tramos de un brick, juntos: `estadosPorAsignacion`). */
function porAsignacion(estados: Map<string, EstadoEnIcu>, fallidas: EstadosPorSesion): EstadosPorSesion {
  return { ...fallidas, ...estadosPorAsignacion(estados) };
}

/**
 * Quita de su calendario, en esa semana y de hoy en adelante, los eventos
 * NUESTROS que sobran: sesiones borradas del plan y tramos viejos de un brick
 * (`sobrantesEnIcu`). Se mira en la base si la asignación sigue, con la RLS
 * del entrenador. Solo si quien publica es SU entrenador y nadie más publica
 * en ese calendario (`puedeQuitarSobrantes`): la asignación de otro no se ve
 * y parecería borrada. Nunca lanza ni tumba la publicación: ante la duda, no
 * se quita nada. Devuelve cuántos quitó.
 */
async function quitarLosQueSobran(
  prep: Extract<Preparada, { ok: true }>,
  publicados: readonly string[],
  fallidas: readonly string[],
): Promise<number> {
  try {
    const supabase = await createClient();
    if (!(await puedeQuitarSobrantes(supabase, prep.athleteId))) return 0;
    const lunes = prep.lunes;
    const domingo = formatDate(addDays(parseDate(lunes), 6));
    const leidos = await leerEventosDeIcu({ athleteId: prep.icuAthleteId, oldest: lunes, newest: domingo, credential: prep.credential });
    if (!leidos.ok) return 0;
    const ids = asignacionesEnIcu(leidos.eventos);
    if (ids.length === 0) return 0;
    const { data, error } = await supabase.from("workout_assignments").select("id").in("id", ids);
    if (error) return 0;
    const existentes = new Set(((data ?? []) as Array<{ id: string }>).map((r) => r.id));
    const sobran = sobrantesEnIcu({ enIcu: leidos.eventos, publicados, fallidas, existentes, hoy: hoyEnMadrid() });
    let quitadas = 0;
    for (const e of sobran) {
      if (await borrarEventoDeIcu({ athleteId: prep.icuAthleteId, eventId: e.id, credential: prep.credential })) quitadas += 1;
    }
    return quitadas;
  } catch (err) {
    console.error("[publish-icu] quitar sobrantes:", err);
    return 0;
  }
}

/**
 * Publica (o actualiza) la semana indicada en el calendario de intervals.icu
 * del atleta de esa periodización.
 *
 * Es idempotente: cada sesión viaja con un `external_id` estable, así que
 * volver a publicar una semana corregida ACTUALIZA sus eventos en vez de
 * duplicarlos. El entrenador puede darle las veces que quiera.
 */
export async function publishWeekToIntervalsIcu(
  periodizationId: string,
  microcycleId: string,
): Promise<PublishWeekResult> {
  await requireCoach();
  const prep = await prepararSemana(periodizationId, microcycleId);
  if (!prep.ok) return { ok: false, message: prep.message };
  const { events, fallidas } = prep;
  const nFallidas = Object.keys(fallidas).length;
  const noSeMandan = nFallidas > 0 ? ` ${nFallidas} sin publicar: no se pudieron componer.` : "";

  if (events.length === 0) {
    return {
      ok: false,
      message: nFallidas > 0 ? `No se pudo componer ninguna sesión.` : "Esta semana no tiene nada que publicar.",
      sesiones: fallidas,
    };
  }

  const result = await publishWeekToIcu({ athleteId: prep.icuAthleteId, events, credential: prep.credential });

  if (result.ok) {
    const quitadas = await quitarLosQueSobran(prep, events.map((e) => e.external_id), Object.keys(fallidas));
    const sobran = quitadas > 0 ? ` ${quitadas === 1 ? "1 quitada" : `${quitadas} quitadas`}: ya no están en el plan.` : "";
    // Sesiones, no eventos: un brick viaja como un evento por deporte.
    const nPublicadas = sesionesDeLosEventos(events.map((e) => e.external_id));
    const publicadas =
      nPublicadas === 1
        ? "1 sesión publicada en intervals.icu."
        : `${nPublicadas} sesiones publicadas en intervals.icu.`;
    // Lo que su API devuelve es lo que quedó allí; sin respuesta legible, lo
    // enviado cuenta como publicado (su API respondió 2xx).
    const estados = result.eventos ? estadosDeLaSemana(events, result.eventos) : new Map(events.map((e) => [e.external_id, { estado: "publicada" } as EstadoEnIcu]));
    // El aviso: si su intervals.icu no tiene ninguna plataforma que reciba
    // planificados, esto se queda en un calendario que quizá no mira nadie.
    return {
      ok: true,
      published: nPublicadas,
      message: `${publicadas}${sobran}${noSeMandan}${prep.aviso}`,
      sesiones: porAsignacion(estados, fallidas),
    };
  }

  const errores: EstadosPorSesion = { ...fallidas };
  Object.assign(errores, estadosPorAsignacion(events.map((e) => [e.external_id, { estado: "error", motivo: result.message } as EstadoEnIcu])));

  if (result.reason === "rate-limited") {
    const wait = result.retryAfterSeconds;
    return {
      ok: false,
      sesiones: errores,
      message: wait
        ? `intervals.icu ha limitado las peticiones. Reinténtalo en ${Math.ceil(wait / 60)} min.`
        : "intervals.icu ha limitado las peticiones. Reinténtalo en unos minutos.",
    };
  }

  return { ok: false, message: result.message, sesiones: errores };
}

/**
 * El estado de cada sesión de la semana en intervals.icu, sin publicar nada:
 * lee sus entrenos de esos siete días y los compara con lo que se publicaría
 * ahora (`estado-en-icu.ts`).
 */
export async function estadoDeLaSemanaEnIntervalsIcu(
  periodizationId: string,
  microcycleId: string,
): Promise<EstadoSemanaResult> {
  await requireCoach();
  const prep = await prepararSemana(periodizationId, microcycleId);
  if (!prep.ok) return { ok: false, message: prep.message, sinConexion: prep.sinConexion };

  const domingo = formatDate(addDays(parseDate(prep.lunes), 6));
  const leidos = await leerEventosDeIcu({
    athleteId: prep.icuAthleteId,
    oldest: prep.lunes,
    newest: domingo,
    credential: prep.credential,
  });
  if (!leidos.ok) return { ok: false, message: leidos.message };

  const sesiones = porAsignacion(estadosDeLaSemana(prep.events, leidos.eventos), prep.fallidas);
  return { ok: true, sesiones, resumen: resumenDeEstados(Object.values(sesiones)) };
}

