/**
 * Los PLAZOS DE CONSERVACIÓN de los datos del atleta (RGPD art. 5.1.e), con
 * nombre y en un solo sitio. Decisión del responsable del 1-nov-2026.
 *
 * Los usa el cron diario (`app/api/cron/rgpd/route.ts` → `lib/rgpd/purga.ts`),
 * que pasa a la base las FECHAS DE CORTE que salen de aquí
 * (`rgpd_purga`, migración 20261101180000). La base no guarda ningún plazo.
 *
 *   · Histórico deportivo y chat: mientras siga activo con el entrenador y
 *     `MESES_TRAS_LA_BAJA` más desde la baja (`athletes.inactivo_desde`, que
 *     pone un disparador al pasar `is_active` a false). Cumplido el plazo, el
 *     atleta se borra POR COMPLETO (el mismo borrado que «Eliminar atleta»):
 *     conservar la ficha y su salud sin el histórico no tendría finalidad.
 *   · Datos del cuestionario de alta: `DIAS_DATOS_DEL_ALTA` desde que el alta
 *     se resolvió (se creó la ficha o se descartó). Se vacía `datos` y se
 *     conserva la prueba del consentimiento (fecha, versión, tutor, estado).
 *   · Sitios del tiempo: hasta que el atleta los borre o se borre la cuenta;
 *     sin plazo propio (lo hace la cascada de `athletes`).
 *   · Prueba de los consentimientos de una ficha BORRADA (`consentimientos`,
 *     filas con `bloqueada_en`, migración 20261110100000): `ANOS_PRUEBA_CONSENTIMIENTO`
 *     desde el borrado (arts. 5.2 y 7.1 RGPD; 3 años = prescripción de las
 *     infracciones muy graves, LOPDGDD art. 72 ⚖️). La quita `consentimientos_purgar`.
 *   · El CHAT DEL GRUPO (decisión D4 del dueño, 11-nov-2026, spec
 *     docs/specs/grupo-chat/DISENO.md §6): cada mensaje `MESES_CHAT_GRUPO`
 *     desde que se escribe; sus fotos `DIAS_FOTOS_CHAT_GRUPO` (queda «Foto
 *     caducada»); los avisos del sistema `DIAS_AVISOS_SISTEMA_CHAT`; y el
 *     registro de avisos push enviados (`grupo_avisos_enviados`, que solo
 *     sirve para agrupar) `DIAS_AVISOS_ENVIADOS`. Lo ejecuta `grupo_chat_purgar`
 *     (`lib/rgpd/purga-chat-grupo.ts`), en el mismo cron.
 *   · «PREPARAR CARRERA» (migraciones 20261127100000/110000; borradores
 *     legales docs/legal/preparar-carrera/REGISTRO.md act. 11-13, ⚖️ AB-07):
 *     la petición pública SIN CONFIRMAR, `HORAS_PETICION_SIN_CONFIRMAR`; la
 *     confirmada y su informe, hasta `DIAS_INFORME_TRAS_LA_CARRERA` después de
 *     la carrera y nunca más de `MESES_MAX_PETICION` desde que se pidió (el
 *     informe de un atleta de Nexo, también a los 30 días de su carrera: se
 *     puede volver a pedir); la lista comercial, `MESES_LISTA_COMERCIAL` desde
 *     el consentimiento (o hasta la baja); los contadores del límite de
 *     peticiones, `HORAS_CONTADORES_DE_PETICIONES`; el registro de envíos,
 *     `ANOS_PRUEBA_CONSENTIMIENTO` (es prueba). La prueba de cada casilla
 *     queda bloqueada 3 años como la del atleta. Lo ejecuta
 *     `preparar_carrera_purgar` (`lib/rgpd/purga-preparar-carrera.ts`).
 *   · «PREGÚNTALE A TU CARRERA», el chat de Nexo sobre un informe (migraciones
 *     20261128120000/130000; decisión P1 del dueño, 28-nov-2026, spec
 *     docs/specs/preparar-carrera/DISENO-chatbot-y-entorno.md §5): cada
 *     pregunta y respuesta `DIAS_CHAT_CARRERA` desde que se escribe (y antes,
 *     si se borra su informe). Lo ejecuta `chat_carrera_purgar`
 *     (`lib/rgpd/purga-chat-carrera.ts`), en el mismo cron.
 *   · LAS DECISIONES DEL ENTRENADOR sobre lo que le propone la IA
 *     (`decisiones_del_entrenador`, retroalimentación fase 1; decisión D2 del
 *     dueño, 17-dic-2026, docs/ia/retroalimentacion-fase1.md §6): cada una
 *     `MESES_DECISIONES_DEL_ENTRENADOR` desde que se propuso (lo que sirve para
 *     comparar prompts y modelos a lo largo de dos temporadas); lo enseñado y
 *     nunca decidido, `DIAS_DECISION_SIN_DESENLACE`. Además la pasada quita la
 *     salud de las entradas de quien ya no tiene `ia_salud` vigente. Lo ejecuta
 *     `decisiones_purgar` (`lib/rgpd/purga-decisiones.ts`), en el mismo cron.
 *
 * Puro: sin BD ni reloj propio (la hora entra por parámetro).
 */

/** Meses que se conservan histórico deportivo y chat tras la baja. */
export const MESES_TRAS_LA_BAJA = 12;

/** Días que se conservan los datos de un alta ya resuelta. */
export const DIAS_DATOS_DEL_ALTA = 30;

/** Años que se guarda, bloqueada, la prueba de los consentimientos tras borrar la ficha. */
export const ANOS_PRUEBA_CONSENTIMIENTO = 3;

/** Meses que se conserva cada mensaje del chat del grupo desde que se escribe. */
export const MESES_CHAT_GRUPO = 12;

/** Días que se conserva la foto de un mensaje del chat del grupo. */
export const DIAS_FOTOS_CHAT_GRUPO = 90;

/** Días que se conservan los avisos del sistema en el chat del grupo. */
export const DIAS_AVISOS_SISTEMA_CHAT = 90;

/** Días que se conserva el registro de avisos push del grupo ya enviados. */
export const DIAS_AVISOS_ENVIADOS = 90;

/** Horas que se guarda una petición pública sin confirmar el correo (CHECKLIST.md B-03). */
export const HORAS_PETICION_SIN_CONFIRMAR = 72;

/** Días que se guardan la petición y su informe después de la carrera. */
export const DIAS_INFORME_TRAS_LA_CARRERA = 30;

/** Tope de una petición pública desde que se pidió, pase lo que pase con la carrera. */
export const MESES_MAX_PETICION = 12;

/** Meses que se guarda una entrada de la lista comercial desde su consentimiento. */
export const MESES_LISTA_COMERCIAL = 12;

/** Horas que se guardan los contadores del límite de peticiones (la ventana más larga es de un día). */
export const HORAS_CONTADORES_DE_PETICIONES = 25;

/** Días que se guarda cada pregunta y respuesta del chat «Pregúntale a tu carrera» (P1, 28-nov-2026). */
export const DIAS_CHAT_CARRERA = 30;

/** Meses que se guarda cada decisión del entrenador sobre una propuesta (D2, 17-dic-2026). */
export const MESES_DECISIONES_DEL_ENTRENADOR = 24;

/** Días que se guarda una propuesta enseñada y nunca decidida (ignorar no es rechazar). */
export const DIAS_DECISION_SIN_DESENLACE = 30;

export interface LimitesDeConservacion {
  /** Se borra por completo quien esté de baja desde ANTES de esta fecha. */
  bajaAntesDe: Date;
  /** Se vacían los datos de las altas resueltas ANTES de esta fecha. */
  altaResueltaAntesDe: Date;
  /** Se borra la prueba de consentimiento bloqueada ANTES de esta fecha. */
  pruebaBloqueadaAntesDe: Date;
}

/** `fecha` menos `meses` meses de calendario (UTC). El 31 de marzo − 1 mes = 28/29 de febrero. */
export function restarMeses(fecha: Date, meses: number): Date {
  const y = fecha.getUTCFullYear();
  const m = fecha.getUTCMonth() - meses;
  const ultimoDia = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(
    Date.UTC(
      y,
      m,
      Math.min(fecha.getUTCDate(), ultimoDia),
      fecha.getUTCHours(),
      fecha.getUTCMinutes(),
      fecha.getUTCSeconds(),
      fecha.getUTCMilliseconds(),
    ),
  );
}

/** Las fechas de corte de una pasada del cron hecha en `ahora`. */
export function limitesDeConservacion(ahora: Date): LimitesDeConservacion {
  return {
    bajaAntesDe: restarMeses(ahora, MESES_TRAS_LA_BAJA),
    altaResueltaAntesDe: new Date(ahora.getTime() - DIAS_DATOS_DEL_ALTA * 86_400_000),
    pruebaBloqueadaAntesDe: restarMeses(ahora, ANOS_PRUEBA_CONSENTIMIENTO * 12),
  };
}

export interface LimitesDelChatDelGrupo {
  mensajesAntesDe: Date;
  fotosAntesDe: Date;
  sistemaAntesDe: Date;
  avisosEnviadosAntesDe: Date;
}

/** Las fechas de corte del chat del grupo para una pasada hecha en `ahora`. */
export function limitesDelChatDelGrupo(ahora: Date): LimitesDelChatDelGrupo {
  const dias = (n: number) => new Date(ahora.getTime() - n * 86_400_000);
  return {
    mensajesAntesDe: restarMeses(ahora, MESES_CHAT_GRUPO),
    fotosAntesDe: dias(DIAS_FOTOS_CHAT_GRUPO),
    sistemaAntesDe: dias(DIAS_AVISOS_SISTEMA_CHAT),
    avisosEnviadosAntesDe: dias(DIAS_AVISOS_ENVIADOS),
  };
}

export interface LimitesDePrepararCarrera {
  sinConfirmarAntesDe: Date;
  /** AAAA-MM-DD (UTC): fuera las peticiones e informes de carreras de ANTES de este día. */
  carreraAntesDe: string;
  pedidaAntesDe: Date;
  comercialAntesDe: Date;
  contadoresAntesDe: Date;
  enviosAntesDe: Date;
}

/** Las fechas de corte de «Preparar carrera» para una pasada hecha en `ahora`. */
export function limitesDePrepararCarrera(ahora: Date): LimitesDePrepararCarrera {
  const horas = (n: number) => new Date(ahora.getTime() - n * 3_600_000);
  return {
    sinConfirmarAntesDe: horas(HORAS_PETICION_SIN_CONFIRMAR),
    carreraAntesDe: new Date(ahora.getTime() - DIAS_INFORME_TRAS_LA_CARRERA * 86_400_000).toISOString().slice(0, 10),
    pedidaAntesDe: restarMeses(ahora, MESES_MAX_PETICION),
    comercialAntesDe: restarMeses(ahora, MESES_LISTA_COMERCIAL),
    contadoresAntesDe: horas(HORAS_CONTADORES_DE_PETICIONES),
    enviosAntesDe: restarMeses(ahora, ANOS_PRUEBA_CONSENTIMIENTO * 12),
  };
}

/** El corte del chat «Pregúntale a tu carrera»: fuera lo escrito ANTES de esta fecha. */
export function limiteDelChatDeLaCarrera(ahora: Date): Date {
  return new Date(ahora.getTime() - DIAS_CHAT_CARRERA * 86_400_000);
}

export interface LimitesDeLasDecisiones {
  /** Fuera las decisiones propuestas ANTES de esta fecha. */
  antesDe: Date;
  /** Fuera lo enseñado y nunca decidido ANTES de esta fecha. */
  mostradasAntesDe: Date;
}

/** Los cortes de `decisiones_del_entrenador`. */
export function limitesDeLasDecisiones(ahora: Date): LimitesDeLasDecisiones {
  return {
    antesDe: restarMeses(ahora, MESES_DECISIONES_DEL_ENTRENADOR),
    mostradasAntesDe: new Date(ahora.getTime() - DIAS_DECISION_SIN_DESENLACE * 86_400_000),
  };
}
