/**
 * server-only-stub.cjs — para correr con tsx, fuera de Next, código que lleva
 * `import "server-only"` (y que tira de `@/lib/supabase/server`, que usa
 * `cookies()`). Parchea `Module._load`:
 *   · "server-only"            → {} (el paquete real lanza fuera de react-server);
 *   · "@/lib/supabase/server"  → el shim de eval (cliente service-role, `shims/supabase-server.ts`).
 *
 * Uso: NODE_OPTIONS=--require=./scripts/eval/shims/server-only-stub.cjs, o
 * importándolo el PRIMERO en el arnés (lo hace `scripts/eval/swim-pro-bucle.ts`).
 * Idempotente.
 */
const Module = process.getBuiltinModule("node:module");
const path = process.getBuiltinModule("node:path");

if (!Module.__stubServerOnly) {
  Module.__stubServerOnly = true;
  const original = Module._load;
  const shimSupabase = path.join(__dirname, "supabase-server.ts");
  Module._load = function (request, parent, isMain) {
    if (request === "server-only") return {};
    if (request === "@/lib/supabase/server") return original.call(this, shimSupabase, parent, isMain);
    return original.call(this, request, parent, isMain);
  };
}
