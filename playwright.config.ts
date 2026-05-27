import { defineConfig, devices } from "@playwright/test";

/**
 * Playwright config para tests E2E del MVP v1.
 *
 * - baseURL: http://localhost:3000 (dev server local).
 * - testDir: ./tests/e2e.
 * - workers: 1 (entorno local single-dev, evita carreras en BD).
 * - retries: 0 en local; CI puede sobrescribir.
 * - storageState opcional: si existe `tests/.auth/coach.json` (generado por el
 *   helper `loginAs`), los specs autenticados lo usan automáticamente.
 *
 * Tags soportados:
 *   @auth-required → necesita usuario test + E2E_USER_EMAIL / E2E_USER_PASSWORD
 *   @ai-required   → además, requiere RUN_AI_TESTS=true (gasta crédito OpenAI)
 *
 * Para correr solo tests "verdes" sin auth/IA:
 *   npx playwright test --grep-invert "@auth-required|@ai-required"
 */
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  forbidOnly: !!process.env["CI"],
  retries: process.env["CI"] ? 1 : 0,
  workers: 1,
  reporter: process.env["CI"] ? "github" : "list",
  timeout: 30_000,
  expect: { timeout: 5_000 },
  use: {
    baseURL: process.env["E2E_BASE_URL"] ?? "http://localhost:3000",
    trace: "on-first-retry",
    video: "on-first-retry",
    screenshot: "only-on-failure",
    actionTimeout: 10_000,
    navigationTimeout: 15_000,
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: "npm run dev",
    url: process.env["E2E_BASE_URL"] ?? "http://localhost:3000",
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
