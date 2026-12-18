import { describe, expect, it } from "vitest";

import {
  alinearPasos,
  desenlaceDe,
  diferenciaDeCampos,
  diferenciaDeEntreno,
  diferenciaDeEntrenos,
  diferenciaDeSemana,
  diferenciaDeTexto,
  distanciaDe,
  PESO_PASOS,
  PESO_VOLUMEN,
  PESO_ZONAS,
} from "./diferencia";

const bici = (texto: string) => ({ texto, disciplina: "ciclismo" as const, zona: "Z4" });
const nado = (texto: string) => ({ texto, disciplina: "natacion" as const, zona: "Z2" });

describe("diferenciaDeEntreno", () => {
  it("la misma firma (otra manera de escribirlo) es aceptada con distancia 0", () => {
    const d = diferenciaDeEntreno(bici("4x8' Z4 r=2' Z1"), bici("4x8’Z4 r=2’Z1"));
    expect(d.igual).toBe(true);
    expect(d.distancia).toBe(0);
    expect(desenlaceDe(d)).toBe("aceptada");
  });

  it("un cambio de dosis sale campo a campo con su resumen", () => {
    const d = diferenciaDeEntreno(bici("4x8' Z4 r=2' Z1"), bici("4x10' Z4 r=2' Z1"));
    expect(d.igual).toBe(false);
    expect(d.cambios).toEqual([expect.objectContaining({ campo: "duration_s", de: 480, a: 600 })]);
    expect(d.resumen?.volumen_de).toBe(1920);
    expect(d.resumen?.volumen_a).toBe(2400);
    expect(d.resumen?.volumen_pct).toBe(25);
    expect(d.distancia).toBeGreaterThan(0);
    expect(d.distancia).toBeLessThanOrEqual(1);
    expect(desenlaceDe(d)).toBe("editada");
  });

  it("un bloque añadido cambia la forma y se alinea por LCS", () => {
    const d = diferenciaDeEntreno(nado("4x100 Z2 c/1'50\""), nado("4x100 Z2 c/1'50\" + 4x50 Z2 c/55\""));
    expect(d.igual).toBe(false);
    expect(d.pasos.some((p) => p.tipo === "añadido")).toBe(true);
    expect(d.pasos.every((p) => p.tipo !== "quitado")).toBe(true);
    expect(d.distancia).toBeGreaterThan(0);
  });

  it("sin lector para la disciplina compara el texto normalizado", () => {
    expect(diferenciaDeEntreno({ texto: "Sentadilla 3x10", disciplina: "fuerza", zona: null }, { texto: "Sentadilla  3x10", disciplina: "fuerza", zona: null }).igual).toBe(true);
    const otro = diferenciaDeEntreno({ texto: "Sentadilla 3x10", disciplina: "fuerza", zona: null }, { texto: "Peso muerto", disciplina: "fuerza", zona: null });
    expect(otro.ilegible).toBe(true);
    expect(otro.distancia).toBeNull();
    expect(desenlaceDe(otro)).toBe("editada");
  });

  it("lo que el lector no lee va como ilegible, sin distancia", () => {
    const d = diferenciaDeEntreno(bici("hola qué tal"), bici("4x8' Z4 r=2' Z1"));
    expect(d.ilegible).toBe(true);
    expect(d.distancia).toBeNull();
  });
});

describe("distanciaDe", () => {
  it("usa los pesos con nombre y se queda en [0, 1]", () => {
    const r = {
      unidad: "s" as const,
      volumen_de: 100,
      volumen_a: 150,
      volumen_pct: 50,
      zonas_de: { Z4: 100 },
      zonas_a: { Z4: 150 },
      zonas_cambiadas: 1,
      series_de: 1,
      series_a: 1,
      solo_notas: false,
    };
    expect(distanciaDe(r, 1, 2)).toBeCloseTo(PESO_VOLUMEN * 0.5 + PESO_ZONAS * 1 + PESO_PASOS * 0.5, 3);
    expect(distanciaDe({ ...r, volumen_a: 10_000 }, 9, 2)).toBe(1);
    expect(distanciaDe({ ...r, solo_notas: true }, 1, 1)).toBe(0);
  });
});

describe("alinearPasos", () => {
  it("quitado y añadido del mismo tipo seguidos son un cambio", () => {
    expect(alinearPasos(["interval|Z4|480s"], ["interval|Z4|600s"])).toEqual([{ tipo: "cambiado", de: "interval|Z4|480s", a: "interval|Z4|600s" }]);
    expect(alinearPasos(["a|Z1|1s"], ["a|Z1|1s", "rest||60s"])).toEqual([{ tipo: "añadido", a: "rest||60s" }]);
  });
});

describe("diferenciaDeEntrenos", () => {
  it("una escalera igual es aceptada; un paso de más cuenta 1", () => {
    const p = { entrenos: [bici("4x8' Z4 r=2' Z1"), bici("5x8' Z4 r=2' Z1")] };
    expect(diferenciaDeEntrenos(p, p).igual).toBe(true);
    const mas = diferenciaDeEntrenos(p, { entrenos: [...p.entrenos, bici("6x8' Z4 r=2' Z1")] });
    expect(mas.igual).toBe(false);
    expect(mas.porEntreno[2]).toMatchObject({ tipo: "añadido" });
    expect(mas.distancia).toBeCloseTo(1 / 3, 3);
  });
});

describe("diferenciaDeSemana", () => {
  it("por hueco; lo quitado cuenta 1 y las otras ediciones no entran en la distancia", () => {
    const p = { huecos: [{ clave: "h1", ...bici("4x8' Z4 r=2' Z1") }, { clave: "h2", ...bici("3x10' Z4 r=3' Z1") }] };
    const g = { huecos: [{ clave: "h1", ...bici("4x8' Z4 r=2' Z1") }] };
    const d = diferenciaDeSemana(p, g, 2);
    expect(d.igual).toBe(false);
    expect(d.porHueco[1]).toEqual({ clave: "h2", quitado: true });
    expect(d.distancia).toBe(0.5);
    expect(d.otras_ediciones).toBe(2);
    expect(diferenciaDeSemana(p, p).igual).toBe(true);
  });
});

describe("diferenciaDeCampos y diferenciaDeTexto", () => {
  it("campos: la fracción de campos cambiados", () => {
    const d = diferenciaDeCampos({ a: 1, b: "x" }, { a: 2, b: "x" });
    expect(d.cambios).toEqual([{ campo: "a", de: 1, a: 2 }]);
    expect(d.distancia).toBe(0.5);
  });

  it("texto: solo cifras, sin ningún texto en la salida", () => {
    const d = diferenciaDeTexto("Hola Ana, buen trabajo hoy", "Hola Ana, gran trabajo hoy");
    expect(d.distancia).toBe(0.2);
    expect(JSON.stringify(d)).not.toMatch(/Ana|trabajo/);
    expect(diferenciaDeTexto("a b", "a b").igual).toBe(true);
  });
});
