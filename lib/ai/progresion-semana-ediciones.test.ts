// @vitest-environment jsdom
/**
 * `progresion-semana-ediciones.ts` lo importa el diálogo de «Duplicar semana»
 * (navegador): su grafo de imports de VALOR no puede llegar a código de
 * servidor. Ya pasó (2-nov-2026): `sinLasDeIA` vivía en
 * `progresion-semana-revision.ts`, cuyo grafo llega a `next/headers`, y el
 * dev build se rompió. Se recorre el grafo de verdad, no solo los imports directos.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { esDeIA, sinLasDeIA } from "./progresion-semana-ediciones";

const RAIZ = path.resolve(__dirname, "../..");
const DE_SERVIDOR = /^(next\/headers|server-only|@\/lib\/supabase\/server)$/;

/** Los módulos que alcanza `fichero` por imports de valor (los `import type` no cuentan). */
function grafo(fichero: string, vistos = new Set<string>(), externos = new Set<string>()): { vistos: Set<string>; externos: Set<string> } {
  if (vistos.has(fichero)) return { vistos, externos };
  vistos.add(fichero);
  const texto = readFileSync(fichero, "utf8");
  const re = /^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\s+from\s+)?["']([^"']+)["']/gm;
  for (const m of texto.matchAll(re)) {
    const destino = m[1]!;
    if (!destino.startsWith("@/") && !destino.startsWith(".")) {
      externos.add(destino);
      continue;
    }
    if (DE_SERVIDOR.test(destino)) externos.add(destino);
    const base = destino.startsWith("@/") ? path.join(RAIZ, destino.slice(2)) : path.resolve(path.dirname(fichero), destino);
    const real = [".ts", ".tsx", "/index.ts", "/index.tsx", ""].map((e) => base + e).find((f) => existsSync(f) && !f.endsWith(path.sep) && /\.tsx?$/.test(f));
    if (real) grafo(real, vistos, externos);
  }
  return { vistos, externos };
}

const llegaAlServidor = (f: string) => {
  const { vistos, externos } = grafo(path.join(RAIZ, f));
  return [...externos].some((x) => DE_SERVIDOR.test(x)) || [...vistos].some((v) => v.endsWith(path.join("lib", "supabase", "server.ts")));
};

describe("progresion-semana-ediciones: se puede importar en el navegador", () => {
  it("el recorrido detecta lo de servidor (control: lib/supabase/server.ts)", () => {
    expect(llegaAlServidor("lib/supabase/server.ts")).toBe(true);
  });

  it("su grafo no llega a next/headers, server-only ni lib/supabase/server", () => {
    expect(llegaAlServidor("lib/ai/progresion-semana-ediciones.ts")).toBe(false);
  });

  it("quita solo las de la IA", () => {
    const suya = { semana: "s", origen: "a", accion: "igual" as const };
    const deIA = { semana: "s", origen: "b", accion: "texto" as const, titulo: "Carrera\n50'Z1", ia: true };
    expect(sinLasDeIA([suya, deIA])).toEqual([suya]);
    expect([suya, deIA].filter(esDeIA)).toEqual([deIA]);
  });
});
