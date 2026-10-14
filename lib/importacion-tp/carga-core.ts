/**
 * LA CARGA DE LO IMPORTADO (F2b) — tras guardar las sesiones de un atleta,
 * calcula NUESTRO TSS de las que van solas y cuenta qué pasó: cuántas se
 * fundieron con Strava o intervals.icu, cuántas tienen TSS y cuántas no, y por
 * qué.
 *
 * Lo llama `guardarSesionesAction` con el ÚLTIMO trozo de cada atleta. Recibe el
 * cliente del entrenador (la RLS decide qué es suyo).
 *
 * ## El TSS, sin tocar lo vivo (decisión del 14-oct)
 *
 * Usa `backfillTssForAthlete(..., { soloFuente: "trainingpeaks" })`: solo
 * escribe `tss`/`if_factor` en las actividades cuya fila representante es la de
 * TrainingPeaks, es decir, las que van SOLAS. Una sesión fundida con Strava o
 * intervals.icu no se toca: si el recálculo pusiera TSS a una fila viva que no
 * lo tenía, ese TSS sobreviviría a «Deshacer» y el CTL no volvería exacto. El
 * TSS que esta función escribe vive en filas de `trainingpeaks_activities`, que
 * deshacer borra por sello.
 *
 * ## Lo que cuenta
 *
 * Solo las filas de ESTA importación y de ESTE atleta (las de otra importación
 * del mismo atleta no se mezclan). «Sin TSS» sale con su porqué
 * (`motivo-sin-tss.ts`): «falta FC umbral», «falta FTP»… Un TSS que se podía
 * calcular pero no se pudo guardar (la RLS dejó el UPDATE en cero filas) se dice
 * aparte: es de permisos, no de datos.
 *
 * Es idempotente: si se vuelve a llamar solo calcula lo que aún no tenga TSS.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { entradaTss } from "@/lib/actividades/fusion";
import { esFaltaDeEsquema, leerActividades, leerTodas, type ClienteActividades } from "@/lib/actividades/leer";
import type { Database } from "@/lib/database.types";
import { registrarError } from "@/lib/errores-registro";
import { backfillTssForAthlete } from "@/lib/strava/metrics-backfill";
import { getAthleteThresholds } from "@/lib/strava/metrics-sql";
import { motivoSinTss } from "./motivo-sin-tss";
import { comprobarDestino, MENSAJE_FALTA_LA_TABLA_DE_SESIONES } from "./sesiones-core";

type Cliente = SupabaseClient<Database>;

export interface ResultadoCarga {
  /** Sesiones de esta importación que el atleta tiene guardadas (todos los trozos). */
  guardadas: number;
  /** Se funden con una actividad de Strava o intervals.icu: cuentan una vez, con lo medido por ella. */
  fundidas: number;
  /** Van solas: su representante es la de TrainingPeaks. */
  solas: number;
  /** De las solas, las que tienen NUESTRO TSS. */
  conTss: number;
  /** De las solas, las que no, con su porqué (más frecuente primero). */
  sinTss: Array<{ motivo: string; n: number }>;
  /** Cuántas veces el UPDATE del TSS no tocó ninguna fila (permisos). */
  bloqueadas: number;
}

export type ResultadoDeCalcular = ({ ok: true } & ResultadoCarga) | { ok: false; error: string };

/** Cuando un TSS se podía calcular pero no consta guardado. */
const MOTIVO_NO_GUARDADO = "no se ha podido guardar el TSS (permisos)";

export async function calcularCarga(
  supabase: Cliente,
  coachId: string,
  importacionId: string,
  atletaId: string,
): Promise<ResultadoDeCalcular> {
  const mal = await comprobarDestino(supabase, coachId, importacionId, atletaId);
  if (mal) return { ok: false, error: mal };

  // Las sesiones de ESTA importación y de ESTE atleta (y los días que cubren).
  const mias = await leerTodas<{ id: string; workout_day: string }>((desde, hasta) =>
    supabase
      .from("trainingpeaks_activities")
      .select("id, workout_day")
      .eq("importacion_id", importacionId)
      .eq("athlete_id", atletaId)
      .order("id", { ascending: true })
      .range(desde, hasta),
  );
  if (mias.error) {
    if (esFaltaDeEsquema(mias.error)) return { ok: false, error: MENSAJE_FALTA_LA_TABLA_DE_SESIONES };
    return {
      ok: false,
      error: registrarError("importacion_tp.carga.leer_sesiones", mias.error, {
        userId: coachId,
        queIntentaba: "Leer las sesiones que acabas de guardar para calcular su carga",
      }).mensaje,
    };
  }
  const ids = new Set(mias.filas.map((f) => f.id));
  if (ids.size === 0) {
    return { ok: true, guardadas: 0, fundidas: 0, solas: 0, conTss: 0, sinTss: [], bloqueadas: 0 };
  }
  // Una fecha `AAAA-MM-DD` ordena como texto: basta para acotar la lectura al
  // periodo que cubre la importación (una sesión de TP solo se casa con una viva del MISMO día).
  const desde = mias.filas.reduce((m, f) => (f.workout_day < m ? f.workout_day : m), mias.filas[0].workout_day);

  // El TSS de las que van solas.
  const recalculo = await backfillTssForAthlete(supabase, atletaId, { soloFuente: "trainingpeaks", desde });

  // Y la cuenta, sobre lo que quedó guardado.
  const lectura = await leerActividades(supabase as ClienteActividades, { athleteIds: [atletaId], desde });
  if (!lectura.ok) {
    return {
      ok: false,
      error: registrarError("importacion_tp.carga.leer_actividades", { message: lectura.error }, {
        userId: coachId,
        queIntentaba: "Contar qué pasó con la carga de lo importado",
      }).mensaje,
    };
  }
  const umbrales = await getAthleteThresholds(supabase, atletaId);

  let fundidas = 0;
  let solas = 0;
  let conTss = 0;
  const motivos = new Map<string, number>();
  for (const a of lectura.actividades) {
    if (a.trainingpeaks_id === null || !ids.has(a.trainingpeaks_id)) continue;
    if (a.strava_id !== null || a.intervals_id !== null) {
      fundidas++;
      continue;
    }
    solas++;
    if (a.tss !== null) {
      conTss++;
      continue;
    }
    const motivo = motivoSinTss(entradaTss(a), umbrales) ?? MOTIVO_NO_GUARDADO;
    motivos.set(motivo, (motivos.get(motivo) ?? 0) + 1);
  }

  return {
    ok: true,
    guardadas: ids.size,
    fundidas,
    solas,
    conTss,
    sinTss: [...motivos.entries()]
      .map(([motivo, n]) => ({ motivo, n }))
      .sort((a, b) => b.n - a.n || a.motivo.localeCompare(b.motivo, "es")),
    bloqueadas: recalculo.blocked,
  };
}
