import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Worktrees de agentes: cada uno es una COPIA COMPLETA del repo, build
    // incluida. Sin esto `npm run lint` linta el proyecto tres o cuatro veces
    // y escupe decenas de miles de avisos de código que ya está en main —
    // un aviso que siempre grita es un aviso que nadie lee, y el gate deja de
    // servir para nada. Los patrones de arriba son relativos a la raíz, así
    // que no cubren el `.next` de dentro de cada worktree.
    ".claude/worktrees/**",
  ]),
]);

export default eslintConfig;
