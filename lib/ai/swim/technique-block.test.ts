/**
 * Tests del GENERADOR DE BLOQUES DE TÉCNICA (`lib/ai/swim/technique-block.ts`).
 *
 * Los candados, uno por exigencia del coach:
 *  1. "si dice los metros, esos metros; si no, se PREGUNTA" → sin metros ni
 *     minutos NO se llama al modelo (se cuenta: cero llamadas) y sale la pregunta.
 *  2. "nada de inventar drills" → si la salida nombra un ejercicio que no está
 *     en el repertorio, es violación, se reintenta con el error concreto y, si
 *     insiste, sale `achieved:false`.
 *  3. "nada de 4x50 técnica a secas" → una nota vaga es violación.
 *  4. La técnica no pasa de Z2.
 *  5. Las citas del RAG viajan hasta la propuesta.
 *
 * El LLM y el RAG se INYECTAN: aquí no hay red ni BD.
 */

import { describe, it, expect, vi } from "vitest";

vi.mock("ai", async (importOriginal) => ({
  // El resto del AI SDK real: `model-config` envuelve los modelos de Claude con `wrapLanguageModel`.
  ...(await importOriginal<typeof import("ai")>()), generateObject: vi.fn() }));
vi.mock("@ai-sdk/openai", () => ({ openai: () => ({}) }));
vi.mock("@/lib/ai/model-config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/model-config")>()),
  modelFor: () => ({}),
}));
vi.mock("@/lib/knowledge/search", () => ({ searchKnowledge: vi.fn(async () => []) }));

import {
  generateSwimTechniqueBlock,
  verifyTechniqueBlock,
  zonesAboveTechniqueCap,
  drillMenuMd,
  buildTechniquePrompt,
  type TechniqueBlockDeps,
  type TechniqueLlmOutput,
} from "@/lib/ai/swim/technique-block";
import { SWIM_DRILL_REPERTOIRE, drillById } from "@/lib/ai/swim/technique-drills";
import type { KnowledgeChunk } from "@/lib/knowledge/search";
import type { SwimSegmentMeta } from "@/lib/ai/swim-generator";
import type { WorkoutStructure } from "@/lib/workouts/structure";

const fakeSupabase = {} as never;

/* -------------------------------------------------------------------------- */
/* Dobles                                                                      */
/* -------------------------------------------------------------------------- */

/** Chunk del RAG con la pinta del documento de material que sí está ingestado. */
function chunk(heading: string): KnowledgeChunk {
  return {
    id: `c-${heading}`,
    documentId: "doc-material",
    documentTitle: "Material Técnico en Natación — Efectos Fisiológicos y Taxonomía",
    content: `${heading}: el snorkel no altera estadísticamente el VO₂ ni el VCO₂ frente al nado libre.`,
    heading,
    category: "material_tecnico",
    methodologyCode: null,
    sportCode: null,
    similarity: 0.61,
    documentEdition: null,
    documentEffectiveOn: null,
  };
}

const searchOk: TechniqueBlockDeps["search"] = async () => [
  chunk("El Tubo Frontal (Snorkel): Aislamiento Metabólico y Alineación Simétrica"),
];

/** Salida buena: dos tandas, cada una con su ejercicio nombrado del repertorio. */
const GOOD_OUTPUT: TechniqueLlmOutput = {
  segments: [
    {
      role: "drill",
      text: '6x50Z1 r=20"',
      stroke: "crol",
      mode: "tecnica",
      equipment: ["snorkel"],
      note: "sculling frontal — foco en apoyar el antebrazo antes de tirar",
      drill_id: "sculling_frontal",
    },
    {
      role: "drill",
      text: '6x50Z2 r=20"',
      stroke: "crol",
      mode: "tecnica",
      equipment: [],
      note: "puño cerrado — foco en subir el codo y traccionar con el antebrazo",
      drill_id: "puno_cerrado",
    },
  ],
  rationale:
    "Ataca el codo caído aislando el agarre [Material Técnico en Natación · El Tubo Frontal (Snorkel)].",
};

function generatorReturning(...outputs: TechniqueLlmOutput[]) {
  const calls: { system: string; prompt: string }[] = [];
  let i = 0;
  const fn: NonNullable<TechniqueBlockDeps["generate"]> = async ({ system, prompt }) => {
    calls.push({ system, prompt });
    const out = outputs[Math.min(i, outputs.length - 1)];
    i += 1;
    return out;
  };
  return { fn, calls };
}

/* -------------------------------------------------------------------------- */
/* 1. La regla de los metros                                                   */
/* -------------------------------------------------------------------------- */

describe("regla de los metros", () => {
  it("sin metros ni minutos NO llama al modelo y devuelve la pregunta", async () => {
    const { fn, calls } = generatorReturning(GOOD_OUTPUT);
    const res = await generateSwimTechniqueBlock(
      fakeSupabase,
      { carencia_text: "se le cae el codo en el agarre" },
      { generate: fn, search: searchOk },
    );

    expect(res.status).toBe("faltan_metros");
    expect(res.question).toMatch(/cuántos metros/i);
    // El candado que importa: no se paga una generación para preguntar.
    expect(calls.length).toBe(0);
    expect(res.segments).toEqual([]);
  });

  it("respeta los metros que dice el coach", async () => {
    const { fn, calls } = generatorReturning(GOOD_OUTPUT);
    const res = await generateSwimTechniqueBlock(
      fakeSupabase,
      { carencia_text: "se le cae el codo en el agarre", meters_m: 600 },
      { generate: fn, search: searchOk },
    );

    expect(res.status).toBe("ok");
    expect(res.metersM).toBe(600);
    expect(calls.length).toBe(1);
    expect(calls[0].prompt).toContain("600 m");
  });

  it("saca los metros del propio texto del coach si vienen ahí", async () => {
    const { fn } = generatorReturning(GOOD_OUTPUT);
    const res = await generateSwimTechniqueBlock(
      fakeSupabase,
      { carencia_text: "se le cae el codo, hazme 600 m de técnica" },
      { generate: fn, search: searchOk },
    );
    expect(res.status).toBe("ok");
    expect(res.metersM).toBe(600);
  });

  it("convierte los minutos en metros AVISANDO de que los ha calculado", async () => {
    const { fn } = generatorReturning(GOOD_OUTPUT);
    const res = await generateSwimTechniqueBlock(
      fakeSupabase,
      { carencia_text: "patada floja", duration_min: 15, level_n: 5 },
      { generate: fn, search: searchOk },
    );

    expect(res.status).toBe("ok");
    expect(res.metersM).toBeGreaterThan(0);
    expect(res.warnings.join(" ")).toMatch(/he calculado/i);
  });
});

/* -------------------------------------------------------------------------- */
/* 2. Anti-invención de drills                                                 */
/* -------------------------------------------------------------------------- */

describe("los drills salen del repertorio o no salen", () => {
  const INVENTED: TechniqueLlmOutput = {
    segments: [
      {
        role: "drill",
        text: '12x50Z1 r=20"',
        stroke: "crol",
        mode: "tecnica",
        equipment: [],
        note: "hipopresivos acuáticos con tensor dorsal — foco en la faja abdominal",
        drill_id: null,
      },
    ],
    rationale: "Bloque inventado.",
  };

  it("un drill inventado dispara reintento con el error CONCRETO", async () => {
    const { fn, calls } = generatorReturning(INVENTED, GOOD_OUTPUT);
    const res = await generateSwimTechniqueBlock(
      fakeSupabase,
      { carencia_text: "se le cae el codo en el agarre", meters_m: 600 },
      { generate: fn, search: searchOk },
    );

    expect(calls.length).toBe(2);
    // El reintento lleva la violación literal, no un "inténtalo mejor".
    expect(calls[1].prompt).toMatch(/REPERTORIO/);
    expect(calls[1].prompt).toMatch(/hipopresivos/i);
    expect(res.achieved).toBe(true);
  });

  it("si insiste en inventar, sale achieved:false y se dice en warnings", async () => {
    const { fn } = generatorReturning(INVENTED, INVENTED);
    const res = await generateSwimTechniqueBlock(
      fakeSupabase,
      { carencia_text: "se le cae el codo en el agarre", meters_m: 600 },
      { generate: fn, search: searchOk },
    );

    expect(res.achieved).toBe(false);
    expect(res.unmet.length).toBeGreaterThan(0);
    expect(res.warnings.join(" ")).toMatch(/NO CONSEGUIDO/);
  });

  it("el prompt le da el repertorio con nombres e ids exactos", async () => {
    const { fn, calls } = generatorReturning(GOOD_OUTPUT);
    await generateSwimTechniqueBlock(
      fakeSupabase,
      { carencia_text: "se le cae el codo en el agarre", meters_m: 600 },
      { generate: fn, search: searchOk, rng: () => 0 },
    );
    expect(calls[0].prompt).toMatch(/drill_id: "/);
    expect(calls[0].system).toMatch(/PROHIBIDO inventarte ejercicios/);
  });

  it("devuelve los ejercicios usados con su foco y sus cues", async () => {
    const { fn } = generatorReturning(GOOD_OUTPUT);
    const res = await generateSwimTechniqueBlock(
      fakeSupabase,
      { carencia_text: "se le cae el codo en el agarre", meters_m: 600 },
      { generate: fn, search: searchOk },
    );

    const ids = res.drills.map((d) => d.id);
    expect(ids).toContain("sculling_frontal");
    expect(ids).toContain("puno_cerrado");
    const scull = res.drills.find((d) => d.id === "sculling_frontal")!;
    expect(scull.cues.length).toBeGreaterThan(0);
    expect(scull.why.length).toBeGreaterThan(20);
  });
});

/* -------------------------------------------------------------------------- */
/* 3. Los invariantes, medidos en aislamiento                                  */
/* -------------------------------------------------------------------------- */

describe("verifyTechniqueBlock", () => {
  const offered = [drillById("sculling_frontal")!, drillById("puno_cerrado")!];

  function structure(steps: WorkoutStructure["steps"]): WorkoutStructure {
    return { version: 1, pool_length_m: 25, steps };
  }
  function seg(note: string, role: SwimSegmentMeta["role"] = "drill"): SwimSegmentMeta {
    return { role, text: '6x50Z1 r=20"', mode: "tecnica", note };
  }

  it("pasa los cuatro cuando el bloque está bien", () => {
    const res = verifyTechniqueBlock({
      structure: structure([
        { type: "interval", distance_m: 600, target: { zone: "Z1" } },
      ]),
      segments: [seg("sculling frontal — foco en el apoyo del antebrazo")],
      offered,
      metersM: 600,
      poolLengthM: 25,
    });
    expect(res.violations).toEqual([]);
    expect(res.checks.every((c) => c.ok)).toBe(true);
  });

  it("caza el metraje que no cuadra", () => {
    const res = verifyTechniqueBlock({
      structure: structure([{ type: "interval", distance_m: 300, target: { zone: "Z1" } }]),
      segments: [seg("catch-up — foco en terminar el empuje")],
      offered,
      metersM: 600,
      poolLengthM: 25,
    });
    expect(res.checks.find((c) => c.id === "metros")!.ok).toBe(false);
    expect(res.violations.join(" ")).toMatch(/METROS/);
  });

  it("caza la técnica prescrita en zona alta", () => {
    const res = verifyTechniqueBlock({
      structure: structure([{ type: "interval", distance_m: 600, target: { zone: "Z4" } }]),
      segments: [seg("catch-up — foco en terminar el empuje")],
      offered,
      metersM: 600,
      poolLengthM: 25,
    });
    expect(res.checks.find((c) => c.id === "intensidad_suave")!.ok).toBe(false);
    expect(res.violations.join(" ")).toMatch(/Z4/);
  });

  it("caza el 'técnica' a secas", () => {
    const res = verifyTechniqueBlock({
      structure: structure([{ type: "interval", distance_m: 600, target: { zone: "Z1" } }]),
      segments: [seg("técnica variada")],
      offered,
      metersM: 600,
      poolLengthM: 25,
    });
    expect(res.checks.find((c) => c.id === "foco_nombrado")!.ok).toBe(false);
  });

  it("caza el bloque sin ningún segmento de técnica", () => {
    const res = verifyTechniqueBlock({
      structure: structure([{ type: "interval", distance_m: 600, target: { zone: "Z1" } }]),
      segments: [{ role: "warmup", text: "600Z1", mode: "nado" }],
      offered,
      metersM: 600,
      poolLengthM: 25,
    });
    expect(res.checks.find((c) => c.id === "drills_del_repertorio")!.ok).toBe(false);
  });
});

describe("zonesAboveTechniqueCap", () => {
  it("no encuentra nada en Z1-Z2", () => {
    expect(
      zonesAboveTechniqueCap({
        version: 1,
        steps: [
          { type: "interval", distance_m: 100, target: { zone: "Z1" } },
          { type: "interval", distance_m: 100, target: { zone: "Z2" } },
        ],
      }),
    ).toEqual([]);
  });

  it("encuentra las zonas altas también dentro de repeticiones anidadas", () => {
    expect(
      zonesAboveTechniqueCap({
        version: 1,
        steps: [
          {
            type: "repeat",
            reps: 4,
            children: [{ type: "interval", distance_m: 50, target: { zone: "Z5" } }],
          },
        ],
      }),
    ).toEqual(["Z5"]);
  });
});

/* -------------------------------------------------------------------------- */
/* 4. Citas del RAG                                                            */
/* -------------------------------------------------------------------------- */

describe("citas", () => {
  it("las citas del RAG llegan hasta la propuesta", async () => {
    const { fn } = generatorReturning(GOOD_OUTPUT);
    const res = await generateSwimTechniqueBlock(
      fakeSupabase,
      { carencia_text: "se le cae el codo en el agarre", meters_m: 600 },
      { generate: fn, search: searchOk },
    );

    expect(res.citations.length).toBeGreaterThan(0);
    expect(res.citations[0].documentTitle).toMatch(/Material Técnico/);
    expect(res.citations[0].quote.length).toBeGreaterThan(0);
  });

  it("el conocimiento de referencia entra en el prompt", async () => {
    const { fn, calls } = generatorReturning(GOOD_OUTPUT);
    await generateSwimTechniqueBlock(
      fakeSupabase,
      { carencia_text: "se le cae el codo en el agarre", meters_m: 600 },
      { generate: fn, search: searchOk },
    );
    expect(calls[0].prompt).toMatch(/CONOCIMIENTO TÉCNICO DE REFERENCIA/);
  });

  it("si el RAG no devuelve nada, se AVISA en vez de fingir respaldo", async () => {
    const { fn } = generatorReturning(GOOD_OUTPUT);
    const res = await generateSwimTechniqueBlock(
      fakeSupabase,
      { carencia_text: "se le cae el codo en el agarre", meters_m: 600 },
      { generate: fn, search: async () => [] },
    );
    expect(res.citations).toEqual([]);
    expect(res.warnings.join(" ")).toMatch(/sin citas|no va respaldado|No he encontrado/i);
  });

  it("si el RAG falla, el bloque sale igual y se dice", async () => {
    const { fn } = generatorReturning(GOOD_OUTPUT);
    const res = await generateSwimTechniqueBlock(
      fakeSupabase,
      { carencia_text: "se le cae el codo en el agarre", meters_m: 600 },
      {
        generate: fn,
        search: async () => {
          throw new Error("pgvector caído");
        },
      },
    );
    expect(res.status).toBe("ok");
    // «Se dice», sí, pero en su idioma: el nombre de la pieza que se cayó
    // (pgvector) no le dice nada al entrenador y va al registro. Lo que él lee
    // es que no hay citas y que el bloque sale igual.
    const aviso = res.warnings.join(" ");
    expect(aviso).not.toMatch(/pgvector/);
    expect(aviso).toMatch(/El conocimiento de referencia no respondió/);
    expect(aviso).toMatch(/sin citas/);
  });
});

/* -------------------------------------------------------------------------- */
/* 5. Carencia no reconocida                                                   */
/* -------------------------------------------------------------------------- */

describe("carencia no reconocida", () => {
  it("no bloquea: hace un bloque transversal y lo dice", async () => {
    const { fn } = generatorReturning(GOOD_OUTPUT);
    const res = await generateSwimTechniqueBlock(
      fakeSupabase,
      { carencia_text: "algo raro que no entiendo", meters_m: 400 },
      { generate: fn, search: searchOk },
    );

    expect(res.status).toBe("ok");
    expect(res.carencia_code).toBeNull();
    expect(res.warnings.join(" ")).toMatch(/No he sabido identificar la carencia/);
  });
});

/* -------------------------------------------------------------------------- */
/* 6. Piezas del prompt                                                        */
/* -------------------------------------------------------------------------- */

describe("drillMenuMd", () => {
  it("pinta nombre, id, foco, cues y material de cada ejercicio", () => {
    const md = drillMenuMd([SWIM_DRILL_REPERTOIRE[0]]);
    expect(md).toContain(SWIM_DRILL_REPERTOIRE[0].name);
    expect(md).toContain(`drill_id: "${SWIM_DRILL_REPERTOIRE[0].id}"`);
    expect(md).toMatch(/- foco:/);
    expect(md).toMatch(/- cues:/);
    expect(md).toMatch(/- material:/);
  });
});

describe("buildTechniquePrompt", () => {
  const base = {
    carenciaText: "se le cae el codo en el agarre",
    carencia: "agarre_codo_caido" as const,
    drills: [drillById("sculling_frontal")!],
    metersM: 500,
    poolLen: 25,
    levelN: 6,
    ragSection: "",
    previousViolations: [],
  };

  it("mete la carencia LITERAL del coach", () => {
    expect(buildTechniquePrompt(base)).toContain("se le cae el codo en el agarre");
  });

  it("sitúa el bloque cuando se sabe dónde encaja", () => {
    const p = buildTechniquePrompt({ ...base, sessionMainZone: "Z4", sessionVolumeM: 3000 });
    expect(p).toMatch(/serie principal es de Z4/);
    expect(p).toMatch(/NO debe fatigar/);
  });

  it("no inventa diagnóstico cuando la carencia no se reconoció", () => {
    const p = buildTechniquePrompt({ ...base, carencia: null });
    expect(p).toMatch(/no te inventes un diagnóstico/i);
  });
});

/* -------------------------------------------------------------------------- */
/* 7. La técnica GUARDADA del atleta o del grupo (17-oct-2026)                 */
/* -------------------------------------------------------------------------- */

describe("carencias guardadas", () => {
  const GUARDADA = { carencias: ["patada" as const, "respiracion" as const], nota: "respira solo a la derecha" };

  it("si pide técnica SIN decir cuál, usa las guardadas y lo avisa", async () => {
    const { fn, calls } = generatorReturning(GOOD_OUTPUT);
    const res = await generateSwimTechniqueBlock(
      fakeSupabase,
      { carencia_text: "técnica", meters_m: 600, tecnica_guardada: GUARDADA, tecnica_de: "el grupo Máster" },
      { generate: fn, search: searchOk },
    );
    // En el orden del repertorio, no en el que se guardaron.
    expect(res.carencias_detected).toEqual(["respiracion", "patada"]);
    expect(res.carencia_code).toBe("respiracion");
    expect(res.warnings.join(" ")).toMatch(/uso lo guardado de el grupo Máster/);
    expect(res.warnings.join(" ")).not.toMatch(/No he sabido identificar/);
    expect(calls[0].prompt).toContain("respira solo a la derecha");
  });

  it("lo que dice el coach manda sobre lo guardado", async () => {
    const { fn } = generatorReturning(GOOD_OUTPUT);
    const res = await generateSwimTechniqueBlock(
      fakeSupabase,
      { carencia_text: "se le cae el codo en el agarre", meters_m: 600, tecnica_guardada: GUARDADA },
      { generate: fn, search: searchOk },
    );
    expect(res.carencia_code).toBe("agarre_codo_caido");
    expect(res.carencias_detected).not.toContain("patada");
  });

  it("sin guardadas, el bloque transversal de siempre", async () => {
    const { fn } = generatorReturning(GOOD_OUTPUT);
    const res = await generateSwimTechniqueBlock(
      fakeSupabase,
      { carencia_text: "técnica", meters_m: 600, tecnica_guardada: null },
      { generate: fn, search: searchOk },
    );
    expect(res.carencia_code).toBeNull();
    expect(res.warnings.join(" ")).toMatch(/No he sabido identificar/);
  });
});
