/**
 * parametros.ts — Los PARÁMETROS DE DOCTRINA del mapa de temporada que no
 * existían en ningún otro sitio, con su defecto y su procedencia.
 *
 * Lo lee `mapa-temporada.ts` (y `casillas.ts`, `carga-prevista.ts`); el llamante puede pisar cualquiera con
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
 *   · IF por zona → `ifDeLaZona` (lib/zones.ts);
 *   · sesiones de fuerza por fase → `GYM_SESIONES_POR_FASE` /
 *     `GYM_MINIMO_POR_FASE` (doctrina-gimnasio.ts).
 */

import type { EventPriority } from "@/lib/planning/event-windows";
import type { ZoneCode } from "@/lib/library/types";
import { VOLUMEN_DESCARGA_MEDIDO_P8 } from "@/lib/periodization/microcycle-type-factors";
import type { TrainingPhaseCode } from "@/lib/periodization/phase-map";
import { ifDeLaZona } from "@/lib/zones";

/**
 * La zona del «rodaje aeróbico» que el mapa supone cuando no sabe más: la de
 * `if_sin_mezcla`, la base de una casilla con zona de foco y toda la carga de
 * una casilla `sin_carga`. Una sola constante para que las tres suposiciones
 * no puedan divergir por defecto.
 */
// Z1 desde el 21-oct-2026: en Cejuela el rodaje es Z1 (decisión del entrenador).
const ZONA_RODAJE_POR_DEFECTO: ZoneCode = "Z1";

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
   * mezcla de zonas de la metodología para esa fase: el IF del rodaje,
   * `ifDeLaZona("Z1")` sin deporte (0,70 → 49 TSS/h con IF²), «como si todo
   * fuera rodaje aeróbico».
   * `[SUPOSICIÓN]` — no sale de su histórico ni de un estudio: es el valor
   * neutro de la tabla que ya usa la Foto. Cuando se usa, el mapa lo AVISA
   * (`carga_estimada_sin_metodologia`).
   */
  if_sin_mezcla: number;

  /**
   * Factor de carga de los días de recuperación tras una carrera
   * (`dias_transicion`). `VOLUMEN_DESCARGA_MEDIDO_P8` (0,67). NO sigue al
   * factor de descarga del motor (`factor-de-descarga.ts`, 0,70 desde el
   * 17-oct-2026): la decisión del entrenador fue sobre la semana de descarga
   * del bloque, no sobre la recuperación tras una carrera.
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

  /* ── Casillas en blanco o escritas a mano (14-oct-2026) ─────────────────── */

  /**
   * Fase con la que se calcula una casilla de resistencia sin fase (en blanco,
   * o con solo zona/carga/nota). Defecto `base`: es el defecto que ya aplica el
   * motor a una fase que no se conoce (`planPhaseFromTrainingPhaseCode(null)`
   * y `motorPhaseFromTrainingPhaseCode(null)` → base, «fallback seguro» de
   * phase-map.ts), con la ondulación del ciclo del atleta como cualquier
   * bloque. `[SUPOSICIÓN]`: no dice qué haría él; por eso se AVISA
   * (`carga_aproximada_sin_definir`) y nunca se le exige rellenarlo.
   */
  fase_si_en_blanco: TrainingPhaseCode;

  /**
   * Zona del rodaje aeróbico (`ZoneCode`): la base de la mezcla de una casilla
   * con `zona_foco` y la zona entera de una casilla `sin_carga` («solo
   * rodajes»). Defecto Z1 (desde el 21-oct-2026; antes Z2), la misma zona de
   * la que sale `if_sin_mezcla`. En Cejuela el rodaje es Z1, y su corpus de
   * natación ya lo escribía así (ago-2026).
   */
  zona_rodaje: ZoneCode;

  /**
   * % del tiempo de ESE deporte que se supone en su `zona_foco`; el resto va a
   * `zona_rodaje`. El TSS sale de `computeZoneWeightedTss` con esa mezcla.
   * Defecto 20: el 80/20 de la distribución polarizada (Seiler & Kjerland
   * 2006; Seiler 2010 — la misma referencia de la regla 1 de
   * lib/coaching/principles.ts). `[SUPOSICIÓN]` sobre una `[heuristica]`: no es
   * su reparto medido; lo calibra él.
   */
  pct_zona_foco: number;

  /**
   * Factor sobre las horas de un deporte con `carga: "sin_carga"`, encima del
   * de su fase y su semana. Defecto `VOLUMEN_DESCARGA_MEDIDO_P8` (0,67), su
   * descarga MEDIDA (P8; no sigue al factor de descarga del motor, que desde el
   * 17-oct-2026 vive en `factor-de-descarga.ts`, para no cambiar lo que el
   * entrenador no pidió): «sin carga» se lee como una semana de descarga de ese
   * deporte durante todo el bloque. Con `mantenimiento` (0,6) deja el deporte
   * en 0,40 de la referencia, el volumen de una transición (`phaseVolumeFactor`).
   * `[SUPOSICIÓN]`. Las horas que se quitan NO pasan a otros deportes: «sin
   * carga» es pedir menos, no repartir.
   */
  factor_volumen_sin_carga: number;
}

export const PARAMETROS_MAPA_POR_DEFECTO: ParametrosMapaTemporada = {
  rango_tsb_por_prioridad: {},
  if_sin_mezcla: ifDeLaZona(ZONA_RODAJE_POR_DEFECTO)!,
  factor_carga_transicion: VOLUMEN_DESCARGA_MEDIDO_P8,
  prioridades_que_chocan: ["A"],
  fase_si_en_blanco: "base",
  zona_rodaje: ZONA_RODAJE_POR_DEFECTO,
  pct_zona_foco: 20,
  factor_volumen_sin_carga: VOLUMEN_DESCARGA_MEDIDO_P8,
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
