/**
 * Stub de `server-only` para Vitest.
 *
 * En producción, `import "server-only"` lanza un error en tiempo de build si el
 * módulo se incluye en el bundle del cliente. En tests (Vitest / jsdom), esta
 * garantía no aplica — basta con que el módulo exista y no haga nada.
 *
 * Este stub se activa vía el alias `server-only` en vitest.config.ts.
 * Next.js NO usa este alias (no toca vitest.config), así que la protección en
 * build sigue activa. Solo afecta a Vitest.
 */

// No hace nada — la garantía la da Next.js en build, no Vitest.
export {}
