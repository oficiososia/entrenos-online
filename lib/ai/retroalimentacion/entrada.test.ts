import { describe, expect, it } from "vitest";

import { armarEntrada, entradaSinSalud } from "./entrada";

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
