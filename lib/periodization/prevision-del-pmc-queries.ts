/**
 * prevision-del-pmc-queries.ts — LA PREVISIÓN del PMC del análisis
 * («Global con proyección», `app/(app)/athletes/[id]/analysis/page.tsx`): lo
 * real y la forma prevista de los próximos días, con la MISMA forma que la
 * Foto y el mapa para las mismas semanas.
 *
 *   · El PMC llega YA calculado (la página lo calcula una vez para todos sus
 *     paneles): ni se lee ni se calcula otra vez, tampoco para el ancla.
 *   · El ancla es la de `formaDeHoy` (la compuerta `resolveStartCtl`): sin
 *     ancla no hay previsión, nunca una desde un CTL 0 inventado.
 *   · La carga: dentro del mapa del plan, la del mapa (lo puesto en cualquier
 *     plan + la estimación de los bloques para lo que falta); después, lo
 *     puesto en cualquier plan (`cargaParaLaPrevision`).
 *
 * TRES estados que se dicen en pantalla: `ok`, `sin_ancla` y `error` (la carga
 * real o el plan no se pudieron leer: no se cambia en silencio a otra carga).
 * `avisos` = lo que falta a medias (lo puesto, las carreras…).
 */
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import type { PmcPoint } from "@/lib/actividades/metrics";
import { getAthletePmcForecast, type PmcCompleto } from "@/lib/actividades/metrics-sql";
import { cargaParaLaPrevision } from "./forma-del-plan";
import { leerFormaDelPlan } from "./forma-del-plan-queries";
import { shiftIso } from "./utils";

export interface PrevisionDelPmc {
  estado: "ok" | "sin_ancla" | "error";
  historical: PmcPoint[];
  forecast: PmcPoint[];
  /** El porqué de `error`. */
  mensaje?: string;
  /** Lo que la previsión no pudo leer entero (sale a medias). */
  avisos: string[];
}

export async function leerPrevisionDelPmc(
  supabase: SupabaseClient<Database>,
  athleteId: string,
  opts: { pmc: PmcCompleto | null; hoy: string; diasReales: number; diasPrevistos: number },
): Promise<PrevisionDelPmc> {
  const { pmc, hoy } = opts;
  if (!pmc) return { estado: "error", historical: [], forecast: [], mensaje: "No se pudo leer la carga del atleta.", avisos: [] };
  const desde = shiftIso(hoy, 1);
  const hasta = shiftIso(hoy, opts.diasPrevistos);
  const forma = await leerFormaDelPlan(supabase, athleteId, { pmc, hoy, puestoHasta: hasta });
  const reales = pmc.global.some((p) => p.tss > 0) ? pmc.global.slice(-opts.diasReales) : [];
  if (forma.estado === "error") {
    return { estado: "error", historical: reales, forecast: [], mensaje: forma.mensaje, avisos: [] };
  }
  if (forma.formaDeHoy.estado === "error") {
    return { estado: "error", historical: reales, forecast: [], mensaje: forma.formaDeHoy.mensaje, avisos: forma.avisos };
  }
  const ancla = forma.formaDeHoy.estado === "ok" ? forma.formaDeHoy.ancla : null;
  const r = await getAthletePmcForecast(supabase, athleteId, opts.diasReales, opts.diasPrevistos, {
    pmc,
    hoy,
    ancla,
    cargaPorDia: cargaParaLaPrevision(forma, desde, hasta),
  });
  return { ...r, avisos: forma.avisos };
}
