/**
 * zone-tokens.ts — Fuente ÚNICA de los tokens de color de dominio (zonas de
 * intensidad y fases del plan).
 *
 * Antes cada pantalla se inventaba su paleta y las vistas se contradecían:
 *   - Z4 salía VERDE en la Foto (token `--zone-z4`) y ÁMBAR en el
 *     calendario-día (`bg-amber-100` cableado por bandas n<=4).
 *   - La fase tenía CUATRO paletas: `phaseAccent` (teal/ámbar/naranja/azul),
 *     `PHASE_BG` (azul/naranja/rosa/piedra), el hex de `training_phases` de BD
 *     y los `${hex}1a` concatenados a mano por la timeline.
 *
 * Aquí vive el mapa; los componentes SOLO consumen. Los colores crudos están
 * en `app/globals.css` (`--zone-*`, `--phase-*`) y se usan por utilidad de
 * Tailwind (`bg-zone-z4/15`, `border-b-phase-peak`), nunca por hex literal.
 *
 * Nota: `ZoneCode` sigue declarado en `zone-badge.tsx` (fichero fuera de
 * alcance en este pase). Lo natural sería moverlo aquí y que el badge lo
 * importe; de momento se re-exporta para que los consumidores tengan un solo
 * sitio del que tirar.
 */

import {
  planPhaseFromTrainingPhaseCode,
  type PlanPhase,
} from "@/lib/periodization/discipline-volume";

import { isZoneCode } from "@/lib/workouts/codigos";

import type { ZoneCode } from "./zone-badge";

export type { ZoneCode };
export type { PlanPhase };

/* -------------------------------------------------------------------------- */
/* Zonas                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Tinte de FILA por zona (tablas densas: Foto, catálogo). Intensidades /15
 * claro y /20 oscuro — las mismas que `ZONE_BAND_TINT` en `catalog-sheet.tsx`,
 * para que "color = zona" lea igual en todas las pantallas.
 */
export const ZONE_ROW_TINT: Record<ZoneCode, string> = {
  Z1: "bg-zone-z1/15 dark:bg-zone-z1/20",
  Z2: "bg-zone-z2/15 dark:bg-zone-z2/20",
  Z3: "bg-zone-z3/15 dark:bg-zone-z3/20",
  Z4: "bg-zone-z4/15 dark:bg-zone-z4/20",
  Z5: "bg-zone-z5/15 dark:bg-zone-z5/20",
  Z6: "bg-zone-z6/15 dark:bg-zone-z6/20",
  Z7: "bg-zone-z7/15 dark:bg-zone-z7/20",
  Z8: "bg-zone-z8/15 dark:bg-zone-z8/20",
};

/**
 * Tinte de TARJETA/chip por zona (celdas del calendario, píldoras de sesión).
 * Más saturado que la fila porque el elemento es pequeño y va sobre `--card`,
 * pero el texto se deja en `text-foreground`: el color comunica la zona y el
 * contraste del texto queda garantizado (>12:1 en ambos temas) en vez de
 * depender de parejas `text-<color>-900` que en oscuro se caían.
 */
export const ZONE_SESSION_TINT: Record<ZoneCode, string> = {
  Z1: "bg-zone-z1/20 text-foreground dark:bg-zone-z1/30",
  Z2: "bg-zone-z2/20 text-foreground dark:bg-zone-z2/30",
  Z3: "bg-zone-z3/20 text-foreground dark:bg-zone-z3/30",
  Z4: "bg-zone-z4/20 text-foreground dark:bg-zone-z4/30",
  Z5: "bg-zone-z5/20 text-foreground dark:bg-zone-z5/30",
  Z6: "bg-zone-z6/20 text-foreground dark:bg-zone-z6/30",
  Z7: "bg-zone-z7/20 text-foreground dark:bg-zone-z7/30",
  Z8: "bg-zone-z8/20 text-foreground dark:bg-zone-z8/30",
};

/**
 * Color PLENO por zona, sin transparencia. Para superficies pequeñas donde el
 * color ES el dato y no el fondo de un texto: los tramos de la barra apilada
 * del reparto por zona (`ZoneSplitBar`). Los tintes de arriba (/15, /20) se
 * lavan y dejan de distinguirse cuando el tramo mide 4px.
 */
export const ZONE_SOLID: Record<ZoneCode, string> = {
  Z1: "bg-zone-z1",
  Z2: "bg-zone-z2",
  Z3: "bg-zone-z3",
  Z4: "bg-zone-z4",
  Z5: "bg-zone-z5",
  Z6: "bg-zone-z6",
  Z7: "bg-zone-z7",
  Z8: "bg-zone-z8",
};

/** `zones.code` llega de BD como `string`; la guarda vive en `lib/workouts/codigos.ts`. */
export { isZoneCode };

/**
 * Normaliza el código de zona que traen las asignaciones/bloques (`"Z4"`,
 * `"z4"`, y algún `"4"` suelto) al `ZoneCode` canónico. Devuelve `null` cuando
 * la sesión no tiene zona (p. ej. la fuerza, cuya dosis va en el texto).
 */
export function zoneCodeFromString(zone: string | null | undefined): ZoneCode | null {
  if (!zone) return null;
  const digits = zone.replace(/\D/g, "");
  if (!digits) return null;
  const candidate = `Z${Number(digits)}`;
  return isZoneCode(candidate) ? candidate : null;
}

/* -------------------------------------------------------------------------- */
/* Fases                                                                      */
/* -------------------------------------------------------------------------- */

export interface PhaseToken {
  /** Etiqueta corta en castellano (fallback cuando no hay nombre de BD). */
  label: string;
  /** Tinte de fondo + texto legible, para celdas de tabla y chips de fase. */
  tint: string;
  /** Acento de borde inferior (selector de semana del calendario-día). */
  accentBorder: string;
  /** Color plano del token, para el punto/indicador de la fase. */
  dot: string;
  /** Variable CSS cruda, para `color-mix()` en estilos inline. */
  cssVar: string;
}

/**
 * Un token por fase canónica (`PlanPhase`). Los colores son los mismos
 * `training_phases.color_hex` que ya vivían en BD, expuestos como
 * `--phase-*` en `globals.css`, de modo que la timeline (que pinta con el hex
 * de BD) y las vistas estáticas hablan por fin el mismo idioma.
 */
export const PHASE_TOKENS: Record<PlanPhase, PhaseToken> = {
  base: {
    label: "Base",
    tint: "bg-phase-base/15 text-phase-base-ink dark:bg-phase-base/25",
    accentBorder: "border-b-phase-base",
    dot: "bg-phase-base",
    cssVar: "var(--phase-base)",
  },
  build: {
    label: "Específico",
    tint: "bg-phase-build/15 text-phase-build-ink dark:bg-phase-build/25",
    accentBorder: "border-b-phase-build",
    dot: "bg-phase-build",
    cssVar: "var(--phase-build)",
  },
  peak: {
    label: "Pico",
    tint: "bg-phase-peak/15 text-phase-peak-ink dark:bg-phase-peak/25",
    accentBorder: "border-b-phase-peak",
    dot: "bg-phase-peak",
    cssVar: "var(--phase-peak)",
  },
  taper: {
    label: "Descarga",
    tint: "bg-phase-taper/15 text-phase-taper-ink dark:bg-phase-taper/25",
    accentBorder: "border-b-phase-taper",
    dot: "bg-phase-taper",
    cssVar: "var(--phase-taper)",
  },
  maintenance: {
    label: "Mantenimiento",
    tint: "bg-phase-maintenance/15 text-phase-maintenance-ink dark:bg-phase-maintenance/25",
    accentBorder: "border-b-phase-maintenance",
    dot: "bg-phase-maintenance",
    cssVar: "var(--phase-maintenance)",
  },
  transition: {
    label: "Transición",
    tint: "bg-phase-transition/15 text-phase-transition-ink dark:bg-phase-transition/25",
    accentBorder: "border-b-phase-transition",
    dot: "bg-phase-transition",
    cssVar: "var(--phase-transition)",
  },
};

/**
 * Token de fase a partir del `training_phases.code` de BD (o de cualquier
 * alias que entienda `planPhaseFromTrainingPhaseCode`). Sin código → `base`,
 * el mismo fallback que usa el motor.
 */
export function phaseTokenFromCode(code: string | null | undefined): PhaseToken {
  return PHASE_TOKENS[planPhaseFromTrainingPhaseCode(code)];
}

/**
 * Fondo translúcido a partir de un color ARBITRARIO (el `color_hex` que
 * guarda BD por fase). Sustituye a la concatenación `${hex}1a`, que asumía
 * que el color siempre venía en `#rrggbb` (con `#rgb`, `oklch()` o cualquier
 * otra notación producía un color inválido y el fondo desaparecía sin avisar).
 */
export function phaseSurfaceFromHex(colorHex: string, percent = 12): string {
  return `color-mix(in oklab, ${colorHex} ${percent}%, transparent)`;
}

/**
 * Borde translúcido a partir del mismo `color_hex`. Sustituye a `${hex}55`.
 */
export function phaseBorderFromHex(colorHex: string, percent = 35): string {
  return `color-mix(in oklab, ${colorHex} ${percent}%, transparent)`;
}
