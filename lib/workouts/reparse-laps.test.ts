import { describe, it, expect } from "vitest";

import { reparseLaps, lapsToNotation } from "@/lib/workouts/reparse-laps";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import type { WorkoutStructure } from "@/lib/workouts/structure";

/** Construye unos laps de natación con metadatos (lo que un split LLM produce). */
function swimLapsWithMeta(): WorkoutStructure {
  const parsed = parseWorkoutDescription("8x100 Z3 c/1'45", "natacion");
  const structure = parsed.structure;
  if (!structure) throw new Error("fixture inválida");
  // Inyecta metadatos de natación en los interval hoja, como hace el split LLM.
  const visit = (steps: WorkoutStructure["steps"]) => {
    for (const step of steps) {
      if (step.type === "repeat" && step.children) visit(step.children);
      else if (step.type === "interval") {
        step.stroke = "crol";
        step.mode = "nado";
        step.equipment = ["palas"];
      }
    }
  };
  visit(structure.steps);
  return structure;
}

describe("reparseLaps", () => {
  it("texto vacío → laps null y unparsed", () => {
    const r = reparseLaps("", "natacion", null);
    expect(r.laps).toBeNull();
    expect(r.status).toBe("unparsed");
    expect(r.preservedOriginal).toBe(false);
  });

  it("notación válida nueva → re-parsea desde cero", () => {
    const r = reparseLaps("4x50 Z4 r=15\"", "natacion", null);
    expect(r.laps).not.toBeNull();
    expect(r.status).not.toBe("unparsed");
    expect(r.preservedOriginal).toBe(false);
  });

  it("prosa sin notación → refleja el estado honesto del parser (no parsed)", () => {
    // El parser puede emitir un placeholder 'partial' para texto irreductible;
    // lo que importa es que NUNCA lo marque como 'parsed' (estructura real).
    const r = reparseLaps("céntrate en el agarre", "natacion", null);
    expect(r.status).not.toBe("parsed");
  });

  it("texto IDÉNTICO a la notación original → preserva laps originales con metadatos", () => {
    const original = swimLapsWithMeta();
    const notation = lapsToNotation(original, "natacion");
    expect(notation).toBeTruthy();

    const r = reparseLaps(notation, "natacion", original);
    expect(r.preservedOriginal).toBe(true);
    // Devuelve la MISMA referencia: los metadatos de natación quedan intactos.
    expect(r.laps).toBe(original);
    const leaf = original.steps[0].children?.[0];
    expect(r.laps?.steps[0].children?.[0].stroke).toBe(leaf?.stroke);
    expect(r.laps?.steps[0].children?.[0].equipment).toEqual(["palas"]);
  });

  it("notación original con espacios distintos → sigue preservando (compara canónico)", () => {
    const original = swimLapsWithMeta();
    const notation = lapsToNotation(original, "natacion");
    const spaced = `  ${notation.replace(/\s+/g, "   ")}  `;

    const r = reparseLaps(spaced, "natacion", original);
    expect(r.preservedOriginal).toBe(true);
    expect(r.laps).toBe(original);
  });

  it("coach CAMBIA la notación → re-parsea (pierde metadatos, no preserva)", () => {
    const original = swimLapsWithMeta();
    const r = reparseLaps("6x200 Z2", "natacion", original);
    expect(r.preservedOriginal).toBe(false);
    expect(r.laps).not.toBe(original);
    expect(r.laps).not.toBeNull();
    // Los metadatos de natación NO sobreviven al re-parseo de texto crudo.
    const leaf = r.laps?.steps[0].children?.[0] ?? r.laps?.steps[0];
    expect(leaf?.stroke).toBeUndefined();
    expect(leaf?.equipment).toBeUndefined();
  });
});
