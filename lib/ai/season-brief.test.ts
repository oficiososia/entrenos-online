/**
 * Tests del mapeo PURO relato → campos de "Cuéntame la temporada"
 * (lib/ai/season-brief.ts): saneo de la salida del LLM contra los bloques
 * reales, diff actual → propuesto, honestidad (actos != bloques, conceptos sin
 * campo propio), preservación de notas y construcción del payload de aceptar.
 * Sin LLM: la salida del modelo es una fixture.
 *
 * El caso central es el EJEMPLO LITERAL del coach: "primer mesociclo base de
 * carrera y bici; en el siguiente elevar el umbral de ambos; terminar con un
 * bloque final de transiciones para llegar a la prueba".
 */

import { describe, expect, it } from "vitest";

import {
  OBJECTIVE_TEXT_MAX_LENGTH,
  acceptedBlocksToIntentInputs,
  buildSeasonBriefSystemPrompt,
  buildSeasonBriefUserPrompt,
  describeDisciplineChanges,
  sanitizeSeasonBriefOutput,
  type SeasonBriefBlockContext,
  type SeasonBriefLlmOutput,
  type SeasonBriefPlanContext,
} from "./season-brief";
import type { BlockDisciplineIntent } from "@/lib/periodization/discipline-intent";

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                    */
/* -------------------------------------------------------------------------- */

const MESO_1 = "11111111-1111-4111-8111-111111111111";
const MESO_2 = "22222222-2222-4222-8222-222222222222";
const MESO_3 = "33333333-3333-4333-8333-333333333333";
const MESO_4 = "44444444-4444-4444-8444-444444444444";

function block(
  overrides: Partial<SeasonBriefBlockContext> & Pick<SeasonBriefBlockContext, "mesocycleId" | "blockIndex">,
): SeasonBriefBlockContext {
  return {
    phaseName: "Base",
    startDate: "2026-08-10",
    endDate: "2026-09-06",
    weeks: 4,
    currentMode: null,
    currentLimiter: null,
    currentObjective: null,
    currentDisciplines: [],
    ...overrides,
  };
}

function ctxWith(blocks: SeasonBriefBlockContext[]): SeasonBriefPlanContext {
  return {
    planName: "Ironman Vitoria 2027",
    planStartDate: "2026-08-10",
    planEndDate: "2026-12-20",
    methodologyName: "Cejuela",
    eventName: "Ironman Vitoria",
    eventDate: "2026-12-20",
    eventDistance: "ironman",
    blocks,
  };
}

function emptyLlm(overrides: Partial<SeasonBriefLlmOutput> = {}): SeasonBriefLlmOutput {
  return {
    acts: null,
    blocks: [],
    concept_mapping: null,
    unmapped: null,
    mapping_note: null,
    summary: "Resumen.",
    ...overrides,
  };
}

const intent = (
  code: BlockDisciplineIntent["disciplineCode"],
  emphasis = 0,
  band: BlockDisciplineIntent["qualityBand"] = null,
  text: string | null = null,
): BlockDisciplineIntent => ({
  disciplineCode: code,
  intentText: text,
  qualityEmphasis: emphasis,
  qualityBand: band,
});

/* -------------------------------------------------------------------------- */
/* El ejemplo del coach, de cabo a rabo                                        */
/* -------------------------------------------------------------------------- */

describe("sanitizeSeasonBriefOutput — el relato del coach (3 actos, 3 bloques)", () => {
  const ctx = ctxWith([
    block({ mesocycleId: MESO_1, blockIndex: 1, phaseName: "Base" }),
    block({
      mesocycleId: MESO_2,
      blockIndex: 2,
      phaseName: "Específico",
      startDate: "2026-09-07",
      endDate: "2026-10-25",
      weeks: 7,
      // El coach ya tenía natación y bici activas, con NOTA en bici: la
      // propuesta debe preservar la nota aunque reemplace el conjunto.
      currentDisciplines: [
        intent("natacion"),
        intent("ciclismo", 0, null, "Rodillo entre semana, carretera el finde."),
      ],
    }),
    block({
      mesocycleId: MESO_3,
      blockIndex: 3,
      phaseName: "Descarga",
      startDate: "2026-10-26",
      endDate: "2026-12-20",
      weeks: 8,
    }),
  ]);

  // Lo que un LLM bien dirigido devuelve para el relato del coach: "primer
  // mesociclo base de carrera y bici; en el siguiente elevar el umbral de
  // ambos; terminar con un bloque final de transiciones para llegar a la
  // prueba".
  const llm = emptyLlm({
    acts: 3,
    blocks: [
      {
        block_index: 1,
        mode: "base",
        limiter_discipline: null,
        objective_text: "Construir base aeróbica de carrera y bici",
        disciplines: [
          { code: "carrera", quality_emphasis: 0, quality_band: null },
          { code: "ciclismo", quality_emphasis: 0, quality_band: null },
        ],
      },
      {
        block_index: 2,
        mode: "calidad",
        limiter_discipline: null,
        objective_text: null,
        disciplines: [
          { code: "carrera", quality_emphasis: 0, quality_band: "mid" },
          { code: "ciclismo", quality_emphasis: 0, quality_band: "mid" },
        ],
      },
      {
        block_index: 3,
        mode: "afinamiento",
        limiter_discipline: null,
        objective_text:
          "Transiciones bici-carrera y puesta a punto para llegar fino a la prueba",
        disciplines: null,
      },
    ],
    concept_mapping: ["transiciones -> frase del bloque 3 (no hay campo propio)"],
    unmapped: [],
    summary: "Base de carrera y bici, luego umbral de ambos, y afinamiento final con transiciones.",
  });

  const proposal = sanitizeSeasonBriefOutput(llm, ctx);

  it('acto 1 — "base de carrera y bici": modo base + esas dos disciplinas', () => {
    const b1 = proposal.blocks[0];
    expect(b1.mesocycleId).toBe(MESO_1);
    expect(b1.mode).toEqual({ current: null, proposed: "base", changed: true });
    // Orden estable por INTENT_DISCIPLINES: ciclismo antes que carrera.
    expect(b1.disciplines.proposed.map((d) => d.disciplineCode)).toEqual(["ciclismo", "carrera"]);
    expect(b1.disciplines.changed).toBe(true);
    expect(b1.objectiveText.proposed).toBe("Construir base aeróbica de carrera y bici");
    expect(b1.hasChanges).toBe(true);
  });

  it('acto 2 — "elevar el umbral de ambos": modo calidad + banda mid (umbral) en carrera y bici', () => {
    const b2 = proposal.blocks[1];
    expect(b2.mode.proposed).toBe("calidad");
    const byCode = new Map(b2.disciplines.proposed.map((d) => [d.disciplineCode, d]));
    expect(byCode.get("carrera")?.qualityBand).toBe("mid");
    expect(byCode.get("ciclismo")?.qualityBand).toBe("mid");
    // La natación (no mencionada en el relato) deja de participar: reemplazo.
    expect(byCode.has("natacion")).toBe(false);
  });

  it("preserva la NOTA por disciplina existente al reemplazar el conjunto (la IA no propone notas)", () => {
    const b2 = proposal.blocks[1];
    const bici = b2.disciplines.proposed.find((d) => d.disciplineCode === "ciclismo");
    expect(bici?.intentText).toBe("Rodillo entre semana, carretera el finde.");
  });

  it('acto 3 — "transiciones para llegar a la prueba": modo afinamiento + la intención en la FRASE (sin campo propio)', () => {
    const b3 = proposal.blocks[2];
    expect(b3.mode.proposed).toBe("afinamiento");
    expect(b3.objectiveText.proposed).toContain("Transiciones");
    // disciplines null = no tocar: se conserva el conjunto actual (vacío).
    expect(b3.disciplines.changed).toBe(false);
    expect(proposal.conceptMapping).toEqual([
      "transiciones -> frase del bloque 3 (no hay campo propio)",
    ]);
  });

  it("3 actos sobre 3 bloques: SIN aviso de desajuste", () => {
    expect(proposal.notes).toEqual([]);
    expect(proposal.unmapped).toEqual([]);
  });

  it("acceptedBlocksToIntentInputs construye el payload de saveBlockIntents con lo aceptado", () => {
    const payload = acceptedBlocksToIntentInputs(
      proposal.blocks,
      new Set([MESO_1, MESO_2, MESO_3]),
    );
    expect(payload.map((p) => p.mesocycleId)).toEqual([MESO_1, MESO_2, MESO_3]);
    expect(payload[0].mode).toBe("base");
    expect(payload[1].disciplines.map((d) => d.disciplineCode)).toEqual(["ciclismo", "carrera"]);
    // Aceptar SOLO el bloque 1 deja fuera el resto.
    const solo1 = acceptedBlocksToIntentInputs(proposal.blocks, new Set([MESO_1]));
    expect(solo1.map((p) => p.mesocycleId)).toEqual([MESO_1]);
  });
});

/* -------------------------------------------------------------------------- */
/* Honestidad: actos != bloques                                                */
/* -------------------------------------------------------------------------- */

describe("sanitizeSeasonBriefOutput — desajuste actos/bloques", () => {
  it("relato de 3 actos sobre plan de 4 bloques: aviso legible con la nota de mapeo de la IA", () => {
    const ctx = ctxWith([
      block({ mesocycleId: MESO_1, blockIndex: 1 }),
      block({ mesocycleId: MESO_2, blockIndex: 2 }),
      block({ mesocycleId: MESO_3, blockIndex: 3 }),
      block({ mesocycleId: MESO_4, blockIndex: 4 }),
    ]);
    const proposal = sanitizeSeasonBriefOutput(
      emptyLlm({
        acts: 3,
        mapping_note: "He repartido el segundo acto entre los bloques 2 y 3.",
      }),
      ctx,
    );
    expect(proposal.notes).toHaveLength(1);
    expect(proposal.notes[0]).toContain("3 actos");
    expect(proposal.notes[0]).toContain("4 bloques");
    expect(proposal.notes[0]).toContain("He repartido el segundo acto");
  });

  it("sin nota de la IA, el aviso cae a la coletilla genérica", () => {
    const ctx = ctxWith([
      block({ mesocycleId: MESO_1, blockIndex: 1 }),
      block({ mesocycleId: MESO_2, blockIndex: 2 }),
    ]);
    const proposal = sanitizeSeasonBriefOutput(emptyLlm({ acts: 5 }), ctx);
    expect(proposal.notes[0]).toContain("5 actos");
    expect(proposal.notes[0]).toContain("2 bloques");
    expect(proposal.notes[0]).toContain("Revisa el mapeo");
  });
});

/* -------------------------------------------------------------------------- */
/* Saneo: nunca confiar en el LLM                                              */
/* -------------------------------------------------------------------------- */

describe("sanitizeSeasonBriefOutput — saneo defensivo", () => {
  const baseCtx = () =>
    ctxWith([
      block({
        mesocycleId: MESO_1,
        blockIndex: 1,
        currentMode: "base",
        currentDisciplines: [intent("natacion", 1, "mid", "nota que no debe perderse")],
      }),
    ]);

  it("descarta índices de bloque inexistentes y lo avisa", () => {
    const proposal = sanitizeSeasonBriefOutput(
      emptyLlm({
        blocks: [
          { block_index: 99, mode: "calidad", limiter_discipline: null, objective_text: null, disciplines: null },
        ],
      }),
      baseCtx(),
    );
    expect(proposal.blocks[0].mode.changed).toBe(false);
    expect(proposal.notes.some((n) => n.includes("99"))).toBe(true);
  });

  it("modo/limitador inválidos = no tocar (se conserva lo actual)", () => {
    const proposal = sanitizeSeasonBriefOutput(
      emptyLlm({
        blocks: [
          {
            block_index: 1,
            mode: "tempo",
            limiter_discipline: "gimnasio",
            objective_text: null,
            disciplines: null,
          },
        ],
      }),
      baseCtx(),
    );
    const b = proposal.blocks[0];
    expect(b.mode).toEqual({ current: "base", proposed: "base", changed: false });
    expect(b.limiterDiscipline.changed).toBe(false);
    expect(b.hasChanges).toBe(false);
  });

  it("disciplinas: códigos inválidos fuera, duplicados deduplicados, énfasis recortado, banda de gimnasio a null", () => {
    const proposal = sanitizeSeasonBriefOutput(
      emptyLlm({
        blocks: [
          {
            block_index: 1,
            mode: null,
            limiter_discipline: null,
            objective_text: null,
            disciplines: [
              { code: "remo", quality_emphasis: 0, quality_band: null },
              { code: "carrera", quality_emphasis: 7, quality_band: "ultra" },
              { code: "carrera", quality_emphasis: -1, quality_band: "high" },
              { code: "gimnasio", quality_emphasis: -9, quality_band: "high" },
            ],
          },
        ],
      }),
      baseCtx(),
    );
    const rows = proposal.blocks[0].disciplines.proposed;
    expect(rows.map((d) => d.disciplineCode)).toEqual(["carrera", "gimnasio"]);
    const carrera = rows.find((d) => d.disciplineCode === "carrera")!;
    expect(carrera.qualityEmphasis).toBe(2); // 7 recortado al tope
    expect(carrera.qualityBand).toBeNull(); // "ultra" no es una banda válida
    const fuerza = rows.find((d) => d.disciplineCode === "gimnasio")!;
    expect(fuerza.qualityEmphasis).toBe(-2);
    expect(fuerza.qualityBand).toBeNull(); // la fuerza no vive en zonas
  });

  it("disciplines [] o sin ninguna fila válida = no tocar (jamás borra el conjunto actual)", () => {
    const vacio = sanitizeSeasonBriefOutput(
      emptyLlm({
        blocks: [
          { block_index: 1, mode: null, limiter_discipline: null, objective_text: null, disciplines: [] },
        ],
      }),
      baseCtx(),
    );
    expect(vacio.blocks[0].disciplines.changed).toBe(false);
    expect(vacio.blocks[0].disciplines.proposed.map((d) => d.disciplineCode)).toEqual(["natacion"]);

    const soloInvalidas = sanitizeSeasonBriefOutput(
      emptyLlm({
        blocks: [
          {
            block_index: 1,
            mode: null,
            limiter_discipline: null,
            objective_text: null,
            disciplines: [{ code: "remo", quality_emphasis: 0, quality_band: null }],
          },
        ],
      }),
      baseCtx(),
    );
    expect(soloInvalidas.blocks[0].disciplines.changed).toBe(false);
  });

  it("frase: se normaliza (vacío = no tocar) y se recorta al CHECK de 500", () => {
    const larga = "x".repeat(OBJECTIVE_TEXT_MAX_LENGTH + 100);
    const proposal = sanitizeSeasonBriefOutput(
      emptyLlm({
        blocks: [
          { block_index: 1, mode: null, limiter_discipline: null, objective_text: larga, disciplines: null },
        ],
      }),
      baseCtx(),
    );
    expect(proposal.blocks[0].objectiveText.proposed).toHaveLength(OBJECTIVE_TEXT_MAX_LENGTH);

    const vacia = sanitizeSeasonBriefOutput(
      emptyLlm({
        blocks: [
          { block_index: 1, mode: null, limiter_discipline: null, objective_text: "   ", disciplines: null },
        ],
      }),
      baseCtx(),
    );
    expect(vacia.blocks[0].objectiveText.changed).toBe(false);
  });

  it("propuesta idéntica a lo actual: hasChanges=false y no entra al payload de aceptar", () => {
    const proposal = sanitizeSeasonBriefOutput(
      emptyLlm({
        blocks: [
          {
            block_index: 1,
            mode: "base", // igual que el actual
            limiter_discipline: null,
            objective_text: null,
            disciplines: [{ code: "natacion", quality_emphasis: 1, quality_band: "mid" }],
          },
        ],
      }),
      baseCtx(),
    );
    expect(proposal.blocks[0].hasChanges).toBe(false);
    expect(acceptedBlocksToIntentInputs(proposal.blocks, new Set([MESO_1]))).toEqual([]);
  });
});

/* -------------------------------------------------------------------------- */
/* Descripción legible del cambio de disciplinas                               */
/* -------------------------------------------------------------------------- */

describe("describeDisciplineChanges", () => {
  it("altas, bajas y cambios de énfasis/banda, en lenguaje del coach", () => {
    const current = [intent("natacion", 0, null), intent("ciclismo", 0, null)];
    const proposed = [intent("ciclismo", 1, "mid"), intent("carrera", 0, null)];
    const lines = describeDisciplineChanges(current, proposed);
    expect(lines).toContain("Bici: énfasis = → + · tipo sin tipo → Umbral (Z3-Z4)");
    expect(lines).toContain("+ Carrera (énfasis = · sin tipo)");
    expect(lines).toContain("− Natación (deja de trabajar en este bloque)");
  });

  it("sin cambios devuelve []", () => {
    const rows = [intent("carrera", 0, null)];
    expect(describeDisciplineChanges(rows, rows)).toEqual([]);
  });
});

/* -------------------------------------------------------------------------- */
/* Prompts                                                                     */
/* -------------------------------------------------------------------------- */

describe("prompts de season-brief", () => {
  const ctx = ctxWith([
    block({ mesocycleId: MESO_1, blockIndex: 1, phaseName: "Base" }),
    block({
      mesocycleId: MESO_2,
      blockIndex: 2,
      phaseName: "Específico",
      currentMode: "calidad",
      currentDisciplines: [intent("carrera", 1, "mid")],
    }),
  ]);

  it("el system prompt lleva el vocabulario EXACTO de los campos y las reglas duras", () => {
    const system = buildSeasonBriefSystemPrompt(ctx);
    for (const token of [
      '"base" | "calidad" | "descarga" | "afinamiento"',
      '"natacion" | "ciclismo" | "carrera" | "gimnasio"',
      '"mid" (umbral, Z3-Z4)',
      '"high" (VO2 / series cortas, Z5+)',
      "block_index exacto (1..2)",
      "no crees, borres, dividas ni reordenes bloques",
      "elevar/subir el umbral",
      "transiciones",
    ]) {
      expect(system).toContain(token);
    }
  });

  it("el user prompt inyecta los bloques reales, el contexto del plan y el relato", () => {
    const prompt = buildSeasonBriefUserPrompt(ctx, "mi relato de temporada");
    expect(prompt).toContain('Fase "Base"');
    expect(prompt).toContain('Fase "Específico"');
    expect(prompt).toContain("modo actual: calidad");
    expect(prompt).toContain("Carrera (énfasis +, Umbral (Z3-Z4))");
    expect(prompt).toContain("Cejuela");
    expect(prompt).toContain("ironman");
    expect(prompt).toContain('"mi relato de temporada"');
    expect(prompt).toContain("BLOQUES EXISTENTES (2)");
  });
});
