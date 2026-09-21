/**
 * resolveAthleteCtl — CTL on-demand helper
 *
 * If `athlete.current_ctl` is non-null, returns it immediately (cheap).
 * Otherwise computes the PMC from the last 90 days of strava_activities
 * for the given athlete, persists the result to athletes.current_ctl, and
 * returns the computed value.
 *
 * Fallback: if no activities found or computation fails → 0 with a warning.
 *
 * OJO — el 0 de los fallbacks es un CENTINELA de "no hay dato", NO un CTL
 * medido, y nunca se persiste (ni el de los fallbacks ni un 0 calculado). Quien
 * proyecte carga a partir de este valor debe pasarlo antes por `resolveStartCtl`
 * (lib/periodization/coach-metrics.ts), que distingue ambos casos: proyectar
 * sobre un 0 literal produce TSB y rampas imposibles.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { computePMC } from "@/lib/strava/metrics";
import { resolveStartCtl } from "@/lib/periodization/coach-metrics";
import { MIN_DIAS_CON_CARGA_PARA_VEREDICTO } from "@/lib/planning/pmc";

/** Days of Strava history to pull when computing CTL on-demand. */
const CTL_HISTORY_DAYS = 90;

/**
 * Resolves the current CTL for an athlete.
 *
 * @param supabase  Injected Supabase client (server-side, service-role or coach session).
 * @param athleteId UUID of the athlete.
 * @param cachedCtl Value already fetched from athletes.current_ctl (may be null).
 * @returns         Resolved CTL ≥ 0. Falls back to 0 on error (with console.warn).
 */
export async function resolveAthleteCtl(
  supabase: SupabaseClient,
  athleteId: string,
  cachedCtl: number | null,
): Promise<number> {
  // Fast path — already cached in the DB.
  //
  // El `> 0` no es cosmético. Más abajo esta misma función se niega a PERSISTIR
  // un cero, porque un CTL calculado de 0 es indistinguible de "no hay dato";
  // por simetría tampoco puede FIARSE de un cero que ya estuviera guardado. Sin
  // esa simetría, un 0 que entre por otra vía (una semilla, un import, un
  // formulario) congela el CTL para siempre: el atajo devuelve 0, nunca se
  // recalcula, y el motor planifica desde cero aunque Strava tenga meses de
  // historial. Pasó exactamente eso con el atleta de prueba — 2512 puntos de
  // TSS en la BD y `current_ctl = 0` bloqueando el cálculo.
  if (cachedCtl != null && Number.isFinite(cachedCtl) && cachedCtl > 0) {
    return cachedCtl;
  }

  // Compute on-demand from Strava activities.
  try {
    const since = new Date();
    since.setUTCDate(since.getUTCDate() - CTL_HISTORY_DAYS);
    const sinceIso = since.toISOString();

    const { data, error } = await supabase
      .from("strava_activities")
      .select("start_date_local, tss")
      .eq("athlete_id", athleteId)
      .gte("start_date_local", sinceIso)
      .order("start_date_local", { ascending: true });

    if (error) {
      console.warn(
        "[resolveAthleteCtl] strava_activities fetch failed — fallback CTL=0",
        error.message,
      );
      return 0;
    }

    const rows = (data ?? []) as Array<{
      start_date_local: string;
      tss: number | null;
    }>;

    if (rows.length === 0) {
      console.warn(
        `[resolveAthleteCtl] athlete ${athleteId} has no strava activities in last ${CTL_HISTORY_DAYS} days — fallback CTL=0`,
      );
      return 0;
    }

    // Prepare series: deduplicate by date, sum TSS per day.
    const todayStr = new Date().toISOString().slice(0, 10);
    const dateMap = new Map<string, number>();
    for (const r of rows) {
      if (r.tss == null) continue;
      const d = r.start_date_local.slice(0, 10);
      dateMap.set(d, (dateMap.get(d) ?? 0) + Number(r.tss));
    }
    // Ensure anchor point at today so EWMA advances to current date.
    if (!dateMap.has(todayStr)) {
      dateMap.set(todayStr, 0);
    }

    const series = Array.from(dateMap.entries())
      .map(([date, tss]) => ({ date, tss }))
      .sort((a, b) => a.date.localeCompare(b.date));

    const pmc = computePMC(series, CTL_HISTORY_DAYS);
    if (pmc.length === 0) {
      console.warn(
        `[resolveAthleteCtl] computePMC returned empty for athlete ${athleteId} — fallback CTL=0`,
      );
      return 0;
    }

    const ctl = Math.round(pmc[pmc.length - 1]!.ctl);

    // NO PERSISTIR UN CTL QUE NO ANCLA NADA. Un CTL calculado de 0 (actividades
    // sin TSS, o solo el punto ancla de hoy) es indistinguible de "no hay
    // dato": si se escribe en `athletes.current_ctl`, el 0 deja de parecer un
    // fallback y pasa por un CTL medido en todo lo que lo lea después.
    //
    // Desde 2026-09-21 la compuerta es la MISMA que la del otro escritor
    // (`recomputePmc`, paso 7) y la misma que leen los consumidores:
    // `resolveStartCtl` con el respaldo de la serie. El `> 0` pelado dejaba
    // pasar cualquier hilo — medido: un CTL de 0,254 salido de UNA sesión
    // abría la proyección entera de la Foto y apagaba su aviso.
    //
    // `dateMap` ya tiene la serie diaria de la que sale el número, así que los
    // días con carga se cuentan aquí sin una consulta más. Se sigue
    // devolviendo el CTL calculado (no null) para no cambiar el contrato de
    // esta función con los pipelines: lo que cambia es qué se GUARDA.
    const diasConCarga = [...dateMap.values()].filter((t) => Number(t) > 0).length;
    const ancla = resolveStartCtl(ctl, { diasConCarga });
    if (ancla.known) {
      // Persist so subsequent calls are cheap.
      const { error: updateError } = await supabase
        .from("athletes")
        .update({ current_ctl: ctl })
        .eq("id", athleteId);

      if (updateError) {
        // Non-fatal — we still return the computed value.
        console.warn(
          `[resolveAthleteCtl] failed to persist current_ctl for athlete ${athleteId}:`,
          updateError.message,
        );
      }
    } else {
      console.warn(
        `[resolveAthleteCtl] athlete ${athleteId}: CTL ${ctl} con ${diasConCarga} días de carga en ${CTL_HISTORY_DAYS} (mínimo ${MIN_DIAS_CON_CARGA_PARA_VEREDICTO}) — no se persiste (${ancla.reason}): no confundir "sin dato" con un ancla de verdad`,
      );
    }

    return ctl;
  } catch (err) {
    console.warn(
      `[resolveAthleteCtl] unexpected error for athlete ${athleteId} — fallback CTL=0`,
      err,
    );
    return 0;
  }
}
