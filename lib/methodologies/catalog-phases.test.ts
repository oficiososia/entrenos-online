/**
 * La pantalla `/metodologias` estaba desacoplada del motor: cruzaba
 * `methodology_phase_guidance.phase_code` (fases reales, en español) contra
 * `methodology_zone_templates.phase_code` (las 4 del motor, en inglés) a pelo.
 * Solo casaba 'base'; Específico, Pico y Descarga salían SIN distribución de
 * zonas, y encima aparecían tarjetas legacy "Build/Peak/Race" que el motor ya
 * no lee.
 *
 * Estos tests fijan el contrato: mismo conjunto de fases que inyecta
 * `buildMethodologyPromptSection`, y la traducción de plantilla la hace
 * `toMethodologyPhaseCode` (la misma que el sembrado real).
 */

import { describe, it, expect } from "vitest";

import {
  selectAndSortCatalogPhases,
  annotateSharedZoneTemplates,
  REAL_PHASE_ORDER,
} from "@/lib/methodologies/catalog-phases";
import { toMethodologyPhaseCode } from "@/lib/methodologies/phase-mapping";

const phase = (phase_code: string) => ({
  phase_code,
  zone_template_phase: toMethodologyPhaseCode(phase_code),
  zone_shared_with: [] as string[],
});

/** Como está la BD tras la migración 20260620200000: reales + legacy vivas. */
const REAL_PLUS_LEGACY = [
  ...REAL_PHASE_ORDER.map(phase),
  phase("build"),
  phase("peak"),
  phase("race"),
];

describe("selectAndSortCatalogPhases — qué fases ve el coach", () => {
  it("con fases reales presentes → SOLO las 6 reales, en orden cronológico", () => {
    const out = selectAndSortCatalogPhases(REAL_PLUS_LEGACY);
    expect(out.map((p) => p.phase_code)).toEqual([...REAL_PHASE_ORDER]);
  });

  it("descarta las legacy aunque lleguen primero en la query", () => {
    const out = selectAndSortCatalogPhases([
      phase("race"),
      phase("build"),
      phase("pico"),
      phase("base"),
    ]);
    expect(out.map((p) => p.phase_code)).toEqual(["base", "pico"]);
  });

  it("BD sin migrar (solo legacy) → enseña base + legacy en su orden", () => {
    const out = selectAndSortCatalogPhases([
      phase("race"),
      phase("base"),
      phase("peak"),
      phase("build"),
    ]);
    expect(out.map((p) => p.phase_code)).toEqual(["base", "build", "peak", "race"]);
  });

  it("fase desconocida → no se cuela en la pantalla", () => {
    const out = selectAndSortCatalogPhases([phase("base"), phase("inventada")]);
    expect(out.map((p) => p.phase_code)).toEqual(["base"]);
  });

  it("sin fases → lista vacía", () => {
    expect(selectAndSortCatalogPhases([])).toEqual([]);
  });
});

describe("toMethodologyPhaseCode — el puente que faltaba", () => {
  it("cada fase real apunta a una plantilla del motor que SÍ existe", () => {
    const valid = new Set(["base", "build", "peak", "race"]);
    for (const code of REAL_PHASE_ORDER) {
      expect(valid.has(toMethodologyPhaseCode(code))).toBe(true);
    }
  });

  it("específico/pico/descarga NO son su propia plantilla (por eso salían vacías)", () => {
    expect(toMethodologyPhaseCode("especifico")).toBe("build");
    expect(toMethodologyPhaseCode("pico")).toBe("peak");
    expect(toMethodologyPhaseCode("descarga")).toBe("race");
  });
});

describe("annotateSharedZoneTemplates — avisar de lo que se pisa al editar", () => {
  const annotated = annotateSharedZoneTemplates(
    selectAndSortCatalogPhases(REAL_PLUS_LEGACY),
  );
  const byCode = new Map(annotated.map((p) => [p.phase_code, p]));

  it("transición y mantenimiento comparten la plantilla de base", () => {
    expect(byCode.get("base")!.zone_shared_with.sort()).toEqual([
      "mantenimiento",
      "transicion",
    ]);
    expect(byCode.get("transicion")!.zone_shared_with.sort()).toEqual([
      "base",
      "mantenimiento",
    ]);
  });

  it("las fases con plantilla propia no avisan de nada", () => {
    expect(byCode.get("especifico")!.zone_shared_with).toEqual([]);
    expect(byCode.get("pico")!.zone_shared_with).toEqual([]);
    expect(byCode.get("descarga")!.zone_shared_with).toEqual([]);
  });

  it("nunca se lista a sí misma", () => {
    for (const p of annotated) {
      expect(p.zone_shared_with).not.toContain(p.phase_code);
    }
  });
});
