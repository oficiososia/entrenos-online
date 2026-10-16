/**
 * La búsqueda con SU bici·Z4 de N10, tal cual está en la base el 16-oct-2026
 * (SELECT a `workouts`: mantenimiento 16x1’…15x2’ en llano, activar 6x8’…60’
 * subiendo puerto). Su ejemplo, «2 h bici series Z4», SE ENCUENTRA: salen los
 * 10 de mantenimiento con total y 8 de activar «sin total»; no hace falta la IA.
 */
import { describe, expect, it } from "vitest";

import { buscarEnLaBiblioteca, type Candidato } from "@/lib/library/pedido/buscar";
import { leerPedido } from "@/lib/library/pedido/leer-pedido";

const MANTENIMIENTO: Candidato[] = [
  [1261, 1, "16x1’ PZ4 en llano. R’:1’PZ1"],
  [1269, 2, "17x1’ PZ4 en llano. R’:1’PZ1"],
  [1279, 3, "18x1’ PZ4 en llano. R’:1’PZ1"],
  [1289, 4, "19x1’ PZ4 en llano. R’:1’PZ1"],
  [1299, 5, "20x1’ PZ4 en llano. R’:1’PZ1"],
  [1309, 6, "11x2’ PZ4 en llano. R’:2’PZ1"],
  [1319, 7, "12x2’ PZ4 en llano. R’:2’PZ1"],
  [1329, 8, "13x2’ PZ4 en llano. R’:2’PZ1"],
  [1339, 9, "14x2’ PZ4 en llano. R’:2’PZ1"],
  [1349, 10, "15x2’ PZ4 en llano. R’:2’PZ1"],
].map(([id, vi, t]) => ({
  workout_id: id as number,
  block_id: 1,
  nivel: 10,
  variation_index: vi as number,
  texto: t as string,
  source: "coach_imported",
  objetivo: "mantenimiento",
}));

const ACTIVAR: Candidato[] = [
  [1262, 1, "6x8’ PZ4, subiendo puerto"],
  [1270, 2, "4x12’ PZ4, subiendo puerto"],
  [1280, 3, "3x17’ PZ4, subiendo puerto"],
  [1290, 4, "2x25’ PZ4, subiendo puerto"],
  [1300, 5, "50’ PZ4, subiendo puerto"],
  [1310, 6, "6x10’ PZ4, subiendo puerto"],
  [1320, 7, "4x15’ PZ4, subiendo puerto"],
  [1330, 8, "3x20’ PZ4, subiendo puerto"],
  [1340, 9, "2x30’ PZ4, subiendo puerto"],
  [1350, 10, "60’ PZ4, subiendo puerto"],
].map(([id, vi, t]) => ({
  workout_id: id as number,
  block_id: 2,
  nivel: 10,
  variation_index: vi as number,
  texto: t as string,
  source: "coach_imported",
  objetivo: "desarrollo_activar",
}));

describe("buscar · su ejemplo «2 h bici series Z4» en N10", () => {
  const r = buscarEnLaBiblioteca(leerPedido("2 h bici series Z4"), [...ACTIVAR, ...MANTENIMIENTO], 10);

  it("salen los 10 de mantenimiento con total, en su orden, y 8 de activar «sin total» al final", () => {
    expect(r).toHaveLength(18);
    expect(r.slice(0, 10).map((e) => e.workout_id)).toEqual(MANTENIMIENTO.map((c) => c.workout_id));
    expect(r.slice(0, 10).every((e) => !e.sinTotal && e.origen === "tuyo" && e.marco?.cabe)).toBe(true);
    expect(r.slice(10).every((e) => e.sinTotal && e.objetivo === "desarrollo_activar")).toBe(true);
  });

  it("los de mantenimiento están en su banda (16'-30' de Z4, dentro de 8'-33')", () => {
    expect(r.slice(0, 10).every((e) => e.enBanda === true)).toBe(true);
    expect(r[0]!.marco!.resto).toBeGreaterThan(0);
  });

  it("pedido con «subiendo puerto»: van primero los de puerto", () => {
    const p = buscarEnLaBiblioteca(leerPedido("2 h bici series Z4 subiendo puerto"), [...MANTENIMIENTO, ...ACTIVAR], 10);
    // Los de puerto no tienen total: sin total van detrás de los que sí lo tienen.
    expect(p.find((e) => !e.sinTotal)?.objetivo).toBe("mantenimiento");
    expect(p.filter((e) => e.sinTotal).length).toBe(8);
  });
});

describe("buscar · el orden", () => {
  const base: Candidato = { workout_id: 1, block_id: 1, nivel: 10, variation_index: 3, texto: "10x3' Z4 r=2' Z1", source: "coach_authored", objetivo: "mantenimiento" };
  const pedido = leerPedido("2 h bici series Z4");

  it("suyo antes que máquina; su nivel antes que bajado; el primero de su orden", () => {
    const r = buscarEnLaBiblioteca(
      pedido,
      [
        { ...base, workout_id: 1, source: "machine_generated", variation_index: 1 },
        { ...base, workout_id: 2, variation_index: 4, texto: "11x3' Z4 r=2' Z1" },
        { ...base, workout_id: null, nivel: 7, variation_index: 1, texto: "9x3' Z4 r=2' Z1", bajadoDe: { workout_id: 9, nivel: 10 } },
        { ...base, workout_id: 3, variation_index: 2, texto: "9x3' Z4 r=2' Z1" },
      ],
      10,
    );
    expect(r.map((e) => [e.workout_id, e.origen])).toEqual([
      [3, "tuyo"],
      [2, "tuyo"],
      [null, "bajado"],
      [1, "maquina"],
    ]);
  });

  it("fuera de su banda va detrás aunque sea suyo", () => {
    const r = buscarEnLaBiblioteca(
      pedido,
      [
        { ...base, workout_id: 1, variation_index: 1, texto: "4x1' Z4 r=1' Z1" },
        { ...base, workout_id: 2, variation_index: 2, source: "machine_generated" },
      ],
      10,
    );
    expect(r.map((e) => e.workout_id)).toEqual([2, 1]);
    expect(r[1]!.enBanda).toBe(false);
  });

  it("lo que no cabe, otra zona, otra forma u otra pieza no sale", () => {
    const r = buscarEnLaBiblioteca(
      leerPedido("2 h bici 10x3' Z4 r=2' Z1"),
      [
        base,
        { ...base, workout_id: 2, texto: "10x10' Z4 r=5' Z1" },
        { ...base, workout_id: 3, texto: "10x3' Z5 r=2' Z1" },
        { ...base, workout_id: 4, texto: "20' Z4" },
        { ...base, workout_id: 5, texto: "9x3' Z4 r=2' Z1" },
      ],
      10,
    );
    expect(r.map((e) => e.workout_id)).toEqual([1]);
  });
});
