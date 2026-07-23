/**
 * Compliance calculation helpers for methodology zone targets.
 *
 * Pure functions — no I/O, no Next.js/React imports, fully testable.
 * (De `@/lib/periodization/queries`, que es `server-only`, solo se importan
 * TIPOS: `import type` lo borra el compilador.)
 */

import { assignmentEffectiveSegments } from "@/lib/workouts/assignment-segments";
import type { AssignmentRow } from "@/lib/periodization/queries";

/** Friel 8-zone system */
export type ZoneCode = "Z1" | "Z2" | "Z3" | "Z4" | "Z5" | "Z6" | "Z7" | "Z8";

export interface ZoneCompliance {
  zone_code: ZoneCode;
  target_pct: number;
  actual_pct: number;
  /** actual_pct - target_pct */
  delta: number;
  status: "ok" | "warning" | "error";
}

export interface MicrocycleCompliance {
  microcycle_id: string;
  total_planned_seconds: number;
  zones: ZoneCompliance[];
  overall: "meets" | "minor_deviation" | "major_deviation" | "no_targets";
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/** All zone codes in canonical order (Friel 8-zone system). */
const ZONE_CODES: ZoneCode[] = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"];

/** Workout-block shape that can appear directly or inside a session segment. */
interface BlockLike {
  target_duration_seconds: number | null;
  zones: { code: string } | null;
}

/** A single workout that may appear directly on an assignment or inside a
 *  session segment. */
interface WorkoutLike {
  workout_blocks?: BlockLike | null;
}

/** Session-like shape (workout_sessions). */
interface SessionLike {
  session_segments?: Array<{
    workouts?: WorkoutLike | null;
  }> | null;
}

/** Assignment shape — mirrors AssignmentRow from lib/periodization/queries. */
export interface AssignmentLike {
  workout?: WorkoutLike | null;
  session?: SessionLike | null;
}

// ---------------------------------------------------------------------------
// Adaptador desde el dominio de periodización
// ---------------------------------------------------------------------------

/** `workout_blocks` tal y como lo espera `computeMicrocycleCompliance`. */
function toBlockLike(
  block: { target_duration_seconds: number | null; zone_code: string } | null,
): BlockLike | null {
  if (!block) return null;
  return {
    target_duration_seconds: block.target_duration_seconds,
    zones: block.zone_code ? { code: block.zone_code } : null,
  };
}

/**
 * Traduce las asignaciones de un microciclo (`AssignmentRow`, tal y como las
 * devuelve `fetchPeriodizationById`) a la entrada de
 * `computeMicrocycleCompliance`.
 *
 * Vive aquí, y no inline en la página (`app/(app)/periodization/[id]`), por dos
 * razones: `app/` es solo routing, y sobre todo porque este mapeo es donde se
 * aplica el override de calentamiento / vuelta a la calma del coach — hay que
 * poder probarlo. El panel "Cumplimiento de zonas por metodología" mide lo que
 * el atleta VA A HACER, así que los segmentos que cuentan son los EFECTIVOS
 * (`assignmentEffectiveSegments`): si el coach cambió un calentamiento de 20'
 * en Z1 por otro de 10' en Z2, el reparto tiene que reflejar el nuevo y el
 * viejo debe desaparecer del todo. Leyendo `a.session.segments` en crudo el
 * coach veía el cumplimiento de la pieza vieja.
 */
export function assignmentsToComplianceInput(
  assignments: readonly AssignmentRow[],
): AssignmentLike[] {
  return assignments.map((a) => ({
    workout: a.workout
      ? { workout_blocks: toBlockLike(a.workout.block) }
      : null,
    session: a.session
      ? {
          session_segments: assignmentEffectiveSegments(a).map((seg) => ({
            workouts: seg.workout
              ? { workout_blocks: toBlockLike(seg.workout.block) }
              : null,
          })),
        }
      : null,
  }));
}

// ---------------------------------------------------------------------------
// Main export
// ---------------------------------------------------------------------------

/**
 * Computes zone compliance for a single microcycle.
 *
 * @param microcycleId  ID of the microcycle (echoed in result).
 * @param targets       Zone targets from microcycle_zone_targets (may be empty
 *                      — triggers `no_targets` overall).
 * @param assignments   All workout_assignments for this microcycle.
 */
export function computeMicrocycleCompliance(
  microcycleId: string,
  targets: { zone_code: string; target_pct: number }[],
  assignments: AssignmentLike[],
): MicrocycleCompliance {
  // Accumulate seconds per zone
  const secondsByZone = new Map<string, number>();
  let totalSeconds = 0;

  for (const a of assignments) {
    // Case A: direct workout assignment
    if (a.workout?.workout_blocks) {
      const b = a.workout.workout_blocks;
      const dur = b.target_duration_seconds ?? 0;
      const code = b.zones?.code ?? null;
      if (code && dur > 0) {
        secondsByZone.set(code, (secondsByZone.get(code) ?? 0) + dur);
        totalSeconds += dur;
      }
    }

    // Case B: session with segments
    if (a.session?.session_segments) {
      for (const seg of a.session.session_segments) {
        const b = seg.workouts?.workout_blocks;
        if (!b) continue;
        const dur = b.target_duration_seconds ?? 0;
        const code = b.zones?.code ?? null;
        if (code && dur > 0) {
          secondsByZone.set(code, (secondsByZone.get(code) ?? 0) + dur);
          totalSeconds += dur;
        }
      }
    }
  }

  // No targets → early return
  if (targets.length === 0) {
    return {
      microcycle_id: microcycleId,
      total_planned_seconds: totalSeconds,
      zones: ZONE_CODES.map((z) => ({
        zone_code: z,
        target_pct: 0,
        actual_pct: totalSeconds > 0
          ? Math.round(((secondsByZone.get(z) ?? 0) / totalSeconds) * 1000) / 10
          : 0,
        delta: 0,
        status: "ok" as const,
      })),
      overall: "no_targets",
    };
  }

  // Build target map (keyed by zone code)
  const targetMap = new Map<string, number>(
    targets.map((t) => [t.zone_code, t.target_pct]),
  );

  // Compute per-zone compliance
  const zones: ZoneCompliance[] = ZONE_CODES.map((z) => {
    const target_pct = targetMap.get(z) ?? 0;
    const actual_pct =
      totalSeconds > 0
        ? Math.round(((secondsByZone.get(z) ?? 0) / totalSeconds) * 1000) / 10
        : 0;
    const delta = Math.round((actual_pct - target_pct) * 10) / 10;
    const absDelta = Math.abs(delta);
    const status: ZoneCompliance["status"] =
      absDelta <= 5 ? "ok" : absDelta <= 10 ? "warning" : "error";
    return { zone_code: z, target_pct, actual_pct, delta, status };
  });

  // Compute overall
  const errorCount = zones.filter((z) => z.status === "error").length;
  const warningCount = zones.filter((z) => z.status === "warning").length;

  let overall: MicrocycleCompliance["overall"];
  if (errorCount > 0 || warningCount > 2) {
    overall = "major_deviation";
  } else if (warningCount > 0) {
    overall = "minor_deviation";
  } else {
    overall = "meets";
  }

  return {
    microcycle_id: microcycleId,
    total_planned_seconds: totalSeconds,
    zones,
    overall,
  };
}
