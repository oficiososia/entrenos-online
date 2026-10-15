/**
 * Lee del histórico del atleta lo que necesita la propuesta de FC
 * (`fc-del-historico.ts`): la fecha de su última actividad y, de los 12 meses
 * que acaban en ella, las actividades con pulso. De las TRES fuentes ya
 * fundidas (Strava, intervals.icu y TrainingPeaks importado: `lib/actividades/leer.ts`),
 * así un histórico importado de TrainingPeaks cuenta igual que lo vivo.
 *
 * Los errores NO se tragan: «la consulta falló» no es «no hay histórico», y
 * quien pinta tiene que poder callarse en vez de afirmar lo segundo.
 *
 * Lo llama `app/(app)/athletes/[id]/fc-del-historico.tsx`.
 */
import "server-only";

import { leerActividades, type ClienteActividades } from "@/lib/actividades/leer";
import type { ActividadConPulso } from "./max-hr";
import { finDeLaVentana, inicioDeLaVentana } from "./fc-del-historico";

export type LecturaFcDelHistorico =
  | { ok: true; ultimaActividad: string | null; actividades: ActividadConPulso[] }
  | { ok: false; error: string };

export async function leerFcDelHistorico(
  supabase: ClienteActividades,
  athleteId: string,
): Promise<LecturaFcDelHistorico> {
  // 1. La última actividad, de cualquier fuente y tipo: es el fin de la ventana.
  const ultima = await leerActividades(supabase, { athleteIds: [athleteId], limite: 1 });
  if (!ultima.ok) return { ok: false, error: ultima.error };
  const ultimaActividad = ultima.actividades[0]?.start_date_local ?? null;
  const hasta = finDeLaVentana(ultimaActividad);
  if (!hasta) return { ok: true, ultimaActividad: null, actividades: [] };

  // 2. Los 12 meses que acaban en ella.
  const lectura = await leerActividades(supabase, {
    athleteIds: [athleteId],
    desde: inicioDeLaVentana(hasta),
  });
  if (!lectura.ok) return { ok: false, error: lectura.error };

  return {
    ok: true,
    ultimaActividad,
    actividades: lectura.actividades
      .filter((a) => a.max_heartrate != null)
      .map((a) => ({
        sportType: a.sport_type,
        maxHeartrate: a.max_heartrate,
        startDateLocal: a.start_date_local,
        movingTimeS: a.moving_time_s,
      })),
  };
}
