/**
 * LA POTENCIA NORMALIZADA (NP) de una serie de vatios — la de Coggan (Allen y
 * Coggan, «Training and Racing with a Power Meter»): la media móvil de 30 s, a
 * la cuarta potencia, su media, y la raíz cuarta.
 *
 * Es lo que pide el TSS de bici (`tssCycling`, `lib/actividades/metrics.ts`): con la
 * potencia MEDIA, una salida con cambios de ritmo (subidas, series, rodar en
 * grupo) sale como si fuera a ritmo constante, y su TSS se queda corto el
 * cuadrado de su índice de variabilidad (NP/media). Medido el 20-oct-2026 en un
 * atleta importado de TrainingPeaks: VI mediano ≈ 1,1, es decir, un −20 % de
 * TSS de bici solo por usar la media.
 *
 * intervals.icu ya la dan (`weighted_average_watts`). Las salidas que
 * solo existen en TrainingPeaks no: el CSV de «Export Data» no trae NP, así que
 * sale de la serie de vatios de su .FIT, en el navegador
 * (`lib/importacion-tp/fichero-de-entreno.ts`), con los mismos cubos de 1 s que
 * la MMP, y se guarda junto a ella (`trainingpeaks_mmp.np_watts`).
 *
 * Puro.
 */

import { porSegundo } from "@/lib/actividades/serie";

/** La ventana de la media móvil de la NP, en segundos (la de Coggan). */
export const VENTANA_NP_S = 30;

/**
 * La NP de una serie de vatios a cubos de `bucketS` segundos, o `null` si la
 * serie no llega a una ventana o no tiene ni un vatio. Una muestra sin vatios
 * cuenta como 0 W (igual que en la MMP). `tiempos`: el segundo de cada
 * muestra; con él, la serie pasa antes a un valor por cubo de verdad
 * (`porSegundo`, la «grabación inteligente»), como la MMP.
 */
export function potenciaNormalizada(
  serie: ReadonlyArray<number | null>,
  bucketS = 1,
  tiempos?: readonly number[] | null,
): number | null {
  if (!Number.isFinite(bucketS) || bucketS <= 0) return null;
  const watts = porSegundo(serie, tiempos, bucketS);
  const ventana = Math.max(1, Math.round(VENTANA_NP_S / bucketS));
  if (watts.length < ventana) return null;
  const v = (i: number) => {
    const w = watts[i];
    return typeof w === "number" && Number.isFinite(w) && w > 0 ? w : 0;
  };
  let suma = 0;
  for (let i = 0; i < ventana; i++) suma += v(i);
  let cuartas = 0;
  let n = 0;
  let algunVatio = suma > 0;
  for (let i = ventana - 1; i < watts.length; i++) {
    if (i >= ventana) {
      suma += v(i) - v(i - ventana);
      if (v(i) > 0) algunVatio = true;
    }
    const media = suma / ventana;
    cuartas += media ** 4;
    n++;
  }
  if (!algunVatio || n === 0) return null;
  const np = (cuartas / n) ** 0.25;
  return Number.isFinite(np) && np > 0 ? Math.round(np) : null;
}
