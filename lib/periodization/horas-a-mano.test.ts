/**
 * Las horas de una semana suelta puestas a mano (18-oct-2026): el rango, la
 * lectura de BD y el reparto entre deportes cuando mandan sobre lo calculado.
 */
import { describe, expect, it } from "vitest";

import { esHorasAMano, horasALaSemana, horasAManoLeidas, redondearHorasAMano } from "./horas-a-mano";

describe("horas-a-mano", () => {
  it("el rango es de 0 a 40, y solo números finitos", () => {
    expect(esHorasAMano(0)).toBe(true);
    expect(esHorasAMano(40)).toBe(true);
    expect(esHorasAMano(7.5)).toBe(true);
    expect(esHorasAMano(-0.1)).toBe(false);
    expect(esHorasAMano(40.1)).toBe(false);
    expect(esHorasAMano(Number.NaN)).toBe(false);
    expect(esHorasAMano("8")).toBe(false);
  });

  it("se redondea a una décima y se lee lo que devuelve PostgREST (numeric como texto)", () => {
    expect(redondearHorasAMano(7.26)).toBe(7.3);
    expect(horasAManoLeidas("9.5")).toBe(9.5);
    expect(horasAManoLeidas(12)).toBe(12);
    expect(horasAManoLeidas(null)).toBeNull();
    expect(horasAManoLeidas(undefined)).toBeNull();
    expect(horasAManoLeidas("99")).toBeNull();
  });

  it("escala lo calculado en su misma proporción hasta sumar lo puesto", () => {
    const r = horasALaSemana({ natacion: 2, ciclismo: 5, carrera: 3 }, 5);
    expect(r).toEqual({ natacion: 1, ciclismo: 2.5, carrera: 1.5 });
  });

  it("sin nada calculado, reparte con el reparto (o a partes iguales)", () => {
    expect(horasALaSemana({ natacion: 0, ciclismo: 0, carrera: 0 }, 6, { ciclismo: 2, carrera: 1 })).toEqual({
      natacion: 0,
      ciclismo: 4,
      carrera: 2,
    });
    expect(horasALaSemana({ a: 0, b: 0 }, 6)).toEqual({ a: 3, b: 3 });
  });

  it("0 h deja la semana a cero", () => {
    expect(horasALaSemana({ natacion: 2, ciclismo: 5, carrera: 3 }, 0)).toEqual({ natacion: 0, ciclismo: 0, carrera: 0 });
  });
});
