import type { Page } from "@playwright/test";
import { promises as fs } from "node:fs";

/**
 * session-probe — decidir si una sesión pre-grabada SIRVE, de forma AFIRMATIVA.
 *
 * POR QUÉ EXISTE (medido el 2026-09-21, contra local y contra producción)
 * ──────────────────────────────────────────────────────────────────────
 * La comprobación anterior (en auth.setup.ts y auth.teardown.ts) era por
 * DESCARTE: navegaba a /dashboard con `waitUntil: "commit"` y daba la sesión
 * por viva si la URL no era /login. Eso es verde-por-ausencia y está ROTO en
 * los dos entornos, no solo contra producción:
 *
 *   sesión BASURA (cookie sb-* con valor inválido) contra localhost:3000
 *     → status 200, url en el commit = /dashboard  → veredicto viejo: "VÁLIDA"
 *     → url tras asentarse                         = /login   (o sea: NO había sesión)
 *
 *   cookie de dominio `localhost` contra https://entrenos-online.vercel.app
 *     → status 200, url en el commit = /dashboard  → veredicto viejo: "VÁLIDA"
 *     → url tras asentarse                         = /login
 *
 * La causa es el momento de la lectura: /dashboard responde 200 con un shell
 * (en producción además cacheado: `X-Nextjs-Prerender: 1`, `X-Vercel-Cache:
 * HIT`) y el `redirect("/login")` del layout llega DESPUÉS del commit. Leer
 * `page.url()` en el commit siempre ve /dashboard. En el trabajo diario no
 * mordía porque en local la sesión suele estar viva de verdad: la respuesta
 * equivocada coincidía con la correcta.
 *
 * QUÉ HACE ESTE MÓDULO
 * ────────────────────
 * 1. `checkStoredCookieDomains` — descarta ANTES de navegar una sesión cuyo
 *    dominio de cookie no sirve para el baseURL del run (una cookie de
 *    `localhost` jamás autenticará en `vercel.app`).
 * 2. `waitForAuthVerdict` — exige una SEÑAL POSITIVA de estar dentro: un
 *    elemento que solo pinta `app/(app)/layout.tsx`, es decir, solo después de
 *    que el servidor haya resuelto `supabase.auth.getUser()` con un usuario
 *    real. Nunca concluye "viva" por el hecho de no haber visto /login.
 */

// ── La señal positiva ────────────────────────────────────────────────────────
// `#app-sidebar` (el <aside> del nav lateral) y el botón del menú de cuenta
// (`aria-label="Menú de cuenta"`, al pie del lateral) los monta `AppShell`, que cuelga de
// `app/(app)/layout.tsx` — y ese layout hace `redirect("/login")` si
// `supabase.auth.getUser()` no devuelve usuario. Ninguno de los dos existe en
// /login ni en la portada. Medido en vivo el 2026-09-21 sobre /dashboard:
//
//   con sesión válida:  #app-sidebar = 1 · [aria-label="Menú de cuenta"] = 2
//   sin sesión:         #app-sidebar = 0 · [aria-label="Menú de cuenta"] = 0
//
// (Desde el 2026-10-12 no hay barra superior y el botón de cuenta está UNA vez,
// en el lateral: con sesión cuenta 1, no 2.)
//
// Se acepta CUALQUIERA de los dos (CSS list) para no atarse a un solo nodo del
// shell. Se mide ATTACHED y no visible a propósito: en móvil el lateral de
// escritorio está oculto y su botón de cuenta también; que exista en el DOM ya
// solo puede pasar autenticado.
//
// Por qué NO se usa `getByRole("link")`: Base UI pinta sus enlaces con
// `role="button"` sobre `<a href>`, así que el conteo por rol de enlace es
// engañoso (y frágil ante cualquier cambio de navegación).
export const AUTH_SIGNAL_SELECTOR = '#app-sidebar, [aria-label="Menú de cuenta"]';

// Señal contraria: la pantalla de login. Solo se usa para cortar la espera
// antes del timeout — nunca para concluir que hay sesión.
export const ANON_SIGNAL_SELECTOR = 'input[type="password"]';

export interface StoredCookie {
  name: string;
  domain: string;
}

export interface StorageStateShape {
  cookies?: StoredCookie[];
  origins?: unknown[];
}

/** Host (sin puerto) de un baseURL. Devuelve "" si la URL no es parseable. */
export function hostFromBaseUrl(baseUrl: string): string {
  try {
    return new URL(baseUrl).hostname;
  } catch {
    return "";
  }
}

/**
 * ¿Una cookie con ese `domain` viaja a `host`?
 * Regla de cookies: coincidencia exacta, o el host es subdominio del dominio
 * (el punto inicial de `.foo.com` es cosmético).
 */
export function cookieMatchesHost(cookieDomain: string, host: string): boolean {
  if (!cookieDomain || !host) return false;
  const d = cookieDomain.replace(/^\./, "").toLowerCase();
  const h = host.toLowerCase();
  return h === d || h.endsWith(`.${d}`);
}

export interface DomainCheck {
  /** Host del baseURL del run. */
  host: string;
  /** Dominios de las cookies sb-* encontradas en el storageState. */
  cookieDomains: string[];
  /** ¿El fichero existe y tiene al menos una cookie sb-*? */
  hasSbCookies: boolean;
  /** ¿Alguna de esas cookies sirve PARA ESTE host? */
  matches: boolean;
}

/**
 * Lee el storageState de disco y comprueba si sus cookies de Supabase sirven
 * para el baseURL del run. Es un descarte de coste CERO: no navega.
 */
export async function checkStoredCookieDomains(
  statePath: string,
  baseUrl: string,
): Promise<DomainCheck> {
  const host = hostFromBaseUrl(baseUrl);
  let cookies: StoredCookie[] = [];
  try {
    const parsed = JSON.parse(
      await fs.readFile(statePath, "utf8"),
    ) as StorageStateShape;
    cookies = Array.isArray(parsed.cookies) ? parsed.cookies : [];
  } catch {
    return { host, cookieDomains: [], hasSbCookies: false, matches: false };
  }

  const sb = cookies.filter((c) => typeof c.name === "string" && c.name.startsWith("sb-"));
  const cookieDomains = [...new Set(sb.map((c) => c.domain ?? "(sin dominio)"))];

  return {
    host,
    cookieDomains,
    hasSbCookies: sb.length > 0,
    matches: sb.some((c) => cookieMatchesHost(c.domain ?? "", host)),
  };
}

/** Mensaje único para el descarte por dominio — lo comparten setup y teardown. */
export function domainMismatchMessage(
  check: DomainCheck,
  baseUrl: string,
  statePath: string,
): string {
  return (
    `  Dominio de la(s) cookie(s) sb-*: ${check.cookieDomains.join(", ") || "(ninguna)"}\n` +
    `  baseURL del run:                 ${baseUrl}  (host: ${check.host})\n` +
    `  Una cookie de un dominio NO viaja a otro: esa sesión no puede autenticar aquí.\n` +
    `  Fichero: ${statePath}`
  );
}

export type AuthVerdict =
  | { status: "authenticated"; signal: string; url: string }
  | { status: "anonymous"; reason: string; url: string }
  | { status: "inconclusive"; reason: string; url: string };

/**
 * Espera a que la página se pronuncie: o aparece la señal positiva de estar
 * dentro, o aparece la pantalla de login / la URL se va a /login.
 *
 * Se sondea en bucle (y no con un solo `waitFor`) porque durante la resolución
 * del redirect hay navegaciones en curso: cualquier consulta al DOM puede
 * reventar con "Execution context was destroyed", y eso NO es un veredicto.
 */
export async function waitForAuthVerdict(
  page: Page,
  timeoutMs: number,
): Promise<AuthVerdict> {
  const deadline = Date.now() + timeoutMs;
  let lastError = "";

  while (Date.now() < deadline) {
    try {
      if ((await page.locator(AUTH_SIGNAL_SELECTOR).count()) > 0) {
        const signal =
          (await page.locator("#app-sidebar").count()) > 0
            ? "#app-sidebar"
            : '[aria-label="Menú de cuenta"]';
        return { status: "authenticated", signal, url: page.url() };
      }

      const path = new URL(page.url()).pathname;
      if (path.startsWith("/login")) {
        return { status: "anonymous", reason: "la app redirigió a /login", url: page.url() };
      }
      if ((await page.locator(ANON_SIGNAL_SELECTOR).count()) > 0) {
        return {
          status: "anonymous",
          reason: "se pintó el formulario de login (input[type=password])",
          url: page.url(),
        };
      }
    } catch (err) {
      // Navegación en curso: reintentar, no concluir.
      lastError = (err as Error).message.split("\n")[0] ?? "";
    }
    await page.waitForTimeout(250);
  }

  return {
    status: "inconclusive",
    reason:
      `ni señal de sesión (${AUTH_SIGNAL_SELECTOR}) ni pantalla de login en ${Math.round(timeoutMs / 1000)}s` +
      (lastError ? ` — último error del sondeo: ${lastError}` : ""),
    url: page.url(),
  };
}
