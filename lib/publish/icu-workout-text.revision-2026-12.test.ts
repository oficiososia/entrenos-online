/**
 * Revisión de la integración con intervals.icu (2026-12-20,
 * `docs/intervals-revision-2026-12.md`). Un caso por cada fallo del traductor
 * que se encontró pasando notaciones REALES del grupo por el parser: qué
 * llegaba al reloj antes y qué llega ahora.
 */
import { describe, expect, it } from "vitest";

import { stepsToIcuWorkoutText } from "@/lib/publish/icu-workout-text";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import type { Step } from "@/lib/workouts/structure";

/** Notación → parser → texto de intervals.icu, por el mismo camino que un Libre. */
function deNotacion(texto: string, discipline: DisciplineCode): string | null {
  const p = parseWorkoutDescription(texto, discipline);
  return stepsToIcuWorkoutText({ steps: p.structure?.steps ?? [], discipline });
}

describe("rampas: `progresivo PZ5 a PZ6` llega con objetivo", () => {
  it("bici: de PZ5 a PZ6 es `ramp 102-129%` (antes `- 2m // progresivo…`, sin objetivo)", () => {
    expect(deNotacion("4x2' progresivo PZ5 a PZ6 r=2'", "ciclismo")).toBe(
      ["4x", "- 2m ramp 102-129% // progresivo PZ5 a PZ6", "- 2m intensity=rest"].join("\n"),
    );
  });

  it("carrera: la rampa lleva `Pace`, no potencia", () => {
    const steps: Step[] = [
      { type: "ramp", duration_s: 600, ramp_from: { zone: "Z1" }, ramp_to: { zone: "Z3" } },
    ];
    expect(stepsToIcuWorkoutText({ steps, discipline: "carrera" })).toBe("- 10m ramp 60-98% Pace");
  });

  it("una rampa que BAJA (vuelta a la calma) va del techo de la salida al suelo de la llegada", () => {
    const steps: Step[] = [
      { type: "ramp", duration_s: 600, ramp_from: { zone: "Z3" }, ramp_to: { zone: "Z1" } },
    ];
    expect(stepsToIcuWorkoutText({ steps, discipline: "ciclismo" })).toBe("- 10m ramp 98-60%");
  });
});

describe("descansos: el `R=` entre series sustituye al último `r=`, no se suma", () => {
  it("carrera real: `2x(3x100Z8 r=2')R=5'Z1` (antes 2' + 5' seguidos de pie)", () => {
    expect(deNotacion("2x(3x100Z8 r=2')R=5'Z1", "carrera")).toBe(
      [
        "2x",
        "- 100 mtr 130-160% Pace",
        "- 2m intensity=rest",
        "- 100 mtr 130-160% Pace",
        "- 2m intensity=rest",
        "- 100 mtr 130-160% Pace",
        "- 5m 60-86% Pace intensity=rest",
      ].join("\n"),
    );
  });

  it("natación: `4x(5x200Z4 r=30\")R=2'` deja 2' y no 30\" + 2'", () => {
    const texto = deNotacion("4x(5x200Z4 r=30\")R=2'", "natacion")!;
    const lineas = texto.split("\n");
    expect(lineas.filter((l) => l.startsWith("- 200 mtr"))).toHaveLength(5);
    expect(lineas.filter((l) => l === "- 30s intensity=rest")).toHaveLength(4);
    expect(lineas.at(-1)).toBe("- 2m intensity=rest");
  });

  it("sin `R=` detrás, el último `r=` se queda (no se toca lo que no sobra)", () => {
    expect(deNotacion("10x500Z4 r=1'", "carrera")).toBe(
      ["10x", "- 500 mtr 98-102% Pace", "- 1m intensity=rest"].join("\n"),
    );
  });
});

describe("progresiones de serie: `PROG 1-4` ya no se pierde", () => {
  it("natación real: `8x25/10\" Prog 1-4` lleva `prog` delante (lo que lee el reloj) y `1-4` detrás", () => {
    expect(deNotacion("8x25/10\" Prog 1-4", "natacion")).toBe(
      ["8x", "- prog 25 mtr // 1-4", "- 10s intensity=rest"].join("\n"),
    );
  });

  it("entre zonas: el detalle dice de qué zona a qué zona", () => {
    const steps: Step[] = [
      {
        type: "repeat",
        reps: 4,
        progression: { kind: "entre_zonas", over_reps: 4, from_zone: "Z1", to_zone: "Z3" },
        children: [{ type: "interval", distance_m: 100 }, { type: "rest", duration_s: 15 }],
      },
    ];
    expect(stepsToIcuWorkoutText({ steps, discipline: "natacion" })).toBe(
      ["4x", "- prog 100 mtr // Z1 a Z3", "- 15s intensity=rest"].join("\n"),
    );
  });
});

describe("objetivos en rango de zonas y en pulso", () => {
  it("`Z3-Z4` va del suelo de Z3 al techo de Z4 (antes: paso sin objetivo)", () => {
    const steps: Step[] = [{ type: "interval", duration_s: 600, target: { zone: "Z3-Z4" } }];
    expect(stepsToIcuWorkoutText({ steps, discipline: "ciclismo" })).toBe("- 10m 78-102%");
  });

  it("pulso: `Z2 HR`, nunca `% Pace` (que sería cambiarle la métrica)", () => {
    const steps: Step[] = [{ type: "interval", duration_s: 1800, target: { zone: "Z2", metric: "hr" } }];
    expect(stepsToIcuWorkoutText({ steps, discipline: "carrera" })).toBe("- 30m Z2 HR");
  });

  it("pulso en rango: `Z1-Z2 HR`", () => {
    const steps: Step[] = [{ type: "interval", duration_s: 1800, target: { zone: "Z1-Z2", metric: "hr" } }];
    expect(stepsToIcuWorkoutText({ steps, discipline: "carrera" })).toBe("- 30m Z1-Z2 HR");
  });
});
