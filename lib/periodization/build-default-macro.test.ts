import { describe, it, expect } from "vitest";

import {
  buildDefaultMacro,
  taperWeeksFor,
} from "./build-default-macro";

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

describe("buildDefaultMacro — ciclo de recuperación del atleta (troceado compatible)", () => {
  it("con recoveryCycleWeeks null/ausente ⇒ IDÉNTICO al troceado de hoy, bit a bit", () => {
    for (const [weeks, distance, tier] of [
      [24, "ironman", "A"],
      [16, "70.3", "A"],
      [10, "sprint", "A"],
      [12, "olympic", "C"],
      [39, "ironman", "A"],
    ] as const) {
      const sinCampo = buildDefaultMacro({ startMonday: "2026-02-02", weeks, distance, tier });
      const conNull = buildDefaultMacro({
        startMonday: "2026-02-02", weeks, distance, tier, recoveryCycleWeeks: null,
      });
      expect(conNull, `${distance} ${weeks}s`).toEqual(sinCampo);
    }
  });

  it("N=2 (ciclo 3): el troceado pasa a bloques de ~3 semanas, donde el ciclo cabe entero", () => {
    // IM 17 semanas tier A → taper 2 → 15 de carga. Hoy: 4 mesos [4,4,4,3].
    // Con descarga cada 2: 5 mesos de 3 — cada bloque es un ciclo 2+1 EXACTO.
    const specs = buildDefaultMacro({
      startMonday: "2026-02-02", weeks: 17, distance: "ironman", recoveryCycleWeeks: 2,
    });
    const carga = specs.filter((s) => s.phase_id !== 4);
    expect(carga.map((s) => weeksOf(s))).toEqual([3, 3, 3, 3, 3]);
    expect(specs.reduce((a, s) => a + weeksOf(s), 0)).toBe(17);
  });

  it("N=3 (ciclo 4): idéntico al troceado de hoy — el 4 de siempre YA es su ciclo", () => {
    const conCiclo = buildDefaultMacro({
      startMonday: "2026-02-02", weeks: 24, distance: "ironman", recoveryCycleWeeks: 3,
    });
    const sinCiclo = buildDefaultMacro({ startMonday: "2026-02-02", weeks: 24, distance: "ironman" });
    expect(conCiclo.map((s) => weeksOf(s))).toEqual(sinCiclo.map((s) => weeksOf(s)));
  });

  it("N=5 (ciclo 6): bloques de 6 — un ciclo completo por bloque", () => {
    // IM 26 semanas tier A → taper 2 → 24 de carga → 4 mesos de 6.
    const specs = buildDefaultMacro({
      startMonday: "2026-02-02", weeks: 26, distance: "ironman", recoveryCycleWeeks: 5,
    });
    const carga = specs.filter((s) => s.phase_id !== 4);
    expect(carga.map((s) => weeksOf(s))).toEqual([6, 6, 6, 6]);
  });

  it("la etiqueta loading_pattern sigue siendo honesta Y dentro del vocabulario con ciclo", () => {
    // N=2, 16 semanas tier C (sin taper) → [4,3,3,3,3]: el 4 es ciclo mixto
    // (2+1 estirado) → "custom"; los 3 son ciclos 2+1 exactos → "2+1".
    const specs = buildDefaultMacro({
      startMonday: "2026-02-02", weeks: 16, distance: "sprint", tier: "C", recoveryCycleWeeks: 2,
    });
    expect(specs.map((s) => s.loading_pattern)).toEqual(["custom", "2+1", "2+1", "2+1", "2+1"]);
    const VOCAB = ["4+1", "3+1", "2+1", "1+1", "custom"];
    // Y en general: con ciclo, ninguna etiqueta se sale del dominio del CHECK
    // de template_blocks (guardar-como-plantilla copia esta columna tal cual).
    for (const ciclo of [1, 2, 3, 4, 5, 6, 7, 8]) {
      for (const weeks of [10, 17, 24, 39]) {
        const s2 = buildDefaultMacro({
          startMonday: "2026-02-02", weeks, distance: "ironman", recoveryCycleWeeks: ciclo,
        });
        for (const s of s2) {
          if (s.loading_pattern != null) {
            expect(VOCAB, `ciclo=${ciclo} ${weeks}s`).toContain(s.loading_pattern);
          }
        }
      }
    }
  });
});
