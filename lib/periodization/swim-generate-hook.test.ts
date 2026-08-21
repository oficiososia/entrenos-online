import { describe, it, expect } from "vitest";

import { proposalToGeneratedSession } from "./swim-generate-hook";
import type { GenerateOnMissCoord } from "./resolve-catalog-workout";
import type { SwimSessionProposal } from "@/lib/ai/swim-generator";
import type { WorkoutStructure } from "@/lib/workouts/structure";

// ---------------------------------------------------------------------------
// Fakes: propuesta canónica del generador (SIN LLM).
//
// Los tests del HOOK vivían aquí y se fueron con él: `makeSwimGenerateOnMissHook`
// se retiró en favor de `makeGenerateOnMissHook` (generate-on-miss-hook.ts), que
// es el que cablea producción. Sus gates y declines se prueban en
// path-b-cableado.test.ts, sobre el hook VIVO.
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
