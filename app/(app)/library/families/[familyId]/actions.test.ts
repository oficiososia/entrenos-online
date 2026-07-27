/**
 * Tests para los server actions de F6 — family scaling rule (AI proposal).
 *
 * Qué verificamos:
 *   - requestAiFamilyScalingRule: auth, fetch AI, persist en family + canonical block.
 *   - acceptFamilyScalingRule: accept-as-is (propaga), edit-and-accept (propaga), sin
 *     scaling_rule previa → error, propagateFamily llamado.
 *   - rejectFamilyScalingRule: limpia scaling_rule y markers del block canónico.
 *   - Casos de auth: familia no encontrada, seed canónica (owner=null), otro coach.
 *
 * Mocks:
 *   - requireUser → user-123
 *   - createClient → fake Supabase fluent
 *   - propagateFamily → stubeado
 *   - global.fetch → stubeado para el endpoint de IA
 *   - next/cache → no-op
 *   - server-only → no-op (accedemos directamente al módulo)
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

/* -------------------------------------------------------------------------- */
/* Mocks                                                                        */
/* -------------------------------------------------------------------------- */

vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(async () => ({ id: "user-123" })),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  updateTag: vi.fn(),
}));

// server-only guard — mark the module as having been resolved so the import
// doesn't throw when running in Vitest (Node.js, not a server bundle).
vi.mock("server-only", () => ({}));

const propagateFamilyMock = vi.fn();
const evaluateDefaultRuleProposalMock = vi.fn();
vi.mock("@/lib/library/propagate-family", () => ({
  propagateFamily: (...args: unknown[]) => propagateFamilyMock(...args),
  evaluateDefaultRuleProposal: (...args: unknown[]) =>
    evaluateDefaultRuleProposalMock(...args),
}));

let fixture: Fixture = emptyFixture();
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => makeSupabase(fixture)),
}));

import {
  requestAiFamilyScalingRule,
  requestDefaultFamilyScalingRule,
  acceptFamilyScalingRule,
  rejectFamilyScalingRule,
} from "./actions";

/* -------------------------------------------------------------------------- */
/* Fake Supabase                                                                */
/* -------------------------------------------------------------------------- */

interface FamilyRow {
  id: string;
  owner_user_id: string | null;
  canonical_block_id: number | null;
  discipline_id: number;
  zone_id: number;
  scaling_rule: unknown | null;
}

interface BlockRow {
  id: number;
  owner_user_id: string | null;
  progression_rules: unknown | null;
  progression_proposal_source: string | null;
  progression_rules_accepted_at: string | null;
}

/** Peldaños del canónico — los lee `requestDefaultFamilyScalingRule`. */
interface WorkoutRow {
  block_id: number;
  variation_index: number;
  structure: unknown | null;
}

interface Fixture {
  families: FamilyRow[];
  blocks: BlockRow[];
  workouts: WorkoutRow[];
  familyUpdates: Array<{ id: string; values: Record<string, unknown> }>;
  blockUpdates: Array<{ id: number; values: Record<string, unknown> }>;
}

function emptyFixture(): Fixture {
  return {
    families: [],
    blocks: [],
    workouts: [],
    familyUpdates: [],
    blockUpdates: [],
  };
}

function makeSupabase(fx: Fixture) {
  function builder(table: string) {
    const filters: Array<{ col: string; val: unknown; op?: string }> = [];
    let pendingUpdate: Record<string, unknown> | null = null;

    function applyFilters<T extends Record<string, unknown>>(rows: T[]): T[] {
      return rows.filter((r) =>
        filters.every((f) => r[f.col] === f.val),
      );
    }

    const exec = async (): Promise<{ data: unknown; error: unknown }> => {
      if (table === "workout_families") {
        if (pendingUpdate) {
          const matches = applyFilters(fx.families as unknown as Record<string, unknown>[]);
          for (const row of matches) {
            fx.familyUpdates.push({
              id: row.id as string,
              values: pendingUpdate,
            });
            Object.assign(row, pendingUpdate);
          }
          return { data: null, error: null };
        }
        const rows = applyFilters(fx.families as unknown as Record<string, unknown>[]);
        return { data: rows[0] ?? null, error: null };
      }

      if (table === "workout_blocks") {
        if (pendingUpdate) {
          const matches = applyFilters(fx.blocks as unknown as Record<string, unknown>[]);
          for (const row of matches) {
            fx.blockUpdates.push({
              id: row.id as number,
              values: pendingUpdate,
            });
            Object.assign(row, pendingUpdate);
          }
          return { data: null, error: null };
        }
        const rows = applyFilters(fx.blocks as unknown as Record<string, unknown>[]);
        return { data: rows[0] ?? null, error: null };
      }

      // `workouts` se lee como LISTA (peldaños del canónico ordenados), no como
      // fila única: por eso devuelve el array completo.
      if (table === "workouts") {
        const rows = applyFilters(fx.workouts as unknown as Record<string, unknown>[]);
        return { data: rows, error: null };
      }

      return { data: null, error: null };
    };

    const api = {
      select(_cols?: string) {
        void _cols;
        return api;
      },
      eq(col: string, val: unknown) {
        filters.push({ col, val });
        return api;
      },
      update(values: Record<string, unknown>) {
        pendingUpdate = values;
        return api;
      },
      order(_col: string, _opts?: Record<string, unknown>) {
        void _col;
        void _opts;
        return api;
      },
      async single() {
        return exec();
      },
      async maybeSingle() {
        return exec();
      },
      then(
        onFulfilled?: (v: unknown) => unknown,
        onRejected?: (e: unknown) => unknown,
      ) {
        return Promise.resolve(exec()).then(onFulfilled, onRejected);
      },
    };
    return api;
  }
  return { from: (table: string) => builder(table) };
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                      */
/* -------------------------------------------------------------------------- */

// Valid RFC4122 v4 UUID (zod v4 requires proper version/variant bits).
const FAMILY_ID = "123e4567-e89b-42d3-a456-426614174001";
const CANONICAL_BLOCK_ID = 10;

const SAMPLE_RULES = {
  weeks: 4,
  deload_week: 4,
  deload_pct: 0.6,
  dimension: "reps" as const,
  by_level: {
    N1: { base: 3, increment: 0 },
    N2: { base: 4, increment: 0 },
    N3: { base: 5, increment: 0 },
    N4: { base: 6, increment: 0 },
    N5: { base: 7, increment: 0 },
    N6: { base: 8, increment: 0 },
    N7: { base: 9, increment: 0 },
    N8: { base: 10, increment: 1 },
    N9: { base: 11, increment: 1 },
    N10: { base: 12, increment: 1 },
  },
};

function ownedFamily(overrides: Partial<FamilyRow> = {}): FamilyRow {
  return {
    id: FAMILY_ID,
    owner_user_id: "user-123",
    canonical_block_id: CANONICAL_BLOCK_ID,
    discipline_id: 1,
    zone_id: 2,
    scaling_rule: null,
    ...overrides,
  };
}

function canonicalBlock(overrides: Partial<BlockRow> = {}): BlockRow {
  return {
    id: CANONICAL_BLOCK_ID,
    owner_user_id: "user-123",
    progression_rules: null,
    progression_proposal_source: null,
    progression_rules_accepted_at: null,
    ...overrides,
  };
}

/* -------------------------------------------------------------------------- */
/* beforeEach                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Propuesta determinista tal cual la devuelve el motor
 * (`evaluateDefaultRuleProposal`, mockeado): la action NO la calcula, solo la
 * traduce. `distinctValues` es la metadata que el pane usa para el aviso de
 * colapso.
 */
const SAMPLE_PROPOSAL = {
  rule: { ...SAMPLE_RULES, mode: "relative" as const },
  zoneCode: "Z4",
  tier: "quality" as const,
  anchorLevel: 10,
  distinctValues: 5,
};

function canonicalPeldano(overrides: Partial<WorkoutRow> = {}): WorkoutRow {
  return {
    block_id: CANONICAL_BLOCK_ID,
    variation_index: 1,
    structure: { version: 1, steps: [] },
    ...overrides,
  };
}

beforeEach(() => {
  fixture = emptyFixture();
  propagateFamilyMock.mockReset();
  propagateFamilyMock.mockResolvedValue({ ok: true, levelsWritten: 9, levelsSkipped: 0 });
  evaluateDefaultRuleProposalMock.mockReset();
  evaluateDefaultRuleProposalMock.mockResolvedValue({
    ok: true,
    proposal: SAMPLE_PROPOSAL,
  });
  vi.stubGlobal("fetch", vi.fn());
});

/* -------------------------------------------------------------------------- */
/* requestAiFamilyScalingRule                                                   */
/* -------------------------------------------------------------------------- */

describe("requestAiFamilyScalingRule", () => {
  it("persiste la propuesta IA en la familia y en el bloque canónico", async () => {
    fixture.families.push(ownedFamily());
    fixture.blocks.push(canonicalBlock());

    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ proposed: SAMPLE_RULES, rationale: "ok", examples_used: 2 }),
    });

    const res = await requestAiFamilyScalingRule({ familyId: FAMILY_ID });
    expect(res.ok).toBe(true);

    // scaling_rule debe haberse actualizado en la familia
    const famUpd = fixture.familyUpdates.find((u) => u.id === FAMILY_ID);
    expect(famUpd).toBeDefined();
    expect(famUpd!.values.scaling_rule).toEqual(SAMPLE_RULES);

    // El bloque canónico debe marcarse como pendiente de revisión
    const blockUpd = fixture.blockUpdates.find((u) => u.id === CANONICAL_BLOCK_ID);
    expect(blockUpd).toBeDefined();
    expect(blockUpd!.values.progression_proposal_source).toBe("ai");
    expect(blockUpd!.values.progression_rules_accepted_at).toBeNull();
    expect(blockUpd!.values.progression_rules).toEqual(SAMPLE_RULES);
  });

  it("llama al endpoint de IA con el canonical_block_id y meso_weeks", async () => {
    fixture.families.push(ownedFamily());
    fixture.blocks.push(canonicalBlock());

    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ proposed: SAMPLE_RULES }),
    });

    await requestAiFamilyScalingRule({ familyId: FAMILY_ID, mesoWeeks: 6 });

    expect(global.fetch).toHaveBeenCalledTimes(1);
    const [url, opts] = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/api/ai/propose-progression");
    const body = JSON.parse(opts.body as string) as { block_id: number; meso_weeks: number };
    expect(body.block_id).toBe(CANONICAL_BLOCK_ID);
    expect(body.meso_weeks).toBe(6);
  });

  it("propaga error legible cuando el endpoint responde !ok", async () => {
    fixture.families.push(ownedFamily());
    fixture.blocks.push(canonicalBlock());

    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      status: 502,
      text: async () => "error del LLM",
    });

    const res = await requestAiFamilyScalingRule({ familyId: FAMILY_ID });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.toLowerCase()).toContain("ia");
  });

  it("captura errores de red", async () => {
    fixture.families.push(ownedFamily());
    fixture.blocks.push(canonicalBlock());

    (global.fetch as ReturnType<typeof vi.fn>).mockRejectedValue(new Error("ECONN"));

    const res = await requestAiFamilyScalingRule({ familyId: FAMILY_ID });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.toLowerCase()).toContain("red");
  });

  it("rechaza familias canónicas (owner_user_id null)", async () => {
    fixture.families.push(ownedFamily({ owner_user_id: null }));
    const res = await requestAiFamilyScalingRule({ familyId: FAMILY_ID });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.toLowerCase()).toContain("canónica");
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("rechaza familias de otro coach", async () => {
    fixture.families.push(ownedFamily({ owner_user_id: "other-user" }));
    const res = await requestAiFamilyScalingRule({ familyId: FAMILY_ID });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.toLowerCase()).toContain("permisos");
  });

  it("rechaza si no hay canonical_block_id", async () => {
    fixture.families.push(ownedFamily({ canonical_block_id: null }));
    const res = await requestAiFamilyScalingRule({ familyId: FAMILY_ID });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.toLowerCase()).toContain("canónico");
  });

  it("familia no encontrada → error claro", async () => {
    const res = await requestAiFamilyScalingRule({ familyId: FAMILY_ID });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.toLowerCase()).toContain("encontrada");
  });
});

/* -------------------------------------------------------------------------- */
/* requestDefaultFamilyScalingRule                                              */
/* -------------------------------------------------------------------------- */

describe("requestDefaultFamilyScalingRule", () => {
  it("devuelve la propuesta del motor SIN escribir nada (dry-run)", async () => {
    fixture.families.push(ownedFamily());
    fixture.blocks.push(canonicalBlock());
    fixture.workouts.push(canonicalPeldano());

    const res = await requestDefaultFamilyScalingRule({ familyId: FAMILY_ID });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.proposal).toEqual(SAMPLE_PROPOSAL);

    // Es una PROPUESTA: ni familia, ni bloque canónico, ni propagación.
    expect(fixture.familyUpdates).toEqual([]);
    expect(fixture.blockUpdates).toEqual([]);
    expect(propagateFamilyMock).not.toHaveBeenCalled();
  });

  it("pasa la zona, los peldaños del canónico y ancla N10 (el mismo que usa la propagación al aceptar)", async () => {
    fixture.families.push(ownedFamily({ zone_id: 7 }));
    fixture.blocks.push(canonicalBlock());
    const peldano = canonicalPeldano();
    fixture.workouts.push(peldano);
    // Peldaño de OTRO bloque: no debe entrar en la medida de la semilla.
    fixture.workouts.push(canonicalPeldano({ block_id: 999 }));

    await requestDefaultFamilyScalingRule({ familyId: FAMILY_ID });

    expect(evaluateDefaultRuleProposalMock).toHaveBeenCalledTimes(1);
    const [, params] = evaluateDefaultRuleProposalMock.mock.calls[0] as [
      unknown,
      {
        zoneId: number;
        peldanos: Array<{ structure: unknown }>;
        anchorLevel: number;
        methodologyCode: string | null;
        phaseCode: string | null;
      },
    ];
    expect(params.zoneId).toBe(7);
    expect(params.anchorLevel).toBe(10);
    expect(params.peldanos).toHaveLength(1);
    expect(params.peldanos[0]!.structure).toEqual(peldano.structure);
  });

  it("gate de zona heurística → motivo en lenguaje de coach (Z1–Z3 se calibra a mano)", async () => {
    fixture.families.push(ownedFamily());
    fixture.blocks.push(canonicalBlock());
    evaluateDefaultRuleProposalMock.mockResolvedValue({
      ok: false,
      reason: "zone_not_measured",
    });

    const res = await requestDefaultFamilyScalingRule({ familyId: FAMILY_ID });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.reason.toLowerCase()).toContain("tabla medida");
    expect(res.reason).toContain("Z1–Z3");
  });

  it("gate de semilla no medible → motivo en lenguaje de coach", async () => {
    fixture.families.push(ownedFamily());
    fixture.blocks.push(canonicalBlock());
    evaluateDefaultRuleProposalMock.mockResolvedValue({
      ok: false,
      reason: "seed_not_measurable",
    });

    const res = await requestDefaultFamilyScalingRule({ familyId: FAMILY_ID });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.reason.toLowerCase()).toContain("no es medible");
  });

  it("gate de escalera colapsada → motivo en lenguaje de coach", async () => {
    fixture.families.push(ownedFamily());
    fixture.blocks.push(canonicalBlock());
    evaluateDefaultRuleProposalMock.mockResolvedValue({
      ok: false,
      reason: "ladder_collapses",
    });

    const res = await requestDefaultFamilyScalingRule({ familyId: FAMILY_ID });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.reason.toLowerCase()).toContain("colapsar");
  });

  it("rechaza familias canónicas (seed) sin llegar a llamar al motor", async () => {
    fixture.families.push(ownedFamily({ owner_user_id: null }));

    const res = await requestDefaultFamilyScalingRule({ familyId: FAMILY_ID });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.reason.toLowerCase()).toContain("canónica");
    expect(evaluateDefaultRuleProposalMock).not.toHaveBeenCalled();
  });

  it("rechaza familias de otro coach", async () => {
    fixture.families.push(ownedFamily({ owner_user_id: "other-user" }));

    const res = await requestDefaultFamilyScalingRule({ familyId: FAMILY_ID });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.reason.toLowerCase()).toContain("permisos");
    expect(evaluateDefaultRuleProposalMock).not.toHaveBeenCalled();
  });

  it("rechaza family_id inválido (no UUID)", async () => {
    const res = await requestDefaultFamilyScalingRule({
      familyId: "not-a-uuid" as string,
    });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.reason.toLowerCase()).toContain("uuid");
  });
});

/* -------------------------------------------------------------------------- */
/* acceptFamilyScalingRule                                                      */
/* -------------------------------------------------------------------------- */

describe("acceptFamilyScalingRule — accept as-is", () => {
  it("llama propagateFamily y devuelve levelsWritten", async () => {
    fixture.families.push(ownedFamily({ scaling_rule: SAMPLE_RULES }));
    fixture.blocks.push(canonicalBlock());

    const res = await acceptFamilyScalingRule({ familyId: FAMILY_ID });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.levelsWritten).toBe(9);

    expect(propagateFamilyMock).toHaveBeenCalledWith(
      FAMILY_ID,
      expect.anything(),
    );
  });

  it("marca el bloque canónico como aceptado (accepted_at SET)", async () => {
    fixture.families.push(ownedFamily({ scaling_rule: SAMPLE_RULES }));
    fixture.blocks.push(canonicalBlock());

    await acceptFamilyScalingRule({ familyId: FAMILY_ID });

    const blockUpd = fixture.blockUpdates.find((u) => u.id === CANONICAL_BLOCK_ID);
    expect(blockUpd).toBeDefined();
    expect(blockUpd!.values.progression_rules_accepted_at).toBeTruthy();
    // Accept-as-is: no reescribir rules ni source en el bloque
    expect(blockUpd!.values.progression_rules).toBeUndefined();
    expect(blockUpd!.values.progression_proposal_source).toBeUndefined();
  });

  it("falla si no hay scaling_rule en la familia", async () => {
    fixture.families.push(ownedFamily({ scaling_rule: null }));
    fixture.blocks.push(canonicalBlock());

    const res = await acceptFamilyScalingRule({ familyId: FAMILY_ID });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.toLowerCase()).toContain("propuesta");
    expect(propagateFamilyMock).not.toHaveBeenCalled();
  });
});

describe("acceptFamilyScalingRule — edit & accept", () => {
  it("persiste las reglas editadas, marca source='coach', llama propagateFamily", async () => {
    fixture.families.push(ownedFamily({ scaling_rule: SAMPLE_RULES }));
    fixture.blocks.push(canonicalBlock());

    const edited = { ...SAMPLE_RULES, deload_pct: 0.5 };
    const res = await acceptFamilyScalingRule({
      familyId: FAMILY_ID,
      rules: edited,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.levelsWritten).toBe(9);

    // La familia debe haberse actualizado con las reglas editadas
    const famUpd = fixture.familyUpdates.find((u) => u.id === FAMILY_ID);
    expect(famUpd).toBeDefined();
    expect(famUpd!.values.scaling_rule).toEqual(edited);

    // El bloque canónico: source='coach' + accepted_at SET + rules
    const blockUpd = fixture.blockUpdates.find((u) => u.id === CANONICAL_BLOCK_ID);
    expect(blockUpd).toBeDefined();
    expect(blockUpd!.values.progression_proposal_source).toBe("coach");
    expect(blockUpd!.values.progression_rules_accepted_at).toBeTruthy();
    expect(blockUpd!.values.progression_rules).toEqual(edited);

    expect(propagateFamilyMock).toHaveBeenCalledWith(FAMILY_ID, expect.anything());
  });
});

describe("acceptFamilyScalingRule — aceptar una propuesta DETERMINISTA", () => {
  it("persiste la propuesta revisada aunque la familia no tuviera scaling_rule (nunca se guardó como pending)", async () => {
    fixture.families.push(ownedFamily({ scaling_rule: null }));
    fixture.blocks.push(canonicalBlock());

    const res = await acceptFamilyScalingRule({
      familyId: FAMILY_ID,
      rules: SAMPLE_PROPOSAL.rule,
    });
    expect(res.ok).toBe(true);

    const famUpd = fixture.familyUpdates.find((u) => u.id === FAMILY_ID);
    expect(famUpd!.values.scaling_rule).toEqual(SAMPLE_PROPOSAL.rule);

    // El autor de la regla guardada es el coach que la revisó y aceptó: no hay
    // IA en este camino y el vocabulario de la columna es cerrado
    // ("coach" | "ai" | "imported").
    const blockUpd = fixture.blockUpdates.find((u) => u.id === CANONICAL_BLOCK_ID);
    expect(blockUpd!.values.progression_proposal_source).toBe("coach");
    expect(propagateFamilyMock).toHaveBeenCalledWith(FAMILY_ID, expect.anything());
  });

  it("no tira `mode` ni `rest_progression` al validar (la propuesta medida es relativa; Z7/Z8 progresa en densidad)", async () => {
    fixture.families.push(ownedFamily({ scaling_rule: null }));
    fixture.blocks.push(canonicalBlock());

    const neuromuscularRule = {
      ...SAMPLE_RULES,
      mode: "relative" as const,
      rest_progression: { factor_per_week: 0.75, min_s: 30 },
    };

    const res = await acceptFamilyScalingRule({
      familyId: FAMILY_ID,
      rules: neuromuscularRule,
    });
    expect(res.ok).toBe(true);

    const famUpd = fixture.familyUpdates.find((u) => u.id === FAMILY_ID);
    expect(famUpd!.values.scaling_rule).toEqual(neuromuscularRule);
  });
});

describe("acceptFamilyScalingRule — propagateFamily falla", () => {
  it("devuelve error si propagateFamily falla", async () => {
    fixture.families.push(ownedFamily({ scaling_rule: SAMPLE_RULES }));
    fixture.blocks.push(canonicalBlock());
    propagateFamilyMock.mockResolvedValue({
      ok: false,
      error: "Error de DB en propagación",
    });

    const res = await acceptFamilyScalingRule({ familyId: FAMILY_ID });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toContain("propagación");
  });
});

describe("acceptFamilyScalingRule — auth", () => {
  it("rechaza familias canónicas", async () => {
    fixture.families.push(ownedFamily({ owner_user_id: null }));
    const res = await acceptFamilyScalingRule({ familyId: FAMILY_ID });
    expect(res.ok).toBe(false);
    expect(propagateFamilyMock).not.toHaveBeenCalled();
  });

  it("rechaza familias de otro coach", async () => {
    fixture.families.push(ownedFamily({ owner_user_id: "other" }));
    const res = await acceptFamilyScalingRule({ familyId: FAMILY_ID });
    expect(res.ok).toBe(false);
    expect(propagateFamilyMock).not.toHaveBeenCalled();
  });
});

/* -------------------------------------------------------------------------- */
/* rejectFamilyScalingRule                                                      */
/* -------------------------------------------------------------------------- */

describe("rejectFamilyScalingRule", () => {
  it("limpia scaling_rule en la familia y los marcadores en el bloque canónico", async () => {
    fixture.families.push(
      ownedFamily({ scaling_rule: SAMPLE_RULES }),
    );
    fixture.blocks.push(
      canonicalBlock({
        progression_rules: SAMPLE_RULES,
        progression_proposal_source: "ai",
        progression_rules_accepted_at: null,
      }),
    );

    const res = await rejectFamilyScalingRule({ familyId: FAMILY_ID });
    expect(res.ok).toBe(true);

    // La familia debe haberse actualizado con scaling_rule=null
    const famUpd = fixture.familyUpdates.find((u) => u.id === FAMILY_ID);
    expect(famUpd).toBeDefined();
    expect(famUpd!.values.scaling_rule).toBeNull();

    // El bloque canónico: limpiar progression_rules, source y accepted_at
    const blockUpd = fixture.blockUpdates.find((u) => u.id === CANONICAL_BLOCK_ID);
    expect(blockUpd).toBeDefined();
    expect(blockUpd!.values.progression_rules).toBeNull();
    expect(blockUpd!.values.progression_proposal_source).toBeNull();
    expect(blockUpd!.values.progression_rules_accepted_at).toBeNull();

    // NO debe llamar a propagateFamily (limpiar la regla no re-deriva)
    expect(propagateFamilyMock).not.toHaveBeenCalled();
  });

  it("rechaza familias canónicas", async () => {
    fixture.families.push(ownedFamily({ owner_user_id: null }));
    const res = await rejectFamilyScalingRule({ familyId: FAMILY_ID });
    expect(res.ok).toBe(false);
  });

  it("rechaza si la familia no existe", async () => {
    const res = await rejectFamilyScalingRule({ familyId: FAMILY_ID });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.toLowerCase()).toContain("encontrada");
  });

  it("rechaza family_id inválido (no UUID)", async () => {
    const res = await rejectFamilyScalingRule({
      familyId: "not-a-uuid" as string,
    });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.toLowerCase()).toContain("uuid");
  });
});
