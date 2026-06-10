/**
 * fixtures.ts — Real data fixtures for D4.3 eval harness.
 *
 * All IDs verified against production DB as of 2026-06-10.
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
  reference_periodization_id: "54104a15-cb37-4edf-a1f6-3c27d6087576",
  reference_mesocycle_ids: [
    "ec54f63f-db73-41d6-b6c0-d5b9a77ec52c",
    "435c9963-e9cc-44f7-9221-1137f68c880a",
    "0b55e298-4653-4436-a2a4-2f5ba446026f",
    "3ee9a3ee-9cd9-4d24-a87b-7535c18cfc6a",
    "c65ff5cc-130b-44e9-a714-9deb3630cae2",
  ],
  reference_microcycle_ids: [
    "50d9202a-c776-418e-adae-1d8fa53e7db6",
    "7f06c2b9-2dc9-46c5-ac43-08e11ecfe7ec",
    "4131a6f9-1d13-42f8-8c84-80a9d40d04b8",
    "f7d7570e-2eaf-4d06-a89c-0103866f9cb0",
    "afce078b-907f-49a1-b450-a203325bd049",
  ],
  /**
   * GAP conocido: natacion no tiene workouts Z3/Z4 en el catalogo.
   * S14 y S16 tocan este edge case deliberadamente.
   */
  known_gaps: {
    natacion_z3_z4_missing: true,
  },
} as const;

export type EvalFixtures = typeof EVAL_FIXTURES;
