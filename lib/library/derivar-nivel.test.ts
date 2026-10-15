/**
 * LAS TABLAS DEL §4, CASILLA A CASILLA (docs/specs/rejilla-derivada/propuesta.md).
 *
 * Calculadas a mano en la propuesta antes de escribir una línea; aquí las
 * produce el motor sobre sus peldaños reales (fixture del SELECT del 15-oct).
 * Cada `it` es una casilla. Los rechazos y el orden se prueban en las casillas
 * que los necesitan: si alguien quita la ley `<30`, el n = 1, la prioridad (1)
 * o pone una salida proporcional, cae una casilla del §4.
 */
import { describe, expect, it } from "vitest";

import { celdaFija } from "./derivar/oraculo-fixture";
import { contextoDeCelda, derivarNivel, derivarPeldano, type Columna, type FilaDerivada } from "./derivar-nivel";

const carrera = celdaFija("carrera", "Z4", "desarrollo_progresion");
const nado = celdaFija("natacion", "Z6", "desarrollo_habilidad");
const bici = celdaFija("ciclismo", "Z6", "desarrollo_habilidad");

const filasCarrera = derivarNivel(carrera, 10);
const filasNado = derivarNivel(nado, 10);
const filasBici = derivarNivel(bici, 7);

function casilla(filas: FilaDerivada[], vi: number, col: Columna) {
  const f = filas.find((x) => x.variation_index === vi)!;
  const d = f.derivadas[col][0];
  if (!d) return null;
  return { texto: d.texto, marca: d.coincide_con ? `N${d.coincide_con.nivel}·#${d.coincide_con.variation_index}` : "nueva" };
}

describe("carrera · Z4 · desarrollo_progresion · N10 (§4)", () => {
  it("las filas son SUS peldaños en SU orden", () => {
    expect(filasCarrera.map((f) => f.variation_index)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(filasCarrera.every((f) => f.procedencia === "suyo")).toBe(true);
  });

  const tabla: Array<[number, Columna, string, string]> = [
    [1, "menos_vol", "6x3’30Z4 r=2’Z1", "N8·#1"],
    [1, "menos_dens", "7x3’30Z4 r=2’Z1", "nueva"],
    [1, "mas_dens", "5x5’Z4 r=2’Z1", "N10·#2"],
    [1, "mas_vol", "6x5’Z4 r=2’Z1", "nueva"],
    [3, "menos_vol", "4x6’Z4 r=2’Z1", "N8·#3"],
    [3, "menos_dens", "5x6’Z4 r=2’Z1", "nueva"],
    [3, "mas_dens", "3x10’Z4 r=2’Z1", "nueva"],
    [3, "mas_vol", "4x8’Z4 r=2’Z1", "nueva"],
    [8, "menos_vol", "2x23’ Z4 r=5’ Z1", "N9·#8"],
    [8, "menos_dens", "3x17’ Z4 r=5’ Z1", "nueva"],
    [8, "mas_dens", "2x25’ Z4 r=4’30 Z1", "nueva"],
    [8, "mas_vol", "2x30’ Z4 r=5’ Z1", "nueva"],
  ];
  for (const [vi, col, texto, marca] of tabla) {
    it(`#${vi} ${col}: ${texto} (${marca})`, () => {
      expect(casilla(filasCarrera, vi, col)).toEqual({ texto, marca });
    });
  }

  it("#3 +dens `3x10’ r=2’` NO es su #4 (`r=3’`): otro descanso, otra sesión", () => {
    expect(casilla(filasCarrera, 3, "mas_dens")!.marca).toBe("nueva");
  });

  it("#8 −vol no es `1x25’ r=5’` (n = 1 con recuperación, −50 %)", () => {
    const f = filasCarrera.find((x) => x.variation_index === 8)!;
    expect(f.derivadas.menos_vol.map((d) => d.texto)).not.toContain("1x25’ Z4 r=5’ Z1");
  });

  it("#8 +dens: concentrar llega a n = 1 y lo rechaza la ley; entra menosRecup", () => {
    const f = filasCarrera.find((x) => x.variation_index === 8)!;
    expect(f.derivadas.mas_dens.map((d) => d.texto)).not.toContain("1x50’ Z4 r=5’ Z1");
    expect(f.derivadas.mas_dens[0]!.operador).toBe("menosRecup");
  });
});

describe("natación · Z6 · desarrollo_habilidad · N10 (§4)", () => {
  const tabla: Array<[number, Columna, string | null, string | null]> = [
    [1, "menos_vol", "3x(200Z6 r=100Z1 + 7x50 Z6 C/1’ )R=200Z1", "N9·#1"],
    [1, "menos_dens", "3x(200Z6 r=100Z1 + 8x50 Z6 C/1’15 )R=200Z1", "nueva"],
    [1, "mas_dens", null, null],
    [1, "mas_vol", "3x(250Z6 r=100Z1 + 8x50 Z6 C/1’ )R=200Z1", "nueva"],
    [2, "menos_vol", "3x(200Z6 r=100Z1 + 4x75Z6 C/1’30)R=200Z1", "N9·#2"],
    [2, "menos_dens", "3x(200Z6 r=100Z1 + 4x100Z6 C/2’)R=200Z1", "nueva"],
    [2, "mas_dens", null, null],
    [2, "mas_vol", "3x(200Z6 r=100Z1 + 5x100Z6 C/1’45)R=200Z1", "nueva"],
  ];
  for (const [vi, col, texto, marca] of tabla) {
    it(`#${vi} ${col}: ${texto ?? "en blanco"}${marca ? ` (${marca})` : ""}`, () => {
      expect(casilla(filasNado, vi, col)).toEqual(texto === null ? null : { texto, marca });
    });
  }

  it("#1 +vol: ponerRep daría 3 × (1 + 9) = 30 repeticiones — la ley <30 lo rechaza", () => {
    const f = filasNado.find((x) => x.variation_index === 1)!;
    expect(f.derivadas.mas_vol.map((d) => d.texto)).not.toContain("3x(200Z6 r=100Z1 + 9x50 Z6 C/1’ )R=200Z1");
  });

  it("#2 −vol: la salida del 75 es SU `C/1’30`, nunca la proporcional (`1’19\"`/`1’20`)", () => {
    expect(casilla(filasNado, 2, "menos_vol")!.texto).toContain("C/1’30");
  });

  it("`r=100Z1` y `R=200Z1` intactos en TODAS las derivadas del nivel", () => {
    for (const f of filasNado) {
      if (!f.texto.includes("R=200Z1") || !f.texto.includes("r=100Z1")) continue;
      for (const col of ["menos_vol", "menos_dens", "mas_dens", "mas_vol"] as const) {
        for (const d of f.derivadas[col]) {
          expect(d.texto, d.texto).toContain("r=100Z1");
          expect(d.texto, d.texto).toContain("R=200Z1");
        }
      }
    }
  });
});

describe("ciclismo · Z6 · desarrollo_habilidad · N7 #5 — la pirámide (§4, con P3)", () => {
  it("−vol `bajarTodas`: cada pieza a su valor de columna; `1’all out` en su suelo se queda", () => {
    expect(casilla(filasBici, 5, "menos_vol")).toEqual({
      texto: "8’PZ4/bajada; 5’ prog PZ4-PZ5/bajada; 4’PZ5/bajada; 2’PZ6/bajada; 1’all out",
      marca: "nueva",
    });
  });

  it("+vol `subirTodas` = su N10·#5; `10’PZ4` en su techo se queda", () => {
    expect(casilla(filasBici, 5, "mas_vol")).toEqual({
      texto: "10’PZ4/bajada; 8’ prog PZ4-PZ5/bajada; 6’PZ5/bajada; 4’PZ6/bajada; 2’all out",
      marca: "N10·#5",
    });
  });

  it("densidad vacía: descansos abiertos", () => {
    expect(casilla(filasBici, 5, "menos_dens")).toBeNull();
    expect(casilla(filasBici, 5, "mas_dens")).toBeNull();
  });

  it("§8.1 es un parámetro: «la más larga» toca una sola pieza", () => {
    const filas = derivarNivel(bici, 7, { escalera: "la_mas_larga" });
    const d = filas.find((x) => x.variation_index === 5)!.derivadas.menos_vol[0]!;
    expect(d.operador).toBe("bajarDosis");
    expect(d.texto.startsWith("8’PZ4/bajada; 7’ prog")).toBe(true);
  });
});

describe("derivarPeldano sobre un texto que no está guardado (lo que encadena P8)", () => {
  it("deriva igual y no pinta coincidencias falsas", () => {
    const ctx = contextoDeCelda(carrera);
    const d = derivarPeldano(ctx, { texto: "6x4’Z4 r=2’Z1", nivel: 10, variation_index: null, workout_id: null });
    expect(d.menos_vol.length).toBeGreaterThan(0);
    expect(d.menos_vol.every((x) => x.de_workout_id === null)).toBe(true);
  });
});
