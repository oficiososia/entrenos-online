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
 * · BLOQUE NUEVO → PUNTO MEDIO (su decisión del 7-nov-2026): esa primera
 *   semana, SOLO si la de justo antes es de descarga, va entre la BASE del bloque anterior y su IMPACTO
 *   (`bloqueAnteriorDe`, duplicate-week.ts; `fraccionDelBloqueNuevo`): cada
 *   texto cuya serie llega a esa base, a su punto medio número a número
 *   (`progresarPorTendencia`, «punto medio»; la red de arriba no lo mide: sus
 *   números quedan entre dos textos suyos), y las horas de la semana a su punto
 *   medio (`volumenDeLaSemana`, `bloqueNuevo`: baja los rodajes que no se
 *   movieron, sin quitar sesiones; no sube). Sin esa base, como antes.
 *   RONDA 4 (7-nov-2026, los tres jueces ciegos del AJUSTE: «tras descarga» 4,3):
 *   BICI Y CARRERA VUELVEN A LA ESTRUCTURA DE SU BLOQUE (`disciplinasDelBloque`,
 *   `estructuraDelBloque`): cada sesión de bici y carrera de su IMPACTO entra en su
 *   día a su punto medio, la lleve la N (la misma sesión, la de su día o, si no, la
 *   que queda de su deporte) o no (`bloque:<hueco>`, `nueva`); la de la N sin sesión
 *   en el bloque cuyo día ocupa una del bloque le deja su sitio (`fueraPorVolumen`,
 *   «Poner» la devuelve). Sin cadena en el bloque, la de su día en la semana del
 *   MEDIO del bloque (`delMedio`). El nado sigue desde la descarga. Y el volumen
 *   nunca sube una sesión por encima de su sesión del impacto.
 * · Un NADO idéntico sus últimas semanas (`nadoCopiado`, ronda 4) rota a otra
 *   forma de su repertorio a sus mismos metros aunque su serie lo deje en meseta;
 *   un TEST sin sesión de antes no entra (ronda 4, fuera con «Poner»).
 * · UN TEXTO QUE NO CAMBIA DE VALOR NO CAMBIA DE ESCRITURA (4-nov-2026): si
 *   un texto enlaza con un peldaño suyo y su escalera lo deja en el mismo
 *   peldaño, se copia su texto, no la notación de la biblioteca («4KM Z4» no
 *   pasa a «4000Z4»).
 *
 * Lo prueba `duplicar-huecos.test.ts` (y la escritura, contra un Postgres en
 * memoria, `duplicar-huecos-escritura.test.ts`).
 */

import { bloqueAnteriorDe, pasosRelativosDesdeLaBase } from "@/lib/periodization/duplicate-week";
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
  cambiarRodaje,
  esCalidad,
  esSerieSinZona,
  limpiarRodaje,
  SUBIDA_DEL_RODAJE_LARGO,
  unaRepeticionMasDelNado,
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
  medidaPorPartes,
  PARAMETROS_DE_TENDENCIA,
  emparejarSemanas,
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
  nadoCopiado,
  formaSostieneElOrigen,
  formasNuevas,
  metrosCreibles,
  moldeDelTexto,
  PARAMETROS_DE_FORMA,
  type FormaDelRepertorio,
} from "./forma-nueva";
import {
  DISCIPLINAS_DEL_VOLUMEN,
  hermanaDe,
  ritmoDelNado,
  sesionDelVolumen,
  volumenDeLaSemana,
  type FrecuenciaHabitual,
  type HorasDelBloqueAnterior,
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
      /** Otro día: el de su sesión del bloque (tras una descarga, bici y carrera vuelven a los días de su impacto). */
      dia?: number;
      /** La sesión del bloque cuyo texto toma (otra que la de recuperar): de ella, su zona, su tipo, sus notas, su orden y su hora. */
      envoltorio?: HuecoDelGrupo;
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

/**
 * EL ENCHUFE de la progresión de un texto: `null` = no se toca. Quien lo
 * monta con la historia del plan (`progresionDeTextosDelGrupo`) dice también
 * qué semanas del bloque anterior mira un bloque nuevo (`bloqueAnterior`: sus
 * huecos de la BASE y del IMPACTO), y con ellas el volumen pone las horas de
 * esa semana al punto medio (7-nov-2026).
 */
export type ProgresarTextoDelHueco = ((hueco: HuecoDelGrupo, semanaDestino: SemanaDestino) => CambioDeTexto | null) & {
  bloqueAnterior?: (semanaDestino: SemanaDestino) => HuecosDelBloqueAnterior | null;
  /** Tras una descarga: las sesiones del bloque que entran y las de la N que les dejan su sitio (bici y carrera). */
  estructuraDelBloque?: (semanaDestino: SemanaDestino) => EstructuraDelBloque | null;
};

/** Los huecos de la base y del impacto del bloque anterior a un bloque nuevo (`bloqueAnteriorDe`). */
export interface HuecosDelBloqueAnterior {
  base: readonly HuecoDelGrupo[];
  impacto: readonly HuecoDelGrupo[];
  /** Por hueco de la N, su sesión en el impacto (`sesionesEnElBloqueAnterior`): contra ella mide el volumen su techo. */
  referencias?: ReadonlyMap<string, HuecoDelGrupo>;
}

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
  /**
   * La propuesta la deja fuera: el volumen (una descarga quita una suave) o, tras una descarga, la estructura
   * del bloque (la de recuperar deja su sitio a la de su bloque, `porQue: "punto medio"`). Entra solo con «Poner».
   */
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
export type PorQueDelTexto = "meseta" | "racha" | "punto medio" | "regla" | "volumen" | "forma" | "ia";

/** La palabra de la vista previa para lo que decidió «Progresar» con un hueco de texto. PURA. */
export function porQueDelCambio(c: CambioDeTexto): PorQueDelTexto {
  if (c.tipo !== "texto") return "regla";
  if (c.motivo === "punto_medio") return "punto medio";
  return c.motivo === "meseta" || c.motivo === "racha" ? c.motivo : "regla";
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
    // Tras una descarga, la estructura del bloque (bici y carrera): lo que entra de su impacto y lo de la N que le deja su sitio.
    const estructura = args.progresarTexto && pasosDesdeLaBase === 0 ? (args.progresarTexto.estructuraDelBloque?.(destino) ?? null) : null;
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
      let dia = h.dia;
      // Lo que va alrededor del texto (zona, tipo, notas, orden, hora): el suyo, o el de la sesión del bloque que toma.
      let envoltorio: HuecoDelGrupo = h;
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
          // El día de su sesión del bloque, si no ha pasado ni lo ocupa un hueco de su deporte que se queda por sus cambios
          // individuales (ronda 4b: si no, dos carreras el viernes en silencio).
          if (
            c.dia !== undefined &&
            fechaDe(semana.weekStart, c.dia) >= args.hoy &&
            !conservados.some((x) => x.dia === c.dia && x.disciplina === h.disciplina)
          ) {
            dia = c.dia;
          }
          if (c.envoltorio && c.cambia) envoltorio = c.envoltorio;
          // Lo que viene del bloque se escribe limpio (nunca los segundos de un registro).
          if (c.motivo === "punto_medio" && (c.cambia || c.dia !== undefined)) {
            const l = escritoLimpio({ titulo, duracionPedidaS, distanciaPedidaM, disciplina: h.disciplina });
            titulo = l.titulo;
            duracionPedidaS = l.duracionPedidaS;
            distanciaPedidaM = l.distanciaPedidaM;
          }
        }
      }
      // ── OTRA FORMA ── (una serie que repite forma: la de su repertorio por defecto)
      // SU SERIE MANDA SOBRE «VARÍA» (doctrina #7 sobre #12, 3-nov-2026): si su serie decidió
      // (MESETA o RACHA, `progresarPorTendencia`), la sesión sigue su serie y no rota. Rota solo lo
      // que su serie no lee (un salto suelto, sin serie). Y una copia que no entra (`choca`) no
      // gasta una forma de la semana.
      // Y un TEST no rota: vuelve a su sesión de antes (`progresionDeTextosDelGrupo`), o se queda.
      // Un NADO idéntico sus últimas semanas (`nadoCopiado`, ronda 4) rota aunque su serie lo deje en meseta (doctrina #12:
      // él varía sus nados); no la calidad de un IMPACTO, que sube, ni lo que sube por su racha.
      const serieDelHueco = args.formas?.series.get(h.id);
      const nadoQueRota =
        h.disciplina === "natacion" &&
        motivoDelTexto === "meseta" &&
        titulo === h.titulo &&
        serieDelHueco != null &&
        nadoCopiado(serieDelHueco) &&
        !(esSemanaDeImpacto(destino.microcycleType) && esCalidad(partirLibre(h.titulo!).cuerpo, "natacion"));
      const decideSuSerie =
        (motivoDelTexto === "meseta" && !nadoQueRota) ||
        motivoDelTexto === "racha" ||
        motivoDelTexto === "punto_medio" ||
        motivoDelTexto === "test" ||
        motivoDelTexto === "test_sin_sesion" ||
        quietoEnSuPeldano;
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
                  // El nado que rota por copiado, a sus mismos metros («igual»): rota, no sube.
                  tope: disciplinaDeTexto(h) === "natacion" ? topeDeLaForma("natacion", nadoQueRota ? 0 : pasosDesdeLaBase) : undefined,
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
      // Un nado idéntico sus últimas semanas que no encuentra otra forma no se copia una vez más: una repetición en su serie
      // (ronda 4d, los jueces: C10 `3x200`→`4x200 tubo`, C13 `3x300`→`4x300`), si cabe en su techo; solo su serie
      // principal, nunca un calentamiento, técnica ni PROG.
      if (nadoQueRota && porQue !== "forma" && titulo === h.titulo && !choca) {
        const libre = partirLibre(h.titulo!);
        // Su serie PRINCIPAL (no la búsqueda amplia: subía calentamientos Z1, `8x100`→`9x100`, en C15, C17, C18, C24).
        const r = unaRepeticionMasDelNado({ texto: libre.cuerpo, duracionS: duracionPedidaS, distanciaM: distanciaPedidaM });
        if (r && respetaLaDoctrinaDelHueco(h, r.texto, Math.max(1, pasosDesdeLaBase))) {
          titulo = libre.volver(r.texto);
          duracionPedidaS = r.duracionS;
          distanciaPedidaM = r.distanciaM;
          motivoDelTexto = "sube_palanca";
          porQue = "regla";
          progresados += 1;
        }
      }
      // ── LA DOCTRINA, SOBRE LO COMPUESTO ── (su serie + la palanca + otra forma, contra el origen):
      // cada etapa ya la mira; esto es la red, por si una se la salta. Se queda como el origen.
      // (Un TEST que vuelve a su sesión de antes no se mide contra el test: es otra sesión, la suya. Ni el
      // PUNTO MEDIO de un bloque nuevo: sus números quedan entre los de dos textos suyos del mismo molde, su
      // base y su impacto, y su origen puede ser la descarga.)
      if (
        esHuecoDeTexto(h) &&
        titulo &&
        titulo !== h.titulo &&
        workoutId == null &&
        motivoDelTexto !== "test" &&
        motivoDelTexto !== "test_sin_sesion" &&
        motivoDelTexto !== "punto_medio" &&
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
        dia,
        orden: envoltorio.orden,
        hora: envoltorio.hora,
        disciplina: h.disciplina,
        zona: envoltorio.zona,
        familyId,
        peldano,
        workoutId,
        nivelRef,
        titulo,
        fijado: h.fijado,
        notas: envoltorio.notas,
        carreraId: h.carreraId ?? null,
        duracionPedidaS,
        distanciaPedidaM,
        marcoEditado: envoltorio.marcoEditado ?? null,
        tipoSesion: envoltorio.tipoSesion ?? null,
        motivo,
        motivoDelTexto,
        porQue,
        ajustesPorNivel: h.ajustesPorNivel ?? null,
        ...(alternativas ? { alternativas } : {}),
        ...(choca ? { fueraPor: "cambios_individuales" as const } : {}),
        // Tras una descarga, la de recuperar deja su sitio a la de su bloque (entra con «Poner»).
        ...(!choca && estructura?.ceden.has(h.id) ? { fueraPorVolumen: true, porQue: "punto medio" as const } : {}),
        // Un TEST sin sesión de antes a la que volver no se repite: el rodaje de su semana en su sitio o, sin él, no entra
        // (ronda 4, el C1), y «Poner» lo devuelve.
        ...(!choca && motivoDelTexto === "test_sin_sesion" && titulo === h.titulo ? { fueraPorVolumen: true, porQue: "regla" as const } : {}),
      };
      // La que no entra no cuenta como progresada.
      if (choca || copia.fueraPorVolumen) progresados = progresadosAntes;
      entradas.push({ copia, h });
    }
    // ── LA ESTRUCTURA DEL BLOQUE ── (tras una descarga: las de bici y carrera de su impacto que la N no tenía)
    for (const { hueco: x, cambio: crudo } of estructura?.nuevas ?? []) {
      if (fechaDe(semana.weekStart, x.dia) < args.hoy) continue;
      const cambio = escritoLimpio({ ...crudo, disciplina: x.disciplina });
      // Su día y su disciplina los ocupa un hueco que se queda por sus cambios individuales: no entra.
      const j = libres.findIndex((c) => c.dia === x.dia && c.disciplina === x.disciplina);
      if (j >= 0) libres.splice(j, 1);
      entradas.push({
        copia: {
          origenId: `${PREFIJO_DEL_BLOQUE}${x.id}`,
          microcycleId: semana.id,
          dia: x.dia,
          orden: x.orden,
          hora: x.hora,
          disciplina: x.disciplina,
          zona: x.zona,
          familyId: null,
          peldano: null,
          workoutId: null,
          nivelRef: null,
          titulo: cambio.titulo,
          fijado: x.fijado,
          notas: x.notas,
          carreraId: x.carreraId ?? null,
          duracionPedidaS: cambio.duracionPedidaS,
          distanciaPedidaM: cambio.distanciaPedidaM,
          marcoEditado: x.marcoEditado ?? null,
          tipoSesion: x.tipoSesion ?? null,
          motivo: null,
          motivoDelTexto: "punto_medio",
          porQue: "punto medio",
          ajustesPorNivel: x.ajustesPorNivel ?? null,
          nueva: true,
          ...(j >= 0 ? { fueraPor: "cambios_individuales" as const } : {}),
        },
        h: x,
      });
      if (j < 0) progresados += 1;
    }

    // ── EL VOLUMEN DE LA SEMANA ── (propone; él decide abajo)
    let volumen: VolumenDeLaSemana | null = null;
    const horasDestino = args.volumen?.horasPorSemana.get(semana.id);
    if (args.volumen && horasDestino) {
      const duracionDe = args.volumen.duracionDe;
      const diasLibres = [1, 2, 3, 4, 5, 6, 7].filter((d) => fechaDe(semana.weekStart, d) >= args.hoy);
      const bloqueAnterior = pasosDesdeLaBase === 0 ? (args.progresarTexto?.bloqueAnterior?.(destino) ?? null) : null;
      const v = volumenDeLaSemana({
        copias: entradas.filter((e) => !e.copia.fueraPor && !e.copia.fueraPorVolumen).map((e) => sesionDelVolumen({ ...e.copia, id: e.copia.origenId }, duracionDe)),
        // Lo que se queda con sus cambios individuales también está en la semana: cuenta, y no se toca.
        fijas: conservados.filter((c) => fechaDe(semana.weekStart, c.dia) >= args.hoy).map((c) => sesionDelVolumen(c, duracionDe)),
        origen: origen.map((h) => sesionDelVolumen(h, duracionDe)),
        horasOrigen: args.volumen.horasOrigen,
        horasDestino,
        diasLibres,
        frecuencia: args.volumen.frecuencia ?? null,
        descarga: destino.descarga === true,
        sinSubir: pasosDesdeLaBase === 0,
        bloqueNuevo: bloqueAnterior ? horasDelBloqueAnterior(bloqueAnterior, duracionDe) : null,
        referencias: bloqueAnterior?.referencias
          ? new Map([...bloqueAnterior.referencias].map(([id, h]) => [id, sesionDelVolumen(h, duracionDe)] as const))
          : undefined,
        prescindibles: new Set((estructura?.nuevas ?? []).filter((n) => n.pico).map((n) => `${PREFIJO_DEL_BLOQUE}${n.hueco.id}`)),
        impacto: esSemanaDeImpacto(destino.microcycleType),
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
                  // Una sesión nueva se escribe limpia: el rodaje de su hermana sin los segundos de su registro.
                  ...escritoLimpio(deLaHermana),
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

/**
 * Lo que duraron (s, resistencia) la base y el impacto del bloque anterior
 * (`ProgresarTextoDelHueco.bloqueAnterior`), contadas como cuenta el volumen
 * (`sesionDelVolumen`, con la duración de los de la biblioteca). null si no se
 * saben las dos. PURA.
 */
function horasDelBloqueAnterior(
  b: HuecosDelBloqueAnterior | null,
  duracionDe?: (workoutId: number) => number | null,
): HorasDelBloqueAnterior | null {
  if (!b) return null;
  const s = (hs: readonly HuecoDelGrupo[], d?: string) =>
    hs.reduce((n, h) => {
      const x = sesionDelVolumen(h, duracionDe);
      return n + ((d ? x.disciplina === d : (DISCIPLINAS_DEL_VOLUMEN as readonly string[]).includes(x.disciplina)) ? (x.duracionS ?? 0) : 0);
    }, 0);
  const baseS = s(b.base);
  const impactoS = s(b.impacto);
  if (!(baseS > 0 && impactoS > 0)) return null;
  const porDisciplina = Object.fromEntries(DISCIPLINAS_DEL_VOLUMEN.map((d) => [d, { baseS: s(b.base, d), impactoS: s(b.impacto, d) }] as const));
  return { baseS, impactoS, porDisciplina };
}

/** Las semanas del plan del grupo en la forma de `pasosRelativosDesdeLaBase`. */
function planParaContarPasos(semanas: readonly SemanaDelPlanDelGrupo[]) {
  return semanas.map((s) => ({
    id: s.id,
    week_start: s.weekStart,
    mesocycle_id: s.mesocycleId ?? "",
    deload: s.descarga === true,
    entrada: esSemanaDeEntrada(s.microcycleType),
    impacto: esSemanaDeImpacto(s.microcycleType),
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
 * origen (`historial`), tal cual; si no la hay, lo dice (`test_sin_sesion`) y
 * no entra (ronda 4: queda fuera, con «Poner» para devolverlo). Ni rota a otra forma. Después, SU SERIE
 * (`progresarPorTendencia`): el mismo texto en las semanas anteriores del plan
 * (`historial`, sin las de descarga; emparejado con `serieDeLaSesion` entre
 * TODOS los huecos de texto de cada semana) — meseta o racha deciden y las
 * reglas no se miran; en la primera semana de un BLOQUE NUEVO (cero pasos),
 * si su serie llega a la base del bloque anterior (`bloqueAnteriorDe`), va al
 * PUNTO MEDIO entre su base y su impacto (7-nov-2026). Si su serie no decide: si el hueco ENLAZA con un
 * peldaño suyo (`enlaces`), sube por su escalera con la MISMA política que los
 * demás (`progresion.elegirPeldano`, sobre un hueco con ese peldaño); si no,
 * sube el texto (`progresarTexto`: rodaje largo ~+8 %, la palanca de su
 * deporte, o igual con su motivo). Los pasos, los de `pasosRelativosDesdeLaBase`
 * con las semanas del plan del grupo. Y dice (`bloqueAnterior`) los huecos de
 * esa base y ese impacto, para las horas del bloque nuevo. PURA.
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
  const huecosDe = (weekStart: string): readonly HuecoDelGrupo[] | null => {
    if (weekStart === args.origen.weekStart) return args.huecosDelOrigen ?? null;
    const s = args.semanas.find((x) => x.weekStart === weekStart);
    const hs = s ? args.historial?.get(s.id) : undefined;
    return hs ? hs.filter((x) => !x.borrado) : null;
  };
  // BLOQUE NUEVO tras una descarga (7-nov-2026): la base y el impacto del bloque anterior, si el destino está a cero pasos.
  const bloqueAnterior = (destino: SemanaDestino) =>
    destino.weekStart > args.origen.weekStart && destino.descarga !== true && pasosRelativosDesdeLaBase(plan, args.origen.weekStart, destino.weekStart) === 0
      ? bloqueAnteriorDe(plan, destino.weekStart)
      : null;
  // Y la sesión de cada hueco de la N en ese bloque (en su impacto y su base), una vez por bloque.
  const enElBloque = new Map<string, Map<string, SesionEnElBloqueAnterior>>();
  const sesionesDelBloque = (ba: { base: string; impacto: string }) => {
    const clave = `${ba.base}|${ba.impacto}`;
    let m = enElBloque.get(clave);
    if (!m) {
      m = sesionesEnElBloqueAnterior({ semanas: args.semanas, origen: args.origen, huecosDe, base: ba.base, impacto: ba.impacto });
      enElBloque.set(clave, m);
    }
    return m;
  };
  // La semana de entrenamiento justo antes de la de origen (sin descargas): de ella sale lo que sustituye a un test.
  const anterior = semanasAnteriores(args.semanas, args.origen, 1)[0];
  const deLaAnterior = anterior ? (args.historial?.get(anterior.id) ?? []).filter((x) => !x.borrado) : [];
  const sesionDeAntesDelTest = (h: HuecoDelGrupo): HuecoDelGrupo | null =>
    [...deLaAnterior]
      .sort((a, b) => a.orden - b.orden || a.id.localeCompare(b.id))
      .find((x) => x.dia === h.dia && x.disciplina === h.disciplina && esHuecoDeTexto(x) && !esSesionDeTest(x.titulo)) ?? null;
  // Un TEST sin sesión de antes en bici o carrera: el RODAJE de su semana (`hermanaDe`) a lo que duraba el test, en su grano
  // (ronda 4b, el C1 que perdió con los dos jueces: quitar el PMAX dejaba la bici corta). Si no hay rodaje, fuera.
  const rodajeEnLugarDelTest = (h: HuecoDelGrupo): Extract<CambioDeTexto, { tipo: "texto" }> | null => {
    const d = disciplinaDeTexto(h);
    if (!d || d === "natacion" || !(h.duracionPedidaS! > 0)) return null;
    const hermana = hermanaDe((args.huecosDelOrigen ?? []).filter((x) => !x.borrado && x.id !== h.id).map((x) => sesionDelVolumen(x)), h.disciplina);
    if (!hermana?.titulo || hermana.duracionS == null) return null;
    const grano = SUBIDA_DEL_RODAJE_LARGO.granoS[d];
    const libre = partirLibre(hermana.titulo);
    const deltaS = Math.round((h.duracionPedidaS! - hermana.duracionS) / grano) * grano;
    const c = deltaS === 0 ? { texto: libre.cuerpo, duracionS: hermana.duracionS, distanciaM: hermana.distanciaM } : cambiarRodaje({ texto: libre.cuerpo, disciplina: d, deltaS, duracionS: hermana.duracionS, distanciaM: hermana.distanciaM });
    if (!c) return null;
    return { tipo: "texto", titulo: libre.volver(c.texto), duracionPedidaS: c.duracionS, distanciaPedidaM: c.distanciaM, motivo: "test_sin_sesion", cambia: true };
  };
  const progresar: ProgresarTextoDelHueco = (h, destino) => {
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
        : (rodajeEnLugarDelTest(h) ?? { tipo: "texto", titulo: h.titulo!, duracionPedidaS: h.duracionPedidaS ?? null, distanciaPedidaM: h.distanciaPedidaM ?? null, motivo: "test_sin_sesion", cambia: false });
    }
    // ── BLOQUE NUEVO TRAS UNA DESCARGA: al punto medio de SU sesión del bloque anterior (no de la N recortada) ──
    // Bici y carrera vuelven a la ESTRUCTURA del bloque (`disciplinasDelBloque`, ronda 4): la sesión del impacto que le
    // toca (la misma, o la de su día y deporte), a su punto medio y en SU día. El nado, solo si es la misma sesión.
    const ba = bloqueAnterior(destino);
    const suya = ba ? sesionesDelBloque(ba).get(h.id) : undefined;
    const delBloque = esDeLaEstructuraDelBloque(disciplina);
    // Bici y carrera sin su base en el bloque: su sesión del medio del bloque, tal cual (su punto medio en otra forma),
    // con su envoltorio (su zona, su tipo, sus notas, su hora: ronda 4b).
    if (suya && delBloque && suya.delMedio && !suya.porMolde && suya.base == null && suya.serie.length <= 1) {
      const m = suya.delMedio;
      return {
        tipo: "texto",
        titulo: m.titulo!,
        duracionPedidaS: m.duracionPedidaS ?? null,
        distanciaPedidaM: m.distanciaPedidaM ?? null,
        motivo: "punto_medio",
        cambia: m.titulo !== h.titulo,
        envoltorio: m,
        ...(suya.impacto.dia !== h.dia ? { dia: suya.impacto.dia } : {}),
      };
    }
    // Sin su base: lo más atrás que llega su cadena en el bloque (la ronda 4: el `2x5' Z4` de su `2x7'`; sin cadena, la del
    // impacto, que ocupa el sitio de la de recuperar).
    const base = suya ? (suya.base ?? (delBloque ? (suya.serie[0] ?? null) : null)) : null;
    if (suya && base != null && (suya.porMolde || delBloque)) {
      const t = progresarPorTendencia({
        serie: suya.serie,
        disciplina,
        pasos,
        descarga: false,
        duracionS: suya.impacto.duracionPedidaS ?? null,
        distanciaM: suya.impacto.distanciaPedidaM ?? null,
        bloqueNuevo: {
          base,
          impacto: suya.serie[suya.serie.length - 1]!,
          desde: libre.cuerpo,
          siempre: delBloque,
          rodaje: esRodajeDeUnaPieza(partirLibre(suya.impacto.titulo!).cuerpo, disciplina),
        },
      });
      // Desde la DESCARGA, el punto medio sube lo que ella recortó; una sesión suya que ya mide más (no la recortó: la
      // cambió) no se baja a él, se queda (en el banco: su `120'Z1` emparejado con el `75'Z1` del impacto). Solo si es la
      // MISMA sesión: la de su día en el bloque es otra, y su sitio es de la del bloque.
      const seQuedaLaSuya =
        t != null && suya.porMolde && ba!.impacto !== args.origen.weekStart && midePorEncima(libre.cuerpo, h.duracionPedidaS ?? null, t.texto, t.duracionS, disciplina);
      // Su día, el de su sesión del bloque (bici y carrera: «las sesiones y los días de su impacto»), también si se queda la suya:
      // si no, su pareja no entra y quedan dos el mismo día y otro vacío (ronda 4b, el C29).
      const suDia = delBloque && suya.impacto.dia !== h.dia ? { dia: suya.impacto.dia } : {};
      if (t && seQuedaLaSuya && delBloque && suDia.dia !== undefined) {
        return { tipo: "texto", titulo: h.titulo!, duracionPedidaS: h.duracionPedidaS ?? null, distanciaPedidaM: h.distanciaPedidaM ?? null, motivo: "punto_medio", cambia: false, ...suDia };
      }
      if (t && !seQuedaLaSuya) {
        // La del bloque que ocupa el sitio de la de recuperar (otra sesión, no la misma) lleva su envoltorio y su cabecera.
        const otra = delBloque && !suya.porMolde;
        return {
          tipo: "texto",
          titulo: t.cambia ? (otra ? partirLibre(suya.impacto.titulo!) : libre).volver(t.texto) : h.titulo!,
          duracionPedidaS: t.cambia ? t.duracionS : (h.duracionPedidaS ?? null),
          distanciaPedidaM: t.cambia ? t.distanciaM : (h.distanciaPedidaM ?? null),
          motivo: t.motivo,
          cambia: t.cambia,
          ...(otra && t.cambia ? { envoltorio: suya.impacto } : {}),
          ...suDia,
        };
      }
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
      // La zona que dice su cabecera de TP (`Natación · Z6`): la de su serie de calidad sin zona escrita (ronda 4d).
      zonaDeLaSesion: /(?<![A-Za-z])Z(\d)(?!\d)/.exec(libre.cabecera ?? "")?.[0] ?? null,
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
  // ── LA ESTRUCTURA DEL BLOQUE tras una descarga (ronda 4): lo de bici y carrera de su impacto que no tiene sesión en la
  // N entra (a su punto medio, en su día), y lo de la N de bici y carrera sin sesión en el bloque deja su sitio a la
  // del bloque de su día (si la hay; si no, se queda).
  const estructuraDelBloque = (destino: SemanaDestino): EstructuraDelBloque | null => {
    const ba = bloqueAnterior(destino);
    if (!ba) return null;
    const delImpacto = (huecosDe(ba.impacto) ?? []).filter((x) => {
      const d = esHuecoDeTexto(x) ? disciplinaDeTexto(x) : null;
      return d != null && esDeLaEstructuraDelBloque(d) && !esSesionDeTest(x.titulo) && seLeeDelBloque(partirLibre(x.titulo!).cuerpo, d);
    });
    if (delImpacto.length === 0) return null;
    const pareadas = sesionesDelBloque(ba);
    const conPareja = new Set([...pareadas.values()].map((x) => x.impacto.id));
    // Su serie en el bloque, la de cada sesión del impacto (como si se duplicara el impacto).
    const enSuBloque = sesionesEnElBloqueAnterior({ semanas: args.semanas, origen: { weekStart: ba.impacto }, huecosDe, base: ba.base, impacto: ba.impacto });
    const nuevas: EstructuraDelBloque["nuevas"] = [];
    for (const x of delImpacto) {
      if (conPareja.has(x.id)) continue;
      const d = disciplinaDeTexto(x)!;
      const libre = partirLibre(x.titulo!);
      const s = enSuBloque.get(x.id);
      if (s?.delMedio) {
        const m = s.delMedio;
        nuevas.push({
          hueco: x,
          cambio: { tipo: "texto", titulo: m.titulo!, duracionPedidaS: m.duracionPedidaS ?? null, distanciaPedidaM: m.distanciaPedidaM ?? null, motivo: "punto_medio", cambia: true },
        });
        continue;
      }
      // Sin su base, lo más atrás de su cadena; sin cadena (ni su sesión del medio), es de su PICO: entra a su nivel, pero el
      // volumen la deja fuera si su disciplina ya pasa lo suyo (ronda 4c: «que no entren las sesiones de pico»).
      if (!s) continue;
      const base = s.base ?? s.serie[0] ?? libre.cuerpo;
      const pico = s.base == null && s.serie.length <= 1;
      const t = progresarPorTendencia({
        serie: s.serie.length > 0 ? s.serie : [libre.cuerpo],
        disciplina: d,
        pasos: 0,
        descarga: false,
        duracionS: x.duracionPedidaS ?? null,
        distanciaM: x.distanciaPedidaM ?? null,
        bloqueNuevo: { base, impacto: libre.cuerpo, desde: libre.cuerpo, siempre: true, rodaje: esRodajeDeUnaPieza(libre.cuerpo, d) },
      });
      nuevas.push({
        hueco: x,
        ...(pico ? { pico: true } : {}),
        cambio: {
          tipo: "texto",
          titulo: t ? libre.volver(t.texto) : x.titulo!,
          duracionPedidaS: t ? t.duracionS : (x.duracionPedidaS ?? null),
          distanciaPedidaM: t ? t.distanciaM : (x.distanciaPedidaM ?? null),
          motivo: "punto_medio",
          cambia: true,
        },
      });
    }
    const ocupados = new Set(delImpacto.map((x) => `${x.dia}|${x.disciplina}`));
    const ceden = new Set(
      (args.huecosDelOrigen ?? [])
        .filter((h) => {
          const d = !h.borrado && esHuecoDeTexto(h) ? disciplinaDeTexto(h) : null;
          return d != null && esDeLaEstructuraDelBloque(d) && !esSesionDeTest(h.titulo) && !pareadas.has(h.id) && ocupados.has(`${h.dia}|${h.disciplina}`);
        })
        .map((h) => h.id),
    );
    return { nuevas, ceden };
  };
  progresar.estructuraDelBloque = estructuraDelBloque;
  progresar.bloqueAnterior = (destino) => {
    const ba = bloqueAnterior(destino);
    const base = ba ? huecosDe(ba.base) : null;
    const impacto = ba ? huecosDe(ba.impacto) : null;
    if (!ba || !base || !impacto || base.length === 0 || impacto.length === 0) return null;
    // Contra qué mide el volumen su techo: la MISMA sesión del impacto, o la del bloque que ocupa su sitio (bici y carrera).
    const referencias = new Map<string, HuecoDelGrupo>();
    for (const [id, x] of sesionesDelBloque(ba)) if (x.porMolde || esDeLaEstructuraDelBloque(x.impacto.disciplina)) referencias.set(id, x.impacto);
    for (const n of estructuraDelBloque(destino)?.nuevas ?? []) referencias.set(`${PREFIJO_DEL_BLOQUE}${n.hueco.id}`, n.hueco);
    return { base, impacto, referencias };
  };
  return progresar;
}

/** El `origenId` de una sesión que entra desde el impacto del bloque anterior (no la tenía la N): «bloque:<hueco>». */
export const PREFIJO_DEL_BLOQUE = "bloque:";

/** Lo que pone y lo que quita la estructura del bloque en la primera carga tras una descarga. */
export interface EstructuraDelBloque {
  /** Las sesiones de bici y carrera de su impacto sin sesión en la N, cada una con su texto a su punto medio. */
  nuevas: Array<{ hueco: HuecoDelGrupo; cambio: Extract<CambioDeTexto, { tipo: "texto" }>; pico?: boolean }>;
  /** Los huecos de bici y carrera de la N sin sesión en el bloque cuyo día y deporte ocupa una del bloque: dejan su sitio. */
  ceden: ReadonlySet<string>;
}

/**
 * Un texto nuevo de bici o carrera (una sesión que entra, o su punto medio) escrito LIMPIO: un rodaje con los
 * segundos de un registro (`58'46"Z1`) pasa a su resolución (`limpiarRodaje`). PURA.
 */
function escritoLimpio<T extends { titulo: string | null; duracionPedidaS?: number | null; distanciaPedidaM?: number | null; disciplina: string }>(x: T): T {
  const d = disciplinaDeTexto(x);
  if (!d || !x.titulo) return x;
  const libre = partirLibre(x.titulo);
  const l = limpiarRodaje({ texto: libre.cuerpo, disciplina: d, duracionS: x.duracionPedidaS ?? null, distanciaM: x.distanciaPedidaM ?? null });
  return l ? { ...x, titulo: libre.volver(l.texto), duracionPedidaS: l.duracionS, distanciaPedidaM: l.distanciaM } : x;
}

/** ¿Vuelve esta disciplina a la estructura de su bloque tras una descarga (`disciplinasDelBloque`)? PURA. */
function esDeLaEstructuraDelBloque(d: string): boolean {
  return (PARAMETROS_DE_TENDENCIA.disciplinasDelBloque as readonly string[]).includes(d);
}

/** ¿Un RODAJE (todo en Z1, sin series sin zona) de bici o carrera? Su punto medio se escribe limpio. PURA. */
function esRodajeDeUnaPieza(cuerpo: string, disciplina: DisciplineCode): boolean {
  return disciplina !== "natacion" && esRodaje(cuerpo, disciplina) && !esSerieSinZona(cuerpo, disciplina);
}

/**
 * ¿La sesión `a` (su texto y su duración) mide MÁS que `b`? Con lo que mide el
 * lector si mide las dos; si no, con sus duraciones. Sin saberlo, no. PURA.
 */
function midePorEncima(a: string, duracionA: number | null, b: string, duracionB: number | null, disciplina: DisciplineCode): boolean {
  const ma = medidaDelTexto(a, disciplina);
  const mb = medidaDelTexto(b, disciplina);
  if (ma != null && mb != null) return ma > mb + 1e-6;
  return duracionA != null && duracionB != null && duracionA > duracionB;
}

/** La sesión de un hueco de la N en el bloque anterior: la del IMPACTO y su serie hacia atrás hasta la BASE. */
export interface SesionEnElBloqueAnterior {
  /** Su sesión en la semana de impacto (la misma de la N si la N es el impacto). */
  impacto: HuecoDelGrupo;
  /** Sus cuerpos, de la base (o lo más atrás que llegue su cadena dentro del bloque) al impacto. */
  serie: string[];
  /** Su cuerpo en la BASE, si se encuentra (la misma sesión: su molde). */
  base: string | null;
  /** ¿Es la MISMA sesión (su molde, con la holgura de un recorte)? Si no, es la de su mismo día y deporte. */
  porMolde: boolean;
  /**
   * Si su sesión del impacto no llega a la base del bloque: la de su mismo día y
   * deporte en la semana del MEDIO del bloque (`fraccionDelBloqueNuevo` del camino, de su base a su impacto), su
   * punto medio en otra forma (el juez ciego del C29: `6x3' Z5 /1' andando` → el `6x2' Z5 6' Z4` de la semana de antes).
   */
  delMedio?: HuecoDelGrupo | null;
}

/**
 * Cada hueco de texto de la N, en el bloque anterior a un bloque nuevo (su
 * respuesta del 7-nov-2026: tras una DESCARGA, su punto de partida no es la
 * descarga, que la recortó, sino su sesión del bloque anterior). Su sesión en
 * el IMPACTO: la del mismo molde (`emparejarSemanas`, con la holgura de un
 * recorte: ×`maxRatioDeEmparejar`²) o, si no la hay, la del mismo día y
 * deporte; y, en bici y carrera (`disciplinasDelBloque`), la que quede de su deporte, la del día más
 * cerca. Y su serie desde el impacto hacia atrás por TODAS las semanas de
 * carga leídas del bloque hasta su BASE (sin el tope de 3 de la serie: se
 * salta las que no se leyeron); si la cadena se rompe antes, la de la base de
 * su mismo molde, con la holgura de las semanas que las separan. PURA.
 */
export function sesionesEnElBloqueAnterior(args: {
  semanas: readonly SemanaDelPlanDelGrupo[];
  origen: Pick<SemanaDelPlanDelGrupo, "weekStart">;
  huecosDe: (weekStart: string) => readonly HuecoDelGrupo[] | null;
  base: string;
  impacto: string;
}): Map<string, SesionEnElBloqueAnterior> {
  const out = new Map<string, SesionEnElBloqueAnterior>();
  const textos = (weekStart: string) => (args.huecosDe(weekStart) ?? []).flatMap((h) => sesionDeTexto(h) ?? []);
  const delOrigen = textos(args.origen.weekStart);
  const huecosDelImpacto = args.huecosDe(args.impacto) ?? [];
  // Solo las que el lector lee (entera o por partes): «Competición en Rates…» no es una sesión a la que volver.
  const delImpacto = textos(args.impacto).filter((x) => seLeeDelBloque(x.texto, x.disciplina));
  if (delOrigen.length === 0 || delImpacto.length === 0) return out;
  const r = PARAMETROS_DE_TENDENCIA.maxRatioDeEmparejar;
  // Su sesión en el impacto: la misma (por molde, con la holgura de un recorte) o la de su día y deporte.
  // En bici y carrera (que vuelven a la estructura de su bloque), antes la MISMA sesión en su MISMO día: el `120'Z1` del
  // jueves de la descarga es el `180'Z1` del jueves del bloque, no su `90'Z1` del martes (ronda 4, el C28).
  const enSuDia = new Map<string, string>();
  if (args.origen.weekStart !== args.impacto) {
    for (let dia = 1; dia <= 7; dia++) {
      const deN = delOrigen.filter((x) => x.dia === dia && esDeLaEstructuraDelBloque(x.disciplina));
      const deI = delImpacto.filter((x) => x.dia === dia && esDeLaEstructuraDelBloque(x.disciplina));
      if (deN.length > 0 && deI.length > 0) for (const [a, b] of emparejarSemanas(deN, deI, { maxRatioDeEmparejar: r * r })) enSuDia.set(a, b);
    }
  }
  const pareja =
    args.origen.weekStart === args.impacto
      ? new Map(delOrigen.map((s) => [s.id, s.id] as const))
      : new Map([
          ...enSuDia,
          ...emparejarSemanas(
            delOrigen.filter((x) => !enSuDia.has(x.id)),
            delImpacto.filter((x) => ![...enSuDia.values()].includes(x.id)),
            { maxRatioDeEmparejar: r * r },
          ),
        ]);
  const porMolde = new Set(pareja.keys());
  const usadas = new Set(pareja.values());
  for (const s of delOrigen) {
    if (pareja.has(s.id)) continue;
    const mismoDia = delImpacto.find((x) => !usadas.has(x.id) && x.dia === s.dia && x.disciplina === s.disciplina);
    if (mismoDia) {
      pareja.set(s.id, mismoDia.id);
      usadas.add(mismoDia.id);
    }
  }
  // Y en las disciplinas que vuelven a la estructura de su bloque (bici y carrera, tras una descarga), la que queda de su
  // deporte, la del día más cerca: la sesión de recuperar deja su sitio a la del bloque (ronda 4).
  for (const s of delOrigen) {
    if (pareja.has(s.id) || !esDeLaEstructuraDelBloque(s.disciplina) || args.origen.weekStart === args.impacto) continue;
    const otra = delImpacto
      .filter((x) => !usadas.has(x.id) && x.disciplina === s.disciplina)
      .sort((a, b) => Math.abs(a.dia - s.dia) - Math.abs(b.dia - s.dia) || a.dia - b.dia)[0];
    if (otra) {
      pareja.set(s.id, otra.id);
      usadas.add(otra.id);
    }
  }
  // Las semanas de carga leídas del bloque, del impacto a la base.
  const semanasDelBloque = [...args.semanas]
    .filter((s) => s.descarga !== true && s.weekStart >= args.base && s.weekStart <= args.impacto && args.huecosDe(s.weekStart) != null)
    .sort((a, b) => b.weekStart.localeCompare(a.weekStart));
  const sesiones = semanasDelBloque.map((s) => textos(s.weekStart));
  const llegaALaBase = semanasDelBloque[semanasDelBloque.length - 1]?.weekStart === args.base;
  const deLaBase = llegaALaBase ? sesiones[sesiones.length - 1]! : [];
  // La semana del medio del bloque (de las leídas, de la base al impacto), y su sesión de ese día y deporte.
  const delBloqueEnOrden = [...semanasDelBloque].reverse();
  const f = Math.min(1, Math.max(0, PARAMETROS_DE_TENDENCIA.fraccionDelBloqueNuevo));
  const medio = delBloqueEnOrden.length > 2 ? delBloqueEnOrden[Math.round(f * (delBloqueEnOrden.length - 1))] : undefined;
  const huecosDelMedio = medio && medio.weekStart !== args.impacto ? (args.huecosDe(medio.weekStart) ?? []) : [];
  // Una sola vez cada una (ronda 4c, el C27: dos carreras del jueves cogían el mismo `2x6'Z4` y se perdía el `12x1'Z4`).
  const delMedioUsadas = new Set<string>();
  const delMedioDe = (x: HuecoDelGrupo): HuecoDelGrupo | null => {
    const libres = huecosDelMedio.filter(
      (y) => !y.borrado && !delMedioUsadas.has(y.id) && esHuecoDeTexto(y) && y.dia === x.dia && y.disciplina === x.disciplina && !esSesionDeTest(y.titulo),
    );
    const m = libres.find((y) => seLeeDelBloque(partirLibre(y.titulo!).cuerpo, y.disciplina)) ?? null;
    if (m) delMedioUsadas.add(m.id);
    return m;
  };
  for (const [id, idImpacto] of pareja) {
    const impacto = huecosDelImpacto.find((h) => h.id === idImpacto);
    const yo = delImpacto.find((x) => x.id === idImpacto);
    if (!impacto || !yo) continue;
    const serie = serieDeLaSesion(idImpacto, sesiones, { maxRatioDeEmparejar: r, maxAntecesores: sesiones.length });
    const mismo = porMolde.has(id);
    if (llegaALaBase && serie.length === sesiones.length && sesiones.length > 1) {
      out.set(id, { impacto, serie, base: serie[0]!, porMolde: mismo });
      continue;
    }
    // La cadena se rompe antes de la base: la de la base de su mismo molde, con la holgura de las semanas entre medias.
    const directa = llegaALaBase && sesiones.length > 1 ? emparejarSemanas([yo], deLaBase, { maxRatioDeEmparejar: r ** (sesiones.length - 1) }).get(idImpacto) : undefined;
    const base = directa ? deLaBase.find((x) => x.id === directa)!.texto : null;
    // Sin su base, su cadena dentro del bloque tal cual (lo más atrás que llega); sin cadena, la del medio del bloque.
    // Sin cadena en el bloque (solo su impacto): la de su día en la semana del medio.
    const sinCadena = base == null && serie.length <= 1;
    out.set(id, {
      impacto,
      serie: base != null ? [base, yo.texto] : serie.length > 0 ? serie : [yo.texto],
      base,
      porMolde: mismo,
      ...(sinCadena ? { delMedio: delMedioDe(impacto) } : {}),
    });
  }
  return out;
}

/** ¿El lector lee esta sesión (entera o por partes)? Las que no, no son una sesión del bloque a la que volver. PURA. */
function seLeeDelBloque(texto: string, disciplina: string): boolean {
  const d = disciplinaDeTexto({ disciplina });
  return d != null && (medidaDelTexto(texto, d) != null || medidaPorPartes(texto, d) != null);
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

/**
 * Las semanas ANTERIORES a `origen` que hay que leer para su serie
 * (`semanasAnteriores`) y, para cada destino que empieza un bloque nuevo, la
 * base y el impacto de su bloque anterior (`bloqueAnteriorDe`): con ellos se
 * pone esa semana al punto medio (7-nov-2026). Sin repetir, de la más
 * reciente a la más antigua. PURA.
 */
export function semanasQueLeeLaProgresion<S extends SemanaDelPlanDelGrupo>(
  semanas: readonly S[],
  origen: Pick<SemanaDelPlanDelGrupo, "weekStart">,
  destinos: readonly Pick<SemanaDelPlanDelGrupo, "weekStart" | "descarga">[],
): S[] {
  const plan = planParaContarPasos(semanas);
  const lunes = new Set<string>();
  for (const d of destinos) {
    if (d.descarga === true || pasosRelativosDesdeLaBase(plan, origen.weekStart, d.weekStart) !== 0) continue;
    // Todo el bloque anterior, de su base a su impacto: su serie lo recorre entero (`sesionesEnElBloqueAnterior`).
    const ba = bloqueAnteriorDe(plan, d.weekStart);
    if (ba) for (const s of plan) if (!s.deload && s.week_start >= ba.base && s.week_start <= ba.impacto && s.week_start < origen.weekStart) lunes.add(s.week_start);
  }
  const out = [...semanasAnteriores(semanas, origen)];
  for (const s of semanas) if (lunes.has(s.weekStart) && !out.some((x) => x.id === s.id)) out.push(s);
  return out.sort((a, b) => b.weekStart.localeCompare(a.weekStart));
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
