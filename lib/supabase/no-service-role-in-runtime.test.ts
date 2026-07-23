import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

/**
 * Guardia: la clave service_role NO puede volver al runtime.
 *
 * Historia (por la que existe este test):
 * - 56b327a (16-jun) sacó el service_role de la app: borró `lib/supabase/admin.ts`
 *   y pasó lo que de verdad necesitaba privilegios a RPCs SECURITY DEFINER.
 *   Desde entonces la variable NO está configurada en Vercel, a propósito.
 * - 3234879 (24-jun, el del RAG) la reintrodujo sin darse cuenta en las server
 *   actions de /knowledge. `createClient(url, undefined)` lanza
 *   "Error: supabaseKey is required." → la feature estuvo rota en producción y
 *   nada lo impidió ni lo avisó.
 *
 * Regla: en `app/` y `lib/` (código que se ejecuta en Vercel) se usa SIEMPRE el
 * cliente de sesión de `@/lib/supabase/server`. Si algo necesita de verdad
 * saltarse la RLS, va en una función SECURITY DEFINER en
 * `supabase/migrations/`, no en una clave de servicio.
 *
 * `scripts/` queda FUERA a propósito: corre en local con `.env.local`, nunca en
 * Vercel, y ahí la clave es legítima (seeds, backfills, evals).
 */

const REPO_ROOT = path.resolve(__dirname, "..", "..");

/** Directorios de runtime: lo que Vercel ejecuta. */
const RUNTIME_DIRS = ["app", "lib"];

/**
 * Construido por concatenación para que este propio fichero no cuente como
 * infracción ni al leerlo ni al hacer `grep` sobre el repo. El nombre completo
 * de la variable es SUPABASE_SERVICE_ROLE_KEY.
 */
const FORBIDDEN = ["SUPABASE", "SERVICE", "ROLE", "KEY"].join("_");

const SELF = path.basename(__filename);

/**
 * Los comentarios SÍ pueden nombrar la variable — de hecho interesa que la
 * nombren para explicar por qué no se usa. Lo que se prohíbe es el código.
 * El `(^|[^:])` evita comerse el `//` de una URL (`https://…`) y perder de
 * vista lo que venga después en esa misma línea.
 */
function stripComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
}

function collectSourceFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry === ".next") continue;
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      collectSourceFiles(full, acc);
    } else if (/\.(ts|tsx)$/.test(entry) && entry !== SELF) {
      acc.push(full);
    }
  }
  return acc;
}

describe("service_role fuera del runtime", () => {
  it("ningún fichero de app/ o lib/ usa la clave de servicio en código", () => {
    const offenders: string[] = [];

    for (const dir of RUNTIME_DIRS) {
      for (const file of collectSourceFiles(path.join(REPO_ROOT, dir))) {
        if (stripComments(readFileSync(file, "utf8")).includes(FORBIDDEN)) {
          offenders.push(path.relative(REPO_ROOT, file).replace(/\\/g, "/"));
        }
      }
    }

    expect(
      offenders,
      `Estos ficheros de runtime usan ${FORBIDDEN}, que NO existe en Vercel ` +
        `(se quitó en 56b327a) — el cliente reventará con "supabaseKey is required":\n` +
        offenders.map((f) => `  - ${f}`).join("\n") +
        `\n\nUsa el cliente de sesión de "@/lib/supabase/server". Si de verdad hace ` +
        `falta saltarse la RLS, escribe una policy o una función SECURITY DEFINER en ` +
        `supabase/migrations/ (ver 20260723120000_knowledge_methodology_coach_writes_rls.sql). ` +
        `Los scripts de scripts/ sí pueden usarla: corren en local, no en Vercel.`,
    ).toEqual([]);
  });

  it("detecta la reintroducción en código pero no en comentarios", () => {
    // Sanity-check del detector: sin esto, el test de arriba podría quedarse
    // verde para siempre por un fallo tonto (regex que se lo come todo, etc.).
    const codigo = `const supabase = createClient(url, process.env.${FORBIDDEN}!);`;
    const comentarioLinea = `// ojo: ${FORBIDDEN} no existe en Vercel`;
    const comentarioBloque = `/**\n * ${FORBIDDEN} se quitó en 56b327a.\n */`;
    const urlEnLaMismaLinea = `const u = "https://x.co"; const k = process.env.${FORBIDDEN};`;

    expect(stripComments(codigo).includes(FORBIDDEN)).toBe(true);
    expect(stripComments(comentarioLinea).includes(FORBIDDEN)).toBe(false);
    expect(stripComments(comentarioBloque).includes(FORBIDDEN)).toBe(false);
    expect(stripComments(urlEnLaMismaLinea).includes(FORBIDDEN)).toBe(true);
  });
});
