import type { Page, BrowserContext } from "@playwright/test";

/**
 * Helpers de autenticación para tests E2E.
 *
 * Estrategia ACTIVA (Opción A): login vía UI en `tests/auth.setup.ts`, que es
 * un proyecto `setup` (dependency del proyecto `chromium`). Hace login con
 * E2E_USER_EMAIL/E2E_USER_PASSWORD y guarda el storageState en
 * `tests/.auth/coach.json`. Todos los specs arrancan ya autenticados.
 *
 * Estos helpers cubren utilidades complementarias:
 * - `getCredentialsFromEnv` / `authSetupAvailable`: detección de credenciales
 *   para que los specs @auth-required se autoskippeen cuando faltan.
 * - `loginAs`: login manual vía form /login (usado por auth.setup.ts y por
 *   tests que quieran loguearse explícitamente, p.ej. tras un logout).
 * - `clearSession`: limpia cookies/permits para tests de "sin sesión".
 *
 * El form /login (LoginForm) tiene email + password (la app usa
 * signInWithPassword en una server action). Por eso `loginAs` funciona.
 */

export interface E2ECredentials {
  email: string;
  password: string;
}

export function getCredentialsFromEnv(): E2ECredentials | null {
  const email = process.env["E2E_USER_EMAIL"];
  const password = process.env["E2E_USER_PASSWORD"];
  if (!email || !password) return null;
  return { email, password };
}

export function authSetupAvailable(): boolean {
  // Storage-state preconfigurado vía playwright.config?
  // O credenciales para login programático?
  return getCredentialsFromEnv() !== null;
}

/**
 * Intenta loguearse vía formulario /login con email+password. Sólo funciona si
 * el usuario de tests tiene password en Supabase Auth (no es el flujo normal
 * de invitación; usar service_role para setearlo previamente).
 */
export async function loginAs(
  page: Page,
  creds: E2ECredentials,
): Promise<void> {
  await page.goto("/login");
  await page.getByLabel(/email/i).fill(creds.email);
  // El form de la app puede no tener input password si está en magic-link only.
  // En ese caso este helper falla y la suite debe usar storageState.
  const passwordInput = page.getByLabel(/contraseña|password/i);
  if (await passwordInput.count() === 0) {
    throw new Error(
      "loginAs: el form /login no expone input de password. " +
        "Usa storageState pre-grabado o un endpoint admin.",
    );
  }
  await passwordInput.fill(creds.password);
  await page.getByRole("button", { name: /entrar|iniciar|login/i }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
}

/**
 * Limpia toda la sesión del contexto (cookies + storage). Útil para tests de
 * logout o de "sin sesión, redirect a /login".
 */
export async function clearSession(context: BrowserContext): Promise<void> {
  await context.clearCookies();
  await context.clearPermissions();
}
