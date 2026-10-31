import { describe, expect, it } from "vitest";

import { controlesDeLaCopia } from "./retoque-de-la-copia";

describe("controlesDeLaCopia — duración", () => {
  it("un rodaje de carrera sube y baja 5’ y la distancia en proporción", () => {
    const c = controlesDeLaCopia({ texto: "Carrera\n45'Z1", disciplina: "carrera", duracionS: 2700, distanciaM: 9830 });
    expect(c.duracion?.mas).toEqual({ titulo: "Carrera\n50'Z1", duracionS: 3000, distanciaM: 10920 });
    expect(c.duracion?.menos).toEqual({ titulo: "Carrera\n40'Z1", duracionS: 2400, distanciaM: 8740 });
  });

  it("un rodaje de bici, 15’", () => {
    const c = controlesDeLaCopia({ texto: "Ciclismo\n180'Z1", disciplina: "ciclismo", duracionS: 10800, distanciaM: null });
    expect(c.duracion?.mas?.titulo).toBe("Ciclismo\n195'Z1");
    expect(c.duracion?.mas?.duracionS).toBe(11700);
    expect(c.duracion?.menos?.titulo).toBe("Ciclismo\n165'Z1");
  });

  it("un nado continuo en metros, 100 m (y la duración a su ritmo)", () => {
    const c = controlesDeLaCopia({ texto: "2000 Z1", disciplina: "natacion", duracionS: 2400, distanciaM: 2000 });
    expect(c.duracion?.mas).toEqual({ titulo: "2100 Z1", duracionS: 2520, distanciaM: 2100 });
    expect(c.duracion?.menos?.titulo).toBe("1900 Z1");
  });

  it("una serie no tiene − / + de duración (su palanca son las series)", () => {
    const c = controlesDeLaCopia({ texto: "20'Z1 3x10'Z3/3'Z1 10'Z1", disciplina: "ciclismo", duracionS: 3540, distanciaM: null });
    expect(c.duracion).toBeNull();
    expect(c.series).not.toBeNull();
  });

  it("sin texto que leer, mueve solo la duración planificada (y la distancia en proporción)", () => {
    const c = controlesDeLaCopia({ texto: "Carrera", disciplina: "carrera", duracionS: 3600, distanciaM: 12000 });
    expect(c.duracion?.mas).toEqual({ titulo: "Carrera", duracionS: 3900, distanciaM: 13000 });
    expect(c.duracion?.menos).toEqual({ titulo: "Carrera", duracionS: 3300, distanciaM: 11000 });
    expect(c.series).toBeNull();
    expect(c.zona).toBeNull();
  });

  it("la fuerza no tiene controles", () => {
    expect(controlesDeLaCopia({ texto: "Fuerza · 3 x 8", disciplina: "gimnasio", duracionS: 2700, distanciaM: null })).toEqual({
      duracion: null,
      series: null,
      trozo: null,
      zona: null,
    });
  });
});

describe("controlesDeLaCopia — series", () => {
  it("la vuelta que envuelve la serie principal: 2x(3x100Z8) → 3x / 1x", () => {
    const c = controlesDeLaCopia({ texto: "2x(3x100Z8)", disciplina: "natacion", duracionS: 600, distanciaM: 600 });
    expect(c.series?.valor).toBe(2);
    expect(c.series?.mas?.titulo).toBe("3x(3x100Z8)");
    expect(c.series?.mas?.distanciaM).toBe(900);
    expect(c.series?.mas?.duracionS).toBe(900);
    expect(c.series?.menos?.titulo).toBe("1x(3x100Z8)");
  });

  it("con calentamiento y vuelta a la calma, solo la serie", () => {
    const c = controlesDeLaCopia({ texto: "300Z1 2x(3x100Z8) 200Z1", disciplina: "natacion", duracionS: null, distanciaM: 1100 });
    expect(c.series?.mas?.titulo).toBe("300Z1 3x(3x100Z8) 200Z1");
    expect(c.series?.mas?.distanciaM).toBe(1400);
  });

  it("las repeticiones de la pieza principal: 3x10'Z3 → 4x, y la duración sube 13’", () => {
    const c = controlesDeLaCopia({ texto: "Ciclismo\n20'Z1 3x10'Z3/3'Z1 10'Z1", disciplina: "ciclismo", duracionS: 3540, distanciaM: null });
    expect(c.series?.valor).toBe(3);
    expect(c.series?.mas?.titulo).toBe("Ciclismo\n20'Z1 4x10'Z3/3'Z1 10'Z1");
    expect(c.series?.mas?.duracionS).toBeGreaterThan(3540);
    expect(c.series?.menos?.titulo).toBe("Ciclismo\n20'Z1 2x10'Z3/3'Z1 10'Z1");
  });

  it("su carrera de calidad: el 4x del bloque Z5-Z7, no el de las rectas", () => {
    const t = "Carrera\n16'Z1 4x40\" PROG 4x1'Z5/1'Z1/1'Z6/1'Z1/30\"Z7/1'Z1 10'Z1";
    const c = controlesDeLaCopia({ texto: t, disciplina: "carrera", duracionS: 3330, distanciaM: 11230 });
    expect(c.series?.valor).toBe(4);
    expect(c.series?.mas?.titulo).toBe("Carrera\n16'Z1 4x40\" PROG 5x1'Z5/1'Z1/1'Z6/1'Z1/30\"Z7/1'Z1 10'Z1");
    expect(c.series?.menos?.titulo).toBe("Carrera\n16'Z1 4x40\" PROG 3x1'Z5/1'Z1/1'Z6/1'Z1/30\"Z7/1'Z1 10'Z1");
  });

  it("un rodaje partido también cuenta sus repeticiones", () => {
    const c = controlesDeLaCopia({ texto: "Ciclismo · RODILLO\n4x22' faciles.", disciplina: "ciclismo", duracionS: 6000, distanciaM: null });
    expect(c.series?.mas?.titulo).toBe("Ciclismo · RODILLO\n5x22' faciles.");
  });

  it("de una repetición no se baja a cero", () => {
    const c = controlesDeLaCopia({ texto: "1x(3x100Z8)", disciplina: "natacion", duracionS: null, distanciaM: 300 });
    expect(c.series?.menos).toBeNull();
    expect(c.series?.mas?.titulo).toBe("2x(3x100Z8)");
  });

  it("un rodaje de una pieza no tiene series", () => {
    expect(controlesDeLaCopia({ texto: "45'Z1", disciplina: "carrera", duracionS: 2700, distanciaM: null }).series).toBeNull();
  });
});

describe("controlesDeLaCopia — zona", () => {
  it("la única zona que escribe: 45'Z1 → 45'Z2", () => {
    const c = controlesDeLaCopia({ texto: "Carrera\n45'Z1", disciplina: "carrera", duracionS: 2700, distanciaM: 9830 });
    expect(c.zona?.actual).toBe("Z1");
    const z2 = c.zona?.opciones.find((o) => o.zona === "Z2");
    expect(z2?.retoque).toEqual({ titulo: "Carrera\n45'Z2", duracionS: 2700, distanciaM: 9830 });
    expect(c.zona?.opciones.find((o) => o.zona === "Z1")?.retoque.titulo).toBe("Carrera\n45'Z1");
  });

  it("con varias, la de su pieza principal y nada más", () => {
    const c = controlesDeLaCopia({ texto: "20'Z1 3x10'Z3/3'Z1 10'Z1", disciplina: "ciclismo", duracionS: 3540, distanciaM: null });
    expect(c.zona?.actual).toBe("Z3");
    expect(c.zona?.opciones.find((o) => o.zona === "Z4")?.retoque.titulo).toBe("20'Z1 3x10'Z4/3'Z1 10'Z1");
  });

  it("sin zona escrita no hay selector", () => {
    expect(controlesDeLaCopia({ texto: "4x22' faciles.", disciplina: "ciclismo", duracionS: 6000, distanciaM: null }).zona).toBeNull();
  });
});

describe("controlesDeLaCopia — trozo (nado por series)", () => {
  it("5x400/20\" Z2 BR PA: el trozo sube a 500 y baja a 350, con las mismas series", () => {
    const c = controlesDeLaCopia({ texto: "Natación\n5x400/20\" Z2 BR PA", disciplina: "natacion", duracionS: 2400, distanciaM: 2000 });
    expect(c.duracion).toBeNull();
    expect(c.series?.valor).toBe(5);
    expect(c.trozo?.valor).toBe(400);
    expect(c.trozo?.mas).toEqual({ titulo: "Natación\n5x500/20\" Z2 BR PA", duracionS: 3000, distanciaM: 2500 });
    expect(c.trozo?.menos?.titulo).toBe("Natación\n5x350/20\" Z2 BR PA");
    expect(c.trozo?.menos?.distanciaM).toBe(1750);
  });

  it("con calentamiento y vuelta a la calma, solo el trozo de la serie", () => {
    const c = controlesDeLaCopia({ texto: "300Z1 8x100Z4/20\" 200Z1", disciplina: "natacion", duracionS: null, distanciaM: 1300 });
    expect(c.trozo?.valor).toBe(100);
    expect(c.trozo?.mas?.titulo).toBe("300Z1 8x125Z4/20\" 200Z1");
    expect(c.trozo?.menos?.titulo).toBe("300Z1 8x75Z4/20\" 200Z1");
  });

  it("un nado continuo no tiene trozo (su − / + es la duración)", () => {
    const c = controlesDeLaCopia({ texto: "2000 Z1", disciplina: "natacion", duracionS: 2400, distanciaM: 2000 });
    expect(c.trozo).toBeNull();
    expect(c.duracion).not.toBeNull();
  });

  it("sin distancia planificada, la duración se mueve a lo que mide el texto (el trozo y las series)", () => {
    const c = controlesDeLaCopia({ texto: "5x400/20\" Z2 BR PA", disciplina: "natacion", duracionS: 3000, distanciaM: null });
    expect(c.trozo?.mas).toEqual({ titulo: "5x500/20\" Z2 BR PA", duracionS: 3750, distanciaM: null });
    expect(c.series?.mas).toEqual({ titulo: "6x400/20\" Z2 BR PA", duracionS: 3600, distanciaM: null });
  });

  it("una serie de bici no tiene trozo", () => {
    expect(controlesDeLaCopia({ texto: "20'Z1 3x10'Z3/3'Z1 10'Z1", disciplina: "ciclismo", duracionS: 3540, distanciaM: null }).trozo).toBeNull();
  });
});
