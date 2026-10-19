/**
 * piscina.ts — LA PISCINA DE 50 sobre una ESTRUCTURA de natación. Puro.
 *
 * Decisión del entrenador (17-oct-2026): «en natación se mide por volumen de
 * metros, y hay que tener en cuenta para qué piscina se planifica, de 25 o
 * 50». En una piscina de 50 TODA distancia (calentamiento, técnica, principal
 * y vuelta a la calma) es múltiplo de 50.
 *
 * UN CONCEPTO, UN SITIO: la regla numérica es `pasoDePiscina` /
 * `redondearAPiscina` (`grano.ts`, «LA PISCINA MANDA»); la piscina que manda es
 * `piscinaQueManda` (`lib/athletes/piscina-natacion.ts`). Aquí vive lo que se
 * hace con ELLAS sobre un árbol de pasos:
 *   · `violacionesDeLaPiscina` — decir qué distancias no son de 50 (lo usa la
 *     verificación de «Pide un entreno», `lib/library/pedido/verificar.ts`);
 *   · `alinearEstructuraAPiscina` — llevarlas a 50 (lo usa el ensamblado de
 *     Swim Pro, `assembleSwimStructure`, que también sirve a calentamientos,
 *     técnica y vueltas a la calma).
 *
 * Con piscina de 25 (o sin piscina) no hace nada: el múltiplo de 25 ya lo
 * exige la ley dura.
 */

import { pasoDePiscina, redondearAPiscina } from "@/lib/workouts/grano";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";

/** Las distancias de trabajo (no los descansos) de una estructura, desplegadas. */
export function distanciasDeLaEstructura(steps: readonly Step[], out: number[] = []): number[] {
  for (const s of steps) {
    if (s.children?.length) distanciasDeLaEstructura(s.children, out);
    if ((s.type === "interval" || s.type === "ramp") && s.distance_m != null && s.distance_m > 0) out.push(s.distance_m);
  }
  return out;
}

/**
 * Con PISCINA DE 50, cada distancia va de 50 en 50: `pasoDePiscina` dice 50
 * solo si TODAS lo son. Con 25 (o sin piscina) no añade nada.
 */
export function violacionesDeLaPiscina(structure: WorkoutStructure, piscina: 25 | 50 | null | undefined): string[] {
  if (piscina !== 50) return [];
  const distancias = distanciasDeLaEstructura(structure.steps ?? []);
  if (pasoDePiscina(distancias) === 50) return [];
  const fuera = [...new Set(distancias.filter((d) => pasoDePiscina([d]) !== 50))];
  return [`piscina de 50: las distancias van de 50 en 50 y ${fuera.map((d) => `${d}`).join(", ")} m no`];
}

/**
 * Lleva cada distancia a múltiplo de 50 (la más cercana, nunca menos de un
 * largo). Devuelve pasos NUEVOS y las parejas `[antes, después]` que movió. Con
 * piscina distinta de 50 devuelve los mismos pasos y nada movido.
 */
export function alinearEstructuraAPiscina(
  steps: readonly Step[],
  piscina: 25 | 50 | null | undefined,
): { steps: Step[]; movidas: Array<[number, number]> } {
  if (piscina !== 50) return { steps: steps as Step[], movidas: [] };
  const movidas: Array<[number, number]> = [];
  const alinear = (lista: readonly Step[]): Step[] =>
    lista.map((s) => {
      const copia: Step = { ...s };
      if (s.children) copia.children = alinear(s.children);
      if ((s.type === "interval" || s.type === "ramp") && s.distance_m != null && s.distance_m > 0 && s.distance_m % 50 !== 0) {
        const d = redondearAPiscina(s.distance_m, 50);
        movidas.push([s.distance_m, d]);
        copia.distance_m = d;
      }
      return copia;
    });
  return { steps: alinear(steps), movidas };
}
