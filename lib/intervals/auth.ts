/**
 * Credenciales de intervals.icu — forma de la cabecera. PURO (sin red, sin BD,
 * sin entorno).
 *
 * Su API admite DOS credenciales y no son equivalentes:
 *
 *  - **Clave del entrenador** (HTTP Basic con el usuario literal `API_KEY`).
 *    Es su esquema, no una convención nuestra: lo declara su propio OpenAPI.
 *    Escribe en el calendario de cualquier atleta que le haya aceptado como
 *    coach ALLÍ. Cómoda para un entrenador solo; obliga al atleta a un paso
 *    manual dentro de intervals.icu y no escala a una app multi-entrenador.
 *  - **Token del atleta** (OAuth 2.0, `Bearer`). El atleta autoriza a NUESTRA
 *    app con los permisos justos y deja de hacer falta que acepte a nadie como
 *    coach. Es la vía nativa.
 *
 * Un detalle de su OAuth que condiciona todo lo que se construya encima: **no
 * hay refresh token**. Solo se emite un access token, y re-autenticar desde otro
 * dispositivo REEMPLAZA el anterior. Por eso un 401 aquí no significa "renueva
 * el token en silencio" sino "pídele al atleta que vuelva a conectar", y el
 * código no debe tener ninguna rama de refresco: no existe.
 */

/** Las dos formas de identificarse ante su API. */
export type IcuCredential =
  | { kind: "coach-key"; apiKey: string }
  | { kind: "athlete-token"; accessToken: string };

/** Cabecera `Authorization` de HTTP Basic para su esquema `API_KEY:<clave>`. */
export function basicAuthHeader(apiKey: string): string {
  return `Basic ${btoa(`API_KEY:${apiKey}`)}`;
}

/** Cabecera `Authorization` para un token OAuth del atleta. */
export function bearerAuthHeader(accessToken: string): string {
  return `Bearer ${accessToken}`;
}

export function authHeaderFor(credential: IcuCredential): string {
  return credential.kind === "coach-key"
    ? basicAuthHeader(credential.apiKey)
    : bearerAuthHeader(credential.accessToken);
}

/**
 * Scopes que pedimos en el OAuth, y por qué cada uno:
 *  - `CALENDAR:WRITE` — publicar el plan en su calendario (y de ahí al reloj).
 *  - `ACTIVITY:READ`  — traernos lo que ha entrenado, venga del reloj que venga.
 *  - `SETTINGS:READ`  — leer qué plataformas tiene enchufadas (`/connections`).
 *
 * No pedimos `WELLNESS`, `CHATS` ni `LIBRARY`: no los usamos, y una pantalla de
 * autorización que pide de más es una pantalla que el atleta no acepta.
 * `WRITE` implica `READ` en su modelo, así que no hay que pedir los dos.
 */
export const ICU_OAUTH_SCOPES = [
  "CALENDAR:WRITE",
  "ACTIVITY:READ",
  "SETTINGS:READ",
] as const;

/** Como los quiere su endpoint de autorización: separados por coma. */
export function scopeParam(
  scopes: readonly string[] = ICU_OAUTH_SCOPES,
): string {
  return scopes.join(",");
}
