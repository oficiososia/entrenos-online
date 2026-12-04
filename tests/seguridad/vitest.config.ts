// Batería de seguridad de «Preparar carrera» (3-dic-2026). SIN COMMIT: reproducciones
// del informe docs/qa/BATERIA-SEGURIDAD-2026-12.md. Se corre con:
//   npx vitest run --config tests/seguridad/vitest.config.ts
import path from "node:path";
import { defineConfig } from "vitest/config";

const raiz = path.resolve(__dirname, "../..");

export default defineConfig({
  root: raiz,
  test: {
    environment: "node",
    globals: true,
    include: ["tests/seguridad/**/*.test.ts", "tests/seguridad/**/*.test.tsx"],
    testTimeout: 120_000,
    hookTimeout: 300_000,
  },
  resolve: {
    alias: {
      "@": raiz,
      "server-only": path.resolve(raiz, "lib/__stubs__/server-only.ts"),
    },
  },
});
