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
 * Con las piezas REALES del bloque (`calentamientoMedido`, `vueltaMedida`),
 * el resto se cuenta contra ellas: lo que se copia suma lo pedido con el
 * calentamiento que de verdad lleva, no con el de la doctrina.
 *
 * Quién lo llama: la composición de la sesión (`componerElMarco`,
 * lib/workouts/marco-compuesto.ts), que es la de lo copiado, lo
 * publicado y la carga.
 */

import type { DisciplineCode } from "@/lib/workouts/parser";
import { marcoDeLaSesion, textoDelResto, type Marco } from "./marco";
import { medirPrincipal } from "./verificar";

export interface RellenoDeLaSesion {
  /** Antes del calentamiento («28’ Z1-Z2»), o `null`. */
  antes: string | null;
  /** Antes de la vuelta a la calma, o `null`. */
  despues: string | null;
  /** Segundos de resto en total. */
  segundos: number;
}

export interface EntradaDelPedido {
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
  /**
   * Lo que miden las piezas REALES del bloque (s), si las tiene: el resto se
   * cuenta contra ellas y no contra la doctrina (`marcoDeLaSesion`).
   */
  calentamientoMedido?: number | null;
  vueltaMedida?: number | null;
}

/**
 * El MARCO de una sesión puesta con su duración (calentamiento + principal +
 * vuelta + resto), o `null` si no hay marco que poner (los casos de la
 * cabecera, menos «ya llena lo pedido»: entonces hay marco con resto 0).
 */
export function marcoDelPedido(args: EntradaDelPedido): Marco | null {
  const { disciplina, zona, duracionS } = args;
  if (disciplina === "natacion" || !zona || duracionS == null || !(duracionS > 0)) return null;
  if (args.objetivoDelBloqueS != null && args.objetivoDelBloqueS !== duracionS) return null;
  const medida = medirPrincipal(args.principal, disciplina, zona);
  if (medida.total == null) return null;
  return marcoDeLaSesion({
    disciplina,
    zona,
    nivel: args.nivel ?? 10,
    principal: medida.total,
    pedido: duracionS,
    zonaDelResto: args.zonaDelResto ?? null,
    calentamientoMedido: args.calentamientoMedido ?? null,
    vueltaMedida: args.vueltaMedida ?? null,
  });
}

/** El resto de un marco, o `null` si no falta nada. */
export function rellenoDelMarco(marco: Marco | null): RellenoDeLaSesion | null {
  if (!marco || !(marco.resto > 0)) return null;
  return { ...textoDelResto(marco), segundos: marco.resto };
}
