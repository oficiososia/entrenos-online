// ESPEJO de entrenos-atleta/lib/carga/zonas-de-tp.ts — idéntico. Un arreglo aquí debe llevarse allí (y al revés).
/**
 * EL TIEMPO EN ZONAS DE UNA SESIÓN DE TRAININGPEAKS — de lo que ya se guarda.
 *
 * El `workouts.csv` de TrainingPeaks trae por sesión `HRZone1Minutes`…
 * `HRZone10Minutes` y `PWRZone1Minutes`…`PWRZone10Minutes` (minutos en cada
 * zona de SUS zonas). El importador ya las guarda tal cual en
 * `trainingpeaks_activities.datos` (la lista firmada de columnas,
 * `lib/importacion-tp/actividad-de-fila.ts`); hasta el 20-oct nadie las leía y
 * las tarjetas de tiempo en zonas decían «sin datos» de un atleta importado.
 *
 * Aquí, solo la traducción a los cubos que suma `aggregateZones`: minutos →
 * segundos, una entrada por zona hasta la última que trae dato (las de detrás,
 * vacías en el CSV —HRZone8-10, PWRZone7-10—, no son zonas). `null` si la
 * sesión no trae ninguna: así no cuenta como «actividad incluida».
 *
 * Puro. Lo llama `fetchAthleteZonas` (`lib/carga/coach-queries.ts`).
 */
import type { ZoneBucket } from "@/lib/actividades/zones-aggregate";

export type MetricaDeTp = "hr" | "power";

const PREFIJO: Record<MetricaDeTp, string> = { hr: "HRZone", power: "PWRZone" };

export function cubosDeTp(datos: unknown, metrica: MetricaDeTp): ZoneBucket[] | null {
  if (!datos || typeof datos !== "object") return null;
  const d = datos as Record<string, unknown>;
  const minutos: Array<number | null> = [];
  for (let z = 1; z <= 10; z++) {
    const v = d[`${PREFIJO[metrica]}${z}Minutes`];
    const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
    minutos.push(Number.isFinite(n) && n >= 0 ? n : null);
  }
  let ultima = -1;
  minutos.forEach((m, i) => {
    if (m != null) ultima = i;
  });
  if (ultima < 0 || minutos.every((m) => m == null || m === 0)) return null;
  return minutos.slice(0, ultima + 1).map((m, i) => ({ zone: `Z${i + 1}`, time: Math.round((m ?? 0) * 60) }));
}
