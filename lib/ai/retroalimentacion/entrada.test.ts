import { describe, expect, it } from "vitest";

import { armarEntrada, entradaSinSalud, guardadoDeLaSemana, guardadoDelPedido, propuestaDelPedido, semanaDeLaRevision } from "./entrada";

const SI = { permitido: true, motivo: "consentido" } as const;
const NO = { permitido: false, motivo: "sin_consentimiento" } as const;

describe("armarEntrada", () => {
  it("sin salud: la base tal cual, sin con_salud", () => {
    expect(armarEntrada({ pedido: "4x8 Z4", nivel: 7 })).toEqual({ entrada: { pedido: "4x8 Z4", nivel: 7 }, con_salud: false });
  });

  it("quita la salud colada en el primer nivel", () => {
    const r = armarEntrada({ pedido: "x", lesiones: ["rodilla"], salud: { rpe: 9 } });
    expect(r.entrada).toEqual({ pedido: "x" });
    expect(r.con_salud).toBe(false);
  });

  it("con permiso, la salud va bajo `salud` y marca con_salud", () => {
    const r = armarEntrada({ pedido: "x" }, { permiso: SI, datos: { lesiones: ["rodilla"], rpe: null } });
    expect(r).toEqual({ entrada: { pedido: "x", salud: { lesiones: ["rodilla"] } }, con_salud: true });
  });

  it("sin permiso, no entra nada de salud", () => {
    const r = armarEntrada({ pedido: "x" }, { permiso: NO, datos: { lesiones: ["rodilla"] } });
    expect(r).toEqual({ entrada: { pedido: "x" }, con_salud: false });
  });
});

describe("entradaSinSalud", () => {
  it("el banco nunca lleva salud", () => {
    expect(entradaSinSalud({ pedido: "x", salud: { rpe: 9 } })).toEqual({ pedido: "x" });
    expect(entradaSinSalud(null)).toBeNull();
  });
});

describe("propuestaDelPedido", () => {
  it("el destinatario por su id, el pedido estructurado y los pasos como entrenos; sin salud", () => {
    const p = propuestaDelPedido({
      pedido: { texto: "2 h bici series Z4", nivel: 7, rpe: 9 } as never,
      para: { tipo: "grupo", id: "g1" },
      disciplina: "ciclismo",
      zona: "Z4",
      objetivo: "desarrollo_generico",
      pasos: ["6x3'Z4 r=2'Z1", "8x3'Z4 r=2'Z1"],
      modelo: "claude-haiku-5-5",
    });
    expect(p).toMatchObject({ punto: "pedido_entreno", tarea: "workout_request", grupo_id: "g1", athlete_id: null });
    expect(p.entrada).toMatchObject({ pedido: "2 h bici series Z4", nivel: 7, zona: "Z4", plan_id: null });
    expect(JSON.stringify(p.entrada)).not.toContain("rpe");
    expect(p.propuesto).toEqual({ entrenos: [{ texto: "6x3'Z4 r=2'Z1", disciplina: "ciclismo", zona: "Z4" }, { texto: "8x3'Z4 r=2'Z1", disciplina: "ciclismo", zona: "Z4" }] });
    expect(guardadoDelPedido(["a"], "ciclismo", "Z4", 0)).toEqual({ entrenos: [{ texto: "a", disciplina: "ciclismo", zona: "Z4" }], base: 0 });
  });
});

describe("la semana de «Revisar con IA»", () => {
  const IA = [
    { semana: "s2", origen: "h1", accion: "texto", titulo: "Carrera\n50'Z1", ia: true },
    { semana: "s2", origen: "h2", accion: "texto", titulo: "Ciclismo\n3x10'Z3", ia: true },
    { semana: "s2", origen: "h3", accion: "igual" },
  ];
  const propuesto = semanaDeLaRevision(IA, [{ origen: "h1", disciplina: "carrera" }]);

  it("solo lo que corrigió la IA, por semana × hueco", () => {
    expect(propuesto.huecos).toEqual([
      { clave: "s2:h1", texto: "Carrera\n50'Z1", disciplina: "carrera", zona: null },
      { clave: "s2:h2", texto: "Ciclismo\n3x10'Z3", disciplina: null, zona: null },
    ]);
  });

  it("lo duplicado: tal cual, retocado encima o quitado; y lo demás que tocó", () => {
    const g = guardadoDeLaSemana(propuesto, [
      { semana: "s2", origen: "h1", accion: "texto", titulo: "Carrera\n55'Z1" },
      { semana: "s2", origen: "h3", accion: "igual" },
    ]);
    expect(g.huecos.map((h) => [h.clave, h.texto])).toEqual([["s2:h1", "Carrera\n55'Z1"]]);
    expect(g.otras_ediciones).toBe(1);
    expect(guardadoDeLaSemana(propuesto, IA).huecos).toHaveLength(2);
  });
});
