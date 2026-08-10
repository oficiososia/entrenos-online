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
    return `${row.zone_volume_meters}m`;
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
