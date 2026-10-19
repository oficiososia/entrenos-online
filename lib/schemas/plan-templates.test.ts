/**
 * Tests de los schemas zod de plantillas (plan-templates.ts): topes duros
 * (nombre 1-80, semanas 1-26, ≤12 bloques), normalizaciones ("" → null,
 * sentinela "__none__") y el espejo del UNIQUE de la semana tipo.
 */

import { describe, expect, it } from "vitest";

import {
  MAX_TEMPLATE_BLOCKS,
  MAX_TEMPLATE_BLOCK_WEEKS,
  TEMPLATE_NAME_MAX,
} from "@/lib/periodization/plan-templates";

import {
  planTemplateCreateSchema,
  planTemplateUpdateSchema,
  templateBlocksReplaceSchema,
  templateWeekPatternListSchema,
} from "./plan-templates";

const BLOCK = { phase_code: "base", weeks: 4 } as const;

describe("planTemplateCreateSchema", () => {
  it("acepta el alta mínima (nombre + 1 bloque) y normaliza opcionales a null/[]", () => {
    const res = planTemplateCreateSchema.safeParse({ name: "IM base", blocks: [BLOCK] });
    expect(res.success).toBe(true);
    if (!res.success) return;
    expect(res.data.notes ?? null).toBeNull();
    expect(res.data.methodology_id).toBeNull();
    expect(res.data.target_event_type).toBeNull();
    expect(res.data.week_pattern).toEqual([]);
    expect(res.data.blocks[0]).toMatchObject({
      phase_code: "base",
      weeks: 4,
      loading_pattern: null,
      coach_block_mode: null,
      coach_block_objective: null,
      coach_limiter_discipline: null,
    });
  });

  it("nombre: obligatorio, con trim, tope 80", () => {
    expect(planTemplateCreateSchema.safeParse({ name: "   ", blocks: [BLOCK] }).success).toBe(false);
    expect(
      planTemplateCreateSchema.safeParse({
        name: "N".repeat(TEMPLATE_NAME_MAX + 1),
        blocks: [BLOCK],
      }).success,
    ).toBe(false);
    const ok = planTemplateCreateSchema.safeParse({
      name: `  ${"N".repeat(TEMPLATE_NAME_MAX)}  `,
      blocks: [BLOCK],
    });
    expect(ok.success).toBe(true);
    if (ok.success) expect(ok.data.name).toHaveLength(TEMPLATE_NAME_MAX);
  });

  it("semanas por bloque: entero 1-26", () => {
    for (const weeks of [0, -1, 1.5, MAX_TEMPLATE_BLOCK_WEEKS + 1]) {
      expect(
        planTemplateCreateSchema.safeParse({ name: "X", blocks: [{ ...BLOCK, weeks }] }).success,
      ).toBe(false);
    }
    expect(
      planTemplateCreateSchema.safeParse({
        name: "X",
        blocks: [{ ...BLOCK, weeks: MAX_TEMPLATE_BLOCK_WEEKS }],
      }).success,
    ).toBe(true);
  });

  it("bloques: al menos 1 y como máximo 12", () => {
    expect(planTemplateCreateSchema.safeParse({ name: "X", blocks: [] }).success).toBe(false);
    const tooMany = Array.from({ length: MAX_TEMPLATE_BLOCKS + 1 }, () => BLOCK);
    expect(planTemplateCreateSchema.safeParse({ name: "X", blocks: tooMany }).success).toBe(false);
  });

  it("fase fuera de dominio y modo/patrón/limitador inválidos se rechazan (no se degradan aquí)", () => {
    expect(
      planTemplateCreateSchema.safeParse({
        name: "X",
        blocks: [{ phase_code: "vo2max", weeks: 2 }],
      }).success,
    ).toBe(false);
    expect(
      planTemplateCreateSchema.safeParse({
        name: "X",
        blocks: [{ ...BLOCK, loading_pattern: "9+1" }],
      }).success,
    ).toBe(false);
  });

  it("objetivo de bloque: '' → null y tope 500", () => {
    const blank = planTemplateCreateSchema.safeParse({
      name: "X",
      blocks: [{ ...BLOCK, coach_block_objective: "" }],
    });
    expect(blank.success && blank.data.blocks[0]!.coach_block_objective).toBeNull();
    expect(
      planTemplateCreateSchema.safeParse({
        name: "X",
        blocks: [{ ...BLOCK, coach_block_objective: "x".repeat(501) }],
      }).success,
    ).toBe(false);
  });

  it("target_event_type: vocabulario GoalDistance ('ironman' sí, legado 'iron' no, '' → null)", () => {
    const ok = planTemplateCreateSchema.safeParse({
      name: "X",
      blocks: [BLOCK],
      target_event_type: "ironman",
    });
    expect(ok.success && ok.data.target_event_type).toBe("ironman");
    expect(
      planTemplateCreateSchema.safeParse({ name: "X", blocks: [BLOCK], target_event_type: "iron" })
        .success,
    ).toBe(false);
    const empty = planTemplateCreateSchema.safeParse({
      name: "X",
      blocks: [BLOCK],
      target_event_type: "",
    });
    expect(empty.success && empty.data.target_event_type).toBeNull();
  });
});

describe("templateWeekPatternListSchema", () => {
  it("la LARGA admite hasta 2 días por disciplina: dos se aceptan, tres o el mismo día repetido se rechazan", () => {
    expect(
      templateWeekPatternListSchema.safeParse([
        { discipline_id: 2, slot_kind: "larga", day_of_week: 7 },
        { discipline_id: 2, slot_kind: "larga", day_of_week: 3 },
      ]).success,
    ).toBe(true);
    expect(
      templateWeekPatternListSchema.safeParse([
        { discipline_id: 2, slot_kind: "larga", day_of_week: 7 },
        { discipline_id: 2, slot_kind: "larga", day_of_week: 3 },
        { discipline_id: 2, slot_kind: "larga", day_of_week: 5 },
      ]).success,
    ).toBe(false);
    expect(
      templateWeekPatternListSchema.safeParse([
        { discipline_id: 2, slot_kind: "larga", day_of_week: 7 },
        { discipline_id: 2, slot_kind: "larga", day_of_week: 7 },
      ]).success,
    ).toBe(false);
  });

  it("MULTI-CALIDAD: hasta 3 días de calidad por disciplina se aceptan; el 4º se rechaza", () => {
    const tres = templateWeekPatternListSchema.safeParse([
      { discipline_id: 3, slot_kind: "calidad", day_of_week: 2 },
      { discipline_id: 3, slot_kind: "calidad", day_of_week: 4 },
      { discipline_id: 3, slot_kind: "calidad", day_of_week: 6 },
    ]);
    expect(tres.success).toBe(true);

    const cuatro = templateWeekPatternListSchema.safeParse([
      { discipline_id: 3, slot_kind: "calidad", day_of_week: 1 },
      { discipline_id: 3, slot_kind: "calidad", day_of_week: 3 },
      { discipline_id: 3, slot_kind: "calidad", day_of_week: 5 },
      { discipline_id: 3, slot_kind: "calidad", day_of_week: 7 },
    ]);
    expect(cuatro.success).toBe(false);
  });

  it("multi-calidad: la MISMA disciplina no puede repetir el MISMO día de calidad", () => {
    const res = templateWeekPatternListSchema.safeParse([
      { discipline_id: 3, slot_kind: "calidad", day_of_week: 2 },
      { discipline_id: 3, slot_kind: "calidad", day_of_week: 2 },
    ]);
    expect(res.success).toBe(false);
  });

  it("valida slot y día (1-7)", () => {
    expect(
      templateWeekPatternListSchema.safeParse([
        { discipline_id: 2, slot_kind: "largo", day_of_week: 1 },
      ]).success,
    ).toBe(false);
    expect(
      templateWeekPatternListSchema.safeParse([
        { discipline_id: 2, slot_kind: "calidad", day_of_week: 8 },
      ]).success,
    ).toBe(false);
    expect(
      templateWeekPatternListSchema.safeParse([
        { discipline_id: 2, slot_kind: "calidad", day_of_week: 2 },
        { discipline_id: 2, slot_kind: "calidad", day_of_week: 4 },
        { discipline_id: 2, slot_kind: "larga", day_of_week: 7 },
      ]).success,
    ).toBe(true);
  });
});

describe("planTemplateUpdateSchema", () => {
  it("normaliza los sentinelas del combobox de metodología ('' y '__none__' → null)", () => {
    for (const sentinel of ["", "__none__"]) {
      const res = planTemplateUpdateSchema.safeParse({ name: "X", methodology_id: sentinel });
      expect(res.success).toBe(true);
      if (res.success) expect(res.data.methodology_id).toBeNull();
    }
  });
});

describe("templateBlocksReplaceSchema", () => {
  it("exige template_id uuid y la misma lista de bloques válida", () => {
    expect(
      templateBlocksReplaceSchema.safeParse({ template_id: "no-uuid", blocks: [BLOCK] }).success,
    ).toBe(false);
    expect(
      templateBlocksReplaceSchema.safeParse({
        template_id: "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
        blocks: [BLOCK],
      }).success,
    ).toBe(true);
  });
});
