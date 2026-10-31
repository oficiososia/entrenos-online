/**
 * Tests de las server actions del barrido a nivel de PLAN:
 *
 *  - acceptAllProposalBatches — bucle server-side sobre la RPC atómica
 *    accept_batch_atomic (vía acceptProposalBatch) con continue-on-error,
 *    clasificación de lotes vacíos, dedupe y revalidación defensiva.
 *  - rejectProposalsBulk — UPDATE masivo con las MISMAS guardas que
 *    rejectProposal (user_id + status='pending'): propone-no-pisa a nivel SQL.
 *
 * Mocks: mismo patrón de supabase inyectable (vi.hoisted + createClient
 * mockeado devolviendo un cliente fake con chains grabadoras) que
 * ai-proposal-actions.test.ts.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// ---------------------------------------------------------------------------
// Mocks (hoisted)
// ---------------------------------------------------------------------------

vi.mock("@/lib/auth", () => ({
  requireCoach: vi.fn(async () => ({ id: "coach-1" })),
  requireCoachPage: vi.fn(async () => ({ id: "coach-1" })),
  getCurrentCoach: vi.fn(async () => ({ id: "coach-1" })),
  requireUser: vi.fn(async () => ({ id: "coach-1" })),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/logger", () => ({
  logEvent: vi.fn(),
}));

vi.mock("@/lib/library/variation-cache", () => ({
  generateAllVariations: vi.fn(async () => undefined),
}));

vi.mock("@/lib/planning/family-progress", () => ({
  updateFamilyProgress: vi.fn(async () => undefined),
}));

/**
 * Cliente Supabase inyectable. `vi.mock` se iza por encima de los imports,
 * así que el estado compartido tiene que crearse con `vi.hoisted`.
 */
const supabaseRef = vi.hoisted(() => ({ client: null as unknown }));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => supabaseRef.client),
}));

// ---------------------------------------------------------------------------
// Import after mocks
// ---------------------------------------------------------------------------

import {
  acceptAllProposalBatches,
  rejectProposalsBulk,
} from "./proposals-actions";
import { revalidatePath } from "next/cache";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const B1 = "11111111-1111-4111-8111-111111111111";
const B2 = "22222222-2222-4222-8222-222222222222";
const B3 = "33333333-3333-4333-8333-333333333333";
const P1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const P2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const PERIO = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

// ---------------------------------------------------------------------------
// Fake Supabase — chains grabadoras con respuesta configurable por query
// ---------------------------------------------------------------------------

interface TableCall {
  table: string;
  ops: Array<{ m: string; args: unknown[] }>;
}

type FakeResponse = { data: unknown; error: { message: string } | null };

function makeFakeSupabase(opts: {
  /** Respuesta por llamada RPC (fn + args). */
  rpc?: (fn: string, args: Record<string, unknown>) => FakeResponse;
  /** Respuesta por query de tabla, decidida mirando los ops grabados. */
  resolve?: (call: TableCall) => FakeResponse;
}) {
  const rpcCalls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  const tableCalls: TableCall[] = [];

  return {
    rpc: async (fn: string, args: Record<string, unknown>) => {
      rpcCalls.push({ fn, args });
      return opts.rpc?.(fn, args) ?? { data: null, error: null };
    },
    from(table: string) {
      const call: TableCall = { table, ops: [] };
      tableCalls.push(call);
      const resolveNow = (): FakeResponse =>
        opts.resolve?.(call) ?? { data: null, error: null };

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const chain: any = {
        maybeSingle: async () => resolveNow(),
        single: async () => resolveNow(),
        // Thenable: `await chain` (queries sin terminal explícito) resuelve
        // con la respuesta configurada.
        then(
          onFulfilled?: (v: FakeResponse) => unknown,
          onRejected?: (e: unknown) => unknown,
        ) {
          return Promise.resolve(resolveNow()).then(onFulfilled, onRejected);
        },
      };
      for (const m of [
        "select",
        "eq",
        "in",
        "not",
        "limit",
        "order",
        "update",
        "insert",
      ]) {
        chain[m] = (...args: unknown[]) => {
          call.ops.push({ m, args });
          return chain;
        };
      }
      return chain;
    },
    _rpcCalls: rpcCalls,
    _tableCalls: tableCalls,
  };
}

/** Resolver común: la join de periodizaciones devuelve PERIO; el lookup de
 * microcycle_id del batch devuelve null (así el avance de familia
 * fire-and-forget se salta limpio y el test no depende de él). */
function defaultResolve(call: TableCall): FakeResponse {
  if (call.table === "ai_workout_proposals") {
    const sel = String(call.ops.find((o) => o.m === "select")?.args[0] ?? "");
    if (sel.includes("microcycles!inner")) {
      return {
        data: [
          {
            microcycle_id: "m-1",
            microcycles: { mesocycles: { periodization_id: PERIO } },
          },
        ],
        error: null,
      };
    }
    if (sel === "microcycle_id") return { data: null, error: null };
  }
  return { data: null, error: null };
}

let consoleErrorSpy: { mockRestore: () => void };

beforeEach(() => {
  vi.clearAllMocks();
  // Silencia el console.error legítimo del lote que falla a propósito.
  consoleErrorSpy = vi
    .spyOn(console, "error")
    .mockImplementation(() => undefined);
});

afterEach(() => {
  consoleErrorSpy.mockRestore();
});

// ---------------------------------------------------------------------------
// acceptAllProposalBatches
// ---------------------------------------------------------------------------

describe("acceptAllProposalBatches", () => {
  it("acepta lote a lote en orden con continue-on-error y devuelve el resumen", async () => {
    const perBatch: Record<string, FakeResponse> = {
      [B1]: {
        data: [
          { proposal_id: "p-1", assignment_id: "a-1" },
          { proposal_id: "p-2", assignment_id: "a-2" },
        ],
        error: null,
      },
      [B2]: { data: null, error: { message: "boom" } },
      [B3]: {
        data: [{ proposal_id: "p-3", assignment_id: "a-3" }],
        error: null,
      },
    };
    const fake = makeFakeSupabase({
      rpc: (fn, args) =>
        fn === "accept_batch_atomic"
          ? perBatch[String(args.p_batch_id)]
          : { data: null, error: null },
      resolve: defaultResolve,
    });
    supabaseRef.client = fake;

    const result = await acceptAllProposalBatches([B1, B2, B3]);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data).toEqual({
      accepted_count: 3,
      accepted_batches: 2,
      empty_batches: 0,
      failed_batches: 1,
      processed_batch_ids: [B1, B3],
    });

    // La RPC atómica se llamó una vez POR LOTE, en el orden recibido — el
    // fallo de B2 no abortó B3.
    const accepted = fake._rpcCalls
      .filter((c) => c.fn === "accept_batch_atomic")
      .map((c) => c.args.p_batch_id);
    expect(accepted).toEqual([B1, B2, B3]);

    // Los lotes con éxito revalidaron la página de detalle del plan.
    expect(vi.mocked(revalidatePath)).toHaveBeenCalledWith(
      `/periodization/${PERIO}`,
      "page",
    );
  });

  it("clasifica lotes ya sin pendientes como vacíos (no fallo) y revalida defensivamente", async () => {
    const fake = makeFakeSupabase({
      // Todos los lotes devuelven 0 filas: ya decididos en otra pestaña.
      rpc: () => ({ data: [], error: null }),
      resolve: defaultResolve,
    });
    supabaseRef.client = fake;

    const result = await acceptAllProposalBatches([B1, B2]);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data).toEqual({
      accepted_count: 0,
      accepted_batches: 0,
      empty_batches: 2,
      failed_batches: 0,
      processed_batch_ids: [B1, B2],
    });

    // Ningún inner call revalidó (todos vacíos) → revalidación defensiva del
    // plan para que la vista no siga enseñando propuestas ya decididas.
    expect(vi.mocked(revalidatePath)).toHaveBeenCalledWith(
      "/periodization",
      "page",
    );
    expect(vi.mocked(revalidatePath)).toHaveBeenCalledWith(
      `/periodization/${PERIO}`,
      "page",
    );
  });

  it("dedupe: el mismo batch_id repetido solo se acepta una vez", async () => {
    const fake = makeFakeSupabase({
      rpc: () => ({
        data: [{ proposal_id: "p-1", assignment_id: "a-1" }],
        error: null,
      }),
      resolve: defaultResolve,
    });
    supabaseRef.client = fake;

    const result = await acceptAllProposalBatches([B1, B1]);

    expect(result.ok).toBe(true);
    expect(
      fake._rpcCalls.filter((c) => c.fn === "accept_batch_atomic"),
    ).toHaveLength(1);
  });

  it("rechaza listas no válidas (uuid malformado o lista vacía) sin tocar la RPC", async () => {
    const fake = makeFakeSupabase({});
    supabaseRef.client = fake;

    const malformed = await acceptAllProposalBatches(["no-es-un-uuid"]);
    expect(malformed.ok).toBe(false);

    const empty = await acceptAllProposalBatches([]);
    expect(empty.ok).toBe(false);

    expect(fake._rpcCalls).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// rejectProposalsBulk
// ---------------------------------------------------------------------------

describe("rejectProposalsBulk", () => {
  it("rechaza en un solo UPDATE con las guardas user_id + status='pending' (propone-no-pisa)", async () => {
    const fake = makeFakeSupabase({
      resolve: (call) => {
        if (call.ops.some((o) => o.m === "update")) {
          return { data: [{ id: P1 }, { id: P2 }], error: null };
        }
        return defaultResolve(call);
      },
    });
    supabaseRef.client = fake;

    const result = await rejectProposalsBulk([P1, P2]);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.rejected_count).toBe(2);

    // Inspecciona la chain del UPDATE: solo propuestas del coach y SOLO las
    // pending — jamás pisa nada ya aceptado o editado.
    const updateCall = fake._tableCalls.find((c) =>
      c.ops.some((o) => o.m === "update"),
    );
    expect(updateCall?.table).toBe("ai_workout_proposals");
    const patch = updateCall?.ops.find((o) => o.m === "update")?.args[0] as {
      status: string;
      decided_at: string;
    };
    expect(patch.status).toBe("rejected");
    expect(typeof patch.decided_at).toBe("string");
    expect(updateCall?.ops).toContainEqual({ m: "in", args: ["id", [P1, P2]] });
    expect(updateCall?.ops).toContainEqual({
      m: "eq",
      args: ["user_id", "coach-1"],
    });
    expect(updateCall?.ops).toContainEqual({
      m: "eq",
      args: ["status", "pending"],
    });

    // Revalida el detalle del plan (como rejectProposal); /chat ya no existe.
    expect(vi.mocked(revalidatePath)).not.toHaveBeenCalledWith("/chat", "page");
    expect(vi.mocked(revalidatePath)).toHaveBeenCalledWith(
      `/periodization/${PERIO}`,
      "page",
    );
  });

  it("devuelve error si el UPDATE falla", async () => {
    const fake = makeFakeSupabase({
      resolve: (call) => {
        if (call.ops.some((o) => o.m === "update")) {
          return { data: null, error: { message: "db down" } };
        }
        return defaultResolve(call);
      },
    });
    supabaseRef.client = fake;

    const result = await rejectProposalsBulk([P1]);
    expect(result.ok).toBe(false);
  });

  it("rechaza listas no válidas sin tocar la base", async () => {
    const fake = makeFakeSupabase({});
    supabaseRef.client = fake;

    const result = await rejectProposalsBulk(["nope"]);
    expect(result.ok).toBe(false);
    expect(fake._tableCalls).toHaveLength(0);
  });
});
