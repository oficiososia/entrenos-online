import { describe, it, expect } from "vitest";
import { workoutToExpertReviewInput } from "./workout-to-proposal";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";

function interval(distanceM: number, zone: string, extra: Partial<Step> = {}): Step {
  return { type: "interval", distance_m: distanceM, target: { zone }, ...extra };
}

function structureOf(steps: Step[]): WorkoutStructure {
  return { version: 1, steps, pool_length_m: 25 };
}

describe("workoutToExpertReviewInput", () => {
  it("construye una SwimSessionProposal con el volumen total correcto", () => {
    const structure = structureOf([
      interval(600, "Z1", { stroke: "crol" }),
      {
        type: "repeat",
        reps: 12,
        children: [interval(100, "Z4", { stroke: "crol", mode: "nado" }), { type: "rest", duration_s: 15 }],
      },
      interval(400, "Z1", { stroke: "crol" }),
    ]);

    const { session } = workoutToExpertReviewInput({
      description: "600Z1 12x100Z4 r=15\" 400Z1",
      structure,
    });

    expect(session.total_volume_m).toBe(600 + 12 * 100 + 400);
    expect(session.structure).toBe(structure);
    expect(session.segments.length).toBeGreaterThan(0);
    expect(session.rationale).toBe("600Z1 12x100Z4 r=15\" 400Z1");
  });

  it("calcula main_zone_volume_m a partir de la zona declarada en meta", () => {
    const structure = structureOf([
      interval(400, "Z1"),
      {
        type: "repeat",
        reps: 8,
        children: [interval(100, "Z4"), { type: "rest", duration_s: 20 }],
      },
      interval(300, "Z1"),
    ]);

    const { session, ctx } = workoutToExpertReviewInput(
      { description: "d", structure },
      { zoneCode: "Z4", levelN: 6, objectiveCode: "desarrollo_progresion" },
    );

    expect(session.main_zone_volume_m).toBe(8 * 100);
    expect(ctx.declaredZone).toBe("Z4");
    expect(ctx.levelN).toBe(6);
    expect(ctx.objectiveCode).toBe("desarrollo_progresion");
  });

  it("infiere warmup en la primera hoja Z1 y cooldown en la última", () => {
    const structure = structureOf([
      interval(400, "Z1", { stroke: "crol" }),
      interval(800, "Z3", { stroke: "crol" }),
      interval(300, "Z1", { stroke: "crol" }),
    ]);

    const { session } = workoutToExpertReviewInput({ description: "d", structure });

    expect(session.segments[0].role).toBe("warmup");
    expect(session.segments[session.segments.length - 1].role).toBe("cooldown");
  });

  it("sin meta, no declara zona/nivel/objetivo en el contexto", () => {
    const structure = structureOf([interval(400, "Z1")]);
    const { ctx } = workoutToExpertReviewInput({ description: "d", structure });

    expect(ctx.declaredZone).toBeUndefined();
    expect(ctx.levelN).toBeUndefined();
    expect(ctx.objectiveCode).toBeUndefined();
  });
});
