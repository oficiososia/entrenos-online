import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { CopyToTrainingPeaks } from "@/components/library/copy-to-trainingpeaks";
import { pieceToTrainingPeaks } from "@/lib/workouts/trainingpeaks-format";
import type { WorkoutStructure } from "@/lib/workouts/structure";

const RUN_INTERVALS: WorkoutStructure = {
  version: 1,
  steps: [
    {
      type: "repeat",
      reps: 4,
      children: [
        { type: "interval", duration_s: 105, target: { zone: "Z6" } },
        { type: "rest", duration_s: 180, target: { zone: "Z1" } },
      ],
    },
  ],
};

const RUN_BY_DISTANCE: WorkoutStructure = {
  version: 1,
  steps: [
    {
      type: "repeat",
      reps: 24,
      children: [{ type: "interval", distance_m: 800, target: { zone: "Z3" } }],
    },
  ],
};

describe("<CopyToTrainingPeaks />", () => {
  it("sin warmup/cooldown: el botón dice que copia 'el bloque principal' (comportamiento de antes, sin romper nada)", () => {
    render(
      <CopyToTrainingPeaks
        structure={RUN_INTERVALS}
        description={null}
        disciplineCode="carrera"
      />,
    );
    const btn = screen.getByRole("button", { name: "Copiar bloques" }) as HTMLButtonElement;
    expect(btn.disabled).toBe(false);
    expect(btn.title).toContain("el bloque principal");
  });

  it("con warmup+cooldown asociados: el tooltip anuncia la sesión completa", () => {
    const warmup = pieceToTrainingPeaks([{ text: "10' Z1 · 3' Z2 · 2' Z3" }], "carrera");
    const cooldown = pieceToTrainingPeaks([{ text: "10' Z1" }], "carrera");
    render(
      <CopyToTrainingPeaks
        structure={RUN_INTERVALS}
        description={null}
        disciplineCode="carrera"
        warmup={warmup}
        cooldown={cooldown}
      />,
    );
    const btn = screen.getByRole("button", { name: "Copiar bloques" });
    expect(btn.title).toContain("calentamiento + principal + vuelta a la calma");
  });

  it("natación: muestra la señal de que esto siempre va como texto en TP", () => {
    render(
      <CopyToTrainingPeaks
        structure={{
          version: 1,
          steps: [{ type: "interval", distance_m: 100, target: { zone: "Z3" } }],
        }}
        description={null}
        disciplineCode="natacion"
      />,
    );
    const note = screen.getByText(/Natación.*viaja como texto/i);
    expect(note).toBeDefined();
    // REGRESIÓN: nunca debe afirmar que TrainingPeaks (a secas) no modela la
    // piscina — eso es falso, solo el .zwo (Zwift) no la modela.
    expect(note.textContent).not.toMatch(/TrainingPeaks\/Zwift no modela/i);
    expect(note.textContent).toContain(".zwo");
    expect(note.textContent).toMatch(/no es una limitación de TrainingPeaks/i);
  });

  it("serie de carrera por DISTANCIA: la señal atribuye el límite al .zwo, no a TrainingPeaks", () => {
    render(
      <CopyToTrainingPeaks
        structure={RUN_BY_DISTANCE}
        description={null}
        disciplineCode="carrera"
      />,
    );
    const note = screen.getByText(/por distancia/i);
    expect(note.textContent).toContain(".zwo");
    expect(note.textContent).toMatch(/se pueden estructurar en TrainingPeaks/i);
  });

  it("estructura totalmente estructurable: SIN señal de cobertura (sin ruido en el caso feliz)", () => {
    const { container } = render(
      <CopyToTrainingPeaks
        structure={RUN_INTERVALS}
        description={null}
        disciplineCode="carrera"
      />,
    );
    expect(container.querySelector("p")).toBeNull();
  });

  it("sin structure y sin description: ambos botones deshabilitados (no hay nada que copiar)", () => {
    render(
      <CopyToTrainingPeaks structure={null} description={null} disciplineCode="carrera" />,
    );
    const laps = screen.getByRole("button", { name: "Copiar bloques" }) as HTMLButtonElement;
    const desc = screen.getByRole("button", { name: "Copiar descripción" }) as HTMLButtonElement;
    expect(laps.disabled).toBe(true);
    expect(desc.disabled).toBe(true);
  });
});
