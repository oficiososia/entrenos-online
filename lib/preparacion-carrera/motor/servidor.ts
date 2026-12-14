/**
 * EL MOTOR EN EL SERVIDOR (MOTOR-UNICO.md §2.6, §3 y §4.6): lo que hace el
 * entrenador en «Competiciones» y que escribe en la base, SIEMPRE por las RPC
 * del motor (`…_motor_unico.sql`) y con SU sesión. Las acciones de
 * `app/(app)/competiciones/**` autentican y delegan aquí.
 *
 *   · lanzar y generar: abre una versión (`informe_version_abrir`), lee los
 *     productos del catálogo que hacen falta (los elegidos en la respuesta
 *     `productos` y los `productos_ref` de la carrera, en UNA consulta:
 *     `leerProductosPorId`; NUTRICION-TOMAS §2), arma la
 *     estructura con el motor puro (`motor/preparar.ts`: `preparar` con la IA,
 *     `prepararPorReglas` sin ella) y la guarda en la VERSIÓN
 *     (`informe_version_guardar`), nunca en la fila, con los cambios frente a
 *     lo ENTREGADO (`cambiosEntreVersiones`, `motor/ciclo.ts`) y las enmiendas
 *     vigentes que quedan en conflicto al arrastrarlas (`conflictosAlGuardar`,
 *     frente a la versión de cada enmienda o la última CON contenido, nunca
 *     `n - 1`, que puede ser un `error`). El gasto de la IA va a `ai_usage` del entrenador
 *     (`recordAiUsage`) y a la versión. Una versión abierta NUNCA se queda
 *     `generando`: falla con su motivo, y la que la función dejó a medias se
 *     da por perdida a los minutos (`reintentar`). Con `segundoPlano` (las
 *     acciones, `after`), se rellena después de responder;
 *   · «Nueva versión» de lo entregado, con sus respuestas cambiadas (`nuevaVersion`);
 *   · enmendar: textos y nota (D3), ocultar secciones, y respuestas y
 *     parámetros (D2, dentro de su `rango_editable` de reglas.ts), que generan
 *     otra versión. El fondo lo valida `validarEnmienda`; la RPC, la forma;
 *   · revisar y aprobar: las enmiendas vigentes encima y la validación entera
 *     (`validacionFinal`), firmada con sha256 de `serializacionCanonica`, a la
 *     versión (`informe_aprobar`, con el modo D-7); la fila la escribe la
 *     ENTREGA (`informe_entregar`);
 *   · entregar (Nexo: push «Tu informe de … está listo» al atleta; PDF, desde
 *     `/competiciones/[id]/imprimir`), descartar y rechazar (D12);
 *   · la BIBLIOTECA DE IDEAS DE HIDRATOS (PLAN-INTEGRACION-PABLO §4 A6): al
 *     generar, la del informe (`biblioteca_id`), si no la «por defecto»
 *     aprobada del entrenador, si no la del sistema (`bibliotecaParaGenerar`);
 *     su copia va a `entradas.parametros` (`conLaBiblioteca`, motor/preparar.ts).
 *     Cambiarla es otra versión `parametros` (`cambiarBiblioteca`). Sin la
 *     migración 54, la del sistema, con un registro y sin romper nada.
 *
 * Aquí no hay reglas del motor: todo lo que decide qué vale, qué está en
 * conflicto o qué es material vive en `motor/*` y se importa.
 *
 * Nunca lanza: devuelve `{ ok: false, error }` con un texto corto para la
 * pantalla, y `sinActivar` si la migración del motor aún no está. No registra
 * textos de nadie (G-01): solo ids, versiones y claves de rechazo.
 */
import "server-only";

import { createHash } from "node:crypto";

import { recordAiUsage } from "@/lib/ai/usage-recorder";
import { registrarError } from "@/lib/errores-registro";
import { esChatSinActivar as esSinActivar } from "@/lib/grupo-chat/contrato";
import { esUuid } from "@/lib/grupo-chat/validar";
import { readVapidConfig } from "@/lib/push/config";
import { enviarWebPush, isPushTarget } from "@/lib/push/emisor";
import { buildInformeListoPushPayload, CHAT_PUSH_TTL_SECONDS, type ChatPushPayload } from "@/lib/push/payload";

import type { Biblioteca } from "../bibliotecas/biblioteca";
import { asignarBibliotecaAlInforme, leerBiblioteca, leerBibliotecaPorDefecto, leerBibliotecas, type FalloDeBiblioteca } from "../bibliotecas/queries";
import { validarBiblioteca } from "../bibliotecas/validar";
import { leerEntradaDelCatalogo, type ClienteDelCatalogo, type LecturaDelCatalogo } from "../catalogo-queries";
import { buscarFrasesProhibidas, type Rechazo } from "../frases-prohibidas";
import { calculadorDelHotel, datosDelHotelReaprovechados, type CalcularElHotel } from "../hotel/calcular";
import { desdeDondeSeMide, type CandidatoDelHotel, type PuntoDeReferencia } from "../hotel/candidatos";
import { buscarCandidatos, buscarElHotel, conUnaPorSegundo, type BusquedaDelHotel, type CandidatosDelHotel } from "../hotel/geocodificar";
import { esHotelDelInforme, type DatosDelHotel } from "../hotel/hotel-del-informe";
import { planosParaElHotel } from "../hotel/mapa-del-hotel";
import { CLAVE_DEL_HOTEL } from "../hotel/respuesta";
import { leerLoDelMapa } from "../mapa/mapa-base-queries";
import type { PlanoParaPintar } from "../mapa/plano";
import { validarRespuestas, type EntradasDelInforme, type RespuestasDelFormulario, type SeccionDelInforme } from "../modelo";
import { adultoDeLaEdad, esEdadAdmitida, SIN_EXTERNO_MENOR_DE_14, VERSION_AVISO_DEL_EXTERNO, type EdadAdmitida, type EdadDelExterno } from "../pintar-aviso-del-externo";
import { previsionDeLaSede } from "../prevision-de-la-sede";
import { sinElRitmoMenor, toleranciaDelRitmo } from "../prevision/resumen";
import { idsDeProductos, type ProductoDeNutricion } from "../productos";
import { costeDeLaProsa, redactorDelCron } from "../redactar-con-ia";
import { diasEntre, PARAMETROS_POR_DEFECTO, REGLAS_VERSION, type ParametrosDelEntrenador } from "../reglas";
import {
  cambioMaterial,
  cambiosEntreVersiones,
  decisionDeLaD7,
  esEditable,
  estaColgada,
  MINUTOS_PARA_DAR_POR_PERDIDA,
  MODOS_D7,
  textoDelFallo,
  ultimaConContenido,
  versionVigente,
  type CambioMaterial,
  type CambiosEntreVersiones,
  type DecisionDeLaD7,
  type ModoD7,
  type MotivoDeVersion,
} from "./ciclo";
import {
  aplicarEnmiendas,
  conflictosAlArrastrar,
  entradasConEnmiendas,
  esVigente,
  rangoEditable,
  rechazosDelTextoCorto,
  RUTA_DE_LA_NOTA,
  sinLoDeLasOcultas,
  serializacionCanonica,
  validacionFinal,
  validarEnmienda,
  type ConflictoDeEnmienda,
  type ValidacionFinal,
} from "./enmiendas";
import { conIdeasDelEntrenador, pedidoDePrevision, preparar, prepararPorReglas, type EntradasDelMotor, type EstructuraDelInforme, type Preparada } from "./preparar";
import { contextoDelValidador, type Redactor, type UsoDeLaIa } from "./redaccion";
import {
  adultoDesde,
  contarVersionesConIa,
  destinatarioDe,
  leerEnmiendasVigentes as leerEnmiendas,
  leerEntornoDeLaCarrera,
  leerFilaDelExpediente,
  leerProductosPorId,
  leerVersion,
  leerVersionesLigeras as leerVersiones,
  type Canal,
  type Enmienda,
  type Expediente,
  type ResultadoDeEntrega,
  type VersionEntera,
  type VersionLigera,
} from "./queries";

/* ── El contrato con la base (§4.6) ───────────────────────────────────────── */

export const RPC_MOTOR = {
  lanzar: "informe_carrera_lanzar",
  /** (42) Las respuestas de una versión nueva de lo ya entregado («Nueva versión»). */
  respuestasNuevas: "informe_respuestas_nuevas",
  abrir: "informe_version_abrir",
  /** (42) Una que sigue `generando` más de N minutos pasa a `error` («abandonada»), para reintentarla. */
  darPorFallida: "informe_version_dar_por_fallida",
  guardar: "informe_version_guardar",
  tomar: "informe_version_tomar",
  enmendar: "informe_enmendar",
  retirar: "informe_enmienda_retirar",
  aprobar: "informe_aprobar",
  entregar: "informe_entregar",
  descartar: "informe_version_descartar",
  rechazar: "informe_carrera_rechazar",
} as const;

export interface ClienteDelServidor extends ClienteDelCatalogo {
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>;
}

export type Resultado<T = null> =
  | { ok: true; datos: T }
  | { ok: false; error: string; sinActivar?: boolean; rechazos?: Rechazo[] };

/**
 * Topes de lo que escribe el entrenador FUERA del informe (D12 y D4): el
 * motivo del rechazo y la etiqueta del externo. Los del texto y la nota son
 * de `TOPES_DE_ENMIENDA` (motor/enmiendas.ts).
 */
export const TOPES = { rechazo: 200, etiqueta: 60 } as const;

/* ── La estructura de una versión ────────────────────────────────────────── */

/** La estructura del motor que guarda una versión; `null` si aún no tiene contenido (generando o error). */
export function estructuraDe(v: Pick<VersionEntera, "entradas" | "entradas_ia" | "cifras" | "secciones">): EstructuraDelInforme | null {
  if (!v.entradas || !v.cifras || !v.secciones) return null;
  return { entradas: v.entradas, entradas_ia: v.entradas_ia ?? ({} as EstructuraDelInforme["entradas_ia"]), cifras: v.cifras, secciones: v.secciones };
}

/**
 * La huella de la estructura final (`final_hash`): sha256 de su forma
 * canónica (`serializacionCanonica`). La usan aprobar (aquí) y el visto bueno
 * previo de la D-7 (`regenerar-d7.ts`): la misma estructura, la misma huella.
 */
export const huella = (e: EstructuraDelInforme): string => createHash("sha256").update(serializacionCanonica(e)).digest("hex");

/* ── Los parámetros que se cambian desde la revisión (⚙) ─────────────────── */

export interface ParametroEditable {
  /** En mayúsculas, como en `PARAMETROS_POR_DEFECTO` (`R1`, `AV`). */
  regla: string;
  clave: string;
  min: number;
  max: number;
  paso: number;
  porDefecto: number;
  /** El que lleva la versión (el de por defecto si el entrenador no lo cambió). */
  valor: number;
}

const decimales = (n: number) => (Number.isInteger(n) ? 0 : (String(n).split(".")[1]?.length ?? 0));

/**
 * Los parámetros NUMÉRICOS de una regla que el entrenador puede poner desde la
 * revisión (el control ⚙ de un número): los que tienen `rango_editable`
 * (reglas.ts, vía `rangoEditable`) y un valor que es un número. Los que son un
 * rango o una tabla por distancia (las bandas de R1, los días de R5, el % de
 * FTP de R9) no salen en este control, pero se guardan igual con
 * `cambiarParametro` (la RPC admite las tres formas desde la 33).
 */
export function parametrosEditables(regla: string, aplicados: ParametrosDelEntrenador | null | undefined): ParametroEditable[] {
  const bloque = (PARAMETROS_POR_DEFECTO as unknown as Record<string, Record<string, unknown>>)[regla];
  if (!bloque) return [];
  const puestos = (aplicados as Record<string, Record<string, unknown>> | null | undefined)?.[regla] ?? {};
  return Object.keys(bloque).flatMap((clave) => {
    const r = rangoEditable(regla, clave);
    if (!r || typeof r.porDefecto !== "number") return [];
    const actual = puestos[clave];
    const paso = 10 ** -Math.max(decimales(r.rango.min), decimales(r.rango.max), decimales(r.porDefecto));
    return [{ regla, clave, min: r.rango.min, max: r.rango.max, paso, porDefecto: r.porDefecto, valor: typeof actual === "number" ? actual : r.porDefecto }];
  });
}

/* ── Las dependencias (inyectables en los tests) ─────────────────────────── */

/**
 * El aviso push «Tu informe de … está listo», en DOS tiempos para que nunca
 * salga antes de la entrega: primero mira si hay a quién (VAPID y
 * suscripciones, sin mandar nada) y da el resultado que se apunta; `enviar`
 * (solo si hay a quién) lo manda DESPUÉS de que `informe_entregar` funcione y
 * da el resultado de verdad.
 */
export interface AvisoPreparado {
  resultado: ResultadoDeEntrega;
  enviar?: () => Promise<ResultadoDeEntrega>;
}
export type Avisador = (cliente: ClienteDelServidor, athleteId: string, informeId: string, carrera: string) => Promise<AvisoPreparado>;

/**
 * EL TOPE DE GASTO: como mucho estas versiones CON IA por informe y día (UTC).
 * Pasado, la versión sale por reglas (`prepararPorReglas`) y se avisa
 * (`Generada.aviso`). 5 da para lanzar, un par de cambios de respuesta o de
 * parámetro y regenerar; cada uno es una llamada a la IA (~0,02–0,05 $). La D-7
 * del cron (una por informe) no cuenta aquí.
 */
export const TOPE_DE_VERSIONES_CON_IA_AL_DIA = 5;

/**
 * Programa una tarea para DESPUÉS de responder (las acciones le pasan `after`
 * de `next/server`: vive lo que la función, `maxDuration`, aunque el navegador
 * se cierre). Sin él, `generarVersion` la espera (los tests, los scripts).
 */
export type SegundoPlano = (tarea: () => Promise<unknown>) => void;

export interface Dependencias {
  /** `null` = sin IA: la versión sale por reglas (`prepararPorReglas`). */
  redactor: () => Redactor | null;
  /** Con él, generar abre la versión, la rellena en segundo plano y devuelve ya (`Generada.enCurso`). */
  segundoPlano?: SegundoPlano;
  /** El reloj de «colgada» (`estaColgada`). */
  ahora: () => Date;
  /** `TOPE_DE_VERSIONES_CON_IA_AL_DIA` (inyectable en los tests). */
  topeDeVersionesConIa: number;
  prevision: () => ReturnType<typeof previsionDeLaSede>;
  hoy: () => string;
  avisarAtleta: Avisador;
  apuntarGasto: (cliente: ClienteDelServidor, coachId: string, uso: UsoDeLaIa, informeId: string, n: number) => Promise<void>;
  /** «Mi hotel»: pide a OSM lo de alrededor del punto (`hotel/calcular.ts`). Sin él, sin bloque del hotel. */
  hotel?: () => CalcularElHotel;
  /**
   * ¿El entrenador ha agotado su cuota de IA (`lib/ai/cuota.ts`)? Con `true`,
   * la versión sale por reglas, como con el tope del día del informe. Sin él,
   * no se mira (los tests y los scripts que no lo inyectan). El de producción
   * solo mira con la bandera `AI_CUOTA_TODAS` encendida (`lib/ai/cuota.ts`).
   */
  cuotaDeIaAgotada?: (cliente: ClienteDelServidor, coachId: string) => Promise<boolean>;
}

/**
 * El avisador por Nexo con SU texto: «está listo» al entregar (el de siempre) o
 * «actualizado con el tiempo» al enviar la previsión de D-2
 * (`prevision/servidor.ts`). Un solo sitio del push del informe.
 */
export const avisadorPorNexo = (texto: (informeId: string, carrera: string) => ChatPushPayload = buildInformeListoPushPayload): Avisador => async (cliente, athleteId, informeId, carrera) => {
  const config = readVapidConfig();
  if (!config) return { resultado: "sin_suscripcion" };
  try {
    const { data, error } = await cliente.rpc("coach_push_targets", { p_athlete_ids: [athleteId] });
    if (error) return { resultado: "fallo" };
    const targets = ((data ?? []) as unknown[]).filter(isPushTarget);
    if (targets.length === 0) return { resultado: "sin_suscripcion" };
    return {
      resultado: "ok",
      enviar: async () => {
        try {
          const r = await enviarWebPush(
            targets,
            texto(informeId, carrera),
            config,
            async (endpoint) => {
              const { error: e } = await cliente.rpc("coach_drop_push_subscription", { p_endpoint: endpoint });
              if (e) throw new Error(e.message);
            },
            { ttl: CHAT_PUSH_TTL_SECONDS, urgency: "normal" },
          );
          return r.sent > 0 ? "ok" : "fallo";
        } catch {
          return "fallo";
        }
      },
    };
  } catch {
    return { resultado: "fallo" };
  }
};

export const DEPENDENCIAS: Dependencias = {
  redactor: () => redactorDelCron(),
  hotel: () => calculadorDelHotel(),
  topeDeVersionesConIa: TOPE_DE_VERSIONES_CON_IA_AL_DIA,
  prevision: () => previsionDeLaSede(new Date()),
  hoy: () => new Date().toISOString().slice(0, 10),
  ahora: () => new Date(),
  avisarAtleta: avisadorPorNexo(),
  apuntarGasto: async (cliente, coachId, uso, informeId, n) => {
    await recordAiUsage({
      task: "race_report_prose",
      model: uso.modelo,
      usage: { inputTokens: uso.entrada, outputTokens: uso.salida, cachedInputTokens: uso.cache },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: cliente as any,
      userId: coachId,
      metadata: { informe_id: informeId, version: n },
    });
  },
  // Import dinámico: `lib/ai/cuota.ts` es `server-only` y este módulo lo
  // cargan también scripts fuera de Next (que no pasan por aquí).
  cuotaDeIaAgotada: async (cliente, coachId) => {
    const { errorSiCuotaAgotada } = await import("@/lib/ai/cuota");
    return (await errorSiCuotaAgotada(cliente, coachId)) !== null;
  },
};

/* ── Utilidades ───────────────────────────────────────────────────────────── */

/** Caracteres como los cuenta la base (`char_length`: puntos de código, no unidades UTF-16). */
const largo = (s: string) => [...s].length;
const esN = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 1000;
const CLAVE = /^[a-z0-9_]{1,40}$/;

async function llamar(cliente: ClienteDelServidor, fn: string, args: Record<string, unknown>): Promise<Resultado<unknown>> {
  try {
    const { data, error } = await cliente.rpc(fn, args);
    if (error) {
      if (esSinActivar(error)) return { ok: false, error: "Falta activar el motor en la base.", sinActivar: true };
      console.error(`[competiciones.${fn}]`, error.code ?? "", error.message);
      return { ok: false, error: mensajeDeLaBase(error.message) };
    }
    return { ok: true, datos: data };
  } catch (e) {
    console.error(`[competiciones.${fn}]`, e instanceof Error ? e.message : "error");
    return { ok: false, error: "No se pudo guardar." };
  }
}

/**
 * El motivo de las RPC del motor («<rpc>: <motivo>», migraciones 30 → 35) → un
 * texto corto para la pantalla. Un motivo, un texto; `no_es_tuyo` depende de
 * la RPC (`MOTIVO_SEGUN_LA_RPC`): al LANZAR aún no hay informe y lo que falla
 * es el rol de la cuenta; en las demás, el informe es de otro (o ya no está:
 * la base no los distingue para no decir qué existe). Sin el motor en la base,
 * `llamar` lo dice antes («Falta activar…»).
 */
const MOTIVOS_DE_LA_BASE: Record<string, string> = {
  no_es_tuyo: "Ese informe no es tuyo o ya no existe.",
  no_es_tu_atleta: "Ese atleta no es tuyo.",
  no_es_tu_carrera: "Esa carrera no es tuya.",
  no_es_tu_ficha: "Esa ficha no es tuya.",
  destino_no_valido: "Falta a quién va.",
  falta_la_carrera: "Elige la carrera.",
  carrera_no_encontrada: "La carrera ya no está en el catálogo.",
  respuestas_no_validas: "Alguna respuesta no vale.",
  etiqueta_no_valida: "La etiqueta no vale (sin correo, teléfono ni enlaces).",
  motivo_no_valido: "El motivo no vale (corto, sin enlaces, correos ni teléfonos).",
  ruta_no_valida: "Esa enmienda no vale.",
  valor_no_valido: "Ese valor no vale.",
  final_no_valido: "La estructura final no vale.",
  contenido_no_valido: "El contenido de la versión no vale.",
  contenido_inmutable: "Esa versión ya no se puede cambiar.",
  solo_se_anade: "Eso ya no se puede cambiar.",
  transicion_no_valida: "Esa versión ya cambió de estado: recarga.",
  canal_no_valido: "Ese canal no existe.",
  canal_no_disponible: "Ese canal no está disponible para este destinatario.",
  resultado_no_valido: "El resultado de la entrega no vale.",
  sin_prueba_de_envio: "Falta la prueba de que se envió.",
  version_no_abierta: "Esa versión ya no está abierta: recarga.",
  version_vieja: "La versión cambió entretanto: recarga.",
  ya_generando: "Ya se está generando una versión.",
  hay_conflictos: "Hay enmiendas en conflicto.",
  tomada_por_otro: "La está revisando otro entrenador.",
  rechazado: "Está rechazado: tiene que volver a pedirlo.",
  sin_solicitud: "No hay petición que rechazar.",
  hay_borrador: "Hay un borrador abierto: descártalo antes.",
  no_aprobada: "Esa versión no está aprobada.",
  no_descartable: "Esa versión ya no se puede descartar.",
  no_es_d7: "Esa versión no es la de D-7.",
  no_toca_d7: "Aún no toca la D-7.",
  modo_no_permite: "El modo de la D-7 no lo permite.",
  falta_a_mano: "Falta pegar en la base la parte a mano (la 30b).",
  retirada: "Esa función ya no se usa: recarga la página.",
  demasiadas_hoy: "Demasiadas por hoy.",
  pendiente_posterior: "Hay algo pendiente después de lo entregado: revísalo.",
  // (39) Los arreglos legales: el encargo del art. 28 y los externos.
  sin_encargo: "Antes de preparar informes, acepta el encargo del tratamiento en Ajustes › Cuenta.",
  edad_no_valida: "Elige la edad: con menos de 14, no.",
  sin_aviso_del_externo: "Marca que esta persona te lo ha pedido y la has informado.",
  texto_no_valido: "El texto no vale: recarga la página.",
};

/** Los motivos cuyo texto depende de la RPC que lo da. */
const MOTIVO_SEGUN_LA_RPC: Record<string, Record<string, string>> = {
  informe_carrera_lanzar: { no_es_tuyo: "Tu cuenta no puede preparar informes." },
};

export function mensajeDeLaBase(m: string): string {
  const [, rpc, motivo] = /^\s*(?:([a-z_]+):\s*)?([a-z_]+)/.exec(m) ?? [];
  if (rpc && motivo && MOTIVOS_DE_LA_BASE[motivo]) return MOTIVO_SEGUN_LA_RPC[rpc]?.[motivo] ?? MOTIVOS_DE_LA_BASE[motivo];
  // Sin EXECUTE (sin sesión, o un rol que no es `authenticated`).
  if (/permission denied/i.test(m)) return "Tu sesión no puede hacer esto: vuelve a entrar.";
  return "No se pudo guardar.";
}

/** Los nombres, en la pantalla, de las respuestas de Lanzar (las de `validarRespuestas`). */
const NOMBRE_DE_LA_RESPUESTA: Record<string, string> = {
  objetivo: "el objetivo",
  tiempo_objetivo_min: "el tiempo objetivo",
  marca_distancia: "la distancia de la marca",
  marca_s: "el tiempo de la marca",
  experiencia: "la experiencia",
  volumen_semanal_h: "el volumen semanal",
  sesion_larga_min: "la sesión larga",
  hidratos_entreno_g_h: "los hidratos en entreno",
  cafeina_quiere: "la cafeína en carrera",
  cafeina_probada: "si ya probó la cafeína",
  productos: "lo que va a tomar en carrera",
};

/** «Alguna respuesta no vale.», diciendo cuál (la primera que no pasa `validarRespuestas`). */
export function mensajeDeRespuestasNoValidas(respuestas: unknown): string {
  const o = respuestas && typeof respuestas === "object" && !Array.isArray(respuestas) ? (respuestas as Record<string, unknown>) : null;
  const mala = o ? Object.entries(o).find(([k, v]) => validarRespuestas({ [k]: v }) === null)?.[0] : undefined;
  if (!mala) return MOTIVOS_DE_LA_BASE.respuestas_no_validas;
  const nombre = NOMBRE_DE_LA_RESPUESTA[mala];
  return nombre ? `No vale ${nombre}.` : MOTIVOS_DE_LA_BASE.respuestas_no_validas;
}

/** El motivo de `validarEnmienda` (motor/enmiendas.ts) → un texto corto para la pantalla. */
const MOTIVOS_DE_LA_ENMIENDA: Record<string, string> = {
  ruta_no_valida: "Esa enmienda no vale.",
  seccion_sin_texto: "Esa sección no lleva texto.",
  no_es_texto: "Falta el texto.",
  no_pasa_el_validador: "El texto no pasa el validador.",
  no_es_si_o_no: "Falta si se ve o no.",
  no_ocultable: "Esa sección no se puede ocultar.",
  no_en_el_generico: "La guía no lleva respuestas.",
  respuesta_no_valida: "Esa respuesta no vale.",
  parametro_no_editable: "Ese parámetro no se puede cambiar.",
  fuera_de_rango: "Fuera de su rango.",
};

/** Una lectura de `queries.ts` como `Resultado`, con el texto corto de la pantalla. */
function comoResultado<T>(r: LecturaDelCatalogo<T>, error: string): Resultado<T> {
  return r.ok ? r : { ok: false, error: r.sinActivar ? "Falta activar el motor en la base." : error, sinActivar: r.sinActivar };
}

const leerEnmiendasVigentes = async (cliente: ClienteDelServidor, informeId: string): Promise<Resultado<Enmienda[]>> =>
  comoResultado(await leerEnmiendas(cliente, informeId), "No se pudieron leer las enmiendas.");

async function versionDe(cliente: ClienteDelServidor, informeId: string, n: number): Promise<Resultado<VersionEntera>> {
  const r = comoResultado(await leerVersion(cliente, informeId, n), "No se pudo leer la versión.");
  if (!r.ok) return r;
  if (!r.datos) return { ok: false, error: "No existe esa versión." };
  return { ok: true, datos: r.datos };
}

/** La versión abierta con su estructura: lo que hace falta para enmendarla. */
async function versionEditable(cliente: ClienteDelServidor, informeId: string, n: number): Promise<Resultado<{ version: VersionEntera; estructura: EstructuraDelInforme }>> {
  const v = await versionDe(cliente, informeId, n);
  if (!v.ok) return v;
  if (!esEditable(v.datos.estado)) return { ok: false, error: "Esta versión ya no se puede editar." };
  const estructura = estructuraDe(v.datos);
  if (!estructura) return { ok: false, error: "Esta versión no tiene contenido." };
  return { ok: true, datos: { version: v.datos, estructura } };
}

async function expedienteDe(cliente: ClienteDelServidor, informeId: string): Promise<Resultado<Expediente>> {
  const r = comoResultado(await leerFilaDelExpediente(cliente, informeId), "No se pudo leer el informe.");
  if (!r.ok) return r;
  if (!r.datos) return { ok: false, error: "No existe ese informe." };
  return { ok: true, datos: r.datos };
}

/** Lo entregado (la fila) como versión para comparar; `null` si la persona aún no tiene nada. */
const entregadaDe = (e: Expediente) => (e.estado === "listo" && e.cifras ? { entradas: e.entradas, cifras: e.cifras } : null);

/* ── Generar una versión ──────────────────────────────────────────────────── */

export interface Generada {
  informeId: string;
  n: number;
  /** Con `enCurso`, si se pidió a la IA (lo que salga lo dice la versión). */
  conIa: boolean;
  /** Para la pantalla: por qué salió sin IA aunque la hay (el tope del día). */
  aviso?: string;
  /** Se está rellenando en segundo plano (`Dependencias.segundoPlano`): la pantalla espera a que deje de `generando`. */
  enCurso?: boolean;
}

/* ── Lo que cabe en la base (30-nov) ─────────────────────────────────────── */

/**
 * Los topes de los CHECK de `informes_carrera_versiones` (y de la fila,
 * `informes_carrera`; migración 20261128160000): lo que ocupa cada columna
 * como `octet_length(col::text)`. Los comprueba `servidor.test.ts` contra el
 * SQL. EL CASO (30-nov, Carla v4): con las tomas por marca·producto·sabor, sus
 * `cifras` pasaron de 16 KB; la base rechazó la versión DESPUÉS de pagar la IA
 * y la versión se quedó `generando` para siempre. Ahora se mide ANTES de la IA
 * y, si no cabe, la versión falla con el motivo y sin gastar. `cifras` sube a
 * 64 KB con la migración 43 (`20261130120000_cifras_64kb.sql`, la pega el
 * dueño ANTES de desplegar esto): lo que congela la versión no se encoge.
 */
export const TOPES_DE_LA_VERSION = {
  entradas: 65_536,
  entradas_ia: 32_768,
  cifras: 65_536,
  secciones: 65_536,
  cambios: 8_192,
  validacion: 8_192,
} as const;
export type ColumnaConTope = keyof typeof TOPES_DE_LA_VERSION;

/** `jsonb::text` como lo escribe Postgres: `": "` y `", "` entre piezas (JSON.stringify no los pone). */
function comoJsonb(v: unknown): string {
  if (v === null || v === undefined || typeof v === "function" || typeof v === "symbol") return "null";
  if (Array.isArray(v)) return `[${v.map(comoJsonb).join(", ")}]`;
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if (typeof (o as { toJSON?: unknown }).toJSON === "function") return JSON.stringify(v);
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined && typeof o[k] !== "function")
      .map((k) => `${JSON.stringify(k)}: ${comoJsonb(o[k])}`)
      .join(", ")}}`;
  }
  // Un número con exponente (1e-7) Postgres lo escribe entero (0.0000001).
  if (typeof v === "number" && Number.isFinite(v) && /e/i.test(String(v))) return v.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 20 });
  return JSON.stringify(v) ?? "null";
}

/** Los bytes que mide el CHECK (`octet_length(x::text)`) de un valor JSON. */
export const bytesComoLaBase = (v: unknown): number => new TextEncoder().encode(comoJsonb(v)).length;

/** La primera columna que no cabe, como código de fallo (`demasiado_grande:<col>:<bytes>:<tope>`); null si todo cabe. */
export function columnaQueNoCabe(c: Partial<Record<ColumnaConTope, unknown>>): string | null {
  for (const col of Object.keys(TOPES_DE_LA_VERSION) as ColumnaConTope[]) {
    if (c[col] === undefined || c[col] === null) continue;
    const b = bytesComoLaBase(c[col]);
    if (b > TOPES_DE_LA_VERSION[col]) return `demasiado_grande:${col}:${b}:${TOPES_DE_LA_VERSION[col]}`;
  }
  return null;
}

/**
 * Guarda el contenido de la versión `n` (`informe_version_guardar`). Si la
 * base dice que no, el MOTIVO corto (el de la RPC o el nombre del CHECK, nunca
 * datos de nadie) para apuntarlo en la versión fallida.
 */
async function guardarContenido(
  cliente: ClienteDelServidor,
  informeId: string,
  n: number,
  contenido: Record<string, unknown>,
  /** (52) Con el secreto `preparar_carrera` (sin sesión: «Generar y entregar al recibir»); null = la sesión del entrenador. */
  secreto: string | null = null,
): Promise<{ ok: true } | { ok: false; error: string; motivo: string; sinActivar?: boolean }> {
  try {
    const { error } = await cliente.rpc(RPC_MOTOR.guardar, { p_secreto: secreto, p_informe_id: informeId, p_n: n, p_contenido: contenido });
    if (!error) return { ok: true };
    if (esSinActivar(error)) return { ok: false, error: "Falta activar el motor en la base.", motivo: "sin_activar", sinActivar: true };
    console.error(`[competiciones.${RPC_MOTOR.guardar}]`, error.code ?? "", error.message);
    return { ok: false, error: mensajeDeLaBase(error.message), motivo: motivoCorto(error) };
  } catch (e) {
    console.error(`[competiciones.${RPC_MOTOR.guardar}]`, e instanceof Error ? e.message : "error");
    return { ok: false, error: "No se pudo guardar.", motivo: "sin_respuesta" };
  }
}

/** «informe_version_guardar: version_no_abierta» → `version_no_abierta`; un CHECK → su nombre; si no, el código. */
export function motivoCorto(error: { code?: string; message: string }): string {
  const rpc = /^\s*[a-z_]+:\s*([a-z_]+)/.exec(error.message)?.[1];
  if (rpc) return rpc;
  const check = /check constraint "([a-z0-9_]+)"/i.exec(error.message)?.[1];
  if (check) return check;
  return (error.code ?? "desconocido").replace(/[^A-Za-z0-9_]/g, "").slice(0, 40) || "desconocido";
}

/**
 * El redactor de esta versión, o `null` si el informe ya llegó hoy al tope de
 * versiones con IA (o no se puede contar: entonces tampoco se gasta) y el
 * aviso que lo explica.
 */
export async function redactorConTope(cliente: ClienteDelServidor, informeId: string, dep: Dependencias): Promise<{ redactor: Redactor | null; aviso?: string }> {
  const redactor = dep.redactor();
  if (!redactor) return { redactor: null };
  const hechas = await contarVersionesConIa(cliente, informeId, `${dep.hoy()}T00:00:00Z`);
  if (!hechas.ok) return { redactor: null, aviso: "No se pudo comprobar el tope de IA de hoy: esta versión sale por reglas." };
  if (hechas.datos >= dep.topeDeVersionesConIa) {
    return { redactor: null, aviso: `Hoy ya van ${hechas.datos} versiones con IA de este informe (tope ${dep.topeDeVersionesConIa}): esta sale por reglas.` };
  }
  return { redactor };
}

/**
 * Abre la versión n+1 y la rellena con el motor. Lee la carrera del catálogo
 * (la foto se congela en la versión), el entorno, la previsión si faltan
 * los días del umbral único (D8, `usaPrevision`) y lo entregado (para
 * `cambios`). Las respuestas son las de la petición (o lo último usado) con
 * las enmiendas de respuesta encima, y los parámetros, los de las enmiendas
 * (`entradasConEnmiendas`; los de por defecto del entrenador son la fase 5).
 *
 * LA VERSIÓN ABIERTA NUNCA SE QUEDA `generando` (30-nov, Carla v4): desde que
 * `informe_version_abrir` da el número, TODA salida que no es el borrador
 * guardado la marca `error` con su motivo (`error_mensaje`, un código que
 * traduce `textoDelFallo`), también si la base rechaza el borrador. Si la
 * función muere a medias (Vercel la corta), la deja `generando` y a los
 * `MINUTOS_PARA_DAR_POR_PERDIDA` cuenta como fallida (`estaColgada`) y se
 * reintenta (`reintentar`). Con `dep.segundoPlano` (las acciones: `after`),
 * devuelve en cuanto abre la versión y la rellena después: no depende de que
 * el navegador siga abierto; la pantalla espera a que deje de `generando`.
 */
export async function generarVersion(
  cliente: ClienteDelServidor,
  coachId: string,
  informeId: string,
  motivo: MotivoDeVersion,
  opciones: { adulto?: boolean | null } = {},
  dep: Dependencias = DEPENDENCIAS,
): Promise<Resultado<Generada>> {
  if (!esUuid(informeId)) return { ok: false, error: "Falta el informe." };
  const ex = await expedienteDe(cliente, informeId);
  if (!ex.ok) return ex;
  const e = ex.datos;
  if (!e.catalogo_id) return { ok: false, error: "El informe no tiene carrera del catálogo." };

  const abierta = await llamar(cliente, RPC_MOTOR.abrir, { p_informe_id: informeId, p_motivo: motivo });
  if (!abierta.ok) return abierta;
  const n = typeof abierta.datos === "number" ? abierta.datos : Number(abierta.datos);
  if (!esN(n)) return { ok: false, error: "No se pudo abrir la versión." };

  // El tope de la IA se mira YA (es una cuenta): el aviso llega a la pantalla aunque la versión se rellene después.
  let tope: { redactor: Redactor | null; aviso?: string };
  try {
    tope = await redactorConTope(cliente, informeId, dep);
  } catch {
    tope = { redactor: null, aviso: "No se pudo comprobar el tope de IA de hoy: esta versión sale por reglas." };
  }
  // La cuota de IA del ENTRENADOR (auditoría ronda 2, R2-M2/R2-B4), además del
  // tope por informe: si la ha agotado, por reglas. Si no se puede leer, deja
  // pasar (la cuota es fail-open, ver `lib/ai/cuota.ts`).
  if (tope.redactor && dep.cuotaDeIaAgotada) {
    try {
      if (await dep.cuotaDeIaAgotada(cliente, coachId)) {
        tope = { redactor: null, aviso: "Has llegado al tope de uso de la IA de hoy: esta versión sale por reglas." };
      }
    } catch {
      // fail-open, como `comprobarCuotaIA`.
    }
  }
  const rellenar = () => rellenarVersion({ cliente, coachId, informeId, n, motivo, e, adulto: opciones.adulto, redactor: tope.redactor, aviso: tope.aviso, dep });
  if (dep.segundoPlano) {
    dep.segundoPlano(() => rellenar().catch(() => undefined));
    return { ok: true, datos: { informeId, n, conIa: tope.redactor !== null, enCurso: true, ...(tope.aviso ? { aviso: tope.aviso } : {}) } };
  }
  return rellenar();
}

/**
 * «Mi hotel» de la versión: lo ya calculado en una anterior (mismo punto, misma
 * logística) o, si no, UNA consulta a OSM (`hotel/calcular.ts`). Si falla, sin
 * bloque del hotel: la versión no se para por esto. Nunca registra el punto.
 */
async function hotelDeLaVersion(
  respuestas: RespuestasDelFormulario,
  carrera: Parameters<CalcularElHotel>[1],
  antes: readonly unknown[],
  hoy: string,
  dep: Dependencias,
): Promise<DatosDelHotel | null> {
  const punto = respuestas.hotel;
  if (!punto) return null;
  for (const a of antes) {
    const ya = esHotelDelInforme(a) ? datosDelHotelReaprovechados(a, punto, carrera) : null;
    if (ya) return ya;
  }
  if (!dep.hotel) return null;
  try {
    return await dep.hotel()(punto, carrera, hoy);
  } catch (err) {
    // G-01: sin el punto ni nada de la persona.
    console.info(JSON.stringify({ event: "competiciones.hotel_sin_calcular", motivo: err instanceof Error ? err.message.slice(0, 120) : "error" }));
    return null;
  }
}

export interface PedidoDeRellenar {
  cliente: ClienteDelServidor;
  coachId: string;
  informeId: string;
  n: number;
  motivo: MotivoDeVersion;
  e: Expediente;
  adulto: boolean | null | undefined;
  redactor: Redactor | null;
  aviso: string | undefined;
  dep: Dependencias;
  /**
   * (52) «Generar y entregar al recibir»: sin la sesión del entrenador. Guarda
   * con el secreto `preparar_carrera` y no lee lo que la RLS no le deja (las
   * enmiendas y las versiones: una versión 1 recién abierta no tiene).
   */
  secreto?: string | null;
}

/** La versión rellenada y, si se guardó como borrador, la estructura guardada (la que aprueba «al recibir»). */
export interface Rellenada {
  resultado: Resultado<Generada>;
  estructura: EstructuraDelInforme | null;
}

/** Rellena la versión `n`, ya abierta: el borrador guardado o, pase lo que pase, la versión en `error` con su motivo. Nunca lanza. */
async function rellenarVersion(x: PedidoDeRellenar): Promise<Resultado<Generada>> {
  return (await rellenarConEstructura(x)).resultado;
}

/** `rellenarVersion` con la estructura que guardó (null si falló). La usa `motor/al-recibir.ts`. Nunca lanza. */
export async function rellenarConEstructura(x: PedidoDeRellenar): Promise<Rellenada> {
  const { cliente, coachId, informeId, n, motivo, e, redactor, aviso, dep } = x;
  const secreto = x.secreto ?? null;
  // Lo gastado en la IA va también a la versión fallida: así cuenta para el tope del día.
  let gastado: { modelo: string; coste: number | null } | null = null;
  const fallarEn = async (codigo: string): Promise<Resultado<Generada>> => {
    const g = await guardarContenido(cliente, informeId, n, { estado: "error", error_mensaje: codigo.slice(0, 500), modelo: gastado?.modelo ?? null, coste_usd: gastado?.coste ?? null }, secreto);
    if (!g.ok) console.error("[competiciones.generar] no se pudo marcar la versión como fallida", informeId, n, g.motivo);
    // G-01: solo ids y claves.
    console.info(JSON.stringify({ event: "competiciones.version_fallida", informe: informeId, n, motivo, codigo, marcada: g.ok }));
    return { ok: false, error: textoDelFallo(codigo) };
  };
  const fallar = async (codigo: string): Promise<Rellenada> => ({ resultado: await fallarEn(codigo), estructura: null });

  try {
    const [carrera, entorno, enmiendas, versiones] = await Promise.all([
      leerEntradaDelCatalogo(cliente, e.catalogo_id!),
      leerEntornoDeLaCarrera(cliente, e.catalogo_id!),
      secreto ? Promise.resolve<Resultado<Enmienda[]>>({ ok: true, datos: [] }) : leerEnmiendasVigentes(cliente, informeId),
      n > 1 && !secreto ? leerVersiones(cliente, informeId) : Promise.resolve(null),
    ]);
    if (!carrera.ok || !carrera.datos) return await fallar("sin_carrera_del_catalogo");
    const vigentes = enmiendas.ok ? enmiendas.datos : [];
    // Las anteriores CON contenido que hacen falta: la última (no `n - 1`, que puede ser un `error`) y la de cada enmienda.
    const anteriores = await versionesAnteriores(cliente, informeId, n, versiones && versiones.ok ? versiones.datos : [], vigentes);
    const previa = anteriores.previa;
    const guia = e.tipo === "guia";
    const base = e.solicitud ?? previa?.entradas?.respuestas ?? e.entradas.respuestas ?? {};
    const { respuestas, parametros } = entradasConEnmiendas({ respuestas: base, parametros: null }, vigentes);
    // Los productos del catálogo que hacen falta (los elegidos y los de la carrera), en una consulta.
    // Si no se pueden leer, no se genera: unas tomas sin sus productos serían otras (G: errores tragados).
    const leidos: LecturaDelCatalogo<ProductoDeNutricion[]> = guia ? { ok: true, datos: [] } : await leerProductosDelInforme(cliente, respuestas, carrera.datos);
    if (!leidos.ok) return await fallar("sin_productos_del_catalogo");
    const adulto =
      x.adulto !== undefined && x.adulto !== null
        ? x.adulto
        : (e.adulto ?? (await adultoDelAtleta(cliente, e.athlete_id)) ?? leerAdulto(previa?.entradas) ?? leerAdulto(e.entradas));
    const hoy = dep.hoy();
    const pedido = pedidoDePrevision(carrera.datos, hoy, parametros);
    const prevision = pedido ? await dep.prevision()(pedido).catch(() => null) : null;
    // Dentro del umbral y sin previsión: que conste (sale lo típico, o nada), no un «aún no toca» tragado.
    if (pedido && !prevision) console.warn(JSON.stringify({ event: "competiciones.sin_prevision", informe: informeId, n, faltan: diasEntre(hoy, pedido.fecha) }));
    const hotel = guia ? null : await hotelDeLaVersion(respuestas, carrera.datos, [previa?.entradas?.entorno?.hotel, e.entradas.entorno?.hotel], hoy, dep);
    // Las ideas de hidratos del entrenador: solo en un personal y a quien consta adulto (X9). Nunca paran la versión.
    const biblioteca = guia || !conIdeasDelEntrenador(adulto) ? null : (await bibliotecaParaGenerar(cliente, informeId, secreto)).biblioteca;
    const entradas: EntradasDelMotor = {
      carrera: carrera.datos,
      alcance: guia ? "generico" : "personal",
      respuestas: guia ? {} : respuestas,
      adulto: guia ? null : adulto,
      parametros,
      prevision,
      entorno: entorno.ok ? entorno.datos : null,
      entornoAnterior: previa?.entradas?.entorno ?? (e.estado === "listo" ? e.entradas.entorno : null) ?? null,
      hotel,
      hoy,
      productos: leidos.datos,
      biblioteca,
    };
    // Nace sin las cifras de lo que el entrenador ya ocultó (ninguna sección las cuela): como se aprobará.
    const sinOcultas = (s: EstructuraDelInforme): EstructuraDelInforme => sinLoDeLasOcultas({ ...s, secciones: s.secciones.map((y) => ({ ...y, visible: y.visible !== false })) }, vigentes);
    // ¿Cabe en la base? Lo que no depende de la IA se mide ANTES de pagarla (las cifras, las entradas).
    const porReglas = prepararPorReglas(entradas);
    const sinIa = sinOcultas(porReglas);
    const noCabe = columnaQueNoCabe({ entradas: sinIa.entradas, entradas_ia: sinIa.entradas_ia, cifras: sinIa.cifras });
    if (noCabe) return await fallar(noCabe);
    const p: Preparada = redactor ? await preparar(entradas, redactor) : { estructura: porReglas, uso: null, rechazos: {}, conIa: false };
    const uso = p.uso;
    const coste = uso ? costeDeLaProsa(uso) : null;
    if (uso) {
      gastado = { modelo: uso.modelo, coste };
      // Si no se puede apuntar, la versión sigue (el gasto queda también en la versión: `coste_usd`, `modelo`),
      // pero el fallo se REGISTRA: tragarlo en silencio es lo que dejó el registro de gasto ciego 13 días
      // (`lib/errores-registro.ts`). Auditoría 2026-12, 02 M4.
      await dep.apuntarGasto(cliente, coachId, uso, informeId, n).catch((err: unknown) => {
        registrarError("preparar_carrera.apuntar_gasto", err, { userId: coachId, contexto: { informe: informeId, n, modelo: uso.modelo } });
      });
    }
    const estructura: EstructuraDelInforme = redactor ? sinOcultas(p.estructura) : sinIa;
    const entregada = entregadaDe(e);
    const cambios: CambiosEntreVersiones | null = entregada ? cambiosEntreVersiones(entregada, estructura) : null;
    // §3.3: las enmiendas vigentes que ya no encajan en la versión nueva (marcador cambiado, no pasa, sección fuera).
    const conflictos = conflictosAlGuardar(vigentes, anteriores.estructuraDe, estructura);
    const contenido = {
      estado: "borrador",
      entradas: estructura.entradas,
      entradas_ia: estructura.entradas_ia,
      cifras: estructura.cifras,
      secciones: estructura.secciones,
      cambios,
      validacion: p.rechazos,
      reglas_version: REGLAS_VERSION,
      motor_version: estructura.entradas.motor_version ?? null,
      clima_origen: estructura.entradas.clima?.origen ?? "tipico",
      modelo: uso?.modelo ?? null,
      coste_usd: coste,
      error_mensaje: null,
      conflictos,
    };
    const noCabeYa = columnaQueNoCabe(contenido);
    if (noCabeYa) return await fallar(noCabeYa);
    const guardada = await guardarContenido(cliente, informeId, n, contenido, secreto);
    // Si la base no la guarda (un CHECK, la versión ya no abierta…), la versión NO se queda `generando`.
    if (!guardada.ok) return guardada.sinActivar ? { resultado: { ok: false, error: guardada.error, sinActivar: true }, estructura: null } : await fallar(`guardar:${guardada.motivo}`);
    // G-01: solo ids y claves.
    console.info(JSON.stringify({ event: "competiciones.version", informe: informeId, n, motivo, con_ia: p.conIa, tope_ia: aviso !== undefined, rechazos: Object.keys(p.rechazos), conflictos: conflictos.length, coste_usd: coste }));
    return { resultado: { ok: true, datos: { informeId, n, conIa: p.conIa, ...(aviso ? { aviso } : {}) } }, estructura };
  } catch (err) {
    console.error("[competiciones.generar]", err instanceof Error ? err.message : "error");
    return fallar("fallo_del_motor");
  }
}

/* ── Reintentar y «Nueva versión» (30-nov) ───────────────────────────────── */

/**
 * «Reintentar» una versión FALLIDA: en `error`, o `generando` desde hace más
 * de `MINUTOS_PARA_DAR_POR_PERDIDA` (`estaColgada`; la base la pasa a `error`
 * con `informe_version_dar_por_fallida`, que exige al menos 5 minutos). Abre
 * otra con el mismo motivo (la de D-7, como «regenerar»: sin secreto no se
 * abre una D-7) y las mismas entradas (la petición y las enmiendas vigentes).
 * Solo la ÚLTIMA: si después hay otra, esa es la que cuenta.
 */
export async function reintentar(cliente: ClienteDelServidor, coachId: string, informeId: string, n: number, dep: Dependencias = DEPENDENCIAS): Promise<Resultado<Generada>> {
  if (!esUuid(informeId) || !esN(n)) return { ok: false, error: "Falta la versión." };
  const vs = comoResultado(await leerVersiones(cliente, informeId), "No se pudieron leer las versiones.");
  if (!vs.ok) return vs;
  const v = vs.datos.find((x) => x.n === n);
  if (!v) return { ok: false, error: "No existe esa versión." };
  if (vs.datos.some((x) => x.n > n)) return { ok: false, error: "Ya hay una versión posterior: recarga." };
  if (v.estado === "generando") {
    if (!estaColgada(v, dep.ahora())) return { ok: false, error: "Aún se está generando." };
    const r = await llamar(cliente, RPC_MOTOR.darPorFallida, { p_informe_id: informeId, p_n: n, p_minutos: MINUTOS_PARA_DAR_POR_PERDIDA });
    if (!r.ok) return r;
    if (r.datos !== true) return { ok: false, error: MOTIVOS_DE_LA_BASE.transicion_no_valida! };
  } else if (v.estado !== "error") {
    return { ok: false, error: "Esa versión no ha fallado." };
  }
  return generarVersion(cliente, coachId, informeId, v.motivo === "d7" ? "regenerar" : v.motivo, {}, dep);
}

/**
 * «NUEVA VERSIÓN» de lo entregado: las respuestas (las entregadas, que el
 * entrenador ha podido cambiar) pasan a ser la petición del expediente
 * (`informe_respuestas_nuevas`: la base exige que no haya un borrador abierto)
 * y se abre la versión siguiente. Lo entregado sigue en la fila hasta que se
 * entregue la nueva (D6). La guía no lleva respuestas: solo se regenera.
 */
export async function nuevaVersion(cliente: ClienteDelServidor, coachId: string, informeId: string, respuestas: unknown, dep: Dependencias = DEPENDENCIAS): Promise<Resultado<Generada>> {
  if (!esUuid(informeId)) return { ok: false, error: "Falta el informe." };
  const ex = await expedienteDe(cliente, informeId);
  if (!ex.ok) return ex;
  if (ex.datos.version_borrador !== null) return { ok: false, error: MOTIVOS_DE_LA_BASE.hay_borrador! };
  if (ex.datos.tipo === "guia") return generarVersion(cliente, coachId, informeId, "regenerar", {}, dep);
  const validas = validarRespuestas(respuestas ?? {});
  if (!validas) return { ok: false, error: mensajeDeRespuestasNoValidas(respuestas) };
  const r = await llamar(cliente, RPC_MOTOR.respuestasNuevas, { p_informe_id: informeId, p_respuestas: validas });
  if (!r.ok) return r;
  return generarVersion(cliente, coachId, informeId, "solicitud", {}, dep);
}

/**
 * Los productos de `productos_nutricion` que necesita UNA versión: los `ref`
 * de la respuesta `productos` y los `producto_id` de los `productos_ref` de la
 * carrera (`idsDeProductos`), en una sola consulta (`leerProductosPorId`). La
 * usan `generarVersion` y la D-7 (`regenerar-d7.ts`: relee el catálogo, así
 * una ficha corregida entra en la versión nueva, NUTRICION-TOMAS §8).
 */
export async function leerProductosDelInforme(
  cliente: ClienteDelCatalogo,
  respuestas: Pick<RespuestasDelFormulario, "productos">,
  carrera: { avituallamientos: { productos_ref?: Parameters<typeof idsDeProductos>[1] } | null },
): Promise<LecturaDelCatalogo<ProductoDeNutricion[]>> {
  return leerProductosPorId(cliente, idsDeProductos(respuestas.productos ?? [], carrera.avituallamientos?.productos_ref ?? []));
}

/** La estructura con la que se compara al arrastrar una enmienda: la de su versión o, si no la tiene, la última con contenido. */
export type AnteriorDeLaEnmienda = (versionN: number) => EstructuraDelInforme | null;

/**
 * Las versiones anteriores a `n` que necesita generar la `n`: la última CON
 * contenido (`ultimaConContenido`: la base de las respuestas y del entorno) y
 * la de cada enmienda vigente (`version_n`: los valores que el entrenador vio
 * al escribirla). Lo que no se pueda leer cae en la última con contenido.
 */
async function versionesAnteriores(
  cliente: ClienteDelServidor,
  informeId: string,
  n: number,
  versiones: readonly VersionLigera[],
  vigentes: readonly Enmienda[],
): Promise<{ previa: VersionEntera | null; estructuraDe: AnteriorDeLaEnmienda }> {
  const ultima = ultimaConContenido(versiones, n)?.n ?? null;
  const ns = [...new Set([ultima, ...vigentes.map((x) => x.version_n)])].filter((m): m is number => m !== null && m >= 1 && m < n);
  const leidas = await Promise.all(ns.map(async (m) => [m, await leerVersion(cliente, informeId, m)] as const));
  const porN = new Map(leidas.flatMap(([m, r]) => (r.ok && r.datos && r.datos.n === m ? [[m, r.datos] as const] : [])));
  const previa = ultima !== null ? (porN.get(ultima) ?? null) : null;
  const estructuraDePrevia = previa ? estructuraDe(previa) : null;
  return {
    previa,
    estructuraDe: (m) => {
      const v = porN.get(m);
      return (v ? estructuraDe(v) : null) ?? estructuraDePrevia;
    },
  };
}

/**
 * Los ids de las enmiendas en conflicto en la versión nueva (§3.3): las que
 * no se pueden aplicar encima (b, c) y las que, frente a la versión con la
 * que se comparan (`anterior`: la suya o la última con contenido, nunca una
 * en `error`), usan un marcador que cambió (a). Sin anterior, solo aplicarlas.
 */
export function conflictosAlGuardar(enmiendas: readonly Enmienda[], anterior: AnteriorDeLaEnmienda, nueva: EstructuraDelInforme): string[] {
  const ids = aplicarEnmiendas(nueva, enmiendas).conflictos.map((x) => x.id);
  const grupos = new Map<EstructuraDelInforme, Enmienda[]>();
  for (const x of enmiendas) {
    const a = anterior(x.version_n);
    if (a) grupos.set(a, [...(grupos.get(a) ?? []), x]);
  }
  for (const [a, xs] of grupos) ids.push(...conflictosAlArrastrar(xs, a, nueva).map((x) => x.id));
  return [...new Set(ids)];
}

function leerAdulto(entradas: EntradasDelInforme | null | undefined): boolean | null {
  const a = entradas?.atleta?.adulto;
  return typeof a === "boolean" ? a : null;
}

async function adultoDelAtleta(cliente: ClienteDelServidor, athleteId: string | null): Promise<boolean | null> {
  if (!athleteId) return null;
  try {
    const { data } = await cliente.from("athletes").select("birthdate").eq("id", athleteId).maybeSingle();
    return adultoDesde(typeof data?.birthdate === "string" ? data.birthdate : null);
  } catch {
    return null;
  }
}

/* ── La biblioteca de ideas de hidratos (A6) ─────────────────────────────── */

/**
 * «Generar y entregar al recibir», SIN sesión: la tabla no se puede leer (sin
 * `anon`); esta RPC, con el secreto `preparar_carrera`, da el `contenido` de
 * la «por defecto» `aprobada` del entrenador del informe, o null. Mientras no
 * exista en la base, la del sistema (con un registro).
 */
export const RPC_BIBLIOTECA_AL_RECIBIR = "informe_auto_biblioteca";

export type OrigenDeLaBiblioteca = "informe" | "por_defecto" | "sistema";

export interface BibliotecaDeLaVersion {
  /** null = la del sistema (no se copia: los parámetros de por defecto ya la llevan). */
  biblioteca: Biblioteca | null;
  origen: OrigenDeLaBiblioteca;
}

const DEL_SISTEMA: BibliotecaDeLaVersion = { biblioteca: null, origen: "sistema" };

/** Cae a la del sistema con un registro (G-01: solo ids y claves). */
function aLaDelSistema(informeId: string, motivo: string): BibliotecaDeLaVersion {
  console.info(JSON.stringify({ event: "competiciones.biblioteca_del_sistema", informe: informeId, motivo }));
  return DEL_SISTEMA;
}

/** El `contenido` de la base, por el borde (`validarBiblioteca`): la base solo mira la forma. */
function bibliotecaValida(contenido: unknown, informeId: string, origen: Exclude<OrigenDeLaBiblioteca, "sistema">): BibliotecaDeLaVersion | null {
  const v = validarBiblioteca(contenido);
  if (v.ok) return { biblioteca: v.biblioteca, origen };
  console.info(JSON.stringify({ event: "competiciones.biblioteca_no_valida", informe: informeId, origen, motivos: v.motivos.slice(0, 5).map((m) => m.clave) }));
  return null;
}

/**
 * Qué biblioteca de ideas lleva una versión NUEVA (PLAN-INTEGRACION-PABLO §4
 * A6): la del informe (`informes_carrera.biblioteca_id`, si sigue `aprobada`),
 * si no la «por defecto» `aprobada` del entrenador, si no la del sistema. Con
 * `secreto` («al recibir», sin sesión) solo la «por defecto» o la del sistema
 * (`RPC_BIBLIOTECA_AL_RECIBIR`). Lo aprobado no la vuelve a leer: lleva su
 * copia, y la D-7 y la D-2 rehacen con ella. Nunca lanza: sin la migración
 * 54 (o si algo falla), la del sistema y un registro.
 */
export async function bibliotecaParaGenerar(cliente: ClienteDelServidor, informeId: string, secreto: string | null = null): Promise<BibliotecaDeLaVersion> {
  try {
    if (secreto) {
      const { data, error } = await cliente.rpc(RPC_BIBLIOTECA_AL_RECIBIR, { p_secreto: secreto, p_informe_id: informeId });
      if (error) return aLaDelSistema(informeId, esSinActivar(error) ? "al_recibir_sin_activar" : `al_recibir:${error.code ?? "error"}`);
      return data ? (bibliotecaValida(data, informeId, "por_defecto") ?? aLaDelSistema(informeId, "no_valida")) : DEL_SISTEMA;
    }
    const fila = await cliente.from("informes_carrera").select("biblioteca_id").eq("id", informeId).maybeSingle();
    if (fila.error) return aLaDelSistema(informeId, esSinActivar(fila.error) ? "sin_activar" : `informe:${fila.error.code ?? "error"}`);
    const elegida = (fila.data as { biblioteca_id?: unknown } | null)?.biblioteca_id;
    if (typeof elegida === "string" && esUuid(elegida)) {
      const una = await leerBiblioteca(cliente, elegida);
      if (una.ok && una.datos?.estado === "aprobada") {
        const b = bibliotecaValida(una.datos.contenido, informeId, "informe");
        if (b) return b;
      } else {
        // Retirada, de otro o no se pudo leer: la «por defecto» (y se registra).
        const motivo = !una.ok ? (una.sinActivar ? "sin_activar" : "lectura") : (una.datos?.estado ?? "no_encontrada");
        console.info(JSON.stringify({ event: "competiciones.biblioteca_del_informe_no_vale", informe: informeId, motivo }));
      }
    }
    const defecto = await leerBibliotecaPorDefecto(cliente);
    if (!defecto.ok) return aLaDelSistema(informeId, defecto.sinActivar ? "sin_activar" : "por_defecto:lectura");
    if (!defecto.datos) return DEL_SISTEMA;
    return bibliotecaValida(defecto.datos.contenido, informeId, "por_defecto") ?? aLaDelSistema(informeId, "no_valida");
  } catch (err) {
    return aLaDelSistema(informeId, err instanceof Error ? `fallo:${err.name}` : "fallo");
  }
}

/** Una biblioteca que se puede elegir en Lanzar y en la revisión (solo `aprobada`). */
export interface OpcionDeBiblioteca {
  id: string;
  nombre: string;
  version: number;
  por_defecto: boolean;
}

/** El selector «Ideas de hidratos»: las aprobadas y la elegida en el informe (null = la por defecto). */
export interface BibliotecasParaElegir {
  opciones: OpcionDeBiblioteca[];
  elegida: string | null;
}

/**
 * Lo que pinta el selector «Ideas de hidratos: [por defecto ▾]». null = no
 * hay nada que elegir (sin la migración 54, sin aprobadas o sin poder leer):
 * el selector no sale y el motor usa la por defecto o la del sistema.
 */
export async function bibliotecasParaElegir(cliente: ClienteDelServidor, informeId: string | null = null): Promise<BibliotecasParaElegir | null> {
  try {
    const lista = await leerBibliotecas(cliente);
    if (!lista.ok) return null;
    const opciones = lista.datos.filter((b) => b.estado === "aprobada").map(({ id, nombre, version, por_defecto }) => ({ id, nombre, version, por_defecto }));
    if (opciones.length === 0) return null;
    let elegida: string | null = null;
    if (informeId && esUuid(informeId)) {
      const fila = await cliente.from("informes_carrera").select("biblioteca_id").eq("id", informeId).maybeSingle();
      const id = fila.error ? null : (fila.data as { biblioteca_id?: unknown } | null)?.biblioteca_id;
      elegida = typeof id === "string" && opciones.some((o) => o.id === id) ? id : null;
    }
    return { opciones, elegida };
  } catch {
    return null;
  }
}

const NO_SE_PUEDE_ASIGNAR: Partial<Record<FalloDeBiblioteca, string>> = {
  sin_activar: "Falta activar las bibliotecas en la base.",
  no_es_tuya: "Esa biblioteca no es tuya.",
  no_valida: "Esa biblioteca no está aprobada.",
  no_aprobada: "Esa biblioteca no está aprobada.",
};

/**
 * Cambia la biblioteca de ideas de UN informe (null = la por defecto) y abre
 * otra versión `parametros` con su copia (PLAN-INTEGRACION-PABLO §4 A6). Lo ya
 * aprobado no cambia. La guarda de la base: solo una `aprobada` suya.
 */
export async function cambiarBiblioteca(
  cliente: ClienteDelServidor,
  coachId: string,
  informeId: string,
  bibliotecaId: string | null,
  dep: Dependencias = DEPENDENCIAS,
): Promise<Resultado<Generada>> {
  if (!esUuid(informeId)) return { ok: false, error: "Falta el informe." };
  if (bibliotecaId !== null && !esUuid(bibliotecaId)) return { ok: false, error: "Elige la biblioteca." };
  const a = await asignarBibliotecaAlInforme(cliente, informeId, bibliotecaId);
  if (!a.ok) return { ok: false, error: NO_SE_PUEDE_ASIGNAR[a.motivo] ?? "No se pudo cambiar la biblioteca.", ...(a.sinActivar ? { sinActivar: true } : {}) };
  return generarVersion(cliente, coachId, informeId, "parametros", {}, dep);
}

/* ── Lanzar ───────────────────────────────────────────────────────────────── */

/**
 * A quién va. El EXTERNO (VALIDACION-DATOS §2 y §6) lleva su tramo de edad
 * (con menos de 14, no hay externo) y la casilla del entrenador «Esta persona
 * me lo ha pedido y la he informado» (`informado`); a la base van el tramo y
 * la versión vigente de la casilla (`aviso`), que la exige y la guarda
 * (migración 20261129150000).
 */
export type DestinoDelLanzar =
  | { tipo: "atleta"; athlete_id: string }
  | { tipo: "externo"; etiqueta: string; edad: EdadAdmitida; aviso: typeof VERSION_AVISO_DEL_EXTERNO }
  | { tipo: "guia" };

/** Lo que manda Lanzar (`validarDestino` lo convierte en `DestinoDelLanzar`). */
export type DestinoPedido =
  | { tipo: "atleta"; athlete_id: string }
  | { tipo: "externo"; etiqueta: string; edad: EdadDelExterno | null; informado: boolean }
  | { tipo: "guia" };

export interface PedidoDeLanzar {
  destino: DestinoPedido;
  catalogoId: string;
  respuestas: unknown;
  adulto: boolean | null;
  /** La biblioteca de ideas de hidratos de este informe; null o ausente = la por defecto (A6). */
  bibliotecaId?: string | null;
}

/** Valida el destino: un atleta (uuid), una etiqueta corta sin correo ni teléfono (D4) o la guía. */
export function validarDestino(d: unknown): DestinoDelLanzar | string {
  const o = d as Partial<{ tipo: string; athlete_id: string; etiqueta: string; edad: string; informado: boolean }> | null;
  if (!o || typeof o !== "object") return "Falta a quién va.";
  if (o.tipo === "guia") return { tipo: "guia" };
  if (o.tipo === "atleta") return esUuid(o.athlete_id) ? { tipo: "atleta", athlete_id: o.athlete_id } : "Elige un atleta.";
  if (o.tipo === "externo") {
    const etiqueta = typeof o.etiqueta === "string" ? o.etiqueta.trim().replace(/\s+/g, " ") : "";
    if (!etiqueta) return "Ponle una etiqueta.";
    if (largo(etiqueta) > TOPES.etiqueta) return `La etiqueta, como mucho ${TOPES.etiqueta} caracteres.`;
    // La misma regla que la base (`private.informe_texto_corto_valido`).
    if (rechazosDelTextoCorto(etiqueta).length > 0) return "La etiqueta no lleva correo, teléfono ni enlaces.";
    if (o.edad === "menos_de_14") return SIN_EXTERNO_MENOR_DE_14;
    if (!esEdadAdmitida(o.edad)) return "Elige su edad.";
    if (o.informado !== true) return MOTIVOS_DE_LA_BASE.sin_aviso_del_externo!;
    return { tipo: "externo", etiqueta, edad: o.edad, aviso: VERSION_AVISO_DEL_EXTERNO };
  }
  return "Falta a quién va.";
}

export async function lanzar(cliente: ClienteDelServidor, coachId: string, p: PedidoDeLanzar, dep: Dependencias = DEPENDENCIAS): Promise<Resultado<Generada>> {
  const destino = validarDestino(p.destino);
  if (typeof destino === "string") return { ok: false, error: destino };
  if (!esUuid(p.catalogoId)) return { ok: false, error: "Elige la carrera." };
  const bibliotecaId = destino.tipo === "guia" ? null : (p.bibliotecaId ?? null);
  if (bibliotecaId !== null && !esUuid(bibliotecaId)) return { ok: false, error: "Elige la biblioteca." };
  const respuestas = destino.tipo === "guia" ? {} : validarRespuestas(p.respuestas ?? {});
  if (!respuestas) return { ok: false, error: mensajeDeRespuestasNoValidas(p.respuestas) };
  // El externo: el tramo de edad manda (la base exige que cuadren).
  const adulto = destino.tipo === "guia" ? null : destino.tipo === "externo" ? adultoDeLaEdad(destino.edad) : typeof p.adulto === "boolean" ? p.adulto : null;
  const r = await llamar(cliente, RPC_MOTOR.lanzar, { p_destino: destino, p_catalogo_id: p.catalogoId, p_respuestas: respuestas, p_adulto: adulto });
  if (!r.ok) return r;
  const id = typeof r.datos === "string" ? r.datos : (r.datos as { id?: unknown } | null)?.id;
  if (!esUuid(id)) return { ok: false, error: "No se pudo crear el informe." };
  // La biblioteca elegida se apunta ANTES de generar; si no se puede, va la por defecto y se avisa.
  const asignada = bibliotecaId ? await asignarBibliotecaAlInforme(cliente, id, bibliotecaId) : null;
  const g = await generarVersion(cliente, coachId, id, "solicitud", destino.tipo === "atleta" ? {} : { adulto }, dep);
  if (!asignada || asignada.ok || !g.ok) return g;
  const aviso = `${NO_SE_PUEDE_ASIGNAR[asignada.motivo] ?? "No se pudo usar esa biblioteca."} Va la por defecto.`;
  return { ok: true, datos: { ...g.datos, aviso: g.datos.aviso ? `${g.datos.aviso} ${aviso}` : aviso } };
}

/* ── Revisar y enmendar ───────────────────────────────────────────────────── */

/** Toma la revisión (cerrojo, `en_revision`) si la versión aún es borrador. */
async function tomarSiHaceFalta(cliente: ClienteDelServidor, v: VersionEntera): Promise<Resultado<unknown>> {
  if (v.estado !== "borrador") return { ok: true, datos: null };
  const r = await llamar(cliente, RPC_MOTOR.tomar, { p_informe_id: v.informe_id, p_n: v.n });
  if (r.ok && (r.datos as { mia?: unknown } | null)?.mia === false) return { ok: false, error: "La está revisando otro entrenador." };
  return r;
}

/**
 * Valida el fondo con `validarEnmienda` (motor/enmiendas.ts) y la guarda por
 * la RPC (que comprueba la forma; `antes` y el autor los pone la base).
 */
async function enmendar(cliente: ClienteDelServidor, informeId: string, n: number, ruta: string, despues: unknown): Promise<Resultado<null>> {
  const ve = await versionEditable(cliente, informeId, n);
  if (!ve.ok) return ve;
  const veredicto = validarEnmienda(ruta, despues, ve.datos.estructura);
  if (!veredicto.ok) {
    const r = veredicto.motivo === "fuera_de_rango" ? rangoDeLaRuta(ruta) : null;
    return { ok: false, error: r ? `Entre ${r.min} y ${r.max}.` : (MOTIVOS_DE_LA_ENMIENDA[veredicto.motivo] ?? "Esa enmienda no vale."), rechazos: veredicto.rechazos };
  }
  const t = await tomarSiHaceFalta(cliente, ve.datos.version);
  if (!t.ok) return t;
  const r = await llamar(cliente, RPC_MOTOR.enmendar, { p_informe_id: informeId, p_n: n, p_ruta: ruta, p_despues: despues, p_motivo: null });
  return r.ok ? { ok: true, datos: null } : r;
}

function rangoDeLaRuta(ruta: string): { min: number; max: number } | null {
  const [, regla, clave] = ruta.split(".");
  return regla && clave ? (rangoEditable(regla.toUpperCase(), clave)?.rango ?? null) : null;
}

/** Cambia el texto de una sección (D3: sus cifras, solo las que ya están o como marcador). */
export async function enmendarTexto(cliente: ClienteDelServidor, informeId: string, n: number, clave: string, texto: string): Promise<Resultado<null>> {
  if (!esUuid(informeId) || !esN(n) || !CLAVE.test(clave)) return { ok: false, error: "Falta la sección." };
  const limpio = texto.trim();
  if (!limpio) return { ok: false, error: "El texto está vacío." };
  return enmendar(cliente, informeId, n, `texto.${clave}`, limpio);
}

/** La nota del entrenador. Vacía = se retira la que hubiera (la base no admite una nota vacía). */
export async function enmendarNota(cliente: ClienteDelServidor, informeId: string, n: number, texto: string): Promise<Resultado<null>> {
  if (!esUuid(informeId) || !esN(n)) return { ok: false, error: "Falta el informe." };
  const limpio = texto.trim();
  if (!limpio) {
    const ens = await leerEnmiendasVigentes(cliente, informeId);
    if (!ens.ok) return ens;
    const nota = ens.datos.find((x) => x.ruta === RUTA_DE_LA_NOTA);
    return nota ? retirarEnmienda(cliente, nota.id) : { ok: true, datos: null };
  }
  const r = await enmendar(cliente, informeId, n, RUTA_DE_LA_NOTA, limpio);
  return r.ok || r.error !== MOTIVOS_DE_LA_ENMIENDA.no_pasa_el_validador ? r : { ...r, error: "La nota no pasa el validador." };
}

/** Oculta o enseña una sección (solo las ocultables de `SECCIONES`). */
export async function ocultarSeccion(cliente: ClienteDelServidor, informeId: string, n: number, clave: string, oculta: boolean): Promise<Resultado<null>> {
  if (!esUuid(informeId) || !esN(n) || !CLAVE.test(clave)) return { ok: false, error: "Falta la sección." };
  return enmendar(cliente, informeId, n, `ocultar.${clave}`, oculta === true);
}

/** Cambia una respuesta de la persona (D2): enmienda y versión nueva con el recálculo. */
export async function cambiarRespuesta(cliente: ClienteDelServidor, coachId: string, informeId: string, n: number, clave: string, valor: unknown, dep: Dependencias = DEPENDENCIAS): Promise<Resultado<Generada>> {
  if (!esUuid(informeId) || !esN(n) || !CLAVE.test(clave)) return { ok: false, error: "Falta la respuesta." };
  if (valor === null || valor === undefined) return { ok: false, error: "Esa respuesta no vale." };
  const e = await enmendar(cliente, informeId, n, `respuesta.${clave}`, valor);
  if (!e.ok) return e;
  return generarVersion(cliente, coachId, informeId, "respuestas", {}, dep);
}

/**
 * «Mi hotel» (`respuestas.hotel`, hotel/respuesta.ts): de lo que escribe el
 * entrenador (un punto, un enlace de un mapa o una dirección, que se busca
 * cerca de la carrera: `buscarElHotel`) al PUNTO redondeado, y con él la
 * enmienda y la versión nueva. Lo escrito no se guarda ni se registra.
 */
export async function cambiarHotel(
  cliente: ClienteDelServidor,
  coachId: string,
  informeId: string,
  n: number,
  texto: string,
  dep: Dependencias = DEPENDENCIAS,
  buscar: (texto: string, carrera: Parameters<typeof buscarElHotel>[1]) => Promise<BusquedaDelHotel> = buscarElHotel,
): Promise<Resultado<Generada>> {
  if (!esUuid(informeId) || !esN(n) || typeof texto !== "string") return { ok: false, error: "Falta el informe." };
  const ex = await expedienteDe(cliente, informeId);
  if (!ex.ok) return ex;
  if (!ex.datos.catalogo_id) return { ok: false, error: "El informe no tiene carrera del catálogo." };
  const carrera = await leerEntradaDelCatalogo(cliente, ex.datos.catalogo_id);
  if (!carrera.ok || !carrera.datos) return { ok: false, error: "No se pudo leer la carrera." };
  const b = await buscar(texto, carrera.datos);
  if (!b.ok) return { ok: false, error: b.error };
  return cambiarRespuesta(cliente, coachId, informeId, n, CLAVE_DEL_HOTEL, b.punto, dep);
}

/** La carrera del catálogo de un informe (para buscar su hotel cerca y pintar su mapita). */
async function carreraDelInforme(cliente: ClienteDelServidor, informeId: string) {
  if (!esUuid(informeId)) return { ok: false as const, error: "Falta el informe." };
  const ex = await expedienteDe(cliente, informeId);
  if (!ex.ok) return ex;
  if (!ex.datos.catalogo_id) return { ok: false as const, error: "El informe no tiene carrera del catálogo." };
  const carrera = await leerEntradaDelCatalogo(cliente, ex.datos.catalogo_id);
  if (!carrera.ok || !carrera.datos) return { ok: false as const, error: "No se pudo leer la carrera." };
  return { ok: true as const, datos: carrera.datos };
}

/** La fila de 1 búsqueda por segundo de esta instancia (política de Nominatim). */
const FILA_DEL_HOTEL = { siguiente: 0 };

/**
 * «Buscar» del editor del hotel (1-dic, la búsqueda INTERACTIVA): hasta cinco sitios
 * cerca de la carrera del informe, con el punto ya redondeado y la distancia a la
 * salida (`buscarCandidatos`). Lo escrito no se guarda ni se registra; el entrenador
 * toca uno, lo ajusta en el mapa y guarda SOLO el punto (`cambiarHotel` con «lat, lon»).
 */
export async function candidatosDelHotel(
  cliente: ClienteDelServidor,
  informeId: string,
  texto: string,
  buscar: (texto: string, carrera: Parameters<typeof buscarCandidatos>[1]) => Promise<CandidatosDelHotel> = (t, c) => conUnaPorSegundo(() => buscarCandidatos(t, c), FILA_DEL_HOTEL),
): Promise<Resultado<CandidatoDelHotel[]>> {
  if (typeof texto !== "string") return { ok: false, error: "Falta lo que buscar." };
  const c = await carreraDelInforme(cliente, informeId);
  if (!c.ok) return c;
  const r = await buscar(texto, c.datos);
  return r.ok ? { ok: true, datos: r.candidatos } : { ok: false, error: r.error };
}

/** El mapita del hotel de un informe: los planos de la base PROPIA de su carrera y desde dónde se mide. */
export async function mapaDelHotel(cliente: ClienteDelServidor, informeId: string): Promise<Resultado<{ planos: PlanoParaPintar[]; referencia: PuntoDeReferencia | null }>> {
  const c = await carreraDelInforme(cliente, informeId);
  if (!c.ok) return c;
  const e = c.datos;
  const m = await leerLoDelMapa(cliente, e.clave, e.edicion);
  const planos = m.error || !m.mapaBase ? [] : planosParaElHotel({ extra: m.extra, mapaBase: m.mapaBase, triatlon: e.deporte === "triathlon", logistica: e.logistica });
  return { ok: true, datos: { planos, referencia: desdeDondeSeMide(e) } };
}

/** Quita el hotel que puso el ENTRENADOR (retira su enmienda) y genera otra versión. El de la petición no se quita aquí. */
export async function quitarHotel(cliente: ClienteDelServidor, coachId: string, informeId: string, dep: Dependencias = DEPENDENCIAS): Promise<Resultado<Generada>> {
  if (!esUuid(informeId)) return { ok: false, error: "Falta el informe." };
  const ens = await leerEnmiendasVigentes(cliente, informeId);
  if (!ens.ok) return ens;
  const suyas = ens.datos.filter((x) => x.ruta === `respuesta.${CLAVE_DEL_HOTEL}`);
  if (suyas.length === 0) return { ok: false, error: "El hotel viene de la petición: no se quita desde aquí." };
  for (const x of suyas) {
    const r = await retirarEnmienda(cliente, x.id);
    if (!r.ok) return r;
  }
  return generarVersion(cliente, coachId, informeId, "respuestas", {}, dep);
}

/**
 * Cambia VARIAS respuestas a la vez (las dos de la cafeína: §5 de
 * NUTRICION-TOMAS) con UNA versión nueva: una enmienda por respuesta, en
 * orden, y después el recálculo. Si una no vale, se para ahí (las anteriores
 * quedan enmendadas sobre la misma versión abierta y entran en la siguiente).
 */
export async function cambiarRespuestas(
  cliente: ClienteDelServidor,
  coachId: string,
  informeId: string,
  n: number,
  cambios: Readonly<Record<string, unknown>>,
  dep: Dependencias = DEPENDENCIAS,
): Promise<Resultado<Generada>> {
  const claves = Object.keys(cambios);
  if (!esUuid(informeId) || !esN(n) || claves.length === 0 || claves.length > 4 || claves.some((k) => !CLAVE.test(k))) return { ok: false, error: "Falta la respuesta." };
  for (const clave of claves) {
    const valor = cambios[clave];
    if (valor === null || valor === undefined) return { ok: false, error: "Esa respuesta no vale." };
    const e = await enmendar(cliente, informeId, n, `respuesta.${clave}`, valor);
    if (!e.ok) return e;
  }
  return generarVersion(cliente, coachId, informeId, "respuestas", {}, dep);
}

/**
 * Cambia un parámetro de una regla dentro de su `rango_editable` (D2):
 * enmienda y versión nueva. `valor` con la forma del de por defecto: un
 * número, un `{min, max}` (las bandas de R1) o un objeto por distancia de
 * `{min, max}` (los días de R5, el % de FTP de R9); lo valida `validarEnmienda`.
 */
export async function cambiarParametro(
  cliente: ClienteDelServidor,
  coachId: string,
  informeId: string,
  n: number,
  regla: string,
  clave: string,
  valor: unknown,
  dep: Dependencias = DEPENDENCIAS,
): Promise<Resultado<Generada>> {
  if (!esUuid(informeId) || !esN(n) || !/^[A-Z]{1,2}\d{0,2}$/.test(regla) || !CLAVE.test(clave)) return { ok: false, error: "Falta el parámetro." };
  if (!rangoEditable(regla, clave)) return { ok: false, error: MOTIVOS_DE_LA_ENMIENDA.parametro_no_editable! };
  if (valor === null || valor === undefined) return { ok: false, error: "Ese valor no vale." };
  const e = await enmendar(cliente, informeId, n, `parametro.${regla.toLowerCase()}.${clave}`, valor);
  if (!e.ok) return e;
  return generarVersion(cliente, coachId, informeId, "parametros", {}, dep);
}

export async function retirarEnmienda(cliente: ClienteDelServidor, enmiendaId: string): Promise<Resultado<null>> {
  if (!esUuid(enmiendaId)) return { ok: false, error: "Falta la enmienda." };
  const r = await llamar(cliente, RPC_MOTOR.retirar, { p_id: enmiendaId });
  return r.ok ? { ok: true, datos: null } : r;
}

/** «Mantener» una enmienda en conflicto: se vuelve a validar contra ESTA versión y se enmienda otra vez (la base retira la vieja de esa ruta). */
export async function mantenerEnmienda(cliente: ClienteDelServidor, informeId: string, n: number, enmiendaId: string): Promise<Resultado<null>> {
  if (!esUuid(informeId) || !esN(n) || !esUuid(enmiendaId)) return { ok: false, error: "Falta la enmienda." };
  const ens = await leerEnmiendasVigentes(cliente, informeId);
  if (!ens.ok) return ens;
  const vieja = ens.datos.find((x) => x.id === enmiendaId);
  if (!vieja) return { ok: false, error: "Esa enmienda ya no está." };
  const tipo = vieja.ruta.split(".")[0];
  if (tipo === "respuesta" || tipo === "parametro") return { ok: false, error: "Esa enmienda no se puede mantener." };
  return enmendar(cliente, informeId, n, vieja.ruta, vieja.despues);
}

/* ── Revisar y aprobar ────────────────────────────────────────────────────── */

export interface Revision {
  version: VersionEntera;
  /** La estructura FINAL (las enmiendas vigentes encima); `null` si la versión no tiene contenido. */
  estructura: EstructuraDelInforme | null;
  secciones: SeccionDelInforme[];
  conflictos: ConflictoDeEnmienda[];
  /** La validación entera de la estructura final (§3.3); `null` sin contenido. */
  validacion: ValidacionFinal | null;
  enmiendas: Enmienda[];
}

/** Lo que se aprobaría: la versión con las enmiendas vigentes y su validación final (§3.3). */
export async function revisar(cliente: ClienteDelServidor, informeId: string, n: number): Promise<Resultado<Revision>> {
  const v = await versionDe(cliente, informeId, n);
  if (!v.ok) return v;
  const ens = await leerEnmiendasVigentes(cliente, informeId);
  if (!ens.ok) return ens;
  return { ok: true, datos: revisionDe(v.datos, ens.datos) };
}

export function revisionDe(version: VersionEntera, enmiendas: readonly Enmienda[]): Revision {
  const vigentes = enmiendas.filter(esVigente);
  const e = estructuraDe(version);
  if (!e) return { version, estructura: null, secciones: version.secciones ?? [], conflictos: [], validacion: null, enmiendas: vigentes };
  const { estructura, validacion } = validacionFinal(e, vigentes);
  return { version, estructura, secciones: estructura.secciones, conflictos: validacion.conflictos, validacion, enmiendas: vigentes };
}

/** Lo que cambió frente a lo entregado, si es material (D1) y qué haría la D-7 con ello. */
export interface ResumenDeCambios {
  cambios: CambiosEntreVersiones | null;
  material: boolean;
  motivos: CambioMaterial[];
  /** Solo en una versión de D-7: qué haría el cron con el modo elegido (`decisionDeLaD7`). */
  d7: DecisionDeLaD7 | null;
}

export function resumenDeCambios(version: Pick<VersionEntera, "cambios" | "motivo"> & { entradas?: VersionEntera["entradas"] }, validacion: ValidacionFinal | null, modo: ModoD7 | null): ResumenDeCambios {
  const cambios = (version.cambios as CambiosEntreVersiones | null) ?? null;
  const bruto = cambioMaterial(cambios ?? { clima: null, carrera_cambio: false }, {
    conflictos: validacion?.conflictos.length ?? 0,
    rechazos: Object.keys(validacion?.rechazos ?? {}).length,
  });
  // La misma tolerancia del ritmo que la D-2 y el cron de la D-7 (`sinElRitmoMenor`).
  const { material, motivos } = sinElRitmoMenor(cambios, bruto.motivos, toleranciaDelRitmo(version.entradas?.parametros));
  return { cambios, material, motivos, d7: version.motivo === "d7" && modo ? decisionDeLaD7(modo, material) : null };
}

export async function aprobar(cliente: ClienteDelServidor, informeId: string, n: number, d7Modo: ModoD7): Promise<Resultado<{ hash: string }>> {
  if (!esUuid(informeId) || !esN(n)) return { ok: false, error: "Falta la versión." };
  if (!(MODOS_D7 as readonly string[]).includes(d7Modo)) return { ok: false, error: "Elige el modo de la D-7." };
  const r = await revisar(cliente, informeId, n);
  if (!r.ok) return r;
  const { version, estructura, validacion } = r.datos;
  if (!esEditable(version.estado)) return { ok: false, error: "Esta versión no está por aprobar." };
  if (!estructura || !validacion) return { ok: false, error: "Esta versión no tiene contenido." };
  const c = validacion.conflictos.length;
  if (c > 0) return { ok: false, error: `${c} ${c === 1 ? "enmienda en conflicto" : "enmiendas en conflicto"}.` };
  if (Object.keys(validacion.rechazos).length > 0) return { ok: false, error: "Algún texto no pasa el validador." };
  if (!validacion.entradasIaLimpias) return { ok: false, error: "La estructura final no vale." };
  const hash = huella(estructura);
  const final = {
    ...estructura,
    cambios: version.cambios,
    clima_origen: version.clima_origen ?? "tipico",
    modelo: version.modelo,
    coste_usd: version.coste_usd,
    reglas_version: version.reglas_version,
  };
  const a = await llamar(cliente, RPC_MOTOR.aprobar, { p_informe_id: informeId, p_n: n, p_final: final, p_hash: hash, p_d7_modo: d7Modo });
  if (a.ok) return { ok: true, datos: { hash } };
  // Desde la 34 la base exige que lo final sea la versión con las enmiendas: si ocultar una sección quitó
  // frases de otra (`sinCifrasDeOcultas`) y la versión nació antes, no coincide. Una versión nueva nace limpia.
  const base = estructuraDe(version);
  if (a.error === MOTIVOS_DE_LA_BASE.final_no_valido && base && sinLoDeLasOcultas(base, r.datos.enmiendas) !== base) {
    return { ...a, error: "Al ocultar una sección cambió el texto de otra: regenera la versión para aprobarla." };
  }
  return a;
}

/* ── Entregar ─────────────────────────────────────────────────────────────── */

export interface ResultadoDeEntregar {
  canal: Canal;
  resultado: ResultadoDeEntrega;
}

/**
 * Entrega la versión aprobada por cada canal (§5.4): Nexo = push al atleta;
 * en una petición pública (sin atleta), `nexo` es «En su enlace»: la ve con su
 * enlace personal, sin push ni correo (resultado `sin_proveedor`, migración 41);
 * PDF = lo guarda el entrenador desde `/competiciones/[id]/imprimir` y lo
 * apunta aquí; correo = lo manda el entrenador desde su buzón y lo apunta aquí
 * («Marcar como enviado por correo»: nada sale del servidor; resultado
 * `enviado_por_entrenador`, migración 44: la guía, el externo o el atleta). Cada canal deja su fila en
 * `informes_carrera_entregas`, y la base copia la versión a la fila.
 *
 * EL ORDEN EN NEXO: el push va DESPUÉS de que `informe_entregar` funcione,
 * nunca antes (si no, la persona podría recibir «está listo» de algo que no
 * tiene). La base pide el resultado del aviso al entregar y la fila de entrega
 * solo se añade (no hay «pendiente» ni se corrige), así que: se apunta el
 * resultado que se sabe SIN mandar nada (sin VAPID o sin suscripciones, ya es
 * el definitivo; con suscripciones, «ok»), y luego se manda. Si el envío
 * falla, se añade una segunda fila con «fallo» para el mismo canal (la base la
 * admite: es la misma versión entregada y no la vuelve a copiar).
 */
export async function entregar(cliente: ClienteDelServidor, informeId: string, n: number, canales: readonly Canal[], dep: Dependencias = DEPENDENCIAS): Promise<Resultado<ResultadoDeEntregar[]>> {
  if (!esUuid(informeId) || !esN(n)) return { ok: false, error: "Falta la versión." };
  const unicos = [...new Set(canales)].filter((c): c is Canal => c === "nexo" || c === "pdf" || c === "correo");
  if (unicos.length === 0) return { ok: false, error: "Elige al menos un canal." };
  const ex = await expedienteDe(cliente, informeId);
  if (!ex.ok) return ex;
  const e = ex.datos;
  const vs = comoResultado(await leerVersiones(cliente, informeId), "No se pudieron leer las versiones.");
  if (!vs.ok) return vs;
  const vigente = versionVigente(vs.datos);
  if (!vigente || vigente.n !== n) return { ok: false, error: "Esa versión no es la aprobada." };
  const fuera: ResultadoDeEntregar[] = [];
  for (const canal of unicos) {
    let resultado: ResultadoDeEntrega;
    if (canal === "nexo" && !e.athlete_id) {
      // Una petición pública (migración 41): «En su enlace». Pasa a la fila y la persona la ve con
      // su enlace personal; no hay a quién mandar un push ni correo (`sin_proveedor`).
      if (destinatarioDe(e, new Map()).tipo !== "peticion") return { ok: false, error: "Nexo solo para atletas con la app." };
      resultado = "sin_proveedor";
    } else if (canal === "nexo" && e.athlete_id) {
      const aviso = await dep.avisarAtleta(cliente, e.athlete_id, informeId, nombreDeLaCarrera(e));
      const r = await llamar(cliente, RPC_MOTOR.entregar, { p_secreto: null, p_informe_id: informeId, p_n: n, p_canal: canal, p_resultado: aviso.resultado });
      if (!r.ok) return r;
      resultado = aviso.enviar ? await aviso.enviar() : aviso.resultado;
      if (resultado !== aviso.resultado) {
        const c = await llamar(cliente, RPC_MOTOR.entregar, { p_secreto: null, p_informe_id: informeId, p_n: n, p_canal: canal, p_resultado: resultado });
        if (!c.ok) console.error("[competiciones.entregar] no se pudo apuntar el resultado del aviso", informeId, n);
      }
      fuera.push({ canal, resultado });
      continue;
    } else if (canal === "correo") {
      // Sin envío automático (decisión del dueño, 29-nov): el correo lo manda el entrenador
      // desde su buzón («Para enviar tú», `para-enviar-tu.tsx`) y lo apunta él, como el PDF.
      // Lo que apunta dice la verdad (migración 44): lo envió él, sin prueba de envío. Un «ok»
      // por correo exige esa prueba (la 32) y la base lo rechazaba siempre.
      resultado = "enviado_por_entrenador";
    } else {
      resultado = "ok";
    }
    const r = await llamar(cliente, RPC_MOTOR.entregar, { p_secreto: null, p_informe_id: informeId, p_n: n, p_canal: canal, p_resultado: resultado });
    if (!r.ok) return r;
    fuera.push({ canal, resultado });
  }
  return { ok: true, datos: fuera };
}

const nombreDeLaCarrera = (e: Expediente) => e.entradas.carrera?.nombre ?? "tu carrera";

/* ── Descartar y rechazar ─────────────────────────────────────────────────── */

export async function descartar(cliente: ClienteDelServidor, informeId: string, n: number): Promise<Resultado<null>> {
  if (!esUuid(informeId) || !esN(n)) return { ok: false, error: "Falta la versión." };
  const r = await llamar(cliente, RPC_MOTOR.descartar, { p_informe_id: informeId, p_n: n });
  return r.ok ? { ok: true, datos: null } : r;
}

/**
 * Rechaza la petición (D12) con un motivo corto que verá el atleta. El mismo
 * validador que la base (`rechazosDelTextoCorto`, espejo de
 * `private.informe_texto_corto_valido`: ni «@», ni enlaces, ni teléfonos, ni
 * caracteres de control) y, además, sin frases prohibidas.
 */
export async function rechazar(cliente: ClienteDelServidor, informeId: string, motivo: string): Promise<Resultado<null>> {
  if (!esUuid(informeId)) return { ok: false, error: "Falta el informe." };
  const limpio = motivo.trim().replace(/\s+/g, " ");
  if (!limpio) return { ok: false, error: "Escribe el motivo." };
  if (largo(limpio) > TOPES.rechazo) return { ok: false, error: `Como mucho ${TOPES.rechazo} caracteres.` };
  const rechazos: Rechazo[] = [...rechazosDelTextoCorto(limpio), ...buscarFrasesProhibidas(limpio, contextoDelValidador({ plan: null, clima: null }))];
  if (rechazos.length > 0) return { ok: false, error: "El motivo no pasa el validador.", rechazos };
  const r = await llamar(cliente, RPC_MOTOR.rechazar, { p_informe_id: informeId, p_motivo: limpio });
  return r.ok ? { ok: true, datos: null } : r;
}
