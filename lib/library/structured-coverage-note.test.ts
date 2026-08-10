import { describe, expect, it } from "vitest";

import { structuredCoverageNote } from "@/lib/library/structured-coverage-note";
import { buildZwo, workoutStructureToZwo } from "@/lib/workouts/zwo";

describe("structuredCoverageNote", () => {
  it("natación (reason=swim) → nota de piscina, siempre como texto", () => {
    const zwo = workoutStructureToZwo(
      { version: 1, steps: [{ type: "interval", distance_m: 100, target: { zone: "Z3" } }] },
      { name: "x", discipline: "natacion" },
    );
    const note = structuredCoverageNote(zwo);
    expect(note).toContain("Natación");
    expect(note).toContain("texto");
  });

  it("REGRESIÓN — la nota de natación NUNCA dice que TrainingPeaks no modela la piscina (eso es falso: solo .zwo/Zwift no la modela)", () => {
    const zwo = workoutStructureToZwo(
      { version: 1, steps: [{ type: "interval", distance_m: 100, target: { zone: "Z3" } }] },
      { name: "x", discipline: "natacion" },
    );
    const note = structuredCoverageNote(zwo)!;
    expect(note).not.toMatch(/TrainingPeaks\/Zwift no modela/i);
    expect(note).not.toMatch(/TrainingPeaks no (modela|admite|estructura) la piscina/i);
    // Debe atribuir el límite al .zwo, y decir que TP SÍ puede (a mano).
    expect(note).toContain(".zwo");
    expect(note).toMatch(/TrainingPeaks.*(s[ií]|puede)/i);
  });

  it("serie de carrera por DISTANCIA (no-structurable-steps) → nota de 'sin equivalente', atribuida al .zwo (no a TP)", () => {
    const zwo = workoutStructureToZwo(
      {
        version: 1,
        steps: [
          {
            type: "repeat",
            reps: 24,
            children: [{ type: "interval", distance_m: 800, target: { zone: "Z3" } }],
          },
        ],
      },
      { name: "x", discipline: "carrera" },
    );
    expect(zwo.ok).toBe(false);
    const note = structuredCoverageNote(zwo)!;
    expect(note).toContain("distancia");
    expect(note).toContain(".zwo");
    // No debe decir "sin equivalente en TrainingPeaks" a secas — TP sí admite
    // distancia (Length.Unit=Meter) en su Workout Structure Object nativo;
    // lo que no admite distancia es NUESTRO fichero .zwo.
    expect(note).not.toMatch(/equivalente en TrainingPeaks\b(?!.*\.zwo)/i);
  });

  it("sesión parcialmente degradada (ok=true, degradedSteps>0) → cuenta los pasos", () => {
    const zwo = buildZwo({
      name: "x",
      discipline: "ciclismo",
      steps: [
        { type: "interval", duration_s: 300, target: { zone: "Z4" } },
        { type: "interval", distance_m: 5000, target: { zone: "Z3" } },
      ],
    });
    expect(zwo.ok).toBe(true);
    const note = structuredCoverageNote(zwo);
    expect(note).toBe(
      "1 paso sin equivalente en el fichero .zwo (nuestra vía de exportación) y llegará solo como texto.",
    );
  });

  it("totalmente estructurable (degradedSteps=0) → sin nota (null, sin ruido)", () => {
    const zwo = buildZwo({
      name: "x",
      discipline: "ciclismo",
      steps: [{ type: "interval", duration_s: 300, target: { zone: "Z4" } }],
    });
    expect(zwo.ok).toBe(true);
    expect(structuredCoverageNote(zwo)).toBeNull();
  });

  it("sin structure (reason=empty) → sin nota (ya la da StructureStatusBadge, no duplicar)", () => {
    const zwo = workoutStructureToZwo(null, { name: "x", discipline: "carrera" });
    expect(zwo.ok).toBe(false);
    expect(structuredCoverageNote(zwo)).toBeNull();
  });
});
