/**
 * indice-de-semanas.ts — Las cuentas por semana que necesita CUALQUIER vista
 * que pinte semanas de un plan con sus sesiones editables: el nº de cada
 * semana en el plan («Sem 3»), su posición dentro del bloque (la que resuelve
 * la progresión en el detalle de una sesión), la lista ordenada de semanas
 * (destino de «Duplicar») y la sesión que sigue viva tras un refresco.
 *
 * PURO, sin BD. Trabaja sobre «bloques con sus semanas» (`BloqueDeSemanas`),
 * que es lo que cumple un `MesocycleRow` entero y lo que arma el mapa de
 * temporada del atleta con solo los ids y las fechas de sus bloques.
 *
 * Lo llaman `components/periodization/semana-editable.tsx` (el contenedor de
 * la semana editable) y `periodization-timeline.tsx` (la vista de semanas de
 * `/periodization/[id]`). Lo prueba `indice-de-semanas.test.ts`.
 */

import type { AssignmentRow, MicrocycleRow } from "./queries";

/** Un bloque con sus semanas: lo mínimo para numerarlas. `MesocycleRow` lo cumple. */
export interface BloqueDeSemanas {
  id: string;
  start_date: string;
  end_date: string;
  microcycles: MicrocycleRow[];
}

export interface IndiceDeSemanas {
  /** Todas las semanas del plan, a través de los bloques y por fecha. */
  semanas: Array<{ id: string; week_start: string }>;
  /** `microcycle_id` → nº de la semana en el plan (1-based). */
  numeroEnElPlan: Map<string, number>;
  /** `microcycle_id` → semana dentro de su bloque (1-based, nunca menos de 1). */
  semanaEnElBloque: Map<string, number>;
}

const MS_POR_DIA = 1000 * 60 * 60 * 24;

export function indiceDeSemanas(bloques: readonly BloqueDeSemanas[]): IndiceDeSemanas {
  const semanas: Array<{ id: string; week_start: string }> = [];
  const semanaEnElBloque = new Map<string, number>();
  for (const bloque of bloques) {
    const inicioDelBloque = new Date(bloque.start_date);
    for (const semana of bloque.microcycles) {
      semanas.push({ id: semana.id, week_start: semana.week_start });
      const dias = Math.round((new Date(semana.week_start).getTime() - inicioDelBloque.getTime()) / MS_POR_DIA);
      semanaEnElBloque.set(semana.id, Math.max(1, Math.floor(dias / 7) + 1));
    }
  }
  semanas.sort((a, b) => a.week_start.localeCompare(b.week_start));
  const numeroEnElPlan = new Map(semanas.map((s, i) => [s.id, i + 1] as const));
  return { semanas, numeroEnElPlan, semanaEnElBloque };
}

/** La asignación `id` tal como está AHORA en las semanas (o `null` si ya no está). */
export function buscarAsignacion(bloques: readonly BloqueDeSemanas[], id: string): AssignmentRow | null {
  for (const bloque of bloques) {
    for (const semana of bloque.microcycles) {
      const encontrada = semana.assignments.find((a) => a.id === id);
      if (encontrada) return encontrada;
    }
  }
  return null;
}
