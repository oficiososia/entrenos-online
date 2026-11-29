/**
 * selectores.test.ts — Que ningún paso de ayuda apunte a la nada. Cada
 * `donde` de `TAREAS_DE_AYUDA` tiene que estar escrito, entre comillas, en un
 * fichero de `app/`, `components/` o `lib/` (fuera de `lib/ayuda/`) que hable
 * de `ayuda` (`data-ayuda="x"`, una prop `ayuda="x"` o un dato `ayuda: "x"`).
 * Si alguien cambia la UI y se lleva el elemento, este test se pone rojo en vez
 * de dejar un paso a paso que resalta un hueco. Lo busca con `git grep`
 * (incluidos los ficheros aún sin versionar).
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { TAREAS_DE_AYUDA } from "@/lib/ayuda/tareas";
import { SECCIONES_DE_AYUDA } from "@/lib/ayuda/tipos";

const RAIZ = path.resolve(__dirname, "..", "..");

function ficherosQueLoMarcan(donde: string): string[] {
  let salida = "";
  try {
    salida = execFileSync(
      "git",
      ["grep", "--untracked", "-l", "-F", `"${donde}"`, "--", "app", "components", "lib", ":(exclude)lib/ayuda"],
      { cwd: RAIZ, encoding: "utf8" },
    );
  } catch {
    // `git grep` sale con 1 cuando no encuentra nada.
    return [];
  }
  return salida
    .split("\n")
    .filter(Boolean)
    .filter((f) => readFileSync(path.join(RAIZ, f), "utf8").includes("ayuda"));
}

const DONDES = [...new Set(TAREAS_DE_AYUDA.flatMap((t) => t.pasos.map((p) => p.donde)))];

describe("los pasos de ayuda apuntan a elementos que existen", () => {
  it.each(DONDES)("data-ayuda «%s» está en el código", (donde) => {
    expect(ficherosQueLoMarcan(donde), `nadie pinta data-ayuda="${donde}"`).not.toEqual([]);
    // Cada caso lanza un `git grep`: con toda la batería en paralelo pasa de los 5 s por defecto.
  }, 30_000);
});

describe("el formato de las tareas", () => {
  it("cada id es único", () => {
    const ids = TAREAS_DE_AYUDA.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("cada tarea tiene sección conocida, ruta y al menos un paso", () => {
    const secciones = SECCIONES_DE_AYUDA.map((s) => s.clave);
    for (const t of TAREAS_DE_AYUDA) {
      expect(secciones, t.id).toContain(t.seccion);
      expect(t.empieza.startsWith("/"), t.id).toBe(true);
      expect(t.pasos.length, t.id).toBeGreaterThan(0);
    }
  });

  it("cada frase es de UNA línea corta", () => {
    for (const t of TAREAS_DE_AYUDA) {
      for (const p of t.pasos) {
        expect(p.frase.includes("\n"), `${t.id}: ${p.frase}`).toBe(false);
        expect(p.frase.length, `${t.id}: ${p.frase}`).toBeLessThanOrEqual(90);
      }
    }
  });
});
