import { describe, expect, it } from "vitest";

import { fraseDeHerencia, quienManda } from "./quien-manda";

const ELITE = { id: "g1", nombre: "Élite", color: "azul" };

describe("quienManda — excepción → grupo → ficha", () => {
  it("sin grupo manda la ficha", () => {
    expect(quienManda({ grupo: null, excepcion: false, delGrupo: 2, deLaFicha: 4 })).toEqual({
      valor: 4,
      origen: "ficha",
      grupo: null,
    });
  });

  it("en grupo manda el grupo aunque la ficha diga otra cosa", () => {
    expect(quienManda({ grupo: ELITE, excepcion: false, delGrupo: 3, deLaFicha: 4 })).toEqual({
      valor: 3,
      origen: "grupo",
      grupo: ELITE,
    });
  });

  it("la excepción explícita gana al grupo y se marca como tal", () => {
    expect(quienManda({ grupo: ELITE, excepcion: true, delGrupo: 3, deLaFicha: 4 })).toEqual({
      valor: 4,
      origen: "excepcion",
      grupo: ELITE,
    });
  });

  it("excepción con ficha vacía ⇒ null (no se cuela el del grupo)", () => {
    expect(quienManda({ grupo: ELITE, excepcion: true, delGrupo: 3, deLaFicha: null }).valor).toBeNull();
  });

  it("grupo que no lo decide ⇒ cae a la ficha", () => {
    expect(quienManda({ grupo: ELITE, excepcion: false, delGrupo: null, deLaFicha: 4 })).toEqual({
      valor: 4,
      origen: "ficha",
      grupo: ELITE,
    });
  });

  it("un valor del grupo NO usable cae a la ficha", () => {
    const r = quienManda({ grupo: ELITE, excepcion: false, delGrupo: 99, deLaFicha: 4, usable: (v) => v <= 8 });
    expect(r).toEqual({ valor: 4, origen: "ficha", grupo: ELITE });
  });
});

describe("fraseDeHerencia — la herencia se ve", () => {
  it("dice quién manda y con qué valor", () => {
    expect(fraseDeHerencia({ origen: "grupo", grupo: ELITE }, "3+1")).toBe("En grupo Élite: manda el grupo (3+1)");
    expect(fraseDeHerencia({ origen: "excepcion", grupo: ELITE }, "4+1")).toBe(
      "En grupo Élite: excepción, manda su ficha (4+1)",
    );
    expect(fraseDeHerencia({ origen: "ficha", grupo: ELITE }, "4+1")).toBe(
      "En grupo Élite: el grupo no lo fija; manda su ficha (4+1)",
    );
    expect(fraseDeHerencia({ origen: "ficha", grupo: null }, "4+1")).toBeNull();
  });
});
