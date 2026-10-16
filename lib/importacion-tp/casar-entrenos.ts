/**
 * CASAR CADA FICHERO DE ENTRENO (.FIT) CON SU SESIÓN DE TRAININGPEAKS — el
 * fichero trae su hora; la sesión importada (`trainingpeaks_activities`) solo
 * el día (`workout_day`), el deporte (`sport_type`, estilo Strava) y la
 * duración (`moving_time_s`).
 *
 * ## Una sola regla de «misma sesión»
 *
 * Aquí NO hay una regla propia: la de casar una sesión de TrainingPeaks con lo
 * que trae hora ya existe y es `emparejarTp` (`lib/actividades/fusion.ts`):
 * mismo DÍA local, misma familia de deporte (si a alguna le falta, no descarta)
 * y duración a `TOLERANCIA_DURACION` (10 %) o a `TOLERANCIA_DURACION_TP_S`
 * (180 s), lo que dé más margen (`reglas.ts`); entre varias candidatas, la de
 * duración más cercana, y cada una entra en UNA pareja, repartidas a la vez
 * (el resultado no depende del orden). Cada fichero se pone con la forma de
 * una fila viva y se le pasa tal cual, como hace el cruce con Strava
 * (`cruce.ts`).
 *
 * Lo llaman la pasada en seco del navegador (`pasada-entrenos.ts`) y el
 * guardado del servidor (`entrenos-core.ts`): los dos casan IGUAL. Puro.
 */

import { emparejarTp, type FilaTp, type GrupoDeFuentes } from "@/lib/actividades/fusion";

/** De un fichero de entreno, lo que mira el casado. */
export interface EntrenoACasar {
  /** Día local de su comienzo, `AAAA-MM-DD`. */
  dia: string;
  deporte: string | null;
  duracionS: number | null;
}

/** De una sesión de TrainingPeaks (guardada o por guardar), lo que mira el casado. */
export interface SesionACasar {
  /** Su id (`tp-…`) en el servidor; su huella en la pasada en seco. Único. */
  id: string;
  dia: string;
  deporte: string | null;
  duracionS: number | null;
}

/** El fichero con la forma de una fila viva (la que trae hora) que mira `emparejarTp`. */
function grupoDeEntreno(e: EntrenoACasar, i: number): GrupoDeFuentes {
  return {
    strava: {
      id: i,
      athlete_id: "fichero",
      // La hora no importa: `emparejarTp` solo mira el día de la fila viva.
      start_date_local: `${e.dia}T12:00:00+00:00`,
      sport_type: e.deporte,
      moving_time_s: e.duracionS,
    },
    intervals: null,
    tp: null,
  };
}

function filaDeSesion(s: SesionACasar): FilaTp {
  return {
    id: s.id,
    athlete_id: "sesion",
    workout_day: s.dia,
    start_date_local: `${s.dia}T00:00:00+00:00`,
    sport_type: s.deporte,
    moving_time_s: s.duracionS,
  };
}

/** Para cada fichero (mismo orden que `entrenos`), el id de su sesión, o `null` si no casa con ninguna. */
export function casarEntrenos(entrenos: readonly EntrenoACasar[], sesiones: readonly SesionACasar[]): Array<string | null> {
  const pareja = emparejarTp(entrenos.map(grupoDeEntreno), sesiones.map(filaDeSesion));
  const out: Array<string | null> = entrenos.map(() => null);
  for (const [sesionId, i] of pareja) if (i != null) out[i] = sesionId;
  return out;
}
