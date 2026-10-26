// ESPEJO de entrenos-atleta/lib/actividades/mmp-guardada.ts — idéntico. Un arreglo aquí debe llevarse allí (y al revés).
/**
 * LA MMP GUARDADA — la potencia máxima por duración de UNA actividad, ya
 * calculada, para cuando no se guarda su serie de vatios.
 *
 * Hoy la usan las sesiones importadas de TrainingPeaks: su fichero del reloj
 * (.FIT) se lee en el navegador del entrenador, de su serie de vatios sale la
 * MMP con `computeMmp` (la MISMA cuenta que hace la curva con los streams de
 * intervals.icu, a cubos de 1 s con `compactarStreams`) y solo eso
 * viaja y se guarda (`trainingpeaks_mmp`, migración 20261015150000): la serie
 * entera de 12 meses son cientos de MB.
 *
 *   · `mmpDeVatios`: la serie a 1 s → la MMP a guardar (lo llama
 *     `lib/importacion-tp/fichero-de-entreno.ts`, en el navegador).
 *   · `leerMmpGuardada`: lo que llega del navegador o de la base → la MMP, o
 *     `null` si no tiene la forma (lo llaman la acción que la guarda y la
 *     lectura de la curva).
 *   · `combinarMmp`: la curva de los streams + las MMP guardadas → el mejor
 *     valor por duración, con su actividad y su día (lo llama
 *     `curva-de-potencia.ts`).
 *
 * La forma guardada es `{ "<segundos>": vatios }`, solo las duraciones con
 * dato (una salida de 40 min no tiene valor a 1 h): `{"5": 812, "60": 455}`.
 * Las duraciones son las de `VENTANAS_DE_PICOS_S` (de 5 s a 3 h, las de la
 * curva de picos; hasta el 20-oct eran las de `STANDARD_WINDOWS_S`, que acaban
 * en 1 h): las guardadas antes siguen valiendo para las que coinciden, y les
 * faltan 2 min, 30 min, 90 min, 2 h y 3 h hasta que se vuelvan a importar.
 *
 * Puro. `mmp.ts` es ESPEJO de la app del atleta y no se toca: esto va al lado.
 */

import { computeMmp, type MmpPoint } from "./mmp";
import { porSegundo } from "./serie";

/** Duración en segundos (como texto: es una clave de JSON) → vatios, solo las que tienen dato. */
export type MmpGuardada = Readonly<Record<string, number>>;

/**
 * Un tope que ningún ciclista alcanza ni en 5 s: por encima es basura del
 * fichero (un FIT guarda los vatios en 16 bits). Solo sirve para rechazar lo
 * que llega roto, no para recortar lo que se mide.
 */
const VATIOS_IMPOSIBLES = 5000;

/**
 * Las duraciones de la curva de PICOS (la «Peaks - Power» de TrainingPeaks):
 * las de `STANDARD_WINDOWS_S` (el espejo de la app del atleta, que no se toca)
 * más 2 min, 30 min, 90 min, 2 h y 3 h. Las usan la MMP que se guarda de cada
 * fichero (`mmpDeVatios`) y la curva de picos (`curvaDelRango` con ventanas).
 */
export const VENTANAS_DE_PICOS_S: readonly number[] = [5, 10, 30, 60, 120, 300, 600, 1200, 1800, 3600, 5400, 7200, 10800];

/**
 * La MMP de UNA serie de vatios a cubos de `bucketS` segundos, o `null` si no
 * hay ni un vatio. Las duraciones más largas que la serie no salen (no hay
 * dato, no es un cero). `tiempos`: el segundo de cada muestra; con él, la
 * serie pasa antes a un valor por cubo de verdad (`porSegundo`, la
 * «grabación inteligente»).
 */
export function mmpDeVatios(
  serie: readonly number[],
  bucketS = 1,
  windows: readonly number[] = VENTANAS_DE_PICOS_S,
  tiempos?: readonly number[] | null,
): MmpGuardada | null {
  const watts = porSegundo(serie, tiempos, bucketS);
  if (!watts.some((w) => Number.isFinite(w) && w > 0)) return null;
  const puntos = computeMmp([{ activity_id: "", start_date_local: "", bucket_s: bucketS, watts: [...watts] }], [...windows]);
  const out: Record<string, number> = {};
  for (const p of puntos) {
    const cabe = watts.length >= Math.max(1, Math.round(p.duration_s / bucketS));
    if (cabe && p.max_watts > 0) out[String(p.duration_s)] = p.max_watts;
  }
  return Object.keys(out).length > 0 ? out : null;
}

/** Lo que llega (del navegador o de la base) → la MMP, o `null` si no tiene la forma. */
export function leerMmpGuardada(v: unknown): MmpGuardada | null {
  if (v === null || typeof v !== "object" || Array.isArray(v)) return null;
  const out: Record<string, number> = {};
  for (const [k, w] of Object.entries(v as Record<string, unknown>)) {
    if (!/^[1-9]\d{0,5}$/.test(k)) return null;
    if (typeof w !== "number" || !Number.isInteger(w) || w <= 0 || w > VATIOS_IMPOSIBLES) return null;
    out[k] = w;
  }
  return Object.keys(out).length > 0 ? out : null;
}

/** Una MMP guardada con la actividad a la que pertenece (su id canónico y su día). */
export interface MmpDeActividad {
  activity_id: string;
  start_date_local: string;
  mmp: MmpGuardada;
}

/**
 * La curva de los streams (`computeMmp`) con las MMP guardadas encima: por
 * cada duración, el valor más alto y de qué actividad y día salió. A igualdad
 * se queda el de los streams.
 *
 * `degraded` es el de los streams: una MMP guardada sale de cubos de 1 s, así
 * que no degrada ninguna duración (la regla de `computeMmp`: degrada la que es
 * más corta que el cubo de alguna serie).
 */
export function combinarMmp(base: readonly MmpPoint[], guardadas: readonly MmpDeActividad[]): MmpPoint[] {
  return base.map((p) => {
    let mejor = p;
    for (const g of guardadas) {
      const w = g.mmp[String(p.duration_s)];
      if (w != null && w > mejor.max_watts) {
        mejor = { ...p, max_watts: w, achieved_in_activity_id: g.activity_id, achieved_at: g.start_date_local };
      }
    }
    return mejor;
  });
}
