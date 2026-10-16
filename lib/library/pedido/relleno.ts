/**
 * relleno.ts — EL RESTO de una sesión PUESTA con la duración que él pidió
 * («2 h bici series Z4» → `planned_duration_s` = 7200), para lo que se COPIA a
 * TrainingPeaks. Puro. Propuesta §6 y P8.
 *
 * Él escribe solo la principal y la duración aparte; el peldaño no lleva el
 * resto (como en su TP). Al copiar, el resto vuelve con LA MISMA cuenta que le
 * enseñó el pop-up (`marcoDeLaSesion`: calentamiento de su doctrina +
 * principal + vuelta, y lo que falta en Z1-Z2 —o la zona que él dijo—, la
 * mitad antes del calentamiento y la otra mitad antes de la vuelta).
 *
 * Cuándo NO hay resto (`null`):
 *   · nado: la duración pedida va en segundos y su marco en metros; sin ritmo
 *     no hay cuenta honesta (la sesión de nado se pide en metros);
 *   · el bloque declara su duración y no es la pedida: entonces
 *     `planned_duration_s` ya REESCALA la principal (`prescripcionServida`,
 *     lib/workouts/assignment-prescription.ts: «208' continuo Z2» → 120') y
 *     añadir resto la contaría dos veces;
 *   · la principal no se lee entera (sin total) o ya llena lo pedido.
 *
 * Quién lo llama: `app/(app)/periodization/copiar-sesion-actions.ts`.
 */

import type { DisciplineCode } from "@/lib/workouts/parser";
import { marcoDeLaSesion, textoDelResto } from "./marco";
import { medirPrincipal } from "./verificar";

export interface RellenoDeLaSesion {
  /** Antes del calentamiento («28’ Z1-Z2»), o `null`. */
  antes: string | null;
  /** Antes de la vuelta a la calma, o `null`. */
  despues: string | null;
  /** Segundos de resto en total. */
  segundos: number;
}

export function rellenoHastaLaDuracion(args: {
  disciplina: DisciplineCode;
  zona: string | null;
  /** Nivel del bloque (el factor de su calentamiento). */
  nivel: number | null;
  /** La principal, en su notación (la del catálogo). */
  principal: string;
  /** La duración con la que se puso (s). */
  duracionS: number | null;
  /** `workout_blocks.target_duration_seconds`. */
  objetivoDelBloqueS: number | null;
  zonaDelResto?: string | null;
}): RellenoDeLaSesion | null {
  const { disciplina, zona, duracionS } = args;
  if (disciplina === "natacion" || !zona || duracionS == null || !(duracionS > 0)) return null;
  if (args.objetivoDelBloqueS != null && args.objetivoDelBloqueS !== duracionS) return null;
  const medida = medirPrincipal(args.principal, disciplina, zona);
  if (medida.total == null) return null;
  const marco = marcoDeLaSesion({
    disciplina,
    zona,
    nivel: args.nivel ?? 10,
    principal: medida.total,
    pedido: duracionS,
    zonaDelResto: args.zonaDelResto ?? null,
  });
  if (!(marco.resto > 0)) return null;
  return { ...textoDelResto(marco), segundos: marco.resto };
}
