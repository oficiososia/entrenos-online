/**
 * Tests for the proposal type detection logic used in ProposalDispatcher.
 *
 * The detection is a pure condition:
 *   isNewWorkout = proposal.proposed_workout_structure != null && proposal.workout_id == null
 *
 * These tests verify that the condition works correctly for all combinations.
 */
import { describe, it, expect } from "vitest";

/* -------------------------------------------------------------------------- */
/* Pure detection function (mirrors ProposalDispatcher logic)                  */
/* -------------------------------------------------------------------------- */

function isNewWorkoutProposal(proposal: {
  workout_id?: number | null;
  proposed_workout_structure?: unknown | null;
}): boolean {
  return (
    proposal.proposed_workout_structure != null &&
    proposal.workout_id == null
  );
}

/* -------------------------------------------------------------------------- */
/* Tests                                                                       */
/* -------------------------------------------------------------------------- */

describe("proposal type detection", () => {
  it("returns true when proposed_workout_structure is present and workout_id is null", () => {
    expect(
      isNewWorkoutProposal({
        workout_id: null,
        proposed_workout_structure: { name: "Test", blocks: [] },
      }),
    ).toBe(true);
  });

  it("returns true when proposed_workout_structure is present and workout_id is undefined", () => {
    expect(
      isNewWorkoutProposal({
        proposed_workout_structure: { name: "Test" },
      }),
    ).toBe(true);
  });

  it("returns false when workout_id is set (existing workout)", () => {
    expect(
      isNewWorkoutProposal({
        workout_id: 42,
        proposed_workout_structure: null,
      }),
    ).toBe(false);
  });

  it("returns false when both workout_id and proposed_workout_structure are set", () => {
    // Edge case: both present — existing workout takes precedence
    expect(
      isNewWorkoutProposal({
        workout_id: 7,
        proposed_workout_structure: { name: "Something" },
      }),
    ).toBe(false);
  });

  it("returns false when proposed_workout_structure is null", () => {
    expect(
      isNewWorkoutProposal({
        workout_id: null,
        proposed_workout_structure: null,
      }),
    ).toBe(false);
  });

  it("returns false when both are null (empty proposal)", () => {
    expect(
      isNewWorkoutProposal({
        workout_id: null,
        proposed_workout_structure: null,
      }),
    ).toBe(false);
  });

  it("returns false when neither field is present (legacy proposal)", () => {
    expect(isNewWorkoutProposal({})).toBe(false);
  });

  it("correctly detects new workout when structure has blocks", () => {
    expect(
      isNewWorkoutProposal({
        workout_id: null,
        proposed_workout_structure: {
          name: "Fondo Z2",
          blocks: [
            { duration_s: 600, zone_code: "Z2" },
            { duration_s: 1800, zone_code: "Z2" },
          ],
          total_duration_s: 2400,
        },
      }),
    ).toBe(true);
  });
});
