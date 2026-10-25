/**
 * Las 20 frases del pedido (§2 de la propuesta). Son MÍAS, en su vocabulario:
 * sesgo declarado. Sus frases reales se registran cuando la pantalla se use.
 */
import { describe, expect, it } from "vitest";

import { leerPedido, textoDeLoQueFalta, type Pedido } from "@/lib/library/pedido/leer-pedido";

type Esperado = Partial<Pick<Pedido, "disciplina" | "duracionS" | "metros" | "zona" | "forma" | "pieza" | "contexto" | "objetivo" | "zonaDelResto">>;

const FRASES: Array<[string, Esperado]> = [
  ["2 h bici series Z4", { disciplina: "ciclismo", duracionS: 7200, zona: "Z4", forma: "series" }],
  ["dos horas en bici con series en zona 4", { disciplina: "ciclismo", duracionS: 7200, zona: "Z4", forma: "series" }],
  ["1h30 rodaje Z2", { disciplina: "carrera", duracionS: 5400, zona: "Z2", forma: "continuo" }],
  ["tirada de 20 km aeróbico", { disciplina: "carrera", metros: 20000, zona: "Z2", forma: "continuo" }],
  ["piscina 3000m Z3", { disciplina: "natacion", metros: 3000, zona: "Z3" }],
  ["120' bici 4x12' PZ4 r=4' PZ1", { disciplina: "ciclismo", duracionS: 7200, zona: "Z4", pieza: "4x12' PZ4 r=4' PZ1", forma: "series" }],
  ["bici dos horas y media umbral", { disciplina: "ciclismo", duracionS: 9000, zona: "Z4" }],
  ["rodillo 1h umbral", { disciplina: "ciclismo", duracionS: 3600, zona: "Z4", contexto: "rodillo" }],
  // Lo pedido no se redondea a su grano: 1h15 es 1h15.
  ["1h15 carrera series Z5", { disciplina: "carrera", duracionS: 4500, zona: "Z5", forma: "series" }],
  ["hora y media de bici continuo Z3", { disciplina: "ciclismo", duracionS: 5400, zona: "Z3", forma: "continuo" }],
  ["2h bici Z4 subiendo puerto", { disciplina: "ciclismo", duracionS: 7200, zona: "Z4", contexto: "subiendo puerto" }],
  ["2 horas bici Z4 en llano mantenimiento", { disciplina: "ciclismo", duracionS: 7200, zona: "Z4", contexto: "en llano", objetivo: "mantenimiento" }],
  ["90 minutos bici Z2 resto en Z1", { disciplina: "ciclismo", duracionS: 5400, zona: "Z2", zonaDelResto: "Z1" }],
  ["nado 2.500 metros técnica Z1", { disciplina: "natacion", metros: 2500, zona: "Z1" }],
  ["media hora correr suave", { disciplina: "carrera", duracionS: 1800, zona: "Z1" }],
  ["2:00 bici 6x8' PZ4, subiendo puerto", { disciplina: "ciclismo", duracionS: 7200, zona: "Z4", pieza: "6x8' PZ4", contexto: "subiendo puerto" }],
  ["carrera 50' tempo", { disciplina: "carrera", duracionS: 3000, zona: "Z3" }],
  ["3h bici fondo", { disciplina: "ciclismo", duracionS: 10800, zona: "Z2" }],
  ["1h40 bici 10x3' Z4 r=2' Z1 y el resto Z2", { disciplina: "ciclismo", duracionS: 6000, zona: "Z4", pieza: "10x3' Z4 r=2' Z1", zonaDelResto: "Z2" }],
  ["bici 2 h cuestas Z5", { disciplina: "ciclismo", duracionS: 7200, zona: "Z5", contexto: "cuestas" }],
];

describe("leerPedido · las 20 frases", () => {
  it.each(FRASES)("%s", (frase, esperado) => {
    const p = leerPedido(frase);
    expect(p).toMatchObject(esperado);
    expect(p.falta).toEqual([]);
  });

  it("las lee enteras: ninguna deja texto sin leer salvo la de técnica", () => {
    const sinLeer = FRASES.map(([f]) => [f, leerPedido(f).sinLeer] as const).filter(([, s]) => s !== "");
    expect(sinLeer).toEqual([["nado 2.500 metros técnica Z1", "tecnica"]]);
  });
});

describe("leerPedido · lo que falta y lo que trae el pop-up", () => {
  it("sin deporte, el del pop-up; sin zona, la pide", () => {
    const p = leerPedido("2 h series", { disciplina: "ciclismo" });
    expect(p.disciplina).toBe("ciclismo");
    expect(p.falta).toEqual(["zona"]);
  });

  it("la duración pedida NO se redondea a su grano (1h15 es 1h15; 1h47 es 1h47)", () => {
    expect(leerPedido("1h15 bici Z2").duracionS).toBe(75 * 60);
    expect(leerPedido("1h47 bici Z2").duracionS).toBe(107 * 60);
    expect(leerPedido("75' carrera Z2").duracionS).toBe(75 * 60);
  });

  it("1h15 y 1h20 son dos pedidos", () => {
    expect(leerPedido("1h15 bici Z2").duracionS).not.toBe(leerPedido("1h20 bici Z2").duracionS);
  });

  it("la zona del pop-up manda solo si el texto no dice otra", () => {
    expect(leerPedido("2 h series", { disciplina: "ciclismo", zona: "Z4" })).toMatchObject({ zona: "Z4", falta: [] });
    expect(leerPedido("2 h series Z3", { disciplina: "ciclismo", zona: "Z4" }).zona).toBe("Z3");
    expect(leerPedido("2 h umbral", { disciplina: "ciclismo", zona: "Z2" }).zona).toBe("Z4");
  });

  it("lo que no entiende lo deja literal", () => {
    expect(leerPedido("2h bici Z4 con cadencia alta").sinLeer).toBe("cadencia alta");
  });
});

describe("dos maneras de pedir lo mismo", () => {
  it("se leen igual", () => {
    const campos = (p: Pedido) => [p.disciplina, p.zona, p.forma, p.duracionS, p.metros, p.contexto, p.pieza];
    expect(campos(leerPedido("dos horas de bici, series en zona 4"))).toEqual(campos(leerPedido("2 h bici series Z4")));
  });
});

describe("la serie que él dice (16-oct: «tres dos descanso» salían sin leer)", () => {
  const SU_PEDIDO = "dos horas de bici con tres series de 5 minutos en z4 con dos de descanso";

  it("su pedido se lee ENTERO: 3 repeticiones de 5’ con 2’ de descanso", () => {
    const p = leerPedido(SU_PEDIDO);
    expect(p).toMatchObject({ disciplina: "ciclismo", duracionS: 7200, zona: "Z4", forma: "series" });
    expect(p.serie).toEqual({ repeticiones: 3, trabajo: 300, unidadDelTrabajo: "s", descansoS: 120 });
    expect(p.sinLeer).toBe("");
    expect(p.falta).toEqual([]);
  });

  it.each([
    ["2h bici 3 series de 5' Z4 r=2'", { repeticiones: 3, trabajo: 300, unidadDelTrabajo: "s", descansoS: 120 }],
    ["1h carrera cuatro series de 6 minutos z4 con 2 minutos de recuperación", { repeticiones: 4, trabajo: 360, unidadDelTrabajo: "s", descansoS: 120 }],
    ["1h carrera diez repeticiones de 400 metros z5 descanso de 90 segundos", { repeticiones: 10, trabajo: 400, unidadDelTrabajo: "m", descansoS: 90 }],
    ["2 h bici series Z4 con descanso de 3 minutos", { repeticiones: null, trabajo: null, unidadDelTrabajo: null, descansoS: 180 }],
    ["2 h bici seis series z4", { repeticiones: 6, trabajo: null, unidadDelTrabajo: null, descansoS: null }],
  ])("%s", (frase, serie) => {
    const p = leerPedido(frase);
    expect(p.serie).toEqual(serie);
    expect(p.sinLeer).toBe("");
    expect(p.zona).not.toBeNull();
  });

  it("la pieza escrita trae su serie (y su r=)", () => {
    expect(leerPedido("120' bici 4x12' PZ4 r=4' PZ1").serie).toEqual({ repeticiones: 4, trabajo: 720, unidadDelTrabajo: "s", descansoS: 240 });
  });

  it("la pieza escrita sin descanso toma el descanso DICHO aparte", () => {
    const p = leerPedido("natación 8x100 Z4 descanso de 20 segundos");
    expect(p.serie).toMatchObject({ repeticiones: 8, trabajo: 100, unidadDelTrabajo: "m", descansoS: 20 });
    expect(p.sinLeer).toBe("");
    const b = leerPedido("1h bici 4x8' PZ4 con 2 minutos de recuperación");
    expect(b.serie).toMatchObject({ repeticiones: 4, trabajo: 480, descansoS: 120 });
  });

  it("los minutos de la serie no se confunden con la duración", () => {
    const p = leerPedido("bici tres series de 10 minutos z4");
    expect(p.duracionS).toBeNull();
    expect(p.serie?.trabajo).toBe(600);
  });

  it("sin serie dicha, `null`", () => {
    expect(leerPedido("2 h bici series Z4").serie).toBeNull();
    expect(leerPedido("1h30 rodaje Z2").serie).toBeNull();
  });
});

describe("16-oct · lo que encontró el validador con 14 pedidos reales", () => {
  it("«carrera 10x400»: el deporte está leído, solo falta la zona; y la serie son 10 de 400 m", () => {
    const p = leerPedido("carrera 10x400");
    expect(p.disciplina).toBe("carrera");
    expect(p.falta).toEqual(["zona"]);
    expect(textoDeLoQueFalta(p.falta)).toBe("Di la zona.");
    expect(p.serie).toMatchObject({ repeticiones: 10, trabajo: 400, unidadDelTrabajo: "m" });
    expect(p.forma).toBe("series");
  });

  it("lo que falta, en una frase que solo pide eso", () => {
    expect(textoDeLoQueFalta(leerPedido("2 h Z4").falta)).toBe("Di el deporte.");
    expect(textoDeLoQueFalta(leerPedido("2 h series").falta)).toBe("Di el deporte y la zona.");
    expect(textoDeLoQueFalta(leerPedido("2 h bici Z4").falta)).toBeNull();
    // La duración no es imprescindible: no sale en la frase.
    expect(textoDeLoQueFalta(leerPedido("bici Z4").falta)).toBeNull();
    expect(leerPedido("bici Z4").falta).toEqual(["duracion"]);
  });

  it.each([
    ["bici 2h40’ PZ2", 9600],
    ["bici 2h40’PZ2", 9600],
    ["bici 2 h 40 Z2", 9600],
    ["bici 2h40 Z2", 9600],
    ["bici 1h15 Z2", 4500],
    ["bici 160’ PZ2", 9600],
  ])("«%s» se lee entero (%i s)", (frase, s) => {
    const p = leerPedido(frase);
    expect(p.duracionS).toBe(s);
    expect(p.zona).toBe("Z2");
    expect(p.sinLeer).toBe("");
    expect(p.falta).toEqual([]);
  });

  it("su notación «2h40’ PZ2» y «fondo» son un continuo, no 4x40’", () => {
    expect(leerPedido("bici 2h40’ PZ2").forma).toBe("continuo");
    expect(leerPedido("bici 160’ PZ2").forma).toBe("continuo");
    expect(leerPedido("3 h bici fondo")).toMatchObject({ duracionS: 10800, zona: "Z2", forma: "continuo" });
    // Con series dichas mandan las series.
    expect(leerPedido("bici 2h40’ PZ2 con 3x10’ PZ4").forma).toBe("series");
    // «2 h bici Z4» no dice forma.
    expect(leerPedido("2 h bici Z4").forma).toBeNull();
  });

  it("«Z2 con cambios de ritmo»: pide cambios, y la zona sigue siendo la Z2", () => {
    const p = leerPedido("1h30 carrera Z2 con cambios de ritmo");
    expect(p).toMatchObject({ zona: "Z2", cambios: true, zonaDeLosCambios: null, sinLeer: "" });
    expect(leerPedido("2 h bici Z2 con cambios a Z4")).toMatchObject({ zona: "Z2", cambios: true, zonaDeLosCambios: "Z4" });
    expect(leerPedido("2 h bici Z2").cambios).toBe(false);
  });
});
