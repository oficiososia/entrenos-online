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
 * sesión se compone con `componer-sesion-core.ts` —el MISMO compositor de
 * «Copiar»—, el evento con `lib/publish/icu-payload.ts` (puro, testeado), la
 * llamada HTTP en `lib/publish/icu-client.ts` y el estado en
 * `lib/publish/estado-en-icu.ts`.
 */

import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fetchPeriodizationById } from "@/lib/periodization/queries";
import { weekToIcuEvents, type IcuEvent } from "@/lib/publish/icu-payload";
import { medirNotacion } from "@/lib/publish/medir-notacion";
import { leerEventosDeIcu, publishWeekToIcu } from "@/lib/publish/icu-client";
import { componerSesionConCliente } from "@/lib/publish/componer-sesion-core";
import { entradasDelCompositor, type PartesCompuestas } from "@/lib/publish/sesion-para-pegar";
import { estadosDeLaSemana, resumenDeEstados, type EstadoEnIcu } from "@/lib/publish/estado-en-icu";
import { fetchIcuLinkStatus } from "@/lib/intervals/queries";
import { resolveIcuCredential, SIN_CREDENCIAL_MENSAJE } from "@/lib/intervals/credentials";
import { avisoDeCadena } from "@/lib/intervals/platforms";
import { addDays, formatDate, parseDate } from "@/lib/periodization/utils";
import type { AssignmentRow } from "@/lib/periodization/queries";
import type { IcuCredential } from "@/lib/intervals/auth";

/** El estado de cada sesión, por id de asignación. */
export type EstadosPorSesion = Record<string, EstadoEnIcu>;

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
  const user = await getCurrentUser();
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

  const { partes, fallidas } = await componerLaSemana(microcycle.assignments);
  const events = weekToIcuEvents(
    microcycle.assignments.filter((a) => !fallidas[a.id]),
    meso.phase?.name ?? null,
    // Las piezas de las sesiones compuestas (fuerza, sesiones de varios
    // segmentos) se miden en servidor: sus calentamientos son texto suelto.
    { partes, medir: medirNotacion, delDia: microcycle.assignments },
  );

  return {
    ok: true,
    icuAthleteId,
    credential,
    events,
    fallidas,
    aviso: avisoDeCadena(icuLink.estado),
    lunes: microcycle.week_start,
  };
}

/** Las partes de cada sesión de catálogo, con el compositor de «Copiar». */
async function componerLaSemana(asignaciones: readonly AssignmentRow[]): Promise<{
  partes: Map<string, PartesCompuestas | null>;
  fallidas: EstadosPorSesion;
}> {
  const supabase = await createClient();
  const partes = new Map<string, PartesCompuestas | null>();
  const fallidas: EstadosPorSesion = {};
  await Promise.all(
    entradasDelCompositor(asignaciones).map(async ({ clave, ...entrada }) => {
      const r = await componerSesionConCliente(supabase, entrada).catch((err: unknown) => {
        console.error("[publish-icu] componiendo", clave, err);
        return { ok: false as const, error: "No se pudo componer esta sesión." };
      });
      if (r.ok) partes.set(clave, r.data);
      else fallidas[clave] = { estado: "error", motivo: r.error };
    }),
  );
  return { partes, fallidas };
}

/** `external_id` → id de asignación. */
function porAsignacion(estados: Map<string, EstadoEnIcu>, fallidas: EstadosPorSesion): EstadosPorSesion {
  const out: EstadosPorSesion = { ...fallidas };
  for (const [externo, e] of estados) out[externo.replace(/^eo-/, "")] = e;
  return out;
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
    const publicadas =
      result.published === 1
        ? "1 sesión publicada en intervals.icu."
        : `${result.published} sesiones publicadas en intervals.icu.`;
    // Lo que su API devuelve es lo que quedó allí; sin respuesta legible, lo
    // enviado cuenta como publicado (su API respondió 2xx).
    const estados = result.eventos ? estadosDeLaSemana(events, result.eventos) : new Map(events.map((e) => [e.external_id, { estado: "publicada" } as EstadoEnIcu]));
    // El aviso: si su intervals.icu no tiene ninguna plataforma que reciba
    // planificados, esto se queda en un calendario que quizá no mira nadie.
    return {
      ok: true,
      published: result.published,
      message: `${publicadas}${noSeMandan}${prep.aviso}`,
      sesiones: porAsignacion(estados, fallidas),
    };
  }

  const errores: EstadosPorSesion = { ...fallidas };
  for (const e of events) errores[e.external_id.replace(/^eo-/, "")] = { estado: "error", motivo: result.message };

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

