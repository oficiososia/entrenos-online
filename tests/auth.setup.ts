import { test as setup, expect, chromium } from "@playwright/test";
import { promises as fs } from "node:fs";
import path from "node:path";

import { getCredentialsFromEnv } from "./helpers/auth";

/**
 * Auth setup (project dependency de Playwright).
 *
 * Estrategia elegida: **Opción A — login vía UI**.
 *
 * - Navega a `/login`, rellena email + password con las credenciales de
 *   `E2E_USER_EMAIL` / `E2E_USER_PASSWORD`, envía el form y espera el redirect
 *   fuera de `/login` (la app va a `/dashboard`).
 * - Guarda el `storageState` resultante (cookies SSR de @supabase/ssr) en
 *   `tests/.auth/coach.json` para que el proyecto `chromium` lo reutilice.
 *
 * Por qué Opción A y no B (signInWithPassword + inyección de cookies):
 * - Prueba el flujo real de login que usa la app.
 * - Evita acoplarse al formato interno de cookies de @supabase/ssr (chunking
 *   `sb-<ref>-auth-token.0/.1`, base64url, etc.), que es frágil entre versiones.
 *
 * Validación ACTIVA de la sesión pre-grabada:
 * - Si coach.json tiene cookies sb-*, lanzamos un browser headless efímero con
 *   ese storageState y navegamos a /dashboard.
 * - Si la respuesta final NO contiene "/login" en la URL → sesión viva → skip.
 * - Si acaba en /login → sesión caducada → intentamos re-login.
 * - Si el dev server no responde → error explícito (nunca silencioso).
 *
 * BUG DE RAÍZ que este fichero arregla (2026-08-09): el middleware SSR
 * (lib/supabase/middleware.ts, vía proxy.ts) llama a supabase.auth.getUser()
 * en CADA request — si el access token había caducado, esa llamada lo
 * refresca y Supabase ROTA el refresh token al hacerlo. El probe de arriba
 * usa un contexto de navegador EFÍMERO: si ese refresh ocurre durante el
 * probe y el contexto se descarta sin volcar las cookies nuevas a
 * coach.json, el fichero se queda con un refresh token que Supabase ya
 * invalidó — aunque el probe haya dicho "sesión viva" (el refresh es
 * transparente, no redirige). El test real, que reutiliza ese coach.json
 * caducado, acaba en /login. `probeStorageState()` persiste el storageState
 * del contexto efímero ANTES de cerrarlo precisamente para cerrar este hueco
 * — ver el comentario dentro de esa función para el detalle.
 */

const BASE_URL = process.env["E2E_BASE_URL"] ?? "http://localhost:3000";
const AUTH_DIR = path.resolve(process.cwd(), "tests", ".auth");
export const STORAGE_STATE = path.join(AUTH_DIR, "coach.json");

// ── Timeout para el probe de sesión activa (ms). ─────────────────────────────
// El dev server compila rutas bajo demanda y, con una sesión larga acumulando
// memoria, /dashboard puede tardar decenas de segundos en responder (~90s
// medidos con curl en vivo el 2026-08-09 — ver tests/e2e/tmp-periodizacion-
// 404-verify.spec.ts). 15s disparaba "server-unreachable" con el servidor
// SANO, solo lento — un falso "no puedo verificar la sesión". 120s da margen
// real sin dejar de fallar si el servidor está de verdad caído (esa rama la
// dispara ERR_CONNECTION_REFUSED, no el timeout).
const PROBE_TIMEOUT_MS = 120_000;

// ── Timeout para el re-login vía UI (ms). ────────────────────────────────────
// Mismo motivo que PROBE_TIMEOUT_MS: el redirect post-login aterriza en una
// ruta SSR (dashboard) sujeta a la misma lentitud del dev server.
const RELOGIN_TIMEOUT_MS = 120_000;

async function writeEmptyState(): Promise<void> {
  await fs.mkdir(AUTH_DIR, { recursive: true });
  // storageState mínimo válido para Playwright (sin sesión).
  await fs.writeFile(
    STORAGE_STATE,
    JSON.stringify({ cookies: [], origins: [] }, null, 2),
    "utf8",
  );
}

/**
 * Devuelve true si coach.json existe y contiene al menos una cookie sb-*.
 * No valida que la sesión esté viva — eso lo hace probeStorageState().
 */
async function hasSbCookies(): Promise<boolean> {
  try {
    const raw = await fs.readFile(STORAGE_STATE, "utf8");
    const parsed = JSON.parse(raw) as { cookies?: Array<{ name: string }> };
    return (
      Array.isArray(parsed.cookies) &&
      parsed.cookies.length > 0 &&
      parsed.cookies.some((c) => c.name.startsWith("sb-"))
    );
  } catch {
    return false;
  }
}

/**
 * Resultado del probe de la sesión pre-grabada.
 */
type ProbeResult =
  | { status: "alive" }
  | { status: "expired" }
  | { status: "server-unreachable"; error: string };

/**
 * Lanza un browser headless efímero con el storageState pre-grabado y navega
 * a /dashboard. Si la URL final NO empieza por /login → sesión viva.
 *
 * Esta función SÍ puede modificar coach.json: si el servidor respondió (con
 * independencia de si la sesión resultó viva o caducada), vuelca el
 * storageState del contexto efímero a disco ANTES de cerrarlo — necesario
 * porque la propia navegación puede haber disparado un refresh (y
 * consiguiente rotación del refresh token) en el middleware SSR. Solo se
 * abstiene de tocar el fichero cuando el servidor no llegó a responder
 * (status "server-unreachable" — ver el catch de abajo), momento en el que no
 * hay nada nuevo que persistir.
 */
async function probeStorageState(): Promise<ProbeResult> {
  if (!(await hasSbCookies())) {
    // Sin cookies sb-*: tratamos como "expirado" para que el flujo de abajo
    // intente un login o avise claramente.
    return { status: "expired" };
  }

  // Lanzamos un browser headless efímero — así el probe NO interfiere con el
  // contexto que usa el propio test `setup`.
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
  } catch (err) {
    return {
      status: "server-unreachable",
      error: `No se pudo lanzar Chromium: ${(err as Error).message}`,
    };
  }

  try {
    const context = await browser.newContext({
      storageState: STORAGE_STATE,
      baseURL: BASE_URL,
    });
    const page = await context.newPage();

    let finalUrl: string | null = null;
    let serverError: string | null = null;

    try {
      const response = await page.goto("/dashboard", {
        waitUntil: "commit",   // solo necesitamos ver a qué URL aterriza
        timeout: PROBE_TIMEOUT_MS,
      });
      // response puede ser null si es una navegación in-page
      finalUrl = page.url();

      // Detectamos si el servidor devolvió un error de conectividad
      if (response === null) {
        serverError = "goto() devolvió null (probablemente navigation fue abortada)";
      } else {
        // ── FIX RAÍZ (bug reportado): volcar el storageState AQUÍ ────────────
        // El middleware SSR (lib/supabase/middleware.ts, invocado en cada
        // request vía proxy.ts) llama a supabase.auth.getUser() — si el access
        // token de coach.json había caducado, ESA llamada lo refresca, y
        // Supabase ROTA el refresh token al hacerlo (el viejo queda invalidado
        // server-side). Esas cookies nuevas existen SOLO en este contexto
        // efímero. Si lo cerramos sin volcarlas a disco (como hacía el código
        // anterior), coach.json se queda con un refresh token que Supabase ya
        // invalidó, aunque el propio probe haya podido aterrizar en
        // /dashboard con éxito (el refresh es transparente: no redirige a
        // /login). El test real, que reutiliza coach.json, hereda entonces una
        // sesión muerta — el síntoma exacto reportado: el setup dice "sesión
        // viva" y el siguiente run (o el siguiente proyecto de la misma
        // ejecución) acaba en /login. Por eso persistimos SIEMPRE que la
        // navegación haya obtenido una respuesta real del servidor — tanto si
        // el destino final es /dashboard (viva) como si es /login (caducada:
        // aquí puede haber quedado un estado sin cookies sb-*, que es
        // exactamente lo correcto reflejar) — y ANTES de que el `finally` de
        // abajo cierre el contexto. Si el servidor ni siquiera respondió
        // (ver catch de abajo), NO tocamos coach.json — ahí no sabemos nada
        // nuevo que merezca sobrescribir el fichero.
        try {
          await context.storageState({ path: STORAGE_STATE });
        } catch (persistErr) {
          console.warn(
            `[auth.setup] ⚠ No se pudo volcar el storageState del probe a disco: ${(persistErr as Error).message}`,
          );
        }
      }
    } catch (err) {
      const msg = (err as Error).message;
      // "net::ERR_CONNECTION_REFUSED" o "connect ECONNREFUSED" → servidor caído
      if (
        msg.includes("ERR_CONNECTION_REFUSED") ||
        msg.includes("ECONNREFUSED") ||
        msg.includes("ERR_NAME_NOT_RESOLVED") ||
        msg.includes("NS_ERROR_CONNECTION_REFUSED")
      ) {
        return {
          status: "server-unreachable",
          error: `El dev server (${BASE_URL}) no responde. Levanta 'npm run dev' antes de correr los tests.`,
        };
      }
      // Timeout u otro error de red
      return {
        status: "server-unreachable",
        error: `Error al probar la sesión contra /dashboard: ${msg}`,
      };
    } finally {
      await context.close();
    }

    if (serverError) {
      return { status: "server-unreachable", error: serverError };
    }

    // Si la URL final contiene "/login" → Supabase/middleware redirigió → sesión caducada.
    const url = new URL(finalUrl ?? BASE_URL);
    if (url.pathname.startsWith("/login")) {
      return { status: "expired" };
    }

    return { status: "alive" };
  } finally {
    await browser.close();
  }
}

setup("authenticate", async ({ page }) => {
  const creds = getCredentialsFromEnv();

  // ── 1) Probar si la sesión pre-grabada sigue viva ─────────────────────────
  const probe = await probeStorageState();

  if (probe.status === "alive") {
    console.log(
      "[auth.setup] ✓ Sesión pre-grabada VÁLIDA (navegó a /dashboard sin redirigir a /login). " +
        "Se reutiliza tests/.auth/coach.json.",
    );
    setup.skip(
      true,
      "Sesión pre-grabada activa: se reutiliza coach.json. Los tests @auth-required proceden.",
    );
    return;
  }

  if (probe.status === "server-unreachable") {
    // El dev server no está disponible: no podemos saber si la sesión es válida.
    // Fallamos explícitamente — un instrumento que miente es peor que no tener instrumento.
    throw new Error(
      `[auth.setup] ✗ IMPOSIBLE VERIFICAR LA SESIÓN — el dev server no responde.\n` +
        `  Detalle: ${probe.error}\n` +
        `  Acción: levanta 'npm run dev' y vuelve a correr los tests.\n` +
        `  NOTA: coach.json NO ha sido modificado.`,
    );
  }

  // probe.status === "expired"
  console.warn(
    "[auth.setup] ⚠ La sesión pre-grabada en tests/.auth/coach.json HA CADUCADO " +
      "(o no existe / está vacía). Intentando re-login…",
  );

  // ── 2) Sin credenciales y sesión caducada → aviso inequívoco ─────────────
  if (!creds) {
    await writeEmptyState();
    throw new Error(
      "[auth.setup] ✗ SESIÓN CADUCADA y sin credenciales en .env.test.\n" +
        "  Qué ha pasado: tests/.auth/coach.json ha expirado y no hay\n" +
        "  E2E_USER_EMAIL / E2E_USER_PASSWORD en el entorno para regenerarla.\n" +
        "  Qué hacer:\n" +
        "    1. Añade E2E_USER_EMAIL y E2E_USER_PASSWORD a .env.test, O\n" +
        "    2. Regenera manualmente tests/.auth/coach.json haciendo login en\n" +
        "       http://localhost:3000/login y exportando el storageState.\n" +
        "  Los tests @auth-required NO correrán hasta que esto esté resuelto.\n" +
        "  NOTA: coach.json ha sido reemplazado por un state vacío.",
    );
  }

  // ── 3) Intentar re-login con las credenciales del entorno ─────────────────
  console.log(
    `[auth.setup] Intentando re-login con E2E_USER_EMAIL (${creds.email})…`,
  );

  // 3a) Ir al login.
  await page.goto("/login");
  await expect(page.getByLabel(/email/i)).toBeVisible({ timeout: 10_000 });

  // 3b) Rellenar credenciales.
  await page.getByLabel(/email/i).fill(creds.email);
  await page.getByLabel(/contrase[ñn]a|password/i).fill(creds.password);

  // 3c) Enviar y esperar el redirect fuera de /login, con timeout ajustado.
  //     Hoy el form se quedó en "Entrando…" — capturamos ese caso explícitamente.
  await page.getByRole("button", { name: /entrar|iniciar|login/i }).click();

  let reloginOk = false;
  try {
    await page.waitForURL((url) => !url.pathname.startsWith("/login"), {
      timeout: RELOGIN_TIMEOUT_MS,
      waitUntil: "commit",
    });
    reloginOk = true;
  } catch {
    // El form no redirigió en RELOGIN_TIMEOUT_MS — credenciales caducadas o
    // problema en el flujo de login.
  }

  if (!reloginOk) {
    // NO sobrescribimos coach.json: dejamos el estado caducado intacto y avisamos.
    throw new Error(
      "[auth.setup] ✗ SESIÓN CADUCADA y re-login FALLIDO.\n" +
        `  La sesión pre-grabada expiró. Se intentó re-login con ${creds.email}\n` +
        `  pero el form no redirigió fuera de /login en ${RELOGIN_TIMEOUT_MS / 1000}s\n` +
        `  (el form puede haber quedado en "Entrando…" o las credenciales de\n` +
        `  .env.test también están caducadas).\n` +
        "  Qué hacer:\n" +
        "    1. Verifica que E2E_USER_EMAIL / E2E_USER_PASSWORD en .env.test son\n" +
        "       correctas y la cuenta existe en Supabase Auth.\n" +
        "    2. O regenera tests/.auth/coach.json manualmente con una sesión fresca.\n" +
        "  NOTA: tests/.auth/coach.json NO ha sido sobrescrito.\n" +
        "  DIAGNÓSTICO: confundir 'sin sesión' con 'la app está rota' es el error\n" +
        "  más caro del proyecto — si ves datos vacíos o errores de permiso RLS,\n" +
        "  comprueba PRIMERO si la sesión está viva antes de asumir un bug.",
    );
  }

  // 3d) Sanity check: hay una cookie de sesión Supabase.
  const cookies = await page.context().cookies();
  expect(
    cookies.some((c) => c.name.startsWith("sb-")),
    "No se encontró cookie de sesión Supabase tras el re-login",
  ).toBe(true);

  // 3e) Persistir el storageState.
  await fs.mkdir(AUTH_DIR, { recursive: true });
  await page.context().storageState({ path: STORAGE_STATE });

  console.log(
    "[auth.setup] ✓ Re-login exitoso. tests/.auth/coach.json actualizado.",
  );
});
