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
 *
 * Puro: sin BD ni reloj propio (la hora entra por parámetro).
 */

/** Meses que se conservan histórico deportivo y chat tras la baja. */
export const MESES_TRAS_LA_BAJA = 12;

/** Días que se conservan los datos de un alta ya resuelta. */
export const DIAS_DATOS_DEL_ALTA = 30;

/** Años que se guarda, bloqueada, la prueba de los consentimientos tras borrar la ficha. */
export const ANOS_PRUEBA_CONSENTIMIENTO = 3;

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
