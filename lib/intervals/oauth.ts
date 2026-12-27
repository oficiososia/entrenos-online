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
 * los datos que le van a pedir. El alta se pide en el formulario de
 * intervals.icu (`ICU_ALTA_URL`, con sesión iniciada allí) y vale cuando la
 * APRUEBAN: hasta entonces no puede conectar nadie. Hasta el 27-dic-2026 esto
 * decía que se pedía por correo a su autor; ya no es así.
 */

import { ICU_OAUTH_SCOPES, scopeParam } from "@/lib/intervals/auth";

export { ICU_OAUTH_SCOPES, scopeParam };

/** Dónde se pide el alta de una aplicación en intervals.icu. */
export const ICU_ALTA_URL = "https://intervals.icu/oauth/apply";

/** Ruta de vuelta DENTRO DE LA APP DEL ATLETA. Es la que hay que declarar. */
export const ICU_CALLBACK_PATH = "/api/intervals-icu/callback";

/**
 * URL pública de la app del ATLETA, que es donde aterriza el permiso.
 *
 * Se configura aparte porque son dos despliegues distintos. El valor por
 * defecto es el de PRODUCCIÓN y no `localhost`: lo que sale de aquí acaba en
 * el alta y en la redirect URI que intervals.icu va a guardar, y un
 * localhost ahí es un dato que no le sirve a nadie de fuera.
 */
export function athleteAppUrl(): string {
  return (
    process.env.NEXT_PUBLIC_ATHLETE_APP_URL?.replace(/\/$/, "") ||
    "https://nexo-atleta.vercel.app"
  );
}

/** La redirect URI que hay que declarar en el alta. */
export function icuRedirectUri(): string {
  return `${athleteAppUrl()}${ICU_CALLBACK_PATH}`;
}

/** El logo cuadrado que piden (≥128 px). Lo sirve la app del atleta. */
export function logoUrl(): string {
  return `${athleteAppUrl()}/icon-nexo-512.png`;
}

/** La política de privacidad, que también es requisito del alta. */
export function politicaPrivacidadUrl(): string {
  return `${athleteAppUrl()}/privacidad`;
}

/**
 * La web del PRODUCTO, la «Website URL» de las altas (intervals.icu, Garmin):
 * la página de Entrenos en la web de OficiosOsIA, donde un revisor ve qué es,
 * quién lo opera y qué conexiones autoriza el atleta (24-oct-2026). No es la
 * app del atleta: esa pide sesión.
 */
export const WEB_DEL_PRODUCTO_URL = "https://oficios-os-ia.vercel.app/entrenos";

/**
 * Correo de contacto de las altas y de los datos. Es el mismo que
 * `CONTACTO_DATOS` de `entrenos-atleta/lib/legal/titular.ts` (allí manda; esta
 * app no tiene ficha legal propia porque sus textos legales redirigen allí).
 */
export const CONTACTO_ALTAS = "oficiososia@gmail.com";

/** Los términos de uso: el único texto de las dos apps, como la política. */
export function terminosUrl(): string {
  return `${athleteAppUrl()}/terminos`;
}

/** El aviso legal (LSSI art. 10), también público y en la app del atleta (10-nov-2026). */
export function avisoLegalUrl(): string {
  return `${athleteAppUrl()}/aviso-legal`;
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
