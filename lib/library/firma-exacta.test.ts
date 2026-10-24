/**
 * La firma exacta (`firma-exacta.ts`): «continuo» no firma (24-oct), y nada
 * más cambia — las diferencias de dosis, descanso, zona o modificador
 * siguen firmando distinto.
 */
import { describe, expect, it } from "vitest";

import { buscarDuplicado, firmaExacta } from "./firma-exacta";

describe("firmaExacta — «continuo» no cuenta", () => {
  it.each(["carrera", "ciclismo"] as const)("%s: `65'Z1` y `65' continuo Z1` son el mismo rodaje", (d) => {
    expect(firmaExacta("65'Z1", d, "Z1")).toBe(firmaExacta("65' continuo Z1", d, "Z1"));
    expect(firmaExacta("65' Z1 continuo", d, "Z1")).toBe(firmaExacta("65'Z1", d, "Z1"));
    expect(firmaExacta("65’ continua Z1", d, "Z1")).toBe(firmaExacta("65'Z1", d, "Z1"));
  });

  it("la duración sigue firmando: `65'Z1` ≠ `56' continuo Z1`", () => {
    expect(firmaExacta("65'Z1", "carrera", "Z1")).not.toBe(firmaExacta("56' continuo Z1", "carrera", "Z1"));
  });

  it("los otros modificadores se quedan («cuesta 5%», «faciles»)", () => {
    expect(firmaExacta("4x15' faciles.", "ciclismo", "Z1")).toBe("4x15'faciles");
    expect(firmaExacta("4x12’ PZ4, subiendo puerto", "ciclismo", "Z4")).toBe(
      firmaExacta("4x12’ PZ4, subiendo puerto", "ciclismo", "Z4"),
    );
    expect(firmaExacta("4x12’ PZ4 cuesta 5%", "ciclismo", "Z4")).not.toBe(firmaExacta("4x12’ PZ4", "ciclismo", "Z4"));
  });

  it("dentro de una serie, el descanso y las repeticiones siguen firmando", () => {
    const a = firmaExacta("4x15' Z1 r=4'Z1", "ciclismo", "Z1");
    expect(a).not.toBe(firmaExacta("4x15' Z1 r=5'Z1", "ciclismo", "Z1"));
    expect(a).not.toBe(firmaExacta("4x17' Z1 r=4'Z1", "ciclismo", "Z1"));
  });

  it("buscarDuplicado caza el rodaje de su notación contra el de máquina", () => {
    const otros = [{ workout_id: 1, variation_index: 1, texto: "65' continuo Z1" }];
    expect(buscarDuplicado("65'Z1", null, otros, "carrera", "Z1")?.workout_id).toBe(1);
    expect(buscarDuplicado("70'Z1", null, otros, "carrera", "Z1")).toBeNull();
  });
});
