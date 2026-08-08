/**
 * Tests for materialize-composed-mesocycle.ts (FASE 2) + el adaptador
 * compositionToProposal (opción B2 de la spec).
 *
 * Tres capas:
 *  1. Adaptador PURO compositionToProposal — fechas alineadas a lunes,
 *     ZoneTargetRow[] → Record, plan_phase derivado, end_date.
 *  2. Pure builders (buildMaterializePlan, buildZoneTargetRows) — sin DB, sin mocks.
 *  3. materializeComposedMesocycle (IO) — contra un fake Supabase con la forma
 *     exacta de la secuencia real de llamadas (training_phases → mesocycles
 *     order_index → mesocycles insert → microcycle_zone_targets upsert), con
 *     callMesoCommit/seedMicrocycleZoneTargets mockeados. Nunca toca la DB real.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

import {
  composeMesocycle,
  compositionToProposal,
  type ComposeMesocycleResult,
} from "./compose-mesocycle";
import {
  buildMaterializePlan,
  buildZoneTargetRows,
} from "./materialize-composed-mesocycle";

vi.mock("@/lib/orchestrator/db-helpers", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/orchestrator/db-helpers")>();
  return { ...real, callMesoCommit: vi.fn() };
});

vi.mock("@/lib/methodologies/seed-zone-targets", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/methodologies/seed-zone-targets")>();
  return { ...real, seedMicrocycleZoneTargets: vi.fn() };
});

// Imported AFTER the mocks so the mocked bindings are the ones wired in.
import { materializeComposedMesocycle } from "./materialize-composed-mesocycle";
import { callMesoCommit, OrchestrateError } from "@/lib/orchestrator/db-helpers";
import { seedMicrocycleZoneTargets } from "@/lib/methodologies/seed-zone-targets";
import type { BlockMode } from "./compose-mesocycle";

const PERIO_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const COACH_ID = "11111111-1111-4111-8111-111111111111";
const METHOD_ID = "99999999-9999-4999-8999-999999999999";

/**
 * Construye una propuesta persistible desde el compose de main + el adaptador
 * B2 — el camino real que sigue la action al aceptar.
 */
function makeProposal(overrides?: {
  numWeeks?: number;
  mode?: BlockMode;
  phaseCode?: string;
  startDate?: string;
}): ComposeMesocycleResult {
  const composition = composeMesocycle({
    weeks: overrides?.numWeeks ?? 4,
    mode: overrides?.mode ?? "base",
  });
  return compositionToProposal(composition, {
    periodizationId: PERIO_ID,
    phaseCode: overrides?.phaseCode ?? "especifico",
    startDate: overrides?.startDate ?? "2026-01-05",
  });
}

/* -------------------------------------------------------------------------- */
/* Adaptador compositionToProposal (B2)                                       */
/* -------------------------------------------------------------------------- */

describe("compositionToProposal", () => {
  it("deriva week_start alineado a lunes (startDate + i*7)", () => {
    const proposal = makeProposal({ numWeeks: 4, startDate: "2026-01-05" });
    expect(proposal.proposed.map((w) => w.week_start)).toEqual([
      "2026-01-05",
      "2026-01-12",
      "2026-01-19",
      "2026-01-26",
    ]);
  });

  it("end_date = último week_start + 6 días (domingo ISO)", () => {
    const proposal = makeProposal({ numWeeks: 4, startDate: "2026-01-05" });
    expect(proposal.end_date).toBe("2026-02-01");
  });

  it("mapea los datos vivos + deriva plan_phase de phase_code", () => {
    const proposal = makeProposal({ phaseCode: "especifico" });
    expect(proposal.periodization_id).toBe(PERIO_ID);
    expect(proposal.phase_code).toBe("especifico");
    expect(proposal.plan_phase).toBe("build"); // especifico → build
    expect(proposal.start_date).toBe("2026-01-05");
  });

  it("mode single_peak para bloques <=5 semanas, tiled para >5", () => {
    expect(makeProposal({ numWeeks: 4 }).mode).toBe("single_peak");
    expect(makeProposal({ numWeeks: 6 }).mode).toBe("tiled");
  });

  it("targets: ZoneTargetRow[] → Record por zona, renormalizado a ~100", () => {
    const proposal = makeProposal({ numWeeks: 4 });
    const t = proposal.proposed[0]!.targets;
    expect(t).not.toBeNull();
    const sum = Object.values(t!).reduce((s, v) => s + v, 0);
    expect(sum).toBeGreaterThan(99);
    expect(sum).toBeLessThan(101);
    // Zonas del modelo de 8 zonas del app.
    for (const z of Object.keys(t!)) expect(z).toMatch(/^Z[1-8]$/);
  });

  it("nº de semanas propuestas === weeks de la composición, en orden", () => {
    const proposal = makeProposal({ numWeeks: 4 });
    expect(proposal.weeks).toBe(4);
    expect(proposal.proposed.map((w) => w.type)).toEqual([
      "CARGA",
      "CARGA",
      "IMPACTO",
      "REC",
    ]);
    expect(proposal.proposed.map((w) => w.week_index)).toEqual([1, 2, 3, 4]);
  });
});

/* -------------------------------------------------------------------------- */
/* Pure builders                                                              */
/* -------------------------------------------------------------------------- */

describe("buildMaterializePlan", () => {
  it("arma el insert del mesociclo con los datos de la propuesta + opts resueltos", () => {
    const proposal = makeProposal();
    const plan = buildMaterializePlan(proposal, {
      phaseId: 7,
      orderIndex: 2,
      loadingPattern: "3+1",
    });
    expect(plan.mesocycleInsert).toEqual({
      periodization_id: PERIO_ID,
      phase_id: 7,
      start_date: proposal.start_date,
      end_date: proposal.end_date,
      order_index: 2,
      loading_pattern: "3+1",
    });
  });

  it("nº de microcycleInputs === weeks de la propuesta", () => {
    const proposal = makeProposal({ numWeeks: 6 });
    const plan = buildMaterializePlan(proposal, { phaseId: 1, orderIndex: 0 });
    expect(plan.microcycleInputs).toHaveLength(6);
    expect(plan.weekTargets).toHaveLength(6);
  });

  it("microcycle_type de cada input coincide con el type propuesto, en el mismo orden", () => {
    const proposal = makeProposal({ numWeeks: 4 }); // CARGA, CARGA, IMPACTO, REC
    const plan = buildMaterializePlan(proposal, { phaseId: 1, orderIndex: 0 });
    expect(plan.microcycleInputs.map((m) => m.microcycle_type)).toEqual([
      "CARGA",
      "CARGA",
      "IMPACTO",
      "REC",
    ]);
    expect(plan.microcycleInputs.map((m) => m.week_start)).toEqual(
      proposal.proposed.map((w) => w.week_start),
    );
  });

  it("target_tss siempre null (fuera de alcance de F2)", () => {
    const proposal = makeProposal();
    const plan = buildMaterializePlan(proposal, { phaseId: 1, orderIndex: 0 });
    expect(plan.microcycleInputs.every((m) => m.target_tss === null)).toBe(true);
  });

  it("loadingPattern por defecto es null si no se pasa", () => {
    const proposal = makeProposal();
    const plan = buildMaterializePlan(proposal, { phaseId: 1, orderIndex: 0 });
    expect(plan.mesocycleInsert.loading_pattern).toBeNull();
  });

  it("weekTargets replica los targets de la propuesta", () => {
    const proposal = makeProposal();
    const plan = buildMaterializePlan(proposal, { phaseId: 1, orderIndex: 0 });
    expect(plan.weekTargets).toEqual(proposal.proposed.map((w) => w.targets));
  });

  it("lanza si la propuesta no tiene semanas (weeks=0)", () => {
    const empty = makeProposal({ numWeeks: 0 });
    expect(() => buildMaterializePlan(empty, { phaseId: 1, orderIndex: 0 })).toThrow(
      /no tiene semanas/,
    );
  });
});

describe("buildZoneTargetRows", () => {
  it("arma una fila por (microciclo, zona) con is_manual_override=true", () => {
    const rows = buildZoneTargetRows(
      ["micro-a", "micro-b"],
      [{ Z1: 60, Z2: 40 }, { Z1: 50, Z2: 50 }],
    );
    expect(rows).toHaveLength(4);
    expect(rows).toEqual(
      expect.arrayContaining([
        { microcycle_id: "micro-a", zone_code: "Z1", target_pct: 60, is_manual_override: true },
        { microcycle_id: "micro-a", zone_code: "Z2", target_pct: 40, is_manual_override: true },
        { microcycle_id: "micro-b", zone_code: "Z1", target_pct: 50, is_manual_override: true },
        { microcycle_id: "micro-b", zone_code: "Z2", target_pct: 50, is_manual_override: true },
      ]),
    );
  });

  it("omite semanas con targets=null (las siembra el fallback en materialize)", () => {
    const rows = buildZoneTargetRows(
      ["micro-a", "micro-b"],
      [{ Z1: 100 }, null],
    );
    expect(rows).toEqual([
      { microcycle_id: "micro-a", zone_code: "Z1", target_pct: 100, is_manual_override: true },
    ]);
  });

  it("todas las semanas sin targets → [] (sin reventar)", () => {
    expect(buildZoneTargetRows(["a", "b"], [null, null])).toEqual([]);
  });

  it("usa el mínimo de las dos longitudes si no coinciden (defensivo)", () => {
    const rows = buildZoneTargetRows(["a", "b", "c"], [{ Z1: 100 }]);
    expect(rows).toEqual([
      { microcycle_id: "a", zone_code: "Z1", target_pct: 100, is_manual_override: true },
    ]);
  });
});

/* -------------------------------------------------------------------------- */
/* Fixture con targets=null — para el camino de fallback (main siempre puebla  */
/* zonas, así que el fallback se prueba con una propuesta hecha a mano).        */
/* -------------------------------------------------------------------------- */

function makeProposalNoTargets(numWeeks: number): ComposeMesocycleResult {
  const base = makeProposal({ numWeeks });
  return {
    ...base,
    proposed: base.proposed.map((w) => ({ ...w, targets: null })),
  };
}

/* -------------------------------------------------------------------------- */
/* Fake Supabase — shaped exactly to the real call sequence                   */
/* -------------------------------------------------------------------------- */

interface FakeTableScript {
  training_phases?: { data: { id: number } | null; error: { message: string } | null };
  mesocyclesOrderIndex?: { data: Array<{ order_index: number }> | null; error: { message: string } | null };
  mesocyclesInsert?: { data: { id: string } | null; error: { message: string } | null };
  zoneTargetsUpsert?: { data: unknown; error: { message: string } | null };
}

function makeFakeSupabase(script: FakeTableScript) {
  const calls: {
    insertPayloads: unknown[];
    deletedIds: unknown[];
    upsertPayloads: Array<{ rows: unknown; opts: unknown }>;
    orderIndexQueried: boolean;
  } = { insertPayloads: [], deletedIds: [], upsertPayloads: [], orderIndexQueried: false };

  const tables: Record<string, unknown> = {
    training_phases: {
      select: () => ({
        eq: () => ({
          maybeSingle: () =>
            Promise.resolve(script.training_phases ?? { data: { id: 1 }, error: null }),
        }),
      }),
    },
    mesocycles: {
      select: () => ({
        eq: () => ({
          order: () => ({
            limit: () => {
              calls.orderIndexQueried = true;
              return Promise.resolve(
                script.mesocyclesOrderIndex ?? { data: [], error: null },
              );
            },
          }),
        }),
      }),
      insert: (payload: unknown) => {
        calls.insertPayloads.push(payload);
        return {
          select: () => ({
            single: () =>
              Promise.resolve(
                script.mesocyclesInsert ?? { data: { id: "meso-fake-id" }, error: null },
              ),
          }),
        };
      },
      delete: () => ({
        eq: (_col: string, val: unknown) => {
          calls.deletedIds.push(val);
          return Promise.resolve({ data: null, error: null });
        },
      }),
    },
    microcycle_zone_targets: {
      upsert: (rows: unknown, opts?: unknown) => {
        calls.upsertPayloads.push({ rows, opts });
        return Promise.resolve(script.zoneTargetsUpsert ?? { data: null, error: null });
      },
    },
  };

  const supabase = {
    from: (table: string) => {
      const t = tables[table];
      if (!t) throw new Error(`fake supabase: unexpected table '${table}'`);
      return t;
    },
  } as unknown as SupabaseClient;

  return { supabase, calls };
}

/* -------------------------------------------------------------------------- */
/* materializeComposedMesocycle (IO)                                          */
/* -------------------------------------------------------------------------- */

describe("materializeComposedMesocycle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("camino feliz: crea el mesociclo, los N microciclos y siembra los targets propuestos (is_manual_override=true)", async () => {
    const proposal = makeProposal({ numWeeks: 4 });
    const zonesPerWeek = Object.keys(proposal.proposed[0]!.targets!).length;
    const { supabase, calls } = makeFakeSupabase({
      training_phases: { data: { id: 7 }, error: null },
      mesocyclesInsert: { data: { id: "meso-1" }, error: null },
    });
    vi.mocked(callMesoCommit).mockResolvedValue({
      microcycle_ids: ["m1", "m2", "m3", "m4"],
    });

    const result = await materializeComposedMesocycle(supabase, COACH_ID, proposal, {
      orderIndex: 5,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.mesocycle_id).toBe("meso-1");
    expect(result.microcycle_ids).toEqual(["m1", "m2", "m3", "m4"]);
    // 4 semanas x N zonas.
    expect(result.zone_target_rows_written).toBe(4 * zonesPerWeek);
    expect(result.warnings).toEqual([]);

    // order_index explícito → nunca se consulta MAX(order_index).
    expect(calls.orderIndexQueried).toBe(false);
    expect(calls.insertPayloads[0]).toMatchObject({
      periodization_id: PERIO_ID,
      phase_id: 7,
      order_index: 5,
    });

    expect(vi.mocked(callMesoCommit)).toHaveBeenCalledWith(supabase, {
      p_coach_id: COACH_ID,
      p_mesocycle_id: "meso-1",
      p_microcycles: expect.arrayContaining([
        expect.objectContaining({ microcycle_type: "IMPACTO" }),
        expect.objectContaining({ microcycle_type: "REC" }),
      ]),
    });

    expect(calls.upsertPayloads).toHaveLength(1);
    expect(calls.upsertPayloads[0]!.opts).toEqual({ onConflict: "microcycle_id,zone_code" });
    expect((calls.upsertPayloads[0]!.rows as unknown[]).length).toBe(4 * zonesPerWeek);

    // seedMicrocycleZoneTargets no debería usarse: todas las semanas ya
    // traían targets explícitos.
    expect(seedMicrocycleZoneTargets).not.toHaveBeenCalled();
  });

  it("resuelve order_index como MAX(order_index)+1 cuando no se pasa explícito", async () => {
    const proposal = makeProposal({ numWeeks: 2 });
    const { supabase, calls } = makeFakeSupabase({
      training_phases: { data: { id: 1 }, error: null },
      mesocyclesOrderIndex: { data: [{ order_index: 2 }], error: null },
      mesocyclesInsert: { data: { id: "meso-2" }, error: null },
    });
    vi.mocked(callMesoCommit).mockResolvedValue({ microcycle_ids: ["m1", "m2"] });

    const result = await materializeComposedMesocycle(supabase, COACH_ID, proposal);

    expect(result.ok).toBe(true);
    expect(calls.orderIndexQueried).toBe(true);
    expect(calls.insertPayloads[0]).toMatchObject({ order_index: 3 });
  });

  it("order_index=0 cuando la periodización no tiene mesociclos previos", async () => {
    const proposal = makeProposal({ numWeeks: 2 });
    const { supabase, calls } = makeFakeSupabase({
      training_phases: { data: { id: 1 }, error: null },
      mesocyclesOrderIndex: { data: [], error: null },
      mesocyclesInsert: { data: { id: "meso-3" }, error: null },
    });
    vi.mocked(callMesoCommit).mockResolvedValue({ microcycle_ids: ["m1", "m2"] });

    await materializeComposedMesocycle(supabase, COACH_ID, proposal);
    expect(calls.insertPayloads[0]).toMatchObject({ order_index: 0 });
  });

  it("fallback: semanas sin targets explícitos se siembran vía seedMicrocycleZoneTargets cuando hay methodologyId", async () => {
    const proposal = makeProposalNoTargets(3);
    const { supabase } = makeFakeSupabase({
      training_phases: { data: { id: 2 }, error: null },
      mesocyclesInsert: { data: { id: "meso-4" }, error: null },
    });
    vi.mocked(callMesoCommit).mockResolvedValue({ microcycle_ids: ["m1", "m2", "m3"] });
    vi.mocked(seedMicrocycleZoneTargets).mockResolvedValue({ inserted: 9, error: null });

    const result = await materializeComposedMesocycle(supabase, COACH_ID, proposal, {
      methodologyId: METHOD_ID,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.zone_target_rows_written).toBe(9);
    expect(result.warnings).toEqual([]);
    expect(seedMicrocycleZoneTargets).toHaveBeenCalledWith(
      supabase,
      METHOD_ID,
      [
        { id: "m1", mesocycle_id: "meso-4" },
        { id: "m2", mesocycle_id: "meso-4" },
        { id: "m3", mesocycle_id: "meso-4" },
      ],
      new Map([["meso-4", "especifico"]]),
      null,
    );
  });

  it("fallback sin methodologyId: no siembra y avisa en warnings (no es fatal)", async () => {
    const proposal = makeProposalNoTargets(2);
    const { supabase } = makeFakeSupabase({
      training_phases: { data: { id: 2 }, error: null },
      mesocyclesInsert: { data: { id: "meso-5" }, error: null },
    });
    vi.mocked(callMesoCommit).mockResolvedValue({ microcycle_ids: ["m1", "m2"] });

    const result = await materializeComposedMesocycle(supabase, COACH_ID, proposal);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.zone_target_rows_written).toBe(0);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatch(/sin methodologyId/);
    expect(seedMicrocycleZoneTargets).not.toHaveBeenCalled();
  });

  it("semana CON targets NO dispara el fallback aunque haya methodologyId", async () => {
    const proposal = makeProposal({ numWeeks: 3 });
    const { supabase } = makeFakeSupabase({
      training_phases: { data: { id: 2 }, error: null },
      mesocyclesInsert: { data: { id: "meso-x" }, error: null },
    });
    vi.mocked(callMesoCommit).mockResolvedValue({ microcycle_ids: ["m1", "m2", "m3"] });

    const result = await materializeComposedMesocycle(supabase, COACH_ID, proposal, {
      methodologyId: METHOD_ID,
    });

    expect(result.ok).toBe(true);
    expect(seedMicrocycleZoneTargets).not.toHaveBeenCalled();
  });

  it("fase no encontrada en training_phases → error, sin intentar crear nada", async () => {
    const proposal = makeProposal();
    const { supabase, calls } = makeFakeSupabase({
      training_phases: { data: null, error: null },
    });

    const result = await materializeComposedMesocycle(supabase, COACH_ID, proposal);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toMatch(/especifico/);
    expect(calls.insertPayloads).toHaveLength(0);
    expect(callMesoCommit).not.toHaveBeenCalled();
  });

  it("fallo al crear microciclos → rollback best-effort del mesociclo huérfano y error legible", async () => {
    const proposal = makeProposal({ numWeeks: 4 });
    const { supabase, calls } = makeFakeSupabase({
      training_phases: { data: { id: 7 }, error: null },
      mesocyclesInsert: { data: { id: "meso-6" }, error: null },
    });
    vi.mocked(callMesoCommit).mockRejectedValue(
      new OrchestrateError(403, "Forbidden", "not your resource"),
    );

    const result = await materializeComposedMesocycle(supabase, COACH_ID, proposal);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toMatch(/not your resource/);
    expect(calls.deletedIds).toEqual(["meso-6"]);
  });

  it("propuesta sin semanas → error inmediato, no toca la DB", async () => {
    const proposal = makeProposal({ numWeeks: 0 });
    const { supabase, calls } = makeFakeSupabase({});

    const result = await materializeComposedMesocycle(supabase, COACH_ID, proposal);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toMatch(/no tiene semanas/);
    expect(calls.insertPayloads).toHaveLength(0);
    expect(callMesoCommit).not.toHaveBeenCalled();
  });
});
