import { defineConfig } from "vitest/config";
import path from "node:path";

/**
 * Vitest config para unit tests puros (sin Next, sin server).
 *
 * - Alias `@/` apunta a la raíz del proyecto (consistente con tsconfig.json).
 * - Env `jsdom` para que módulos que toquen `window` no rompan (los unit tests
 *   actuales son puros, pero dejamos jsdom por defecto para Testing Library).
 * - Excluye `node_modules`, `.next`, `tests/e2e` (Playwright).
 * - Alias `server-only` → stub vacío para que módulos server-only se puedan
 *   importar en tests sin fallar en la fase de transform de Vite. El stub no
 *   hace nada; la garantía de "solo servidor" la da Next.js en build, no Vitest.
 *   Patrón consistente con find-similar-blocks.test.ts y variante de
 *   https://github.com/nicholasgasior/next-server-only-testing.
 */
export default defineConfig({
  test: {
    environment: "jsdom",
    globals: true,
    include: [
      "lib/**/*.test.ts",
      "lib/**/*.test.tsx",
      "app/**/*.test.ts",
      "app/**/*.test.tsx",
      "components/**/*.test.ts",
      "components/**/*.test.tsx",
    ],
    exclude: ["node_modules", ".next", "tests/e2e/**"],
    setupFiles: [],
    css: false,
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "."),
      // Stub de "server-only" para tests (Next lo hace cumplir en build).
      "server-only": path.resolve(__dirname, "lib/__stubs__/server-only.ts"),
    },
  },
});
