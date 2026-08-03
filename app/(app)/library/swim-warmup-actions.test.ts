/**
 * Tests de `saveSwimWarmupsToLibrary` (server action): GUARDADO + ASOCIACIÓN de
 * los calentamientos que propone el copiloto.
 *
 * Lo que se blinda aquí es la mitad "y que se guarden asociados" del encargo:
 *  - cada pieza aceptada aterriza como `workout_sessions` kind='template' del
 *    coach + un `session_segments` con la notación (el mismo modelo que las 15
 *    plantillas del seed y que lee el picker manual),
 *  - la elegida queda como `default_warmup_session_id` del bloque,
 *  - si se aceptan VARIAS, solo una se asocia y las demás quedan en la
 *    biblioteca (decisión documentada en la cabecera de la action),
 *  - si la asociación falla, las piezas NO se pierden: se avisa.
 *
 * Mocks: `requireUser`, `createClient` (supabase fluido falso), `next/cache` y
 * la action de asociación del picker (que es la que ya valida propiedad).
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

const updateBlockWarmupCooldownMock = vi.fn(async () => ({ ok: true as const }));
vi.mock("@/app/(app)/library/blocks/[blockId]/actions", () => ({
  updateBlockWarmupCooldown: (...args: unknown[]) =>
    updateBlockWarmupCooldownMock(...(args as [])),
}));

let fixture: Fixture = emptyFixture();
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => makeSupabase(fixture)),
}));

import {
  saveSwimWarmupsToLibrary,
  resolveBlockIdForWorkout,
  type SaveSwimWarmupsInput,
} from "./swim-warmup-actions";

/* -------------------------------------------------------------------------- */
/* Fake Supabase                                                               */
/* -------------------------------------------------------------------------- */

interface InsertCall {
  table: string;
  values: Record<string, unknown>;
}

interface Fixture {
  disciplineId: number | null;
  sessionIds: string[];
  inserts: InsertCall[];
  deletes: Array<{ table: string; val: unknown }>;
  failSegmentInsertOnCall: number | null;
  blockIdForWorkout: number | null;
}

function emptyFixture(): Fixture {
  return {
    disciplineId: 1,
    sessionIds: ["s-1", "s-2", "s-3"],
    inserts: [],
    deletes: [],
    failSegmentInsertOnCall: null,
    blockIdForWorkout: 514,
  };
}

function makeSupabase(fx: Fixture) {
  let sessionInsertCount = 0;
  let segmentInsertCount = 0;

  function builder(table: string) {
    const filters: Array<{ col: string; val: unknown }> = [];
    let pendingInsert: Record<string, unknown> | null = null;
    let isDelete = false;

    const exec = async () => {
      if (pendingInsert !== null) {
        if (table === "workout_sessions") {
          const id = fx.sessionIds[sessionInsertCount] ?? `s-${sessionInsertCount + 1}`;
          sessionInsertCount += 1;
          fx.inserts.push({ table, values: pendingInsert });
          return { data: { id }, error: null };
        }
        if (table === "session_segments") {
          segmentInsertCount += 1;
          if (fx.failSegmentInsertOnCall === segmentInsertCount) {
            return { data: null, error: { message: "boom" } };
          }
          fx.inserts.push({ table, values: pendingInsert });
          return { data: null, error: null };
        }
        fx.inserts.push({ table, values: pendingInsert });
        return { data: null, error: null };
      }

      if (isDelete) {
        for (const f of filters) fx.deletes.push({ table, val: f.val });
        return { data: null, error: null };
      }

      if (table === "disciplines") {
        if (fx.disciplineId == null) return { data: [], error: null };
        return { data: [{ id: fx.disciplineId, code: "natacion" }], error: null };
      }
      if (table === "workouts") {
        if (fx.blockIdForWorkout == null) return { data: [], error: null };
        return { data: [{ block_id: fx.blockIdForWorkout }], error: null };
      }
      return { data: [], error: null };
    };

    const api = {
      select: () => api,
      eq(col: string, val: unknown) {
        filters.push({ col, val });
        return api;
      },
      insert(values: Record<string, unknown>) {
        pendingInsert = values;
        return api;
      },
      delete() {
        isDelete = true;
        return api;
      },
      async single() {
        const r = await exec();
        if (Array.isArray(r.data)) {
          const row = r.data[0] ?? null;
          return { data: row, error: row ? null : { message: "no rows" } };
        }
        return r;
      },
      async maybeSingle() {
        const r = await exec();
        if (Array.isArray(r.data)) return { data: r.data[0] ?? null, error: null };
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
/* Input                                                                       */
/* -------------------------------------------------------------------------- */

function input(overrides: Partial<SaveSwimWarmupsInput> = {}): SaveSwimWarmupsInput {
  return {
    kind: "warmup",
    attach_index: 0,
    proposals: [
      {
        name: "Calentamiento natación 600 m · Técnica + progresivos",
        text: '300Z1 + 4x50Z2 r=15" + 4x25Z3 r=10"',
        total_volume_m: 600,
        rationale: "Soltar, técnica y activación ascendente hacia Z4.",
      },
      {
        name: "Calentamiento natación 600 m · Estilos mezclados",
        text: '400Z1 + 4x50Z2 r=15"',
        total_volume_m: 600,
        rationale: "Movilidad de hombro y cadera antes del umbral.",
      },
    ],
    ...overrides,
  };
}

beforeEach(() => {
  fixture = emptyFixture();
  updateBlockWarmupCooldownMock.mockClear();
  updateBlockWarmupCooldownMock.mockResolvedValue({ ok: true as const });
});

/* -------------------------------------------------------------------------- */
/* Tests                                                                       */
/* -------------------------------------------------------------------------- */

describe("saveSwimWarmupsToLibrary — guardado", () => {
  it("guarda cada pieza como plantilla del coach (kind='template', natación)", async () => {
    const res = await saveSwimWarmupsToLibrary(input());
    expect(res.ok).toBe(true);

    const sessions = fixture.inserts.filter((i) => i.table === "workout_sessions");
    expect(sessions).toHaveLength(2);
    for (const s of sessions) {
      expect(s.values.kind).toBe("template");
      expect(s.values.owner_user_id).toBe("user-123");
      expect(s.values.discipline_id).toBe(1);
    }
    expect(sessions[0].values.name).toContain("Técnica + progresivos");
    expect(sessions[0].values.notes).toContain("activación ascendente");
  });

  it("guarda la notación como session_segments con el segment_kind correcto", async () => {
    await saveSwimWarmupsToLibrary(input());
    const segments = fixture.inserts.filter((i) => i.table === "session_segments");
    expect(segments).toHaveLength(2);
    expect(segments[0].values.segment_kind).toBe("warmup");
    expect(segments[0].values.position).toBe(1);
    expect(segments[0].values.custom_description).toContain("300Z1");
    expect(segments[0].values.volume_meters).toBe(600);
    // Es contenido inline, no una referencia a un `workouts` existente.
    expect(segments[0].values.workout_id).toBeNull();
  });

  it("la vuelta a la calma usa segment_kind='cooldown'", async () => {
    await saveSwimWarmupsToLibrary(input({ kind: "cooldown" }));
    const segments = fixture.inserts.filter((i) => i.table === "session_segments");
    expect(segments[0].values.segment_kind).toBe("cooldown");
  });

  it("sin propuestas → error de validación, sin tocar la BD", async () => {
    const res = await saveSwimWarmupsToLibrary(input({ proposals: [] }));
    expect(res.ok).toBe(false);
    expect(fixture.inserts).toHaveLength(0);
  });

  it("si falla el segundo segmento, se hace rollback de TODA la tanda", async () => {
    fixture.failSegmentInsertOnCall = 2;
    const res = await saveSwimWarmupsToLibrary(input());
    expect(res.ok).toBe(false);
    // Se borra la sesión huérfana de la 2ª y también la 1ª ya guardada.
    expect(fixture.deletes.map((d) => d.val).sort()).toEqual(["s-1", "s-2"]);
  });
});

describe("saveSwimWarmupsToLibrary — asociación al bloque", () => {
  it("asocia la elegida como calentamiento por defecto del bloque", async () => {
    const res = await saveSwimWarmupsToLibrary(
      input({ attach_to_block_id: 514, attach_index: 0 }),
    );
    expect(res.ok).toBe(true);
    expect(updateBlockWarmupCooldownMock).toHaveBeenCalledWith({
      blockId: 514,
      default_warmup_session_id: "s-1",
    });
    expect(res.ok && res.data?.attached_session_id).toBe("s-1");
    expect(res.ok && res.data?.attached_block_id).toBe(514);
  });

  it("con varias aceptadas, SOLO una se asocia; el resto queda en la biblioteca", async () => {
    const res = await saveSwimWarmupsToLibrary(
      input({ attach_to_block_id: 514, attach_index: 0 }),
    );
    expect(res.ok).toBe(true);
    // Dos guardadas…
    expect(res.ok && res.data?.saved).toHaveLength(2);
    // …y una sola llamada de asociación.
    expect(updateBlockWarmupCooldownMock).toHaveBeenCalledTimes(1);
  });

  it("una vuelta a la calma se asocia a la columna de cooldown", async () => {
    await saveSwimWarmupsToLibrary(
      input({ kind: "cooldown", attach_to_block_id: 514 }),
    );
    expect(updateBlockWarmupCooldownMock).toHaveBeenCalledWith({
      blockId: 514,
      default_cooldown_session_id: "s-1",
    });
  });

  it("sin bloque destino, guarda y no asocia nada", async () => {
    const res = await saveSwimWarmupsToLibrary(input());
    expect(res.ok).toBe(true);
    expect(updateBlockWarmupCooldownMock).not.toHaveBeenCalled();
    expect(res.ok && res.data?.attached_session_id).toBeNull();
  });

  it("si la asociación falla, las piezas NO se pierden: se guardan y se avisa", async () => {
    updateBlockWarmupCooldownMock.mockResolvedValue({
      ok: false,
      error: "Los bloques canónicos no se pueden editar.",
    } as never);

    const res = await saveSwimWarmupsToLibrary(input({ attach_to_block_id: 9 }));
    expect(res.ok).toBe(true);
    expect(res.ok && res.data?.saved).toHaveLength(2);
    expect(res.ok && res.data?.attached_session_id).toBeNull();
    expect(res.ok && res.data?.attach_warning).toMatch(/canónicos/);
  });
});

describe("resolveBlockIdForWorkout", () => {
  it("traduce el id de entreno al bloque que lleva la asociación", async () => {
    const res = await resolveBlockIdForWorkout(42);
    expect(res.ok && res.data?.block_id).toBe(514);
  });

  it("entreno inexistente → error legible", async () => {
    fixture.blockIdForWorkout = null;
    const res = await resolveBlockIdForWorkout(42);
    expect(res.ok).toBe(false);
  });

  it("id no válido → error, sin consultar", async () => {
    const res = await resolveBlockIdForWorkout(-1);
    expect(res.ok).toBe(false);
  });
});
