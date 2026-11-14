// @vitest-environment node
/**
 * La regla del nombre del entrenador no diverge de la de Nexo: el fichero es el
 * mismo (salvo la línea 1, la cabecera ORIGINAL/ESPEJO) y su test, idéntico.
 * Sin el repo hermano al lado (CI), no se ejecuta.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const NEXO = path.resolve(__dirname, "../../../entrenos-atleta");
const leer = (f: string) => readFileSync(f, "utf8").replace(/\r\n/g, "\n");
const sinCabecera = (f: string) => leer(f).split("\n").slice(1).join("\n");

describe.skipIf(!existsSync(path.join(NEXO, "lib/athlete")))("espejo del nombre del entrenador con Nexo", () => {
  it("nombre-del-entrenador.ts es idéntico al de Nexo", () => {
    expect(sinCabecera(path.resolve(__dirname, "nombre-del-entrenador.ts"))).toBe(
      sinCabecera(path.join(NEXO, "lib/athlete/nombre-del-entrenador.ts")),
    );
  });
  it("su test es idéntico al de Nexo", () => {
    expect(leer(path.resolve(__dirname, "nombre-del-entrenador.test.ts"))).toBe(
      leer(path.join(NEXO, "lib/athlete/nombre-del-entrenador.test.ts")),
    );
  });
});
