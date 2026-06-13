import { describe, it, expect } from "vitest";
import {
  OrchestrateInputSchema,
  OrchestrateOutputSchema,
  MacroInputSchema,
  QUALITY_THRESHOLD_DEFAULT,
  MAX_SESSIONS_PER_WEEK,
} from "@/lib/orchestrator/types";

// ─── Helpers ──────────────────────────────────────────────────────────────────

// Zod v4 uses a strict RFC 4122 UUID regex: third group must start with [1-8],
// fourth group must start with [89abAB]. These UUIDs satisfy those constraints.
const VALID_UUID = "a1b2c3d4-e5f6-7890-abcd-ef1234567890";
const VALID_UUID_2 = "b2c3d4e5-f6a7-8901-bcde-f12345678901";
const VALID_UUID_3 = "c3d4e5f6-a7b8-1012-8def-123456789012";

const validGoalEvent = {
  id: VALID_UUID,
  event_date: "2027-05-15",
  priority: "A" as const,
  distance: "ironman" as const,
};

const validMacroPayload = {
  mode: "macro" as const,
  athlete_id: VALID_UUID,
  periodization_name: "Temporada 2026-2027",
  start_date: "2026-09-01",
  end_date: "2027-05-31",
  ctl_actual: 42,
  ctl_objetivo: 75,
  goal_events: [validGoalEvent],
  methodology_id: VALID_UUID_2,
};

// ─── Input schema — macro ─────────────────────────────────────────────────────

describe("OrchestrateInputSchema — macro", () => {
  it("payload macro mínimo válido produce success: true", () => {
    const result = OrchestrateInputSchema.safeParse(validMacroPayload);
    expect(result.success).toBe(true);
  });

  it("quality_threshold tiene default 60 si no se especifica", () => {
    const result = OrchestrateInputSchema.safeParse(validMacroPayload);
    expect(result.success).toBe(true);
    if (result.success && result.data.mode === "macro") {
      expect(result.data.quality_threshold).toBe(QUALITY_THRESHOLD_DEFAULT);
      expect(result.data.quality_threshold).toBe(60);
    }
  });

  it("escalation_threshold es opcional en macro", () => {
    const result = OrchestrateInputSchema.safeParse(validMacroPayload);
    expect(result.success).toBe(true);
    if (result.success && result.data.mode === "macro") {
      expect(result.data.escalation_threshold).toBeUndefined();
    }
  });

  it("goal_events vacío en macro produce success: false (min(1))", () => {
    const result = OrchestrateInputSchema.safeParse({
      ...validMacroPayload,
      goal_events: [],
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const messages = result.error.issues.map((i) => i.message).join(" ");
      // Zod v4 emits "too small: expected array to have >=1 items"
      expect(messages.toLowerCase()).toMatch(/too.?small|at least|minimum|mín/i);
    }
  });

  it("ctl_actual: -1 produce success: false (min(0))", () => {
    const result = OrchestrateInputSchema.safeParse({
      ...validMacroPayload,
      ctl_actual: -1,
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const messages = result.error.issues.map((i) => i.message).join(" ");
      // Zod v4 emits "too small: expected number to be >=0"
      expect(messages.toLowerCase()).toMatch(/too.?small|at least|minimum|greater/i);
    }
  });

  it("athlete_id no-uuid produce success: false", () => {
    const result = OrchestrateInputSchema.safeParse({
      ...validMacroPayload,
      athlete_id: "not-a-uuid",
    });
    expect(result.success).toBe(false);
  });

  it("ctl_objetivo sobre 400 produce success: false (max(400))", () => {
    const result = OrchestrateInputSchema.safeParse({
      ...validMacroPayload,
      ctl_objetivo: 401,
    });
    expect(result.success).toBe(false);
  });
});

// ─── Input schema — meso ─────────────────────────────────────────────────────

describe("OrchestrateInputSchema — meso", () => {
  const validMesoPayload = {
    mode: "meso" as const,
    mesocycle_id: VALID_UUID,
    athlete_id: VALID_UUID_2,
  };

  it("payload meso mínimo válido produce success: true", () => {
    const result = OrchestrateInputSchema.safeParse(validMesoPayload);
    expect(result.success).toBe(true);
  });

  it("payload meso sin mesocycle_id pero con periodization_id produce success: true", () => {
    // mesocycle_id is optional — the route resolves it from periodization_id.
    const { mesocycle_id: _, ...withoutMesoId } = validMesoPayload;
    const result = OrchestrateInputSchema.safeParse({
      ...withoutMesoId,
      periodization_id: VALID_UUID,
    });
    expect(result.success).toBe(true);
  });

  it("payload meso sin mesocycle_id ni periodization_id produce success: true en schema (validado en route)", () => {
    // Schema-level: both are optional. The route enforces the OR at runtime.
    const { mesocycle_id: _, ...withoutMesoId } = validMesoPayload;
    const result = OrchestrateInputSchema.safeParse(withoutMesoId);
    expect(result.success).toBe(true);
  });

  it("loading_pattern y phase_label son opcionales en meso", () => {
    const result = OrchestrateInputSchema.safeParse({
      ...validMesoPayload,
      loading_pattern: "3+1",
      phase_label: "base",
    });
    expect(result.success).toBe(true);
  });

  it("loading_pattern inválido produce success: false", () => {
    const result = OrchestrateInputSchema.safeParse({
      ...validMesoPayload,
      loading_pattern: "5+2",
    });
    expect(result.success).toBe(false);
  });
});

// ─── Input schema — micro ─────────────────────────────────────────────────────

describe("OrchestrateInputSchema — micro", () => {
  const validMicroPayload = {
    mode: "micro" as const,
    microcycle_id: VALID_UUID,
    athlete_id: VALID_UUID_2,
  };

  it("payload micro con persist: false es válido produce success: true", () => {
    const result = OrchestrateInputSchema.safeParse({
      ...validMicroPayload,
      persist: false,
    });
    expect(result.success).toBe(true);
    if (result.success && result.data.mode === "micro") {
      expect(result.data.persist).toBe(false);
    }
  });

  it("persist tiene default true si no se especifica", () => {
    const result = OrchestrateInputSchema.safeParse(validMicroPayload);
    expect(result.success).toBe(true);
    if (result.success && result.data.mode === "micro") {
      expect(result.data.persist).toBe(true);
    }
  });

  it("microcycle_id no-uuid produce success: false", () => {
    const result = OrchestrateInputSchema.safeParse({
      ...validMicroPayload,
      microcycle_id: "not-a-uuid",
    });
    expect(result.success).toBe(false);
  });
});

// ─── Input schema — discriminated union ───────────────────────────────────────

describe("OrchestrateInputSchema — mode inválido", () => {
  it("mode: 'unknown' falla la discriminatedUnion", () => {
    const result = OrchestrateInputSchema.safeParse({ mode: "unknown" });
    expect(result.success).toBe(false);
  });

  it("sin mode produce success: false", () => {
    const result = OrchestrateInputSchema.safeParse({
      athlete_id: VALID_UUID,
    });
    expect(result.success).toBe(false);
  });
});

// ─── Output schema — macro ────────────────────────────────────────────────────

describe("OrchestrateOutputSchema — macro", () => {
  const validMacroOutput = {
    mode: "macro" as const,
    periodization_id: VALID_UUID,
    proposal_id: null,
    proposed_mesocycles: [
      {
        phase_label: "base",
        start_date: "2026-01-01",
        end_date: "2026-04-30",
        duration_weeks: 17,
        loading_pattern: "4+1",
      },
      {
        phase_label: "build",
        start_date: "2026-05-01",
        end_date: "2026-09-30",
        duration_weeks: 22,
        loading_pattern: "3+1",
      },
    ],
    quality_score: 78,
    quality_breakdown: { ramp_rate: 90, taper_compliance: 85 },
    rationale: "Plan válido con 2 mesociclos propuestos.",
    warnings: [],
    executed_writes: [
      { table: "ai_plan_proposals", ids: [] },
    ],
  };

  it("output macro válido produce success: true", () => {
    const result = OrchestrateOutputSchema.safeParse(validMacroOutput);
    expect(result.success).toBe(true);
  });

  it("proposal_id puede ser null en output macro", () => {
    const result = OrchestrateOutputSchema.safeParse({
      ...validMacroOutput,
      proposal_id: null,
    });
    expect(result.success).toBe(true);
    if (result.success && result.data.mode === "macro") {
      expect(result.data.proposal_id).toBeNull();
    }
  });

  it("proposed_mesocycles puede ser null en output macro", () => {
    const result = OrchestrateOutputSchema.safeParse({
      ...validMacroOutput,
      proposed_mesocycles: null,
    });
    expect(result.success).toBe(true);
  });
});

// ─── Output schema — micro (dry_run) ─────────────────────────────────────────

describe("OrchestrateOutputSchema — micro", () => {
  const validMicroOutput = {
    mode: "micro" as const,
    microcycle_id: VALID_UUID,
    proposal_id: null,
    assignments: [
      {
        id: VALID_UUID_2,
        scheduled_date: "2026-09-07",
        workout_id: 42,
        planned_tss: 65,
        discipline_code: "natacion",
        zone_code: "Z2",
      },
    ],
    quality_score: 85,
    quality_breakdown: { tss_compliance: 90, session_count: 100 },
    rationale: "3 sesiones polarizadas.",
    warnings: [],
    executed_writes: [{ table: "workout_assignments", ids: [VALID_UUID_2] }],
    dry_run: false,
  };

  it("output micro con dry_run: true es válido", () => {
    const result = OrchestrateOutputSchema.safeParse({
      ...validMicroOutput,
      dry_run: true,
      executed_writes: [],
    });
    expect(result.success).toBe(true);
    if (result.success && result.data.mode === "micro") {
      expect(result.data.dry_run).toBe(true);
    }
  });

  it("assignments con campos nullable null produce success: true", () => {
    const result = OrchestrateOutputSchema.safeParse({
      ...validMicroOutput,
      assignments: [
        {
          id: VALID_UUID_2,
          scheduled_date: "2026-09-07",
          workout_id: null,
          planned_tss: null,
          discipline_code: null,
          zone_code: null,
        },
      ],
    });
    expect(result.success).toBe(true);
  });
});

// ─── Methodology modes (MacroInputSchema refined) ────────────────────────────

describe("MacroInputSchema — methodology modes", () => {
  const base = {
    mode: "macro" as const,
    athlete_id: VALID_UUID,
    periodization_name: "Temporada 2026-2027",
    start_date: "2026-09-01",
    end_date: "2027-05-31",
    ctl_actual: 42,
    ctl_objetivo: 75,
    goal_events: [validGoalEvent],
  };

  it("Modo A: solo methodology_id → success", () => {
    const result = MacroInputSchema.safeParse({
      ...base,
      methodology_id: VALID_UUID_2,
    });
    expect(result.success).toBe(true);
  });

  it("Modo B: solo methodology_description → success", () => {
    const result = MacroInputSchema.safeParse({
      ...base,
      methodology_description:
        "Entrenamiento polarizado: 80% volumen bajo Z2, 20% alta intensidad Z4-Z5. " +
        "Prioridad en recuperación activa los lunes.",
    });
    expect(result.success).toBe(true);
  });

  it("Modo C: ambos methodology_id + methodology_overrides → success", () => {
    const result = MacroInputSchema.safeParse({
      ...base,
      methodology_id: VALID_UUID_2,
      methodology_overrides:
        "Añadir sesiones de fuerza los martes. Reducir volumen en semanas de calor.",
    });
    expect(result.success).toBe(true);
  });

  it("Ninguno de los dos → error con mensaje claro", () => {
    const result = MacroInputSchema.safeParse(base);
    expect(result.success).toBe(false);
    if (!result.success) {
      const messages = result.error.issues.map((i) => i.message).join(" ");
      expect(messages).toMatch(/methodology_id|methodology_description|Provide/i);
    }
  });
});

// ─── Constants ────────────────────────────────────────────────────────────────

describe("constantes exportadas", () => {
  it("QUALITY_THRESHOLD_DEFAULT es 60", () => {
    expect(QUALITY_THRESHOLD_DEFAULT).toBe(60);
  });

  it("MAX_SESSIONS_PER_WEEK es 7", () => {
    expect(MAX_SESSIONS_PER_WEEK).toBe(7);
  });
});
