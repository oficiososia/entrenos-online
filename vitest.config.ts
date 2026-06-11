import { defineConfig } from "vitest/config";
import path from "node:path";

/**
 * Vitest config para unit tests puros (sin Next, sin server).
 *
 * - Alias `@/` apunta a la raíz del proyecto (consistente con tsconfig.json).
 * - Env `jsdom` para que módulos que toquen `window` no rompan (los unit tests
 *   actuales son puros, pero dejamos jsdom por defecto para Testing Library).
 * - Excluye `node_modules`, `.next`, `tests/e2e` (Playwright).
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
    },
  },
});
