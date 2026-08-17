/**
 * Tests de `saveWarmupsToLibrary` (server action): GUARDADO + ASOCIACIÓN de las
 * piezas de calentamiento que propone el copiloto, en LAS TRES DISCIPLINAS.
 *
 * Lo que se blinda aquí es la mitad "y que se guarden asociados" del encargo:
 *  - cada pieza aceptada aterriza como `workout_sessions` kind='template' del
 *    coach + un `session_segments` con la notación (el mismo modelo que las 15
 *    plantillas del seed y que lee el picker manual),
 *  - LA CANTIDAD ATERRIZA EN LA COLUMNA DE SU MEDIDA: metros en natación,
 *    SEGUNDOS en bici y carrera. Es la razón de ser de este módulo: guardar una
 *    duración en `volume_meters` es un dato corrupto que el selector lee como
 *    tamaño de la pieza,
 *  - `swim_role` solo se escribe en natación (fuera de ella no significa nada),
 *  - la elegida queda como `default_warmup_session_id` del bloque,
 *  - si se aceptan VARIAS, solo una se asocia y las demás quedan en la
 *    biblioteca (decisión documentada en la cabecera de la action),
 *  - si la asociación falla, las piezas NO se pierden: se avisa,
 *  - "falló la consulta" y "no existe la disciplina" NO son el mismo error.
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
  saveWarmupsToLibrary,
  resolveBlockIdForWorkout,
  type SaveWarmupsInput,
} from "./warmup-save-actions";

/* -------------------------------------------------------------------------- */
/* Fake Supabase                                                               */
/* -------------------------------------------------------------------------- */

interface InsertCall {
  table: string;
  values: Record<string, unknown>;
}

interface Fixture {
  /** Catálogo de disciplinas. Se busca por `code`, como hace la action. */
  disciplineIdByCode: Record<string, number>;
  /** true = la consulta de disciplinas revienta (distinto de "no hay fila"). */
  failDisciplineLookup: boolean;
  sessionIds: string[];
  inserts: InsertCall[];
  deletes: Array<{ table: string; val: unknown }>;
  failSegmentInsertOnCall: number | null;
  blockIdForWorkout: number | null;
}

function emptyFixture(): Fixture {
  return {
    disciplineIdByCode: { natacion: 1, ciclismo: 2, carrera: 3 },
    failDisciplineLookup: false,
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
        if (fx.failDisciplineLookup) {
          return { data: null, error: { message: "connection reset" } };
        }
        const code = filters.find((f) => f.col === "code")?.val as string | undefined;
        const id = code ? fx.disciplineIdByCode[code] : undefined;
        if (id == null) return { data: [], error: null };
        return { data: [{ id, code }], error: null };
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

/** Natación: la cantidad son METROS. */
function input(overrides: Partial<SaveWarmupsInput> = {}): SaveWarmupsInput {
  return {
    discipline_code: "natacion",
    kind: "warmup",
    attach_index: 0,
    proposals: [
      {
        name: "Calentamiento natación 600 m · Técnica + progresivos",
        text: '300Z1 + 4x50Z2 r=15" + 4x25Z3 r=10"',
        total_amount: 600,
        rationale: "Soltar, técnica y activación ascendente hacia Z4.",
      },
      {
        name: "Calentamiento natación 600 m · Estilos mezclados",
        text: '400Z1 + 4x50Z2 r=15"',
        total_amount: 600,
        rationale: "Movilidad de hombro y cadera antes del umbral.",
      },
    ],
    ...overrides,
  };
}

/** Bici/carrera: la MISMA forma, pero la cantidad son SEGUNDOS. */
function inputPorTiempo(
  discipline_code: "ciclismo" | "carrera",
  overrides: Partial<SaveWarmupsInput> = {},
): SaveWarmupsInput {
  return {
    discipline_code,
    kind: "warmup",
    attach_index: 0,
    proposals: [
      {
        name: `Calentamiento ${discipline_code} 15' · Rampa a Z4`,
        text: "10' Z1 + 3x1' Z3 r=1' + 2' Z1",
        total_amount: 900,
        rationale: "Rampa progresiva y priming corto antes del umbral.",
      },
    ],
    ...overrides,
  };
}

function sesiones() {
  return fixture.inserts.filter((i) => i.table === "workout_sessions");
}

function segmentos() {
  return fixture.inserts.filter((i) => i.table === "session_segments");
}

beforeEach(() => {
  fixture = emptyFixture();
  updateBlockWarmupCooldownMock.mockClear();
  updateBlockWarmupCooldownMock.mockResolvedValue({ ok: true as const });
});

/* -------------------------------------------------------------------------- */
/* Tests                                                                       */
/* -------------------------------------------------------------------------- */

describe("saveWarmupsToLibrary — guardado", () => {
  it("guarda cada pieza como plantilla del coach (kind='template', piece_kind)", async () => {
    const res = await saveWarmupsToLibrary(input());
    expect(res.ok).toBe(true);

    expect(sesiones()).toHaveLength(2);
    for (const s of sesiones()) {
      expect(s.values.kind).toBe("template");
      // Sin `piece_kind` la pieza es invisible en el picker: fue un bug real.
      expect(s.values.piece_kind).toBe("warmup");
      expect(s.values.owner_user_id).toBe("user-123");
      expect(s.values.discipline_id).toBe(1);
    }
    expect(sesiones()[0].values.name).toContain("Técnica + progresivos");
    expect(sesiones()[0].values.notes).toContain("activación ascendente");
  });

  it("guarda la notación como session_segments con el segment_kind correcto", async () => {
    await saveWarmupsToLibrary(input());
    expect(segmentos()).toHaveLength(2);
    expect(segmentos()[0].values.segment_kind).toBe("warmup");
    expect(segmentos()[0].values.position).toBe(1);
    expect(segmentos()[0].values.custom_description).toContain("300Z1");
    // Es contenido inline, no una referencia a un `workouts` existente.
    expect(segmentos()[0].values.workout_id).toBeNull();
  });

  it("la vuelta a la calma usa segment_kind='cooldown'", async () => {
    await saveWarmupsToLibrary(input({ kind: "cooldown" }));
    expect(segmentos()[0].values.segment_kind).toBe("cooldown");
    expect(sesiones()[0].values.piece_kind).toBe("cooldown");
  });

  it("sin propuestas → error de validación, sin tocar la BD", async () => {
    const res = await saveWarmupsToLibrary(input({ proposals: [] }));
    expect(res.ok).toBe(false);
    expect(fixture.inserts).toHaveLength(0);
  });

  it("si falla el segundo segmento, se hace rollback de TODA la tanda", async () => {
    fixture.failSegmentInsertOnCall = 2;
    const res = await saveWarmupsToLibrary(input());
    expect(res.ok).toBe(false);
    // Se borra la sesión huérfana de la 2ª y también la 1ª ya guardada.
    expect(fixture.deletes.map((d) => d.val).sort()).toEqual(["s-1", "s-2"]);
  });
});

describe("saveWarmupsToLibrary — la medida es la de la disciplina", () => {
  it("natación: la cantidad son METROS → volume_meters, duration_seconds NULL", async () => {
    await saveWarmupsToLibrary(input());
    expect(segmentos()[0].values.volume_meters).toBe(600);
    expect(segmentos()[0].values.duration_seconds).toBeNull();
  });

  it("natación: la cabecera NO inventa una duración a partir de los metros", async () => {
    await saveWarmupsToLibrary(input());
    expect(sesiones()[0].values.total_duration_estimate_s).toBeNull();
  });

  it.each([
    ["ciclismo", 2],
    ["carrera", 3],
  ] as const)(
    "%s: la cantidad son SEGUNDOS → duration_seconds, y volume_meters queda NULL",
    async (code, disciplineId) => {
      const res = await saveWarmupsToLibrary(inputPorTiempo(code));
      expect(res.ok).toBe(true);

      expect(sesiones()[0].values.discipline_id).toBe(disciplineId);
      expect(segmentos()[0].values.duration_seconds).toBe(900);
      // La trampa que motivó todo esto: 900 en la columna de metros se leería
      // como una pieza de 900 m de nado.
      expect(segmentos()[0].values.volume_meters).toBeNull();
    },
  );

  it.each(["ciclismo", "carrera"] as const)(
    "%s: la cabecera sí guarda la duración estimada (el picker pinta ahí el tamaño)",
    async (code) => {
      await saveWarmupsToLibrary(inputPorTiempo(code));
      expect(sesiones()[0].values.total_duration_estimate_s).toBe(900);
    },
  );

  it("sin cantidad, ninguna de las dos columnas se inventa un número", async () => {
    await saveWarmupsToLibrary(
      inputPorTiempo("ciclismo", {
        proposals: [{ name: "Rampa suelta", text: "10' Z1", total_amount: null }],
      }),
    );
    expect(segmentos()[0].values.duration_seconds).toBeNull();
    expect(segmentos()[0].values.volume_meters).toBeNull();
  });
});

describe("saveWarmupsToLibrary — swim_role solo en natación", () => {
  it("natación marca el rol fino de la serie", async () => {
    await saveWarmupsToLibrary(input());
    expect(segmentos()[0].values.swim_role).toBe("warmup");
  });

  it("natación: la vuelta a la calma va con rol 'cooldown'", async () => {
    await saveWarmupsToLibrary(input({ kind: "cooldown" }));
    expect(segmentos()[0].values.swim_role).toBe("cooldown");
  });

  it.each(["ciclismo", "carrera"] as const)(
    "%s deja swim_role NULL: fuera de natación no significa nada",
    async (code) => {
      await saveWarmupsToLibrary(inputPorTiempo(code));
      expect(segmentos()[0].values.swim_role).toBeNull();
    },
  );
});

describe("saveWarmupsToLibrary — la disciplina es obligatoria y explícita", () => {
  it("sin discipline_code → error legible, sin tocar la BD (nada de default a natación)", async () => {
    const sinDisciplina = { ...input() } as Partial<SaveWarmupsInput>;
    delete sinDisciplina.discipline_code;

    const res = await saveWarmupsToLibrary(sinDisciplina as SaveWarmupsInput);
    expect(res.ok).toBe(false);
    expect(res.ok === false && res.error).toMatch(/disciplina/i);
    expect(fixture.inserts).toHaveLength(0);
  });

  it("una disciplina fuera del vocabulario no se cuela", async () => {
    const res = await saveWarmupsToLibrary(
      input({ discipline_code: "triatlon" as never }),
    );
    expect(res.ok).toBe(false);
    expect(fixture.inserts).toHaveLength(0);
  });

  it("si la CONSULTA de disciplinas falla, se dice que falló (no «no existe»)", async () => {
    fixture.failDisciplineLookup = true;
    const res = await saveWarmupsToLibrary(inputPorTiempo("ciclismo"));
    expect(res.ok).toBe(false);
    expect(res.ok === false && res.error).toMatch(/falló la consulta/i);
    expect(fixture.inserts).toHaveLength(0);
  });

  it("si la disciplina NO está en el catálogo, el error es otro distinto", async () => {
    fixture.disciplineIdByCode = { natacion: 1 };
    const res = await saveWarmupsToLibrary(inputPorTiempo("carrera"));
    expect(res.ok).toBe(false);
    expect(res.ok === false && res.error).toMatch(/no existe la disciplina/i);
    expect(fixture.inserts).toHaveLength(0);
  });
});

describe("saveWarmupsToLibrary — asociación al bloque", () => {
  it("asocia la elegida como calentamiento por defecto del bloque", async () => {
    const res = await saveWarmupsToLibrary(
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

  it("una pieza de bici se asocia igual que una de nado", async () => {
    const res = await saveWarmupsToLibrary(
      inputPorTiempo("ciclismo", { attach_to_block_id: 77 }),
    );
    expect(res.ok).toBe(true);
    expect(updateBlockWarmupCooldownMock).toHaveBeenCalledWith({
      blockId: 77,
      default_warmup_session_id: "s-1",
    });
  });

  it("con varias aceptadas, SOLO una se asocia; el resto queda en la biblioteca", async () => {
    const res = await saveWarmupsToLibrary(
      input({ attach_to_block_id: 514, attach_index: 0 }),
    );
    expect(res.ok).toBe(true);
    // Dos guardadas…
    expect(res.ok && res.data?.saved).toHaveLength(2);
    // …y una sola llamada de asociación.
    expect(updateBlockWarmupCooldownMock).toHaveBeenCalledTimes(1);
  });

  it("una vuelta a la calma se asocia a la columna de cooldown", async () => {
    await saveWarmupsToLibrary(input({ kind: "cooldown", attach_to_block_id: 514 }));
    expect(updateBlockWarmupCooldownMock).toHaveBeenCalledWith({
      blockId: 514,
      default_cooldown_session_id: "s-1",
    });
  });

  it("sin bloque destino, guarda y no asocia nada", async () => {
    const res = await saveWarmupsToLibrary(input());
    expect(res.ok).toBe(true);
    expect(updateBlockWarmupCooldownMock).not.toHaveBeenCalled();
    expect(res.ok && res.data?.attached_session_id).toBeNull();
  });

  it("si la asociación falla, las piezas NO se pierden: se guardan y se avisa", async () => {
    // El ejemplo YA NO puede ser «bloque canónico»: desde el 2026-08-17 esa es
    // justamente la asociación que sí se permite (ver `updateBlockWarmupCooldown`).
    updateBlockWarmupCooldownMock.mockResolvedValue({
      ok: false,
      error: "No tienes permisos sobre este bloque.",
    } as never);

    const res = await saveWarmupsToLibrary(input({ attach_to_block_id: 9 }));
    expect(res.ok).toBe(true);
    expect(res.ok && res.data?.saved).toHaveLength(2);
    expect(res.ok && res.data?.attached_session_id).toBeNull();
    expect(res.ok && res.data?.attach_warning).toMatch(/permisos/);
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
