import { describe, expect, it } from "vitest";

import { origenDeLaSemanaTipo, origenesDeRellenar } from "./rellenar";

const bloque = (propia: boolean, n: number) => ({
  mesocicloId: "m1",
  inicio: "2027-01-04",
  fin: "2027-01-31",
  propia,
  sesiones: Array.from({ length: n }, () => ({}) as never),
});

describe("origenDeLaSemanaTipo", () => {
  it("el bloque con la suya manda", () => {
    const o = origenDeLaSemanaTipo({ bloqueId: "m1", bloqueNombre: "Base", miniSemanas: [bloque(true, 6)], pinesDeLaTemporada: 3, dueno: "atleta" });
    expect(o).toEqual({ de: "bloque", texto: "La del bloque Base · 6 sesiones" });
  });

  it("sin la suya (o vacía), la de la temporada; sin nada, ninguna", () => {
    expect(origenDeLaSemanaTipo({ bloqueId: "m1", bloqueNombre: "B", miniSemanas: [bloque(true, 0)], pinesDeLaTemporada: 2, dueno: "grupo" }).de).toBe("temporada");
    expect(origenDeLaSemanaTipo({ bloqueId: "m1", bloqueNombre: "B", miniSemanas: [bloque(false, 0)], pinesDeLaTemporada: 2, dueno: "atleta" }).texto).toContain("su temporada");
    expect(origenDeLaSemanaTipo({ bloqueId: null, bloqueNombre: null, miniSemanas: null, pinesDeLaTemporada: 0, dueno: "atleta" }).de).toBe("ninguna");
  });
});

describe("origenesDeRellenar", () => {
  const tipo = { de: "bloque" as const, texto: "" };
  it("atleta: los cuatro; grupo: sin Foto ni IA", () => {
    expect(origenesDeRellenar({ dueno: "atleta", semanaTipo: tipo, anteriorConSesiones: true })).toEqual(["semana_tipo", "copiar", "foto", "ia"]);
    expect(origenesDeRellenar({ dueno: "grupo", semanaTipo: tipo, anteriorConSesiones: false })).toEqual(["semana_tipo"]);
    expect(origenesDeRellenar({ dueno: "grupo", semanaTipo: { de: "ninguna", texto: "" }, anteriorConSesiones: false })).toEqual([]);
  });
});
