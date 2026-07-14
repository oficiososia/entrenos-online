import { describe, it, expect } from "vitest";

import {
  makeSwimGenerateOnMissHook,
  proposalToGeneratedSession,
  type SwimGenerateFn,
} from "./swim-generate-hook";
import {
  resolveOrGenerateAsync,
  type CatalogBlockRow,
  type GenerateOnMissCoord,
} from "./resolve-catalog-workout";
import type { SwimGenParams, SwimSessionProposal } from "@/lib/ai/swim-generator";
import type { WorkoutStructure } from "@/lib/workouts/structure";

// ---------------------------------------------------------------------------
// Fakes: propuesta canónica del generador (SIN LLM) + mapas id→código.
// ---------------------------------------------------------------------------

const STRUCT: WorkoutStructure = { version: 1, steps: [], pool_length_m: 25 };

function fakeProposal(over: Partial<SwimSessionProposal> = {}): SwimSessionProposal {
  return {
    structure: STRUCT,
    segments: [],
    rationale: "serie de umbral al CSS",
    total_volume_m: 2000,
    main_zone_volume_m: 1200,
    main_signature: "8x100z4",
    warnings: [],
    examples_used: 3,
    citations: [],
    ...over,
  };
}

const disciplineCodeById = new Map<number, string>([
  [1, "natacion"],
  [2, "ciclismo"],
]);
const objectiveCodeById = new Map<number, string>([
  [5, "desarrollo_progresion"],
  [7, "mantenimiento"],
]);
const levelNById = new Map<number, number>([
  [100, 5],
  [200, 7],
]);

const coord = (over: Partial<GenerateOnMissCoord> = {}): GenerateOnMissCoord => ({
  disciplineId: 1,
  zoneId: 40,
  zoneCode: "Z4",
  levelId: 100,
  objectiveId: 5,
  variationSeed: 0,
  ...over,
});

describe("proposalToGeneratedSession — mapea la propuesta con la zona CORRECTA", () => {
  it("copia estructura, zona CORRECTA de la coordenada y telemetría; estimatedTss null", () => {
    const gs = proposalToGeneratedSession(fakeProposal(), coord({ zoneCode: "Z5", objectiveId: 7, levelId: 200 }));
    expect(gs.structure).toBe(STRUCT);
    expect(gs.zoneCode).toBe("Z5"); // la CORRECTA pedida, no una degradada
    expect(gs.objectiveId).toBe(7);
    expect(gs.levelId).toBe(200);
    expect(gs.estimatedTss).toBeNull();
    expect(gs.meta?.mainZoneVolumeM).toBe(1200);
    expect(gs.meta?.rationale).toContain("umbral");
  });
});

describe("makeSwimGenerateOnMissHook — traducción coordenada→SwimGenParams + gates", () => {
  it("natación Z4 → llama al generador con los códigos traducidos y devuelve la sesión", async () => {
    let captured: SwimGenParams | undefined;
    const generate: SwimGenerateFn = async (p) => {
      captured = p;
      return fakeProposal();
    };
    const hook = makeSwimGenerateOnMissHook({
      generate,
      disciplineCodeById,
      objectiveCodeById,
      levelNById,
      poolLengthM: 50,
      methodologyCode: "cejuela",
    });

    const res = await hook(coord());
    expect(res).not.toBeNull();
    expect(res?.zoneCode).toBe("Z4");
    expect(res?.structure).toBe(STRUCT);
    // objetivo 5 → "desarrollo_progresion", nivel 100 → N5; piscina/metodología pasan.
    expect(captured).toMatchObject({
      zone_code: "Z4",
      objective_code: "desarrollo_progresion",
      level_n: 5,
      pool_length_m: 50,
      methodologyCode: "cejuela",
    });
  });

  it("disciplina NO natación (ciclismo) → DECLINA (null) y NO llama al generador", async () => {
    let called = false;
    const generate: SwimGenerateFn = async () => {
      called = true;
      return fakeProposal();
    };
    const hook = makeSwimGenerateOnMissHook({ generate, disciplineCodeById, objectiveCodeById, levelNById });
    const res = await hook(coord({ disciplineId: 2 })); // ciclismo
    expect(res).toBeNull();
    expect(called).toBe(false);
  });

  it("el generador LANZA (timeout/LLM) → DECLINA (null), no propaga la excepción", async () => {
    const generate: SwimGenerateFn = async () => {
      throw new Error("LLM timeout");
    };
    const hook = makeSwimGenerateOnMissHook({ generate, disciplineCodeById, objectiveCodeById, levelNById });
    await expect(hook(coord())).resolves.toBeNull();
  });

  it("sesión SIN volumen en la zona (main_zone_volume_m 0) → DECLINA (guarda de calidad)", async () => {
    const generate: SwimGenerateFn = async () => fakeProposal({ main_zone_volume_m: 0 });
    const hook = makeSwimGenerateOnMissHook({ generate, disciplineCodeById, objectiveCodeById, levelNById });
    expect(await hook(coord())).toBeNull();
  });

  it("objectiveId/levelId nulos o desconocidos → usa los defaults configurados", async () => {
    let captured: SwimGenParams | undefined;
    const generate: SwimGenerateFn = async (p) => {
      captured = p;
      return fakeProposal();
    };
    const hook = makeSwimGenerateOnMissHook({
      generate,
      disciplineCodeById,
      objectiveCodeById,
      levelNById,
      defaultObjectiveCode: "desarrollo_habilidad",
      defaultLevelN: 8,
    });
    await hook(coord({ objectiveId: null, levelId: 999 })); // 999 no está en el mapa
    expect(captured).toMatchObject({ objective_code: "desarrollo_habilidad", level_n: 8 });
  });

  it("sin defaults configurados → cae a 'desarrollo_progresion' / N6", async () => {
    let captured: SwimGenParams | undefined;
    const generate: SwimGenerateFn = async (p) => {
      captured = p;
      return fakeProposal();
    };
    const hook = makeSwimGenerateOnMissHook({ generate, disciplineCodeById, objectiveCodeById, levelNById });
    await hook(coord({ objectiveId: null, levelId: null }));
    expect(captured).toMatchObject({ objective_code: "desarrollo_progresion", level_n: 6 });
  });

  it("no fija opcionales cuando no hay valor (piscina/metodología ausentes)", async () => {
    let captured: SwimGenParams | undefined;
    const generate: SwimGenerateFn = async (p) => {
      captured = p;
      return fakeProposal();
    };
    const hook = makeSwimGenerateOnMissHook({ generate, disciplineCodeById, objectiveCodeById, levelNById });
    await hook(coord());
    expect("pool_length_m" in (captured ?? {})).toBe(false);
    expect("methodologyCode" in (captured ?? {})).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// INTEGRACIÓN end-to-end: el hook REAL cableado a resolveOrGenerateAsync.
// Reproduce el hueco del catálogo de nado (0 bloques Z4) y demuestra PATH B.
// ---------------------------------------------------------------------------

describe("INTEGRACIÓN PATH B — hueco Z4 natación: genera en vez de degradar", () => {
  // Natación (disc 1) con Z2 y Z5 pero SIN Z4 — el hueco real del catálogo.
  const IDX: CatalogBlockRow[] = [
    { workoutId: 10, disciplineId: 1, zoneId: 100, zoneCode: "Z2", objectiveId: 5, levelId: 100, estimatedTss: 40 },
    { workoutId: 15, disciplineId: 1, zoneId: 105, zoneCode: "Z5", objectiveId: 7, levelId: 100, estimatedTss: 70 },
  ];

  it("SIN hook degrada a Z5; CON hook entrega Z4 provisional (misma coordenada)", async () => {
    const generate: SwimGenerateFn = async () => fakeProposal();
    const hook = makeSwimGenerateOnMissHook({ generate, disciplineCodeById, objectiveCodeById, levelNById });

    // Comportamiento ACTUAL (flag OFF): degrada a la zona adyacente Z5.
    const degraded = await resolveOrGenerateAsync(IDX, 1, 999, "Z4", 100, 5, 0);
    expect(degraded?.source).toBe("adapted");
    expect(degraded?.block?.zoneCode).toBe("Z5");

    // PATH B (flag ON): genera en Z4 (zona CORRECTA), provisional, sin degradar.
    const generated = await resolveOrGenerateAsync(IDX, 1, 999, "Z4", 100, 5, 0, { generateOnMiss: hook });
    expect(generated?.source).toBe("generated");
    expect(generated?.block).toBeNull();
    expect(generated?.generatedSession?.zoneCode).toBe("Z4");
    expect(generated?.generatedSession?.structure).toBe(STRUCT);
  });

  it("un Z4 de CICLISMO con el mismo hook de natación → degrada (el hook declina)", async () => {
    // Índice con ciclismo (disc 2) en Z2 y Z6; hueco Z4.
    const bikeIdx: CatalogBlockRow[] = [
      { workoutId: 30, disciplineId: 2, zoneId: 200, zoneCode: "Z2", objectiveId: 5, levelId: 100, estimatedTss: 45 },
      { workoutId: 36, disciplineId: 2, zoneId: 206, zoneCode: "Z6", objectiveId: 7, levelId: 100, estimatedTss: 90 },
    ];
    const generate: SwimGenerateFn = async () => fakeProposal();
    const hook = makeSwimGenerateOnMissHook({ generate, disciplineCodeById, objectiveCodeById, levelNById });
    const r = await resolveOrGenerateAsync(bikeIdx, 2, 999, "Z4", 100, 5, 0, { generateOnMiss: hook });
    expect(r?.source).toBe("adapted"); // el hook de natación declina el ciclismo
    expect(["Z2", "Z6"]).toContain(r?.block?.zoneCode);
  });
});
