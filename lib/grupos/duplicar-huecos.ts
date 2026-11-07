/**
 * duplicar-huecos.ts — «Duplicar semana» en el PLAN DEL GRUPO: los huecos de
 * una semana a las N semanas siguientes del plan. Es la regla, pura (sin BD,
 * sin reloj): de aquí sale la vista previa y EXACTAMENTE lo que se escribe
 * (`duplicar-huecos-escritura.ts` ejecuta este plan, nunca otro, y se niega si
 * el plan recalculado ya no es el que enseñó: `huellaDelPlan`).
 *
 * ── LAS REGLAS ──────────────────────────────────────────────────────────────
 * · Se copia el hueco ENTERO: día, orden en el día, hora, disciplina, zona,
 *   escalera y peldaño, entreno de referencia y su nivel, texto libre,
 *   fijado, notas y «solo para los que van a X». Cada atleta lo recibirá a su
 *   nivel al «Aplicar», como cualquier hueco.
 * · Lo que ya pasó no se toca: una semana destino ya vivida entera se queda
 *   como está, y en la semana en curso no entra nada en un día anterior a hoy
 *   (ni se quita nada de esos días).
 * · Una semana destino que YA TIENE huecos de hoy en adelante no se toca sin
 *   una segunda confirmación (`sustituir`): sin ella se salta entera; con ella
 *   se quitan esos huecos (borrado en blando, se deshace) y entran las copias.
 *   Los huecos de días ya pasados no cuentan: ni se quitan ni ocupan.
 * · LO INDIVIDUAL NO SE PISA: un hueco con cambios individuales vivos (lo que
 *   cambiaste a mano en un atleta, `group_slot_overrides`) NUNCA se sustituye:
 *   se queda, con sus cambios, y la copia de ese día y esa disciplina no entra
 *   (una por cada hueco que se queda). Sustituirlo haría que «Aplicar»
 *   devolviera lo que quitaste a Luis o le doblara la sesión que le cambiaste.
 *   Esa copia va a `fuera` con `fueraPor` (3-nov-2026: antes se saltaba sin
 *   rastro y la vista previa perdía la sesión), no se puede «Poner», y el
 *   volumen de la semana cuenta el hueco que se queda.
 * · PROGRESIÓN: por defecto, ninguna (el mismo peldaño). Con «Progresar», la
 *   del entrenador (`progresionPorOrdenDelGrupo`: la MISMA política que el plan
 *   de un atleta, progresion-por-orden.ts, sobre la escalera del hueco). Solo
 *   se pregunta por huecos con escalera y peldaño que no estén fijados
 *   (`seEligePeldano`).
 * · LOS HUECOS DE TEXTO (lo que llega de TrainingPeaks, fijado y sin escalera)
 *   también progresan con «Progresar» (decisión del entrenador, 25-oct-2026;
 *   antes se copiaban idénticos): si el texto es el mismo entreno que un
 *   peldaño suyo, se ENLAZA y sube por su escalera; si no, sube el texto
 *   (`progresionDeTextosDelGrupo` → `progresarTexto`, progresar-texto.ts: los
 *   rodajes Z1 largos ~+8 % en su grano, los cortos igual, lo demás por la palanca de
 *   su deporte). Siguen fijados: el mismo para todos, como el de origen.
 *   ANTES de esas reglas manda SU SERIE (decisión del entrenador, 25-oct-2026,
 *   «meseta + techo medido»; `progresarPorTendencia`, progresar-por-tendencia.ts):
 *   el mismo texto en las semanas anteriores del plan. Si la semana pasada lo
 *   dejó igual, se copia igual (MESETA); si sus dos últimos pasos fueron el
 *   mismo, se repite (RACHA, dentro de su techo medido). Cada copia de texto
 *   dice por qué acaba como acaba (`porQue`: «meseta», «racha» o «regla»).
 *   En una semana destino de IMPACTO (decisión del entrenador, 29-oct-2026)
 *   la MESETA de su serie no frena la calidad (`esCalidad`): deciden las
 *   reglas, que en IMPACTO la suben un paso por su palanca (progresar-texto.ts,
 *   regla 4); los rodajes siguen a su serie.
 * · EL BLOQUE SE MOLDEA EN LA VISTA PREVIA, como en el plan de un atleta: cada
 *   semana × hueco con escalera se puede cambiar por otro peldaño de SU nivel
 *   (`elecciones`, en la MISMA tabla, `TablaDePeldanos`); lo que elige manda en
 *   esa casilla y las semanas de carga siguientes del bloque siguen desde ahí.
 *   Los de máquina solo entran eligiéndolos. Su elección es parte de la huella.
 * · Y CADA COPIA SE EDITA EN LA VISTA PREVIA (25-oct-2026: «que pueda editar
 *   fácil lo que proponemos»): `ediciones`, semana × hueco origen, la deja
 *   como la semana de origen («igual»), con otro texto, duración o distancia
 *   («texto»), o la quita («quitar»: no entra, y la vista previa la enseña
 *   tachada para volver a ponerla). Va después de la progresión: lo que él
 *   edita manda. Es parte de la huella. Y los RETOQUES RÁPIDOS (29-oct-2026,
 *   «que el prediálogo sea interactivo»: duración, series y zona con − / +,
 *   y otro día) viajan por el MISMO camino: un texto reescrito
 *   (`retoque-de-la-copia.ts`) y, el día, `EdicionDeLaCopia.dia`.
 * · EL VOLUMEN DE LA SEMANA (con «Progresar», `volumen`): la semana entera
 *   tiene un objetivo (las horas del mapa, volumen-de-la-semana.ts) y, si la
 *   progresión hueco a hueco no llega (o se pasa, en la descarga), se propone
 *   cómo cerrarlo: una sesión NUEVA hermana, o subir / bajar los rodajes, o
 *   quitar una suave. Va entre la progresión y lo que él edita.
 * · OTRA FORMA (con «Progresar», `formas`): un hueco de texto de SERIES que
 *   lleva 2 semanas o más con la misma forma propone por defecto otra de su
 *   repertorio (forma-nueva.ts: misma disciplina, función y zona principal,
 *   volumen en zona igual o algo mayor); la vieja progresada y las otras
 *   quedan como alternativas en la vista previa (`alternativas`). Nunca una
 *   que sea otra sesión de la semana o la que ya eligió otro hueco. Y nunca
 *   sobre una sesión cuya SERIE decide (MESETA o RACHA: doctrina #7 «su serie
 *   manda» antes que #12 «varía», 3-nov-2026): rota lo que su serie no lee.
 *   Y (4-nov-2026, el juez ciego de la ronda 3) la forma nueva SOSTIENE su
 *   sesión de origen (`formaSostieneElOrigen`: no mide menos ni baja su
 *   volumen de calidad), no copia un bloque de otra sesión de la semana
 *   (`copiaUnBloque`: el calentamiento del lunes), y su duración es la de lo
 *   que escribe: en natación, sus metros al ritmo del grupo (`ritmoDelNado`);
 *   en bici y carrera, la de origen con lo que cambia lo que mide el lector.
 *   La que traía de su temporada («90’ para 4.600 m») no vale.
 * · LA DOCTRINA, SOBRE LA SESIÓN FINAL (2-nov-2026): lo que sale de componer
 *   su serie, la regla, otra forma y el volumen se mide contra la sesión de
 *   ORIGEN (`respetaLaDoctrina`, progresar-texto.ts): cabe en su techo medido
 *   y una suave no cambia de zonas (la calidad no pierde sus zonas de
 *   calidad). Cada etapa la mira al elegir; y una red, antes del volumen,
 *   devuelve al origen la copia que se la salte. Los pasos son los de su
 *   base (`pasosRelativosDesdeLaBase`): la primera semana de un BLOQUE NUEVO
 *   está a cero pasos y no crece (4-nov-2026, doctrina #10: ni otra forma ni
 *   el volumen la suben sobre la última carga).
 * · UN TEXTO QUE NO CAMBIA DE VALOR NO CAMBIA DE ESCRITURA (4-nov-2026): si
 *   un texto enlaza con un peldaño suyo y su escalera lo deja en el mismo
 *   peldaño, se copia su texto, no la notación de la biblioteca («4KM Z4» no
 *   pasa a «4000Z4»).
 *
 * Lo prueba `duplicar-huecos.test.ts` (y la escritura, contra un Postgres en
 * memoria, `duplicar-huecos-escritura.test.ts`).
 */

import { pasosRelativosDesdeLaBase } from "@/lib/periodization/duplicate-week";
import {
  peldanoDeLaSemana,
  type DesdeSuEleccion,
  type EstadoDelPeldano,
} from "@/lib/periodization/progresion-por-orden";
import type { LineaDeProyeccion } from "@/lib/periodization/proyectar-semana";
import type { CatalogBlockRow } from "@/lib/periodization/resolve-catalog-workout";
import { esCeldaDeRotacion } from "@/lib/periodization/siguiente-peldano";
import { shiftIso } from "@/lib/periodization/utils";
import type { MarcoEditado } from "@/lib/workouts/marco-editado";
import type { TipoDeSesion } from "@/lib/periodization/mini-semana";
import { esSemanaDeEntrada, esSemanaDeImpacto } from "@/lib/periodization/microcycle-type-factors";
import type { PlanPhase } from "@/lib/periodization/discipline-volume";
import { partirLibre } from "@/lib/periodization/disciplina-del-libre";
import {
  enlazarTextoASuPeldano,
  esCalidad,
  esSesionDeTest,
  esRodaje,
  PARAMETROS_DEL_TEXTO,
  progresarTexto,
  respetaLaDoctrina,
  zonaDelTexto,
  type MotivoDelTexto,
  type ParametrosDelTexto,
  type PeldanoConTexto,
} from "@/lib/periodization/progresar-texto";
import {
  medidaDelTexto,
  PARAMETROS_DE_TENDENCIA,
  progresarPorTendencia,
  techoDe,
  serieDeLaSesion,
  type MotivoDeTendencia,
  type SesionDeTexto,
} from "@/lib/periodization/progresar-por-tendencia";
import { esDelEntrenador } from "@/lib/library/version-lineage";
import type { DisciplineCode } from "@/lib/workouts/parser";
import type { AjustesPorNivel } from "./ajustes-por-nivel";
import {
  copiaUnBloque,
  formaRepetida,
  formaSostieneElOrigen,
  formasNuevas,
  metrosCreibles,
  moldeDelTexto,
  PARAMETROS_DE_FORMA,
  type FormaDelRepertorio,
} from "./forma-nueva";
import {
  ritmoDelNado,
  sesionDelVolumen,
  volumenDeLaSemana,
  type FrecuenciaHabitual,
  type HorasPorDisciplina,
  type ParametrosDelVolumen,
  type VolumenDeLaSemana,
} from "./volumen-de-la-semana";
import { escaleraDe, type HuecoDelGrupo } from "./hueco";

/** Una semana del plan del grupo. */
export interface SemanaDelPlanDelGrupo {
  id: string;
  /** Lunes ISO. */
  weekStart: string;
  /** `microcycles.microcycle_type` tal cual (CARGA, REC…); null = sin fijar. */
  microcycleType: string | null;
  /** Su bloque: la progresión reinicia al cambiar de bloque. */
  mesocycleId?: string;
  /** ¿Descarga? (el tipo guardado o, sin él, el derivado: el mismo que pinta la semana). */
  descarga?: boolean;
  /** La fase de su bloque (lo que sube un rodaje largo de texto, progresar-texto.ts). Ausente = base. */
  fase?: PlanPhase;
}

/** La semana a la que va la copia, para la política de progresión. */
export interface SemanaDestino extends SemanaDelPlanDelGrupo {
  /** 1 = la semana siguiente a la de origen, 2 = la otra… */
  pasos: number;
}

/** Lo que decide la política para una copia: su peldaño (1-based) y por qué. */
export interface PeldanoDeLaCopia {
  peldano: number;
  motivo: EstadoDelPeldano;
}

/**
 * EL ENCHUFE de la progresión: el peldaño (1-based) que lleva la copia de
 * `hueco` en `semanaDestino` (o el peldaño y su motivo). Sin él, el mismo
 * peldaño.
 */
export type ElegirPeldano = (hueco: HuecoDelGrupo, semanaDestino: SemanaDestino) => number | PeldanoDeLaCopia;

/**
 * Lo que «Progresar» hace con un hueco de TEXTO (sin escalera): o el texto
 * subido (`progresarTexto`), o el hueco ENLAZADO a su peldaño de la biblioteca
 * y subido por su escalera. Ver `progresionDeTextosDelGrupo`.
 */
export type CambioDeTexto =
  | {
      tipo: "texto";
      titulo: string;
      duracionPedidaS: number | null;
      distanciaPedidaM: number | null;
      motivo: MotivoDelTexto | MotivoDeTendencia;
      cambia: boolean;
    }
  | {
      tipo: "enlazado";
      familyId: string;
      peldano: number;
      workoutId: number;
      nivelRef: number | null;
      motivo: EstadoDelPeldano;
      cambia: boolean;
    };

/** EL ENCHUFE de la progresión de un texto: `null` = no se toca. */
export type ProgresarTextoDelHueco = (hueco: HuecoDelGrupo, semanaDestino: SemanaDestino) => CambioDeTexto | null;

/** ¿Es un hueco de TEXTO al que «Progresar» puede preguntar? (sin entreno de catálogo y con texto). PURA. */
export function esHuecoDeTexto(h: Pick<HuecoDelGrupo, "workoutId" | "titulo" | "familyId">): boolean {
  return h.workoutId == null && h.familyId == null && typeof h.titulo === "string" && h.titulo.trim() !== "";
}

/**
 * ¿Se pregunta a la política por este hueco (y se le ofrece selector)? Solo
 * con escalera y peldaño, y nunca fijado: «fijado» no se mueve. PURA.
 */
export function seEligePeldano(h: Pick<HuecoDelGrupo, "familyId" | "peldano" | "fijado">): boolean {
  return h.familyId != null && h.peldano != null && !h.fijado;
}

/** Un hueco nuevo, listo para escribir (los nombres de `group_plan_slots` en `filaDeHuecoNuevo`). */
export interface HuecoNuevoDeCopia {
  /** El hueco de origen del que sale. */
  origenId: string;
  microcycleId: string;
  dia: number;
  orden: number;
  hora: string | null;
  disciplina: string;
  zona: string | null;
  familyId: string | null;
  peldano: number | null;
  workoutId: number | null;
  nivelRef: number | null;
  titulo: string | null;
  fijado: boolean;
  notas: string | null;
  carreraId: string | null;
  /** La duración que pidió en el hueco de origen (s); null/ausente = no la dijo. */
  duracionPedidaS?: number | null;
  /** La distancia que pidió en el hueco de origen (m); null/ausente = no la dijo. */
  distanciaPedidaM?: number | null;
  /** El marco que editó en el hueco de origen (`marco_editado`); null/ausente = el calculado. */
  marcoEditado?: MarcoEditado | null;
  /**
   * El tipo de sesión del hueco de origen (`tipo_sesion`: «gym», «técnica»…);
   * null/ausente = no lo tenía, o falta su migración y el hueco leído no lo trae.
   * Sin él la copia de un gimnasio nacía sin tipo y «Aplicar» lo deducía.
   */
  tipoSesion?: TipoDeSesion | null;
  /** Por qué lleva ese peldaño (la política); null = no se le preguntó (fijado, sin escalera, sin «Progresar»). */
  motivo: EstadoDelPeldano | null;
  /** Un hueco de TEXTO con «Progresar»: por qué su texto acaba como acaba (su serie o `progresarTexto`); null = no se le preguntó. */
  motivoDelTexto?: MotivoDelTexto | MotivoDeTendencia | null;
  /** Un hueco de TEXTO con «Progresar»: quién lo decidió, en una palabra (la vista previa); null = no se le preguntó. */
  porQue?: PorQueDelTexto | null;
  /** Lo corregido por nivel en el hueco de origen (se copia con él); null/ausente = ninguno. */
  ajustesPorNivel?: AjustesPorNivel | null;
  /** Lo editó él en la vista previa (`ediciones`); null/ausente = la propuesta. */
  editado?: AccionDeLaCopia | null;
  /** Una sesión que la semana de origen no tenía: la propone el volumen (`origenId` = «nueva:<hermana>»). */
  nueva?: boolean;
  /** La propuesta de volumen la deja fuera (una descarga quita una suave): entra solo con «Poner». */
  fueraPorVolumen?: boolean;
  /**
   * No entra NUNCA (ni con «Poner»): su día y su disciplina los ocupa un hueco
   * del destino que se queda por tener cambios individuales («lo individual no
   * se pisa»). Va en `fuera` para que la vista previa diga por qué falta.
   */
  fueraPor?: "cambios_individuales";
  /** Las formas que se le ofrecen (otra forma de su repertorio, y la vieja progresada); ausente = ninguna. */
  alternativas?: AlternativaDeLaCopia[];
}

/** Una alternativa de una copia en la vista previa: elegirla es una edición «texto» con lo suyo. */
export interface AlternativaDeLaCopia {
  clave: string;
  origen: "corpus" | "biblioteca" | "progresada";
  titulo: string;
  duracionS: number | null;
  distanciaM: number | null;
}

/** Lo que él hace con una copia en la vista previa. */
export type AccionDeLaCopia =
  /** Como en la semana de origen, sin progresar. */
  | "igual"
  /** Con otro texto, duración o distancia (deja de ser de la biblioteca si cambia el texto). */
  | "texto"
  /** No entra. */
  | "quitar"
  /** Entra aunque la propuesta de volumen la quitaba (o la sesión nueva que propone). */
  | "poner";

/** Una edición de la vista previa: semana destino × hueco origen. */
export interface EdicionDeLaCopia {
  /** `microcycles.id` de la semana destino. */
  semana: string;
  /** El hueco ORIGEN. */
  origen: string;
  accion: AccionDeLaCopia;
  /** Con «texto»: el texto nuevo (ausente = el que lleva). */
  titulo?: string | null;
  /** Con «texto»: la duración (s) y la distancia (m); ausente = las que lleva, null = quitarla. */
  duracionS?: number | null;
  distanciaM?: number | null;
  /**
   * Otro DÍA de la semana (1 = lunes … 7 = domingo; 29-oct-2026, los retoques
   * rápidos de la vista previa). Vale con «igual», «texto» y «poner» (que, en
   * una copia que ya entraba, es «la propuesta, otro día»); ausente = el suyo.
   * Un día que ya pasó no cuenta: la copia se queda en el suyo.
   */
  dia?: number;
  /**
   * La propuso «Revisar con IA» (2-nov-2026, `lib/ai/progresion-semana-revision.ts`):
   * una «texto» que ya pasó sus reglas. La copia sale con `porQue: "ia"` (la
   * vista previa le pone la marca de IA) y «Deshacer IA» quita las que lo
   * llevan. Lo que se escribe es lo mismo con o sin la marca.
   */
  ia?: boolean;
}

/** Las ediciones de la vista previa: semana destino → hueco origen → edición. */
export type EdicionesDelGrupo = ReadonlyMap<string, ReadonlyMap<string, EdicionDeLaCopia>>;

/** ⚠️ Tope de ediciones por petición (doce semanas de una semana muy llena). */
const MAX_EDICIONES = 12 * 40;

/** Las ediciones de la petición, por semana y hueco (la última manda; las malformadas fuera). PURA. */
export function edicionesPorSemana(ediciones: readonly EdicionDeLaCopia[] | undefined): Map<string, Map<string, EdicionDeLaCopia>> {
  const out = new Map<string, Map<string, EdicionDeLaCopia>>();
  for (const e of (ediciones ?? []).slice(0, MAX_EDICIONES)) {
    if (!e || typeof e.semana !== "string" || typeof e.origen !== "string") continue;
    if (e.accion !== "igual" && e.accion !== "texto" && e.accion !== "quitar" && e.accion !== "poner") continue;
    if (e.accion === "texto" && e.titulo != null && !e.titulo.trim()) continue;
    if (e.dia !== undefined && (!Number.isInteger(e.dia) || e.dia < 1 || e.dia > 7 || e.accion === "quitar")) continue;
    const m = out.get(e.semana) ?? new Map<string, EdicionDeLaCopia>();
    m.set(e.origen, e);
    out.set(e.semana, m);
  }
  return out;
}

/**
 * Una copia con su edición aplicada (null = «quitar»: no entra). `h` es el
 * hueco de ORIGEN («igual» vuelve a él). PURA.
 */
export function aplicarEdicion(n: HuecoNuevoDeCopia, h: HuecoDelGrupo, e: EdicionDeLaCopia | undefined): HuecoNuevoDeCopia | null {
  if (!e) return n;
  if (e.accion === "quitar") return null;
  const otroDia = e.dia !== undefined && e.dia !== n.dia ? { dia: e.dia } : {};
  if (e.accion === "poner") return e.dia !== undefined && e.dia !== n.dia ? { ...n, ...otroDia, editado: "poner" } : n;
  if (e.accion === "igual") {
    return {
      ...n,
      ...otroDia,
      familyId: h.familyId,
      peldano: h.peldano,
      workoutId: h.workoutId,
      nivelRef: h.nivelRef,
      titulo: h.titulo,
      duracionPedidaS: h.duracionPedidaS ?? null,
      distanciaPedidaM: h.distanciaPedidaM ?? null,
      motivo: null,
      motivoDelTexto: null,
      porQue: null,
      editado: "igual",
    };
  }
  const titulo = e.titulo != null ? e.titulo.trim() : null;
  const cambiaTexto = titulo != null && titulo !== (n.titulo ?? "").trim();
  return {
    ...n,
    ...otroDia,
    ...(cambiaTexto ? { titulo, workoutId: null, familyId: null, peldano: null, nivelRef: null, motivo: null } : {}),
    duracionPedidaS: e.duracionS !== undefined ? e.duracionS : (n.duracionPedidaS ?? null),
    distanciaPedidaM: e.distanciaM !== undefined ? e.distanciaM : (n.distanciaPedidaM ?? null),
    porQue: e.ia === true ? "ia" : null,
    editado: "texto",
  };
}

/** El largo máximo del texto de un hueco (`group_plan_slots_titulo_check`, 200 caracteres en la BD). */
export const TITULO_MAXIMO = 200;

/**
 * Quién decide un hueco de texto con «Progresar»: su serie (meseta, racha),
 * las reglas, el volumen de la semana, una forma nueva de su repertorio, o la
 * corrección de «Revisar con IA» (`EdicionDeLaCopia.ia`).
 */
export type PorQueDelTexto = "meseta" | "racha" | "regla" | "volumen" | "forma" | "ia";

/** La palabra de la vista previa para lo que decidió «Progresar» con un hueco de texto. PURA. */
export function porQueDelCambio(c: CambioDeTexto): PorQueDelTexto {
  return c.tipo === "texto" && (c.motivo === "meseta" || c.motivo === "racha") ? c.motivo : "regla";
}

export type EstadoDelDestino =
  /** Entran las copias. */
  | "copiar"
  /** Ya tiene huecos de hoy en adelante y no se ha confirmado sustituir: no se toca. */
  | "ocupada"
  /** Ya tenía huecos y se confirmó: se quitan los de hoy en adelante (salvo los con cambios) y entran las copias. */
  | "sustituir"
  /** Ya pasó entera: no se toca. */
  | "pasada";

export interface DestinoDelDuplicado {
  microcycleId: string;
  weekStart: string;
  estado: EstadoDelDestino;
  /** Semana de descarga (para leer la progresión). */
  descarga: boolean;
  /** Los huecos que «Sustituir» quitaría (de hoy en adelante y sin cambios individuales). */
  quitables: number;
  /** Cambios individuales vivos en los huecos que se quedan (de hoy en adelante). */
  cambiosIndividuales: number;
  /** Ids de los huecos que se quedan por tener cambios individuales. */
  conservados: string[];
  /** Los que entran. */
  nuevos: HuecoNuevoDeCopia[];
  /** Ids de los suyos que se quitan (solo con `sustituir`). */
  aQuitar: string[];
  /**
   * Lo que se quita, para compararlo en la vista previa con lo que entra
   * (`lineasDelDestino`: el de su día y su disciplina, en la fila de su copia).
   * Solo con `sustituir`; no entra en la huella (ya va `aQuitar`).
   */
  sustituidos?: HuecoSustituidoDeLaVista[];
  /** Copias que no entran por caer en un día que ya pasó. */
  saltadosPorPasados: number;
  /** Copias que no entran porque ese día y esa disciplina los ocupa un hueco que se queda. */
  chocan: number;
  /** Copias que cambiaron de peldaño (por `elegirPeldano`). */
  progresados: number;
  /**
   * Las que NO entran, cada una con su porqué: las que quitó él o la propuesta
   * de volumen (para volver a ponerlas), y las que chocan con un hueco que se
   * queda por sus cambios individuales (`fueraPor`, no se pueden poner). Ninguna
   * copia del origen desaparece sin estar aquí o en `nuevos` (salvo las de días ya pasados).
   */
  fuera?: HuecoNuevoDeCopia[];
  /**
   * Los huecos que se quedan por sus cambios individuales, con su medida: la vista previa los
   * enseña y «Revisar con IA» los da como fijos (no entra en la huella: ya van `conservados`).
   */
  conservadosDeLaVista?: Array<HuecoSustituidoDeLaVista & Pick<HuecoDelGrupo, "duracionPedidaS" | "distanciaPedidaM">>;
  /** Con «Progresar» y el mapa: el objetivo de la semana y dónde queda (s). `escritaS` = lo que se escribe. */
  volumen?: (VolumenDeLaSemana & { escritaS: number }) | null;
  /**
   * Semanas de carga desde su BASE (`pasosRelativosDesdeLaBase`; 0 = la primera de un bloque nuevo): con
   * ellas se mide la doctrina de sus copias, y con ellas la mide «Revisar con IA». No entra en la huella.
   */
  pasosDesdeLaBase?: number;
}

/** Un hueco del destino que se sustituye, tal como lo compara la vista previa. */
export type HuecoSustituidoDeLaVista = Pick<HuecoDelGrupo, "id" | "dia" | "orden" | "disciplina" | "titulo" | "workoutId">;

export interface PlanDeDuplicado {
  origen: { microcycleId: string; weekStart: string; huecos: number };
  destinos: DestinoDelDuplicado[];
  /** Huecos que se crean en total. */
  crea: number;
  /** Huecos suyos que se quitan en total. */
  quita: number;
  /** Semanas que ya tienen huecos de hoy en adelante (las que esperan, o recibieron, la segunda confirmación). */
  ocupadas: number;
  /** Cambios individuales en juego (en los huecos que se quedan). */
  cambiosIndividuales: number;
  /** Copias que cambian de peldaño. */
  progresados: number;
  /** Lo que se enseñó, resumido: la escritura se niega si su plan ya no es este. */
  huella: string;
}

/** Las N semanas que siguen a `origenId` en el plan (por lunes). PURA. */
export function semanasSiguientes<S extends SemanaDelPlanDelGrupo>(
  semanas: readonly S[],
  origenId: string,
  cuantas: number,
): S[] {
  const ordenadas = [...semanas].sort((a, b) => a.weekStart.localeCompare(b.weekStart));
  const i = ordenadas.findIndex((s) => s.id === origenId);
  if (i < 0 || cuantas < 1) return [];
  return ordenadas.slice(i + 1, i + 1 + Math.floor(cuantas));
}

/** La fecha de un hueco (lunes + día − 1). PURA. */
function fechaDe(weekStart: string, dia: number): string {
  return shiftIso(weekStart, dia - 1);
}

/**
 * El plan del duplicado: qué entra y qué se quita en cada semana destino.
 * Determinista: mismos datos, mismo plan — la vista previa y la escritura lo
 * calculan con la misma llamada.
 */
export function planDeDuplicarHuecos(args: {
  origen: SemanaDelPlanDelGrupo;
  /** Huecos VIVOS de la semana origen. */
  huecosDelOrigen: readonly HuecoDelGrupo[];
  /** Las semanas destino, en orden (las N siguientes). */
  destinos: readonly SemanaDelPlanDelGrupo[];
  /** Huecos VIVOS que ya tiene cada destino, por id de semana. */
  existentes: ReadonlyMap<string, readonly HuecoDelGrupo[]>;
  /** Hoy, ISO: nada se toca antes. */
  hoy: string;
  /** La segunda confirmación: sustituir lo que ya hay en el destino. */
  sustituir: boolean;
  /**
   * Cambios individuales VIVOS por hueco (id → cuántos atletas del grupo lo
   * tienen cambiado a mano). Un hueco con alguno no se sustituye nunca.
   */
  cambios?: ReadonlyMap<string, number>;
  /** La política de progresión (opcional). Sin ella, mismo peldaño. */
  elegirPeldano?: ElegirPeldano;
  /**
   * El entreno de referencia del peldaño `peldano` de la escalera del hueco, a
   * su nivel de referencia (lo resuelve quien tiene el catálogo). null = la
   * escalera no tiene ese peldaño: la copia se queda con el de origen.
   */
  referenciaEnPeldano?: (hueco: HuecoDelGrupo, peldano: number) => number | null;
  /** La progresión de los huecos de TEXTO (opcional, `progresionDeTextosDelGrupo`). Sin ella, se copian igual. */
  progresarTexto?: ProgresarTextoDelHueco;
  /** Lo que él editó en la vista previa (`edicionesPorSemana`): manda sobre todo lo anterior. */
  ediciones?: EdicionesDelGrupo;
  /**
   * El volumen de la semana (con «Progresar»): las horas del mapa de la semana
   * de origen y de cada destino (por id), y la duración de un entreno de la
   * biblioteca (la de su bloque). Sin él, no hay objetivo de semana.
   */
  volumen?: {
    horasOrigen: HorasPorDisciplina;
    horasPorSemana: ReadonlyMap<string, HorasPorDisciplina>;
    duracionDe?: (workoutId: number) => number | null;
    /** SU reparto en sesiones (lo que planificó en TP, `frecuenciaDelGrupo`); null = no hay corpus. */
    frecuencia?: FrecuenciaHabitual | null;
    parametros?: Partial<ParametrosDelVolumen>;
  };
  /**
   * Otra forma (con «Progresar»): su repertorio medido (forma-nueva-queries.ts)
   * y la serie de cada hueco de texto del origen (`seriesDeLosTextos`).
   */
  formas?: { repertorio: readonly FormaDelRepertorio[]; series: ReadonlyMap<string, readonly string[]> };
}): PlanDeDuplicado {
  const origen = [...args.huecosDelOrigen]
    .filter((h) => !h.borrado)
    .sort((a, b) => a.dia - b.dia || a.orden - b.orden || a.id.localeCompare(b.id));
  const cambiosDe = (id: string) => args.cambios?.get(id) ?? 0;
  // Los pasos de cada destino desde su BASE (un bloque nuevo reinicia a cero), con las semanas seguidas que se ven.
  const planDeLosPasos = planParaContarPasos([args.origen, ...args.destinos]);
  // El ritmo de nado de la semana de origen: la duración de un nado de otra forma, a sus metros.
  const ritmoDeNado = ritmoDelNado(origen);

  const destinos: DestinoDelDuplicado[] = args.destinos.map((semana, i) => {
    const yaHay = (args.existentes.get(semana.id) ?? [])
      .filter((h) => !h.borrado)
      .sort((a, b) => a.dia - b.dia || a.orden - b.orden || a.id.localeCompare(b.id));
    // Solo cuenta lo de hoy en adelante: lo de días pasados ni se quita ni ocupa.
    const desdeHoy = yaHay.filter((h) => fechaDe(semana.weekStart, h.dia) >= args.hoy);
    const conservados = desdeHoy.filter((h) => cambiosDe(h.id) > 0);
    const quitables = desdeHoy.filter((h) => cambiosDe(h.id) === 0);
    const domingo = shiftIso(semana.weekStart, 6);
    const pasosDesdeLaBase = pasosRelativosDesdeLaBase(planDeLosPasos, args.origen.weekStart, semana.weekStart);
    const base = {
      microcycleId: semana.id,
      weekStart: semana.weekStart,
      descarga: semana.descarga === true,
      pasosDesdeLaBase,
      quitables: quitables.length,
      cambiosIndividuales: conservados.reduce((n, h) => n + cambiosDe(h.id), 0),
    };
    const nada = { conservados: [], nuevos: [], aQuitar: [], saltadosPorPasados: 0, chocan: 0, progresados: 0, fuera: [], volumen: null };
    if (domingo < args.hoy) {
      return { ...base, ...nada, estado: "pasada", quitables: 0, cambiosIndividuales: 0 };
    }
    if (desdeHoy.length > 0 && !args.sustituir) {
      return { ...base, ...nada, estado: "ocupada" };
    }

    const destino: SemanaDestino = { ...semana, pasos: i + 1 };
    const nuevos: HuecoNuevoDeCopia[] = [];
    const fuera: HuecoNuevoDeCopia[] = [];
    const edicionesDeLaSemana = args.ediciones?.get(semana.id);
    // Cada hueco que se queda «se come» una copia de su día y su disciplina.
    const libres = [...conservados];
    let saltadosPorPasados = 0;
    let chocan = 0;
    let progresados = 0;
    const entradas: Array<{ copia: HuecoNuevoDeCopia; h: HuecoDelGrupo }> = [];
    // Las formas de la semana de origen y las ya elegidas en esta: otra forma no clona ninguna.
    const moldesDeLaSemana = new Set(origen.filter((x) => esHuecoDeTexto(x) && x.titulo).map((x) => moldeDelTexto(x.titulo!)));
    const formasElegidas = new Set<string>();
    const textosElegidos: string[] = [];
    for (const h of origen) {
      if (fechaDe(semana.weekStart, h.dia) < args.hoy) {
        saltadosPorPasados += 1;
        continue;
      }
      // Su día y su disciplina los ocupa un hueco que se queda (cambios individuales): la copia no
      // entra, pero se calcula y va a `fuera` con su porqué. Antes se saltaba sin rastro y la vista
      // previa perdía la sesión en silencio (Adarraga 9-nov-2026: las tres carreras de la semana).
      const j = libres.findIndex((c) => c.dia === h.dia && c.disciplina === h.disciplina);
      const choca = j >= 0;
      if (choca) {
        libres.splice(j, 1);
        chocan += 1;
      }
      let peldano = h.peldano;
      let workoutId = h.workoutId;
      let familyId = h.familyId;
      let nivelRef = h.nivelRef;
      let titulo = h.titulo;
      let duracionPedidaS = h.duracionPedidaS ?? null;
      let distanciaPedidaM = h.distanciaPedidaM ?? null;
      let motivo: EstadoDelPeldano | null = null;
      let motivoDelTexto: MotivoDelTexto | MotivoDeTendencia | null = null;
      let porQue: PorQueDelTexto | null = null;
      let quietoEnSuPeldano = false;
      const progresadosAntes = progresados;
      // ── EL ENCHUFE DE LA PROGRESIÓN ── (solo huecos con escalera, sin fijar)
      if (args.elegirPeldano && seEligePeldano(h)) {
        const r = args.elegirPeldano(h, destino);
        const elegido = typeof r === "number" ? r : r.peldano;
        motivo = typeof r === "number" ? null : r.motivo;
        if (Number.isInteger(elegido) && elegido >= 1 && elegido !== h.peldano) {
          const ref = args.referenciaEnPeldano?.(h, elegido) ?? null;
          if (ref != null) {
            peldano = elegido;
            workoutId = ref;
            progresados += 1;
          } else {
            // La escalera no tiene ese peldaño: se queda el de origen, sin motivo de la política.
            motivo = null;
          }
        }
      } else if (args.progresarTexto && esHuecoDeTexto(h)) {
        // ── Y EL DE LOS TEXTOS ── (los de TrainingPeaks: enlazar o subir el texto)
        const c = args.progresarTexto(h, destino);
        porQue = c ? porQueDelCambio(c) : null;
        if (c?.tipo === "enlazado" && !c.cambia) {
          // Su escalera lo deja en el mismo peldaño: se queda SU texto, no la notación de la biblioteca;
          // ni rota a otra forma (su peldaño manda) ni dice que la regla lo cambió.
          motivo = c.motivo;
          porQue = null;
          quietoEnSuPeldano = true;
        } else if (c?.tipo === "enlazado") {
          familyId = c.familyId;
          peldano = c.peldano;
          workoutId = c.workoutId;
          nivelRef = c.nivelRef;
          // El fijado sigue: el mismo entreno para todos, como el texto de origen.
          titulo = null;
          motivo = c.motivo;
          progresados += c.cambia ? 1 : 0;
        } else if (c?.tipo === "texto") {
          motivoDelTexto = c.motivo;
          if (c.cambia) {
            titulo = c.titulo;
            duracionPedidaS = c.duracionPedidaS;
            distanciaPedidaM = c.distanciaPedidaM;
            progresados += 1;
          }
        }
      }
      // ── OTRA FORMA ── (una serie que repite forma: la de su repertorio por defecto)
      // SU SERIE MANDA SOBRE «VARÍA» (doctrina #7 sobre #12, 3-nov-2026): si su serie decidió
      // (MESETA o RACHA, `progresarPorTendencia`), la sesión sigue su serie y no rota. Rota solo lo
      // que su serie no lee (un salto suelto, sin serie). Y una copia que no entra (`choca`) no
      // gasta una forma de la semana.
      // Y un TEST no rota: vuelve a su sesión de antes (`progresionDeTextosDelGrupo`), o se queda.
      const decideSuSerie =
        motivoDelTexto === "meseta" || motivoDelTexto === "racha" || motivoDelTexto === "test" || motivoDelTexto === "test_sin_sesion" || quietoEnSuPeldano;
      let alternativas: AlternativaDeLaCopia[] | undefined;
      const serie =
        args.formas && esHuecoDeTexto(h) && destino.descarga !== true && !decideSuSerie && !choca ? args.formas.series.get(h.id) : undefined;
      if (serie && titulo && formaRepetida(serie)) {
        const libre = partirLibre(titulo);
        const nuevas = formasNuevas({
          actual: { texto: libre.cuerpo, disciplina: h.disciplina, distanciaM: distanciaPedidaM },
          repertorio: args.formas!.repertorio,
          usadas: serie.map(moldeDelTexto),
          parametros: { maximas: Number.POSITIVE_INFINITY },
        });
        // Lo que cabe en el hueco (`group_plan_slots.titulo` tiene un CHECK de 200 caracteres) y en
        // su doctrina, contra la sesión de ORIGEN (2-nov-2026: su banda mira el volumen en zona y
        // la sesión entera pasaba su techo; y una técnica suave Z1-Z2 se quedaba en Z1).
        // Y que no sea OTRA sesión de la semana ni la que ya eligió otro hueco (el juez ciego, 2-nov:
        // su repertorio trae las sesiones de esta misma semana y el lunes clonaba el nado del jueves).
        // Y que SOSTENGA su sesión de origen (ni menos medida ni menos calidad) y no copie un bloque de
        // otra sesión de la semana (el juez ciego, 4-nov: «repite el calentamiento del lunes»).
        const delOrigen = partirLibre(h.titulo!).cuerpo;
        const otrasDeLaSemana = [
          ...origen.filter((x) => x.id !== h.id && x.disciplina === h.disciplina && esHuecoDeTexto(x)).map((x) => partirLibre(x.titulo!).cuerpo),
          ...textosElegidos,
        ];
        const caben = nuevas
          .filter(
            (a) =>
              libre.volver(a.texto).length <= TITULO_MAXIMO &&
              !moldesDeLaSemana.has(a.molde) &&
              !formasElegidas.has(a.molde) &&
              respetaLaDoctrinaDelHueco(h, a.texto, pasosDesdeLaBase) &&
              (!disciplinaDeTexto(h) ||
                formaSostieneElOrigen(delOrigen, a.texto, disciplinaDeTexto(h)!, {
                  origenM: h.distanciaPedidaM ?? null,
                  tope: disciplinaDeTexto(h) === "natacion" ? topeDeLaForma("natacion", pasosDesdeLaBase) : undefined,
                })) &&
              !copiaUnBloque(a.texto, otrasDeLaSemana),
          )
          .slice(0, PARAMETROS_DE_FORMA.maximas);
        if (caben.length > 0) {
          formasElegidas.add(caben[0]!.molde);
          textosElegidos.push(caben[0]!.texto);
          alternativas = [
            ...caben.map((a) => ({
              clave: a.clave,
              origen: a.origen,
              titulo: libre.volver(a.texto),
              ...duracionDeLaForma(h, a, ritmoDeNado),
            })),
            { clave: "progresada", origen: "progresada" as const, titulo, duracionS: duracionPedidaS, distanciaM: distanciaPedidaM },
          ];
          const a = alternativas[0]!;
          titulo = a.titulo;
          duracionPedidaS = a.duracionS;
          distanciaPedidaM = a.distanciaM;
          porQue = "forma";
        }
      }
      // ── LA DOCTRINA, SOBRE LO COMPUESTO ── (su serie + la palanca + otra forma, contra el origen):
      // cada etapa ya la mira; esto es la red, por si una se la salta. Se queda como el origen.
      // (Un TEST que vuelve a su sesión de antes no se mide contra el test: es otra sesión, la suya.)
      if (
        esHuecoDeTexto(h) &&
        titulo &&
        titulo !== h.titulo &&
        workoutId == null &&
        motivoDelTexto !== "test" &&
        !respetaLaDoctrinaDelHueco(h, partirLibre(titulo).cuerpo, pasosDesdeLaBase)
      ) {
        titulo = h.titulo;
        duracionPedidaS = h.duracionPedidaS ?? null;
        distanciaPedidaM = h.distanciaPedidaM ?? null;
        motivoDelTexto = "meseta";
        porQue = "regla";
        alternativas = alternativas?.filter((a) => a.origen !== "progresada");
        progresados = progresadosAntes;
      }
      const copia: HuecoNuevoDeCopia = {
        origenId: h.id,
        microcycleId: semana.id,
        dia: h.dia,
        orden: h.orden,
        hora: h.hora,
        disciplina: h.disciplina,
        zona: h.zona,
        familyId,
        peldano,
        workoutId,
        nivelRef,
        titulo,
        fijado: h.fijado,
        notas: h.notas,
        carreraId: h.carreraId ?? null,
        duracionPedidaS,
        distanciaPedidaM,
        marcoEditado: h.marcoEditado ?? null,
        tipoSesion: h.tipoSesion ?? null,
        motivo,
        motivoDelTexto,
        porQue,
        ajustesPorNivel: h.ajustesPorNivel ?? null,
        ...(alternativas ? { alternativas } : {}),
        ...(choca ? { fueraPor: "cambios_individuales" as const } : {}),
      };
      // La que no entra no cuenta como progresada.
      if (choca) progresados = progresadosAntes;
      entradas.push({ copia, h });
    }

    // ── EL VOLUMEN DE LA SEMANA ── (propone; él decide abajo)
    let volumen: VolumenDeLaSemana | null = null;
    const horasDestino = args.volumen?.horasPorSemana.get(semana.id);
    if (args.volumen && horasDestino) {
      const duracionDe = args.volumen.duracionDe;
      const diasLibres = [1, 2, 3, 4, 5, 6, 7].filter((d) => fechaDe(semana.weekStart, d) >= args.hoy);
      const v = volumenDeLaSemana({
        copias: entradas.filter((e) => !e.copia.fueraPor).map((e) => sesionDelVolumen({ ...e.copia, id: e.copia.origenId }, duracionDe)),
        // Lo que se queda con sus cambios individuales también está en la semana: cuenta, y no se toca.
        fijas: conservados.filter((c) => fechaDe(semana.weekStart, c.dia) >= args.hoy).map((c) => sesionDelVolumen(c, duracionDe)),
        origen: origen.map((h) => sesionDelVolumen(h, duracionDe)),
        horasOrigen: args.volumen.horasOrigen,
        horasDestino,
        diasLibres,
        frecuencia: args.volumen.frecuencia ?? null,
        descarga: destino.descarga === true,
        sinSubir: pasosDesdeLaBase === 0,
        parametros: args.volumen.parametros,
      });
      if (v) {
        volumen = v.resumen;
        // La nueva es la copia de su hermana ANTES del volumen (la que contó el volumen), no la que él sube.
        const antesDelVolumen = new Map(entradas.map((e) => [e.copia.origenId, e.copia] as const));
        for (const pr of v.propuestas) {
          if (pr.tipo === "rodaje" || pr.tipo === "serie") {
            const e = entradas.find((x) => x.copia.origenId === pr.id);
            if (e) {
              e.copia = {
                ...e.copia,
                titulo: pr.titulo,
                duracionPedidaS: pr.duracionS,
                distanciaPedidaM: pr.distanciaM,
                motivoDelTexto: "volumen",
                porQue: "volumen",
              };
            }
          } else if (pr.tipo === "quitar") {
            const e = entradas.find((x) => x.copia.origenId === pr.id);
            if (e) e.copia = { ...e.copia, fueraPorVolumen: true, porQue: "volumen" };
          } else {
            // La sesión nueva: la copia (ya progresada, sin el volumen) de su hermana, otro día.
            const hermana = antesDelVolumen.get(pr.hermana);
            const h = origen.find((x) => x.id === pr.hermana);
            if (hermana && h) {
              // La nueva entra aunque su hermana choque (va en otro día). Si choca, el volumen no la tenía entre
              // sus copias y contó la de ORIGEN: entra la de origen (lo contado == lo escrito).
              const deLaHermana: HuecoNuevoDeCopia = hermana.fueraPor
                ? { ...hermana, titulo: h.titulo, duracionPedidaS: h.duracionPedidaS ?? null, distanciaPedidaM: h.distanciaPedidaM ?? null, motivoDelTexto: null, alternativas: undefined }
                : { ...hermana };
              delete deLaHermana.fueraPor;
              if (!deLaHermana.alternativas) delete deLaHermana.alternativas;
              entradas.push({
                copia: {
                  ...deLaHermana,
                  origenId: `nueva:${pr.hermana}`,
                  dia: pr.dia,
                  orden: 90,
                  hora: null,
                  nueva: true,
                  porQue: "volumen",
                  editado: null,
                },
                h,
              });
            }
          }
        }
      }
    }

    // ── LO QUE ÉL EDITÓ EN LA VISTA PREVIA ── (manda)
    // Otro día que ya pasó, o que ocupa un hueco que se queda con cambios
    // individuales de su disciplina, no cuenta: se queda en el suyo.
    const enSuDia = (x: HuecoNuevoDeCopia, de: HuecoNuevoDeCopia): HuecoNuevoDeCopia =>
      x.dia !== de.dia &&
      (fechaDe(semana.weekStart, x.dia) < args.hoy || conservados.some((c) => c.dia === x.dia && c.disciplina === x.disciplina))
        ? { ...x, dia: de.dia }
        : x;
    for (const { copia, h } of entradas.sort((a, b) => a.copia.dia - b.copia.dia || a.copia.orden - b.copia.orden)) {
      const e = edicionesDeLaSemana?.get(copia.origenId);
      // Lo individual no se pisa: ni «Poner» la mete.
      if (copia.fueraPor) {
        fuera.push(copia);
        continue;
      }
      if (copia.fueraPorVolumen) {
        if (e?.accion === "poner") nuevos.push(enSuDia({ ...copia, ...(e.dia !== undefined ? { dia: e.dia } : {}), fueraPorVolumen: false, editado: "poner" }, copia));
        else fuera.push(copia);
        continue;
      }
      const editada = aplicarEdicion(copia, h, e);
      if (editada) nuevos.push(enSuDia(editada, copia));
      else fuera.push(copia);
    }
    return {
      ...base,
      estado: desdeHoy.length > 0 ? "sustituir" : "copiar",
      conservados: conservados.map((h) => h.id),
      conservadosDeLaVista: conservados.map((h) => ({
        id: h.id,
        dia: h.dia,
        orden: h.orden,
        disciplina: h.disciplina,
        titulo: h.titulo,
        workoutId: h.workoutId,
        duracionPedidaS: h.duracionPedidaS ?? null,
        distanciaPedidaM: h.distanciaPedidaM ?? null,
      })),
      nuevos,
      aQuitar: quitables.map((h) => h.id),
      sustituidos: quitables.map((h) => ({ id: h.id, dia: h.dia, orden: h.orden, disciplina: h.disciplina, titulo: h.titulo, workoutId: h.workoutId })),
      saltadosPorPasados,
      chocan,
      progresados,
      fuera,
      volumen: volumen
        ? { ...volumen, escritaS: nuevos.reduce((n, x) => n + (sesionDelVolumen({ ...x, id: x.origenId }, args.volumen?.duracionDe).duracionS ?? 0) * (["natacion", "ciclismo", "carrera"].includes(x.disciplina) ? 1 : 0), 0) }
        : null,
    };
  });

  const sinHuella = {
    origen: { microcycleId: args.origen.id, weekStart: args.origen.weekStart, huecos: origen.length },
    destinos,
    crea: destinos.reduce((n, d) => n + d.nuevos.length, 0),
    quita: destinos.reduce((n, d) => n + d.aQuitar.length, 0),
    ocupadas: destinos.filter((d) => d.estado === "ocupada" || d.estado === "sustituir").length,
    cambiosIndividuales: destinos.reduce((n, d) => n + d.cambiosIndividuales, 0),
    progresados: destinos.reduce((n, d) => n + d.progresados, 0),
  };
  return { ...sinHuella, huella: huellaDelPlan(sinHuella) };
}

/**
 * Lo que la vista previa promete, en una cadena estable: qué entra (cada copia
 * con su peldaño y su entreno), qué se quita y qué se queda. Si al escribir el
 * plan recalculado no da la misma huella (la biblioteca o la semana cambiaron
 * entre el clic y la escritura), no se escribe otra cosa a escondidas. PURA.
 */
export function huellaDelPlan(plan: Pick<PlanDeDuplicado, "origen" | "destinos">): string {
  return resumen53(
    JSON.stringify([
      plan.origen.microcycleId,
      plan.destinos.map((d) => [
        d.microcycleId,
        d.estado,
        // `motivo` lleva su elección («elegido»): la huella cubre lo que eligió.
        d.nuevos.map((n) => [
          n.origenId,
          n.dia,
          n.orden,
          n.peldano,
          n.workoutId,
          n.fijado,
          n.titulo,
          n.motivo,
          // Un texto que sube cambia también lo que dura.
          n.duracionPedidaS ?? null,
          n.distanciaPedidaM ?? null,
          n.editado ?? null,
        ]),
        [...d.aQuitar].sort(),
        (d.fuera ?? []).map((n) => n.origenId).sort(),
        [...d.conservados].sort(),
      ]),
    ]),
  );
}

/** Un resumen corto y estable de un texto (cyrb53): viaja al cliente y vuelve. No es criptográfico. */
function resumen53(texto: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < texto.length; i++) {
    const c = texto.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/* -------------------------------------------------------------------------- */
/* «Progresar»: la política del entrenador, la misma que en el plan del atleta */
/* -------------------------------------------------------------------------- */

/** Las elecciones de la vista previa: semana destino → hueco origen → `workoutId`. */
export type EleccionesDelGrupo = ReadonlyMap<string, ReadonlyMap<string, number>>;

/**
 * La progresión del grupo: la de `peldanoDeLaSemana` (progresion-por-orden.ts:
 * por SU orden, por los peldaños que `cuentaParaProgresar` deja recorrer
 * solos —los suyos y, en N1–N9, las derivadas de máquina de un peldaño suyo de
 * N10 (`conSusSemillas`, que ya aplica `loadCatalogIndex`)—; carga hacia delante, descarga uno por
 * debajo de la base, el bloque nuevo reinicia, lo que ÉL elige manda) sobre la
 * escalera del hueco (su familia × el nivel de su entreno de referencia,
 * `escaleraDe`: el mismo índice con el que el grupo resuelve los huecos). Los
 * pasos los cuenta `pasosRelativosDesdeLaBase` con las semanas del plan del
 * grupo. Los fijados no llegan aquí (`planDeDuplicarHuecos` no pregunta por
 * ellos). PURA y sin estado: el orden de las preguntas no cambia la respuesta.
 *
 * `elecciones`: lo que eligió en la tabla. En SU semana manda (`elegido`); en
 * las semanas de CARGA siguientes del MISMO bloque, la cadena sigue desde su
 * última elección de carga (`desde`), igual que en el plan de un atleta
 * (`proyectarDestinos`, duplicar-semanas.ts). Una elección que no es un peldaño
 * de la escalera del hueco se ignora y decide la regla. Una semana de ENTRADA
 * (`microcycleType = 'ENTRADA'`) reinicia como un bloque nuevo: en ella, el
 * peldaño base; las de carga siguientes cuentan desde ella.
 */
export function progresionPorOrdenDelGrupo(args: {
  index: readonly CatalogBlockRow[];
  /** `athlete_levels.n` → `.id` (el nivel de referencia si su entreno no está en el índice). */
  levelIdByN: ReadonlyMap<number, number>;
  /** TODAS las semanas del plan del grupo (con bloque y descarga). */
  semanas: readonly SemanaDelPlanDelGrupo[];
  origen: Pick<SemanaDelPlanDelGrupo, "weekStart">;
  elecciones?: EleccionesDelGrupo;
}): {
  elegirPeldano: ElegirPeldano;
  referenciaEnPeldano: (hueco: HuecoDelGrupo, peldano: number) => number | null;
  /** La escalera del hueco, en su orden: la que recorre la política y la que ofrece el selector. */
  escaleraDelHueco: (hueco: HuecoDelGrupo) => CatalogBlockRow[];
} {
  const plan = planParaContarPasos(args.semanas);
  const cache = new Map<string, CatalogBlockRow[]>();
  const escaleraDelHueco = (h: HuecoDelGrupo): CatalogBlockRow[] => {
    const ya = cache.get(h.id);
    if (ya) return ya;
    const ref = h.workoutId != null ? args.index.find((r) => r.workoutId === h.workoutId) : undefined;
    const familyId = h.familyId ?? ref?.familyId ?? null;
    const levelId = ref?.levelId ?? (h.nivelRef != null ? args.levelIdByN.get(h.nivelRef) : undefined);
    const escalera = familyId && levelId != null ? escaleraDe(args.index, familyId, levelId) : [];
    cache.set(h.id, escalera);
    return escalera;
  };
  const pasosHasta = (weekStart: string) => pasosRelativosDesdeLaBase(plan, args.origen.weekStart, weekStart);
  /** Su elección para `h` en la semana `semanaId`, si es un peldaño de su escalera. */
  const suEleccion = (h: HuecoDelGrupo, semanaId: string, escalera: readonly CatalogBlockRow[]): number | null => {
    const id = args.elecciones?.get(semanaId)?.get(h.id);
    return id != null && escalera.some((r) => r.workoutId === id) ? id : null;
  };
  /** Su última elección en una semana de CARGA anterior del mismo bloque (la cadena). */
  const desdeSuEleccion = (
    h: HuecoDelGrupo,
    destino: SemanaDestino,
    escalera: readonly CatalogBlockRow[],
  ): DesdeSuEleccion | null => {
    if (!args.elecciones || args.elecciones.size === 0) return null;
    const bloque = destino.mesocycleId ?? "";
    let desde: DesdeSuEleccion | null = null;
    // Una semana de ENTRADA (la primera del ciclo siguiente) corta la cadena: lo de antes no pasa.
    if (esSemanaDeEntrada(destino.microcycleType)) return null;
    for (const s of [...args.semanas].sort((a, b) => a.weekStart.localeCompare(b.weekStart))) {
      if (s.weekStart <= args.origen.weekStart || s.weekStart >= destino.weekStart) continue;
      if (esSemanaDeEntrada(s.microcycleType)) desde = null;
      if ((s.mesocycleId ?? "") !== bloque || s.descarga === true) continue;
      const id = suEleccion(h, s.id, escalera);
      if (id != null) desde = { workoutId: id, pasos: pasosHasta(s.weekStart) };
    }
    return desde;
  };
  return {
    elegirPeldano: (h, destino) => {
      const escalera = escaleraDelHueco(h);
      const base = h.peldano != null ? escalera[h.peldano - 1] : undefined;
      if (!base) return h.peldano ?? 0;
      const sel = peldanoDeLaSemana({
        escalera,
        base: base.workoutId,
        pasos: pasosHasta(destino.weekStart),
        descarga: destino.descarga === true,
        zona: base.zoneCode || h.zona,
        elegido: suEleccion(h, destino.id, escalera),
        desde: destino.descarga === true ? null : desdeSuEleccion(h, destino, escalera),
        rotacion: esCeldaDeRotacion(base.progressionSemantics),
      });
      const i = sel ? escalera.findIndex((r) => r.workoutId === sel.workoutId) : -1;
      return i >= 0 && sel ? { peldano: i + 1, motivo: sel.estado } : (h.peldano ?? 0);
    },
    referenciaEnPeldano: (h, peldano) => escaleraDelHueco(h)[peldano - 1]?.workoutId ?? null,
    escaleraDelHueco,
  };
}

/**
 * ¿Cada elección es todavía un peldaño de la escalera de su hueco origen, y ese
 * hueco sigue admitiendo elegir (no fijado, con escalera)? Lo comprueba la
 * escritura con la biblioteca que acaba de leer: si no, lo que se enseñó ya no
 * es lo que se escribiría. PURA.
 */
export function eleccionesSiguenEnSuEscalera(
  elecciones: EleccionesDelGrupo,
  huecosDelOrigen: readonly HuecoDelGrupo[],
  escaleraDelHueco: (hueco: HuecoDelGrupo) => readonly CatalogBlockRow[],
): boolean {
  const porId = new Map(huecosDelOrigen.map((h) => [h.id, h] as const));
  for (const porHueco of elecciones.values()) {
    for (const [origenId, workoutId] of porHueco) {
      const h = porId.get(origenId);
      if (!h || h.borrado || !seEligePeldano(h)) return false;
      if (!escaleraDelHueco(h).some((r) => r.workoutId === workoutId)) return false;
    }
  }
  return true;
}

/**
 * Lo que enseña la tabla de UNA semana destino (`TablaDePeldanos`): una línea
 * por copia, con su día, el peldaño que lleva y la clave de la escalera de la
 * que se puede elegir otro (solo si `seEligePeldano`); un hueco fijado enseña su
 * entreno y no se elige.
 *
 * Con `sustituidos` (la semana ya tenía huecos y se sustituyen; decisión del
 * entrenador del 31-oct-2026, «sí, sustituir y retocar»), cada copia lleva en
 * `antes` el texto del hueco que sale de su día y su disciplina (el primero
 * libre, por orden), y lo que sale sin copia en su sitio va en su propia línea
 * `sale`, que no se edita. PURA.
 */
export function lineasDelDestino(
  d: Pick<DestinoDelDuplicado, "weekStart" | "nuevos"> & {
    fuera?: readonly HuecoNuevoDeCopia[];
    sustituidos?: readonly HuecoSustituidoDeLaVista[];
    conservadosDeLaVista?: readonly HuecoSustituidoDeLaVista[];
  },
  /** La clave (en `EscalerasParaElegir`) de la escalera del hueco origen; null = sin escalera. */
  claveDeEscalera: (origenId: string) => string | null,
  /** El texto de cada entreno (`workouts.description`). */
  textos: ReadonlyMap<number, string>,
): LineaDeProyeccion[] {
  const textoDe = (h: HuecoSustituidoDeLaVista) => (h.workoutId != null ? textos.get(h.workoutId) || null : null) ?? h.titulo ?? "—";
  // Lo que se queda por sus cambios individuales, en la fila de la copia que choca con él.
  const quedan = [...(d.conservadosDeLaVista ?? [])].sort((a, b) => a.dia - b.dia || a.orden - b.orden || a.id.localeCompare(b.id));
  const loQueQueda = (n: HuecoNuevoDeCopia): string | null => {
    if (!n.fueraPor) return null;
    const i = quedan.findIndex((c) => c.dia === n.dia && c.disciplina === n.disciplina);
    return i >= 0 ? textoDe(quedan.splice(i, 1)[0]!) : null;
  };
  const linea = (n: HuecoNuevoDeCopia, fuera: boolean): LineaDeProyeccion => {
    const escalera = seEligePeldano(n) && n.workoutId != null && !n.fueraPor ? claveDeEscalera(n.origenId) : null;
    const texto = n.workoutId != null ? textos.get(n.workoutId) || null : null;
    const queda = loQueQueda(n);
    return {
      sourceId: n.origenId,
      fecha: fechaDe(d.weekStart, n.dia),
      motivo: subeElFijado(n) ? "sube" : n.fijado ? "fijado" : (n.motivo ?? (n.workoutId != null ? "sin_celda" : "no_es_de_catalogo")),
      workoutId: n.workoutId,
      escalera,
      titulo: escalera == null ? (texto ?? n.titulo) : null,
      ...(n.porQue ? { porQue: n.porQue } : {}),
      // Lo que la vista previa necesita para editarla en el sitio.
      disciplina: n.disciplina,
      texto: texto ?? n.titulo,
      duracionS: n.duracionPedidaS ?? null,
      distanciaM: n.distanciaPedidaM ?? null,
      ...(n.editado ? { editado: n.editado } : {}),
      ...(fuera ? { fuera: true } : {}),
      ...(n.fueraPor ? { fueraPor: n.fueraPor } : {}),
      ...(queda != null ? { queda } : {}),
      ...(n.nueva ? { nueva: true } : {}),
      ...(n.alternativas ? { alternativas: n.alternativas } : {}),
    };
  };
  // Las quitadas, tachadas en su sitio (por día y orden), para volver a ponerlas.
  const copias = [...d.nuevos.map((n) => [n, false] as const), ...(d.fuera ?? []).map((n) => [n, true] as const)]
    .sort(([a], [b]) => a.dia - b.dia || a.orden - b.orden)
    .map(([n, fuera]) => ({ dia: n.dia, orden: n.orden, l: linea(n, fuera) }));
  if (!d.sustituidos || d.sustituidos.length === 0) return copias.map((x) => x.l);

  // Lo que sale: en la fila de la copia de su día y su disciplina (la primera que entra).
  const libres = [...d.sustituidos].sort((a, b) => a.dia - b.dia || a.orden - b.orden || a.id.localeCompare(b.id));
  for (const c of copias) {
    if (c.l.fuera) continue;
    const i = libres.findIndex((h) => h.dia === c.dia && h.disciplina === c.l.disciplina);
    if (i < 0) continue;
    const [h] = libres.splice(i, 1);
    c.l = { ...c.l, antes: textoDe(h!) };
  }
  const salen = libres.map((h) => ({
    dia: h.dia,
    orden: h.orden,
    l: {
      sourceId: `sale:${h.id}`,
      fecha: fechaDe(d.weekStart, h.dia),
      motivo: "no_es_de_catalogo",
      workoutId: null,
      escalera: null,
      titulo: textoDe(h),
      disciplina: h.disciplina,
      sale: true,
    } satisfies LineaDeProyeccion,
  }));
  return [...copias, ...salen].sort((a, b) => a.dia - b.dia || a.orden - b.orden).map((x) => x.l);
}

/** ¿Un hueco fijado (de texto, o enlazado) cuya copia sube? La tabla lo enseña sin la marca «fijado». */
function subeElFijado(n: Pick<HuecoNuevoDeCopia, "fijado" | "motivo" | "motivoDelTexto">): boolean {
  if (!n.fijado) return false;
  return (
    n.motivoDelTexto === "sube_rodaje_largo" ||
    n.motivoDelTexto === "sube_palanca" ||
    n.motivoDelTexto === "racha" ||
    n.motivo === "sube"
  );
}

/* -------------------------------------------------------------------------- */
/* «Progresar» los huecos de TEXTO (decisión del entrenador, 25-oct-2026)      */
/* -------------------------------------------------------------------------- */

/** El peldaño suyo con el que casa un hueco de texto (`enlacesDeLosTextos`). */
export interface EnlaceDeTexto {
  familyId: string;
  /** Posición 1-based en la escalera de su familia × nivel. */
  peldano: number;
  workoutId: number;
  /** Nivel N del peldaño enlazado. */
  nivelRef: number | null;
}

const DISCIPLINAS_DE_TEXTO: ReadonlySet<string> = new Set(["natacion", "ciclismo", "carrera"]);

function disciplinaDeTexto(h: Pick<HuecoDelGrupo, "disciplina">): DisciplineCode | null {
  return DISCIPLINAS_DE_TEXTO.has(h.disciplina) ? (h.disciplina as DisciplineCode) : null;
}

/**
 * ¿El cuerpo `despues` respeta la doctrina frente al texto de ORIGEN del hueco
 * (`respetaLaDoctrina`, en `pasos` desde su base y con su duración: el techo de
 * su tamaño aunque el lector no la mida entera)?
 */
function respetaLaDoctrinaDelHueco(
  h: Pick<HuecoDelGrupo, "disciplina" | "titulo" | "duracionPedidaS">,
  despues: string,
  pasos: number,
): boolean {
  const disciplina = disciplinaDeTexto(h);
  if (!disciplina || !h.titulo) return true;
  return respetaLaDoctrina(partirLibre(h.titulo).cuerpo, despues, disciplina, pasos, PARAMETROS_DEL_TEXTO, h.duracionPedidaS ?? null);
}

/**
 * Lo que puede crecer otra forma sobre su origen a `pasos` de su base: su techo
 * medido compuesto (como `caeEnSuTecho`) y, a cero pasos, lo «igual». Lo usa
 * `formaSostieneElOrigen` con los metros CREÍBLES de un nado (el lector puede
 * leerlo a medias y `caeEnSuTecho` no lo vería). PURA.
 */
function topeDeLaForma(disciplina: DisciplineCode, pasos: number): number {
  const k = Math.max(0, Math.floor(pasos));
  return k === 0 ? 1 + PARAMETROS_DE_TENDENCIA.holguraSinPasos : (1 + techoDe(disciplina, null)) ** k;
}

/**
 * La duración y la distancia de una forma nueva en el hueco `h`: las de lo que
 * ESCRIBE (4-nov-2026; hasta entonces, las que traía de su temporada, y salían
 * «90’ para 4.600 m»). Natación: sus metros (los que mide el lector, o los
 * suyos de TP) al ritmo de nado de la semana (`ritmoDelNado`). Bici y carrera:
 * la del hueco de origen con lo que cambia lo que mide el lector, y la
 * distancia en proporción; si el lector no mide alguna de las dos, las suyas.
 * PURA.
 */
function duracionDeLaForma(
  h: Pick<HuecoDelGrupo, "disciplina" | "titulo" | "duracionPedidaS" | "distanciaPedidaM">,
  forma: Pick<FormaDelRepertorio, "texto" | "duracionS" | "distanciaM">,
  ritmoDeNadoSPorM: number,
): { duracionS: number | null; distanciaM: number | null } {
  const disciplina = disciplinaDeTexto(h);
  const suyas = { duracionS: forma.duracionS ?? h.duracionPedidaS ?? null, distanciaM: forma.distanciaM };
  if (!disciplina || !h.titulo) return suyas;
  if (disciplina === "natacion") {
    // Los metros que escribe: los del lector, que la lee entera (si no, no habría entrado: `formaSostieneElOrigen`).
    const metros = metrosCreibles(forma.texto, null);
    return metros != null && metros > 0 ? { duracionS: Math.round(metros * ritmoDeNadoSPorM), distanciaM: metros } : suyas;
  }
  const antes = medidaDelTexto(partirLibre(h.titulo).cuerpo, disciplina);
  const despues = medidaDelTexto(forma.texto, disciplina);
  const dur = h.duracionPedidaS ?? null;
  if (antes == null || despues == null || dur == null || !(dur > 0)) return suyas;
  const duracionS = Math.round(dur + (despues - antes));
  const distanciaM = h.distanciaPedidaM != null ? Math.round((h.distanciaPedidaM * duracionS) / dur / 10) * 10 : null;
  return { duracionS, distanciaM };
}

/** Las semanas del plan del grupo en la forma de `pasosRelativosDesdeLaBase`. */
function planParaContarPasos(semanas: readonly SemanaDelPlanDelGrupo[]) {
  return semanas.map((s) => ({
    id: s.id,
    week_start: s.weekStart,
    mesocycle_id: s.mesocycleId ?? "",
    deload: s.descarga === true,
    entrada: esSemanaDeEntrada(s.microcycleType),
  }));
}

/**
 * Dónde buscar el peldaño de un hueco de texto: su cuerpo, su disciplina, la
 * zona más alta que declara y los peldaños SUYOS de esa disciplina y zona.
 * `null` = no se busca (no es de texto, es un rodaje, no declara zona…). PURA.
 */
export function candidatosDelTexto(
  h: HuecoDelGrupo,
  index: readonly CatalogBlockRow[],
  discIdPorCodigo: ReadonlyMap<string, number>,
): { cuerpo: string; disciplina: DisciplineCode; zona: string; filas: CatalogBlockRow[] } | null {
  if (!esHuecoDeTexto(h)) return null;
  const disciplina = disciplinaDeTexto(h);
  const discId = disciplina ? discIdPorCodigo.get(disciplina) : undefined;
  if (!disciplina || discId == null) return null;
  const cuerpo = partirLibre(h.titulo!).cuerpo.trim();
  if (!cuerpo || esRodaje(cuerpo, disciplina)) return null;
  const zona = zonaDelTexto(cuerpo, disciplina);
  if (!zona) return null;
  const filas = index.filter(
    (r) =>
      r.disciplineId === discId &&
      r.zoneCode === zona &&
      r.variationIndex != null &&
      r.familyId != null &&
      esDelEntrenador(r.source),
  );
  return filas.length > 0 ? { cuerpo, disciplina, zona, filas } : null;
}

/**
 * Los huecos de texto de la semana origen que ENLAZAN con un peldaño suyo
 * (`enlazarTextoASuPeldano`: la misma firma, en una escalera con más peldaños
 * suyos). Los rodajes no se buscan (su regla es otra, `progresarTexto`).
 * `textos` = la notación de los peldaños candidatos (lo lee quien tiene la BD).
 * PURA.
 */
export function enlacesDeLosTextos(args: {
  huecos: readonly HuecoDelGrupo[];
  index: readonly CatalogBlockRow[];
  textos: ReadonlyMap<number, string>;
  discIdPorCodigo: ReadonlyMap<string, number>;
  nByLevelId: ReadonlyMap<number, number>;
}): Map<string, EnlaceDeTexto> {
  const out = new Map<string, EnlaceDeTexto>();
  for (const h of args.huecos) {
    const busca = candidatosDelTexto(h, args.index, args.discIdPorCodigo);
    if (!busca) continue;
    const candidatos: PeldanoConTexto[] = busca.filas.flatMap((r) => {
      const texto = args.textos.get(r.workoutId);
      if (texto == null || !r.familyId) return [];
      const escalera = escaleraDe(args.index, r.familyId, r.levelId);
      return [
        {
          workoutId: r.workoutId,
          texto,
          source: r.source,
          familyId: r.familyId,
          levelId: r.levelId,
          suyosEnSuEscalera: escalera.filter((x) => esDelEntrenador(x.source)).length,
        },
      ];
    });
    const elegido = enlazarTextoASuPeldano(busca.cuerpo, busca.disciplina, busca.zona, candidatos);
    if (!elegido?.familyId) continue;
    const escalera = escaleraDe(args.index, elegido.familyId, elegido.levelId);
    const i = escalera.findIndex((r) => r.workoutId === elegido.workoutId);
    if (i < 0) continue;
    out.set(h.id, {
      familyId: elegido.familyId,
      peldano: i + 1,
      workoutId: elegido.workoutId,
      nivelRef: args.nByLevelId.get(elegido.levelId) ?? null,
    });
  }
  return out;
}

/**
 * La progresión de los huecos de TEXTO del grupo. Antes que nada, un TEST
 * (`esSesionDeTest`, 4-nov-2026, el juez ciego del caso 1: `800l`, `PMAX`,
 * `4KM Z4` se repetían o progresaban): no se repite ni se progresa; vuelve a la
 * sesión de entrenamiento del mismo día y deporte de la semana anterior a la de
 * origen (`historial`), tal cual; si no la hay, se queda como estaba y lo dice
 * (`test_sin_sesion`). Ni rota a otra forma. Después, SU SERIE
 * (`progresarPorTendencia`): el mismo texto en las semanas anteriores del plan
 * (`historial`, sin las de descarga; emparejado con `serieDeLaSesion` entre
 * TODOS los huecos de texto de cada semana) — meseta o racha deciden y las
 * reglas no se miran. Si su serie no decide: si el hueco ENLAZA con un
 * peldaño suyo (`enlaces`), sube por su escalera con la MISMA política que los
 * demás (`progresion.elegirPeldano`, sobre un hueco con ese peldaño); si no,
 * sube el texto (`progresarTexto`: rodaje largo ~+8 %, la palanca de su
 * deporte, o igual con su motivo). Los pasos, los de `pasosRelativosDesdeLaBase`
 * con las semanas del plan del grupo. PURA.
 */
export function progresionDeTextosDelGrupo(args: {
  semanas: readonly SemanaDelPlanDelGrupo[];
  origen: Pick<SemanaDelPlanDelGrupo, "weekStart">;
  enlaces?: ReadonlyMap<string, EnlaceDeTexto>;
  progresion?: Pick<ReturnType<typeof progresionPorOrdenDelGrupo>, "elegirPeldano" | "referenciaEnPeldano">;
  parametros?: Partial<ParametrosDelTexto>;
  /** Los huecos VIVOS de la semana origen (con los de texto se empareja la serie). Sin ellos, no hay serie. */
  huecosDelOrigen?: readonly HuecoDelGrupo[];
  /** Los huecos VIVOS de las semanas ANTERIORES del plan, por id de semana (`semanasAnteriores`). */
  historial?: ReadonlyMap<string, readonly HuecoDelGrupo[]>;
}): ProgresarTextoDelHueco {
  const plan = planParaContarPasos(args.semanas);
  const series = seriesDeLosTextos(args);
  // La semana de entrenamiento justo antes de la de origen (sin descargas): de ella sale lo que sustituye a un test.
  const anterior = semanasAnteriores(args.semanas, args.origen, 1)[0];
  const deLaAnterior = anterior ? (args.historial?.get(anterior.id) ?? []).filter((x) => !x.borrado) : [];
  const sesionDeAntesDelTest = (h: HuecoDelGrupo): HuecoDelGrupo | null =>
    [...deLaAnterior]
      .sort((a, b) => a.orden - b.orden || a.id.localeCompare(b.id))
      .find((x) => x.dia === h.dia && x.disciplina === h.disciplina && esHuecoDeTexto(x) && !esSesionDeTest(x.titulo)) ?? null;
  return (h, destino) => {
    if (!esHuecoDeTexto(h)) return null;
    const disciplina = disciplinaDeTexto(h);
    if (!disciplina) return null;
    const pasos = pasosRelativosDesdeLaBase(plan, args.origen.weekStart, destino.weekStart);
    const libre = partirLibre(h.titulo!);
    const impacto = esSemanaDeImpacto(destino.microcycleType);
    // ── UN TEST no se repite ni se progresa: vuelve a su sesión de entrenamiento de antes ──
    if (esSesionDeTest(h.titulo)) {
      const antes = sesionDeAntesDelTest(h);
      return antes
        ? {
            tipo: "texto",
            titulo: antes.titulo!,
            duracionPedidaS: antes.duracionPedidaS ?? null,
            distanciaPedidaM: antes.distanciaPedidaM ?? null,
            motivo: "test",
            cambia: antes.titulo !== h.titulo,
          }
        : { tipo: "texto", titulo: h.titulo!, duracionPedidaS: h.duracionPedidaS ?? null, distanciaPedidaM: h.distanciaPedidaM ?? null, motivo: "test_sin_sesion", cambia: false };
    }
    // ── SU SERIE, antes que las reglas ── (en IMPACTO, su meseta no frena la calidad)
    const serie = series.get(h.id);
    if (serie) {
      const t = progresarPorTendencia({
        serie,
        disciplina,
        pasos,
        descarga: destino.descarga === true,
        duracionS: h.duracionPedidaS ?? null,
        distanciaM: h.distanciaPedidaM ?? null,
      });
      if (t && !(impacto && t.motivo === "meseta" && esCalidad(libre.cuerpo, disciplina, { ...PARAMETROS_DEL_TEXTO, ...(args.parametros ?? {}) }))) {
        return {
          tipo: "texto",
          titulo: t.cambia ? libre.volver(t.texto) : h.titulo!,
          duracionPedidaS: t.duracionS,
          distanciaPedidaM: t.distanciaM,
          motivo: t.motivo,
          cambia: t.cambia,
        };
      }
    }
    const enlace = args.enlaces?.get(h.id);
    if (enlace && args.progresion) {
      const conPeldano: HuecoDelGrupo = { ...h, id: `${h.id}#texto`, ...enlace, fijado: false };
      const r = args.progresion.elegirPeldano(conPeldano, destino);
      const peldano = typeof r === "number" ? r : r.peldano;
      const ref = Number.isInteger(peldano) && peldano >= 1 ? args.progresion.referenciaEnPeldano(conPeldano, peldano) : null;
      if (ref != null) {
        return {
          tipo: "enlazado",
          familyId: enlace.familyId,
          peldano,
          workoutId: ref,
          nivelRef: enlace.nivelRef,
          motivo: typeof r === "number" ? "sube" : r.motivo,
          // En el mismo peldaño su texto no cambia de valor: no cambia de escritura.
          cambia: ref !== enlace.workoutId,
        };
      }
    }
    const r = progresarTexto({
      texto: libre.cuerpo,
      disciplina,
      pasos,
      descarga: destino.descarga === true,
      fase: destino.fase ?? "base",
      impacto,
      duracionS: h.duracionPedidaS ?? null,
      distanciaM: h.distanciaPedidaM ?? null,
      parametros: args.parametros,
    });
    return {
      tipo: "texto",
      titulo: r.cambia ? libre.volver(r.texto) : h.titulo!,
      duracionPedidaS: r.duracionS,
      distanciaPedidaM: r.distanciaM,
      motivo: r.motivo,
      cambia: r.cambia,
    };
  };
}

/**
 * Las semanas ANTERIORES a `origen` cuyos huecos lee su serie: hasta `cuantas`,
 * de la más reciente hacia atrás, saltando las de descarga (su paso de carga no
 * se mide contra una descarga). PURA.
 */
export function semanasAnteriores<S extends SemanaDelPlanDelGrupo>(
  semanas: readonly S[],
  origen: Pick<SemanaDelPlanDelGrupo, "weekStart">,
  cuantas = 3,
): S[] {
  return [...semanas]
    .filter((s) => s.weekStart < origen.weekStart && s.descarga !== true)
    .sort((a, b) => b.weekStart.localeCompare(a.weekStart))
    .slice(0, cuantas);
}

/** Un hueco de texto como sesión de su serie (su cuerpo, sin la cabecera del Libre). */
function sesionDeTexto(h: HuecoDelGrupo): SesionDeTexto | null {
  if (!esHuecoDeTexto(h) || !disciplinaDeTexto(h)) return null;
  const cuerpo = partirLibre(h.titulo!).cuerpo.trim();
  return cuerpo ? { id: h.id, disciplina: h.disciplina, dia: h.dia, texto: cuerpo } : null;
}

/** La serie de cada hueco de texto del origen (id → sus cuerpos, del más antiguo al suyo). PURA. */
export function seriesDeLosTextos(args: {
  semanas: readonly SemanaDelPlanDelGrupo[];
  origen: Pick<SemanaDelPlanDelGrupo, "weekStart">;
  huecosDelOrigen?: readonly HuecoDelGrupo[];
  historial?: ReadonlyMap<string, readonly HuecoDelGrupo[]>;
}): Map<string, string[]> {
  const out = new Map<string, string[]>();
  if (!args.huecosDelOrigen || !args.historial) return out;
  const deLaSemana = (hs: readonly HuecoDelGrupo[]) =>
    hs.filter((h) => !h.borrado).flatMap((h) => sesionDeTexto(h) ?? []);
  const semanas: SesionDeTexto[][] = [deLaSemana(args.huecosDelOrigen)];
  for (const s of semanasAnteriores(args.semanas, args.origen)) semanas.push(deLaSemana(args.historial.get(s.id) ?? []));
  for (const s of semanas[0]!) {
    const serie = serieDeLaSesion(s.id, semanas);
    if (serie.length >= 2) out.set(s.id, serie);
  }
  return out;
}

/**
 * Un hueco nuevo como fila de `group_plan_slots`. `carrera_id` y
 * `duracion_pedida_s` (y la distancia, el marco y el `tipo_sesion`) solo van si los lleva (las columnas son de sus
 * migraciones: sin ellas, un hueco de todo el grupo y sin duración se sigue
 * copiando; y sin la de la duración, el hueco leído no la trae). PURA.
 */
export function filaDeHuecoNuevo(planId: string, h: HuecoNuevoDeCopia): Record<string, unknown> {
  return {
    periodization_id: planId,
    microcycle_id: h.microcycleId,
    day_of_week: h.dia,
    orden: h.orden,
    scheduled_time: h.hora,
    discipline: h.disciplina,
    zone: h.zona,
    family_id: h.familyId,
    peldano: h.peldano,
    workout_id: h.workoutId,
    nivel_ref: h.nivelRef,
    titulo: h.titulo,
    fijado: h.fijado,
    notas: h.notas,
    ...(h.carreraId ? { carrera_id: h.carreraId } : {}),
    ...(h.duracionPedidaS != null ? { duracion_pedida_s: h.duracionPedidaS } : {}),
    ...(h.distanciaPedidaM != null ? { distancia_pedida_m: h.distanciaPedidaM } : {}),
    // Solo si lo lleva: leído de un hueco, la columna existe.
    ...(h.marcoEditado != null ? { marco_editado: h.marcoEditado } : {}),
    // Solo si lo lleva: leído de un hueco, la columna existe (`leerHuecosDelGrupo`
    // no la pide si falta, y entonces el hueco llega sin tipo).
    ...(h.tipoSesion != null ? { tipo_sesion: h.tipoSesion } : {}),
    // Lo de cada nivel, igual (sin su migración el hueco leído no lo trae).
    ...(h.ajustesPorNivel != null ? { ajustes_por_nivel: h.ajustesPorNivel } : {}),
  };
}
