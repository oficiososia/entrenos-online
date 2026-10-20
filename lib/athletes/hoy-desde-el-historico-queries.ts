/**
 * LOS UMBRALES DE HOY, RELLENADOS DESDE EL HISTÓRICO — lectura y escritura.
 *
 * Tras calcular las temporadas (`calcularUmbralesPorTemporada`, el botón
 * «Calcular» y el cálculo al terminar la importación: la MISMA función), si los
 * umbrales de hoy de una disciplina están vacíos se rellenan con los de la
 * temporada más reciente (`planDeRelleno`, puro: qué y por qué). Se escribe por
 * los MISMOS caminos que la tarjeta «Umbrales» al guardar:
 *
 *   · natación, bici, carrera → `guardarUmbral` (`athlete_thresholds` + espejo
 *     `athlete_physiology` + foto con fecha), el núcleo de `upsertAthleteThreshold`;
 *   · bici sin peso → `guardarFtpSoloVatios` (solo el espejo del TSS: no se inventa peso);
 *   · FC umbral y máxima → `guardarFc` en modo `solo-vacios` (lo comprueba otra
 *     vez contra lo guardado y deja el historial `athlete_field_history`).
 *
 * El TSS NO se recalcula aquí: lo hace quien llama, una vez, al final.
 * Un fallo se dice (`error`) pero no tumba el cálculo de temporadas, que ya
 * está guardado. Nunca pisa lo que ya tiene valor (se lee antes de
 * decidir; la FC lo vuelve a comprobar al guardar).
 *
 * Lo llama `umbrales-por-temporada-queries.ts`.
 */
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { guardarFc } from "./guardar-fc-core";
import { guardarFtpSoloVatios, guardarUmbral } from "./guardar-umbral-core";
import { planDeRelleno, type TemporadaParaRellenar, type UmbralesDeHoy } from "./hoy-desde-el-historico";

export interface RellenoDeHoy {
  /** Temporada de la que salen los valores («25/26»), o null si no había. */
  temporada: string | null;
  /** Qué se rellenó: «natación», «bici», «carrera», «FC». */
  rellenado: string[];
  /** Por qué algo no se pudo rellenar (la FC que ya estaba, un guardado que falló). */
  avisos: string[];
}

export type ResultadoRellenoDeHoy = ({ ok: true } & RellenoDeHoy) | { ok: false; error: string };

type SC = SupabaseClient<Database>;

async function leerHoy(supabase: SC, athleteId: string): Promise<{ ok: true; hoy: UmbralesDeHoy } | { ok: false; error: string }> {
  const [umbrales, fisio, atleta] = await Promise.all([
    supabase
      .from("athlete_thresholds")
      .select("discipline_id, threshold_pace_seconds, threshold_cycling_decimal")
      .eq("athlete_id", athleteId),
    supabase
      .from("athlete_physiology")
      .select("ftp_watts, css_swim_s_per_100m, threshold_pace_s_per_km, threshold_hr, max_hr")
      .eq("athlete_id", athleteId)
      .maybeSingle(),
    supabase.from("athletes").select("body_weight_kg").eq("id", athleteId).maybeSingle(),
  ]);
  const fallo = umbrales.error ?? fisio.error ?? atleta.error;
  if (fallo) return { ok: false, error: fallo.message };
  return {
    ok: true,
    hoy: {
      fila: new Map(
        (umbrales.data ?? []).map((r) => [
          r.discipline_id,
          { paceSeconds: r.threshold_pace_seconds, cyclingDecimal: r.threshold_cycling_decimal },
        ]),
      ),
      fisiologia: {
        ftp_watts: fisio.data?.ftp_watts ?? null,
        css_swim_s_per_100m: fisio.data?.css_swim_s_per_100m ?? null,
        threshold_pace_s_per_km: fisio.data?.threshold_pace_s_per_km ?? null,
        threshold_hr: fisio.data?.threshold_hr ?? null,
        max_hr: fisio.data?.max_hr ?? null,
      },
      bodyWeightKg: atleta.data?.body_weight_kg ?? null,
    },
  };
}

export async function rellenarHoyDesdeElHistorico(
  supabase: SC,
  athleteId: string,
  userId: string,
  temporadas: readonly TemporadaParaRellenar[],
): Promise<ResultadoRellenoDeHoy> {
  if (temporadas.length === 0) return { ok: true, temporada: null, rellenado: [], avisos: [] };
  const lectura = await leerHoy(supabase, athleteId);
  if (!lectura.ok) return { ok: false, error: `No se pudieron leer los umbrales de hoy: ${lectura.error}` };

  const plan = planDeRelleno(temporadas, lectura.hoy);
  const rellenado: string[] = [];
  const avisos: string[] = [];

  for (const a of plan.acciones) {
    if (a.tipo === "fc") {
      const r = await guardarFc(supabase, {
        athleteId,
        userId,
        valores: { thresholdHr: a.thresholdHr, maxHr: a.maxHr },
        modo: "solo-vacios",
        recalcular: false,
      });
      if (r.ok) rellenado.push("FC");
      else avisos.push(`FC: ${r.error}`);
      continue;
    }
    const r =
      a.tipo === "umbral"
        ? await guardarUmbral(supabase, {
            athleteId,
            disciplineId: a.disciplineId,
            thresholdPaceSeconds: a.paceSeconds,
            thresholdCyclingDecimal: a.cyclingDecimal,
            cyclingWatts: a.watts,
            notes: a.notes,
            userId,
            recalcular: false,
          })
        : await guardarFtpSoloVatios(supabase, { athleteId, watts: a.watts, userId, recalcular: false });
    if (r.ok) rellenado.push(a.nombre);
    else avisos.push(`${a.nombre}: ${r.error}`);
  }

  return { ok: true, temporada: plan.temporada, rellenado, avisos };
}
