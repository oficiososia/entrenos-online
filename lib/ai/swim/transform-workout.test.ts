/**
 * Tests del MOTOR de transformación (`lib/ai/swim/transform-workout.ts`).
 *
 * La llamada al modelo se INYECTA (`opts.generate`), así que aquí se prueba lo
 * que de verdad hace este módulo y que un LLM no puede garantizar:
 *  - que los invariantes se verifican DESPUÉS de la respuesta,
 *  - que un incumplimiento dispara un REINTENTO con el error CONCRETO en el
 *    prompt (no un "inténtalo mejor"),
 *  - que si el reintento tampoco cumple, la propuesta sale MARCADA como no
 *    conseguida (`achieved:false` + `unmet` + warning), NUNCA en silencio,
 *  - que el material aterriza POR SEGMENTO en `equipment[]`.
 */

import { describe, it, expect, vi } from "vitest";

const searchKnowledgeMock = vi.fn(async () => []);
vi.mock("ai", async (importOriginal) => ({
  // El resto del AI SDK real: `model-config` envuelve los modelos de Claude con `wrapLanguageModel`.
  ...(await importOriginal<typeof import("ai")>()), generateObject: vi.fn() }));
vi.mock("@ai-sdk/openai", () => ({ openai: () => ({}) }));
// Mock PARCIAL: solo `modelFor` se stubea. El resto de exports (p. ej.
// `MODEL_KEY_FOR_TASK`, que consume el registro de gasto) tiene que seguir vivo.
vi.mock("@/lib/ai/model-config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/model-config")>()),
  modelFor: () => ({}),
}));
vi.mock("@/lib/knowledge/search", () => ({
  searchKnowledge: (...args: unknown[]) => searchKnowledgeMock(...(args as [])),
}));

import {
  transformSwimWorkout,
  type GenerateTransformFn,
  type TransformLlmOutput,
} from "@/lib/ai/swim/transform-workout";
import type { SwimSegmentMeta } from "@/lib/ai/swim-generator";
import type { WorkoutStructure } from "@/lib/workouts/structure";

/* -------------------------------------------------------------------------- */
/* Fixtures: el entreno que pega el coach                                      */
/* -------------------------------------------------------------------------- */

const BASE_SEGMENTS: SwimSegmentMeta[] = [
  { role: "warmup", text: "400Z1", stroke: "crol" },
  { role: "main", text: '8x100Z4 r=20"', stroke: "crol" },
  { role: "cooldown", text: "200Z1", stroke: "crol" },
];

/** 400Z1 + 8x100Z4 + 200Z1 = 1400 m, 800 m en Z4. */
const BASE_STRUCTURE: WorkoutStructure = {
  version: 1,
  pool_length_m: 25,
  steps: [
    { type: "interval", distance_m: 400, target: { zone: "Z1" }, stroke: "crol" },
    {
      type: "repeat",
      reps: 8,
      children: [
        { type: "interval", distance_m: 100, target: { zone: "Z4" }, stroke: "crol" },
        { type: "rest", duration_s: 20 },
      ],
    },
    { type: "interval", distance_m: 200, target: { zone: "Z1" }, stroke: "crol" },
  ],
};

/** Salida del LLM que CUMPLE el contrato: mismo entreno, con pull-buoy y palas. */
const GOOD_OUTPUT: TransformLlmOutput = {
  segments: [
    { role: "warmup", text: "400Z1", stroke: "crol", mode: "nado", equipment: null, note: null },
    {
      role: "main",
      text: '8x100Z4 r=20"',
      stroke: "crol",
      mode: "brazada",
      equipment: ["pull_buoy", "palas"],
      note: null,
    },
    { role: "cooldown", text: "200Z1", stroke: "crol", mode: "nado", equipment: null, note: null },
  ],
  rationale: "Mismo trabajo de umbral con brazada asistida; el objetivo no cambia.",
};

/** Salida que ROMPE el contrato: recorta volumen y reagrupa las series. */
const BAD_OUTPUT: TransformLlmOutput = {
  segments: [
    { role: "warmup", text: "200Z1", stroke: "crol", mode: "nado", equipment: null, note: null },
    {
      role: "main",
      text: '4x200Z4 r=30"',
      stroke: "crol",
      mode: "brazada",
      equipment: ["pull_buoy", "palas"],
      note: null,
    },
  ],
  rationale: "Lo he agrupado en 200 porque con palas se nada distinto.",
};

const INSTRUCTION = "me vas a cambiar este entreno para hacerlo con pull y palas manteniendo el objetivo";

// El motor solo necesita `supabase` para el RAG, que está mockeado.
const fakeSupabase = {} as never;

function params(overrides: Record<string, unknown> = {}) {
  return {
    baseSegments: BASE_SEGMENTS,
    baseStructure: BASE_STRUCTURE,
    baseMainZone: "Z4",
    instruction: INSTRUCTION,
    pool_length_m: 25 as const,
    // El crítico LLM se apaga: se prueba aparte (expert-review.test.ts).
    expertReview: false,
    ...overrides,
  };
}

/* -------------------------------------------------------------------------- */
/* Tests                                                                       */
/* -------------------------------------------------------------------------- */

describe("transformSwimWorkout — contrato cumplido a la primera", () => {
  it("preserva volumen, zona y arquitectura, y aplica el material por segmento", async () => {
    const generate: GenerateTransformFn = vi.fn(async () => GOOD_OUTPUT);
    const out = await transformSwimWorkout(fakeSupabase, params(), { generate });

    expect(out.achieved).toBe(true);
    expect(out.unmet).toEqual([]);
    expect(out.attempts).toBe(1);
    expect(out.total_volume_m).toBe(1400);
    expect(out.base_total_volume_m).toBe(1400);
    expect(out.main_zone_volume_m).toBe(800);

    // El material vive en equipment[] DE LOS PASOS, no en una nota suelta.
    const mainRepeat = out.structure.steps[1] as {
      children: Array<{ equipment?: string[]; mode?: string }>;
    };
    expect(mainRepeat.children[0].equipment).toEqual(["pull_buoy", "palas"]);
    expect(mainRepeat.children[0].mode).toBe("brazada");
    // …y NO como palabra en la notación.
    expect(out.segments.map((s) => s.text).join(" ")).not.toMatch(/pala|buoy/i);
  });

  it("los cuatro invariantes salen informados, no solo el veredicto", async () => {
    const generate: GenerateTransformFn = vi.fn(async () => GOOD_OUTPUT);
    const out = await transformSwimWorkout(fakeSupabase, params(), { generate });
    expect(out.invariants.map((c) => c.id).sort()).toEqual([
      "arquitectura",
      "material",
      "volumen",
      "zona",
    ]);
    expect(out.invariants.every((c) => c.ok)).toBe(true);
  });
});

describe("transformSwimWorkout — reintento con el error concreto", () => {
  it("si el primer intento rompe el contrato, reintenta pasándole QUÉ rompió", async () => {
    const prompts: string[] = [];
    const generate: GenerateTransformFn = vi.fn(async ({ prompt }) => {
      prompts.push(prompt);
      return prompts.length === 1 ? BAD_OUTPUT : GOOD_OUTPUT;
    });

    const out = await transformSwimWorkout(fakeSupabase, params(), { generate });

    expect(generate).toHaveBeenCalledTimes(2);
    expect(out.attempts).toBe(2);
    expect(out.achieved).toBe(true);

    // El feedback del reintento es CONCRETO: el número al que volver y qué falló.
    const retryPrompt = prompts[1];
    expect(retryPrompt).toMatch(/ROMPIÓ EL CONTRATO/);
    expect(retryPrompt).toMatch(/volumen total cambió/i);
    expect(retryPrompt).toMatch(/arquitectura de sets cambió/i);
    expect(retryPrompt).toContain("1400");
  });

  it("si tras los reintentos sigue sin cumplir, sale MARCADO (nunca en silencio)", async () => {
    const generate: GenerateTransformFn = vi.fn(async () => BAD_OUTPUT);
    const out = await transformSwimWorkout(fakeSupabase, params(), { generate });

    expect(generate).toHaveBeenCalledTimes(2); // maxAttempts por defecto
    expect(out.achieved).toBe(false);
    expect(out.unmet.length).toBeGreaterThan(0);
    // El aviso viaja también en warnings, que es lo que pinta la card.
    expect(out.warnings.join(" ")).toMatch(/TRANSFORMACIÓN NO CONSEGUIDA/);
    // Y los invariantes rotos quedan identificados uno a uno.
    const failed = out.invariants.filter((c) => !c.ok).map((c) => c.id);
    expect(failed).toEqual(expect.arrayContaining(["volumen", "arquitectura"]));
  });

  it("maxAttempts:1 no reintenta", async () => {
    const generate: GenerateTransformFn = vi.fn(async () => BAD_OUTPUT);
    const out = await transformSwimWorkout(
      fakeSupabase,
      params({ maxAttempts: 1 }),
      { generate },
    );
    expect(generate).toHaveBeenCalledTimes(1);
    expect(out.achieved).toBe(false);
  });
});

describe("transformSwimWorkout — guardas del generador", () => {
  it("un segmento con notación imposible se reporta y NO se cuela en la estructura", async () => {
    const withGarbage: TransformLlmOutput = {
      ...GOOD_OUTPUT,
      segments: [
        ...GOOD_OUTPUT.segments,
        {
          role: "drill",
          text: "cuatro por cincuenta de puntos muertos",
          stroke: null,
          mode: null,
          equipment: null,
          note: null,
        },
      ],
    };
    const generate: GenerateTransformFn = vi.fn(async () => withGarbage);
    const out = await transformSwimWorkout(fakeSupabase, params(), { generate });
    expect(out.warnings.join(" ")).toMatch(/no parseable/i);
    // El segmento basura no aparece entre los aceptados.
    expect(out.segments.some((s) => s.role === "drill")).toBe(false);
  });

  it("avisa del material fuera del disponible que declaró el coach", async () => {
    const generate: GenerateTransformFn = vi.fn(async () => GOOD_OUTPUT);
    const out = await transformSwimWorkout(
      fakeSupabase,
      params({ equipment_available: ["pull_buoy"] }),
      { generate },
    );
    expect(out.warnings.join(" ")).toMatch(/fuera del disponible/i);
    expect(out.warnings.join(" ")).toMatch(/palas/);
  });

  it("el crítico experto se ejecuta si se pide y su veredicto viaja en la propuesta", async () => {
    const generate: GenerateTransformFn = vi.fn(async () => GOOD_OUTPUT);
    const review = vi.fn(async () => ({
      verdict: "ok" as const,
      overall: 8.4,
      scores: {
        coherencia: 8,
        progresion_intensidad: 9,
        ataca_objetivo: 9,
        variedad: 8,
        realismo: 8,
      },
      issues: [],
      summary: "Transformación coherente.",
    }));

    const out = await transformSwimWorkout(
      fakeSupabase,
      params({ expertReview: true }),
      { generate, review },
    );
    expect(review).toHaveBeenCalledOnce();
    expect(out.expert_review?.verdict).toBe("ok");
    expect(out.expert_review?.overall).toBe(8.4);
  });
});
