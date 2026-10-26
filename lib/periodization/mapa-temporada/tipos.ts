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
 *   · zona de foco de una casilla: `ZoneCode` (lib/library/types.ts, Z1…Z8 —
 *     las mismas claves que `ifDeLaZona`), una o varias (`ZonasDeFoco`);
 *   · prioridad y distancia de carrera: las de `event-windows.ts`;
 *   · tipo de semana: `MicrocycleType` (peak-weeks.ts);
 *   · gravedad del aviso: la de la proyección ATP (`proyeccion-atp.ts`).
 */

import type { AthleteInjuryRow } from "@/lib/athletes/injuries";
import type { EventDistance, EventPriority } from "@/lib/planning/event-windows";
import type { MicrocycleType } from "@/lib/planning/peak-weeks";
import type { RampDiscipline } from "@/lib/planning/ctl-objetivo";
import type { AvisoProyeccion } from "@/lib/planning/proyeccion-atp";
import type { ZonasDeFoco } from "./zonas-de-foco";
import type { StrengthPhase } from "@/lib/strength/catalog";
import type { Discipline, Modality } from "@/lib/periodization/discipline-volume";
import type { TrainingPhaseCode, FourPhase } from "@/lib/periodization/phase-map";
import type { ParametrosMapaTemporada } from "./parametros";
import type { PatronDeDescarga, SemanaAMano } from "./descargas";
import type { AnclaDeForma } from "@/lib/actividades/metrics";
import type { CargaColocada, EstimacionDelDia, FuenteDeCarga } from "@/lib/periodization/carga-del-plan";
import type { SesionTipo } from "@/lib/periodization/mini-semana";

/** Los tres deportes que suman carga (TSS). El gimnasio no: ver `TiposDeBloque`. */
export type DeporteDeResistencia = Discipline;

/**
 * Cómo de cargado va un deporte en el bloque. `sin_carga` = «sin cargar, solo
 * rodajes» (palabras del entrenador, 14-oct-2026): su volumen baja con
 * `factor_volumen_sin_carga` y su TSS se estima entero en `zona_rodaje`.
 * `normal` (o `null`) = lo que pida la fase.
 */
export type CargaDeCasilla = "normal" | "sin_carga";

/**
 * La CASILLA de un deporte de resistencia en un bloque: lo que el entrenador
 * escribe para ese deporte. TODO es opcional — «si no lo tiene claro, lo puede
 * dejar en blanco o ir poniendo las cosas completamente a mano» (14-oct-2026),
 * p. ej. «primero mantenimiento, zona 5 corriendo, zona 4 nadando, y nadando
 * sin carga, solo rodajes».
 *
 *   · `fase` — el tipo de bloque (`training_phases.code`). Sin ella, el cálculo
 *     usa `parametros.fase_si_en_blanco` y lo avisa (`carga_aproximada_sin_definir`);
 *   · `zona_foco` — la zona que se trabaja en ese deporte (`ZoneCode`, el
 *     vocabulario de la biblioteca), o VARIAS («zona 5 y zona 7», 17-oct-2026:
 *     `["Z5", "Z7"]`, ver `zonas-de-foco.ts`): la carga se estima como rodaje
 *     + una parte (`pct_zona_foco`) en esa zona, repartida a partes iguales si
 *     son varias;
 *   · `carga` — ver `CargaDeCasilla`;
 *   · `nota` — texto libre. No toca el cálculo: se devuelve tal cual.
 */
export interface CasillaDeResistencia {
  fase?: TrainingPhaseCode | null;
  zona_foco?: ZonasDeFoco | null;
  carga?: CargaDeCasilla | null;
  nota?: string | null;
}

/** La casilla del gimnasio: su fase de fuerza y una nota. No suma TSS. */
export interface CasillaDeFuerza {
  fase?: StrengthPhase | null;
  nota?: string | null;
}

/**
 * Las casillas de un bloque, una por deporte. Tres estados por deporte, y la
 * diferencia entre los dos primeros es A PROPÓSITO:
 *
 *   · `null` = ese deporte NO entra en el bloque (lo de siempre): su carga es
 *     0 y sus horas se reparten entre los que sí entran;
 *   · ausente, o casilla sin fase, zona ni carga (vacía o solo con nota) = EN
 *     BLANCO: el entrenador aún no lo ha decidido. Entra con una carga
 *     APROXIMADA (`fase_si_en_blanco`) y se avisa en `info`; nunca se le exige
 *     rellenarlo;
 *   · casilla con algo = definida (lo que falte se supone igual que arriba).
 *
 * El gimnasio lleva su fase de fuerza y **no suma TSS**: es la decisión que ya
 * aplica el motor (`assign-strength-sessions.ts` escribe `planned_tss: null`
 * — «sin TSS» y «TSS cero» no son lo mismo para un entrenador).
 */
export interface TiposDeBloque {
  natacion?: CasillaDeResistencia | null;
  ciclismo?: CasillaDeResistencia | null;
  carrera?: CasillaDeResistencia | null;
  gimnasio?: CasillaDeFuerza | null;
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
  /** Ausente (o `{}`) = el bloque entero EN BLANCO: ver `TiposDeBloque`. */
  tipos?: TiposDeBloque;
  /**
   * Horas/semana del bloque (`mesocycles.weekly_hours_target`). `null` = hereda
   * `horas_semana_referencia`. Es la primera rama de la cascada de
   * `horas-del-bloque.ts`; la de grupo → ficha la resuelve el llamante.
   */
  horas_semana?: number | null;
  /**
   * Patrón de descarga del bloque (`descargas.ts`): «sin», «3+1»… Ausente =
   * `ciclo_semanas_de_carga` de la entrada (el del grupo).
   */
  patron_de_descarga?: PatronDeDescarga | null;
  /**
   * Profundidad de la descarga del bloque que ajustó el entrenador
   * (`mesocycles.deload_factor`, 0,60-0,95): horas de la semana de descarga
   * respecto a la media de las de carga de su ciclo. Ausente o `null` = la del
   * ciclo (`factorDeDescarga`, factor-de-descarga.ts).
   */
  factor_descarga?: number | null;
  /** Semanas puestas a mano en carga o descarga, por posición en el bloque. */
  semanas_a_mano?: ReadonlyArray<SemanaAMano | null>;
  /**
   * Horas de cada semana puestas a mano por el entrenador, por posición en el
   * bloque (`microcycles.planned_hours_override`; null = las calculadas):
   * mandan sobre lo calculado (`horas-a-mano.ts`).
   */
  horas_a_mano?: ReadonlyArray<number | null>;
  /**
   * Las sesiones de la MINI SEMANA PROPIA del bloque (`mini-semana.ts`).
   * Presente = en los deportes que tienen sesiones en ella, la zona de foco y
   * «sin carga» se derivan de la mini semana y la mezcla del TSS sale de sus
   * sesiones (`mini-semana-del-mapa.ts`). Ausente o `null` = como siempre.
   */
  mini_semana?: ReadonlyArray<SesionTipo> | null;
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
  /**
   * El máximo de horas/semana de quien manda, resuelto JUNTO a
   * `horas_semana_referencia` (`horasDelAtleta`: excepción → grupo → ficha;
   * el del grupo si el mapa es «ver como» el grupo). `null` = sin tope (no se avisa).
   */
  horas_maximas_semana?: number | null;
  /**
   * N del ciclo N+1 (`resolverCicloDeRecuperacion`, ciclo-de-recuperacion.ts).
   * `null` = la cadencia por fase de siempre (`mesocycleWeekPlan`).
   */
  ciclo_semanas_de_carga: number | null;
  /**
   * Subida por semana de carga del plan (`BorradorDelMapa.subida_por_semana`,
   * `rampa-del-ciclo.ts`). Ausente o `null` = la suya (0,04).
   */
  subida_por_semana?: number | null;
  /**
   * El CTL de partida: el del ancla (`ancla.ctl`), que es lo que dice si hay
   * forma (`null`, o uno que `resolveStartCtl` no acepta = no se proyecta: se
   * devuelve la carga y se avisa). Sin `ancla` —un cálculo suelto, sin
   * atleta— es el CTL de la VÍSPERA del primer bloque, con ATL = CTL.
   */
  ctl_inicial: number | null;
  /**
   * EL ANCLA de la forma: el último día de la serie real del atleta (hoy), su
   * CTL y su ATL, y lo real de antes (`formaDeHoy`, ctl-de-hoy.ts). La forma se
   * proyecta desde SU día (`formaPrevista`), no desde el primer lunes del
   * mapa: los días entre hoy y el inicio cuentan, y las semanas ya pasadas de
   * un plan empezado son las reales. `null` = no hay ancla (no se proyecta).
   * Solo AUSENTE vale `ctl_inicial` como CTL de la víspera.
   */
  ancla?: AnclaDeForma | null;
  /**
   * Lo PUESTO al atleta (o, en el grupo, sus huecos), en TSS y horas por día
   * (`cargaColocada`), de CUALQUIER plan suyo: cada semana proyecta con lo
   * puesto más la estimación de sus bloques para las horas que faltan
   * (`cargaDiariaDelPlan`). Cubre también los días entre el ancla y el primer
   * lunes. Ausente = solo estimación (un borrador).
   */
  carga_colocada?: CargaColocada | null;
  /**
   * La estimación (TSS y horas por día) de los días ANTERIORES al mapa que
   * cubre otro plan del atleta: lo que se proyecta entre hoy y el primer
   * lunes, además de lo puesto. Sin plan que los cubra ni nada puesto, esos
   * días son descanso SUPUESTO y la primera semana sale «≈».
   */
  estimacion_previa?: Record<string, EstimacionDelDia> | null;
  /**
   * Sus lesiones con etapas y el día de hoy: la carga ESTIMADA de cada día
   * desde hoy se multiplica por el factor de la etapa en la disciplina que
   * carga la lesión (`factorDeCargaPorLesion`, lib/athletes/lesiones/
   * carga-por-etapa.ts), la misma regla que adapta las sesiones al ponerlas.
   * Ausente = sin lesiones (un borrador del grupo).
   */
  ajuste_por_lesion?: { lesiones: readonly AthleteInjuryRow[]; hoy: string } | null;
  /** Modalidad (reparto de tiempo entre deportes). */
  modalidad: Modality;
  /** El atleta con el que se calcula («CTL de»), para nombrarlo en los avisos. */
  nombre_atleta?: string | null;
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
  /** Horas estimadas ese día (natación + ciclismo + carrera), sin redondear: con `tss`, la estimación del día. */
  horas: number;
  /** Qué ha tocado la carga del bloque ese día por una carrera. */
  modificador: ModificadorDia | null;
  /** Estado al FINAL del día. `null` si no hay ancla de CTL (o es un día pasado sin serie real). */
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
  /**
   * Factor de rampa intra-bloque de cada deporte esa semana (el `hoursFactor`
   * de su plan: la rampa de `rampa-del-ciclo.ts`, +4 % por semana de carga con la suya, y la descarga). Con él la larga de «Poner la semana» y de
   * la celda «Horas» sube dentro del bloque como la del motor. Ausente = 1.
   */
  factor_horas?: Partial<Record<DeporteDeResistencia, number>>;
  /**
   * Factor de la LARGA de cada deporte esa semana (`WeekPlan.factorLarga`,
   * +7,5 % por semana de carga, `rampa-del-ciclo.ts`). Ausente = `factor_horas`.
   */
  factor_larga?: Partial<Record<DeporteDeResistencia, number>>;
  tipo_gimnasio: StrengthPhase | null;
  /**
   * De dónde sale la carga con la que se proyecta la semana
   * (`cargaDiariaDelPlan`): «sesiones», «mixta» o «estimación»; la pantalla
   * marca «≈» todo lo que no es «sesiones» (`esEstimada`). La primera semana
   * sale además «≈» si los días entre hoy y ella se supusieron o estimaron.
   */
  fuente_carga: FuenteDeCarga;
  /** El TSS de la semana con el que se proyecta la forma (lo puesto + la estimación de lo que falta). */
  tss_forma: number;
  /** Al final del DOMINGO de la semana. `real` si ese domingo ya pasó (la serie del atleta). */
  ctl: number | null;
  atl: number | null;
  tsb: number | null;
  origen_forma: "real" | "prevista" | null;
  /** Subida de CTL respecto al domingo anterior (la 1ª, respecto a la víspera del mapa). */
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
  | "carga_aproximada_sin_definir"
  | "zona_foco_sin_carga"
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

/**
 * Estado de una casilla tal como la ha leído el cálculo (ver `TiposDeBloque`).
 */
export type EstadoCasilla = "no_entra" | "en_blanco" | "definida";

/** Una casilla de resistencia resuelta: lo escrito y lo que se ha supuesto. */
export interface CasillaEnMapa {
  estado: EstadoCasilla;
  /** Fase con la que se ha calculado. `null` solo si `no_entra`. */
  fase: TrainingPhaseCode | null;
  /** `true` = el entrenador no la puso: es `fase_si_en_blanco`. */
  fase_supuesta: boolean;
  /** Una zona, varias (ordenadas) o ninguna: `zonasDeFoco` la da como lista. */
  zona_foco: ZonasDeFoco | null;
  carga: CargaDeCasilla | null;
  /** Tal cual la escribió el entrenador. */
  nota: string | null;
  /**
   * Las sesiones de este deporte en la mini semana del bloque, si la casilla
   * se deriva de ella (`zona_foco` y `carga` ya son lo derivado, y el TSS usa
   * su mezcla). Ausente = la casilla manda como siempre.
   */
  mini_semana?: ReadonlyArray<SesionTipo>;
}

export interface CasillaDeFuerzaEnMapa {
  estado: EstadoCasilla;
  fase: StrengthPhase | null;
  nota: string | null;
}

/** Cada bloque válido, con sus casillas resueltas, para que la pantalla las pinte. */
export interface BloqueEnMapa {
  /** Índice en `bloques` de la entrada. */
  indice: number;
  nombre: string | null;
  inicio: string;
  fin: string;
  casillas: Record<DeporteDeResistencia, CasillaEnMapa>;
  gimnasio: CasillaDeFuerzaEnMapa;
}

export interface MapaTemporada {
  /**
   * La distancia de la carrera objetivo con la que se calculó (la de
   * `EntradaMapaTemporada.distancia_referencia`): la larga de la mini semana
   * escala con ella. Ausente = `custom` (el neutro, olímpico).
   */
  distancia_referencia?: EventDistance;
  inicio: string | null;
  fin: string | null;
  /** Bloques válidos ordenados por inicio, con lo escrito y lo supuesto. */
  bloques: BloqueEnMapa[];
  dias: DiaMapa[];
  semanas: SemanaMapa[];
  /**
   * El TSS por día con el que se proyecta la forma (`cargaDiariaDelPlan`: lo
   * puesto + la estimación de lo que falta), del día siguiente al ancla (o del
   * primer lunes) al último domingo, sin redondear. Lo reusa el PMC del
   * análisis para proyectar lo mismo.
   */
  carga_forma: Record<string, number>;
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
