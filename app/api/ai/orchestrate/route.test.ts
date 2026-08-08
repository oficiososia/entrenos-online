/**
 * Integration tests for POST /api/ai/orchestrate
 *
 * Mocks:
 *   - @/lib/supabase/server → createClient (fake fluent supabase with auth.getUser)
 *   - @/lib/orchestrator/macro-pipeline → runMacroPipeline
 *   - @/lib/orchestrator/meso-pipeline  → runMesoPipeline
 *   - @/lib/orchestrator/micro-pipeline → runMicroPipeline
 *
 * Cases:
 *   1.  Modo macro válido → 200 + runMacroPipeline invocado una vez
 *   2.  Sin auth → 401
 *   3.  JSON inválido → 400 ValidationError
 *   4.  Schema falla (mode unknown) → 400 ValidationError
 *   5.  OrchestrateError 422 QualityGateFailed con extra → 422 con payload
 *   6.  OrchestrateError 504 AITimeout → 504
 *   7.  OrchestrateError 502 AIError con detail → 502
 *   8.  Idempotency-Key + body idéntico → segunda devuelve cache sin invocar pipeline
 *   9.  Idempotency-Key + body diferente → 409 IdempotencyConflict
 *   10. Modo macro cascade:true → invoca macro + meso(N) + micro(N×M), cascaded_meso presente
 *   11. Modo micro persist:false → 200 con dry_run:true
 *   12. Error genérico (no OrchestrateError) → 500
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

import { __resetRateLimitForTests } from "@/lib/rate-limit";

// ---------------------------------------------------------------------------
// Mocks — declared BEFORE importing the module under test
// ---------------------------------------------------------------------------

// Fake supabase controlled per-test
interface FakeUser { id: string }
let fakeUser: FakeUser | null = { id: "coach-abc" };

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: fakeUser },
        error: null,
      })),
    },
  })),
}));

// Pipeline mocks
const runMacroPipelineMock = vi.fn();
const runMesoPipelineMock = vi.fn();
const runMicroPipelineMock = vi.fn();

vi.mock("@/lib/orchestrator/macro-pipeline", () => ({
  runMacroPipeline: (...args: unknown[]) => runMacroPipelineMock(...args),
  resolveMacroInputFromDb: vi.fn(),
}));

vi.mock("@/lib/orchestrator/meso-pipeline", () => ({
  runMesoPipeline: (...args: unknown[]) => runMesoPipelineMock(...args),
}));

vi.mock("@/lib/orchestrator/micro-pipeline", () => ({
  runMicroPipeline: (...args: unknown[]) => runMicroPipelineMock(...args),
}));

// ---------------------------------------------------------------------------
// Import under test — AFTER vi.mock declarations
// ---------------------------------------------------------------------------

import { POST } from "./route";
import { OrchestrateError } from "@/lib/orchestrator/db-helpers";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const ATHLETE_UUID = "d1e2f3a4-0000-4000-a000-000000000001";
const MESO_UUID = "d1e2f3a4-0000-4000-a000-000000000002";
const MICRO_UUID = "d1e2f3a4-0000-4000-a000-000000000003";
const METHOD_UUID = "d1e2f3a4-0000-4000-a000-000000000004";
const EVENT_UUID = "d1e2f3a4-0000-4000-a000-000000000005";
const PERIO_UUID = "d1e2f3a4-0000-4000-a000-000000000006";
const MESO_OUT_1 = "d1e2f3a4-0000-4000-a000-000000000007";
const MESO_OUT_2 = "d1e2f3a4-0000-4000-a000-000000000008";
const MICRO_OUT_1 = "d1e2f3a4-0000-4000-a000-000000000009";
const MICRO_OUT_2 = "d1e2f3a4-0000-4000-a000-000000000010";
const ASSIGNMENT_1 = "d1e2f3a4-0000-4000-a000-000000000011";

/** Minimal valid macro request body — uses periodization_id mode (DB-derivation) */
function macroBody(overrides: Record<string, unknown> = {}) {
  return {
    mode: "macro",
    athlete_id: ATHLETE_UUID,
    periodization_id: PERIO_UUID,
    ...overrides,
  };
}

/** Minimal valid meso request body */
function mesoBody(overrides: Record<string, unknown> = {}) {
  return {
    mode: "meso",
    mesocycle_id: MESO_UUID,
    athlete_id: ATHLETE_UUID,
    cascade: false,
    ...overrides,
  };
}

/** Minimal valid micro request body */
function microBody(overrides: Record<string, unknown> = {}) {
  return {
    mode: "micro",
    microcycle_id: MICRO_UUID,
    athlete_id: ATHLETE_UUID,
    persist: true,
    ...overrides,
  };
}

/** Default macro pipeline output — generation only (pending, no materialization) */
function macroOutput(overrides: Record<string, unknown> = {}) {
  return {
    mode: "macro",
    proposal_id: null,
    periodization_id: PERIO_UUID,
    proposed_mesocycles: [
      {
        phase_label: "base",
        start_date: "2026-01-01",
        end_date: "2026-04-30",
        duration_weeks: 17,
        loading_pattern: "4+1",
      },
    ],
    quality_score: 78,
    quality_breakdown: { ramp_rate: 90 },
    rationale: "Test rationale",
    warnings: [],
    executed_writes: [
      { table: "ai_plan_proposals", ids: [] },
    ],
    ...overrides,
  };
}

/** Default meso pipeline output */
function mesoOutput(mesoId: string, overrides: Record<string, unknown> = {}) {
  return {
    mode: "meso",
    mesocycle_id: mesoId,
    microcycle_ids: [MICRO_OUT_1, MICRO_OUT_2],
    week_slots: [
      { week_number: 1, microcycle_id: MICRO_OUT_1, type: "CARGA", target_tss: 300, intensity_multiplier: 0.8 },
      { week_number: 2, microcycle_id: MICRO_OUT_2, type: "REC",   target_tss: 150, intensity_multiplier: 0.5 },
    ],
    rationale: "Meso rationale",
    warnings: [],
    executed_writes: [{ table: "microcycles", ids: [MICRO_OUT_1, MICRO_OUT_2] }],
    ...overrides,
  };
}

/** Default micro pipeline output */
function microOutput(microId: string, overrides: Record<string, unknown> = {}) {
  return {
    mode: "micro",
    microcycle_id: microId,
    assignments: [
      {
        id: ASSIGNMENT_1,
        scheduled_date: "2026-09-07",
        workout_id: 42,
        planned_tss: 65,
        discipline_code: "natacion",
        zone_code: "Z2",
      },
    ],
    rationale: "Micro rationale",
    warnings: [],
    executed_writes: [{ table: "workout_assignments", ids: [ASSIGNMENT_1] }],
    dry_run: false,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Request factory
// ---------------------------------------------------------------------------

function makeRequest(
  body: unknown,
  opts: { invalidJson?: boolean; idempotencyKey?: string } = {},
): Request {
  const headers: Record<string, string> = {};
  if (!opts.invalidJson) headers["content-type"] = "application/json";
  if (opts.idempotencyKey) headers["Idempotency-Key"] = opts.idempotencyKey;

  return new Request("http://localhost/api/ai/orchestrate", {
    method: "POST",
    body: opts.invalidJson ? "{ not valid json" : JSON.stringify(body),
    headers,
  });
}

// ---------------------------------------------------------------------------
// beforeEach: reset mocks + restore auth
// ---------------------------------------------------------------------------

beforeEach(async () => {
  fakeUser = { id: "coach-abc" };
  // El rate-limit es un Map a nivel de módulo: sin resetear, las >10 llamadas
  // de este fichero (mismo user) chocarían con la ventana de 10/min.
  __resetRateLimitForTests();
  runMacroPipelineMock.mockReset();
  runMesoPipelineMock.mockReset();
  runMicroPipelineMock.mockReset();
  // Reset resolveMacroInputFromDb mock so call count starts fresh each test
  const { resolveMacroInputFromDb } = await import("@/lib/orchestrator/macro-pipeline");
  vi.mocked(resolveMacroInputFromDb).mockReset();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("POST /api/ai/orchestrate", () => {
  // ── 1. Modo macro válido ──────────────────────────────────────────────────

  it("1. modo macro válido → 200 + runMacroPipeline invocado una vez", async () => {
    runMacroPipelineMock.mockResolvedValueOnce(macroOutput());

    const res = await POST(makeRequest(macroBody()));
    expect(res.status).toBe(200);

    const json = await res.json() as { mode: string; proposed_mesocycles: unknown[] | null };
    expect(json.mode).toBe("macro");
    // proposed_mesocycles is the structure returned on generation (not yet materialized)
    expect(json.proposed_mesocycles === null || Array.isArray(json.proposed_mesocycles)).toBe(true);

    expect(runMacroPipelineMock).toHaveBeenCalledTimes(1);
    expect(runMesoPipelineMock).not.toHaveBeenCalled();
    expect(runMicroPipelineMock).not.toHaveBeenCalled();
  });

  // ── 2. Sin auth → 401 ────────────────────────────────────────────────────

  it("2. sin auth → 401", async () => {
    fakeUser = null;

    const res = await POST(makeRequest(macroBody()));
    expect(res.status).toBe(401);

    const json = await res.json() as { error: string };
    expect(json.error).toBe("Unauthorized");

    expect(runMacroPipelineMock).not.toHaveBeenCalled();
  });

  // ── 3. JSON inválido → 400 ────────────────────────────────────────────────

  it("3. JSON inválido → 400 ValidationError", async () => {
    const res = await POST(makeRequest(null, { invalidJson: true }));
    expect(res.status).toBe(400);

    const json = await res.json() as { error: string };
    expect(json.error).toBe("ValidationError");
  });

  // ── 4. Schema falla → 400 ────────────────────────────────────────────────

  it("4. mode desconocido → 400 ValidationError", async () => {
    const res = await POST(makeRequest({ mode: "unknown_mode" }));
    expect(res.status).toBe(400);

    const json = await res.json() as { error: string };
    expect(json.error).toBe("ValidationError");
  });

  it("4b. macro sin athlete_id → 400 ValidationError", async () => {
    const body = macroBody();
    delete (body as Record<string, unknown>).athlete_id;

    const res = await POST(makeRequest(body));
    expect(res.status).toBe(400);

    const json = await res.json() as { error: string };
    expect(json.error).toBe("ValidationError");
  });

  // ── 5. OrchestrateError 422 QualityGateFailed + extra ────────────────────

  it("5. OrchestrateError 422 QualityGateFailed incluye quality_score", async () => {
    runMacroPipelineMock.mockRejectedValueOnce(
      new OrchestrateError(422, "QualityGateFailed", undefined, {
        quality_score: 42,
        threshold: 60,
        warnings: ["Week 3: ramp too high"],
      }),
    );

    const res = await POST(makeRequest(macroBody()));
    expect(res.status).toBe(422);

    const json = await res.json() as {
      error: string;
      quality_score: number;
      threshold: number;
      warnings: string[];
    };
    expect(json.error).toBe("QualityGateFailed");
    expect(json.quality_score).toBe(42);
    expect(json.threshold).toBe(60);
    expect(Array.isArray(json.warnings)).toBe(true);
  });

  // ── 6. OrchestrateError 504 AITimeout ────────────────────────────────────

  it("6. OrchestrateError 504 AITimeout → 504", async () => {
    runMacroPipelineMock.mockRejectedValueOnce(
      new OrchestrateError(504, "AITimeout"),
    );

    const res = await POST(makeRequest(macroBody()));
    expect(res.status).toBe(504);

    const json = await res.json() as { error: string };
    expect(json.error).toBe("AITimeout");
  });

  // ── 7. OrchestrateError 502 AIError con detail ────────────────────────────

  it("7. OrchestrateError 502 AIError → 502 con detail", async () => {
    runMacroPipelineMock.mockRejectedValueOnce(
      new OrchestrateError(502, "AIError", "generateObject failed"),
    );

    const res = await POST(makeRequest(macroBody()));
    expect(res.status).toBe(502);

    const json = await res.json() as { error: string; detail: string };
    expect(json.error).toBe("AIError");
    expect(json.detail).toBe("generateObject failed");
  });

  // ── 8. Idempotency: mismo key + body idéntico → cache ────────────────────

  it("8. Idempotency-Key + body idéntico → segunda llamada usa cache, pipeline no invocado de nuevo", async () => {
    runMacroPipelineMock.mockResolvedValue(macroOutput());

    const idemKey = `idem-test-${Date.now()}-8`;
    const body = macroBody();

    // First call
    const res1 = await POST(makeRequest(body, { idempotencyKey: idemKey }));
    expect(res1.status).toBe(200);
    expect(runMacroPipelineMock).toHaveBeenCalledTimes(1);

    runMacroPipelineMock.mockReset();

    // Second call — same key, same body
    const res2 = await POST(makeRequest(body, { idempotencyKey: idemKey }));
    expect(res2.status).toBe(200);

    // Pipeline must NOT have been called again
    expect(runMacroPipelineMock).not.toHaveBeenCalled();

    // Responses should match
    const json1 = await res1.json() as Record<string, unknown>;
    const json2 = await res2.json() as Record<string, unknown>;
    expect(json2.mode).toBe(json1.mode);
    expect(json2.periodization_id).toBe(json1.periodization_id);
  });

  // ── 9. Idempotency: mismo key + body diferente → 409 ─────────────────────

  it("9. Idempotency-Key + body diferente → 409 IdempotencyConflict", async () => {
    runMacroPipelineMock.mockResolvedValue(macroOutput());

    const idemKey = `idem-test-${Date.now()}-9`;

    // First call
    const res1 = await POST(makeRequest(macroBody({ ctl_actual: 40 }), { idempotencyKey: idemKey }));
    expect(res1.status).toBe(200);

    // Second call — same key, different body (ctl_actual changed)
    const res2 = await POST(makeRequest(macroBody({ ctl_actual: 55 }), { idempotencyKey: idemKey }));
    expect(res2.status).toBe(409);

    const json = await res2.json() as { error: string };
    expect(json.error).toBe("IdempotencyConflict");
  });

  // ── 10. Macro mode → single pipeline call, no cascade (Sprint 2: cascade removed) ──
  //
  // Cascade was removed in Sprint 2. Generation is phase-by-phase:
  // macro → accept → meso → accept → micro. Each mode is a separate request.

  it('10. macro mode → 200 + runMacroPipeline invocado una vez, sin cascaded_meso', async () => {
    runMacroPipelineMock.mockResolvedValueOnce(macroOutput());

    const res = await POST(makeRequest(macroBody()));
    expect(res.status).toBe(200);

    const json = await res.json() as { mode: string; cascaded_meso?: unknown };
    expect(json.mode).toBe('macro');
    // Cascade removed in Sprint 2 — no cascaded_meso in response
    expect(json.cascaded_meso).toBeUndefined();

    expect(runMacroPipelineMock).toHaveBeenCalledTimes(1);
    expect(runMesoPipelineMock).not.toHaveBeenCalled();
    expect(runMicroPipelineMock).not.toHaveBeenCalled();
  });

  // ── 11. Modo micro persist:false → dry_run:true ───────────────────────────

  it("11. micro persist:false → 200 con dry_run:true", async () => {
    runMicroPipelineMock.mockResolvedValueOnce(microOutput(MICRO_UUID, { dry_run: true, executed_writes: [] }));

    const res = await POST(makeRequest(microBody({ persist: false })));
    expect(res.status).toBe(200);

    const json = await res.json() as { mode: string; dry_run: boolean };
    expect(json.mode).toBe("micro");
    expect(json.dry_run).toBe(true);

    expect(runMicroPipelineMock).toHaveBeenCalledTimes(1);
    const microCallArg = runMicroPipelineMock.mock.calls[0]?.[0] as { persist: boolean };
    expect(microCallArg.persist).toBe(false);
  });

  // ── 12. Error genérico → 500 ─────────────────────────────────────────────

  it("12. error genérico (no OrchestrateError) → 500", async () => {
    runMacroPipelineMock.mockRejectedValueOnce(new Error("Unexpected kaboom"));

    const res = await POST(makeRequest(macroBody()));
    expect(res.status).toBe(500);

    const json = await res.json() as { error: string };
    expect(json.error).toBe("InternalError");
  });

  // ── Additional: meso mode without cascade ─────────────────────────────────

  it("meso mode (no cascade) → 200 + runMesoPipeline invocado una vez", async () => {
    runMesoPipelineMock.mockResolvedValueOnce(mesoOutput(MESO_UUID));

    const res = await POST(makeRequest(mesoBody()));
    expect(res.status).toBe(200);

    const json = await res.json() as { mode: string };
    expect(json.mode).toBe("meso");

    expect(runMesoPipelineMock).toHaveBeenCalledTimes(1);
    expect(runMacroPipelineMock).not.toHaveBeenCalled();
    expect(runMicroPipelineMock).not.toHaveBeenCalled();
  });

  // ── Additional: phase_lock error → meso_not_accepted ──
  // Sprint 2: cascade removed. Phase lock OrchestrateError bubbles up as 409.

  it('409 meso_not_accepted → error meso_not_accepted devuelto por el pipeline', async () => {
    const { OrchestrateError } = await import('@/lib/orchestrator/db-helpers');
    runMesoPipelineMock.mockRejectedValueOnce(
      new OrchestrateError(409, 'meso_not_accepted', 'Accept the meso proposal first'),
    );

    const res = await POST(makeRequest(mesoBody()));
    expect(res.status).toBe(409);

    const json = await res.json() as { error: string };
    expect(json.error).toBe('meso_not_accepted');

    expect(runMesoPipelineMock).toHaveBeenCalledTimes(1);
    expect(runMicroPipelineMock).not.toHaveBeenCalled();
  });

  // ── Additional: OrchestrateError 403 Forbidden ───────────────────────────

  it("OrchestrateError 403 Forbidden → 403", async () => {
    runMacroPipelineMock.mockRejectedValueOnce(
      new OrchestrateError(403, "Forbidden", "Coach does not own this athlete"),
    );

    const res = await POST(makeRequest(macroBody()));
    expect(res.status).toBe(403);

    const json = await res.json() as { error: string; detail: string };
    expect(json.error).toBe("Forbidden");
    expect(json.detail).toBe("Coach does not own this athlete");
  });

  // ── Additional: OrchestrateError 404 NotFound ────────────────────────────

  it("OrchestrateError 404 NotFound → 404", async () => {
    runMacroPipelineMock.mockRejectedValueOnce(
      new OrchestrateError(404, "NotFound", "Athlete not found"),
    );

    const res = await POST(makeRequest(macroBody()));
    expect(res.status).toBe(404);
  });

  // ── Additional: OrchestrateError 409 AssignmentsExist ────────────────────

  it("OrchestrateError 409 AssignmentsExist → 409", async () => {
    runMicroPipelineMock.mockRejectedValueOnce(
      new OrchestrateError(409, "AssignmentsExist", "Microcycle already has assignments"),
    );

    const res = await POST(makeRequest(microBody()));
    expect(res.status).toBe(409);

    const json = await res.json() as { error: string };
    expect(json.error).toBe("AssignmentsExist");
  });

  // ── macro con periodization_id → modo derivación DB ──────────────────────

  it("macro con periodization_id → resolveMacroInputFromDb llamado, luego runMacroPipeline", async () => {
    const { resolveMacroInputFromDb } = await import("@/lib/orchestrator/macro-pipeline");
    const resolveMock = vi.mocked(resolveMacroInputFromDb);

    const resolvedInput = {
      mode: "macro" as const,
      athlete_id: ATHLETE_UUID,
      periodization_id: PERIO_UUID,
      periodization_name: "Plan DB 2026",
      start_date: "2026-01-01",
      end_date: "2026-09-30",
      ctl_actual: 55,
      ctl_objetivo: 63,
      goal_events: [
        { id: "ev-aaaa", event_date: "2026-09-15", priority: "A" as const, distance: "70.3" as const },
      ],
      methodology_id: "method-db-uuid",
      quality_threshold: 60,
    };

    resolveMock.mockResolvedValueOnce(resolvedInput);
    runMacroPipelineMock.mockResolvedValueOnce(macroOutput());

    const body = {
      mode: "macro",
      athlete_id: ATHLETE_UUID,
      periodization_id: PERIO_UUID,
    };

    const res = await POST(makeRequest(body));
    expect(res.status).toBe(200);

    const json = await res.json() as { mode: string };
    expect(json.mode).toBe("macro");

    expect(resolveMock).toHaveBeenCalledTimes(1);
    expect(resolveMock.mock.calls[0]![1]).toBe(PERIO_UUID); // periodizationId arg
    expect(runMacroPipelineMock).toHaveBeenCalledTimes(1);
    expect(runMacroPipelineMock.mock.calls[0]![0]).toEqual(resolvedInput);
  });

  it("macro con periodization_id → NoGoalEvents → 422", async () => {
    const { resolveMacroInputFromDb } = await import("@/lib/orchestrator/macro-pipeline");
    const resolveMock = vi.mocked(resolveMacroInputFromDb);

    resolveMock.mockRejectedValueOnce(
      new OrchestrateError(422, "NoGoalEvents", "La periodización no tiene eventos objetivo"),
    );

    const body = { mode: "macro", athlete_id: ATHLETE_UUID, periodization_id: PERIO_UUID };
    const res = await POST(makeRequest(body));
    expect(res.status).toBe(422);

    const json = await res.json() as { error: string; detail: string };
    expect(json.error).toBe("NoGoalEvents");
    expect(json.detail).toContain("eventos objetivo");

    expect(runMacroPipelineMock).not.toHaveBeenCalled();
  });

  it("macro sin periodization_id ni campos directos → 400 ValidationError", async () => {
    const body = { mode: "macro", athlete_id: ATHLETE_UUID };
    const res = await POST(makeRequest(body));
    expect(res.status).toBe(400);

    const json = await res.json() as { error: string };
    expect(json.error).toBe("ValidationError");
  });
});
