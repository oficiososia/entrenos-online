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
 * Si NO hay credenciales pero existe un coach.json válido (con cookies sb-*),
 * este setup lo REUTILIZA sin sobrescribir — la sesión pre-grabada sigue activa.
 * Solo si el archivo no existe o está vacío se escribe un storageState vacío.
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

/** Comprueba si coach.json existe y tiene al menos una cookie sb-* */
async function hasValidStorageState(): Promise<boolean> {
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

setup("authenticate", async ({ page }) => {
  const creds = getCredentialsFromEnv();

  // Si ya existe un storageState válido (cookies sb-*), lo REUTILIZAMOS sin
  // volver a loguear, aunque haya credenciales en el entorno. El login por UI es
  // frágil (la contraseña en .env.test puede estar caducada/rotada, y un fallo
  // dejaría el form en "Entrando…" sin redirigir, tumbando TODA la suite). La
  // sesión pre-grabada es la que de facto usa el proyecto `chromium`, así que es
  // la fuente de verdad. Solo si no hay storageState válido intentamos el login.
  if (await hasValidStorageState()) {
    console.log(
      "[auth.setup] Reutilizando storageState existente (tests/.auth/coach.json). " +
        "No se re-loguea (la sesión pre-grabada es válida).",
    );
    setup.skip(
      true,
      "storageState válido (cookies sb-*): se reutiliza la sesión pre-grabada. " +
        "Los tests @auth-required proceden.",
    );
    return;
  }

  if (!creds) {
    // No hay credenciales ni storageState válido: dejar state vacío.
    await writeEmptyState();
    setup.skip(
      true,
      "Sin E2E_USER_EMAIL/E2E_USER_PASSWORD y sin storageState válido: " +
        "storageState vacío generado. Los tests @auth-required se skippean.",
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
  // waitUntil:"commit" — el destino (/dashboard, /chat…) puede mantener
  // conexiones en vivo que dejan el evento `load` pendiente; basta con que la
  // navegación fuera de /login se confirme.
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), {
    timeout: 20_000,
    waitUntil: "commit",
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
