/**
 * Tests for ai-proposal-actions.ts (D4.3 Sprint 1.2).
 *
 * We mock:
 *   - requireUser → returns { id: "coach-123" }
 *   - createClient → returns a fake SupabaseClient
 *   - callMicroCommit → vi.fn()
 *   - revalidatePath → vi.fn()
 *
 * Covered:
 *   1. acceptAiProposal — fetches proposal, calls callMicroCommit, updates coach_decision
 *   2. rejectAiProposal — updates coach_decision to "rejected" with reason
 *   3. editAndAcceptAiProposal — merges edits, calls callMicroCommit, marks accepted_with_edits
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// ---------------------------------------------------------------------------
// Mocks (hoisted)
// ---------------------------------------------------------------------------

vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(async () => ({ id: "coach-123" })),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/orchestrator/db-helpers", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/orchestrator/db-helpers")>();
  return {
    ...real,
    callMicroCommit: vi.fn(),
    callMesoCommit: vi.fn(),
    callMacroMaterialize: vi.fn(),
  };
});

vi.mock("@/lib/periodization/seed-plan-volume-core", () => ({
  seedPlanVolumeCore: vi.fn(async () => ({ ok: true })),
}));

/**
 * Cliente Supabase inyectable. `vi.mock` se iza por encima de los imports, así
 * que el estado compartido tiene que crearse con `vi.hoisted`.
 */
const supabaseRef = vi.hoisted(() => ({ client: null as unknown }));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => supabaseRef.client),
}));

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

const PROPOSAL_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const MICRO_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const MESO_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const PERIO_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

const sampleProposal = {
  id: PROPOSAL_ID,
  coach_decision: "pending",
  mesocycle_id: MESO_ID,
  athlete_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  proposed_assignments: [
    { scheduled_date: "2026-06-09", workout_id: 101, planned_tss: 60 },
    { scheduled_date: "2026-06-10", workout_id: 202, planned_tss: 80 },
  ],
  input_snapshot: {
    microcycle_id: MICRO_ID,
    microcycle_type: "CARGA",
    target_tss: 400,
    week_start: "2026-06-09",
    methodology_code: "polarizado",
  },
};

// ---------------------------------------------------------------------------
// Fake Supabase builder
// ---------------------------------------------------------------------------

/**
 * El fake tiene que ser CHAINABLE y a la vez AWAITABLE, porque el código real
 * usa las dos formas: `.select().eq().single()` (encadena y luego resuelve) y
 * `.update().eq()` (resuelve en el propio `.eq()`). La versión anterior hacía
 * que `.eq()` devolviese una Promise, así que `.eq().single()` reventaba — por
 * eso ningún test llamaba a las actions de verdad y todos eran tautológicos.
 * Ahora el eslabón es un thenable: se puede seguir encadenando o esperar.
 */
function makeFakeSupabase(proposal: typeof sampleProposal | null = sampleProposal) {
  const updatedRows: unknown[] = [];

  const makeChain = (resolveWith: unknown) => {
    const settled = { data: null as unknown, error: null as unknown };
    const chain: Record<string, unknown> = {};
    const methods = ["select", "eq", "in", "update", "insert", "order", "limit"];
    for (const m of methods) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      chain[m] = (..._args: any[]) => {
        if (m === "update") updatedRows.push(_args[0]);
        return chain;
      };
    }
    chain.single = () => Promise.resolve({ data: resolveWith, error: null });
    chain.maybeSingle = () => Promise.resolve({ data: resolveWith, error: null });
    // Thenable: `await chain` resuelve como una query sin filas.
    chain.then = (
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      onOk: (v: any) => unknown,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      onErr?: (e: any) => unknown,
    ) => Promise.resolve({ ...settled, count: 0 }).then(onOk, onErr);
    return chain;
  };

  return {
    from: (table: string) => {
      if (table === "ai_plan_proposals") {
        return makeChain(proposal);
      }
      return makeChain(null);
    },
    _updatedRows: updatedRows,
  };
}

// ---------------------------------------------------------------------------
// Import after mocks
// ---------------------------------------------------------------------------

import { acceptAiProposal, rejectAiProposal, editAndAcceptAiProposal } from "./ai-proposal-actions";
import { callMicroCommit, callMacroMaterialize } from "@/lib/orchestrator/db-helpers";

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("acceptAiProposal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    supabaseRef.client = makeFakeSupabase();
    vi.mocked(callMicroCommit).mockResolvedValue({ assignment_ids: ["id1", "id2"] });
  });

  it("calls callMicroCommit with the proposal assignments and microcycle_id", async () => {
    vi.mocked(callMicroCommit).mockResolvedValueOnce({ assignment_ids: ["id1"] });

    await acceptAiProposal(PROPOSAL_ID);

    // La aserción de verdad: la action LLAMA al commit, con el microciclo del
    // input_snapshot y las asignaciones propuestas tal cual.
    expect(callMicroCommit).toHaveBeenCalledTimes(1);
    expect(vi.mocked(callMicroCommit).mock.calls[0]![1]).toMatchObject({
      p_coach_id: "coach-123",
      p_microcycle_id: MICRO_ID,
      p_assignments: sampleProposal.proposed_assignments,
    });
  });

  it("marca la propuesta como 'accepted' tras commitear", async () => {
    vi.mocked(callMicroCommit).mockResolvedValueOnce({ assignment_ids: ["id1"] });
    const fx = supabaseRef.client as ReturnType<typeof makeFakeSupabase>;

    await acceptAiProposal(PROPOSAL_ID);

    expect(fx._updatedRows).toContainEqual(
      expect.objectContaining({ coach_decision: "accepted" }),
    );
  });

  it("una propuesta YA decidida no se vuelve a commitear", async () => {
    supabaseRef.client = makeFakeSupabase({ ...sampleProposal, coach_decision: "accepted" });

    await expect(acceptAiProposal(PROPOSAL_ID)).rejects.toThrow(/ya fue decidida/);
    expect(callMicroCommit).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Guarda anti-borrado del macro (FAIL-CLOSED)
//
// Aceptar un macro llama a orchestrate_macro_materialize, que BORRA los
// mesociclos de la periodización — y con el DELETE CASCADE se van microciclos,
// sesiones, la Foto entera (microcycle_plan_volume, microcycle_zone_targets) y
// los objetivos de bloque (mesocycle_discipline_intent, coach_block_*).
//
// La guarda tenía dos agujeros fail-OPEN:
//   A) si la query de conteo de sesiones fallaba (doble filtro anidado de
//      PostgREST, frágil ante RLS/statement_timeout 57014), la condición era
//      `false` y se materializaba SIN pedir confirmación.
//   B) un plan con mesociclos/foto/objetivos pero 0 sesiones no disparaba
//      ningún diálogo: se borraba en silencio.
// ---------------------------------------------------------------------------

const MACRO_PROPOSAL = {
  id: PROPOSAL_ID,
  coach_decision: "pending",
  input_snapshot: { mode: "macro", periodization_id: PERIO_ID },
  proposed_assignments: null,
};

/** Eslabón de query encadenable Y awaitable (`.select().eq()` y `.eq().single()`). */
function makeLink(result: Record<string, unknown>) {
  const link = {
    select: () => link,
    eq: () => link,
    single: async () => result,
    then: (
      resolve: (v: Record<string, unknown>) => unknown,
      reject?: (e: unknown) => unknown,
    ) => Promise.resolve(result).then(resolve, reject),
  };
  return link;
}

function makeMacroSupabase(opts: {
  mesoCount?: number | null;
  mesoError?: unknown;
  assignmentCount?: number | null;
  assignmentError?: unknown;
}) {
  return {
    from: (table: string) => {
      if (table === "ai_plan_proposals") {
        return makeLink({ data: MACRO_PROPOSAL, error: null });
      }
      if (table === "mesocycles") {
        return makeLink({
          count: opts.mesoCount ?? null,
          error: opts.mesoError ?? null,
        });
      }
      if (table === "workout_assignments") {
        return makeLink({
          count: opts.assignmentCount ?? null,
          error: opts.assignmentError ?? null,
        });
      }
      return makeLink({ data: null, error: null });
    },
  };
}

const TIMEOUT_ERROR = {
  code: "57014",
  message: "canceling statement due to statement timeout",
};

describe("acceptAiProposal — macro: guarda anti-borrado fail-closed", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(callMacroMaterialize).mockResolvedValue(undefined as never);
  });

  // ── AGUJERO A: la query de conteo de sesiones falla ──────────────────────

  it("A) si el conteo de sesiones FALLA, pide confirmación en vez de materializar", async () => {
    supabaseRef.client = makeMacroSupabase({
      mesoCount: 0,
      assignmentError: TIMEOUT_ERROR,
    });

    const result = await acceptAiProposal(PROPOSAL_ID);

    expect(result).toMatchObject({ needsConfirmation: true, countsUncertain: true });
    expect(callMacroMaterialize).not.toHaveBeenCalled();
  });

  it("A) si el conteo de sesiones falla CON mesociclos existentes, también pide confirmación", async () => {
    supabaseRef.client = makeMacroSupabase({
      mesoCount: 9,
      assignmentError: TIMEOUT_ERROR,
    });

    const result = await acceptAiProposal(PROPOSAL_ID);

    expect(result).toMatchObject({
      needsConfirmation: true,
      mesocycleCount: 9,
      countsUncertain: true,
    });
    expect(callMacroMaterialize).not.toHaveBeenCalled();
  });

  it("A) si el conteo de mesociclos falla, pide confirmación", async () => {
    supabaseRef.client = makeMacroSupabase({
      mesoError: TIMEOUT_ERROR,
      assignmentCount: 0,
    });

    const result = await acceptAiProposal(PROPOSAL_ID);

    expect(result).toMatchObject({ needsConfirmation: true, countsUncertain: true });
    expect(callMacroMaterialize).not.toHaveBeenCalled();
  });

  it("A) un `count` nulo sin error tampoco es prueba de que esté vacío", async () => {
    supabaseRef.client = makeMacroSupabase({
      mesoCount: null,
      assignmentCount: null,
    });

    const result = await acceptAiProposal(PROPOSAL_ID);

    expect(result).toMatchObject({ needsConfirmation: true, countsUncertain: true });
    expect(callMacroMaterialize).not.toHaveBeenCalled();
  });

  // ── AGUJERO B: hay estructura pero aún no hay sesiones ───────────────────

  it("B) con mesociclos pero 0 sesiones, pide confirmación (antes borraba en silencio)", async () => {
    supabaseRef.client = makeMacroSupabase({
      mesoCount: 7,
      assignmentCount: 0,
    });

    const result = await acceptAiProposal(PROPOSAL_ID);

    expect(result).toMatchObject({
      needsConfirmation: true,
      mesocycleCount: 7,
      assignmentCount: 0,
      countsUncertain: false,
    });
    expect(callMacroMaterialize).not.toHaveBeenCalled();
  });

  it("B) con mesociclos Y sesiones, pide confirmación con ambos conteos", async () => {
    supabaseRef.client = makeMacroSupabase({
      mesoCount: 9,
      assignmentCount: 112,
    });

    const result = await acceptAiProposal(PROPOSAL_ID);

    expect(result).toMatchObject({
      needsConfirmation: true,
      mesocycleCount: 9,
      assignmentCount: 112,
      countsUncertain: false,
    });
    expect(callMacroMaterialize).not.toHaveBeenCalled();
  });

  // ── La única vía sin confirmación ────────────────────────────────────────

  it("materializa sin preguntar SOLO si se prueba que no hay nada que perder", async () => {
    supabaseRef.client = makeMacroSupabase({
      mesoCount: 0,
      assignmentCount: 0,
    });

    const result = await acceptAiProposal(PROPOSAL_ID);

    expect(result).toBeUndefined();
    expect(callMacroMaterialize).toHaveBeenCalledTimes(1);
  });

  it("con confirmedReplace=true materializa aunque haya estructura", async () => {
    supabaseRef.client = makeMacroSupabase({
      mesoCount: 9,
      assignmentCount: 112,
    });

    const result = await acceptAiProposal(PROPOSAL_ID, true);

    expect(result).toBeUndefined();
    expect(callMacroMaterialize).toHaveBeenCalledTimes(1);
  });
});

describe("rejectAiProposal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    supabaseRef.client = makeFakeSupabase();
  });

  it("escribe coach_decision='rejected' con el motivo que da el coach", async () => {
    const fx = supabaseRef.client as ReturnType<typeof makeFakeSupabase>;

    await rejectAiProposal(PROPOSAL_ID, "demasiada intensidad para esta semana");

    expect(fx._updatedRows).toContainEqual(
      expect.objectContaining({
        coach_decision: "rejected",
        coach_feedback: "demasiada intensidad para esta semana",
      }),
    );
  });

  it("sin motivo, rechaza igual y el feedback queda null (no cadena vacía)", async () => {
    const fx = supabaseRef.client as ReturnType<typeof makeFakeSupabase>;

    await rejectAiProposal(PROPOSAL_ID);

    const row = fx._updatedRows.find(
      (r): r is Record<string, unknown> =>
        typeof r === "object" && r !== null && "coach_decision" in r,
    );
    expect(row?.coach_decision).toBe("rejected");
    expect(row?.coach_feedback).toBeNull();
  });
});

describe("editAndAcceptAiProposal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    supabaseRef.client = makeFakeSupabase();
    vi.mocked(callMicroCommit).mockResolvedValue({ assignment_ids: ["id1", "id2"] });
  });

  /**
   * Antes este test reimplementaba el merge DENTRO del propio test y se afirmaba
   * sobre su copia: `editAndAcceptAiProposal` no se llamaba en ninguna línea, así
   * que estaba verde aunque el merge real se borrase. Ahora se comprueba el
   * payload que la action entrega a `callMicroCommit`.
   */
  it("aplica las ediciones por fecha y commitea el resultado (lo no editado va intacto)", async () => {
    await editAndAcceptAiProposal(PROPOSAL_ID, [
      { scheduled_date: "2026-06-09", workout_id: 999, planned_tss: 55 },
    ]);

    expect(callMicroCommit).toHaveBeenCalledTimes(1);
    const payload = vi.mocked(callMicroCommit).mock.calls[0]![1] as {
      p_microcycle_id: string;
      p_assignments: Array<{ scheduled_date: string; workout_id: number; planned_tss: number }>;
    };
    expect(payload.p_microcycle_id).toBe(MICRO_ID);
    expect(payload.p_assignments).toEqual([
      { scheduled_date: "2026-06-09", workout_id: 999, planned_tss: 55 },
      { scheduled_date: "2026-06-10", workout_id: 202, planned_tss: 80 },
    ]);
  });

  it("una edición parcial solo pisa el campo que trae (workout_id sin tss)", async () => {
    await editAndAcceptAiProposal(PROPOSAL_ID, [
      { scheduled_date: "2026-06-10", workout_id: 777 },
    ]);

    const payload = vi.mocked(callMicroCommit).mock.calls[0]![1] as {
      p_assignments: Array<{ scheduled_date: string; workout_id: number; planned_tss: number }>;
    };
    expect(payload.p_assignments[1]).toEqual({
      scheduled_date: "2026-06-10",
      workout_id: 777,
      planned_tss: 80, // el tss propuesto por la IA sobrevive
    });
  });

  it("marca la propuesta como 'accepted_with_edits', no como 'accepted'", async () => {
    const fx = supabaseRef.client as ReturnType<typeof makeFakeSupabase>;

    await editAndAcceptAiProposal(PROPOSAL_ID, [
      { scheduled_date: "2026-06-09", workout_id: 999 },
    ]);

    expect(fx._updatedRows).toContainEqual(
      expect.objectContaining({ coach_decision: "accepted_with_edits" }),
    );
  });

  it("solo vale para propuestas micro: un macro se rechaza sin commitear", async () => {
    supabaseRef.client = makeFakeSupabase({
      ...sampleProposal,
      input_snapshot: {
        ...sampleProposal.input_snapshot,
        mode: "macro",
      } as typeof sampleProposal.input_snapshot,
    });

    await expect(editAndAcceptAiProposal(PROPOSAL_ID, [])).rejects.toThrow(/only supported for micro/);
    expect(callMicroCommit).not.toHaveBeenCalled();
  });
});
