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
//
// cascade removed in Sprint 2: generation is now phase-by-phase (macro → meso →
// micro), not cascaded. Each phase is generated, reviewed, and accepted before
// the next one can start.

// ─── MacroInputRawSchema — plain ZodObject (required for discriminatedUnion) ──
//
// All payload fields; refinements (cross-field validation) live on the
// ZodEffects wrappers below. discriminatedUnion requires ZodObject — any
// .refine() call wraps in ZodEffects which breaks the union.

const MacroInputRawSchema = z.object({
  mode: z.literal("macro"),

  athlete_id: AthleteIdSchema,

  /**
   * When provided, the route handler fetches periodization_name, start_date,
   * end_date, ctl_actual (from athlete.current_ctl), ctl_objetivo, goal_events,
   * and methodology_id from the DB automatically.
   * The explicit fields below become optional in that case.
   */
  periodization_id: z.string().uuid().optional(),

  periodization_name: z.string().min(1).max(120).optional(),

  start_date: DateSchema.optional(),
  end_date: DateSchema.optional(),

  ctl_actual: z.number().min(0).max(400).optional(),
  ctl_objetivo: z.number().min(0).max(400).optional(),

  goal_events: z.array(GoalEventSchema).min(1).max(20).optional(),

  methodology_id: z.string().uuid().optional(),
  methodology_description: z.string().min(20).max(2000).optional(),
  methodology_overrides: z.string().min(10).max(1000).optional(),

  quality_threshold: z.number().min(0).max(100).default(QUALITY_THRESHOLD_DEFAULT),

  /** Override escalation threshold for model routing (0-100). Default: 60. */
  escalation_threshold: z.number().min(0).max(100).optional(),
});

// MacroInputBaseSchema — kept as the ZodObject alias for discriminatedUnion.
const MacroInputBaseSchema = MacroInputRawSchema;

/**
 * Full macro input schema with cross-field validation:
 *  - Either periodization_id OR the six direct fields must be provided.
 *  - When NOT using periodization_id, methodology_id or methodology_description
 *    must be present (derivation from DB handles it when periodization_id is set).
 */
const MacroInputSchema = MacroInputRawSchema.refine(
  (data) =>
    data.periodization_id !== undefined ||
    (data.periodization_name !== undefined &&
      data.start_date !== undefined &&
      data.end_date !== undefined &&
      data.ctl_actual !== undefined &&
      data.ctl_objetivo !== undefined &&
      data.goal_events !== undefined),
  {
    message:
      "Provide periodization_id OR the complete set of fields: periodization_name, start_date, end_date, ctl_actual, ctl_objetivo, goal_events",
  },
).refine(
  (data) =>
    data.periodization_id !== undefined ||
    data.methodology_id !== undefined ||
    data.methodology_description !== undefined,
  { message: "Provide periodization_id, methodology_id, or methodology_description" },
);

// ─── Mode: meso (input) ───────────────────────────────────────────────────────
//
// cascade removed in Sprint 2: generation is phase-by-phase.

const MesoInputSchema = z.object({
  mode: z.literal("meso"),

  /**
   * Either mesocycle_id (direct) or periodization_id (auto-resolve) must be
   * provided. When periodization_id is given, the route resolves the first
   * mesocycle of that periodization ordered by order_index — this avoids
   * client-side staleness after orchestrate_macro_materialize replaces old IDs.
   */
  mesocycle_id: z.string().uuid().optional(),
  periodization_id: z.string().uuid().optional(),
  athlete_id: AthleteIdSchema,

  loading_pattern: LoadingPatternSchema.optional(),
  phase_label: PhaseLabelSchema.optional(),

  ctl_actual: z.number().min(0).max(400).optional(),
  ctl_objetivo: z.number().min(0).max(400).optional(),

  methodology_description: z.string().min(20).max(2000).optional(),
  methodology_overrides: z.string().min(10).max(1000).optional(),

  /** Override escalation threshold for model routing (0-100). Default: 60. */
  escalation_threshold: z.number().min(0).max(100).optional(),
});

// ─── Mode: micro (input) ──────────────────────────────────────────────────────

const MicroInputSchema = z.object({
  mode: z.literal("micro"),

  microcycle_id: z.string().uuid(),
  athlete_id: AthleteIdSchema,

  /** Current CTL of the athlete. If omitted, the pipeline fetches it from DB. */
  ctl_actual: z.number().min(0).max(400).nullable().optional(),

  methodology_description: z.string().min(20).max(2000).optional(),
  methodology_overrides: z.string().min(10).max(1000).optional(),

  persist: z.boolean().default(true),

  /**
   * When false (default), the pipeline inserts a proposal into ai_plan_proposals
   * with coach_decision='pending' and does NOT commit assignments to the calendar.
   * The coach must call acceptAiProposal(proposalId) to commit.
   *
   * When true, the pipeline commits immediately and sets coach_decision='accepted_auto'.
   */
  auto_apply: z.boolean().default(false),

  /** Override escalation threshold for model routing (0-100). Default: 60. */
  escalation_threshold: z.number().min(0).max(100).optional(),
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

/**
 * MesoInput after route-level resolution: mesocycle_id is guaranteed to be
 * a non-null string (resolved from periodization_id if necessary).
 */
export type ResolvedMesoInput = Omit<MesoInput, "mesocycle_id"> & {
  mesocycle_id: string;
};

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
  /** ID of the persisted ai_plan_proposals record (null when auto_apply=true or dry_run=true). */
  proposal_id: z.string().uuid().nullable(),
  assignments: z.array(z.object({
    id: z.string().uuid(),
    scheduled_date: z.string(),
    workout_id: z.number().int().nullable(),
    planned_tss: z.number().nullable(),
    discipline_code: z.string().nullable(),
    zone_code: z.string().nullable(),
  })),
  quality_score: z.number().min(0).max(100),
  quality_breakdown: z.record(z.string(), z.number()),
  rationale: z.string(),
  warnings: z.array(z.string()),
  executed_writes: z.array(ExecutedWriteSchema),
  dry_run: z.boolean(),
  ai_meta: z.object({
    model_used: z.string(),
    escalated: z.boolean(),
    attempts: z.number().int(),
    prompt_tokens: z.number().int().optional(),
    completion_tokens: z.number().int().optional(),
    latency_ms: z.number().int().optional(),
    estimated_cost_usd: z.number().optional(),
  }).optional(),
});

// ─── Mode: meso (output) ──────────────────────────────────────────────────────

const MesoOutputSchema = z.object({
  mode: z.literal("meso"),
  mesocycle_id: z.string().uuid(),
  /** ID of the ai_plan_proposals record (null when auto_apply or dry_run). */
  proposal_id: z.string().uuid().nullable(),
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
  ai_meta: z.object({
    model_used: z.string(),
    escalated: z.boolean(),
    attempts: z.number().int(),
    prompt_tokens: z.number().int().optional(),
    completion_tokens: z.number().int().optional(),
    latency_ms: z.number().int().optional(),
    estimated_cost_usd: z.number().optional(),
  }).optional(),
});

// ─── Mode: macro (output) ─────────────────────────────────────────────────────
//
// The ZodObject annotation on MacroOutputSchema is intentionally omitted —
// letting TypeScript infer the type avoids the `$ZodTypeDiscriminable`
// incompatibility that appears when you annotate z.ZodType<T> on a schema
// intended for discriminatedUnion.

const MacroOutputSchema = z.object({
  mode: z.literal("macro"),
  /** ID of the ai_plan_proposals record created as pending. */
  proposal_id: z.string().uuid().nullable(),
  /** ID of the existing periodization on which the plan was generated. */
  periodization_id: z.string().uuid(),
  /**
   * Proposed mesocycle structure (not yet materialized in DB).
   * Populated on generation so the wizard can display the plan.
   */
  proposed_mesocycles: z.array(z.object({
    phase_label: z.string(),
    start_date: z.string(),
    end_date: z.string(),
    duration_weeks: z.number().int(),
    loading_pattern: z.string(),
  })).nullable(),
  quality_score: z.number().min(0).max(100),
  quality_breakdown: z.record(z.string(), z.number()),
  rationale: z.string(),
  warnings: z.array(z.string()),
  executed_writes: z.array(ExecutedWriteSchema),
  ai_meta: z.object({
    model_used: z.string(),
    escalated: z.boolean(),
    attempts: z.number().int(),
    prompt_tokens: z.number().int().optional(),
    completion_tokens: z.number().int().optional(),
    latency_ms: z.number().int().optional(),
    estimated_cost_usd: z.number().optional(),
  }).optional(),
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
