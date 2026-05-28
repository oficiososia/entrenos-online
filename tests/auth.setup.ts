import { test as setup, expect } from "@playwright/test";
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
 * Si NO hay credenciales, este setup escribe un storageState vacío válido para
 * que el proyecto `chromium` arranque igualmente; los specs `@auth-required`
 * se autoskippean al detectar la ausencia de envs.
 */

const AUTH_DIR = path.resolve(process.cwd(), "tests", ".auth");
export const STORAGE_STATE = path.join(AUTH_DIR, "coach.json");

async function writeEmptyState(): Promise<void> {
  await fs.mkdir(AUTH_DIR, { recursive: true });
  // storageState mínimo válido para Playwright (sin sesión).
  await fs.writeFile(
    STORAGE_STATE,
    JSON.stringify({ cookies: [], origins: [] }, null, 2),
    "utf8",
  );
}

setup("authenticate", async ({ page }) => {
  const creds = getCredentialsFromEnv();

  if (!creds) {
    // Sin credenciales: deja un state vacío para no romper el proyecto
    // dependiente. Los specs @auth-required se skippearán solos.
    await writeEmptyState();
    setup.skip(
      true,
      "Sin E2E_USER_EMAIL/E2E_USER_PASSWORD: storageState vacío generado. " +
        "Los tests @auth-required se skippean.",
    );
    return;
  }

  // 1) Ir al login.
  await page.goto("/login");
  await expect(page.getByLabel(/email/i)).toBeVisible();

  // 2) Rellenar credenciales.
  await page.getByLabel(/email/i).fill(creds.email);
  await page.getByLabel(/contrase[ñn]a|password/i).fill(creds.password);

  // 3) Enviar y esperar el redirect fuera de /login.
  await page.getByRole("button", { name: /entrar|iniciar|login/i }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), {
    timeout: 20_000,
  });

  // 4) Sanity check: hay una cookie de sesión Supabase.
  const cookies = await page.context().cookies();
  expect(
    cookies.some((c) => c.name.startsWith("sb-")),
    "No se encontró cookie de sesión Supabase tras el login",
  ).toBe(true);

  // 5) Persistir el storageState.
  await fs.mkdir(AUTH_DIR, { recursive: true });
  await page.context().storageState({ path: STORAGE_STATE });
});
