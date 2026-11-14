import { describe, expect, it } from "vitest";

import { nombreDelEntrenador } from "./nombre-del-entrenador";

describe("nombreDelEntrenador", () => {
  it.each(["Borja Gil", "Borja", "  María  José ", "Ana-Belén"])("%s es un nombre", (n) => {
    expect(nombreDelEntrenador(n)).toBe(n.trim().replace(/\s+/g, " "));
  });
  it.each(["miguelbenito2003", "ana@club.es", "", null, undefined, "coach_borja_entrenador"])("%s no lo es", (n) => {
    expect(nombreDelEntrenador(n)).toBe("Tu entrenador");
  });
});
