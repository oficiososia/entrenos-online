/**
 * Las palabras y los números de «Temporadas pasadas»: etiquetas del resumen
 * en castellano de entrenador y el formato del dinero (el mismo de /usage).
 * Puro y de cliente: solo `import type` del módulo del resumen, para no
 * arrastrar el SDK de IA al navegador.
 */
import type { Cierre, Disciplina, Fase, Senal } from "@/lib/ai/resumen-temporada-historica";
import type { EstadoDelResumen, VeredictoDelEntrenador } from "@/lib/corpus/temporadas-pasadas";
import { formatNumber } from "@/lib/format";
import { formatShortDate } from "@/lib/periodization/utils";

export const ETIQUETA_FASE: Record<Fase, string> = {
  base: "Base",
  construccion: "Construcción",
  especifico: "Específico",
  afinamiento: "Afinamiento",
  transicion: "Transición",
};

export const ETIQUETA_CIERRE: Record<Cierre, string> = {
  descarga: "Descarga",
  competicion: "Competición",
  consolidacion: "Consolidación",
};

export const ETIQUETA_SENAL: Record<Senal, string> = {
  fila: "Con fila",
  afinamiento: "Afinamiento",
  vispera: "Víspera",
  silencio: "Silencio después",
};

export const ETIQUETA_DISCIPLINA: Record<Disciplina, string> = {
  natacion: "Natación",
  ciclismo: "Ciclismo",
  carrera: "Carrera",
  fuerza: "Fuerza",
  otra: "Otra",
};

export const ETIQUETA_ESTADO: Record<EstadoDelResumen, string> = {
  pendiente: "Sin resumen",
  generado: "Generado",
  error: "Error",
};

export const ETIQUETA_VEREDICTO: Record<VeredictoDelEntrenador, string> = {
  pendiente: "—",
  confirmado: "Confirmado",
  corregido: "Corregido",
};

/** «$0,0712» — como /usage: 4 decimales por debajo de 1 $. */
export function dolares(v: number | null): string {
  if (v == null || !Number.isFinite(v)) return "—";
  return `$${formatNumber(v, Math.abs(v) >= 1 ? 2 : 4)}`;
}

/** «~$0,08» — una estimación no merece más de dos decimales. */
export function dolaresAprox(v: number): string {
  return `~$${formatNumber(v, 2)}`;
}

/** «1 jul – 11 ago». */
export function tramo(desde: string, hasta: string): string {
  return desde === hasta ? formatShortDate(desde) : `${formatShortDate(desde)} – ${formatShortDate(hasta)}`;
}
