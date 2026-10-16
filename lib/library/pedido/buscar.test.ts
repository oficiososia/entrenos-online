/**
 * La búsqueda con SU bici·Z4 de N10, tal cual está en la base el 16-oct-2026
 * (SELECT a `workouts`: mantenimiento 16x1’…15x2’ en llano, activar 6x8’…60’
 * subiendo puerto). Su ejemplo, «2 h bici series Z4», SE ENCUENTRA: salen los
 * 10 de mantenimiento con total y 8 de activar «sin total»; no hace falta la IA.
 */
import { describe, expect, it } from "vitest";

import { buscarEnLaBiblioteca, celdaDelTerreno, terrenoDelPedido, type Candidato } from "@/lib/library/pedido/buscar";
import { objetivoDelPedido } from "@/lib/library/pedido/buscar-queries";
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

describe("la celda de su terreno (16-oct: «bici Z4» iba a «Activar», su celda de puerto)", () => {
  // SUS bici·Z4 de N10, como están en la base: 10/10 «subiendo puerto» en
  // activar y 10/10 «en llano» en mantenimiento.
  const suyos = new Map([
    ["desarrollo_activar", ACTIVAR.map((c) => c.texto)],
    ["mantenimiento", MANTENIMIENTO.map((c) => c.texto)],
  ]);
  const comoPeldanos = (cs: Candidato[]) =>
    cs.map((c) => ({ workout_id: c.workout_id!, variation_index: c.variation_index!, texto: c.texto, suyo: true }));
  const porObjetivo = new Map([
    ["desarrollo_activar", comoPeldanos(ACTIVAR)],
    ["mantenimiento", comoPeldanos(MANTENIMIENTO)],
  ]);

  it("sin «puerto / subida / subiendo / cuesta» es llano; «en llano» y «llano» también", () => {
    expect(terrenoDelPedido(null)).toBe("llano");
    expect(terrenoDelPedido("en llano")).toBe("llano");
    expect(terrenoDelPedido("llano")).toBe("llano");
    expect(terrenoDelPedido("rodillo")).toBe("llano");
    expect(terrenoDelPedido("subiendo puerto")).toBe("subida");
    expect(terrenoDelPedido("cuestas")).toBe("subida");
  });

  it("llano → su celda de llano; subida → su celda de puerto", () => {
    expect(celdaDelTerreno("llano", suyos)).toBe("mantenimiento");
    expect(celdaDelTerreno("subida", suyos)).toBe("desarrollo_activar");
  });

  it("el pedido del validador cae en su celda de llano; con puerto, en la de puerto", () => {
    expect(objetivoDelPedido(leerPedido("dos horas de bici con tres series de 5 minutos en z4"), porObjetivo)).toBe("mantenimiento");
    expect(objetivoDelPedido(leerPedido("2 h bici series Z4 en llano"), porObjetivo)).toBe("mantenimiento");
    expect(objetivoDelPedido(leerPedido("2h bici Z4 subiendo puerto"), porObjetivo)).toBe("desarrollo_activar");
    expect(objetivoDelPedido(leerPedido("bici 2 h cuestas Z4"), porObjetivo)).toBe("desarrollo_activar");
  });

  it("lo que nombra o trae quien lo monta manda", () => {
    expect(objetivoDelPedido(leerPedido("2 h bici Z4 activar"), porObjetivo)).toBe("desarrollo_activar");
    expect(objetivoDelPedido(leerPedido("2 h bici Z4"), porObjetivo, "desarrollo_habilidad")).toBe("desarrollo_habilidad");
  });

  it("solo cuenta lo SUYO: lo de máquina no decide el terreno", () => {
    const conMaquina = new Map([
      ["desarrollo_activar", comoPeldanos(ACTIVAR)],
      ["mantenimiento", comoPeldanos(MANTENIMIENTO).map((p) => ({ ...p, texto: "10x3' Z4 en llano", suyo: false }))],
    ]);
    // Mantenimiento solo tiene máquina: la única celda con peldaños suyos es activar.
    expect(objetivoDelPedido(leerPedido("2 h bici Z4"), conMaquina)).toBe("desarrollo_activar");
  });

  it("bici·Z6: las tres celdas suben; para llano, la que más llano dice", () => {
    const z6 = new Map([
      ["desarrollo_activar", ["10x(60\"PZ6/20\"; 40\"PZ6/20\"; 20\"PZ6/20\")r’=5’ en llano", "20x1’ cuesta 5-7% PZ6 r’=1’ PZ2", "20x1’ cuesta 5-7% PZ6 r’=45\"PZ2", "13x1’30 cuesta 5-7%PZ6 r’=2’PZ2"]],
      ["mantenimiento", ["5x(60\"PZ6/20\"; 40\"PZ6/20\"; 20\"PZ6/20\" r’=5’) en llano", "5x(60\"PZ6/20\"; 40\"PZ6/20\"; 20\"PZ6/20\")r’=3’ en llano", "10x1’ cuesta 5-7% PZ6 r’=1’ PZ2", "6x1’30 cuesta 5-7%PZ6 r’=2’PZ2"]],
      ["desarrollo_habilidad", ["10x2’ cuesta 5-7% PZ6 r’=2’ PZ2", "20’ puerto progresivos PZ3 a PZ6", "7x3’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada", "10x2’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada"]],
    ]);
    expect(celdaDelTerreno("llano", z6)).toBe("mantenimiento");
    expect(celdaDelTerreno("subida", z6)).toBe("desarrollo_habilidad");
  });

  it("sin terreno en su notación (carrera) desempata por peldaños; sin suyos, null", () => {
    expect(celdaDelTerreno("llano", new Map([["mantenimiento", ["10x400 Z5"]], ["desarrollo_activar", ["8x400 Z5", "6x800 Z5"]]]))).toBe("desarrollo_activar");
    expect(celdaDelTerreno("llano", new Map())).toBeNull();
  });

  it("en la búsqueda, sin terreno dicho, lo de puerto va detrás", () => {
    const r = buscarEnLaBiblioteca(leerPedido("bici Z4"), [...ACTIVAR, ...MANTENIMIENTO], 10);
    expect(r.length).toBeGreaterThan(0);
    expect(r[0]!.objetivo).toBe("mantenimiento");
  });
});
