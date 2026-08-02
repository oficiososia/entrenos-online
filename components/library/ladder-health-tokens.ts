/**
 * Tokens visuales de la SALUD de la escalera — el equivalente para el mapa de
 * calor de lo que `components/domain/zone-tokens.ts` es para las zonas: un
 * único sitio donde vive «este estado se pinta así», para que la leyenda y las
 * celdas no puedan divergir.
 *
 * Reglas que cumplen estas clases:
 *   - Paleta ya establecida en el proyecto: emerald = bien, amber = flojo,
 *     red = mal, `muted` = vacío. No se reusan los tokens `--zone-*` porque en
 *     esta misma hoja el color YA significa zona; reciclarlos crearía dos
 *     lecturas contradictorias del mismo color.
 *   - Pareja clara/oscura explícita en cada entrada. La app se usa en oscuro.
 *   - El color NUNCA es el único canal: cada celda pinta además el recorrido
 *     numérico (`verdict.chip`) y lleva la frase completa en `title`/`aria`.
 */

import type { LadderHealth, LadderHealthVerdict } from "@/lib/library/ladder-health";
import { LADDER_HEALTH_ORDER } from "@/lib/library/ladder-health";

export interface LadderHealthToken {
  /** Nombre del estado tal y como se lee en la leyenda. */
  label: string;
  /** Qué significa, en una línea. */
  hint: string;
  /** Clases de la celda del mapa (fondo + texto). */
  cell: string;
  /** Clases del cuadradito de la leyenda. */
  swatch: string;
}

export const LADDER_HEALTH_TOKENS: Record<LadderHealth, LadderHealthToken> = {
  sana: {
    label: "Progresa",
    hint: "recorrido de dureza amplio",
    cell: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200",
    swatch: "bg-emerald-300 dark:bg-emerald-800",
  },
  floja: {
    label: "Progresa poco",
    hint: "se mueve, pero apenas",
    cell: "bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200",
    swatch: "bg-amber-300 dark:bg-amber-800",
  },
  plana: {
    label: "Plana o sin escalera",
    hint: "no progresa, retrocede o no se puede medir",
    cell: "bg-red-100 text-red-900 dark:bg-red-950/60 dark:text-red-200",
    swatch: "bg-red-300 dark:bg-red-900",
  },
  vacia: {
    label: "Vacía",
    hint: "no hay entreno en esa coordenada",
    cell: "bg-muted/40 text-muted-foreground/60",
    swatch: "bg-muted-foreground/20",
  },
};

/** Los cuatro estados en orden de leyenda (mejor → peor). */
export const LADDER_HEALTH_LEGEND = LADDER_HEALTH_ORDER.map((health) => ({
  health,
  ...LADDER_HEALTH_TOKENS[health],
}));

/**
 * Frase completa de una celda para `title` / `aria-label`. Incluye la
 * coordenada porque en un mapa de 400 celdas el lector de pantalla no tiene
 * de dónde sacarla.
 */
export function ladderHealthCellLabel(
  verdict: LadderHealthVerdict,
  coord: { zone: string; objective: string; level: number },
): string {
  return `${coord.zone} · ${coord.objective} · N${coord.level} — ${verdict.label}`;
}
