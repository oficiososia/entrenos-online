/**
 * El volumen que enseña una celda del catálogo, en una línea.
 *
 * Vive aparte porque lo pintan DOS superficies (el mapa de la hoja y la
 * pantalla de la celda) y la precedencia no es obvia: manda el volumen
 * CANÓNICO de zona del Excel del entrenador (segundos en disciplinas de
 * tiempo, metros en las de distancia) y solo si no hay se cae al objetivo del
 * bloque. Duplicar esa cascada en cada vista es cómo se acaba enseñando dos
 * números distintos para la misma celda.
 */

import { formatVolume, formatDuration } from "@/lib/format";

export interface CellVolumeSource {
  zone_volume_seconds: number | null;
  zone_volume_meters: number | null;
  target_volume_meters: number | null;
  target_duration_seconds: number | null;
}

export function cellVolumeLabel(row: CellVolumeSource): string {
  if (row.zone_volume_seconds != null && row.zone_volume_seconds > 0) {
    return `${Math.round(row.zone_volume_seconds / 60)}'`;
  }
  if (row.zone_volume_meters != null && row.zone_volume_meters > 0) {
    // Por `formatVolume` y no `${m}m` a mano: esta rama y la de abajo salen de
    // la MISMA función, y con dos escrituras distintas la misma tabla pintaba
    // «1500m» en una celda y «2350 m» en la de al lado.
    return formatVolume(row.zone_volume_meters);
  }
  if (row.target_volume_meters != null && row.target_volume_meters > 0) {
    return formatVolume(row.target_volume_meters);
  }
  return formatDuration(row.target_duration_seconds);
}

/**
 * El arco de la escalera: `1500m → 3000m`. Si los dos extremos son el mismo
 * nivel (o miden igual) devuelve un solo valor — una flecha entre dos números
 * idénticos es ruido que finge progresión.
 */
export function cellVolumeRange(
  low: CellVolumeSource | null,
  high: CellVolumeSource | null,
): string {
  if (!low && !high) return "";
  const a = low ? cellVolumeLabel(low) : "";
  const b = high ? cellVolumeLabel(high) : "";
  if (!a) return b;
  if (!b || a === b) return a;
  return `${a} → ${b}`;
}

/**
 * El volumen del PRINCIPAL de una celda, como NÚMERO crudo (no etiqueta) y en
 * la unidad que pide la disciplina — el `mainAmount` que
 * `lib/library/warmup-cooldown-resolver.ts` necesita para escalar el
 * calentamiento/vuelta a la calma asociados al tamaño real de ESTE peldaño.
 *
 * MISMA precedencia que `cellVolumeLabel` (zona canónica del Excel del
 * entrenador antes que el objetivo del bloque), pero sin la cascada
 * cross-unidad de esa función (que prueba segundos y LUEGO metros sin mirar
 * la disciplina — vale para "lo primero que haya" en una etiqueta, no para
 * escalar: mezclar segundos de una fila y metros de otra daría un ratio sin
 * sentido). Aquí se pide explícitamente la unidad (`measure`) y solo se mira
 * el par de campos de esa unidad.
 */
export function mainAmountForScaling(
  row: CellVolumeSource,
  measure: "meters" | "seconds",
): number | null {
  if (measure === "meters") {
    if (row.zone_volume_meters != null && row.zone_volume_meters > 0) {
      return row.zone_volume_meters;
    }
    if (row.target_volume_meters != null && row.target_volume_meters > 0) {
      return row.target_volume_meters;
    }
    return null;
  }
  if (row.zone_volume_seconds != null && row.zone_volume_seconds > 0) {
    return row.zone_volume_seconds;
  }
  if (row.target_duration_seconds != null && row.target_duration_seconds > 0) {
    return row.target_duration_seconds;
  }
  return null;
}
