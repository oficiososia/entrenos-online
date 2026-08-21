import "server-only";

/**
 * Alta de la app en intervals.icu — SOLO los datos del trámite.
 *
 * OJO A DÓNDE VIVE CADA COSA, que es la decisión de arquitectura de este
 * fichero: **el OAuth lo hace el ATLETA en SU app** (`entrenos-atleta`), no
 * aquí. Es él quien tiene cuenta en intervals.icu y quien autoriza; el
 * entrenador no puede autorizar en su nombre —no tiene sus credenciales— y una
 * pantalla de "conectar" en la app del entrenador solo podría guardar el token
 * del entrenador haciéndolo pasar por el del atleta. Por eso aquí no hay
 * `/authorize` ni `/callback`: viven en la app del atleta, junto a los de
 * Strava, que siguen exactamente el mismo camino.
 *
 * Lo que sí es de esta app: enseñarle al entrenador el estado del trámite y
 * dejarle el correo del alta escrito. intervals.icu **no tiene formulario**: se
 * pide por correo a su autor con seis datos, y hasta que contesta con el
 * `client_id` y el `client_secret` no hay OAuth para nadie.
 */

import { ICU_OAUTH_SCOPES, scopeParam } from "@/lib/intervals/auth";

export { ICU_OAUTH_SCOPES, scopeParam };

/** A quién se le pide el alta (su foro lo publica así). */
export const ICU_ALTA_EMAIL = "david@intervals.icu";

/** El hilo donde explican qué datos hay que mandar. */
export const ICU_ALTA_HILO =
  "https://forum.intervals.icu/t/intervals-icu-oauth-support/2759";

/** Ruta de vuelta DENTRO DE LA APP DEL ATLETA. Es la que hay que declarar. */
export const ICU_CALLBACK_PATH = "/api/intervals-icu/callback";

/**
 * URL pública de la app del ENTRENADOR (esta). Misma cascada que el correo de
 * recuperación de contraseña, para no tener dos verdades sobre dónde vive.
 */
export function appBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null) ||
    "http://localhost:3000"
  );
}

/**
 * URL pública de la app del ATLETA, que es donde aterriza el permiso.
 *
 * Se configura aparte porque son dos despliegues distintos. El valor por
 * defecto es el de PRODUCCIÓN y no `localhost`: lo que sale de aquí acaba en
 * el correo del alta y en la redirect URI que intervals.icu va a guardar, y un
 * localhost ahí es un dato que no le sirve a nadie de fuera.
 */
export function athleteAppUrl(): string {
  return (
    process.env.NEXT_PUBLIC_ATHLETE_APP_URL?.replace(/\/$/, "") ||
    "https://entrenos-atleta.vercel.app"
  );
}

/** La redirect URI que hay que declarar en el alta. */
export function icuRedirectUri(): string {
  return `${athleteAppUrl()}${ICU_CALLBACK_PATH}`;
}

/**
 * Id del entrenador en intervals.icu, que el alta pide.
 *
 * Va como constante y no como consulta porque sacarlo de su API costaría una
 * llamada de red en cada pintado de la pantalla de ajustes para un dato que no
 * cambia. La app es de un solo entrenador (mismo razonamiento que la clave en
 * el entorno, ver `lib/publish/icu-client.ts`); el día que haya varios, esto
 * pasa a una columna suya. Verificado el 21-ago-2026 contra
 * `GET /athlete/0/profile` con su clave.
 */
export const ICU_COACH_ID = "i664334";

/** El logo cuadrado que piden (≥128 px). Lo sirve la app del atleta. */
export function logoUrl(): string {
  return `${athleteAppUrl()}/icon-512.png`;
}

/** La política de privacidad, que también es requisito del alta. */
export function politicaPrivacidadUrl(): string {
  return `${athleteAppUrl()}/privacidad`;
}

/**
 * ¿Está hecha el alta? Se mira el `client_id`, que NO es un secreto: puede
 * estar en las dos apps sin riesgo, y aquí sirve solo para saber qué contarle
 * al entrenador. El `client_secret` vive únicamente en la app del atleta, que
 * es la que intercambia el código por el token.
 */
export function altaOauthHecha(): boolean {
  return Boolean(process.env.INTERVALS_ICU_CLIENT_ID?.trim());
}
