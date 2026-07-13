import { describe, it, expect } from "vitest";

import { resolveCatalogWorkout, resolveOrGenerate, type CatalogBlockRow } from "./resolve-catalog-workout";

const INDEX: CatalogBlockRow[] = [
  { workoutId: 10, disciplineId: 1, zoneId: 100, zoneCode: "Z2", objectiveId: 5, levelId: 6, estimatedTss: 40 }, // exacto
  { workoutId: 11, disciplineId: 1, zoneId: 100, zoneCode: "Z2", objectiveId: 9, levelId: 6, estimatedTss: 45 }, // mismo nivel, otro objetivo
  { workoutId: 12, disciplineId: 1, zoneId: 100, zoneCode: "Z2", objectiveId: 5, levelId: 3, estimatedTss: 30 }, // mismo objetivo, otro nivel
  { workoutId: 13, disciplineId: 1, zoneId: 100, zoneCode: "Z2", objectiveId: 7, levelId: 8, estimatedTss: 50 }, // solo disc+zona
  { workoutId: 20, disciplineId: 2, zoneId: 200, zoneCode: "Z2", objectiveId: 5, levelId: 6, estimatedTss: 60 }, // otra disciplina/zona
];

describe("resolveCatalogWorkout", () => {
  it("prioriza el match EXACTO (disciplina, zona, nivel, objetivo)", () => {
    expect(resolveCatalogWorkout(INDEX, 1, 100, 6, 5)?.workoutId).toBe(10);
  });

  it("cae a (disciplina, zona, nivel) cuando el objetivo no existe (base sin código propio)", () => {
    // objetivo 999 no existe → mismo nivel 6 → el menor workoutId (10 u 11).
    const r = resolveCatalogWorkout(INDEX, 1, 100, 6, 999);
    expect(r?.levelId).toBe(6);
    expect(r?.workoutId).toBe(10);
  });

  it("cae a (disciplina, zona, objetivo) cuando el nivel no existe", () => {
    // nivel 99 no existe, objetivo 5 sí → workout 10 o 12 (mismo objetivo).
    const r = resolveCatalogWorkout(INDEX, 1, 100, 99, 5);
    expect(r?.objectiveId).toBe(5);
  });

  it("cae a (disciplina, zona) como último recurso — intensidad correcta garantizada", () => {
    expect(resolveCatalogWorkout(INDEX, 1, 100, 99, 999)?.disciplineId).toBe(1);
  });

  it("devuelve null si NO hay bloque para (disciplina, zona) — no inventa", () => {
    expect(resolveCatalogWorkout(INDEX, 1, 999, 6, 5)).toBeNull();
    expect(resolveCatalogWorkout(INDEX, 9, 100, 6, 5)).toBeNull();
  });

  it("es determinista para un seed dado: mismo input+seed → mismo workout", () => {
    const a = resolveCatalogWorkout(INDEX, 1, 100, 6, 999, 3);
    const b = resolveCatalogWorkout(INDEX, 1, 100, 6, 999, 3);
    expect(a?.workoutId).toBe(b?.workoutId);
  });

  it("VARÍA con el seed dentro del mejor tier (no clona — P1 it05)", () => {
    // nivel 6 tiene 2 workouts (10, 11): seeds 0 y 1 deben dar distintos.
    const s0 = resolveCatalogWorkout(INDEX, 1, 100, 6, 999, 0)?.workoutId;
    const s1 = resolveCatalogWorkout(INDEX, 1, 100, 6, 999, 1)?.workoutId;
    expect(new Set([s0, s1]).size).toBe(2);
  });
});

describe("resolveOrGenerate (generador de huecos — Capa 3)", () => {
  // Disciplina 1: Z2 (zona 100) y Z5 (zona 105). NO tiene Z3 ni Z4.
  const IDX: CatalogBlockRow[] = [
    { workoutId: 10, disciplineId: 1, zoneId: 100, zoneCode: "Z2", objectiveId: 5, levelId: 6, estimatedTss: 40 },
    { workoutId: 15, disciplineId: 1, zoneId: 105, zoneCode: "Z5", objectiveId: 7, levelId: 6, estimatedTss: 70 },
    { workoutId: 20, disciplineId: 2, zoneId: 200, zoneCode: "Z2", objectiveId: 5, levelId: 6, estimatedTss: 60 },
  ];

  it("coordenada EXISTE → entreno real (generated=false)", () => {
    const r = resolveOrGenerate(IDX, 1, 100, "Z2", 6, 5);
    expect(r?.generated).toBe(false);
    expect(r?.block.workoutId).toBe(10);
  });

  it("HUECO (disc 1, Z4 no existe) → adapta la zona ADYACENTE más cercana (Z5), generated=true", () => {
    // Z4 objetivo: vecinos por distancia = Z5 (d1) antes que Z2 (d2).
    const r = resolveOrGenerate(IDX, 1, 999, "Z4", 6, 7);
    expect(r?.generated).toBe(true);
    expect(r?.block.zoneCode).toBe("Z5");
  });

  it("HUECO Z3 → Z2 (d1) igual de cerca que Z5 (d2)? no: Z2 dist1 gana", () => {
    const r = resolveOrGenerate(IDX, 1, 999, "Z3", 6, 5);
    expect(r?.generated).toBe(true);
    expect(r?.block.zoneCode).toBe("Z2"); // |3-2|=1 < |3-5|=2
  });

  it("disciplina SIN ningún workout → null (no inventa de cero)", () => {
    expect(resolveOrGenerate(IDX, 9, 999, "Z3", 6, 5)).toBeNull();
  });

  it("determinista: mismo input → misma adaptación", () => {
    const a = resolveOrGenerate(IDX, 1, 999, "Z4", 6, 7);
    const b = resolveOrGenerate(IDX, 1, 999, "Z4", 6, 7);
    expect(a?.block.workoutId).toBe(b?.block.workoutId);
  });

  it("EMPATE de distancia (Z3 y Z5 para un Z4) → desempate CONSERVADOR: gana la MÁS FÁCIL (Z3)", () => {
    // Decisión it11 (P1): un stand-in generado errа hacia menos intensidad.
    const TIE: CatalogBlockRow[] = [
      { workoutId: 30, disciplineId: 1, zoneId: 103, zoneCode: "Z3", objectiveId: 5, levelId: 6, estimatedTss: 45 },
      { workoutId: 35, disciplineId: 1, zoneId: 105, zoneCode: "Z5", objectiveId: 7, levelId: 6, estimatedTss: 70 },
    ];
    const r = resolveOrGenerate(TIE, 1, 999, "Z4", 6, 5);
    expect(r?.generated).toBe(true);
    expect(r?.block.zoneCode).toBe("Z3"); // |4-3| = |4-5| = 1 → conservador
  });
});
