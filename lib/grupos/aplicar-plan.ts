/**
 * aplicar-plan.ts — QUÉ PASA EN CADA ATLETA al pulsar «Aplicar» en el plan
 * del grupo (D4): la vista previa y, la misma, el guion de la escritura. Puro
 * y determinista: sin BD, sin reloj (la fecha de hoy entra como argumento),
 * sin LLM.
 *
 * ── LA TABLA DE DECISIÓN, POR ATLETA Y POR HUECO ────────────────────────────
 *   · el día ya pasó, o la fila está hecha/saltada → NO se toca («pasado»)
 *   · el entrenador lo cambió a mano en este atleta (override) →
 *       – el grupo no ha vuelto a cambiar el hueco → se respeta («tu cambio»)
 *       – el grupo lo cambió después → CONFLICTO: no se toca y se pregunta
 *         (D6: mantener el suyo / adoptar el del grupo, uno a uno o en bloque)
 *   · no tiene la fila → se CREA, resuelta a su nivel (hueco.ts) y en su día
 *     (dia-del-hueco.ts, D8); si no entrena ese día, se mueve con su porqué
 *   · tiene la fila vinculada y sin tocar →
 *       – igual a lo que toca → nada
 *       – distinta (el grupo cambió el hueco, cambió su nivel, cambió el día,
 *         o no le llegó la duración pedida del hueco) → se REEMPLAZA (mismo id
 *         de fila: se conservan sus mensajes)
 *     La duración pedida del hueco viaja en «crear» y «reemplazar» y acaba en
 *     `planned_duration_s`: la misma semántica que el camino del atleta. La
 *     HORA del hueco (`group_plan_slots.scheduled_time`), igual, a su
 *     `scheduled_time` (un hueco sin hora no le quita la que tenga). Y
 *     el marco editado del hueco (lo de antes y después de la principal),
 *     igual, a `marco_editado`: la principal sigue siendo la de SU nivel. Y
 *     la marca «Opcional» del hueco (decisión 15), igual, a `opcional`
 *     (marcarla o quitarla sube la revisión del hueco: así se reemplaza).
 *   · el grupo BORRÓ el hueco → su fila vinculada, si no está tocada ni hecha,
 *     se QUITA; si está tocada, es suya y se queda
 *   · la semana no existe en su plan → «fuera de su plan» (se dice, no se crea)
 *   · el hueco es «solo para los que van a X» (carrera compartida) y este
 *     atleta no va a X → «no va»: no se le crea nada; si ya lo tenía de antes
 *     (le dieron de baja después) y no está tocado ni hecho, se le QUITA
 *   · la semana ya tiene entrenos SUYOS (de su plan, no del grupo) y el grupo
 *     todavía no ha llegado a ella → «semana suya»: no se crea nada encima
 *     (la guarda de semanas del entrenador, ampliada al grupo: un alta con
 *     plan propio en marcha no dobla la carga). Las semanas a las que el
 *     grupo ya llegó siguen recibiendo sus cambios: añadir un entreno suyo un
 *     día no bloquea el resto del grupo.
 *   · el atleta tiene una LESIÓN que cambia esa sesión (`adaptarPorLesion`,
 *     lib/athletes/lesiones/adaptar.ts, con la etapa PREVISTA para esa fecha)
 *     → «por lesión»: lo del grupo y lo adaptado lado a lado, y él decide
 *     (Aceptar · Cambiar · Quitar · Como el grupo; un hueco de TEXTO, sus dos
 *     opciones —en bici · recortada— sin ninguna por defecto). Con plan de gestión viene
 *     aceptada la propuesta; sin plan (o sin entreno suyo que proponer) es un
 *     conflicto que NO se escribe hasta que decida (decisión 2 de la gestión
 *     de lesiones, 22-oct-2026). Lo que se escribe queda como SU cambio
 *     (override), así el grupo no lo vuelve a pisar.
 *
 * Nada de esto escribe: `plan-del-grupo-escritura.ts` ejecuta exactamente las
 * acciones que devuelve este módulo, y la vista previa enseña exactamente las
 * mismas. Una sola fuente de verdad para lo que se ve y lo que se hace.
 */

import type { AthleteInjuryRow } from "@/lib/athletes/injuries";
import { adaptarPorLesionEnSuSemana } from "@/lib/athletes/lesiones/adaptar";
import { catalogoDelIndice } from "@/lib/athletes/lesiones/catalogo-del-indice";
import {
  decisionPorDefecto,
  resultadoPorLesion,
  type AjusteQueCambia,
  type DecisionPorLesion,
  type FaseDeLaSemana,
} from "@/lib/athletes/lesiones/por-lesion";
import { deducirTipoDeSesion } from "@/lib/athletes/lesiones/tipo-de-sesion";
import type { CatalogBlockRow } from "@/lib/periodization/resolve-catalog-workout";
import { conCabecera } from "@/lib/periodization/disciplina-del-libre";
import { shiftIso } from "@/lib/periodization/utils";
import { mismoMarco, type MarcoEditado } from "@/lib/workouts/marco-editado";
import type { RitmosDelAtleta } from "@/lib/workouts/trasladar-sesion";

import type { TecnicaNatacion } from "@/lib/athletes/tecnica-natacion";

import { elegirDiaDelHueco, nombreDelDia, type SesionDeLaSemana } from "./dia-del-hueco";
import { adaptarTecnicaDelNado, carenciasParaElAtleta, semillaDeLaTecnica, type CambioDeTecnica, type TecnicaAdaptada } from "./tecnica-por-atleta";
import {
  ajusteDeSemana,
  resolverHueco,
  type EntrenoResuelto,
  type HuecoDelGrupo,
  type NivelesDelCatalogo,
} from "./hueco";

/* -------------------------------------------------------------------------- */
/* Entradas                                                                    */
/* -------------------------------------------------------------------------- */

/** Una semana del plan del grupo. */
export interface SemanaDelGrupo {
  id: string;
  weekStart: string;
  descarga: boolean;
}

/** Una fila del calendario del atleta (en el plan que recibe el grupo). */
export interface FilaDelAtleta {
  id: string;
  fecha: string;
  microcycleId: string;
  disciplina: string | null;
  zona: string | null;
  workoutId: number | null;
  titulo: string | null;
  status: "planned" | "completed" | "skipped";
  groupSlotId: string | null;
  groupSlotRevision: number | null;
  /** `planned_duration_s` de la fila (la duración pedida que le llegó del hueco). */
  duracionS?: number | null;
  /** `planned_distance_m` de la fila (la distancia pedida que le llegó del hueco); `undefined` = no se leyó. */
  distanciaM?: number | null;
  /** `marco_editado` de la fila (el que le llegó del hueco); `undefined` = la base no tiene la columna. */
  marcoEditado?: MarcoEditado | null;
  /** `scheduled_time` de la fila («HH:MM[:SS]»); `undefined` = no se leyó. */
  hora?: string | null;
  /** `opcional` de la fila (decisión 15); `undefined` = la base no tiene la columna. */
  opcional?: boolean;
}

/** Lo que el entrenador cambió a mano en este atleta sobre un hueco. */
export interface OverrideDelAtleta {
  slotId: string;
  tipo: "quitado" | "cambiado" | "movido";
  assignmentId: string | null;
  revisionVista: number;
}

/** Una semana del plan del atleta (la que recibe los huecos). */
export interface SemanaDelAtleta {
  /** null = la semana se creará con el plan (alta). */
  id: string | null;
  weekStart: string;
  descarga: boolean;
}

export interface AtletaParaAplicar {
  athleteId: string;
  nombre: string;
  semanas: readonly SemanaDelAtleta[];
  /** Nivel N por código de disciplina (sin entrada = no declarado). */
  niveles: Readonly<Partial<Record<string, number>>>;
  nivelPorDefecto: number;
  /** Días que entrena (bloque→grupo→ficha ya resuelto). null = los 7. */
  diasDisponibles: readonly number[] | null;
  filas: readonly FilaDelAtleta[];
  overrides: readonly OverrideDelAtleta[];
  /** Fechas de SUS carreras (las que cuentan): ese día no se pone nada; la víspera, solo activación. */
  carreras: readonly string[];
  /**
   * Ids de las carreras que cuentan para él (`lib/carreras/`): decide los
   * huecos «solo para los que van a X». Ausente = ninguna.
   */
  carrerasIds?: readonly string[];
  /** Sus lesiones con etapas (las que no son de alta) y sus días de piscina. Ausente = ninguna. */
  gestion?: GestionDeLesiones;
  /** Su técnica de natación (`athletes.tecnica_natacion`): sus ejercicios en los nados del grupo. Ausente = ninguna. */
  tecnica?: TecnicaNatacion | null;
}

/** Lo que «Aplicar» necesita de sus lesiones. */
export interface GestionDeLesiones {
  lesiones: readonly AthleteInjuryRow[];
  /** `equipment_profile.pool_days`; null = todos. */
  diasDePiscina: readonly number[] | null;
  /** Sus ritmos por zona (de sus zonas): pasan los metros a tiempo al trasladar un hueco de texto. */
  ritmos?: RitmosDelAtleta;
}

/** Lo que se escribe de una sesión «por lesión». */
export type EscrituraPorLesion =
  | {
      tipo: "poner";
      accion: "sustituir" | "reducir" | "vuelta" | "como_el_grupo";
      workoutId: number | null;
      titulo: string | null;
      duracionS: number | null;
      /** La distancia del grupo: solo «como el grupo» (otro entreno u otra dosis no la heredan). */
      distanciaM: number | null;
      marcoEditado: MarcoEditado | null;
    }
  | { tipo: "quitar"; accion: "quitar" };

/** Lo que el entrenador decidió en la vista previa para un conflicto (D6). */
export type DecisionDeConflicto = "adoptar" | "mantener";

export interface EntradaAplicar {
  huecos: readonly HuecoDelGrupo[];
  semanasDelGrupo: readonly SemanaDelGrupo[];
  atletas: readonly AtletaParaAplicar[];
  index: readonly CatalogBlockRow[];
  niveles: NivelesDelCatalogo;
  /** Hoy, `YYYY-MM-DD`. Lo anterior a hoy no se toca. */
  hoy: string;
  /** Clave `athleteId:slotId` → lo que decidió para ese conflicto. */
  decisiones?: ReadonlyMap<string, DecisionDeConflicto>;
  /**
   * TODOS los huecos del plan cuando `huecos` es solo una parte («Volver a lo
   * del grupo» en un hueco): así las filas de los demás huecos siguen
   * contando como del grupo y no como «semana suya».
   */
  todosLosHuecos?: readonly string[];
  /** id de disciplina → código (para el catálogo de las sustituciones por lesión). */
  discCodigoPorId?: ReadonlyMap<number, string>;
  /** La fase de cada semana del grupo (por su lunes). Sin ella, la matriz lee «base». */
  fases?: ReadonlyMap<string, FaseDeLaSemana>;
  /** Clave `athleteId:slotId` → lo que decidió para una sesión «por lesión». */
  decisionesPorLesion?: ReadonlyMap<string, DecisionPorLesion>;
  /** Nombres de sus familias (para el porqué de la escalera de vuelta). */
  nombresDeFamilias?: ReadonlyMap<string, string>;
  /**
   * La técnica que rige en el grupo un día (la del mesociclo, o la del grupo):
   * la de un atleta sin carencia declarada (`tecnica-por-atleta.ts`). Ausente = ninguna.
   */
  tecnicaDelGrupoEn?: (fecha: string) => TecnicaNatacion | null;
  /** El texto (su notación) de los entrenos de natación que pueden tocar, por workoutId: lo que se adapta. */
  textosDeNatacion?: ReadonlyMap<number, string>;
}

/* -------------------------------------------------------------------------- */
/* Salida                                                                      */
/* -------------------------------------------------------------------------- */

export interface LoQueTeniaElGrupo {
  fecha: string;
  workoutId: number | null;
  titulo: string | null;
}

interface Base {
  huecoId: string;
  /** Fecha del hueco en el GRUPO. */
  fechaDelGrupo: string;
}

export type AccionDeAplicar =
  | (Base & {
      tipo: "crear";
      fecha: string;
      weekStart: string;
      entreno: EntrenoResuelto;
      /** Su técnica: los ejercicios del nado del grupo cambiados a su carencia (ausente = el del grupo tal cual). */
      tecnica?: CambioDeTecnica[];
      revision: number;
      /** La duración pedida del hueco → `planned_duration_s` (null = no la dijo). */
      duracionS: number | null;
      /** La distancia pedida del hueco → `planned_distance_m` (null = no la dijo). */
      distanciaM: number | null;
      /** El marco editado del hueco → `marco_editado`, alrededor de la principal de SU nivel (null = el calculado). */
      marcoEditado: MarcoEditado | null;
      /** La hora del hueco («HH:MM») → `scheduled_time` (null = el hueco no la dice: no se toca). */
      hora: string | null;
      /** La marca «Opcional» del hueco → `opcional` (ausente = la base no tiene la columna: no se escribe). */
      opcional?: boolean;
      /** El porqué de algo que hay que revisar (día movido, sin equivalente…). */
      aviso: string | null;
      movidoA: number | null;
    })
  | (Base & {
      tipo: "reemplazar";
      assignmentId: string;
      fecha: string;
      weekStart: string;
      antes: { fecha: string; workoutId: number | null; titulo: string | null };
      entreno: EntrenoResuelto;
      tecnica?: CambioDeTecnica[];
      revision: number;
      duracionS: number | null;
      distanciaM: number | null;
      marcoEditado: MarcoEditado | null;
      hora: string | null;
      opcional?: boolean;
      aviso: string | null;
      movidoA: number | null;
      /** El conflicto que el entrenador decidió adoptar (borra el override). */
      adoptado: boolean;
    })
  | (Base & { tipo: "quitar"; assignmentId: string; fecha: string; motivo: "hueco_borrado" | "duplicada" | "no_va" })
  | (Base & { tipo: "no_va"; carreraId: string })
  | (Base & { tipo: "conflicto"; override: OverrideDelAtleta; revisionDelGrupo: number })
  | (Base & { tipo: "mantener"; override: OverrideDelAtleta; revisionDelGrupo: number })
  | (Base & { tipo: "respetado"; override: OverrideDelAtleta })
  | (Base & { tipo: "sin_dia"; porque: string })
  | (Base & { tipo: "pasado" })
  | (Base & { tipo: "fuera_de_su_plan" })
  | (Base & { tipo: "semana_suya"; entrenosSuyos: number })
  | (Base & { tipo: "sin_cambio"; assignmentId: string })
  | (Base & {
      tipo: "por_lesion";
      fecha: string;
      weekStart: string;
      revision: number;
      /** Su fila vinculada a este hueco (null = no la tiene: se crearía). */
      assignmentId: string | null;
      /** Lo que tiene ahora esa fila (null = no la tiene). */
      antes: { fecha: string; workoutId: number | null; titulo: string | null } | null;
      /** Lo que le daría el grupo (a su nivel, en su día). */
      delGrupo: { entreno: EntrenoResuelto; duracionS: number | null; distanciaM: number | null; marcoEditado: MarcoEditado | null; disciplina: string; zona: string | null };
      ajuste: AjusteQueCambia;
      /** La decisión que rige: la suya en esta vista previa o, con plan de gestión, «aceptar». null = por decidir. */
      decision: DecisionPorLesion | null;
      /** La decisión la tomó él en esta vista previa (no es la de por defecto). */
      elegida: boolean;
      /** Lo que se escribe; null = no se escribe (por decidir). */
      escritura: EscrituraPorLesion | null;
      /** La hora del hueco («HH:MM»), para lo que se escriba (null = no la dice). */
      hora: string | null;
      aviso: string | null;
      movidoA: number | null;
      /** Venía de un conflicto que adoptó (su override se reescribe). */
      adoptado: boolean;
    });

export interface ResumenDeAtleta {
  entran: number;
  cambian: number;
  quitan: number;
  /** Se quedan como los cambiaste tú (el grupo no los ha vuelto a tocar). */
  tuyos: number;
  conflictos: number;
  /** Conflictos que decidiste mantener o adoptar en esta aplicación. */
  decididos: number;
  movidos: number;
  sinDia: number;
  pasados: number;
  fueraDeSuPlan: number;
  semanasSuyas: number;
  /** Huecos «solo para los que van a X» que no le tocan (no va a X). */
  noVa: number;
  /** Sesiones adaptadas por lesión que se escriben. */
  porLesion: number;
  /** Sesiones por lesión sin decidir (no se escriben). */
  porLesionPorDecidir: number;
}

export interface PlanDeAtleta {
  athleteId: string;
  nombre: string;
  acciones: AccionDeAplicar[];
  resumen: ResumenDeAtleta;
  /** ¿Escribe algo? (crear/reemplazar/quitar o decidir un conflicto) */
  escribe: boolean;
}

/* -------------------------------------------------------------------------- */
/* Utilidades                                                                  */
/* -------------------------------------------------------------------------- */

export function claveDeConflicto(athleteId: string, slotId: string): string {
  return `${athleteId}:${slotId}`;
}

export function fechaDelHueco(h: Pick<HuecoDelGrupo, "weekStart" | "dia">): string {
  return shiftIso(h.weekStart, h.dia - 1);
}

/**
 * Lo que le llega de un hueco de TEXTO lleva la cabecera de su deporte
 * (`conCabecera`, disciplina-del-libre.ts): un «Rodaje 45' Z2…» escrito sin
 * «Carrera» llegaba como Libre sin disciplina —sin icono, sin contar, sin
 * publicar su marco— aunque el hueco SÍ la tiene. Un entreno del catálogo, igual. PURA.
 */
export function entrenoConCabecera<E extends Pick<EntrenoResuelto, "workoutId" | "titulo">>(entreno: E, disciplina: string): E {
  if (entreno.workoutId != null || !entreno.titulo) return entreno;
  const titulo = conCabecera(entreno.titulo, disciplina);
  return titulo === entreno.titulo ? entreno : { ...entreno, titulo };
}

/** «07:30:00» / «07:30» → «07:30»; null si no es una hora. PURA. */
export function horaHHMM(t: string | null | undefined): string | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)/.exec((t ?? "").trim());
  return m ? `${m[1]}:${m[2]}` : null;
}

function diaDeLaSemana(weekStart: string, fecha: string): number {
  const a = Date.UTC(+weekStart.slice(0, 4), +weekStart.slice(5, 7) - 1, +weekStart.slice(8, 10));
  const b = Date.UTC(+fecha.slice(0, 4), +fecha.slice(5, 7) - 1, +fecha.slice(8, 10));
  return Math.round((b - a) / 86_400_000) + 1;
}

/** Orden estable de los huecos: semana, día, orden, id. */
function ordenarHuecos(hs: readonly HuecoDelGrupo[]): HuecoDelGrupo[] {
  return [...hs].sort(
    (a, b) =>
      a.weekStart.localeCompare(b.weekStart) || a.dia - b.dia || a.orden - b.orden || a.id.localeCompare(b.id),
  );
}

function resumenVacio(): ResumenDeAtleta {
  return {
    entran: 0,
    cambian: 0,
    quitan: 0,
    tuyos: 0,
    conflictos: 0,
    decididos: 0,
    movidos: 0,
    sinDia: 0,
    pasados: 0,
    fueraDeSuPlan: 0,
    semanasSuyas: 0,
    noVa: 0,
    porLesion: 0,
    porLesionPorDecidir: 0,
  };
}

function resumir(acciones: readonly AccionDeAplicar[]): ResumenDeAtleta {
  const r = resumenVacio();
  for (const a of acciones) {
    if (a.tipo === "crear") {
      r.entran += 1;
      if (a.movidoA != null) r.movidos += 1;
    } else if (a.tipo === "reemplazar") {
      r.cambian += 1;
      if (a.movidoA != null) r.movidos += 1;
      if (a.adoptado) r.decididos += 1;
    } else if (a.tipo === "quitar") r.quitan += 1;
    else if (a.tipo === "conflicto") r.conflictos += 1;
    else if (a.tipo === "mantener") r.decididos += 1;
    else if (a.tipo === "respetado") r.tuyos += 1;
    else if (a.tipo === "sin_dia") r.sinDia += 1;
    else if (a.tipo === "pasado") r.pasados += 1;
    else if (a.tipo === "fuera_de_su_plan") r.fueraDeSuPlan += 1;
    else if (a.tipo === "semana_suya") r.semanasSuyas += 1;
    else if (a.tipo === "no_va") r.noVa += 1;
    else if (a.tipo === "por_lesion") {
      if (a.escritura) r.porLesion += 1;
      else r.porLesionPorDecidir += 1;
      if (a.movidoA != null) r.movidos += 1;
    }
  }
  return r;
}

const ESCRIBE = new Set<AccionDeAplicar["tipo"]>(["crear", "reemplazar", "quitar", "mantener"]);

function escribeAlgo(a: AccionDeAplicar): boolean {
  return ESCRIBE.has(a.tipo) || (a.tipo === "por_lesion" && a.escritura != null);
}

/**
 * Lo que se escribe de una sesión por lesión según lo que él decidió. PURA.
 * La propuesta aceptada cambia el entreno (sin el marco del grupo, que era
 * de otro entreno, salvo si solo se acorta); «Como el grupo», lo del grupo.
 */
export function escrituraPorLesion(
  decision: DecisionPorLesion | null,
  ajuste: AjusteQueCambia,
  delGrupo: { entreno: EntrenoResuelto; duracionS: number | null; distanciaM?: number | null; marcoEditado: MarcoEditado | null },
): EscrituraPorLesion | null {
  const r = resultadoPorLesion(decision, ajuste, {
    workoutId: delGrupo.entreno.workoutId,
    titulo: delGrupo.entreno.workoutId == null ? delGrupo.entreno.titulo : null,
    duracionS: delGrupo.duracionS,
    disciplina: "",
    zona: null,
  });
  if (!r) return null;
  if (r.tipo === "quitar") return r;
  if (r.accion === "sin_adaptar") {
    return {
      tipo: "poner",
      accion: "como_el_grupo",
      workoutId: r.workoutId,
      titulo: r.titulo,
      duracionS: r.duracionS,
      distanciaM: delGrupo.distanciaM ?? null,
      marcoEditado: delGrupo.marcoEditado,
    };
  }
  // La propuesta cambia el entreno: sin el marco del grupo (era de otro), salvo si solo se acorta.
  return {
    tipo: "poner",
    accion: r.accion,
    workoutId: r.workoutId,
    titulo: r.titulo,
    duracionS: r.duracionS,
    distanciaM: null,
    marcoEditado: r.accion === "reducir" ? delGrupo.marcoEditado : null,
  };
}

/* -------------------------------------------------------------------------- */
/* El planificador                                                             */
/* -------------------------------------------------------------------------- */

/** Lo que pasará en UN atleta. PURA. */
export function planificarAtleta(e: EntradaAplicar, atleta: AtletaParaAplicar): PlanDeAtleta {
  const acciones: AccionDeAplicar[] = [];
  const semanaDelGrupo = new Map(e.semanasDelGrupo.map((s) => [s.weekStart, s] as const));
  const semanaDelAtleta = new Map(atleta.semanas.map((s) => [s.weekStart, s] as const));
  const overridePorHueco = new Map(atleta.overrides.map((o) => [o.slotId, o] as const));
  const vinculadas = new Map<string, FilaDelAtleta[]>();
  for (const f of atleta.filas) {
    if (!f.groupSlotId) continue;
    const arr = vinculadas.get(f.groupSlotId) ?? [];
    arr.push(f);
    vinculadas.set(f.groupSlotId, arr);
  }
  for (const arr of vinculadas.values()) arr.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.id.localeCompare(b.id));

  const huecos = ordenarHuecos(e.huecos);
  const huecosVivos = new Set(huecos.filter((h) => !h.borrado).map((h) => h.id));
  const delPlan = new Set([...huecos.map((h) => h.id), ...(e.todosLosHuecos ?? [])]);

  // Semanas SUYAS: con entrenos de su plan que no son del grupo, y a las que
  // el grupo aún no ha llegado (ninguna fila vinculada a este plan).
  const suyasPorSemana = new Map<string, number>();
  const conGrupo = new Set<string>();
  for (const f of atleta.filas) {
    const ws = atleta.semanas.find((s) => f.fecha >= s.weekStart && f.fecha <= shiftIso(s.weekStart, 6))?.weekStart;
    if (!ws) continue;
    if (f.groupSlotId && delPlan.has(f.groupSlotId)) conGrupo.add(ws);
    else suyasPorSemana.set(ws, (suyasPorSemana.get(ws) ?? 0) + 1);
  }
  const semanaSuya = (ws: string): number => (conGrupo.has(ws) ? 0 : (suyasPorSemana.get(ws) ?? 0));

  // Lo que se va colocando en esta pasada (día del atleta), por semana, para
  // que la elección de día de un hueco vea a los anteriores.
  const colocadas = new Map<string, Array<SesionDeLaSemana & { huecoId: string }>>();

  // Sus lesiones: la cuenta de sesiones por disciplina y semana (para la vuelta).
  const lesiones = (atleta.gestion?.lesiones ?? []).filter((l) => l.status !== "historica");
  const conLesiones = lesiones.length > 0 && e.discCodigoPorId != null;
  const vistasPorDisciplina = new Map<string, number>();

  /** Lo que hay esa semana sin contar las filas de huecos vivos que esta pasada recoloca. */
  function semanaBase(weekStart: string): SesionDeLaSemana[] {
    const fin = shiftIso(weekStart, 6);
    const propias = atleta.filas
      .filter((f) => f.fecha >= weekStart && f.fecha <= fin)
      .filter((f) => {
        if (!f.groupSlotId || !huecosVivos.has(f.groupSlotId)) return true;
        // Las tocadas a mano, las hechas y las de días vividos se quedan donde están.
        return overridePorHueco.has(f.groupSlotId) || f.status !== "planned" || f.fecha < e.hoy;
      })
      .map((f) => ({ dia: diaDeLaSemana(weekStart, f.fecha), disciplina: f.disciplina ?? "otro", zona: f.zona }));
    return [...propias, ...(colocadas.get(weekStart) ?? [])];
  }

  // Primero los que se quedan en su día; después los que hay que mover (los
  // duros antes), para que cada movido vea la semana ya montada.
  const dias = new Set(atleta.diasDisponibles && atleta.diasDisponibles.length > 0 ? atleta.diasDisponibles : [1, 2, 3, 4, 5, 6, 7]);
  const vivos = huecos.filter((h) => !h.borrado);
  const prioridad = (h: HuecoDelGrupo) => (dias.has(h.dia) ? 0 : 1);
  const enOrden = [...vivos].sort(
    (a, b) =>
      a.weekStart.localeCompare(b.weekStart) ||
      prioridad(a) - prioridad(b) ||
      (b.zona ?? "").localeCompare(a.zona ?? "") ||
      a.dia - b.dia ||
      a.orden - b.orden ||
      a.id.localeCompare(b.id),
  );

  for (const h of enOrden) {
    const fechaDelGrupo = fechaDelHueco(h);
    const base = { huecoId: h.id, fechaDelGrupo };
    const filas = vinculadas.get(h.id) ?? [];
    const override = overridePorHueco.get(h.id);

    // 0 · Lo pasado no se toca: ni se crea hacia atrás (un alta empieza hoy)
    //     ni se recoloca un hueco del grupo que ya pasó en otro día.
    if (fechaDelGrupo < e.hoy) {
      const ya = filas[0];
      // Solo se cuenta como «pasado» lo que habría cambiado: lo que ya le
      // llegó en su versión vigente no es noticia.
      if (ya && (ya.groupSlotRevision ?? 0) >= h.revision) {
        acciones.push({ ...base, tipo: "sin_cambio", assignmentId: ya.id });
      } else {
        acciones.push({ ...base, tipo: "pasado" });
      }
      continue;
    }

    // 0b · Hueco del SUBGRUPO de una carrera («solo para los que van a X»):
    //      a quien no va no le llega; lo que tenía de antes (le dieron de baja
    //      después) se le quita si no está tocado ni hecho.
    if (h.carreraId && !(atleta.carrerasIds ?? []).includes(h.carreraId)) {
      const sobra = override ? [] : filas.filter((f) => f.status === "planned" && f.fecha >= e.hoy);
      for (const f of sobra) {
        acciones.push({ ...base, tipo: "quitar", assignmentId: f.id, fecha: f.fecha, motivo: "no_va" });
      }
      if (sobra.length === 0) acciones.push({ ...base, tipo: "no_va", carreraId: h.carreraId });
      continue;
    }

    // 1 · Lo tocado a mano manda.
    if (override) {
      const decision = e.decisiones?.get(claveDeConflicto(atleta.athleteId, h.id));
      const cambioElGrupo = h.revision > override.revisionVista;
      if (!cambioElGrupo) {
        acciones.push({ ...base, tipo: "respetado", override });
        continue;
      }
      if (decision === "mantener") {
        acciones.push({ ...base, tipo: "mantener", override, revisionDelGrupo: h.revision });
        continue;
      }
      if (decision !== "adoptar") {
        acciones.push({ ...base, tipo: "conflicto", override, revisionDelGrupo: h.revision });
        continue;
      }
      // «Adoptar el del grupo» sigue abajo como si no estuviera tocado.
    }
    const adoptado = override != null;

    // 2 · Su semana.
    const sa = semanaDelAtleta.get(h.weekStart);
    if (!sa) {
      acciones.push({ ...base, tipo: "fuera_de_su_plan" });
      continue;
    }

    // 3 · Lo hecho y lo pasado no se tocan.
    const actual = filas[0] ?? null;
    if (!actual && semanaSuya(h.weekStart) > 0) {
      acciones.push({ ...base, tipo: "semana_suya", entrenosSuyos: semanaSuya(h.weekStart) });
      continue;
    }
    if (actual && (actual.status !== "planned" || actual.fecha < e.hoy)) {
      acciones.push({ ...base, tipo: "pasado" });
      continue;
    }

    // 4 · El entreno a su nivel (D1) con su semana (D7).
    const sg = semanaDelGrupo.get(h.weekStart);
    const resuelto = resolverHueco({
      hueco: h,
      index: e.index,
      niveles: e.niveles,
      nivelDelAtleta: atleta.niveles[h.disciplina] ?? null,
      nivelPorDefecto: atleta.nivelPorDefecto,
      ajuste: ajusteDeSemana(sg?.descarga ?? false, sa.descarga),
    });
    // Su técnica en un nado del grupo: la misma sesión con los ejercicios de SU carencia (o la del grupo).
    const tecnica = h.disciplina === "natacion" ? tecnicaEnElNado(e, atleta, h, resuelto) : null;
    const entreno = entrenoConCabecera(tecnica ? { ...resuelto, workoutId: null, titulo: tecnica.texto } : resuelto, h.disciplina);

    // 5 · Su día (D8).
    const finDeSemana = shiftIso(h.weekStart, 6);
    const bloqueados: number[] = [];
    for (let d = 1; d <= 7; d++) if (shiftIso(h.weekStart, d - 1) < e.hoy) bloqueados.push(d);
    let vispera: number | null = null;
    for (const c of atleta.carreras) {
      if (c >= h.weekStart && c <= finDeSemana) bloqueados.push(diaDeLaSemana(h.weekStart, c));
      const v = shiftIso(c, -1);
      if (v >= h.weekStart && v <= finDeSemana) vispera = diaDeLaSemana(h.weekStart, v);
    }
    const dia = elegirDiaDelHueco({
      diaDelGrupo: h.dia,
      disciplina: h.disciplina,
      zona: h.zona,
      diasDisponibles: atleta.diasDisponibles,
      semana: semanaBase(h.weekStart),
      diasBloqueados: bloqueados,
      vispera,
    });
    if (dia.estado === "sin_dia") {
      if (actual) {
        // Tenía la fila (de antes) y ahora no hay día: se queda donde estaba, avisado.
        acciones.push({ ...base, tipo: "sin_cambio", assignmentId: actual.id });
      } else {
        acciones.push({ ...base, tipo: "sin_dia", porque: dia.porque });
      }
      continue;
    }
    const fecha = shiftIso(h.weekStart, dia.dia - 1);
    if (fecha < e.hoy) {
      acciones.push({ ...base, tipo: "pasado" });
      continue;
    }
    // Lo que ya hay ese día (antes de colocar este): para no meter dos duras al sustituir.
    const mismoDia = conLesiones ? semanaBase(h.weekStart).filter((x) => x.dia === dia.dia) : [];
    const lista = colocadas.get(h.weekStart) ?? [];
    lista.push({ dia: dia.dia, disciplina: h.disciplina, zona: h.zona, huecoId: h.id });
    colocadas.set(h.weekStart, lista);

    const avisos = [dia.estado === "movido" ? dia.porque : null, entreno.nota].filter((x): x is string => !!x);
    const aviso = avisos.length > 0 ? avisos.join(" ") : null;
    const movidoA = dia.estado === "movido" ? dia.dia : null;
    // Lo planificado de SU nivel (un ajuste por nivel) manda sobre lo del hueco.
    const duracionS = entreno.duracionS ?? h.duracionPedidaS ?? null;
    const distanciaM = entreno.distanciaM ?? h.distanciaPedidaM ?? null;
    const marcoEditado = h.marcoEditado ?? null;
    const hora = horaHHMM(h.hora);
    // «Opcional» (decisión 15): la del hueco, si la base la tiene.
    const opcional = h.opcional === undefined ? {} : { opcional: h.opcional };

    // 6 · Por lesión: la misma regla para todos los caminos (adaptarPorLesion).
    const ajuste = conLesiones
      ? ajusteDeLesion(e, atleta, lesiones, h, entreno, fecha, mismoDia, vistasPorDisciplina, duracionS)
      : null;
    if (ajuste) {
      const clave = claveDeConflicto(atleta.athleteId, h.id);
      const elegidaPorEl = e.decisionesPorLesion?.get(clave) ?? null;
      const porDefecto = decisionPorDefecto(ajuste);
      const decision = elegidaPorEl ?? porDefecto;
      const delGrupo = { entreno, duracionS, distanciaM, marcoEditado, disciplina: h.disciplina, zona: h.zona };
      acciones.push({
        ...base,
        tipo: "por_lesion",
        fecha,
        weekStart: h.weekStart,
        revision: h.revision,
        assignmentId: actual?.id ?? null,
        antes: actual ? { fecha: actual.fecha, workoutId: actual.workoutId, titulo: actual.titulo } : null,
        delGrupo,
        ajuste,
        decision,
        elegida: elegidaPorEl != null,
        escritura: escrituraPorLesion(decision, ajuste, delGrupo),
        hora,
        aviso,
        movidoA,
        adoptado,
      });
    } else if (!actual) {
      acciones.push({
        ...base,
        tipo: "crear",
        fecha,
        weekStart: h.weekStart,
        entreno,
        ...(tecnica ? { tecnica: tecnica.cambios } : {}),
        revision: h.revision,
        duracionS,
        distanciaM,
        marcoEditado,
        hora,
        ...opcional,
        aviso,
        movidoA,
      });
    } else {
      const igual =
        !adoptado &&
        actual.fecha === fecha &&
        actual.workoutId === entreno.workoutId &&
        (entreno.workoutId != null || (actual.titulo ?? null) === (entreno.titulo ?? null)) &&
        // La duración pedida que no le llegó (aplicada sin ella) es un cambio;
        // un hueco sin duración no le quita la que tenga.
        (duracionS == null || (actual.duracionS ?? null) === duracionS) &&
        // Igual con la distancia pedida (si su fila no la dice —no se leyó—, no se compara).
        (distanciaM == null || actual.distanciaM === undefined || (actual.distanciaM ?? null) === distanciaM) &&
        // El marco editado que no le llegó, o otro, es un cambio (si su fila
        // no dice nada de él —base sin la columna—, no se compara).
        (actual.marcoEditado === undefined || mismoMarco(actual.marcoEditado, marcoEditado)) &&
        // La hora del hueco que no le llegó (o otra) es un cambio; un hueco
        // sin hora no le quita la suya (si su fila no la dice —no se leyó—, no se compara).
        (hora == null || actual.hora === undefined || horaHHMM(actual.hora) === hora) &&
        // «Opcional» no se compara: marcarla en el grupo sube la revisión (y
        // reemplaza); marcarla en un atleta es suya y el grupo no la pisa.
        (actual.groupSlotRevision ?? 0) >= h.revision;
      if (igual) {
        acciones.push({ ...base, tipo: "sin_cambio", assignmentId: actual.id });
      } else {
        acciones.push({
          ...base,
          tipo: "reemplazar",
          assignmentId: actual.id,
          fecha,
          weekStart: h.weekStart,
          antes: { fecha: actual.fecha, workoutId: actual.workoutId, titulo: actual.titulo },
          entreno,
          ...(tecnica ? { tecnica: tecnica.cambios } : {}),
          revision: h.revision,
          duracionS,
          distanciaM,
          marcoEditado,
          hora,
          ...opcional,
          aviso,
          movidoA,
          adoptado,
        });
      }
    }
    // Duplicadas del mismo hueco (no debería haber): sobran.
    for (const extra of filas.slice(1)) {
      if (extra.status === "planned" && extra.fecha >= e.hoy) {
        acciones.push({ ...base, tipo: "quitar", assignmentId: extra.id, fecha: extra.fecha, motivo: "duplicada" });
      }
    }
  }

  // 6 · Huecos que el grupo borró.
  for (const h of huecos.filter((x) => x.borrado)) {
    if (overridePorHueco.has(h.id)) continue; // tocado a mano: es suyo
    for (const f of vinculadas.get(h.id) ?? []) {
      if (f.status !== "planned" || f.fecha < e.hoy) continue;
      acciones.push({ huecoId: h.id, fechaDelGrupo: fechaDelHueco(h), tipo: "quitar", assignmentId: f.id, fecha: f.fecha, motivo: "hueco_borrado" });
    }
  }

  // Orden de lectura: por fecha del grupo.
  acciones.sort((a, b) => a.fechaDelGrupo.localeCompare(b.fechaDelGrupo) || a.huecoId.localeCompare(b.huecoId));
  return {
    athleteId: atleta.athleteId,
    nombre: atleta.nombre,
    acciones,
    resumen: resumir(acciones),
    escribe: acciones.some(escribeAlgo),
  };
}

/**
 * Su técnica en el nado de UN hueco (null = nada que adaptar, o el entrenador se
 * lo dejó como el grupo): la regla de `tecnica-por-atleta.ts`, la misma que
 * enseña la tabla «Niveles» del modal.
 */
function tecnicaEnElNado(
  e: EntradaAplicar,
  atleta: AtletaParaAplicar,
  h: HuecoDelGrupo,
  r: EntrenoResuelto,
): TecnicaAdaptada | null {
  if ((h.tecnicaComoElGrupo ?? []).includes(atleta.athleteId)) return null;
  const texto = r.workoutId == null ? r.titulo : (e.textosDeNatacion?.get(r.workoutId) ?? null);
  if (!texto) return null;
  const fecha = fechaDelHueco(h);
  const carencias = carenciasParaElAtleta(atleta.tecnica ?? null, e.tecnicaDelGrupoEn?.(fecha) ?? null);
  const a = adaptarTecnicaDelNado(texto, carencias, semillaDeLaTecnica(atleta.athleteId, fecha));
  return a.cambios.length > 0 ? a : null;
}

/** La adaptación por lesión de UN hueco para UN atleta (null = la lesión no lo cambia). */
function ajusteDeLesion(
  e: EntradaAplicar,
  atleta: AtletaParaAplicar,
  lesiones: readonly AthleteInjuryRow[],
  h: HuecoDelGrupo,
  entreno: EntrenoResuelto,
  fecha: string,
  mismoDia: readonly SesionDeLaSemana[],
  vistas: Map<string, number>,
  duracionS: number | null,
): AjusteQueCambia | null {
  const claveSemana = `${h.weekStart}:${h.disciplina}`;
  const orden = (vistas.get(claveSemana) ?? 0) + 1;
  vistas.set(claveSemana, orden);
  const durDe = (x: HuecoDelGrupo) =>
    x.duracionPedidaS ?? (x.workoutId != null ? (e.index.find((r) => r.workoutId === x.workoutId)?.targetDurationS ?? null) : null);
  const tipoDeducido = h.tipoSesion == null;
  const tipo =
    h.tipoSesion ??
    deducirTipoDeSesion(
      { disciplina: h.disciplina, zona: h.zona, titulo: h.titulo, duracionS: durDe(h) },
      e.huecos
        .filter((x) => !x.borrado && x.weekStart === h.weekStart)
        .map((x) => ({ disciplina: x.disciplina, zona: x.zona, titulo: x.titulo, duracionS: durDe(x) })),
    );
  const fase = e.fases?.get(h.weekStart);
  const r = adaptarPorLesionEnSuSemana({
    sesion: { fecha, disciplina: h.disciplina, zona: h.zona, tipo, tipoDeducido, duracionS, workoutId: entreno.workoutId, titulo: entreno.titulo },
    lesiones,
    contexto: {
      fase: fase?.porDisciplina[h.disciplina] ?? fase?.bloque ?? null,
      mismoDia: mismoDia.map((x) => ({ disciplina: x.disciplina, zona: x.zona })),
      ordenEnLaSemana: orden,
      diasDePiscina: atleta.gestion?.diasDePiscina ?? null,
      disciplinaLimitadora: fase?.limitadora ?? null,
    },
    catalogo: catalogoDelIndice({
      index: e.index,
      levelIdByN: e.niveles.levelIdByN,
      discCodigoPorId: e.discCodigoPorId!,
      niveles: atleta.niveles,
      nivelPorDefecto: atleta.nivelPorDefecto,
      peldanoDePartida: entreno.peldano,
      nombresDeFamilias: e.nombresDeFamilias,
    }),
    hoy: e.hoy,
    ritmos: atleta.gestion?.ritmos,
  });
  return r.accion === "mantener" ? null : r;
}

/** Lo que pasará en TODOS los atletas del grupo. PURA. */
export function planificarAplicacion(e: EntradaAplicar): PlanDeAtleta[] {
  return [...e.atletas]
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es") || a.athleteId.localeCompare(b.athleteId))
    .map((a) => planificarAtleta(e, a));
}

/* -------------------------------------------------------------------------- */
/* El resumen de la vista previa                                               */
/* -------------------------------------------------------------------------- */

export interface ResumenDeAplicacion {
  atletas: number;
  atletasAfectados: number;
  entran: number;
  cambian: number;
  quitan: number;
  tuyos: number;
  conflictos: number;
  movidos: number;
  sinDia: number;
  pasados: number;
  fueraDeSuPlan: number;
  semanasSuyas: number;
  noVa: number;
  porLesion: number;
  porLesionPorDecidir: number;
  /** «Afecta a 9 atletas · 31 entrenos cambian · …» */
  frase: string;
}

function plural(n: number, uno: string, varios: string): string {
  return `${n} ${n === 1 ? uno : varios}`;
}

/** La cabecera de la vista previa. PURA. */
export function resumirAplicacion(planes: readonly PlanDeAtleta[]): ResumenDeAplicacion {
  const t = resumenVacio();
  for (const p of planes) {
    for (const k of Object.keys(t) as Array<keyof ResumenDeAtleta>) t[k] += p.resumen[k];
  }
  const afectados = planes.filter((p) => p.escribe).length;
  const partes: string[] = [`Afecta a ${plural(afectados, "atleta", "atletas")} de ${planes.length}`];
  if (t.entran > 0) partes.push(`${plural(t.entran, "entreno entra", "entrenos entran")}`);
  if (t.cambian > 0) partes.push(`${plural(t.cambian, "cambia", "cambian")}`);
  if (t.quitan > 0) partes.push(`${plural(t.quitan, "se quita", "se quitan")}`);
  if (t.movidos > 0) partes.push(`${plural(t.movidos, "movido de día", "movidos de día")} (a revisar)`);
  if (t.tuyos > 0) partes.push(`${plural(t.tuyos, "cambio tuyo se respeta", "cambios tuyos se respetan")}`);
  if (t.conflictos > 0) partes.push(`${plural(t.conflictos, "conflicto por decidir", "conflictos por decidir")}`);
  if (t.sinDia > 0) partes.push(`${plural(t.sinDia, "sin día posible", "sin día posible")}`);
  if (t.pasados > 0) partes.push(`${plural(t.pasados, "ya pasado o hecho: no se toca", "ya pasados o hechos: no se tocan")}`);
  if (t.fueraDeSuPlan > 0) partes.push(`${plural(t.fueraDeSuPlan, "fuera de su plan", "fuera de su plan")}`);
  if (t.noVa > 0) {
    partes.push(`${plural(t.noVa, "hueco de un subgrupo no le toca a quien no va", "huecos de subgrupo no les tocan a quienes no van")}`);
  }
  if (t.semanasSuyas > 0) {
    partes.push(`${plural(t.semanasSuyas, "hueco en semana con entrenos suyos: no se pisa", "huecos en semanas con entrenos suyos: no se pisan")}`);
  }
  if (t.porLesion > 0) partes.push(`${plural(t.porLesion, "adaptada por lesión", "adaptadas por lesión")}`);
  if (t.porLesionPorDecidir > 0) {
    partes.push(`${plural(t.porLesionPorDecidir, "por lesión sin decidir: no se escribe", "por lesión sin decidir: no se escriben")}`);
  }
  return {
    atletas: planes.length,
    atletasAfectados: afectados,
    entran: t.entran,
    cambian: t.cambian,
    quitan: t.quitan,
    tuyos: t.tuyos,
    conflictos: t.conflictos,
    movidos: t.movidos,
    sinDia: t.sinDia,
    pasados: t.pasados,
    fueraDeSuPlan: t.fueraDeSuPlan,
    semanasSuyas: t.semanasSuyas,
    noVa: t.noVa,
    porLesion: t.porLesion,
    porLesionPorDecidir: t.porLesionPorDecidir,
    frase: partes.join(" · "),
  };
}

/** «martes → jueves» para el movido de día. PURA. */
export function textoDeMovido(diaDelGrupo: number, movidoA: number | null): string | null {
  if (movidoA == null || movidoA === diaDelGrupo) return null;
  return `${nombreDelDia(diaDelGrupo)} → ${nombreDelDia(movidoA)}`;
}
