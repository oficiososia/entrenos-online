import { describe, it, expect } from "vitest";

import { buildWorkoutProgression, buildWorkoutProgressionForZone } from "./build-progression";
import type { ProgressionRules } from "./block-resolver";
import type { Json } from "@/lib/database.types";

const RULE: ProgressionRules = {
  weeks: 4,
  deload_week: 4,
  deload_pct: 0.6,
  dimension: "reps",
  by_level: { N6: { base: 4, increment: 1 } },
};

describe("buildWorkoutProgression", () => {
  it("devuelve rule.weeks pasos (1..weeks)", () => {
    const p = buildWorkoutProgression(null, 6, RULE);
    expect(p.map((w) => w.week)).toEqual([1, 2, 3, 4]);
  });

  it("sobrecarga progresiva en semanas de carga y descarga en la deload_week", () => {
    const p = buildWorkoutProgression(null, 6, RULE);
    // base 4, +1/sem: s1=4, s2=5, s3=6; s4 descarga = round(4*0.6)=2
    expect(p.map((w) => w.computedValue)).toEqual([4, 5, 6, 2]);
    expect(p.map((w) => w.isDeload)).toEqual([false, false, false, true]);
  });

  it("etiqueta la descarga y las semanas de carga", () => {
    const p = buildWorkoutProgression(null, 6, RULE);
    expect(p[0]!.label).toBe("Semana 1");
    expect(p[3]!.label).toContain("descarga");
  });

  it("nivel sin regla → valores 0 (no progresa, estructura intacta)", () => {
    const p = buildWorkoutProgression(null, 9, RULE); // N9 no está en by_level
    expect(p.every((w) => w.computedValue === 0)).toBe(true);
  });

  it("es determinista: mismo input → misma progresión", () => {
    expect(buildWorkoutProgression(null, 6, RULE)).toEqual(buildWorkoutProgression(null, 6, RULE));
  });

  it("aplica la progresión a la ESTRUCTURA (reps del repeat) semana a semana", () => {
    const structure = {
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 4,
          steps: [
            { type: "interval", distance_m: 100, target: { zone: "Z4" } },
            { type: "rest", duration_s: 30 },
          ],
        },
      ],
    } as unknown as Json;
    const p = buildWorkoutProgression(structure, 6, RULE);
    const reps = (s: Json | null) => (s as unknown as { steps: Array<{ reps?: number }> }).steps[0]!.reps;
    expect(reps(p[0]!.structure)).toBe(4); // s1 base
    expect(reps(p[2]!.structure)).toBe(6); // s3 = base + 2·incr
    expect(reps(p[3]!.structure)).toBe(2); // s4 descarga
  });
});

describe("buildWorkoutProgressionForZone", () => {
  it("construye la regla por zona y progresa 4 semanas con descarga en la 4ª", () => {
    const p = buildWorkoutProgressionForZone(null, 6, "Z4");
    expect(p.length).toBe(4);
    expect(p[3]!.isDeload).toBe(true);
  });

  it("determinista por zona", () => {
    expect(buildWorkoutProgressionForZone(null, 6, "Z4")).toEqual(
      buildWorkoutProgressionForZone(null, 6, "Z4"),
    );
  });
});
