import { describe, expect, it } from "vitest";

import type { CatalogBlockRow } from "@/lib/periodization/resolve-catalog-workout";
import {
  borradorDeHueco,
  cambiosDelBorrador,
  peldanosDelHueco,
  peldanosDelNivel,
  repartoDelHueco,
  semanaYDiaDeFecha,
  type BorradorDelHueco,
  type DatosDeNiveles,
} from "./reparto-del-hueco";

/** `levelId` distinto de `n` (100+n): obliga a traducir de verdad, como hueco.test.ts. */
const NIVELES: Array<[number, number]> = Array.from({ length: 10 }, (_, i) => [i + 1, 101 + i]);
const FAM = "aaaaaaaa-0000-4000-8000-00000000000a";

function rung(workoutId: number, n: number, vi: number): CatalogBlockRow {
  return {
    workoutId,
    disciplineId: 3,
    zoneId: 50,
    zoneCode: "Z5",
    objectiveId: 1,
    levelId: 100 + n,
    estimatedTss: 50,
    variationIndex: vi,
    familyId: FAM,
  };
}

// Series Z5 de carrera: N5 con 6 peldaños, N3 con 4, N8 con 6.
const INDICE: CatalogBlockRow[] = [
  ...[1, 2, 3, 4, 5, 6].map((vi) => rung(500 + vi, 5, vi)),
  ...[1, 2, 3, 4].map((vi) => rung(300 + vi, 3, vi)),
  ...[1, 2, 3, 4, 5, 6].map((vi) => rung(800 + vi, 8, vi)),
];

const FICHAS: DatosDeNiveles["fichas"] = Object.fromEntries(
  INDICE.map((r) => [r.workoutId, { titulo: `entreno ${r.workoutId}`, duracionS: r.workoutId * 10, metros: null }]),
);

const DATOS: DatosDeNiveles = {
  indice: INDICE,
  niveles: NIVELES,
  fichas: FICHAS,
  miembros: [
    { athleteId: "ana", nombre: "Ana", niveles: { carrera: 8 } },
    { athleteId: "luis", nombre: "Luis", niveles: { carrera: 3 } },
    // Sin nivel en carrera: el representativo (media de los otros).
    { athleteId: "marta", nombre: "Marta", niveles: { natacion: 5 } },
  ],
};

const HUECO = {
  weekStart: "2026-11-02",
  dia: 3,
  hora: "07:30:00",
  titulo: null,
  disciplina: "carrera",
  zona: "Z5",
  workoutId: 503,
  familyId: FAM,
  peldano: 3,
  nivelRef: 5,
  fijado: false,
  duracionPedidaS: null,
  distanciaPedidaM: null,
  notas: null,
  carreraId: null,
};

const SEMANAS = [
  { id: "s1", weekStart: "2026-11-02" },
  { id: "s2", weekStart: "2026-11-09" },
];

describe("borradorDeHueco", () => {
  it("abre con la fecha del día y la hora en HH:MM", () => {
    const b = borradorDeHueco(HUECO);
    expect(b.fecha).toBe("2026-11-04");
    expect(b.hora).toBe("07:30");
    expect(b.workoutId).toBe(503);
  });
});

describe("repartoDelHueco — la misma resolución que «Aplicar» y «Ver como»", () => {
  const b = borradorDeHueco(HUECO);

  it("cada uno, el mismo peldaño de la escalera en SU nivel", () => {
    const filas = repartoDelHueco(b, DATOS);
    expect(filas.map((f) => [f.nombre, f.nivel, f.workoutId, f.peldano])).toEqual([
      ["Ana", 8, 803, "peldaño 3/6 · N8"],
      ["Luis", 3, 303, "peldaño 3/4 · N3"],
      ["Marta", 5, 503, "peldaño 3/6 · N5"],
    ]);
    expect(filas[2]!.declarado).toBe(false);
    expect(filas[0]!.duracionS).toBe(8030);
  });

  it("en vivo: otro peldaño cambia lo de todos", () => {
    const filas = repartoDelHueco({ ...b, peldano: 6, workoutId: 506 }, DATOS);
    expect(filas.map((f) => f.workoutId)).toEqual([806, 304, 506]);
    expect(filas[1]!.nota).toMatch(/4 peldaños/);
  });

  it("la duración y la distancia pedidas le llegan igual a todos", () => {
    const filas = repartoDelHueco({ ...b, duracionPedidaS: 4500, distanciaPedidaM: 12000 }, DATOS);
    expect(new Set(filas.map((f) => f.duracionS))).toEqual(new Set([4500]));
    expect(new Set(filas.map((f) => f.metros))).toEqual(new Set([12000]));
  });

  it("fijado: el mismo entreno para todos", () => {
    const filas = repartoDelHueco({ ...b, fijado: true }, DATOS);
    expect(filas.map((f) => f.workoutId)).toEqual([503, 503, 503]);
    expect(filas[0]!.peldano).toBe("fijado");
  });

  it("texto libre: llega tal cual", () => {
    const filas = repartoDelHueco({ ...b, workoutId: null, familyId: null, peldano: null, titulo: "Test en pista" }, DATOS);
    expect(filas.map((f) => f.sesion)).toEqual(["Test en pista", "Test en pista", "Test en pista"]);
  });

  it("solo para los que van a una carrera: a quien no va no le llega", () => {
    const filas = repartoDelHueco({ ...b, carreraId: "c1" }, DATOS, new Map([["c1", ["ana"]]]));
    expect(filas.map((f) => f.noLeLlega)).toEqual([false, true, true]);
  });
});

describe("peldanosDelHueco", () => {
  it("la escalera del nivel de referencia, en orden", () => {
    const p = peldanosDelHueco(borradorDeHueco(HUECO), DATOS);
    expect(p.map((x) => x.workoutId)).toEqual([501, 502, 503, 504, 505, 506]);
    expect(p[2]).toMatchObject({ peldano: 3, titulo: "entreno 503" });
  });
  it("sin familia, ninguno", () => {
    expect(peldanosDelHueco({ familyId: null, nivelRef: 5 }, DATOS)).toEqual([]);
  });
});

describe("cambiosDelBorrador", () => {
  const original = borradorDeHueco(HUECO);
  const con = (p: Partial<BorradorDelHueco>) => cambiosDelBorrador(original, { ...original, ...p }, SEMANAS);

  it("sin cambios no hay nada que guardar", () => {
    expect(con({})).toEqual({ ok: true, cambios: {}, hay: false });
  });
  it("otro día de la misma semana: solo el día", () => {
    expect(con({ fecha: "2026-11-06" })).toMatchObject({ ok: true, cambios: { dia: 5 } });
  });
  it("otra semana: la semana (y el día si cambia)", () => {
    expect(con({ fecha: "2026-11-11" })).toMatchObject({ ok: true, cambios: { microcycleId: "s2" } });
    expect(con({ fecha: "2026-11-09" })).toMatchObject({ ok: true, cambios: { microcycleId: "s2", dia: 1 } });
  });
  it("una fecha fuera del plan no se guarda", () => {
    expect(con({ fecha: "2026-12-01" })).toMatchObject({ ok: false });
  });
  it("otro peldaño, hora, duración, distancia, notas", () => {
    expect(con({ workoutId: 505, peldano: 5, hora: "18:00", duracionPedidaS: 3600, distanciaPedidaM: 10000, notas: " ojo " })).toEqual({
      ok: true,
      hay: true,
      cambios: { workoutId: 505, hora: "18:00", duracionPedidaS: 3600, distanciaPedidaM: 10000, notas: "ojo" },
    });
  });
  it("pasar a texto libre: sin entreno y con su texto", () => {
    expect(con({ workoutId: null, titulo: "4x1000 en pista" })).toMatchObject({
      ok: true,
      cambios: { sinEntreno: true, titulo: "4x1000 en pista" },
    });
    expect(con({ workoutId: null, titulo: "  " })).toMatchObject({ ok: false });
  });
  it("texto libre: título, deporte y zona", () => {
    const libre = { ...original, workoutId: null, familyId: null, peldano: null, titulo: "Fuerza", disciplina: "gimnasio" };
    expect(cambiosDelBorrador(libre, { ...libre, titulo: "Fuerza B", disciplina: "carrera", zona: "Z2" }, SEMANAS)).toEqual({
      ok: true,
      hay: true,
      cambios: { titulo: "Fuerza B", disciplina: "carrera", zona: "Z2" },
    });
  });
});

describe("semanaYDiaDeFecha", () => {
  it("lunes = 1, domingo = 7", () => {
    expect(semanaYDiaDeFecha("2026-11-02", SEMANAS)).toEqual({ microcycleId: "s1", dia: 1 });
    expect(semanaYDiaDeFecha("2026-11-15", SEMANAS)).toEqual({ microcycleId: "s2", dia: 7 });
    expect(semanaYDiaDeFecha("2026-11-16", SEMANAS)).toBeNull();
  });
});

describe("repartoDelHueco — lo de UN nivel (ajustesPorNivel)", () => {
  const b = borradorDeHueco(HUECO);

  it("otro peldaño solo para ese nivel: los demás siguen con la escalera", () => {
    const filas = repartoDelHueco({ ...b, ajustesPorNivel: { "3": { workoutId: 301 } } }, DATOS);
    expect(filas.map((f) => [f.nombre, f.workoutId, f.ajustado])).toEqual([
      ["Ana", 803, false],
      ["Luis", 301, true],
      ["Marta", 503, false],
    ]);
    expect(filas[1]!.peldano).toBe("peldaño 1/4 · N3");
  });

  it("la duración y la distancia de ese nivel mandan sobre las del hueco", () => {
    const filas = repartoDelHueco({ ...b, duracionPedidaS: 4500, ajustesPorNivel: { "8": { duracionS: 3600, distanciaM: 9000 } } }, DATOS);
    expect(filas.map((f) => [f.duracionS, f.metros])).toEqual([
      [3600, 9000],
      [4500, null],
      [4500, null],
    ]);
  });

  it("gana sobre «fijado» y sobre el texto del hueco", () => {
    const fijado = repartoDelHueco({ ...b, fijado: true, ajustesPorNivel: { "3": { workoutId: 302 } } }, DATOS);
    expect(fijado.map((f) => f.workoutId)).toEqual([503, 302, 503]);
    const texto = repartoDelHueco(
      { ...b, workoutId: null, familyId: null, peldano: null, titulo: "50' Z1", ajustesPorNivel: { "3": { titulo: "40' Z1" } } },
      DATOS,
    );
    expect(texto.map((f) => f.sesion)).toEqual(["50' Z1", "40' Z1", "50' Z1"]);
  });

  it("se guarda solo si cambió, y null los quita", () => {
    const con = { ...b, ajustesPorNivel: { "3": { workoutId: 301 } } };
    const c = cambiosDelBorrador(b, con, SEMANAS);
    expect(c.ok && c.cambios.ajustesPorNivel).toEqual({ "3": { workoutId: 301 } });
    const igual = cambiosDelBorrador(con, { ...con, ajustesPorNivel: { "3": { workoutId: 301 } } }, SEMANAS);
    expect(igual.ok && igual.hay).toBe(false);
    const quitar = cambiosDelBorrador(con, { ...con, ajustesPorNivel: null }, SEMANAS);
    expect(quitar.ok && quitar.cambios.ajustesPorNivel).toBeNull();
  });
});

describe("peldanosDelNivel", () => {
  it("la escalera del hueco en OTRO nivel (lo que se le puede dar a ese nivel)", () => {
    expect(peldanosDelNivel(borradorDeHueco(HUECO), DATOS, 3).map((x) => x.workoutId)).toEqual([301, 302, 303, 304]);
    expect(peldanosDelNivel(borradorDeHueco(HUECO), DATOS, 7)).toEqual([]);
    expect(peldanosDelNivel({ familyId: null, workoutId: null }, DATOS, 3)).toEqual([]);
  });
});

describe("repartoDelHueco — su técnica en un nado (26-oct)", () => {
  const NADO = `8x50/10" 25 PMD-25 Z1\n200 Z1`;
  const SUYO = `8x50/10" 25 PUÑOS-25 Z1\n200 Z1`;
  const datos: DatosDeNiveles = { ...DATOS, tecnicas: { ana: { [NADO]: { texto: SUYO, cambios: "PMD → PUÑOS (agarre / codo caído)" } } } };
  const nado = { ...borradorDeHueco(HUECO), disciplina: "natacion", zona: "Z1", workoutId: null, familyId: null, peldano: null, titulo: NADO };
  it("la fila de quien tiene su técnica lleva su nado y lo que cambia; los demás, el del grupo", () => {
    const r = repartoDelHueco(nado, datos);
    expect(r.find((f) => f.athleteId === "ana")).toMatchObject({ sesion: SUYO, tecnica: { cambios: "PMD → PUÑOS (agarre / codo caído)", comoElGrupo: false } });
    expect(r.find((f) => f.athleteId === "luis")).toMatchObject({ sesion: NADO, tecnica: null });
  });
  it("«Como el grupo» se lo deja tal cual, y se guarda con el hueco", () => {
    const b = { ...nado, tecnicaComoElGrupo: ["ana"] };
    expect(repartoDelHueco(b, datos).find((f) => f.athleteId === "ana")).toMatchObject({ sesion: NADO, tecnica: { comoElGrupo: true } });
    const c = cambiosDelBorrador(nado, b, SEMANAS);
    expect(c.ok && c.cambios.tecnicaComoElGrupo).toEqual(["ana"]);
  });
});
