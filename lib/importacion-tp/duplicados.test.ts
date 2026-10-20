import { describe, expect, it } from "vitest";

import { quitarDuplicados, sonLaMismaSesion } from "./duplicados";
import type { FilaTp, Hecho } from "./filas";
import type { FilaUnica } from "./huella";

/** Datos inventados. */
function fila(dia: string, tipo: string, titulo: string, min: number, metros: number | null, plan = false): FilaTp {
  return {
    dia,
    tipo,
    titulo,
    descripcion: "",
    planificado: plan ? { duracionH: min / 60, distanciaM: metros } : null,
    hecho: { duracionH: min / 60, distanciaM: metros } as Hecho,
    crudo: {},
  };
}

const unica = (f: FilaTp, i: number): FilaUnica<FilaTp> => ({ fila: f, huella: `h${i}`, orden: 1, fichero: 0 });
const unicas = (...fs: FilaTp[]) => fs.map(unica);

describe("sonLaMismaSesion", () => {
  it("el 10K en dos filas (una planificada con su título, otra del reloj): son la misma", () => {
    const prueba = fila("2026-01-11", "Run", "10K de la ciudad", 31.28, 10_100, true);
    const reloj = fila("2026-01-11", "Run", "Running", 31.29, 10_084);
    expect(sonLaMismaSesion(prueba, reloj)).toBe(true);
  });

  it("otro día, otro deporte, sin distancia o las dos planificadas: no", () => {
    const a = fila("2026-01-11", "Run", "A", 40, 8000);
    expect(sonLaMismaSesion(a, fila("2026-01-12", "Run", "B", 40, 8000))).toBe(false);
    expect(sonLaMismaSesion(a, fila("2026-01-11", "Bike", "B", 40, 8000))).toBe(false);
    expect(sonLaMismaSesion(fila("2026-01-11", "Swim", "A", 40, null), fila("2026-01-11", "Swim", "B", 40, null))).toBe(false);
    expect(sonLaMismaSesion(fila("2026-01-11", "Run", "A", 40, 8000, true), fila("2026-01-11", "Run", "B", 40, 8000, true))).toBe(false);
  });

  it("una doble sesión parecida pero no igual (al 2 %) no es duplicado", () => {
    expect(sonLaMismaSesion(fila("2026-01-11", "Run", "Mañana", 45, 10_000), fila("2026-01-11", "Run", "Tarde", 46, 10_200))).toBe(false);
  });

  it("tres repeticiones de 1 km del mismo día (3 min) no son duplicados aunque casen al 1 %", () => {
    expect(sonLaMismaSesion(fila("2026-05-23", "Run", "Running", 3.07, 1012), fila("2026-05-23", "Run", "Running", 3.08, 1016))).toBe(false);
  });
});

describe("quitarDuplicados", () => {
  it("se queda la planificada aunque llegue después, y la otra sale en duplicados", () => {
    const reloj = fila("2026-01-11", "Run", "Running", 31.29, 10_084);
    const prueba = fila("2026-01-11", "Run", "10K de la ciudad", 31.28, 10_100, true);
    const otra = fila("2026-01-11", "Bike", "Rodillo", 60, 30_000);
    const r = quitarDuplicados(unicas(reloj, prueba, otra));
    expect(r.unicas.map((u) => u.fila.titulo)).toEqual(["10K de la ciudad", "Rodillo"]);
    expect(r.duplicados).toHaveLength(1);
    expect(r.duplicados[0].conservada.fila.titulo).toBe("10K de la ciudad");
    expect(r.duplicados[0].descartada.huella).toBe("h0");
  });

  it("sin planificada se queda la primera; cada fila se empareja una sola vez", () => {
    const a = fila("2026-03-01", "Run", "Running", 50, 12_000);
    const b = fila("2026-03-01", "Run", "Running", 50.1, 12_010);
    const c = fila("2026-03-01", "Run", "Running", 50.2, 12_020);
    const r = quitarDuplicados(unicas(a, b, c));
    // a+b son un par; c no tiene pareja libre y se queda.
    expect(r.unicas.map((u) => u.huella)).toEqual(["h0", "h2"]);
    expect(r.duplicados.map((d) => [d.conservada.huella, d.descartada.huella])).toEqual([["h0", "h1"]]);
  });

  it("sin duplicados devuelve lo mismo", () => {
    const fs = unicas(fila("2026-03-01", "Run", "A", 50, 12_000), fila("2026-03-02", "Run", "A", 50, 12_000));
    expect(quitarDuplicados(fs)).toEqual({ unicas: fs, duplicados: [] });
  });
});
