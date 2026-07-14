import { describe, it, expect } from "vitest";

import {
  resolveCatalogWorkout,
  resolveOrGenerate,
  resolveOrGenerateAsync,
  type CatalogBlockRow,
  type GenerateOnMissCoord,
  type GeneratedSession,
} from "./resolve-catalog-workout";
import type { WorkoutStructure } from "@/lib/workouts/structure";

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

// ---------------------------------------------------------------------------
// resolveOrGenerateAsync — HOOK de generación on-demand (PATH B, eje 2)
// ---------------------------------------------------------------------------
//
// El generador va MOCKEADO (una función async, sin LLM): así testeamos la LÓGICA
// del hook (cuándo genera vs cuándo degrada) de forma pura y determinista.

describe("resolveOrGenerateAsync (PATH B — generación on-demand tras el flag)", () => {
  // Disciplina 1 (natación): Z2 (zona 100) y Z5 (zona 105). NO tiene Z3 ni Z4 —
  // el hueco real del catálogo de nado (docs/metodologias/umbral-natacion-z4.md).
  const IDX: CatalogBlockRow[] = [
    { workoutId: 10, disciplineId: 1, zoneId: 100, zoneCode: "Z2", objectiveId: 5, levelId: 6, estimatedTss: 40 },
    { workoutId: 15, disciplineId: 1, zoneId: 105, zoneCode: "Z5", objectiveId: 7, levelId: 6, estimatedTss: 70 },
    { workoutId: 20, disciplineId: 2, zoneId: 200, zoneCode: "Z2", objectiveId: 5, levelId: 6, estimatedTss: 60 },
  ];

  const STUB_STRUCTURE: WorkoutStructure = { version: 1, steps: [] };

  /** Mock del hook: registra las coordenadas recibidas y devuelve (o no) sesión. */
  function makeHook(returnSession = true) {
    const calls: GenerateOnMissCoord[] = [];
    const hook = async (coord: GenerateOnMissCoord): Promise<GeneratedSession | null> => {
      calls.push(coord);
      if (!returnSession) return null;
      return {
        structure: STUB_STRUCTURE,
        zoneCode: coord.zoneCode, // el generador entrega la zona CORRECTA pedida
        objectiveId: coord.objectiveId,
        levelId: coord.levelId,
        estimatedTss: null,
      };
    };
    return { hook, calls };
  }

  it("match EXACTO → source 'catalog'; el hook NI se llama", async () => {
    const { hook, calls } = makeHook();
    const r = await resolveOrGenerateAsync(IDX, 1, 100, "Z2", 6, 5, 0, { generateOnMiss: hook });
    expect(r?.source).toBe("catalog");
    expect(r?.generated).toBe(false);
    expect(r?.block?.workoutId).toBe(10);
    expect(calls).toHaveLength(0);
  });

  it("SIN flag (opts omitido) → degrada como el síncrono (source 'adapted'), NO genera", async () => {
    const r = await resolveOrGenerateAsync(IDX, 1, 999, "Z4", 6, 7);
    expect(r?.source).toBe("adapted");
    expect(r?.generated).toBe(true);
    expect(r?.block?.zoneCode).toBe("Z5"); // vecino más cercano a Z4
    // Equivalente EXACTO a la decisión del síncrono (cero cambio de comportamiento).
    expect(r?.block?.workoutId).toBe(resolveOrGenerate(IDX, 1, 999, "Z4", 6, 7)?.block.workoutId);
  });

  it("HUECO Z4 + flag ON → GENERA en la zona CORRECTA (Z4), NO degrada", async () => {
    const { hook, calls } = makeHook();
    const r = await resolveOrGenerateAsync(IDX, 1, 999, "Z4", 6, 7, 3, { generateOnMiss: hook });
    expect(r?.source).toBe("generated");
    expect(r?.generated).toBe(true);
    expect(r?.block).toBeNull(); // no hay workoutId: es provisional
    expect(r?.generatedSession?.zoneCode).toBe("Z4"); // zona CORRECTA, no Z5 degradada
    // El hook recibió la coordenada EXACTA del hueco (incluida la semilla).
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ disciplineId: 1, zoneCode: "Z4", objectiveId: 7, levelId: 6, variationSeed: 3 });
  });

  it("HUECO Z3 + flag ON → por debajo de minZone (4) NO genera: degrada (hook nunca llamado)", async () => {
    const { hook, calls } = makeHook();
    const r = await resolveOrGenerateAsync(IDX, 1, 999, "Z3", 6, 5, 0, { generateOnMiss: hook });
    expect(r?.source).toBe("adapted");
    expect(r?.block?.zoneCode).toBe("Z2"); // |3-2|=1 < |3-5|=2
    expect(calls).toHaveLength(0);
  });

  it("minZone configurable: Z3 + minZone 3 → SÍ genera", async () => {
    const { hook, calls } = makeHook();
    const r = await resolveOrGenerateAsync(IDX, 1, 999, "Z3", 6, 5, 0, { generateOnMiss: hook, minZone: 3 });
    expect(r?.source).toBe("generated");
    expect(r?.generatedSession?.zoneCode).toBe("Z3");
    expect(calls).toHaveLength(1);
  });

  it("hook DECLINA (null) → cae al degradado seguro (source 'adapted')", async () => {
    const { hook, calls } = makeHook(false); // devuelve null
    const r = await resolveOrGenerateAsync(IDX, 1, 999, "Z4", 6, 7, 0, { generateOnMiss: hook });
    expect(calls).toHaveLength(1); // se intentó
    expect(r?.source).toBe("adapted"); // pero se degradó
    expect(r?.block?.zoneCode).toBe("Z5");
  });

  it("disciplina SIN workouts + hook que genera → devuelve GENERADO (el síncrono daría null)", async () => {
    // El generador no necesita contenido previo del catálogo: puede rellenar una
    // disciplina vacía. Es una MEJORA sobre el síncrono (que devuelve null).
    const { hook } = makeHook();
    const r = await resolveOrGenerateAsync(IDX, 9, 999, "Z4", 6, 7, 0, { generateOnMiss: hook });
    expect(r?.source).toBe("generated");
    expect(r?.generatedSession?.zoneCode).toBe("Z4");
    // Sin hook, la misma coordenada es irresoluble.
    expect(await resolveOrGenerateAsync(IDX, 9, 999, "Z4", 6, 7)).toBeNull();
  });

  it("disciplina SIN workouts + hook que DECLINA → null (no inventa de cero)", async () => {
    const { hook } = makeHook(false);
    expect(await resolveOrGenerateAsync(IDX, 9, 999, "Z4", 6, 7, 0, { generateOnMiss: hook })).toBeNull();
  });

  it("determinista: mismo input+seed → mismo resultado (catalog y adapted)", async () => {
    const a = await resolveOrGenerateAsync(IDX, 1, 100, "Z2", 6, 5);
    const b = await resolveOrGenerateAsync(IDX, 1, 100, "Z2", 6, 5);
    expect(a?.block?.workoutId).toBe(b?.block?.workoutId);
    const c = await resolveOrGenerateAsync(IDX, 1, 999, "Z4", 6, 7);
    const d = await resolveOrGenerateAsync(IDX, 1, 999, "Z4", 6, 7);
    expect(c?.block?.workoutId).toBe(d?.block?.workoutId);
  });
});
