/**
 * CSP DE SCRIPTS CON NONCE (auditoría de seguridad 13-dic-2026: el bajo que
 * quedaba de M5). Lo usa `proxy.ts` en cada petición de página.
 *
 * Cómo funciona en esta versión de Next (`node_modules/next/dist/docs/01-app/
 * 02-guides/content-security-policy.md`): el proxy genera un nonce por
 * petición y lo pone en la cabecera CSP de la PETICIÓN; Next la lee
 * (`get-script-nonce-from-header.js`, que acepta también la `-Report-Only`) y
 * se lo pone a sus scripts. La misma política sale en la respuesta.
 *
 * POR QUÉ VA EN «REPORT-ONLY» POR DEFECTO: la app usa `cacheComponents` y la
 * guía de Next avisa de que el prerenderizado parcial no casa con un nonce (el
 * esqueleto estático se genera sin él). Imponerla a ciegas podía dejar la app
 * en blanco. En Report-Only el navegador AVISA en la consola de lo que habría
 * bloqueado y no rompe nada. Cuando se compruebe en un despliegue de prueba
 * que no sale ningún aviso, se impone con la variable `CSP_SCRIPTS=estricta`.
 *
 * Solo `script-src` (+ lo que ya imponía `cabeceras.ts`, por si una cabecera
 * pisa a la otra). Los estilos en línea se quedan como están. Puro.
 */

export type ModoCspScripts = "apagada" | "report-only" | "estricta";

export const CABECERA_NONCE = "x-nonce";

/**
 * El modo vigente. APAGADA por defecto (verificación 14-dic en la integración:
 * con el nonce en la petición, `/library/reparto` y `/competiciones` dan el
 * aviso de Cache Components «uncached data during prerendering», y cada página
 * trae un script en línea sin nonce que la política bloquearía): se enciende a
 * propósito con `CSP_SCRIPTS=report-only` en un despliegue de prueba y, limpio,
 * con `CSP_SCRIPTS=estricta`.
 */
export function modoCspScripts(env: Record<string, string | undefined> = process.env): ModoCspScripts {
  const v = env.CSP_SCRIPTS?.trim().toLowerCase();
  return v === "estricta" ? "estricta" : v === "report-only" ? "report-only" : "apagada";
}

export function nombreDeLaCabeceraCsp(modo: ModoCspScripts): string {
  return modo === "estricta" ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only";
}

/** Un nonce nuevo, impredecible, de 128 bits en base64 (Web Crypto: corre en el proxy). */
export function nonceNuevo(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

/**
 * La política. `'strict-dynamic'`: lo que carga un script con nonce hereda la
 * confianza (los trozos de Next); `'self'` queda para navegadores sin CSP3. En
 * desarrollo React necesita `'unsafe-eval'` (lo dice la guía de Next).
 */
export function politicaDeScripts(nonce: string, opciones: { dev?: boolean } = {}): string {
  if (!/^[A-Za-z0-9+/=]+$/.test(nonce)) throw new Error("nonce no válido");
  const script = ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...(opciones.dev ? ["'unsafe-eval'"] : [])];
  return [
    `script-src ${script.join(" ")}`,
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}
