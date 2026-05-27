import type { Page, BrowserContext } from "@playwright/test";

/**
 * Helpers de autenticación para tests E2E.
 *
 * Estrategias soportadas:
 *
 * 1. STORAGE_STATE — preferida. `playwright.config.ts` puede cargar
 *    `tests/.auth/coach.json` como `storageState`. El JSON se genera una vez
 *    a mano (loging via magic-link en navegador, luego `npx playwright
 *    codegen` exporta el state) y se commitea cifrado o se mantiene fuera de
 *    git (ya está en .gitignore implícito).
 *
 * 2. ADMIN JWT — para CI. Si existe la env `SUPABASE_SERVICE_ROLE_KEY`, se
 *    puede generar un access_token vía `auth.admin.generateLink` y setearlo
 *    como cookie `sb-access-token`. NO implementado aquí porque depende del
 *    proyecto Supabase del usuario; queda como TODO.
 *
 * 3. PASSWORD — la app es invitación-only (magic-link), así que esta vía no
 *    aplica salvo que el usuario de tests tenga password set vía SQL/admin
 *    API. Si E2E_USER_EMAIL/E2E_USER_PASSWORD están presentes, intentamos
 *    sign-in vía /login (form).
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
