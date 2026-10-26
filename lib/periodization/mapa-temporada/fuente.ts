/**
 * fuente.ts — LO QUE LA PANTALLA DEL MAPA DE TEMPORADA NECESITA, sea quien
 * sea el dueño del plan (un grupo hoy; un atleta, después: un plan de atleta es
 * una `periodizations` con `athlete_id` como el del grupo lo es con
 * `group_id`). Los componentes de `components/periodization/mapa-temporada/`
 * solo conocen esto: los datos ya resueltos (`DatosDelMapa`) y las acciones
 * de escribir (`AccionesDelMapa`), que les pasa la página de cada dueño. Nada
 * de `lib/grupos` dentro de los componentes.
 *
 * Lo rellenan `lib/grupos/mapa-del-grupo-queries.ts` (+ las server actions
 * del grupo) y, para el plan de un atleta, `fuente-del-atleta.ts`
 * (`datosDelMapaDelAtleta`, + `app/(app)/periodization/temporada-actions.ts`).
 * Aquí viven también, puros, la entrada del motor «viendo como» un atleta
 * (`entradaDelMapa`) y la carrera de referencia.
 */

import type { AthleteInjuryRow } from "@/lib/athletes/injuries";
import type { TemporadaVecina } from "./temporadas-vecinas";
import type { LoLeidoParaElMapa } from "@/lib/corpus/mapa-de-temporada";
import type { DiasDeVentana } from "@/lib/carreras/ventana-de-carrera";
import type { EventDistance, EventPriority } from "@/lib/planning/event-windows";
import type { Modality } from "@/lib/periodization/discipline-volume";
import type { FourPhase } from "@/lib/periodization/phase-map";
import { distanceToBand } from "@/lib/periodization/zone-emphasis";
import type { CargaColocada, EstimacionDelDia } from "@/lib/periodization/carga-del-plan";
import type { AnclaDeForma } from "@/lib/actividades/metrics";
import type { MiniSemanaDelBloque, SesionTipo } from "@/lib/periodization/mini-semana";
import type { MiniSemanaGuardada, MiniSemanasDelPlanLeidas, VueltaALaTemporada } from "@/lib/periodization/mini-semana-queries";
import { aBloquesDelMotor, finDelBorrador, type BorradorDelMapa } from "./borrador";
import type { EstructuraGuardada } from "./cambios-de-bloques";
import { calcularMapaTemporada } from "./mapa-temporada";
import type { CarreraMapa, EntradaMapaTemporada, MapaTemporada, MezclaDeZonas } from "./tipos";

export type Resultado<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

/* -------------------------------------------------------------------------- */
/* Carreras                                                                    */
/* -------------------------------------------------------------------------- */

export interface QuienVaAlMapa {
  athleteId: string;
  nombre: string;
  prioridad: EventPriority;
}

/** Una carrera en la tabla del mapa. */
export interface CarreraDelMapa {
  /** carrera_id o «fecha|nombre». */
  clave: string;
  /** `carreras.id` si está el modelo de carreras compartidas. */
  carreraId: string | null;
  nombre: string;
  fecha: string;
  /** La del dueño si es suya; si no, la más alta entre los que van. */
  prioridad: EventPriority;
  distancia: string | null;
  deporte: string | null;
  /** ¿Es para todos (del grupo, o del atleta en su plan) o de un subgrupo? */
  delGrupo: boolean;
  van: QuienVaAlMapa[];
  /** Miembros del grupo para los que NO cuenta (baja, no hereda, no apuntado). */
  noVan: string[];
  afinamiento: DiasDeVentana | null;
  transicion: DiasDeVentana | null;
}

/* -------------------------------------------------------------------------- */
/* «Ver como»: el atleta con el que se calculan CTL y TSB                      */
/* -------------------------------------------------------------------------- */

/** Lo de un atleta que el motor del mapa necesita. */
export interface AtletaParaElMapa {
  /** Para los avisos («Sin CTL de partida para Ana»). */
  nombre?: string;
  horas: number | null;
  horasMaximas: number | null;
  ciclo: number | null;
  /** El CTL de partida (el del ancla); `null` = sin ancla. */
  ctl: number | null;
  /**
   * El ancla de su forma (`formaDeHoy`: hoy, su CTL y su ATL y lo real de
   * antes). La pone `atletaDelMapa`; `null`/ausente = no se proyecta forma.
   */
  forma?: AnclaDeForma | null;
  /**
   * Lo PUESTO a este atleta en cualquier plan suyo (`cargaColocada`), en la
   * ventana del mapa y en los días entre hoy y él: con «ver como» él, su forma
   * es la de su propio mapa. Ausente = solo estimación.
   */
  colocada?: CargaColocada | null;
  /** La estimación del plan suyo que cubre los días entre hoy y el mapa (ver `EntradaMapaTemporada`). */
  estimacionPrevia?: Record<string, EstimacionDelDia> | null;
  modalidad: Modality;
  edad: number | null;
  incluyeGimnasio: boolean;
  carreras: CarreraMapa[];
  /**
   * Sus lesiones con etapas y su hoy: la carga estimada de la disciplina que
   * cargan baja con la etapa (`EntradaMapaTemporada.ajuste_por_lesion`).
   * Ausente = sin lesiones.
   */
  lesiones?: { lesiones: readonly AthleteInjuryRow[]; hoy: string } | null;
}

/** Un atleta de la lista «CTL de» (en un plan individual, él solo). */
export interface AtletaDelMapa extends AtletaParaElMapa {
  id: string;
  nombre: string;
  /** De dónde salen sus horas: «grupo», «excepcion», «atleta». */
  origenHoras: string | null;
  /** Nivel N por disciplina (natacion, ciclismo, carrera). */
  niveles: Partial<Record<string, number>>;
}

export type BandaDeDistancia = "short" | "long" | "all";

/** La mezcla de zonas por banda de distancia y fase (`mezclas-queries.ts`). */
export type MezclasPorBanda = Record<BandaDeDistancia, Partial<Record<FourPhase, MezclaDeZonas>>>;

/**
 * Sin mezclas: el motor estima la carga como rodaje aeróbico (su IF por
 * defecto) y no mueve ni las horas ni el tipo de semana.
 */
export const SIN_MEZCLAS: MezclasPorBanda = { short: {}, long: {}, all: {} };

/* -------------------------------------------------------------------------- */
/* El plan y los datos de la pantalla                                          */
/* -------------------------------------------------------------------------- */

/** El plan que se abre en el mapa, con su estructura guardada. */
export interface PlanDelMapa {
  id: string;
  nombre: string;
  inicio: string;
  fin: string;
  guardado: EstructuraGuardada;
  /** Huecos vivos del plan del grupo (los entrenos ya puestos); 0 en un plan de atleta. */
  huecos: number;
  /** Veces que se ha aplicado a los atletas. */
  aplicaciones: number;
  /** Planes de atletas que cuelgan de este. */
  planesDeAtletas: number;
  /** ¿Están las columnas de la casilla (migración 20261014163000)? */
  casillasCompletas: boolean;
}

/**
 * EL DUEÑO del plan, con lo que el mapa usa «viendo como» él: sus horas y su
 * ciclo y, en el grupo, su forma (la MEDIANA de las de sus atletas el mismo
 * día, `formaDelGrupo`) y lo puesto en sus huecos (`cargaDeLosHuecos`).
 */
export interface DuenoDelMapa {
  nombre: string;
  ciclo: number | null;
  horas: number | null;
  /** Su máximo de horas/semana (`horasDelAtleta` o el del grupo); null/ausente = sin techo. */
  horasMaximas?: number | null;
  forma?: AnclaDeForma | null;
  colocada?: CargaColocada | null;
}

export interface DatosDelMapa {
  hoy: string;
  /** El dueño del plan: el grupo, o el atleta en su plan individual. */
  dueno: DuenoDelMapa;
  plan: PlanDelMapa | null;
  /** «CTL de»: los atletas con los que se puede calcular la forma. */
  atletas: AtletaDelMapa[];
  /** Las carreras del dueño en la forma del motor (sin «CTL de»). */
  carrerasParaMotor: CarreraMapa[];
  carreras: CarreraDelMapa[];
  mezclasPorBanda: MezclasPorBanda;
  /** Avisos de lectura que no tumban la pantalla. */
  avisosDeLectura: string[];
  /**
   * Lo PUESTO en el calendario del dueño (en el grupo, sus huecos; en el plan
   * de un atleta, lo suyo), la MISMA carga que alimenta la forma: con su
   * `porZona` la tabla deduce las casillas en blanco y marca las que no
   * cuadran (`casilla-deducida.ts`). Ausente o `null` = no se deduce nada.
   */
  loPuestoDelPlan?: CargaColocada | null;
  /**
   * La MINI SEMANA de cada bloque del plan abierto y la semana tipo de la
   * temporada de la que heredan (`leerMiniSemanasDelPlan`,
   * lib/periodization/mini-semana-queries.ts). Con ella y con
   * `AccionesDelMapa.miniSemana`, tocar un bloque abre su mini semana debajo
   * de la tabla. Ausente o `null` = no se enseña.
   */
  miniSemanas?: MiniSemanasDelPlanLeidas | null;
  /**
   * TODOS los contenedores (planes) del dueño, con el abierto: la temporada
   * es continua (23-oct-2026) y al pasar de mes a uno que cubre otro, el mapa
   * se pasa a él sin que se note. Ausente = solo el abierto.
   */
  contenedores?: ReadonlyArray<{ id: string; inicio: string; fin: string }>;
  /**
   * Las temporadas VECINAS del abierto (la de justo antes y la de justo
   * después), con sus bloques: la tabla las pinta seguidas en solo lectura
   * (`temporadas-vecinas.ts`). Ausente = ninguna.
   */
  temporadasVecinas?: ReadonlyArray<TemporadaVecina>;
}

/** Lo que devuelve la vista previa de guardar. */
export interface VistaPreviaDelMapa {
  frases: string[];
  bloqueos: string[];
  sinCambios: boolean;
  /**
   * El plan de un atleta que viene del plan de su grupo: guardar pide que lo
   * confirme (la frase del vínculo ya va en `frases`). El grupo no lo usa.
   */
  confirmarVinculo?: boolean;
}

export interface OpcionesDeGuardar {
  /** Ya confirmó que cambia los bloques de un plan que viene del de su grupo. */
  confirmarVinculo?: boolean;
}

/**
 * Las escrituras del mapa, ya atadas a su dueño (en el grupo, las server
 * actions con el `grupoId` puesto con `.bind`). Nada se escribe sin pasar
 * antes por `vistaPrevia` (guardar) o por la vista previa de crear.
 */
export interface AccionesDelMapa {
  crear: (input: { borrador: BorradorDelMapa; nombre: string }) => Promise<Resultado<{ planId: string; semanas: number; aviso: string | null }>>;
  /** Lo que impediría crear el plan (p. ej. se solapa con otro suyo), sin escribir. Opcional. */
  vistaPreviaDeCreacion?: (borrador: BorradorDelMapa) => Promise<Resultado<{ bloqueos: string[] }>>;
  vistaPrevia: (planId: string, borrador: BorradorDelMapa) => Promise<Resultado<VistaPreviaDelMapa>>;
  /** Devuelve el borrador de antes: guardarlo es «Deshacer». */
  guardar: (planId: string, borrador: BorradorDelMapa, opts?: OpcionesDeGuardar) => Promise<Resultado<{ antes: BorradorDelMapa; aviso: string | null }>>;
  /** `huecos`: los del plan del grupo que se irían con él (el de un atleta no tiene). */
  antesDeDeshacerCreacion: (planId: string) => Promise<Resultado<{ huecos?: number; nombre: string }>>;
  deshacerCreacion: (planId: string) => Promise<Resultado<{ nombre: string }>>;
  /** Las escrituras de la mini semana de un bloque (las mismas para grupo y atleta). Sin ellas, no se enseña. */
  miniSemana?: AccionesDeLaMiniSemana;
  /**
   * Lo planificado en TrainingPeaks de sus atletas, leído para precargar el
   * borrador (`desde-trainingpeaks.ts`). Solo lectura. Hoy, solo el grupo.
   */
  leerTrainingPeaks?: (rango: { desde: string; hasta: string }) => Promise<Resultado<LoLeidoParaElMapa>>;
  /**
   * LA TEMPORADA CONTINUA: deja creadas (vacías y sin bloque) las semanas de
   * esas fechas en el calendario del dueño (`asegurarSemanasAction`,
   * app/(app)/periodization/semanas-actions.ts). Sin ella, pasar de mes más
   * allá del fin alarga el borrador y se guarda con «Guardar cambios».
   */
  asegurarSemanas?: (fechas: string[]) => Promise<Resultado<{ semanas: Array<{ lunes: string; microcycleId: string; planId: string }>; creadas: number }>>;
}

/** Escribir la mini semana de un bloque (`app/(app)/periodization/mini-semana-actions.ts`). */
export interface AccionesDeLaMiniSemana {
  guardar: (input: { planId: string; mesocicloId: string; sesiones: SesionTipo[] }) => Promise<MiniSemanaGuardada>;
  usarLaDeLaTemporada: (input: { planId: string; mesocicloId: string }) => Promise<VueltaALaTemporada>;
}

/* -------------------------------------------------------------------------- */
/* La entrada del motor                                                        */
/* -------------------------------------------------------------------------- */

/**
 * La carrera que fija la distancia de referencia del mapa (reparto de tiempo
 * entre deportes y banda de la metodología): la ÚLTIMA A dentro del mapa —el
 * objetivo de la temporada—; si no hay A, la última carrera dentro; si no,
 * ninguna (el reparto neutro, olímpico).
 */
export function carreraDeReferencia(carreras: readonly CarreraMapa[], inicio: string, fin: string): CarreraMapa | null {
  const dentro = carreras.filter((c) => c.fecha >= inicio && c.fecha <= fin).sort((a, b) => a.fecha.localeCompare(b.fecha));
  return [...dentro].reverse().find((c) => c.prioridad === "A") ?? dentro[dentro.length - 1] ?? null;
}

/**
 * La entrada de `calcularMapaTemporada` para un borrador, «viendo como» un
 * atleta (su ancla de forma, lo puesto a él, sus horas, su ciclo y sus
 * carreras: lo mismo que su propio mapa) o, sin atleta, como el dueño (sus
 * horas y su ciclo, sus carreras y, en el grupo, su forma mediana y sus
 * huecos). PURA.
 */
export function entradaDelMapa(args: {
  borrador: BorradorDelMapa;
  atleta: AtletaParaElMapa | null;
  grupo: Pick<DuenoDelMapa, "horas" | "horasMaximas" | "ciclo" | "forma" | "colocada">;
  carrerasDelGrupo: CarreraMapa[];
  mezclasPorBanda: MezclasPorBanda;
  /**
   * Los bloques con su mini semana (`DatosDelMapa.miniSemanas`, ya sin el
   * envoltorio): en los que la tienen propia, zona de foco, «sin carga» y
   * mezcla del TSS se derivan de ella (`mini-semana-del-mapa.ts`). Ausente =
   * todo como hasta hoy.
   */
  miniSemanas?: ReadonlyArray<MiniSemanaDelBloque> | null;
}): EntradaMapaTemporada {
  const { borrador, atleta } = args;
  const carreras = atleta ? atleta.carreras : args.carrerasDelGrupo;
  const ref = carreraDeReferencia(carreras, borrador.inicio, finDelBorrador(borrador));
  const distancia: EventDistance = ref?.distancia ?? "custom";
  return {
    bloques: aBloquesDelMotor(borrador, args.miniSemanas),
    carreras,
    horas_semana_referencia: atleta ? atleta.horas : args.grupo.horas,
    horas_maximas_semana: atleta ? atleta.horasMaximas : (args.grupo.horasMaximas ?? null),
    ciclo_semanas_de_carga: atleta ? atleta.ciclo : args.grupo.ciclo,
    subida_por_semana: borrador.subida_por_semana ?? null,
    ctl_inicial: atleta ? atleta.ctl : (args.grupo.forma?.ctl ?? null),
    ancla: atleta ? (atleta.forma ?? null) : (args.grupo.forma ?? null),
    carga_colocada: atleta ? (atleta.colocada ?? null) : (args.grupo.colocada ?? null),
    estimacion_previa: atleta ? (atleta.estimacionPrevia ?? null) : null,
    ajuste_por_lesion: atleta?.lesiones && atleta.lesiones.lesiones.length > 0 ? atleta.lesiones : null,
    modalidad: atleta?.modalidad ?? "triathlon",
    nombre_atleta: atleta?.nombre ?? null,
    distancia_referencia: distancia,
    edad_atleta: atleta?.edad ?? null,
    incluye_gimnasio: atleta?.incluyeGimnasio ?? true,
    mezclas_de_zonas: args.mezclasPorBanda[distanceToBand(distancia)],
  };
}

/**
 * EL MAPA DE UN BORRADOR: su entrada (`entradaDelMapa`) por el motor
 * (`calcularMapaTemporada`). La ÚNICA composición: la usan el mapa de
 * temporada (`components/periodization/mapa-temporada/mapa-de-temporada.tsx`,
 * a cada gesto) y la tabla del equipo (`equipo/semanas-del-equipo.ts`, una
 * celda por semana), así que las dos pantallas no pueden dar otro tipo ni
 * otras horas para la misma semana. PURA.
 */
export function mapaDelBorrador(args: Parameters<typeof entradaDelMapa>[0]): MapaTemporada {
  return calcularMapaTemporada(entradaDelMapa(args));
}
