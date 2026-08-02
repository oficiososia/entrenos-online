/**
 * Tokens visuales de la SALUD de la escalera — el equivalente para esta hoja
 * de lo que `components/domain/zone-tokens.ts` es para las zonas: un único
 * sitio donde vive «este estado se pinta así», para que el badge que acompaña
 * a la curva de la celda (ver la sección "Dureza de los peldaños" en
 * catalog-sheet.tsx) no pueda divergir de su propia paleta.
 *
 * Reglas que cumplen estas clases:
 *   - Paleta ya establecida en el proyecto: emerald = bien, amber = flojo,
 *     red = mal, `muted` = vacío. No se reusan los tokens `--zone-*` porque en
 *     esta misma hoja el color YA significa zona; reciclarlos crearía dos
 *     lecturas contradictorias del mismo color.
 *   - Pareja clara/oscura explícita en cada entrada. La app se usa en oscuro.
 *   - El color NUNCA es el único canal: el badge siempre lleva además la
 *     frase completa del veredicto en `title`.
 */

import type { LadderHealth } from "@/lib/library/ladder-health";

export interface LadderHealthToken {
  /** Nombre del estado tal y como se lee en el badge. */
  label: string;
  /** Qué significa, en una línea. */
  hint: string;
  /** Clases del badge (fondo + texto). */
  cell: string;
  /** Clases de un cuadradito de este color, si se necesita fuera del badge. */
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
