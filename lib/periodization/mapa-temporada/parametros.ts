/**
 * parametros.ts — Los PARÁMETROS DE DOCTRINA del mapa de temporada que no
 * existían en ningún otro sitio, con su defecto y su procedencia.
 *
 * Lo lee `mapa-temporada.ts`; el llamante puede pisar cualquiera con
 * `entrada.parametros`. Norma del dueño: los valores de doctrina los calibra
 * el entrenador, no el código — aquí se proponen, no se recalibran.
 *
 * LO QUE NO ESTÁ AQUÍ, A PROPÓSITO (vive en su fuente única y se reusa):
 *   · tau 42/7 y la recursión del CTL/ATL → `doctrina-carga.ts`;
 *   · el tope de rampa semanal (`min(30%·CTL, 8)`, 5 en carrera) →
 *     `rampCapPerWeek` (ctl-objetivo.ts) sobre `doctrina-carga.ts`;
 *   · días de afinamiento, recorte del afinamiento, días de recuperación y
 *     rango de TSB por prioridad×distancia → `computeEventWindow`
 *     (event-windows.ts; Bosquet 2007, Mujika & Padilla 2003);
 *   · ondulación carga/descarga y factor de horas de cada semana →
 *     `mesocycleWeekPlan` (mesocycle-progression.ts) con el ciclo del atleta;
 *   · volumen por fase y reparto de tiempo entre deportes →
 *     `phaseVolumeFactor` / `timeShareFor` (discipline-volume.ts);
 *   · IF por zona → `ZONE_IF` (target-tss.ts);
 *   · sesiones de fuerza por fase → `GYM_SESIONES_POR_FASE` /
 *     `GYM_MINIMO_POR_FASE` (doctrina-gimnasio.ts).
 */

import type { EventPriority } from "@/lib/planning/event-windows";
import { MICROCYCLE_TYPE_FACTORS } from "@/lib/periodization/microcycle-type-factors";
import { ZONE_IF } from "@/lib/periodization/target-tss";

export interface ParametrosMapaTemporada {
  /**
   * Rango de TSB objetivo la mañana de la carrera, por prioridad. Lo que no se
   * pise aquí sale de `computeEventWindow` (A: +15/+25, B: +5/+15, C: sin
   * objetivo — «modelo universal» TrainingPeaks/Friel/Coggan, ver la cabecera
   * de event-windows.ts; `[heuristica]`, sin RCT que fije el número).
   * `null` para una prioridad = no se comprueba.
   */
  rango_tsb_por_prioridad: Partial<Record<EventPriority, { min: number; max: number } | null>>;

  /**
   * IF con el que se convierten horas en TSS cuando el llamante no pasa la
   * mezcla de zonas de la metodología para esa fase: `ZONE_IF.Z2` (0,70 → 49
   * TSS/h), «como si todo fuera rodaje aeróbico».
   * `[SUPOSICIÓN]` — no sale de su histórico ni de un estudio: es el valor
   * neutro de la tabla que ya usa la Foto. Cuando se usa, el mapa lo AVISA
   * (`carga_estimada_sin_metodologia`).
   */
  if_sin_mezcla: number;

  /**
   * Factor de carga de los días de recuperación tras una carrera
   * (`dias_transicion`). `MICROCYCLE_TYPE_FACTORS.REC` (0,67).
   * `[SUPOSICIÓN]` sobre un dato `[evidencia]`: el 0,67 es su descarga MEDIDA
   * (11 semanas de su histórico, P8); aplicarlo a los días posteriores a una
   * prueba es suponer que su recuperación post-carrera se parece a su
   * descarga. `computeEventWindow` solo dice «sin cargas duras», no cuánto.
   */
  factor_carga_transicion: number;

  /**
   * Prioridades que, entre dos carreras seguidas, deben caber con la
   * recuperación de la primera más el afinamiento de la segunda. Defecto
   * solo `A`: una B se afina corto y una C se corre entrenando (doctrina de
   * `taperWeeksForEvent`). `[heuristica]` que la regla se limite a las A.
   */
  prioridades_que_chocan: EventPriority[];
}

export const PARAMETROS_MAPA_POR_DEFECTO: ParametrosMapaTemporada = {
  rango_tsb_por_prioridad: {},
  if_sin_mezcla: ZONE_IF.Z2!,
  factor_carga_transicion: MICROCYCLE_TYPE_FACTORS.REC!,
  prioridades_que_chocan: ["A"],
};

/** Los parámetros efectivos: los defectos con lo que pise el llamante encima. */
export function resolverParametros(
  pisados?: Partial<ParametrosMapaTemporada> | null,
): ParametrosMapaTemporada {
  return {
    ...PARAMETROS_MAPA_POR_DEFECTO,
    ...(pisados ?? {}),
    rango_tsb_por_prioridad: {
      ...PARAMETROS_MAPA_POR_DEFECTO.rango_tsb_por_prioridad,
      ...(pisados?.rango_tsb_por_prioridad ?? {}),
    },
  };
}
