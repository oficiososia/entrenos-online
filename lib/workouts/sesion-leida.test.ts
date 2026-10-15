import { describe, expect, it } from "vitest";

import { escribirTiempo, leerSesion, normalizarTexto, reescribir } from "./sesion-leida";

/* Todos los textos son SUYOS, copiados de la base (fixture del oráculo). */

describe("leerSesion — cada número, a su campo, preguntando al lector", () => {
  it("natación·Z6·habilidad N10 #1: vueltas, larga, rápidas en salida, r= y R=", () => {
    const s = leerSesion("3x(200Z6 r=100Z1 + 8x50 Z6 C/1’ )R=200Z1", "natacion", { zonaDeCelda: "Z6" })!;
    const resumen = s.numeros.map((n) => `${n.texto}:${n.rol}${n.fijo ? "!" : ""}`);
    expect(resumen).toEqual([
      "3:vueltas",
      "200:dosis",
      "100:recuperacion!",
      "8:veces",
      "50:dosis",
      "1’:salida",
      "200:entre_series!",
    ]);
    expect(s.volumen).toBe(1800);
    expect(s.repsTotales).toBe(27);
    expect(s.piezas.map((p) => `${p.valor}x${p.multiplicador}`)).toEqual(["200x3", "50x24"]);
  });

  it("su `3’30` es UNA dosis de 210 s, no un 3’ y un 30 (P3)", () => {
    const s = leerSesion("6x3’30Z4 r=2’Z1", "carrera", { zonaDeCelda: "Z4" })!;
    const dosis = s.piezas[0]!.dosis!;
    expect(dosis.texto).toBe("3’30");
    expect(dosis.valor).toBe(210);
    expect(s.piezas[0]!.recuperacion!.fijo).toBe(false); // r= en tiempo: se puede mover
  });

  it("su `2’45\"` y su `2’15` también (ciclismo·Z6, N1 #9 y N3 #9)", () => {
    const a = leerSesion("3x2’45\" progresivo PZ5 a PZ6 cuesta 5-7% r= bajada", "ciclismo", { zonaDeCelda: "Z6" })!;
    expect(a.piezas[0]!.dosis!.valor).toBe(165);
    const b = leerSesion("4x2’15 progresivo PZ5 a PZ6 cuesta 5-7% r= bajada", "ciclismo", { zonaDeCelda: "Z6" })!;
    expect(b.piezas[0]!.dosis!.valor).toBe(135);
    // El `5-7%` de la cuesta no es una medida: ni se toca ni bloquea.
    expect(b.dosisSinMedir).toBe(false);
  });

  it("carrera·Z3 N10 #6: `10+9+…+1’` son diez dosis en minutos y una r= (P3)", () => {
    const s = leerSesion("10+9+8+7+6+5+4+3+2+1’ r=3’Z1", "carrera", { zonaDeCelda: "Z3" })!;
    expect(s.piezas.map((p) => p.valor / 60)).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
    expect(s.piezas.every((p) => p.dosis !== null)).toBe(true);
    expect(s.piezas[0]!.dosis!.escala).toBe(60); // el 10 se escribe sin ’
    const r = s.numeros.find((n) => n.rol === "recuperacion")!;
    expect(r.rutas).toHaveLength(9); // la misma r= detrás de cada tramo
  });

  it("la pirámide de N7 lee sus cinco tramos, `1’all out` incluido (P3)", () => {
    const s = leerSesion(
      "10’PZ4/bajada; 7’ prog PZ4-PZ5/bajada; 5’PZ5/bajada; 3’PZ6/bajada; 1’all out",
      "ciclismo",
      { zonaDeCelda: "Z6" },
    )!;
    expect(s.piezas.map((p) => p.valor / 60)).toEqual([10, 7, 5, 3, 1]);
    expect(s.dosisSinMedir).toBe(false);
  });

  it("y la de N10, `2’all out`", () => {
    const s = leerSesion(
      "10’PZ4/bajada; 8’ prog PZ4-PZ5/bajada; 6’PZ5/bajada; 4’PZ6/bajada; 2’all out",
      "ciclismo",
      { zonaDeCelda: "Z6" },
    )!;
    expect(s.piezas.map((p) => p.valor / 60)).toEqual([10, 8, 6, 4, 2]);
  });

  it("la `r=` tras un grupo de varias piezas es ENTRE SERIES, y fija", () => {
    const s = leerSesion("2x(10+8+6+4+2’Z3 r=3’Z1)r=2’Z1", "carrera", { zonaDeCelda: "Z3" })!;
    const dentro = s.numeros.find((n) => n.texto === "3’")!;
    const fuera = s.numeros.filter((n) => n.texto === "2’").find((n) => n.rol !== "dosis")!;
    expect(dentro.rol).toBe("recuperacion");
    expect(fuera.rol).toBe("entre_series");
    expect(fuera.fijo).toBe(true);
  });

  it("un `4’Z1` dentro de una celda Z3 es recuperación activa, no trabajo", () => {
    const s = leerSesion("8x(6’Z3+4’Z1)", "carrera", { zonaDeCelda: "Z3" })!;
    expect(s.volumen).toBe(8 * 360);
    expect(s.piezas[1]!.trabajo).toBe(false);
  });

  it("una cantidad que el lector manda a notas bloquea los operadores", () => {
    const s = leerSesion('4x200/20". 75Z1-25DESC.', "natacion")!;
    expect(s.dosisSinMedir).toBe(true);
  });

  it("el número cuyo cambio mueve la FORMA sale inerte (su desglose `6/25Z1-25Z2-25Z1`)", () => {
    const s = leerSesion('12x75/10" 6/Z1 6/25Z1-25Z2-25Z1 pa', "natacion")!;
    expect(s.piezas.every((p) => p.dosis === null)).toBe(true);
  });
});

describe("escribir un número como él", () => {
  it("minutos y segundos, sin comillas tras los segundos salvo que las llevara", () => {
    expect(escribirTiempo(270, "5’", "2x25’ Z4 r=5’ Z1")).toBe("4’30");
    expect(escribirTiempo(75, "1’", "C/1’")).toBe("1’15");
    expect(escribirTiempo(45, "30\"", "C/30\"")).toBe('45"');
    expect(escribirTiempo(180, "2’45\"", "x")).toBe("3’");
    expect(escribirTiempo(170, "2’45\"", "x")).toBe('2’50"');
  });
});

describe("reescribir — solo cambia lo pedido, y lo comprueba el lector", () => {
  const s = leerSesion("3x(200Z6 r=100Z1 + 8x50 Z6 C/1’ )R=200Z1", "natacion", { zonaDeCelda: "Z6" })!;

  it("se niega a mover la R= y la r= en metros (§8.2)", () => {
    const R = s.numeros.find((n) => n.rol === "entre_series")!;
    const r = s.numeros.find((n) => n.rol === "recuperacion")!;
    expect(reescribir(s, [{ numero: R, valor: 175 }])).toBeNull();
    expect(reescribir(s, [{ numero: r, valor: 75 }])).toBeNull();
  });

  it("cambia el número dentro de SU texto, byte a byte el resto", () => {
    const ocho = s.piezas[1]!.reps!;
    const r = reescribir(s, [{ numero: ocho, valor: 7 }])!;
    expect(r.texto).toBe("3x(200Z6 r=100Z1 + 7x50 Z6 C/1’ )R=200Z1");
    expect(r.volumen).toBe(1650);
  });

  it("normalizar compara textos suyos sin espacios ni comillas distintas", () => {
    expect(normalizarTexto("10’PZ4/bajada; 3’PZ6/bajada;")).toBe(normalizarTexto("10'PZ4/bajada;3'PZ6/bajada"));
  });
});
