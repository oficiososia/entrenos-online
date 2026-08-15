/**
 * Tests para `createPiece` (server action).
 *
 * Mockeamos:
 *  - `requireUser` → siempre devuelve user-123
 *  - `createClient` (supabase server) → fake fluent client parametrizable
 *  - `next/cache` → no-op
 *
 * Casos cubiertos:
 *  - warmup → INSERT en workout_sessions + session_segment + tags en workout_session_tags
 *  - cooldown → idem (segment_kind="cooldown")
 *  - main_block (sin progression) → INSERT en workout_blocks + tags en workout_tag_assignments + NUNCA toca workout_sessions
 *  - main_block (con progression rules) → progression_rules persiste en columna jsonb
 *  - main_block → zone_id derivado de la zona "primary" (la de mayor peso reps×duración)
 *  - main_block → owner_user_id = auth.uid()
 *  - main_block → si la disciplina no existe → error legible
 *  - main_block → si la zona no existe para la disciplina → error legible
 *  - input inválido (zod) → error legible
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

/* -------------------------------------------------------------------------- */
/* Mocks                                                                       */
/* -------------------------------------------------------------------------- */

vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(async () => ({ id: "user-123" })),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  updateTag: vi.fn(),
}));

// Mock the fire-and-forget AI trigger so it doesn't try to call fetch().
// Tests assert against this mock to verify it's called (or not) per branch.
const requestAiProgressionProposalMock = vi.fn(async (_input: unknown) => ({
  ok: true,
}));
vi.mock("@/app/(app)/library/blocks/[blockId]/actions", () => ({
  requestAiProgressionProposal: (input: unknown) =>
    requestAiProgressionProposalMock(input),
}));

// Fixture global, mutado por cada test.
let supabaseFixture: SupabaseFixture = emptyFixture();

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => makeSupabase(supabaseFixture)),
}));

/* -------------------------------------------------------------------------- */
/* Import under test (después de los vi.mock)                                  */
/* -------------------------------------------------------------------------- */

import { createPiece, type CreatePieceInput } from "./new-piece-actions";

/* -------------------------------------------------------------------------- */
/* Fake Supabase                                                               */
/* -------------------------------------------------------------------------- */

interface InsertCall {
  table: string;
  values: unknown;
}

interface SupabaseFixture {
  disciplines: Array<{ id: number; code: string }>;
  zones: Array<{ id: number; code: string; discipline_id: number }>;
  objectives: Array<{ id: number; code: string }>;
  athleteLevels: Array<{ id: number; n: number }>;
  workoutTags: Array<{ id: number; code: string }>;
  /** Próximo id que devolverán los INSERT en workout_blocks. */
  nextBlockId: number;
  /** Próximo id (uuid) que devolverán los INSERT en workout_sessions. */
  nextSessionId: string;
  /** Trace de todos los inserts/upserts/deletes ejecutados. */
  inserts: InsertCall[];
  upserts: InsertCall[];
  deletes: Array<{ table: string; col: string; val: unknown }>;
}

function emptyFixture(): SupabaseFixture {
  return {
    disciplines: [
      { id: 1, code: "natacion" },
      { id: 2, code: "ciclismo" },
      { id: 3, code: "carrera" },
    ],
    zones: [
      { id: 7, code: "Z3", discipline_id: 1 },
      { id: 10, code: "Z4", discipline_id: 1 },
      { id: 13, code: "Z5", discipline_id: 1 },
      { id: 11, code: "Z4", discipline_id: 2 },
      { id: 14, code: "Z5", discipline_id: 2 },
    ],
    objectives: [{ id: 5, code: "desarrollo_generico" }],
    athleteLevels: [{ id: 10, n: 10 }],
    workoutTags: [
      { id: 100, code: "umbral" },
      { id: 101, code: "intervalos_series" },
      { id: 102, code: "vo2max" },
      { id: 103, code: "aerobico_bajo" },
      { id: 104, code: "recuperacion" },
      { id: 105, code: "continuo" },
    ],
    nextBlockId: 9001,
    nextSessionId: "11111111-1111-1111-1111-111111111111",
    inserts: [],
    upserts: [],
    deletes: [],
  };
}

interface QueryFilter {
  col: string;
  val: unknown;
}

function makeSupabase(fx: SupabaseFixture) {
  function builder(table: string) {
    const filters: QueryFilter[] = [];
    const inFilters: Array<{ col: string; vals: unknown[] }> = [];
    let pendingInsert: unknown = null;
    let pendingUpsert: unknown = null;
    let isDelete = false;

    function readRows(): Record<string, unknown>[] {
      if (table === "disciplines") return fx.disciplines as unknown as Record<string, unknown>[];
      if (table === "zones") return fx.zones as unknown as Record<string, unknown>[];
      if (table === "objectives")
        return fx.objectives as unknown as Record<string, unknown>[];
      if (table === "athlete_levels")
        return fx.athleteLevels as unknown as Record<string, unknown>[];
      if (table === "workout_tags")
        return fx.workoutTags as unknown as Record<string, unknown>[];
      return [];
    }

    function applyFilters(rows: Record<string, unknown>[]): Record<string, unknown>[] {
      let out = rows;
      for (const f of filters) {
        out = out.filter((r) => r[f.col] === f.val);
      }
      for (const f of inFilters) {
        const set = new Set(f.vals);
        out = out.filter((r) => set.has(r[f.col]));
      }
      return out;
    }

    const exec = async () => {
      // INSERT path
      if (pendingInsert !== null) {
        fx.inserts.push({ table, values: pendingInsert });
        if (table === "workout_blocks") {
          const id = fx.nextBlockId++;
          return { data: { id }, error: null };
        }
        if (table === "workout_sessions") {
          const id = fx.nextSessionId;
          return { data: { id }, error: null };
        }
        if (table === "session_segments") {
          return { data: null, error: null };
        }
        return { data: null, error: null };
      }

      // UPSERT path (tags)
      if (pendingUpsert !== null) {
        fx.upserts.push({ table, values: pendingUpsert });
        return { data: null, error: null };
      }

      // DELETE path
      if (isDelete) {
        for (const f of filters) {
          fx.deletes.push({ table, col: f.col, val: f.val });
        }
        return { data: null, error: null };
      }

      // SELECT path
      const rows = applyFilters(readRows());
      return { data: rows, error: null };
    };

    const api = {
      select(_cols: string) {
        void _cols;
        return api;
      },
      eq(col: string, val: unknown) {
        filters.push({ col, val });
        return api;
      },
      in(col: string, vals: unknown[]) {
        inFilters.push({ col, vals });
        return api;
      },
      insert(values: unknown) {
        pendingInsert = values;
        return api;
      },
      upsert(values: unknown, _opts?: unknown) {
        void _opts;
        pendingUpsert = values;
        return Promise.resolve(exec());
      },
      delete() {
        isDelete = true;
        return api;
      },
      async single() {
        const r = await exec();
        if (Array.isArray(r.data)) {
          return { data: r.data[0] ?? null, error: r.data.length === 0 ? { message: "no rows" } : null };
        }
        return r;
      },
      async maybeSingle() {
        const r = await exec();
        if (Array.isArray(r.data)) {
          return { data: r.data[0] ?? null, error: null };
        }
        return r;
      },
      then(
        onFulfilled?: (v: { data: unknown; error: unknown }) => unknown,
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
/* Fixtures de input                                                            */
/* -------------------------------------------------------------------------- */

function warmupInput(): CreatePieceInput {
  return {
    kind: "warmup",
    name: "Calentamiento 10' progresivo",
    discipline_code: "natacion",
    structure: {
      blocks: [{ reps: 1, zone: "Z1", duration_s: 600, volume_m: null }],
      description: "10' progresivo con drills",
    },
    duration_seconds: 600,
  };
}

function cooldownInput(): CreatePieceInput {
  return {
    kind: "cooldown",
    name: "Vuelta a la calma 10'",
    discipline_code: "natacion",
    structure: {
      blocks: [{ reps: 1, zone: "Z1", duration_s: 600, volume_m: null }],
      description: "Suave 10'",
    },
    duration_seconds: 600,
  };
}

function mainBlockInput(): CreatePieceInput {
  return {
    kind: "main_block",
    name: "4×8' Z4 umbral",
    discipline_code: "natacion",
    structure: {
      blocks: [{ reps: 4, zone: "Z4", duration_s: 480, volume_m: null }],
      description: "Umbral con cadencia controlada",
    },
  };
}

const SAMPLE_PROGRESSION = {
  weeks: 4,
  deload_week: 4,
  deload_pct: 0.6,
  dimension: "reps" as const,
  by_level: {
    N1: { base: 2, increment: 1 },
    N10: { base: 8, increment: 1 },
  },
};

/**
 * Las filas de `session_segments` que se intentaron insertar, aplanadas. El
 * insert es SIEMPRE un array desde que una pieza puede nacer con N series.
 */
function segmentRows(): Array<Record<string, unknown>> {
  return supabaseFixture.inserts
    .filter((i) => i.table === "session_segments")
    .flatMap((i) =>
      (Array.isArray(i.values) ? i.values : [i.values]) as Array<
        Record<string, unknown>
      >,
    );
}

/* -------------------------------------------------------------------------- */
/* Tests                                                                       */
/* -------------------------------------------------------------------------- */

beforeEach(() => {
  supabaseFixture = emptyFixture();
  requestAiProgressionProposalMock.mockClear();
});

describe("createPiece — warmup", () => {
  it("inserta en workout_sessions y NO en workout_blocks", async () => {
    const result = await createPiece(warmupInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.target).toBe("session");
    if (result.target !== "session") return;
    expect(result.session_id).toBe(supabaseFixture.nextSessionId);

    const sessionInserts = supabaseFixture.inserts.filter(
      (i) => i.table === "workout_sessions",
    );
    const blockInserts = supabaseFixture.inserts.filter(
      (i) => i.table === "workout_blocks",
    );
    expect(sessionInserts).toHaveLength(1);
    expect(blockInserts).toHaveLength(0);

    const values = sessionInserts[0].values as Record<string, unknown>;
    expect(values.piece_kind).toBe("warmup");
    expect(values.owner_user_id).toBe("user-123");
    expect(values.discipline_id).toBe(1);
  });

  it("inserta un session_segment de tipo warmup", async () => {
    await createPiece(warmupInput());
    // El insert de segmentos SIEMPRE es un array desde que una pieza puede
    // nacer con N series (antes era un objeto suelto con `position: 1`).
    const rows = segmentRows();
    expect(rows).toHaveLength(1);
    expect(rows[0].segment_kind).toBe("warmup");
    expect(rows[0].session_id).toBe(supabaseFixture.nextSessionId);
    expect(rows[0].position).toBe(1);
  });

  it("upserts tags en workout_session_tags (no en workout_tag_assignments)", async () => {
    await createPiece(warmupInput());
    const sessTags = supabaseFixture.upserts.filter(
      (u) => u.table === "workout_session_tags",
    );
    const blockTags = supabaseFixture.upserts.filter(
      (u) => u.table === "workout_tag_assignments",
    );
    expect(sessTags.length).toBeGreaterThan(0);
    expect(blockTags).toHaveLength(0);
  });
});

/**
 * La regresión que estos tests existen para impedir: `position: 1` estaba
 * CABLEADO, así que una pieza no podía nacer con más de una serie desde la
 * aplicación — aunque el esquema lo aguantara desde siempre y sus 46
 * calentamientos recompuestos tuvieran de 2 a 5 (122 series en total).
 */
describe("createPiece — una pieza de N series", () => {
  function multiSeriesInput(): CreatePieceInput {
    return {
      ...warmupInput(),
      name: "Calentamiento 4 series",
      series: [
        { text: '4x100/15" Z1', volume_meters: 400, swim_role: "warmup" },
        { text: '8x50/10" 1 Z1 - 1 25M25Z1', volume_meters: 400, swim_role: "warmup" },
        { text: "2x 200 AL.", volume_meters: 400, swim_role: "drill" },
        { text: "4x50 PROG 1-4", volume_meters: 200, swim_role: "preset" },
      ],
    };
  }

  it("escribe las 4 series con posiciones 1..4 (nada de `position: 1` cableado)", async () => {
    const result = await createPiece(multiSeriesInput());
    expect(result.ok).toBe(true);

    const rows = segmentRows();
    expect(rows).toHaveLength(4);
    expect(rows.map((r) => r.position)).toEqual([1, 2, 3, 4]);
    expect(rows.map((r) => r.custom_description)).toEqual([
      '4x100/15" Z1',
      '8x50/10" 1 Z1 - 1 25M25Z1',
      "2x 200 AL.",
      "4x50 PROG 1-4",
    ]);
    // Y todas cuelgan de la MISMA sesión.
    expect(new Set(rows.map((r) => r.session_id)).size).toBe(1);
  });

  it("guarda el rol por serie: la activación (`preset`) es la última", async () => {
    await createPiece(multiSeriesInput());
    const roles = segmentRows().map((r) => r.swim_role);
    expect(roles).toEqual(["warmup", "warmup", "drill", "preset"]);
  });

  it("guarda los metros por serie, no solo el total", async () => {
    await createPiece(multiSeriesInput());
    expect(segmentRows().map((r) => r.volume_meters)).toEqual([
      400, 400, 400, 200,
    ]);
  });

  it("EL CAMINO SIMPLE SIGUE COSTANDO LO MISMO: sin `series` sale 1 sola serie", async () => {
    // La mayoría de vueltas a la calma son de una serie. No mandar `series`
    // conserva exactamente el comportamiento anterior.
    await createPiece(cooldownInput());
    const rows = segmentRows();
    expect(rows).toHaveLength(1);
    expect(rows[0].position).toBe(1);
    expect(rows[0].custom_description).toBe("Suave 10'");
    expect(rows[0].duration_seconds).toBe(600);
    expect(rows[0].swim_role).toBe(null);
  });

  it("rechaza una serie vacía en vez de escribir un segmento sin contenido", async () => {
    const result = await createPiece({
      ...warmupInput(),
      series: [{ text: '4x100/15" Z1' }, { text: "   " }],
    });
    expect(result.ok).toBe(false);
    expect(segmentRows()).toHaveLength(0);
  });
});

describe("createPiece — cooldown", () => {
  it("inserta segment_kind=cooldown en workout_sessions", async () => {
    const result = await createPiece(cooldownInput());
    expect(result.ok).toBe(true);
    if (!result.ok || result.target !== "session") {
      throw new Error("expected session target");
    }
    expect(segmentRows()[0].segment_kind).toBe("cooldown");
    const sessionVals = supabaseFixture.inserts.find(
      (i) => i.table === "workout_sessions",
    )!.values as Record<string, unknown>;
    expect(sessionVals.piece_kind).toBe("cooldown");
  });

  it("NO toca workout_blocks", async () => {
    await createPiece(cooldownInput());
    expect(
      supabaseFixture.inserts.filter((i) => i.table === "workout_blocks"),
    ).toHaveLength(0);
  });
});

describe("createPiece — main_block", () => {
  it("inserta en workout_blocks y NO en workout_sessions", async () => {
    const result = await createPiece(mainBlockInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.target).toBe("block");
    if (result.target !== "block") return;
    expect(result.block_id).toBe(9001);

    const blockInserts = supabaseFixture.inserts.filter(
      (i) => i.table === "workout_blocks",
    );
    const sessionInserts = supabaseFixture.inserts.filter(
      (i) => i.table === "workout_sessions",
    );
    const segmentInserts = supabaseFixture.inserts.filter(
      (i) => i.table === "session_segments",
    );
    expect(blockInserts).toHaveLength(1);
    expect(sessionInserts).toHaveLength(0);
    expect(segmentInserts).toHaveLength(0);
  });

  it("setea owner_user_id = auth.uid() y los defaults correctos", async () => {
    await createPiece(mainBlockInput());
    const blockVals = supabaseFixture.inserts.find(
      (i) => i.table === "workout_blocks",
    )!.values as Record<string, unknown>;
    expect(blockVals.owner_user_id).toBe("user-123");
    expect(blockVals.discipline_id).toBe(1);
    expect(blockVals.zone_id).toBe(10); // Z4 + natacion → id 10
    expect(blockVals.objective_id).toBe(5); // desarrollo_generico
    expect(blockVals.level_id).toBe(10); // n=10
    expect(blockVals.target_duration_seconds).toBe(4 * 480);
  });

  it("persiste structure como jsonb en la columna structure", async () => {
    await createPiece(mainBlockInput());
    const blockVals = supabaseFixture.inserts.find(
      (i) => i.table === "workout_blocks",
    )!.values as Record<string, unknown>;
    const structure = blockVals.structure as { blocks: unknown[]; description: string };
    expect(structure).toBeDefined();
    expect(structure.blocks).toHaveLength(1);
    expect(structure.description).toBe("Umbral con cadencia controlada");
  });

  it("persiste progression_rules en su columna dedicada (no en notes)", async () => {
    await createPiece({ ...mainBlockInput(), progressionRules: SAMPLE_PROGRESSION });
    const blockVals = supabaseFixture.inserts.find(
      (i) => i.table === "workout_blocks",
    )!.values as Record<string, unknown>;
    expect(blockVals.progression_rules).toEqual(SAMPLE_PROGRESSION);
    // notes no debe contener el marker hack legacy.
    const notes = (blockVals.notes as string | null) ?? "";
    expect(notes).not.toContain("[progression_rules:");
  });

  it("progression_rules = null cuando no se pasa", async () => {
    await createPiece(mainBlockInput());
    const blockVals = supabaseFixture.inserts.find(
      (i) => i.table === "workout_blocks",
    )!.values as Record<string, unknown>;
    expect(blockVals.progression_rules).toBeNull();
  });

  it("con progression_rules en el form → source='coach', accepted_at fijado, NO llama a la IA", async () => {
    await createPiece({ ...mainBlockInput(), progressionRules: SAMPLE_PROGRESSION });
    const blockVals = supabaseFixture.inserts.find(
      (i) => i.table === "workout_blocks",
    )!.values as Record<string, unknown>;
    expect(blockVals.progression_proposal_source).toBe("coach");
    expect(blockVals.progression_rules_accepted_at).toBeTruthy();
    // Esperar a que el microtask del fire-and-forget se procese.
    await new Promise((r) => setTimeout(r, 0));
    expect(requestAiProgressionProposalMock).not.toHaveBeenCalled();
  });

  it("sin progression_rules → source=NULL + accepted_at=NULL + dispara llamada a la IA (fire-and-forget)", async () => {
    const result = await createPiece(mainBlockInput());
    expect(result.ok).toBe(true);
    if (!result.ok || result.target !== "block") return;

    const blockVals = supabaseFixture.inserts.find(
      (i) => i.table === "workout_blocks",
    )!.values as Record<string, unknown>;
    expect(blockVals.progression_rules).toBeNull();
    expect(blockVals.progression_proposal_source).toBeNull();
    expect(blockVals.progression_rules_accepted_at).toBeNull();

    // El trigger se hace via dynamic import dentro de un microtask. Esperamos.
    await new Promise((r) => setTimeout(r, 10));
    expect(requestAiProgressionProposalMock).toHaveBeenCalledTimes(1);
    expect(requestAiProgressionProposalMock).toHaveBeenCalledWith({
      blockId: result.block_id,
    });
  });

  it("deriva zone_id de la zona 'primary' (mayor reps×duración)", async () => {
    // Mezcla Z3 (1 rep × 60s = 60) + Z4 (4×480 = 1920). Z4 debe ganar.
    const input: CreatePieceInput = {
      kind: "main_block",
      name: "Z3 calentito + Z4 fuerte",
      discipline_code: "natacion",
      structure: {
        blocks: [
          { reps: 1, zone: "Z3", duration_s: 60, volume_m: null },
          { reps: 4, zone: "Z4", duration_s: 480, volume_m: null },
        ],
      },
    };
    await createPiece(input);
    const blockVals = supabaseFixture.inserts.find(
      (i) => i.table === "workout_blocks",
    )!.values as Record<string, unknown>;
    expect(blockVals.zone_id).toBe(10); // Z4 natación
  });

  it("upserts tags en workout_tag_assignments con source='auto_form'", async () => {
    await createPiece(mainBlockInput());
    const tagUpserts = supabaseFixture.upserts.filter(
      (u) => u.table === "workout_tag_assignments",
    );
    expect(tagUpserts).toHaveLength(1);
    const rows = tagUpserts[0].values as Array<Record<string, unknown>>;
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      expect(r.block_id).toBe(9001);
      expect(r.source).toBe("auto_form");
      expect(typeof r.tag_id).toBe("number");
    }
    // Z4 → tag "umbral" debe estar.
    const tagIds = rows.map((r) => r.tag_id);
    expect(tagIds).toContain(100); // umbral
  });

  it("rechaza si la disciplina no existe", async () => {
    const input = { ...mainBlockInput(), discipline_code: "fantasma" };
    const result = await createPiece(input);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("Disciplina");
  });

  it("rechaza si la zona no existe para la disciplina", async () => {
    // Z8 no está en el fixture para ninguna disciplina.
    const input: CreatePieceInput = {
      kind: "main_block",
      name: "Z8 inexistente",
      discipline_code: "natacion",
      structure: {
        blocks: [{ reps: 4, zone: "Z8", duration_s: 60, volume_m: null }],
      },
    };
    const result = await createPiece(input);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.toLowerCase()).toContain("zona");
  });

  it("NO toca workout_session_tags", async () => {
    await createPiece(mainBlockInput());
    const sessTagUpserts = supabaseFixture.upserts.filter(
      (u) => u.table === "workout_session_tags",
    );
    expect(sessTagUpserts).toHaveLength(0);
  });
});

describe("createPiece — input validation", () => {
  it("rechaza nombre vacío", async () => {
    const result = await createPiece({ ...mainBlockInput(), name: "   " });
    expect(result.ok).toBe(false);
  });

  it("rechaza discipline_code vacío", async () => {
    const result = await createPiece({ ...mainBlockInput(), discipline_code: "" });
    expect(result.ok).toBe(false);
  });
});
