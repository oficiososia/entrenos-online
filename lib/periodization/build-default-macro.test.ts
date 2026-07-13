import { describe, it, expect } from "vitest";

import { buildDefaultMacro, taperWeeksFor } from "./build-default-macro";

function weeksOf(spec: { start_date: string; end_date: string }): number {
  const ms = Date.parse(spec.end_date) - Date.parse(spec.start_date);
  return Math.round((ms + 86400000) / (7 * 86400000));
}

describe("taperWeeksFor (taper por tier, P1 it01)", () => {
  it("tier A larga = 2 semanas (3 con ventana ≥28s); corta = 1", () => {
    expect(taperWeeksFor("A", "ironman", 24)).toBe(2);
    expect(taperWeeksFor("A", "ironman", 28)).toBe(3);
    expect(taperWeeksFor("A", "sprint", 10)).toBe(1);
  });

  it("tier B = 1 semana; tier C = train-through (0)", () => {
    expect(taperWeeksFor("B", "ironman", 24)).toBe(1);
    expect(taperWeeksFor("C", "ironman", 24)).toBe(0);
  });

  it("garantiza ≥4 semanas de carga (recorta el taper si no cabe)", () => {
    expect(taperWeeksFor("A", "ironman", 5)).toBe(1); // 2 no cabe (5-2<4) → 1
    expect(taperWeeksFor("A", "ironman", 4)).toBe(0);
  });
});

describe("buildDefaultMacro", () => {
  it("IM 24s tier A: base amplia (≥2 mesos)→específicos→pico→DESCARGA(2s), suma 24", () => {
    const specs = buildDefaultMacro({ startMonday: "2026-02-02", weeks: 24, distance: "ironman" });
    const total = specs.reduce((a, s) => a + weeksOf(s), 0);
    expect(total).toBe(24);
    // Larga distancia → ≥2 mesos de base (P2 it03: base infra-dimensionada).
    expect(specs.filter((s) => s.phase_id === 1).length).toBeGreaterThanOrEqual(2);
    expect(specs[0]!.phase_id).toBe(1);
    // Final descarga (taper), con pico justo antes.
    expect(specs[specs.length - 1]!.phase_id).toBe(4);
    expect(weeksOf(specs[specs.length - 1]!)).toBe(2);
    expect(specs[specs.length - 2]!.phase_id).toBe(3);
    for (let i = 1; i < specs.length; i++) {
      expect(Date.parse(specs[i]!.start_date) - Date.parse(specs[i - 1]!.end_date)).toBe(86400000);
    }
  });

  it("la etiqueta loading_pattern es HONESTA: (n-1)+1 en carga, null en pico pre-taper y taper", () => {
    const specs = buildDefaultMacro({ startMonday: "2026-02-02", weeks: 24, distance: "ironman" });
    for (const s of specs) {
      if (s.phase_id === 4) {
        expect(s.loading_pattern).toBeNull(); // taper
      } else if (s.phase_id === 3) {
        // Pico pre-taper: cierra en IMPACTO (endsInImpact), sin REC → null (no
        // es un ciclo carga+descarga; el CHECK no admite "n+0").
        expect(s.loading_pattern).toBeNull();
      } else {
        expect(s.loading_pattern).toBe(`${weeksOf(s) - 1}+1`);
      }
    }
  });

  it("sprint 10s tier A: taper de 1 semana al final", () => {
    const specs = buildDefaultMacro({ startMonday: "2026-02-02", weeks: 10, distance: "sprint" });
    const last = specs[specs.length - 1]!;
    expect(last.phase_id).toBe(4);
    expect(weeksOf(last)).toBe(1);
    expect(specs.reduce((a, s) => a + weeksOf(s), 0)).toBe(10);
  });

  it("la base escala con la distancia: corta = 1 meso base, larga = 2 (P2 it03)", () => {
    const sprint = buildDefaultMacro({ startMonday: "2026-02-02", weeks: 12, distance: "sprint" });
    const im = buildDefaultMacro({ startMonday: "2026-02-02", weeks: 24, distance: "ironman" });
    expect(sprint.filter((s) => s.phase_id === 1).length).toBe(1);
    expect(im.filter((s) => s.phase_id === 1).length).toBe(2);
  });

  it("tier C: sin meso de descarga (se compite entrenando)", () => {
    const specs = buildDefaultMacro({ startMonday: "2026-02-02", weeks: 12, distance: "olympic", tier: "C" });
    expect(specs.some((s) => s.phase_id === 4)).toBe(false);
    expect(specs.reduce((a, s) => a + weeksOf(s), 0)).toBe(12);
  });

  it("ventana comprimida (IM 8s): taper presente y ≥4 semanas de carga", () => {
    const specs = buildDefaultMacro({ startMonday: "2026-02-02", weeks: 8, distance: "ironman" });
    const taper = specs[specs.length - 1]!;
    expect(taper.phase_id).toBe(4);
    expect(weeksOf(taper)).toBe(2);
    const load = specs.filter((s) => s.phase_id !== 4).reduce((a, s) => a + weeksOf(s), 0);
    expect(load).toBeGreaterThanOrEqual(4);
  });

  it("determinista: mismo input → mismo output", () => {
    const a = buildDefaultMacro({ startMonday: "2026-02-02", weeks: 16, distance: "70.3" });
    const b = buildDefaultMacro({ startMonday: "2026-02-02", weeks: 16, distance: "70.3" });
    expect(a).toEqual(b);
  });
});
