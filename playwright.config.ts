import { defineConfig, devices } from "@playwright/test";
import path from "node:path";
import dotenv from "dotenv";

import { STORAGE_STATE } from "./tests/helpers/cuenta";

// Carga credenciales E2E desde .env.test (gitignored).
dotenv.config({ path: path.resolve(process.cwd(), ".env.test") });

/**
 * Playwright config para tests E2E del MVP v1.
 *
 * - baseURL: http://localhost:3000 (dev server local).
 * - testDir: ./tests (incluye `auth.setup.ts` y `e2e/*.spec.ts`).
 * - workers: 1 (entorno local single-dev, evita carreras en BD).
 * - retries: 0 en local; CI puede sobrescribir.
 *
 * Auth (project dependencies):
 *   - El proyecto `setup` corre `tests/auth.setup.ts`, hace login vía UI con
 *     las credenciales de la cuenta (por defecto la de PRUEBA) y guarda el
 *     storageState en `tests/.auth/coach-prueba.json` (`coach.json` = cuenta
 *     REAL, solo con E2E_CUENTA=real; ver tests/helpers/cuenta.ts).
 *   - El proyecto `chromium` depende de `setup` y reutiliza ese storageState,
 *     así que todos los specs arrancan ya autenticados (si hay credenciales).
 *   - Sin credenciales, `setup` deja un storageState vacío válido y los specs
 *     `@auth-required` se autoskippean.
 *
 * Tags soportados:
 *   @flow          → flujo barato (mock de /api/voice y/o /api/chat, no gasta $)
 *   @auth-required → necesita usuario test + E2E_USER_EMAIL / E2E_USER_PASSWORD
 *   @ai-required   → además, requiere RUN_AI_TESTS=true (gasta crédito OpenAI)
 *
 * Para correr solo tests "verdes" sin auth/IA:
 *   npx playwright test --grep-invert "@auth-required|@ai-required"
 */
// La cuenta (tests/helpers/cuenta.ts): por defecto la de PRUEBA, coach-prueba.json.
// coach.json es la cuenta REAL del entrenador: solo con E2E_CUENTA=real, y no se usa para verificar.

export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  forbidOnly: !!process.env["CI"],
  retries: process.env["CI"] ? 1 : 0,
  workers: 1,
  reporter: process.env["CI"] ? "github" : "list",
  timeout: 60_000,
  expect: { timeout: 5_000 },
  use: {
    baseURL: process.env["E2E_BASE_URL"] ?? "http://localhost:3000",
    trace: "on-first-retry",
    video: "on-first-retry",
    screenshot: "only-on-failure",
    actionTimeout: 10_000,
    // El dev server compila rutas bajo demanda; rutas pesadas
    // (/periodization/[id], /sessions/new) pueden tardar >15s en el primer hit.
    navigationTimeout: 30_000,
  },
  projects: [
    {
      name: "setup",
      testMatch: /auth\.setup\.ts/,
    },
    // teardown: persiste el storageState refrescado al terminar el proyecto
    // chromium. @supabase/ssr rota el refresh token en cada respuesta; sin esto,
    // coach.json queda con tokens revocados y el siguiente run arranca con sesión
    // muerta (síntoma: datos vacíos / redirección a /login a mitad de suite).
    {
      name: "teardown",
      testMatch: /auth\.teardown\.ts/,
    },
    {
      name: "chromium",
      testMatch: /e2e\/.*\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        storageState: STORAGE_STATE,
      },
      dependencies: ["setup"],
      teardown: "teardown",
    },
  ],
  webServer: {
    command: "npm run dev",
    url: process.env["E2E_BASE_URL"] ?? "http://localhost:3000",
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
