import { describe, it, expect } from "vitest";

import {
  assignmentDragId,
  isAssignmentDragData,
  resolveAssignmentMove,
  type AssignmentDragData,
} from "./drag-drop";
import type { AssignmentRow } from "./queries";

/**
 * Tests de la lógica PURA del drag&drop de asignaciones (Fase 0,
 * docs/specs/autoria-directa-entrenador/diagnostico.md § 2C). Sin DOM ni
 * dnd-kit real — solo las decisiones que toma `periodization-timeline.tsx`
 * a partir de `active.data.current` / `over.data.current`.
 */

function makeAssignment(overrides: Partial<AssignmentRow> & Pick<AssignmentRow, "id">): AssignmentRow {
  return {
    microcycle_id: "mc-1",
    scheduled_date: "2026-07-20",
    scheduled_time: null,
    workout_id: 1,
    session_id: null,
    custom_description: null,
    status: "planned",
    athlete_feedback: null,
    athlete_rpe: null,
    athlete_feeling: null,
    override_warmup_session_id: null,
    override_cooldown_session_id: null,
    planned_tss: null,
    workout: null,
    session: null,
    ...overrides,
  };
}

describe("assignmentDragId", () => {
  it("prefixes the assignment id so it can't collide with workout drag ids (`wk:<id>`)", () => {
    expect(assignmentDragId("abc-123")).toBe("assignment:abc-123");
  });

  it("produces distinct ids for distinct assignments", () => {
    expect(assignmentDragId("a1")).not.toBe(assignmentDragId("a2"));
  });
});

describe("isAssignmentDragData", () => {
  it("recognizes a valid assignment drag payload", () => {
    const data: AssignmentDragData = {
      assignmentId: "a1",
      sourceDate: "2026-07-20",
      sourceMicrocycleId: "mc-1",
      assignment: makeAssignment({ id: "a1" }),
    };
    expect(isAssignmentDragData(data)).toBe(true);
  });

  it("rejects a workout drag payload (no assignmentId)", () => {
    expect(isAssignmentDragData({ workoutId: 42, workout: {} })).toBe(false);
  });

  it("rejects undefined and null", () => {
    expect(isAssignmentDragData(undefined)).toBe(false);
    expect(isAssignmentDragData(null)).toBe(false);
  });

  it("rejects a non-string assignmentId", () => {
    expect(isAssignmentDragData({ assignmentId: 42 })).toBe(false);
  });
});

describe("resolveAssignmentMove", () => {
  const drag = { assignmentId: "a1", sourceDate: "2026-07-20" };

  it("returns a move plan when dropped on a different day", () => {
    expect(
      resolveAssignmentMove(drag, { microcycleId: "mc-2", date: "2026-07-22" }),
    ).toEqual({ assignmentId: "a1", newDate: "2026-07-22" });
  });

  it("returns a move plan across microcycle/week boundaries too (server resolves the target microcycle)", () => {
    expect(
      resolveAssignmentMove(drag, { microcycleId: "mc-9", date: "2026-08-03" }),
    ).toEqual({ assignmentId: "a1", newDate: "2026-08-03" });
  });

  it("is a silent no-op when dropped on its own current day", () => {
    expect(
      resolveAssignmentMove(drag, { microcycleId: "mc-1", date: "2026-07-20" }),
    ).toBeNull();
  });

  it("is a no-op when there is no valid drop target (dropped outside any day cell)", () => {
    expect(resolveAssignmentMove(drag, undefined)).toBeNull();
  });
});
