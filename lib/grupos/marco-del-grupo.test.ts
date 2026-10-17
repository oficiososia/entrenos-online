import { describe, expect, it } from "vitest";

import { medidaDelMarco } from "./marco-del-grupo";

const propia = { tamanoPrincipal: 1200, nivel: 3 };
const referencia = { disciplina: "ciclismo", tamanoPrincipal: 2400, nivel: 10 };

describe("medidaDelMarco", () => {
  it("bici del grupo con duración pedida: el marco es el de la referencia (mismo calentamiento para todos)", () => {
    expect(medidaDelMarco({ disciplina: "ciclismo", duracionPedidaS: 7200, propia, referencia })).toEqual({
      tamanoPrincipal: 2400,
      nivel: 10,
      comun: true,
    });
  });

  it("carrera también", () => {
    const r = medidaDelMarco({ disciplina: "carrera", duracionPedidaS: 3600, propia, referencia: { ...referencia, disciplina: "carrera" } });
    expect(r.comun).toBe(true);
  });

  it("en el agua no: cada uno con lo suyo", () => {
    const r = medidaDelMarco({ disciplina: "natacion", duracionPedidaS: 3600, propia, referencia: { ...referencia, disciplina: "natacion" } });
    expect(r).toEqual({ ...propia, comun: false });
  });

  it("sin duración pedida, sin referencia o con otra disciplina: lo suyo", () => {
    expect(medidaDelMarco({ disciplina: "ciclismo", duracionPedidaS: null, propia, referencia }).comun).toBe(false);
    expect(medidaDelMarco({ disciplina: "ciclismo", duracionPedidaS: 7200, propia, referencia: null }).comun).toBe(false);
    expect(medidaDelMarco({ disciplina: "carrera", duracionPedidaS: 7200, propia, referencia }).comun).toBe(false);
  });

  it("si a la referencia le falta un dato, ése sale de lo suyo", () => {
    const r = medidaDelMarco({ disciplina: "ciclismo", duracionPedidaS: 7200, propia, referencia: { ...referencia, tamanoPrincipal: null } });
    expect(r).toEqual({ tamanoPrincipal: 1200, nivel: 10, comun: true });
  });
});
