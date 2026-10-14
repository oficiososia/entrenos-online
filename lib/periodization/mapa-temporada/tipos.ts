/**
 * tipos.ts — El CONTRATO del mapa de temporada: lo que entra (bloques del
 * entrenador, sus carreras, el ancla de forma) y lo que sale (carga prevista,
 * CTL/ATL/TSB y avisos por reglas).
 *
 * Lo consume `mapa-temporada.ts` (el cálculo) y lo consumirá la pantalla del
 * mapa de temporada, que aún no existe. Puro: solo tipos.
 *
 * VOCABULARIO — ninguno nuevo. Cada eje usa el cerrado que ya existe:
 *   · deportes: `INTENT_DISCIPLINES` (discipline-intent.ts) — natacion,
 *     ciclismo, carrera y gimnasio; «la fuerza es una disciplina AQUÍ»
 *     (NUCLEO-PERIODIZACION §1.2, intención por disciplina);
 *   · tipo de bloque de resistencia: `training_phases.code`
 *     (`TRAINING_PHASE_CODES`, phase-map.ts);
 *   · tipo de bloque de fuerza: la fase de fuerza (`STRENGTH_PHASES`,
 *     lib/strength/catalog.ts: aa · mxs · conversion · mantenimiento);
 *   · prioridad y distancia de carrera: las de `event-windows.ts`;
 *   · tipo de semana: `MicrocycleType` (peak-weeks.ts);
 *   · gravedad del aviso: la de la proyección ATP (`proyeccion-atp.ts`).
 */

import type { EventDistance, EventPriority } from "@/lib/planning/event-windows";
import type { MicrocycleType } from "@/lib/planning/peak-weeks";
import type { RampDiscipline } from "@/lib/planning/ctl-objetivo";
import type { AvisoProyeccion } from "@/lib/planning/proyeccion-atp";
import type { StrengthPhase } from "@/lib/strength/catalog";
import type { Discipline, Modality } from "@/lib/periodization/discipline-volume";
import type { TrainingPhaseCode, FourPhase } from "@/lib/periodization/phase-map";
import type { ParametrosMapaTemporada } from "./parametros";

/** Los tres deportes que suman carga (TSS). El gimnasio no: ver `TiposDeBloque`. */
export type DeporteDeResistencia = Discipline;

/**
 * El tipo que el entrenador elige para cada deporte en un bloque. `null` = ese
 * deporte NO entra en el bloque (su carga es 0 y sus horas se reparten entre
 * los que sí entran).
 *
 * El gimnasio lleva su fase de fuerza y **no suma TSS**: es la decisión que ya
 * aplica el motor (`assign-strength-sessions.ts` escribe `planned_tss: null`
 * — «sin TSS» y «TSS cero» no son lo mismo para un entrenador).
 */
export interface TiposDeBloque {
  natacion: TrainingPhaseCode | null;
  ciclismo: TrainingPhaseCode | null;
  carrera: TrainingPhaseCode | null;
  gimnasio: StrengthPhase | null;
}

/** Un bloque del mapa: los MISMOS límites para todos los deportes. */
export interface BloqueMapa {
  /** Id estable (mesocycles.id cuando exista). Viaja a los avisos. */
  id?: string;
  /** Nombre que el entrenador le da («Base 1»). Sale en los textos. */
  nombre?: string;
  /** Primer día del bloque (ISO `YYYY-MM-DD`). */
  inicio: string;
  /** Último día del bloque, INCLUSIVE. */
  fin: string;
  tipos: TiposDeBloque;
  /**
   * Horas/semana del bloque (`mesocycles.weekly_hours_target`). `null` = hereda
   * `horas_semana_referencia`. Es la primera rama de la cascada de
   * `horas-del-bloque.ts`; la de grupo → ficha la resuelve el llamante.
   */
  horas_semana?: number | null;
}

/**
 * Interfaz MÍNIMA de carrera, propia y estrecha a propósito: el modelo de
 * carreras compartidas (grupo/subgrupo/atleta) está en obra y se ADAPTARÁ a
 * esto, no al revés.
 */
export interface CarreraMapa {
  id?: string;
  nombre: string;
  /** Primer día de la prueba. */
  fecha: string;
  /** Último día (pruebas de dos días). `null`/ausente = un día. */
  fin?: string | null;
  prioridad: EventPriority;
  /** Para los defectos de afinamiento y recuperación. Ausente → `custom`. */
  distancia?: EventDistance | null;
  /**
   * Días de afinamiento ANTES de `fecha`. Ausente/null → el de la doctrina
   * (`computeEventWindow`). 0 = sin afinamiento, a propósito.
   */
  dias_afinamiento?: number | null;
  /** Días de recuperación DESPUÉS de `fin`. Ausente/null → doctrina. */
  dias_transicion?: number | null;
  /**
   * TSS de la propia prueba, repartido entre sus días. Ausente = esos días
   * llevan la carga prevista del bloque (con el recorte del afinamiento).
   */
  tss_carrera?: number | null;
}

/** Mezcla de zonas por fase, en % de tiempo: la de la metodología del plan. */
export type MezclaDeZonas = Array<{ zone_code: string; target_pct: number }>;

export interface EntradaMapaTemporada {
  bloques: BloqueMapa[];
  carreras: CarreraMapa[];
  /**
   * Horas/semana de referencia del atleta o grupo, YA resueltas
   * (`horasDelAtleta`, horas-del-bloque.ts: grupo → ficha). `null` = nadie las
   * dice: se asume `fallbackWeeklyHours(modalidad)` y se avisa.
   */
  horas_semana_referencia: number | null;
  /** `athletes.max_weekly_hours`. `null` = sin tope (no se avisa). */
  horas_maximas_semana?: number | null;
  /**
   * N del ciclo N+1 (`resolverCicloDeRecuperacion`, ciclo-de-recuperacion.ts).
   * `null` = la cadencia por fase de siempre (`mesocycleWeekPlan`).
   */
  ciclo_semanas_de_carga: number | null;
  /**
   * CTL la víspera del primer bloque. Lo da `ctlAnclaDeHoy` (ctl-de-hoy.ts) si
   * el mapa empieza hoy. `null` (o un ancla que `resolveStartCtl` no acepta) =
   * no se proyecta forma: se devuelve la carga y se avisa.
   */
  ctl_inicial: number | null;
  /** ATL de partida. `null` → igual al CTL (TSB 0), como `projectWeeklyPmc`. */
  atl_inicial?: number | null;
  /** Modalidad (reparto de tiempo entre deportes). */
  modalidad: Modality;
  /** Distancia que indexa el reparto de tiempo (`timeShareFor`). */
  distancia_referencia: EventDistance;
  /** Disciplina del tope de rampa (`rampCapPerWeek`). Defecto: triatlón. */
  disciplina_rampa?: RampDiscipline;
  /** Para el ajuste de recuperación de `computeEventWindow` (+30% desde 50). */
  edad_atleta?: number | null;
  /** `athletes.includes_gym`. Defecto `true`. Con `false` no hay aviso de fuerza. */
  incluye_gimnasio?: boolean;
  /**
   * Mezcla de zonas de la metodología por meta-fase (la de
   * `methodology_zone_templates` para la banda de distancia del plan, que lee
   * el llamante). Ausente para una fase → la carga se estima con
   * `parametros.if_sin_mezcla` y se avisa.
   */
  mezclas_de_zonas?: Partial<Record<FourPhase, MezclaDeZonas>>;
  parametros?: Partial<ParametrosMapaTemporada>;
}

/* -------------------------------------------------------------------------- */
/* Salida                                                                      */
/* -------------------------------------------------------------------------- */

export type ModificadorDia = "afinamiento" | "carrera" | "transicion";

export interface DiaMapa {
  fecha: string;
  /** Índice del bloque (en `bloques` de la entrada) o `null` si cae en un hueco. */
  bloque: number | null;
  tss: number;
  tss_por_deporte: Record<DeporteDeResistencia, number>;
  /** Qué ha tocado la carga del bloque ese día por una carrera. */
  modificador: ModificadorDia | null;
  /** Estado al FINAL del día. `null` si no hay ancla de CTL. */
  ctl: number | null;
  atl: number | null;
  tsb: number | null;
}

export interface SemanaMapa {
  /** Lunes de la semana ISO. */
  inicio: string;
  /** Bloque del lunes (o del primer día de la semana dentro del mapa). */
  bloque: number | null;
  horas: Record<DeporteDeResistencia, number>;
  horas_total: number;
  tss: number;
  /** Tipo de microciclo de cada deporte esa semana (ausente si no entra). */
  tipos_de_semana: Partial<Record<DeporteDeResistencia, MicrocycleType>>;
  tipo_gimnasio: StrengthPhase | null;
  /** Al final del último día de la semana dentro del mapa. */
  ctl: number | null;
  atl: number | null;
  tsb: number | null;
  /** Subida de CTL respecto a la semana anterior (la 1ª, respecto al ancla). */
  delta_ctl: number | null;
  /** Tope de rampa de esa semana (`rampCapPerWeek` sobre el CTL previo). */
  tope_rampa: number | null;
}

export type Procedencia = "carrera" | "doctrina";

export interface CarreraEnMapa {
  carrera: CarreraMapa;
  dias_afinamiento: number;
  origen_afinamiento: Procedencia;
  /** Lo que la doctrina pediría (para comparar con lo que se ha puesto). */
  dias_afinamiento_doctrina: number;
  dias_transicion: number;
  origen_transicion: Procedencia;
  /** Rango de TSB objetivo la mañana de la carrera. `null` = sin objetivo (C). */
  rango_tsb: { min: number; max: number } | null;
  /** TSB la mañana de la carrera (final de la víspera). `null` sin ancla o fuera del mapa. */
  tsb_dia: number | null;
  ctl_dia: number | null;
  dentro_del_mapa: boolean;
}

export type CodigoAvisoMapa =
  | "bloque_fechas_invalidas"
  | "bloques_solapados"
  | "semanas_sin_bloque"
  | "bloque_sin_deportes"
  | "horas_asumidas"
  | "ctl_desconocido"
  | "carga_estimada_sin_metodologia"
  | "carrera_fuera_del_mapa"
  | "tsb_fuera_de_rango"
  | "carrera_a_sin_afinamiento"
  | "afinamiento_corto"
  | "carreras_a_demasiado_juntas"
  | "rampa_ctl_excesiva"
  | "horas_sobre_maximo"
  | "fuerza_sin_bloque_en_base";

export interface AvisoMapa {
  /** Clave estable para tests, telemetría y para que la pantalla agrupe. */
  codigo: CodigoAvisoMapa;
  gravedad: AvisoProyeccion["gravedad"];
  /** Tramo al que se refiere (inclusive). */
  desde: string;
  hasta: string;
  /** En el idioma del entrenador, tuteándole. */
  texto: string;
  bloque?: number;
  carrera?: number;
}

export interface MapaTemporada {
  inicio: string | null;
  fin: string | null;
  dias: DiaMapa[];
  semanas: SemanaMapa[];
  carreras: CarreraEnMapa[];
  avisos: AvisoMapa[];
  procedencia: {
    /** `asumidas` = algún bloque sin horas propias y sin referencia. */
    horas_referencia: "entrada" | "asumidas";
    horas_referencia_usadas: number;
    ctl_inicial: "conocido" | "desconocido";
    /** Fases cuya carga se estimó sin mezcla de la metodología. */
    fases_sin_mezcla: FourPhase[];
  };
}
