import { test as setup, expect, chromium } from "@playwright/test";
import { promises as fs } from "node:fs";

import { getCredentialsFromEnv } from "./helpers/auth";
import { AUTH_DIR, CUENTA, NOMBRE_DEL_STORAGE, STORAGE_STATE, VARIABLES_DE_LA_CUENTA } from "./helpers/cuenta";
import {
  checkStoredCookieDomains,
  domainMismatchMessage,
  waitForAuthVerdict,
  AUTH_SIGNAL_SELECTOR,
} from "./helpers/session-probe";

/**
 * Auth setup (project dependency de Playwright).
 *
 * Estrategia elegida: **Opción A — login vía UI**.
 *
 * - QUÉ CUENTA lo decide `tests/helpers/cuenta.ts`: por defecto la de PRUEBA
 *   (`entrenador.prueba@entrenos.test`, sesión en `tests/.auth/coach-prueba.json`),
 *   la que usan los agentes para verificar en pantalla; la REAL del entrenador
 *   (`tests/.auth/coach.json`) solo con `E2E_CUENTA=real`, y no se usa.
 * - Navega a `/login`, rellena email + password con las credenciales de esa
 *   cuenta, envía el form y espera a ver la señal de estar DENTRO de la app.
 * - Guarda el `storageState` resultante (cookies SSR de @supabase/ssr) en el
 *   fichero de esa cuenta para que el proyecto `chromium` lo reutilice.
 *
 * Por qué Opción A y no B (signInWithPassword + inyección de cookies):
 * - Prueba el flujo real de login que usa la app.
 * - Evita acoplarse al formato interno de cookies de @supabase/ssr (chunking
 *   `sb-<ref>-auth-token.0/.1`, base64url, etc.), que es frágil entre versiones.
 *
 * Validación de la sesión pre-grabada: AFIRMATIVA, en dos pasos
 * ─────────────────────────────────────────────────────────────
 * 1. **Sin navegar**: ¿las cookies sb-* del fichero sirven para ESTE baseURL?
 *    Una cookie de dominio `localhost` no viaja a `vercel.app` — descarte
 *    inmediato y ruidoso.
 * 2. **Navegando**: se abre /dashboard con un browser efímero y se exige ver
 *    una señal que SOLO existe autenticado (`AUTH_SIGNAL_SELECTOR`: el nav
 *    lateral / el menú de cuenta, que monta `app/(app)/layout.tsx` después de
 *    resolver `supabase.auth.getUser()`).
 *
 * BUG DE RAÍZ QUE ESTO CIERRA (medido el 2026-09-21): la comprobación anterior
 * era por DESCARTE — «no he acabado en /login, luego hay sesión» — leída
 * además en el `commit` de la navegación. /dashboard responde 200 con un shell
 * (en producción, cacheado: `X-Nextjs-Prerender: 1` / `X-Vercel-Cache: HIT`) y
 * el `redirect("/login")` llega DESPUÉS del commit, así que la URL leída ahí
 * siempre era /dashboard. Resultado medido: con una cookie sb-* de valor
 * BASURA contra localhost:3000, el setup imprimía «Sesión pre-grabada VÁLIDA».
 * Y con la cookie de `localhost` contra producción, el crawl recorrió 22 rutas
 * SIN AUTENTICAR y reportó 0 hallazgos — verde por ausencia, justo la trampa
 * que este arnés existe para evitar.
 *
 * OTRO BUG DE RAÍZ, ya cerrado antes y que se conserva (2026-08-09): el
 * middleware SSR (lib/supabase/middleware.ts, vía proxy.ts) llama a
 * supabase.auth.getUser() en CADA request — si el access token había caducado,
 * esa llamada lo refresca y Supabase ROTA el refresh token. El probe usa un
 * contexto EFÍMERO: si ese refresh ocurre y el contexto se descarta sin volcar
 * las cookies nuevas, coach.json se queda con un refresh token ya invalidado.
 * `probeStorageState()` persiste el storageState ANTES de cerrar el contexto.
 */

const BASE_URL = process.env["E2E_BASE_URL"] ?? "http://localhost:3000";
export { STORAGE_STATE };

// ── Timeout para el probe de sesión activa (ms). ─────────────────────────────
// El dev server compila rutas bajo demanda y, con una sesión larga acumulando
// memoria, /dashboard puede tardar decenas de segundos en responder (~90s
// medidos con curl en vivo el 2026-08-09 — ver tests/e2e/tmp-periodizacion-
// 404-verify.spec.ts). 15s disparaba "server-unreachable" con el servidor
// SANO, solo lento — un falso "no puedo verificar la sesión". 120s da margen
// real sin dejar de fallar si el servidor está de verdad caído (esa rama la
// dispara ERR_CONNECTION_REFUSED, no el timeout).
const PROBE_TIMEOUT_MS = 120_000;

// Presupuesto para que la página se pronuncie DESPUÉS de cargar: es cuando
// llega el redirect a /login o se pinta el shell autenticado.
const VERDICT_TIMEOUT_MS = 30_000;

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
 * Resultado del probe de la sesión pre-grabada.
 */
type ProbeResult =
  | { status: "alive"; signal: string }
  | { status: "expired"; reason: string }
  | { status: "inconclusive"; error: string }
  | { status: "server-unreachable"; error: string };

/**
 * Lanza un browser headless efímero con el storageState pre-grabado, navega a
 * /dashboard y exige la SEÑAL POSITIVA de estar dentro.
 *
 * Esta función SÍ puede modificar coach.json: si el servidor respondió (con
 * independencia de si la sesión resultó viva o caducada), vuelca el
 * storageState del contexto efímero a disco ANTES de cerrarlo — necesario
 * porque la propia navegación puede haber disparado un refresh (y consiguiente
 * rotación del refresh token) en el middleware SSR. Solo se abstiene de tocar
 * el fichero cuando el servidor no llegó a responder.
 */
async function probeStorageState(): Promise<ProbeResult> {
  const domains = await checkStoredCookieDomains(STORAGE_STATE, BASE_URL);
  if (!domains.hasSbCookies) {
    // Sin cookies sb-*: tratamos como "expirado" para que el flujo de abajo
    // intente un login o avise claramente.
    return { status: "expired", reason: `${NOMBRE_DEL_STORAGE} no tiene cookies sb-*` };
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

    try {
      // `domcontentloaded` y no `commit`: con `commit` la URL leída es siempre
      // /dashboard (el shell responde 200 y el redirect llega después) — de ahí
      // venía el falso verde. Aun así la decisión NO se toma por la URL, sino
      // por la señal positiva que espera waitForAuthVerdict().
      await page.goto("/dashboard", {
        waitUntil: "domcontentloaded",
        timeout: PROBE_TIMEOUT_MS,
      });
    } catch (err) {
      const msg = (err as Error).message;
      // "net::ERR_CONNECTION_REFUSED" o "connect ECONNREFUSED" → servidor caído
      if (
        msg.includes("ERR_CONNECTION_REFUSED") ||
        msg.includes("ECONNREFUSED") ||
        msg.includes("ERR_NAME_NOT_RESOLVED") ||
        msg.includes("NS_ERROR_CONNECTION_REFUSED")
      ) {
        await context.close();
        return {
          status: "server-unreachable",
          error: `El servidor (${BASE_URL}) no responde. Levanta 'npm run dev' antes de correr los tests.`,
        };
      }
      await context.close();
      // Timeout u otro error de red
      return {
        status: "server-unreachable",
        error: `Error al probar la sesión contra /dashboard: ${msg}`,
      };
    }

    const verdict = await waitForAuthVerdict(page, VERDICT_TIMEOUT_MS);

    // ── Volcar el storageState AQUÍ (fix de 2026-08-09, se conserva) ────────
    // El middleware SSR puede haber refrescado el token durante esta
    // navegación, rotando el refresh token; esas cookies solo existen en este
    // contexto efímero. Se persisten tanto si la sesión resultó viva como
    // caducada — pero NO si el veredicto quedó sin resolver, porque entonces no
    // sabemos qué estamos guardando.
    if (verdict.status !== "inconclusive") {
      try {
        await context.storageState({ path: STORAGE_STATE });
      } catch (persistErr) {
        console.warn(
          `[auth.setup] ⚠ No se pudo volcar el storageState del probe a disco: ${(persistErr as Error).message}`,
        );
      }
    }

    await context.close();

    if (verdict.status === "authenticated") {
      return { status: "alive", signal: verdict.signal };
    }
    if (verdict.status === "anonymous") {
      return { status: "expired", reason: verdict.reason };
    }
    return {
      status: "inconclusive",
      error: `${verdict.reason} (URL final: ${verdict.url})`,
    };
  } finally {
    await browser.close();
  }
}

setup("authenticate", async ({ page }) => {
  const creds = getCredentialsFromEnv();

  // ── 0) ¿La sesión guardada sirve siquiera PARA ESTE baseURL? ──────────────
  // Descarte sin navegar: una cookie de dominio `localhost` no puede autenticar
  // contra `vercel.app` (ni al revés). Antes esto pasaba desapercibido y el
  // crawl recorría la app entera como anónimo dando 0 hallazgos.
  const domains = await checkStoredCookieDomains(STORAGE_STATE, BASE_URL);
  if (domains.hasSbCookies && !domains.matches) {
    throw new Error(
      `[auth.setup] ✗ LA SESIÓN GUARDADA NO SIRVE PARA ESTE baseURL.\n` +
        domainMismatchMessage(domains, BASE_URL, STORAGE_STATE) +
        `\n  Qué hacer:\n` +
        `    1. Para correr contra ${BASE_URL}: mueve/borra ${NOMBRE_DEL_STORAGE} y deja\n` +
        `       que el setup haga login real contra ese host (necesita ${VARIABLES_DE_LA_CUENTA}).\n` +
        `    2. O corre contra el host de la sesión guardada (sin E2E_BASE_URL para local).\n` +
        `  NOTA: ${NOMBRE_DEL_STORAGE} NO ha sido modificado.\n` +
        `  POR QUÉ ESTO FALLA EN VEZ DE SEGUIR: sin sesión, todas las rutas redirigen a\n` +
        `  /login y cualquier crawl sale en verde por ausencia — un 0 que no prueba nada.`,
    );
  }

  // ── 1) Probar si la sesión pre-grabada sigue viva ─────────────────────────
  const probe = await probeStorageState();

  if (probe.status === "alive") {
    console.log(
      `[auth.setup] ✓ Sesión pre-grabada VÁLIDA contra ${BASE_URL} — señal de sesión vista ` +
        `en /dashboard (${probe.signal}). Cuenta «${CUENTA}»: se reutiliza ${NOMBRE_DEL_STORAGE}.`,
    );
    setup.skip(
      true,
      `Sesión pre-grabada activa: se reutiliza ${NOMBRE_DEL_STORAGE}. Los tests @auth-required proceden.`,
    );
    return;
  }

  if (probe.status === "server-unreachable") {
    // El servidor no está disponible: no podemos saber si la sesión es válida.
    // Fallamos explícitamente — un instrumento que miente es peor que no tener instrumento.
    throw new Error(
      `[auth.setup] ✗ IMPOSIBLE VERIFICAR LA SESIÓN — el servidor no responde.\n` +
        `  baseURL: ${BASE_URL}\n` +
        `  Detalle: ${probe.error}\n` +
        `  Acción: levanta 'npm run dev' y vuelve a correr los tests.\n` +
        `  NOTA: ${NOMBRE_DEL_STORAGE} NO ha sido modificado.`,
    );
  }

  if (probe.status === "inconclusive") {
    // Cargó algo, pero ni señal de sesión ni pantalla de login. No inventamos
    // un veredicto: eso es exactamente lo que hacía la versión anterior.
    throw new Error(
      `[auth.setup] ✗ VEREDICTO IMPOSIBLE — /dashboard no se pronunció.\n` +
        `  baseURL: ${BASE_URL}\n` +
        `  Detalle: ${probe.error}\n` +
        `  Señal buscada: ${AUTH_SIGNAL_SELECTOR}\n` +
        `  Acción: abre ${BASE_URL}/dashboard a mano y mira qué pinta.\n` +
        `  NOTA: ${NOMBRE_DEL_STORAGE} NO ha sido modificado.`,
    );
  }

  // probe.status === "expired"
  console.warn(
    `[auth.setup] ⚠ La sesión pre-grabada en ${NOMBRE_DEL_STORAGE} NO AUTENTICA ` +
      `(${probe.reason}). Intentando re-login…`,
  );

  // ── 2) Sin credenciales y sesión caducada → aviso inequívoco ─────────────
  if (!creds) {
    await writeEmptyState();
    throw new Error(
      `[auth.setup] ✗ SESIÓN CADUCADA y sin credenciales (cuenta «${CUENTA}»).\n` +
        `  Qué ha pasado: ${NOMBRE_DEL_STORAGE} ha expirado y no hay\n` +
        `  ${VARIABLES_DE_LA_CUENTA} para regenerarla.\n` +
        `  baseURL del run: ${BASE_URL}\n` +
        "  Qué hacer:\n" +
        `    1. Pon ${VARIABLES_DE_LA_CUENTA}, O\n` +
        `    2. Regenera manualmente ${NOMBRE_DEL_STORAGE} haciendo login en\n` +
        "       http://localhost:3000/login y exportando el storageState.\n" +
        "  Los tests @auth-required NO correrán hasta que esto esté resuelto.\n" +
        `  NOTA: ${NOMBRE_DEL_STORAGE} ha sido reemplazado por un state vacío.`,
    );
  }

  // ── 3) Intentar re-login con las credenciales del entorno ─────────────────
  console.log(
    `[auth.setup] Intentando re-login de la cuenta «${CUENTA}» (${creds.email}) contra ${BASE_URL}…`,
  );

  // 3a) Ir al login.
  await page.goto("/login");
  await expect(page.getByLabel(/email/i)).toBeVisible({ timeout: 10_000 });

  // 3b) Rellenar credenciales.
  await page.getByLabel(/email/i).fill(creds.email);
  await page.getByLabel(/contrase[ñn]a|password/i).fill(creds.password);

  // 3c) Enviar y esperar a ESTAR DENTRO (señal positiva), no a "ya no estoy en
  //     /login": el redirect post-login pasa por un shell que responde 200 y
  //     salir de /login no prueba que la sesión haya cuajado.
  await page.getByRole("button", { name: /entrar|iniciar|login/i }).click();

  let landed = false;
  try {
    await page.waitForURL((url) => !url.pathname.startsWith("/login"), {
      timeout: RELOGIN_TIMEOUT_MS,
      waitUntil: "commit",
    });
    landed = true;
  } catch {
    // El form no redirigió en RELOGIN_TIMEOUT_MS — credenciales caducadas o
    // problema en el flujo de login.
  }

  const verdict = landed
    ? await waitForAuthVerdict(page, VERDICT_TIMEOUT_MS)
    : ({ status: "anonymous", reason: "el form no salió de /login", url: page.url() } as const);

  if (verdict.status !== "authenticated") {
    // NO sobrescribimos coach.json: dejamos el estado anterior intacto y avisamos.
    throw new Error(
      "[auth.setup] ✗ SESIÓN CADUCADA y re-login FALLIDO.\n" +
        `  baseURL: ${BASE_URL}\n` +
        `  Se intentó re-login con ${creds.email} pero NO se vio la señal de sesión\n` +
        `  (${AUTH_SIGNAL_SELECTOR}) en ${RELOGIN_TIMEOUT_MS / 1000}s.\n` +
        `  Veredicto: ${verdict.status} — ${verdict.reason} (URL: ${verdict.url})\n` +
        "  Qué hacer:\n" +
        `    1. Verifica que ${VARIABLES_DE_LA_CUENTA} son\n` +
        "       correctas y la cuenta existe en Supabase Auth.\n" +
        `    2. O regenera ${NOMBRE_DEL_STORAGE} manualmente con una sesión fresca.\n` +
        `  NOTA: ${NOMBRE_DEL_STORAGE} NO ha sido sobrescrito.\n` +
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
    `[auth.setup] ✓ Re-login exitoso contra ${BASE_URL} (señal: ${verdict.signal}). ` +
      `${NOMBRE_DEL_STORAGE} actualizado.`,
  );
});
