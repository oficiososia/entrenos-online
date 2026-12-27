// ESPEJO de entrenos-atleta/lib/actividades/detalle-queries.ts — idéntico. Un arreglo aquí debe llevarse allí (y al revés).
import "server-only";

/**
 * EL DETALLE COMPLETO de una actividad para su pantalla (la del atleta,
 * `/actividades/[id]`, y la del entrenador, `/athletes/[id]/actividades/[actividadId]`):
 *
 *   · el detalle reconstruido (mapa, perfil, parciales, vueltas, largos):
 *     de sus streams de intervals.icu si los tiene (calculado aquí); si no, el
 *     que se guardó de su .FIT al importar de TrainingPeaks
 *     (`trainingpeaks_detalle`, migración 20261025100000);
 *   · las mejores marcas: el ritmo por distancia y la potencia por duración,
 *     de los streams con la MISMA cuenta que la curva de «Carga», o las que se
 *     guardaron del .FIT (`trainingpeaks_mmp`);
 *   · el clima de la salida (`clima-queries.ts`).
 *
 * Lo que falta (sin streams, sin fichero, sin la migración) es `null`/vacío y
 * la pantalla no pinta esa sección; un fallo de lectura se registra y la
 * pantalla sigue con el resto (es accesorio: lo principal de la actividad ya
 * está leído).
 *
 * ES EL MISMO FICHERO EN LAS DOS APPS.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { sportToDiscipline } from "@/lib/actividades/discipline";
import type { Actividad } from "@/lib/actividades/fusion";
import { esFaltaDeEsquema, type ClienteActividades } from "@/lib/actividades/leer";
import { leerMmpGuardada, mmpDeVatios } from "@/lib/actividades/mmp-guardada";
import type { ClimaDeActividad } from "@/lib/meteo/historico";
import { climaDeLaActividad } from "./clima-queries";
import { detalleConAlgo, leerDetalleReconstruido, reconstruirDetalle, type DetalleReconstruido } from "./detalle-reconstruido";
import { largosDeLasVueltas } from "./largos";
import {
  DISTANCIAS_DE_MARCAS_M,
  DURACIONES_DE_MARCAS_S,
  leerRitmoGuardado,
  marcasEnOrden,
  mejoresDeVelocidad,
  type Marca,
} from "./mejores-marcas";
import { vueltasDeIntervals } from "./parciales";
import { serieDeStreams } from "./serie";

export interface DetalleCompleto {
  detalle: DetalleReconstruido | null;
  marcas: { distancia: Marca[]; potencia: Marca[] };
  clima: ClimaDeActividad | null;
}

/** ¿Es una sesión en interior? (rodillo, cinta, mundos virtuales). */
export function esEnInterior(a: Pick<Actividad, "trainer" | "sport_type">): boolean {
  return a.trainer === true || /^Virtual/.test(a.sport_type ?? "");
}

const aNumeros = (v: unknown): number[] =>
  Array.isArray(v) ? v.map((x) => (typeof x === "number" && Number.isFinite(x) ? x : 0)) : [];

/** Lo guardado del .FIT de TrainingPeaks (detalle, MMP y ritmo) de una sesión. */
async function loDelFicheroTp(
  supabase: ClienteActividades,
  tpId: string,
): Promise<{ detalle: DetalleReconstruido | null; mmp: Record<string, number> | null; ritmo: Record<string, number> | null }> {
  const sb = supabase as unknown as SupabaseClient;
  const [d, m] = await Promise.all([
    sb.from("trainingpeaks_detalle").select("detalle").eq("actividad_id", tpId).maybeSingle(),
    supabase.from("trainingpeaks_mmp").select("mmp, ritmo").eq("actividad_id", tpId).maybeSingle(),
  ]);
  if (d.error && !esFaltaDeEsquema(d.error)) console.warn("[detalle] trainingpeaks_detalle", tpId, d.error.message);
  if (m.error && !esFaltaDeEsquema(m.error)) console.warn("[detalle] trainingpeaks_mmp", tpId, m.error.message);
  const fila = m.error ? null : (m.data as { mmp?: unknown; ritmo?: unknown } | null);
  return {
    detalle: d.error ? null : leerDetalleReconstruido((d.data as { detalle?: unknown } | null)?.detalle),
    mmp: leerMmpGuardada(fila?.mmp),
    ritmo: leerRitmoGuardado(fila?.ritmo),
  };
}

export async function leerDetalleCompleto(supabase: ClienteActividades, a: Actividad): Promise<DetalleCompleto> {
  const disciplina = sportToDiscipline(a.sport_type);
  const enInterior = esEnInterior(a);
  const streams = a.detalle?.streams ?? null;
  const laps = (a.detalle?.laps ?? null) as Array<Record<string, unknown>> | null;

  let detalle: DetalleReconstruido | null = null;
  let ritmo: Record<string, number> | null = null;
  let mmp: Record<string, number> | null = null;

  const serie = serieDeStreams(streams);
  // De intervals.icu basta con las vueltas (una sesión de piscina no trae serie con distancia, pero sí sus largos).
  if (serie || (laps && laps.length > 0)) {
    const piscina = disciplina === "natacion" && (a.pool_length ?? 0) > 0 ? a.pool_length : null;
    detalle = reconstruirDetalle({
      serie,
      disciplina,
      inicioIso: a.start_date,
      enInterior,
      vueltas: piscina ? null : vueltasDeIntervals(laps),
      largos: piscina ? largosDeLasVueltas(laps, piscina) : null,
      piscina_m: piscina,
    });
    const bucket = streams?.bucket_s || 1;
    if (disciplina === "carrera" && streams?.velocity_smooth) ritmo = mejoresDeVelocidad(aNumeros(streams.velocity_smooth), bucket, undefined, streams.sampled_at_s);
    if (streams?.watts) mmp = mmpDeVatios(aNumeros(streams.watts), bucket, DURACIONES_DE_MARCAS_S, streams.sampled_at_s);
  } else if (a.trainingpeaks_id) {
    const tp = await loDelFicheroTp(supabase, a.trainingpeaks_id);
    detalle = tp.detalle;
    ritmo = disciplina === "carrera" ? tp.ritmo : null;
    mmp = tp.mmp;
  }

  const clima = await climaDeLaActividad(supabase, {
    actividadId: a.id,
    athleteId: a.athlete_id,
    salida: detalle?.salida ?? null,
    enInterior: enInterior || detalle?.piscina_m != null,
  });

  return {
    detalle: detalleConAlgo(detalle) ? detalle : null,
    marcas: {
      distancia: marcasEnOrden(ritmo, DISTANCIAS_DE_MARCAS_M),
      potencia: marcasEnOrden(mmp, DURACIONES_DE_MARCAS_S),
    },
    clima,
  };
}
