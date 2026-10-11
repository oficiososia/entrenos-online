/**
 * fixtures.ts — Real data fixtures for D4.3 eval harness.
 *
 * Athlete/methodology IDs verified against production DB as of 2026-06-10.
 *
 * IMPORTANT — no hardcoded periodization/mesocycle/microcycle IDs here:
 * this harness's OWN `cleanup.ts` step deletes every periodization/mesocycle/
 * microcycle it creates at the end of each run (see report "Cleanup" section —
 * it routinely deletes dozens of rows). A previous version of this file pinned
 * "permanent" reference_microcycle_ids/reference_mesocycle_ids/
 * reference_periodization_id, generated once and assumed to live forever.
 * They rotted (rows no longer exist → `OrchestrateError(404, NotFound):
 * Microcycle not found` on every micro scenario in <1.2s, never reaching the
 * pipeline) and nothing detected the drift until eval time.
 *
 * Fix: scenarios that need a periodization/mesocycle/microcycle now create
 * their OWN isolated fixture at setup time (see `needs_fixture_meso` in
 * scenarios.ts (archivo 2026-10-11-scripts-versionados) + `createFixtureMeso` in run.ts for meso, and
 * `needs_fixture_micro` + `createFixtureMicro` for micro) — the same pattern
 * macro scenarios already used via `ensureMacroPeriodization`. Every created
 * ID is registered in `EvalRunContext` so cleanup removes exactly what this
 * run made, and nothing here can go stale between runs.
 */

export const EVAL_FIXTURES = {
  athletes: {
    advanced: {
      athlete_id: "f9c80290-70b2-4c30-8bfd-158a38746fd5",
      coach_id: "9388b85d-83e4-49c9-8627-af64c789cb37",
      name: "Miguel Benito Castellanos",
      modality: "triathlon",
      current_levels: { natacion: 8, ciclismo: 8, carrera: 6 },
    },
  },
  methodology: {
    polarized_80_20: {
      id: "e1b3fd6a-52bc-4507-863d-072e5ad45412",
      code: "polarized_80_20",
      name: "80/20 Polarizada",
    },
  },
  /**
   * GAP conocido: natacion no tiene workouts Z3/Z4 en el catalogo.
   * S14 y S16 tocan este edge case deliberadamente.
   */
  known_gaps: {
    natacion_z3_z4_missing: true,
  },
} as const;

export type EvalFixtures = typeof EVAL_FIXTURES;
