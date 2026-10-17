/**
 * estilo-tabla-de-semanas.ts — EL ASPECTO de las tablas de semanas (semanas
 * en columnas, conceptos en filas): la Foto (`periodization-foto.tsx`) y la
 * tabla del mapa de temporada (`mapa-temporada/tabla-del-mapa.tsx`). Un solo
 * sitio para que las dos se lean como la misma familia de pantalla y pinten
 * la misma semana igual. La PALABRA del tipo de semana vive en
 * `lib/periodization/microcycle-type-label.ts`. ENTRADA (carga suave, la
 * primera semana del ciclo siguiente) es «E»: el tono de la carga, más claro
 * y con borde discontinuo, para que no se confunda con C, I ni D.
 */
import type { MicrocycleType } from "@/lib/planning/peak-weeks";

/** La etiqueta de la fila, fija a la izquierda al desplazar. */
export const ROW_LABEL_CLS =
  "sticky left-0 z-20 whitespace-nowrap border-r border-border bg-background px-2 py-1 text-left text-xs font-medium uppercase tracking-wider text-foreground/70";
export const CELL_CLS = "border-r border-b border-border px-1 py-0.5 align-middle";
/** Vacío: casi invisible, un único glifo (P0.2). Nunca "—" en celdas de datos. */
export const EMPTY_CELL_CLS = "text-muted-foreground";
/** Regla vertical más marcada en la primera columna de cada bloque de mesociclo/fase (P1.1). */
export const BLOCK_START_CLS = "border-l-2 border-l-border";
/** Zebra para las filas de métrica "planas" (sin color semántico propio) (P1.1). */
export const ZEBRA_ROW_CLS = "even:bg-muted/20";

/** Una letra por tipo de semana, para las columnas estrechas (la palabra va en el título). */
export const LETRA_TIPO_DE_SEMANA: Record<MicrocycleType, string> = {
  CARGA: "C",
  IMPACTO: "I",
  AJUSTE: "A",
  REC: "D",
  RECU: "R",
  ENTRADA: "E",
};

/** El color de cada tipo de semana (fila «Tipo»). */
export const CLASE_TIPO_DE_SEMANA: Record<MicrocycleType, string> = {
  CARGA: "bg-red-100 text-red-900 dark:bg-red-900/30 dark:text-red-200",
  IMPACTO: "bg-purple-100 font-semibold text-purple-900 dark:bg-purple-900/30 dark:text-purple-200",
  AJUSTE: "bg-amber-100 text-amber-900 dark:bg-amber-900/30 dark:text-amber-200",
  REC: "bg-emerald-100 font-semibold text-emerald-900 ring-1 ring-inset ring-emerald-500/60 dark:bg-emerald-900/40 dark:text-emerald-200 dark:ring-emerald-400/50",
  RECU: "bg-sky-100 font-semibold text-sky-900 ring-1 ring-inset ring-sky-500/60 dark:bg-sky-900/40 dark:text-sky-200 dark:ring-sky-400/50",
  ENTRADA:
    "bg-orange-50 text-orange-900 outline-1 -outline-offset-2 outline-dashed outline-orange-500/70 dark:bg-orange-950/40 dark:text-orange-200 dark:outline-orange-400/60",
};
