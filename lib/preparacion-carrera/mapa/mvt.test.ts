import { describe, expect, it } from "vitest";

import { geometriaDe, leerTesela } from "./mvt";

/* Un codificador mínimo de protobuf para fabricar una tesela de prueba. */
const varint = (n: number): number[] => {
  const b: number[] = [];
  while (n >= 0x80) {
    b.push((n & 0x7f) | 0x80);
    n = Math.floor(n / 128);
  }
  b.push(n);
  return b;
};
const campo = (n: number, tipo: number) => varint(n * 8 + tipo);
const trozo = (n: number, bytes: number[]) => [...campo(n, 2), ...varint(bytes.length), ...bytes];
const texto = (n: number, t: string) => trozo(n, [...new TextEncoder().encode(t)]);
const zz = (v: number) => (v < 0 ? -2 * v - 1 : 2 * v);
const empaquetado = (n: number, vs: number[]) => trozo(n, vs.flatMap(varint));

function capa(nombre: string, elementos: number[][], claves: string[], valores: number[][]): number[] {
  return trozo(3, [...campo(15, 0), 2, ...texto(1, nombre), ...elementos.flatMap((e) => trozo(2, e)), ...claves.flatMap((k) => texto(3, k)), ...valores.flatMap((v) => trozo(4, v)), ...campo(5, 0), ...varint(4096)]);
}

describe("leer una tesela vectorial", () => {
  it("los comandos: MoveTo, LineTo y ClosePath, con deltas en zigzag", () => {
    // MoveTo(10,10) LineTo(+10,0)(0,+10) ClosePath
    const cmds = [(1 << 3) | 1, zz(10), zz(10), (2 << 3) | 2, zz(10), zz(0), zz(0), zz(10), (1 << 3) | 7];
    expect(geometriaDe(cmds)).toEqual([
      [
        [10, 10],
        [20, 10],
        [20, 20],
        [10, 10],
      ],
    ]);
  });

  it("capas, propiedades y geometría; las capas que no interesan ni se leen", () => {
    const linea = [...empaquetado(2, [0, 0, 1, 1]), ...campo(3, 0), 2, ...empaquetado(4, [(1 << 3) | 1, zz(0), zz(0), (1 << 3) | 2, zz(100), zz(-50)])];
    const punto = [...empaquetado(2, [0, 1, 1, 2]), ...campo(3, 0), 1, ...empaquetado(4, [(1 << 3) | 1, zz(7), zz(8)])];
    const t = new Uint8Array([
      ...capa("transportation", [linea], ["class", "name"], [texto(1, "primary"), [...campo(4, 0), 5]]),
      ...capa("place", [punto], ["class", "name"], [texto(1, "x"), texto(1, "town"), texto(1, "Alcúdia")]),
    ]);
    const todo = leerTesela(t);
    expect(todo.transportation!.extent).toBe(4096);
    expect(todo.transportation!.elementos[0]).toEqual({ tipo: 2, propiedades: { class: "primary", name: 5 }, geometria: [[[0, 0], [100, -50]]] });
    expect(todo.place!.elementos[0]).toEqual({ tipo: 1, propiedades: { class: "town", name: "Alcúdia" }, geometria: [[[7, 8]]] });
    const solo = leerTesela(t, new Set(["place"]));
    expect(Object.keys(solo)).toEqual(["place"]);
  });

  it("una tesela cortada no se cuelga: lanza", () => {
    expect(() => leerTesela(new Uint8Array([0x1a, 0x40, 0x0a]))).toThrow();
  });
});
