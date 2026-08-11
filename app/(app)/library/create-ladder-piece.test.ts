/**
 * Tests para `createLadderPiece` / `getAuthorAnchorLevel` (server actions,
 * `new-piece-actions.ts`) — el camino nuevo "notación primero" que SÍ escribe
 * peldaños reales (a diferencia de `createPiece`, cubierto aparte en
 * `new-piece-actions.test.ts` y sin tocar).
 *
 * `upsertCellCore`/`setLadderCore` (lib/library/catalog-cell-core.ts) se
 * mockean por completo: son el núcleo YA existente que usa la Hoja del
 * catálogo, con su propia responsabilidad de parseo/escritura. Estos tests
 * verifican SOLO la orquestación nueva: resolución del nivel-ancla, el
 * branching "variants" vs "levels", qué bloque se marca como "principal", y
 * los efectos secundarios (nombre visible, progresión semanal opcional).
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

const requestAiProgressionProposalMock = vi.fn(async (_input: unknown) => ({
  ok: true,
}));
vi.mock("@/app/(app)/library/blocks/[blockId]/actions", () => ({
  requestAiProgressionProposal: (input: unknown) =>
    requestAiProgressionProposalMock(input),
}));

interface FakeCoord {
  discipline_code: string;
  zone_code: string;
  objective_code: string;
  level_n: number;
}

type UpsertCellResult =
  | { ok: true; data: { block_id: number } }
  | { ok: false; error: string };
type SetLadderResult =
  | { ok: true; data: { block_id: number; count: number } }
  | { ok: false; error: string };

const upsertCellCoreMock = vi.fn(
  async (
    _supabase: unknown,
    _userId: string,
    coord: FakeCoord,
    _text: string,
    _name?: string,
  ): Promise<UpsertCellResult> => ({ ok: true, data: { block_id: 1000 + coord.level_n } }),
);
const setLadderCoreMock = vi.fn(
  async (
    _supabase: unknown,
    _userId: string,
    coord: FakeCoord,
    peldanos: Array<{ peldano: number; text: string }>,
  ): Promise<SetLadderResult> => ({
    ok: true,
    data: { block_id: 2000 + coord.level_n, count: peldanos.length },
  }),
);
vi.mock("@/lib/library/catalog-cell-core", () => ({
  upsertCellCore: (...args: Parameters<typeof upsertCellCoreMock>) =>
    upsertCellCoreMock(...args),
  setLadderCore: (...args: Parameters<typeof setLadderCoreMock>) =>
    setLadderCoreMock(...args),
}));

/* -------------------------------------------------------------------------- */
/* Fake Supabase mínimo — solo lo que resolveAuthorAnchorLevel + el update de */
/* seguimiento (notes / progression_rules) necesitan.                         */
/* -------------------------------------------------------------------------- */

interface AnchorFixture {
  disciplines: Array<{ id: number; code: string }>;
  athletes: Array<{ id: number; user_id: string }>;
  athleteDisciplineLevels: Array<{
    athlete_id: number;
    discipline_id: number;
    level_id: number;
  }>;
  athleteLevels: Array<{ id: number; n: number }>;
  updates: Array<{ table: string; values: Record<string, unknown>; id: unknown }>;
}

function emptyAnchorFixture(): AnchorFixture {
  return {
    disciplines: [
      { id: 1, code: "natacion" },
      { id: 2, code: "ciclismo" },
      { id: 3, code: "carrera" },
    ],
    athletes: [],
    athleteDisciplineLevels: [],
    athleteLevels: [],
    updates: [],
  };
}

let fx: AnchorFixture = emptyAnchorFixture();

function makeFakeSupabase(fixture: AnchorFixture) {
  function builder(table: string) {
    const filters: Array<{ col: string; val: unknown }> = [];
    let mode: "select" | "update" = "select";
    let updateValues: Record<string, unknown> | null = null;

    function rows(): Record<string, unknown>[] {
      if (table === "disciplines") return fixture.disciplines as unknown as Record<string, unknown>[];
      if (table === "athletes") return fixture.athletes as unknown as Record<string, unknown>[];
      if (table === "athlete_discipline_levels")
        return fixture.athleteDisciplineLevels as unknown as Record<string, unknown>[];
      if (table === "athlete_levels")
        return fixture.athleteLevels as unknown as Record<string, unknown>[];
      return [];
    }

    function filtered(): Record<string, unknown>[] {
      let out = rows();
      for (const f of filters) out = out.filter((r) => r[f.col] === f.val);
      return out;
    }

    async function exec() {
      if (mode === "update") {
        const idFilter = filters.find((f) => f.col === "id");
        fixture.updates.push({
          table,
          values: updateValues ?? {},
          id: idFilter?.val,
        });
        return { data: null, error: null };
      }
      return { data: filtered(), error: null };
    }

    const api = {
      select(_cols?: string) {
        void _cols;
        mode = "select";
        return api;
      },
      update(values: Record<string, unknown>) {
        mode = "update";
        updateValues = values;
        return api;
      },
      eq(col: string, val: unknown) {
        filters.push({ col, val });
        return api;
      },
      limit(_n: number) {
        void _n;
        return api;
      },
      async maybeSingle() {
        const r = await exec();
        const arr = Array.isArray(r.data) ? r.data : [];
        return { data: arr[0] ?? null, error: null };
      },
      then(
        onFulfilled?: (v: { data: unknown; error: unknown }) => unknown,
        onRejected?: (e: unknown) => unknown,
      ) {
        return exec().then(onFulfilled, onRejected);
      },
    };
    return api;
  }
  return { from: (table: string) => builder(table) };
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => makeFakeSupabase(fx)),
}));

/* -------------------------------------------------------------------------- */
/* Import under test (después de los vi.mock)                                  */
/* -------------------------------------------------------------------------- */

import {
  createLadderPiece,
  getAuthorAnchorLevel,
  type CreateLadderPieceInput,
} from "./new-piece-actions";

/* -------------------------------------------------------------------------- */
/* Helpers de fixture                                                          */
/* -------------------------------------------------------------------------- */

/** Da al coach (user-123) el nivel N8 en Natación. */
function seedAnchorLevel(disciplineCode: string, n: number) {
  const disc = fx.disciplines.find((d) => d.code === disciplineCode)!;
  fx.athletes.push({ id: 500, user_id: "user-123" });
  const levelId = 900 + n;
  fx.athleteLevels.push({ id: levelId, n });
  fx.athleteDisciplineLevels.push({
    athlete_id: 500,
    discipline_id: disc.id,
    level_id: levelId,
  });
}

function baseInput(overrides: Partial<CreateLadderPieceInput> = {}): CreateLadderPieceInput {
  return {
    discipline_code: "natacion",
    zone_code: "Z4",
    mode: "variants",
    lines: [{ text: "4x100Z4 r=20\"" }],
    ...overrides,
  };
}

beforeEach(() => {
  fx = emptyAnchorFixture();
  upsertCellCoreMock.mockClear();
  setLadderCoreMock.mockClear();
  requestAiProgressionProposalMock.mockClear();
});

/* -------------------------------------------------------------------------- */
/* getAuthorAnchorLevel                                                        */
/* -------------------------------------------------------------------------- */

describe("getAuthorAnchorLevel", () => {
  it("devuelve el nivel real del coach en la disciplina", async () => {
    seedAnchorLevel("natacion", 8);
    const res = await getAuthorAnchorLevel({ discipline_code: "natacion" });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.level_n).toBe(8);
  });

  it("cae a 10 si el coach no tiene fila de atleta", async () => {
    const res = await getAuthorAnchorLevel({ discipline_code: "carrera" });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.level_n).toBe(10);
  });

  it("rechaza disciplina no reconocida", async () => {
    const res = await getAuthorAnchorLevel({
      discipline_code: "gimnasio" as never,
    });
    expect(res.ok).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* createLadderPiece — modo "variants"                                        */
/* -------------------------------------------------------------------------- */

describe("createLadderPiece — modo variants", () => {
  it("usa el nivel-ancla del autor cuando no se pasa level_n", async () => {
    seedAnchorLevel("natacion", 8);
    const res = await createLadderPiece(baseInput());
    expect(res.ok).toBe(true);
    expect(setLadderCoreMock).toHaveBeenCalledTimes(1);
    const [, , coord] = setLadderCoreMock.mock.calls[0];
    expect((coord as FakeCoord).level_n).toBe(8);
  });

  it("respeta un level_n explícito por encima del ancla", async () => {
    seedAnchorLevel("natacion", 8);
    await createLadderPiece(baseInput({ level_n: 3 }));
    const [, , coord] = setLadderCoreMock.mock.calls[0];
    expect((coord as FakeCoord).level_n).toBe(3);
  });

  it("construye peldanos 1..N en el orden de las líneas", async () => {
    await createLadderPiece(
      baseInput({
        lines: [{ text: "linea A" }, { text: "linea B" }, { text: "linea C" }],
      }),
    );
    const peldanos = setLadderCoreMock.mock.calls[0][3] as Array<{
      peldano: number;
      text: string;
    }>;
    expect(peldanos).toEqual([
      { peldano: 1, text: "linea A" },
      { peldano: 2, text: "linea B" },
      { peldano: 3, text: "linea C" },
    ]);
  });

  it("propaga el error de setLadderCore sin lanzar", async () => {
    setLadderCoreMock.mockResolvedValueOnce({
      ok: false,
      error: "Zona no válida.",
    });
    const res = await createLadderPiece(baseInput());
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toBe("Zona no válida.");
  });

  it("primary_block_id = el block_id devuelto por setLadderCore", async () => {
    seedAnchorLevel("natacion", 8);
    const res = await createLadderPiece(baseInput());
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.primary_block_id).toBe(2008); // 2000 + level 8
    expect(res.block_ids).toEqual([2008]);
    expect(res.anchor_level).toBe(8);
  });

  it("actualiza notes del bloque principal con el nombre o la primera línea", async () => {
    await createLadderPiece(baseInput({ name: "Umbral 4x100" }));
    const noteUpdate = fx.updates.find(
      (u) => u.table === "workout_blocks" && "notes" in u.values,
    );
    expect(noteUpdate).toBeDefined();
    expect(noteUpdate!.values.notes).toContain("Umbral 4x100");
  });

  it("con progressionRules → las persiste como source coach y NO llama a la IA", async () => {
    const rules = {
      weeks: 4,
      deload_week: 4,
      deload_pct: 0.6,
      dimension: "reps" as const,
      by_level: { N1: { base: 2, increment: 1 }, N10: { base: 8, increment: 1 } },
    };
    await createLadderPiece(baseInput({ progressionRules: rules }));
    const progUpdate = fx.updates.find(
      (u) => u.table === "workout_blocks" && "progression_rules" in u.values,
    );
    expect(progUpdate).toBeDefined();
    expect(progUpdate!.values.progression_proposal_source).toBe("coach");
    expect(requestAiProgressionProposalMock).not.toHaveBeenCalled();
  });

  it("sin progressionRules → dispara la propuesta IA sobre el bloque principal", async () => {
    seedAnchorLevel("natacion", 8);
    const res = await createLadderPiece(baseInput());
    if (!res.ok) throw new Error("expected ok");
    expect(requestAiProgressionProposalMock).toHaveBeenCalledWith({
      blockId: res.primary_block_id,
    });
  });
});

/* -------------------------------------------------------------------------- */
/* createLadderPiece — modo "levels"                                          */
/* -------------------------------------------------------------------------- */

describe("createLadderPiece — modo levels", () => {
  it("llama upsertCellCore una vez por línea, con el level_n de cada una", async () => {
    await createLadderPiece(
      baseInput({
        mode: "levels",
        lines: [
          { text: "N1: 4x50Z4", level_n: 1 },
          { text: "N5: 4x100Z4", level_n: 5 },
          { text: "N10: 4x150Z4", level_n: 10 },
        ],
      }),
    );
    expect(upsertCellCoreMock).toHaveBeenCalledTimes(3);
    const levels = upsertCellCoreMock.mock.calls.map(
      (c) => (c[2] as FakeCoord).level_n,
    );
    expect(levels).toEqual([1, 5, 10]);
  });

  it("elige como principal el bloque cuyo nivel coincide con el ancla del autor", async () => {
    seedAnchorLevel("natacion", 5);
    const res = await createLadderPiece(
      baseInput({
        mode: "levels",
        lines: [
          { text: "N1", level_n: 1 },
          { text: "N5", level_n: 5 },
          { text: "N10", level_n: 10 },
        ],
      }),
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.primary_block_id).toBe(1005); // 1000 + level 5
    expect(res.block_ids).toEqual([1001, 1005, 1010]);
  });

  it("si ningún nivel coincide con el ancla, el principal es el primero escrito", async () => {
    seedAnchorLevel("natacion", 8); // ancla=8, no está entre las líneas
    const res = await createLadderPiece(
      baseInput({
        mode: "levels",
        lines: [
          { text: "N2", level_n: 2 },
          { text: "N4", level_n: 4 },
        ],
      }),
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.primary_block_id).toBe(1002);
  });

  it("rechaza una línea sin level_n en modo levels", async () => {
    const res = await createLadderPiece(
      baseInput({
        mode: "levels",
        lines: [{ text: "sin nivel" }],
      }),
    );
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toContain("nivel");
  });

  it("rechaza dos líneas con el mismo level_n", async () => {
    const res = await createLadderPiece(
      baseInput({
        mode: "levels",
        lines: [
          { text: "primera", level_n: 3 },
          { text: "repetida", level_n: 3 },
        ],
      }),
    );
    expect(res.ok).toBe(false);
  });

  it("corta al primer fallo de upsertCellCore sin seguir con las demás líneas", async () => {
    upsertCellCoreMock
      .mockResolvedValueOnce({ ok: false, error: "Nivel no válido." })
      .mockResolvedValueOnce({ ok: true, data: { block_id: 9999 } });
    const res = await createLadderPiece(
      baseInput({
        mode: "levels",
        lines: [
          { text: "falla", level_n: 1 },
          { text: "no debería llamarse", level_n: 2 },
        ],
      }),
    );
    expect(res.ok).toBe(false);
    expect(upsertCellCoreMock).toHaveBeenCalledTimes(1);
  });
});

/* -------------------------------------------------------------------------- */
/* Validación general                                                          */
/* -------------------------------------------------------------------------- */

describe("createLadderPiece — validación", () => {
  it("rechaza cero líneas", async () => {
    const res = await createLadderPiece(baseInput({ lines: [] }));
    expect(res.ok).toBe(false);
  });

  it("rechaza más de 10 líneas", async () => {
    const lines = Array.from({ length: 11 }, (_, i) => ({ text: `linea ${i}` }));
    const res = await createLadderPiece(baseInput({ lines }));
    expect(res.ok).toBe(false);
  });

  it("rechaza zona no válida", async () => {
    const res = await createLadderPiece(baseInput({ zone_code: "Z9" as never }));
    expect(res.ok).toBe(false);
  });

  it("rechaza disciplina no válida", async () => {
    const res = await createLadderPiece(
      baseInput({ discipline_code: "gimnasio" as never }),
    );
    expect(res.ok).toBe(false);
  });
});
