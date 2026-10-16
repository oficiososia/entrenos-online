/**
 * Las 20 frases del pedido (§2 de la propuesta). Son MÍAS, en su vocabulario:
 * sesgo declarado. Sus frases reales se registran cuando la pantalla se use.
 */
import { describe, expect, it } from "vitest";

import { firmaDelPedido, leerPedido, type Pedido } from "@/lib/library/pedido/leer-pedido";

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

  it("1h15 y 1h20 firman distinto: son dos pedidos", () => {
    expect(firmaDelPedido(leerPedido("1h15 bici Z2"), 10)).not.toBe(firmaDelPedido(leerPedido("1h20 bici Z2"), 10));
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

describe("firmaDelPedido", () => {
  it("dos maneras de pedir lo mismo firman igual; otro nivel, distinto", () => {
    const a = leerPedido("2 h bici series Z4");
    const b = leerPedido("dos horas de bici, series en zona 4");
    expect(firmaDelPedido(a, 10)).toBe(firmaDelPedido(b, 10));
    expect(firmaDelPedido(a, 7)).not.toBe(firmaDelPedido(a, 10));
  });
});
