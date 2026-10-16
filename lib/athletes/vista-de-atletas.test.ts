import { describe, expect, it } from "vitest";

import { hrefDeVista, parseVistaDeAtletas } from "./vista-de-atletas";

describe("la vista de /athletes", () => {
  it("sin parámetro o con uno que no es de aquí, la lista", () => {
    expect(parseVistaDeAtletas({})).toBe("lista");
    expect(parseVistaDeAtletas({ vista: "otra" })).toBe("lista");
    expect(parseVistaDeAtletas({ vista: ["temporada", "lista"] })).toBe("temporada");
    expect(parseVistaDeAtletas({ vista: "temporada" })).toBe("temporada");
  });

  it("el enlace a la temporada conserva el resto de parámetros", () => {
    expect(hrefDeVista({ testAthletes: "1", q: "ana" }, "temporada")).toBe("/athletes?testAthletes=1&q=ana&vista=temporada");
  });

  it("el enlace a la lista no lleva ?vista= y quita el que hubiera", () => {
    expect(hrefDeVista({ vista: "temporada", testAthletes: "1" }, "lista")).toBe("/athletes?testAthletes=1");
    expect(hrefDeVista({ vista: "temporada" }, "lista")).toBe("/athletes");
  });
});
