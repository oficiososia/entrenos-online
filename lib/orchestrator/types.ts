import { z } from "zod";

// ─── Constants ────────────────────────────────────────────────────────────────

export const QUALITY_THRESHOLD_DEFAULT = 60;
export const MAX_SESSIONS_PER_WEEK = 7;

// ─── Shared primitives ────────────────────────────────────────────────────────

const AthleteIdSchema = z.string().uuid();
const DateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Formato YYYY-MM-DD");

const LoadingPatternSchema = z.enum(["4+1", "3+1", "2+1", "1+1", "custom"]);

const PhaseLabelSchema = z.enum(["base", "build", "peak", "race", "transition"]);

const EventDistanceSchema = z.enum([
  "sprint", "olympic", "70.3", "ironman",
  "half_marathon", "marathon", "5k", "10k", "ultra", "custom",
]);

const GoalEventSchema = z.object({
  id: z.string().uuid(),
  event_date: DateSchema,
  priority: z.enum(["A", "B", "C"]),
  distance: EventDistanceSchema,
});

// ─── Mode: macro (input) ──────────────────────────────────────────────────────
//
// MacroInputBaseSchema is the plain ZodObject used inside discriminatedUnion.
// MacroInputSchema adds the methodology refinement and is used for standalone
// macro input validation (e.g. tests, API handlers that parse macro directly).

const MacroInputBaseSchema = z.object({
  mode: z.literal("macro"),

  athlete_id: AthleteIdSchema,
  periodization_name: z.string().min(1).max(120),

  start_date: DateSchema,
  end_date: DateSchema,

  ctl_actual: z.number().min(0).max(400),
  ctl_objetivo: z.number().min(0).max(400),

  goal_events: z.array(GoalEventSchema).min(1).max(20),

  methodology_id: z.string().uuid().optional(),
  methodology_description: z.string().min(20).max(2000).optional(),
  methodology_overrides: z.string().min(10).max(1000).optional(),

  quality_threshold: z.number().min(0).max(100).default(QUALITY_THRESHOLD_DEFAULT),

  cascade: z.boolean().default(false),
});

/**
 * Full macro input schema with methodology refinement.
 * At least one of `methodology_id` or `methodology_description` must be present.
 */
const MacroInputSchema = MacroInputBaseSchema.refine(
  (data) => data.methodology_id !== undefined || data.methodology_description !== undefined,
  { message: "Provide methodology_id, methodology_description, or both" },
);

// ─── Mode: meso (input) ───────────────────────────────────────────────────────

const MesoInputSchema = z.object({
  mode: z.literal("meso"),

  mesocycle_id: z.string().uuid(),
  athlete_id: AthleteIdSchema,

  loading_pattern: LoadingPatternSchema.optional(),
  phase_label: PhaseLabelSchema.optional(),

  ctl_actual: z.number().min(0).max(400).optional(),
  ctl_objetivo: z.number().min(0).max(400).optional(),

  methodology_description: z.string().min(20).max(2000).optional(),
  methodology_overrides: z.string().min(10).max(1000).optional(),

  cascade: z.boolean().default(false),
});

// ─── Mode: micro (input) ──────────────────────────────────────────────────────

const MicroInputSchema = z.object({
  mode: z.literal("micro"),

  microcycle_id: z.string().uuid(),
  athlete_id: AthleteIdSchema,

  methodology_description: z.string().min(20).max(2000).optional(),
  methodology_overrides: z.string().min(10).max(1000).optional(),

  persist: z.boolean().default(true),
});

// ─── Discriminated union (input) ─────────────────────────────────────────────
//
// Uses the base schemas (without refine()) because discriminatedUnion requires
// ZodObject, not ZodEffects. MacroInputSchema (with refine) is exported
// separately for direct macro-mode validation.

export const OrchestrateInputSchema = z.discriminatedUnion("mode", [
  MacroInputBaseSchema,
  MesoInputSchema,
  MicroInputSchema,
]);

export { MacroInputSchema };

export type OrchestrateInput = z.infer<typeof OrchestrateInputSchema>;
export type MacroInput = z.infer<typeof MacroInputBaseSchema>;
export type MesoInput = z.infer<typeof MesoInputSchema>;
export type MicroInput = z.infer<typeof MicroInputSchema>;

// ─── Shared (output) ──────────────────────────────────────────────────────────

const ExecutedWriteSchema = z.object({
  table: z.string(),
  ids: z.array(z.string()),
});

export type ExecutedWrite = z.infer<typeof ExecutedWriteSchema>;

// ─── Mode: micro (output) ─────────────────────────────────────────────────────

const MicroOutputSchema = z.object({
  mode: z.literal("micro"),
  microcycle_id: z.string().uuid(),
  assignments: z.array(z.object({
    id: z.string().uuid(),
    scheduled_date: z.string(),
    workout_id: z.number().int().nullable(),
    planned_tss: z.number().nullable(),
    discipline_code: z.string().nullable(),
    zone_code: z.string().nullable(),
  })),
  rationale: z.string(),
  warnings: z.array(z.string()),
  executed_writes: z.array(ExecutedWriteSchema),
  dry_run: z.boolean(),
});

// ─── Mode: meso (output) ──────────────────────────────────────────────────────
//
// cascaded_micro uses z.lazy(() => MicroOutputSchema). Because z.lazy() returns
// z.ZodLazy<typeof MicroOutputSchema> rather than the object schema directly,
// TypeScript can resolve the inner type without a circular reference here since
// MicroOutputSchema is already fully defined above.

const MesoOutputSchema = z.object({
  mode: z.literal("meso"),
  mesocycle_id: z.string().uuid(),
  microcycle_ids: z.array(z.string().uuid()),
  week_slots: z.array(z.object({
    week_number: z.number().int(),
    microcycle_id: z.string().uuid(),
    type: z.enum(["CARGA", "IMPACTO", "REC"]),
    target_tss: z.number(),
    intensity_multiplier: z.number(),
  })),
  rationale: z.string(),
  warnings: z.array(z.string()),
  executed_writes: z.array(ExecutedWriteSchema),
  // z.lazy() used here as required by spec. No actual circular reference since
  // MicroOutputSchema is defined above, but spec mandated z.lazy() for both
  // cascaded fields — kept faithful to spec.
  cascaded_micro: z.array(z.lazy(() => MicroOutputSchema)).optional(),
});

// ─── Mode: macro (output) ─────────────────────────────────────────────────────
//
// cascaded_meso uses z.lazy(() => MesoOutputSchema). MesoOutputSchema is fully
// defined above this point, so there is no true circular inference here.
// Using z.lazy() as specified in 02-spec.md. The ZodObject annotation on
// MacroOutputSchema is intentionally omitted — letting TypeScript infer the
// type avoids the `$ZodTypeDiscriminable` incompatibility that appears when
// you annotate z.ZodType<T> on a schema intended for discriminatedUnion.

const MacroOutputSchema = z.object({
  mode: z.literal("macro"),
  periodization_id: z.string().uuid(),
  mesocycle_ids: z.array(z.string().uuid()),
  quality_score: z.number().min(0).max(100),
  quality_breakdown: z.record(z.string(), z.number()),
  rationale: z.string(),
  warnings: z.array(z.string()),
  executed_writes: z.array(ExecutedWriteSchema),
  // z.lazy() per spec. MesoOutputSchema already defined; no real circularity.
  cascaded_meso: z.array(z.lazy(() => MesoOutputSchema)).optional(),
});

// ─── Discriminated union (output) ────────────────────────────────────────────

export const OrchestrateOutputSchema = z.discriminatedUnion("mode", [
  MacroOutputSchema,
  MesoOutputSchema,
  MicroOutputSchema,
]);

export type OrchestrateOutput = z.infer<typeof OrchestrateOutputSchema>;
export type MacroOutput = z.infer<typeof MacroOutputSchema>;
export type MesoOutput = z.infer<typeof MesoOutputSchema>;
export type MicroOutput = z.infer<typeof MicroOutputSchema>;

// ─── Helper types ─────────────────────────────────────────────────────────────

export type WeekSlotResult = MesoOutput["week_slots"][number];
export type AssignmentResult = MicroOutput["assignments"][number];
