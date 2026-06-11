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

  /** Override escalation threshold for model routing (0-100). Default: 60. */
  escalation_threshold: z.number().min(0).max(100).optional(),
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
//
// cascade removed in Sprint 2: generation is phase-by-phase.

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
  periodization_id: z.string().uuid(),
  /** ID of the ai_plan_proposals record (null when auto_apply or dry_run). */
  proposal_id: z.string().uuid().nullable(),
  mesocycle_ids: z.array(z.string().uuid()),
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
