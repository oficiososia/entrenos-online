"use server";

/**
 * publish-icu-actions.ts — publicar una semana del plan en intervals.icu, que
 * a su vez la empuja al reloj del atleta (Garmin, COROS, Wahoo, Suunto, Zwift).
 *
 * Por qué esta vía y no TrainingPeaks: el programa de desarrolladores de Garmin
 * lleva cerrado a altas nuevas desde marzo de 2026 y TrainingPeaks no tiene
 * ninguna forma de auto-servicio de colocar un plan en el calendario. Ver
 * docs/specs/apis-integracion/dispositivos-y-lectura.md.
 *
 * Fina a propósito (docs/ESTRUCTURA.md): auth + lee de la BD + delega. El
 * mapeo a su formato vive en `lib/publish/icu-payload.ts` (puro, testeado) y
 * la llamada HTTP en `lib/publish/icu-client.ts`.
 */

import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fetchPeriodizationById } from "@/lib/periodization/queries";
import { weekToIcuEvents } from "@/lib/publish/icu-payload";
import { publishWeekToIcu } from "@/lib/publish/icu-client";

/** Lo que la UI necesita para decirle al entrenador qué ha pasado. */
export interface PublishWeekResult {
  ok: boolean;
  /** Mensaje listo para enseñar, siempre en cristiano. */
  message: string;
  published?: number;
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
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "No autenticado." };

  // La lectura pasa por RLS del coach: si el plan no es suyo, no hay plan.
  // `fetchPeriodizationById` ahora LANZA ante un error real de Postgres
  // (timeout 57014, etc. — antes devolvía `null`, indistinguible de "no
  // existe", ver bugfix/periodizacion-404-fetchperiodizationbyid-q1 en
  // engram). Esta action SIEMPRE devuelve `{ok, message}` — nunca lanza al
  // cliente — así que un fallo transitorio se traduce a un mensaje propio,
  // distinto de "Plan no encontrado" (que sigue significando exactamente eso).
  let periodization;
  try {
    periodization = await fetchPeriodizationById(periodizationId);
  } catch (err) {
    console.error("[publishWeekToIntervalsIcu] fetchPeriodizationById", err);
    return {
      ok: false,
      message:
        "No se pudo leer el plan (fallo temporal de la base de datos). Inténtalo de nuevo en unos segundos.",
    };
  }
  if (!periodization) return { ok: false, message: "Plan no encontrado." };

  const meso = periodization.mesocycles.find((m) =>
    m.microcycles.some((mc) => mc.id === microcycleId),
  );
  const microcycle = meso?.microcycles.find((mc) => mc.id === microcycleId);
  if (!meso || !microcycle) return { ok: false, message: "Semana no encontrada." };

  // El id del atleta en intervals.icu no viene en el detalle del plan: es un
  // dato de su ficha y solo lo necesitamos aquí.
  const supabase = await createClient();
  const { data: athlete } = await supabase
    .from("athletes")
    .select("intervals_icu_athlete_id")
    .eq("id", periodization.athlete.id)
    .maybeSingle();

  const icuAthleteId = athlete?.intervals_icu_athlete_id?.trim();
  if (!icuAthleteId) {
    return {
      ok: false,
      message:
        "Este atleta no tiene id de intervals.icu. Añádelo en su ficha: lo ve en intervals.icu → Settings.",
    };
  }

  const events = weekToIcuEvents(microcycle.assignments, meso.phase?.name ?? null);
  if (events.length === 0) {
    return { ok: false, message: "Esta semana no tiene nada que publicar." };
  }

  const result = await publishWeekToIcu({ athleteId: icuAthleteId, events });

  if (result.ok) {
    return {
      ok: true,
      published: result.published,
      message:
        result.published === 1
          ? "1 sesión publicada en intervals.icu."
          : `${result.published} sesiones publicadas en intervals.icu.`,
    };
  }

  if (result.reason === "rate-limited") {
    const wait = result.retryAfterSeconds;
    return {
      ok: false,
      message: wait
        ? `intervals.icu ha limitado las peticiones. Reinténtalo en ${Math.ceil(wait / 60)} min.`
        : "intervals.icu ha limitado las peticiones. Reinténtalo en unos minutos.",
    };
  }

  return { ok: false, message: result.message };
}
