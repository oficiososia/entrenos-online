/**
 * DE QUIÉN ES EL MATERIAL DE UN NIVEL — y el titular de la sección de peldaños
 * de `/library/blocks/[blockId]` que lo dice.
 *
 * Estas pruebas vivían en `matriz-celda.test.ts` y se mudan aquí con la
 * retirada de la matriz aritmética (15-oct): el censo y el titular siguen
 * vivos en la ficha del nivel.
 */
import { describe, expect, it } from "vitest";

import { procedenciaDeCelda, tituloDeLosPeldanos } from "./procedencia-de-celda";

describe("procedenciaDeCelda — lo suyo, lo de máquina y lo que no consta", () => {
  const tres = (source: string | null | undefined) => [{ source }, { source }, { source }];

  it("separa lo suyo, lo de máquina y lo que no consta", () => {
    expect(procedenciaDeCelda(tres("coach_imported"))).toEqual({
      total: 3,
      suyos: 3,
      propuestos: 0,
      sinDeterminar: 0,
    });
    expect(procedenciaDeCelda(tres("machine_generated"))).toEqual({
      total: 3,
      suyos: 0,
      propuestos: 3,
      sinDeterminar: 0,
    });
    // `unknown` NO es «suyo»: es un origen de pleno derecho y cuenta con los
    // propuestos, igual que en la hoja del catálogo.
    expect(procedenciaDeCelda(tres("unknown"))).toEqual({
      total: 3,
      suyos: 0,
      propuestos: 3,
      sinDeterminar: 3,
    });
    // Y no declararlo TAMPOCO es «suyo»: quien no pasa `source` no ha probado
    // que el material sea de él.
    expect(procedenciaDeCelda(tres(undefined)).suyos).toBe(0);
    // El vocabulario VIEJO sigue vivo en BD y se traduce para pintar.
    expect(procedenciaDeCelda(tres("coach")).suyos).toBe(3);
    expect(procedenciaDeCelda(tres("llm_variation")).suyos).toBe(0);
    // `coach_approved` es máquina que él dejó pasar: revisado no es escrito.
    expect(procedenciaDeCelda(tres("coach_approved")).suyos).toBe(0);
  });
});

/**
 * Lo medido el 2026-08-29 sobre los 475 bloques con material: 150 tienen algún
 * peldaño que él no escribió y 122 no tienen ni uno suyo. Tres casos y no dos:
 * con mezcla ni «tuyos» ni «propuestos» es cierto por separado.
 */
describe("tituloDeLosPeldanos — el titular dice de quién es el material", () => {
  const de = (...sources: Array<string | null>) =>
    procedenciaDeCelda(sources.map((source) => ({ source })));

  it("todo suyo: se queda el nombre que le puso él", () => {
    expect(tituloDeLosPeldanos(de("coach_authored", "coach_dictated", "coach_imported"))).toBe(
      "Tus peldaños",
    );
    // El vocabulario viejo de BD también es suyo.
    expect(tituloDeLosPeldanos(de("coach", "voice"))).toBe("Tus peldaños");
  });

  it("nada suyo: la voz que él aprobó, no una inventada aquí", () => {
    expect(tituloDeLosPeldanos(de("machine_generated", "machine_composed"))).toBe(
      "Peldaños propuestos por la IA",
    );
    // `coach_approved` es máquina que él dejó pasar: revisado no es escrito.
    expect(tituloDeLosPeldanos(de("coach_approved"))).toBe("Peldaños propuestos por la IA");
    // Y no constar tampoco es ser suyo — ésta es la regresión de fondo.
    expect(tituloDeLosPeldanos(de(null, null))).toBe("Peldaños propuestos por la IA");
  });

  it("mezcla: dice el reparto en vez de firmarle el conjunto", () => {
    expect(tituloDeLosPeldanos(de("coach_authored", "machine_generated"))).toBe(
      "Peldaños: 1 tuyos y 1 propuestos por la IA",
    );
    expect(tituloDeLosPeldanos(de("coach_imported", "coach_imported", null))).toBe(
      "Peldaños: 2 tuyos y 1 propuestos por la IA",
    );
  });

  it("sin material no afirma nada de nadie", () => {
    expect(tituloDeLosPeldanos(de())).toBe("Peldaños");
  });
});
