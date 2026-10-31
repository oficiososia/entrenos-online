/**
 * Tests for the "foto" server actions.
 *
 * Strategy mirrors `new-piece-actions.test.ts`: mock requireUser + next/cache,
 * inject a tiny fake supabase client into a global fixture, then assert on the
 * recorded inserts/upserts/updates/deletes.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// Proper v4 UUIDs (version nibble = 4, variant nibble in 8..b).
const UUID = "11111111-1111-4111-8111-111111111111";
const MICROCYCLE_UUID = "22222222-2222-4222-8222-222222222222";
const PERIODIZATION_UUID = "33333333-3333-4333-8333-333333333333";

/* -------------------------------------------------------------------------- */
/* Mocks                                                                       */
/* -------------------------------------------------------------------------- */

vi.mock("@/lib/auth", () => ({
  requireCoach: vi.fn(async () => ({ id: "user-1" })),
  requireCoachPage: vi.fn(async () => ({ id: "user-1" })),
  getCurrentCoach: vi.fn(async () => ({ id: "user-1" })),
  requireUser: vi.fn(async () => ({ id: "user-1" })),
}));

const revalidatePathMock = vi.fn();
vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => revalidatePathMock(...args),
}));

interface Op {
  table: string;
  kind: "upsert" | "update" | "delete";
  values?: unknown;
  conflict?: string;
  filters?: Array<{ col: string; val: unknown }>;
}

interface Fx {
  disciplines: Array<{ id: number; code: string }>;
  microcyclePeriodization: Map<string, string>;
  ops: Op[];
  forceUpdateError: string | null;
  forceDeleteError: string | null;
}

function makeFixture(): Fx {
  return {
    disciplines: [
      { id: 1, code: "natacion" },
      { id: 2, code: "ciclismo" },
      { id: 3, code: "carrera" },
      { id: 4, code: "gimnasio" },
    ],
    microcyclePeriodization: new Map([[MICROCYCLE_UUID, PERIODIZATION_UUID]]),
    ops: [],
    forceUpdateError: null,
    forceDeleteError: null,
  };
}

let fx: Fx = makeFixture();

function makeSupabase(fx: Fx) {
  function builder(table: string) {
    const filters: Array<{ col: string; val: unknown }> = [];
    let pendingUpsert: { values: unknown; conflict?: string } | null = null;
    let pendingUpdate: unknown = null;
    let isDelete = false;
    let isMaybeSingle = false;

    function readSelect(): Array<Record<string, unknown>> {
      if (table === "disciplines") return fx.disciplines as unknown as Array<Record<string, unknown>>;
      if (table === "microcycles") {
        // Special-case: select mesocycles!inner ( periodization_id )
        const out: Array<Record<string, unknown>> = [];
        for (const [mcId, pId] of fx.microcyclePeriodization.entries()) {
          out.push({ id: mcId, mesocycles: { periodization_id: pId } });
        }
        return out;
      }
      return [];
    }

    function applyFilters(rows: Array<Record<string, unknown>>): Array<Record<string, unknown>> {
      let out = rows;
      for (const f of filters) {
        out = out.filter((r) => r[f.col] === f.val);
      }
      return out;
    }

    async function exec() {
      if (pendingUpsert !== null) {
        fx.ops.push({
          table,
          kind: "upsert",
          values: pendingUpsert.values,
          conflict: pendingUpsert.conflict,
        });
        return { data: null, error: null };
      }
      if (pendingUpdate !== null) {
        if (fx.forceUpdateError) {
          return { data: null, error: { message: fx.forceUpdateError } };
        }
        fx.ops.push({
          table,
          kind: "update",
          values: pendingUpdate,
          filters: [...filters],
        });
        return { data: null, error: null };
      }
      if (isDelete) {
        if (fx.forceDeleteError) {
          return { data: null, error: { message: fx.forceDeleteError } };
        }
        fx.ops.push({ table, kind: "delete", filters: [...filters] });
        return { data: null, error: null };
      }
      // SELECT
      const rows = applyFilters(readSelect());
      if (isMaybeSingle) return { data: rows[0] ?? null, error: null };
      return { data: rows, error: null };
    }

    const api = {
      select(_cols: string) {
        void _cols;
        return api;
      },
      eq(col: string, val: unknown) {
        filters.push({ col, val });
        return api;
      },
      in(_col: string, _vals: unknown[]) {
        void _col;
        void _vals;
        return api;
      },
      order(_c: string, _o?: unknown) {
        void _c;
        void _o;
        return api;
      },
      upsert(values: unknown, opts?: { onConflict?: string }) {
        pendingUpsert = { values, conflict: opts?.onConflict };
        return api;
      },
      update(values: unknown) {
        pendingUpdate = values;
        return api;
      },
      delete() {
        isDelete = true;
        return api;
      },
      async maybeSingle() {
        isMaybeSingle = true;
        return exec();
      },
      async single() {
        isMaybeSingle = true;
        return exec();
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
  return { from: (t: string) => builder(t) };
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => makeSupabase(fx)),
}));

// El motor de la Foto es una función en reserva: sus escrituras solo pasan
// encendida. Estos tests la encienden salvo en el bloque que prueba la puerta.
let motorDeLaFotoEncendido = true;
vi.mock("@/lib/ajustes/funciones-en-reserva-queries", () => ({
  exigirFuncionEnReserva: vi.fn(async (clave: string) =>
    clave === "motor_foto" && motorDeLaFotoEncendido ? null : `«${clave}» está en reserva`,
  ),
}));

/* -------------------------------------------------------------------------- */
/* Import under test                                                          */
/* -------------------------------------------------------------------------- */

import {
  upsertMicrocycleType,
  upsertPlanVolume,
  upsertMicrocycleTest,
  deleteMicrocycleTest,
  upsertMicrocycleNote,
} from "./foto-actions";

/* -------------------------------------------------------------------------- */
/* Tests                                                                       */
/* -------------------------------------------------------------------------- */

beforeEach(() => {
  fx = makeFixture();
  revalidatePathMock.mockClear();
  motorDeLaFotoEncendido = true;
});

/**
 * Con el motor de la Foto apagado (lo de siempre), ni la celda ni la tarjeta
 * del copiloto escriben el tipo de semana ni las horas: la estructura del plan
 * se edita en el mapa de temporada. La nota de la semana sí se escribe.
 */
describe("motor de la Foto en reserva (apagado)", () => {
  it("upsertMicrocycleType no escribe microcycle_type", async () => {
    motorDeLaFotoEncendido = false;
    const r = await upsertMicrocycleType({ microcycleId: MICROCYCLE_UUID, type: "REC" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("en reserva");
    expect(fx.ops).toEqual([]);
  });

  it("upsertPlanVolume no escribe microcycle_plan_volume", async () => {
    motorDeLaFotoEncendido = false;
    const r = await upsertPlanVolume({
      microcycleId: MICROCYCLE_UUID,
      disciplineCode: "natacion",
      payload: { planned_duration_s: 3600 },
    });
    expect(r.ok).toBe(false);
    expect(fx.ops).toEqual([]);
  });

  it("la nota de la semana sí se guarda", async () => {
    motorDeLaFotoEncendido = false;
    const r = await upsertMicrocycleNote({ microcycleId: MICROCYCLE_UUID, note: "Viaje" });
    expect(r.ok).toBe(true);
    expect(fx.ops.map((o) => o.table)).toEqual(["microcycles"]);
  });
});

describe("upsertMicrocycleType", () => {
  it("updates the row and revalidates the periodization page", async () => {
    const r = await upsertMicrocycleType({
      microcycleId: MICROCYCLE_UUID,
      type: "CARGA",
    });
    expect(r.ok).toBe(true);
    const upd = fx.ops.find(
      (o) => o.table === "microcycles" && o.kind === "update",
    );
    expect(upd).toBeDefined();
    expect(upd!.values).toEqual({ microcycle_type: "CARGA" });
    expect(revalidatePathMock).toHaveBeenCalledWith(
      `/periodization/${PERIODIZATION_UUID}`,
      "page",
    );
  });

  it("accepts null to clear the microcycle type", async () => {
    const r = await upsertMicrocycleType({
      microcycleId: MICROCYCLE_UUID,
      type: null,
    });
    expect(r.ok).toBe(true);
    const upd = fx.ops.find((o) => o.table === "microcycles");
    expect(upd!.values).toEqual({ microcycle_type: null });
  });

  it("rejects an invalid microcycleId", async () => {
    const r = await upsertMicrocycleType({
      microcycleId: "not-a-uuid",
      type: "CARGA",
    });
    expect(r.ok).toBe(false);
  });

  it("rejects an unknown microcycle type", async () => {
    const r = await upsertMicrocycleType({
      microcycleId: MICROCYCLE_UUID,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      type: "FOO" as any,
    });
    expect(r.ok).toBe(false);
  });

  it("surfaces a database error", async () => {
    fx.forceUpdateError = "RLS denied";
    const r = await upsertMicrocycleType({
      microcycleId: MICROCYCLE_UUID,
      type: "CARGA",
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toContain("RLS denied");
  });
});

describe("upsertPlanVolume", () => {
  it("upserts a row keyed by (microcycle_id, discipline_id) and revalidates", async () => {
    const r = await upsertPlanVolume({
      microcycleId: MICROCYCLE_UUID,
      disciplineCode: "natacion",
      payload: {
        planned_distance_m: 8000,
        planned_duration_s: 7200,
        planned_sessions_count: 3,
        notes: null,
      },
    });
    expect(r.ok).toBe(true);
    const op = fx.ops.find((o) => o.table === "microcycle_plan_volume");
    expect(op).toBeDefined();
    expect(op!.conflict).toBe("microcycle_id,discipline_id");
    expect(op!.values).toMatchObject({
      microcycle_id: MICROCYCLE_UUID,
      discipline_id: 1,
      planned_distance_m: 8000,
      planned_duration_s: 7200,
      planned_sessions_count: 3,
    });
    expect(revalidatePathMock).toHaveBeenCalled();
  });

  it("rejects an unknown discipline_code", async () => {
    const r = await upsertPlanVolume({
      microcycleId: MICROCYCLE_UUID,
      disciplineCode: "fantasma",
      payload: {
        planned_distance_m: null,
        planned_duration_s: null,
        planned_sessions_count: null,
        notes: null,
      },
    });
    expect(r.ok).toBe(false);
  });

  it("rejects negative values", async () => {
    const r = await upsertPlanVolume({
      microcycleId: MICROCYCLE_UUID,
      disciplineCode: "natacion",
      payload: {
        planned_distance_m: -1,
        planned_duration_s: null,
        planned_sessions_count: null,
        notes: null,
      },
    });
    expect(r.ok).toBe(false);
  });

  /**
   * Lo que NO se manda, NO se toca. El upsert es de FILA COMPLETA, así que un
   * llamante que solo conoce sesiones y horas —las tarjetas del copiloto—
   * borraba los km y la nota de cada semana que tocaba mandando `null` fijo en
   * esos dos campos. Ausente ≠ null: ausente es "déjalo como está".
   */
  it("solo escribe las columnas PRESENTES en el payload (no borra km ni notas)", async () => {
    const r = await upsertPlanVolume({
      microcycleId: MICROCYCLE_UUID,
      disciplineCode: "natacion",
      payload: { planned_duration_s: 7200, planned_sessions_count: 3 },
    });
    expect(r.ok).toBe(true);
    const op = fx.ops.find((o) => o.table === "microcycle_plan_volume");
    expect(op).toBeDefined();
    const values = op!.values as Record<string, unknown>;
    expect(values.planned_duration_s).toBe(7200);
    expect(values.planned_sessions_count).toBe(3);
    expect("planned_distance_m" in values).toBe(false);
    expect("notes" in values).toBe(false);
  });

  it("un null EXPLÍCITO sí borra (la celda de la foto vacía su valor)", async () => {
    const r = await upsertPlanVolume({
      microcycleId: MICROCYCLE_UUID,
      disciplineCode: "natacion",
      payload: {
        planned_distance_m: null,
        planned_duration_s: 3600,
        planned_sessions_count: null,
        notes: null,
      },
    });
    expect(r.ok).toBe(true);
    const values = fx.ops.find((o) => o.table === "microcycle_plan_volume")!
      .values as Record<string, unknown>;
    expect("planned_distance_m" in values).toBe(true);
    expect(values.planned_distance_m).toBeNull();
    expect("notes" in values).toBe(true);
    expect(values.notes).toBeNull();
  });
});

describe("upsertMicrocycleTest", () => {
  it("upserts a test description keyed by microcycle_id", async () => {
    const r = await upsertMicrocycleTest({
      microcycleId: MICROCYCLE_UUID,
      description: "FTP 20 min",
    });
    expect(r.ok).toBe(true);
    const op = fx.ops.find((o) => o.table === "microcycle_tests");
    expect(op).toBeDefined();
    expect(op!.conflict).toBe("microcycle_id");
    expect(op!.values).toMatchObject({
      microcycle_id: MICROCYCLE_UUID,
      description: "FTP 20 min",
    });
    expect(revalidatePathMock).toHaveBeenCalled();
  });

  it("rejects empty descriptions", async () => {
    const r = await upsertMicrocycleTest({
      microcycleId: MICROCYCLE_UUID,
      description: "   ",
    });
    expect(r.ok).toBe(false);
  });
});

describe("deleteMicrocycleTest", () => {
  it("deletes the row and revalidates", async () => {
    const r = await deleteMicrocycleTest({ microcycleId: MICROCYCLE_UUID });
    expect(r.ok).toBe(true);
    const op = fx.ops.find(
      (o) => o.table === "microcycle_tests" && o.kind === "delete",
    );
    expect(op).toBeDefined();
    expect(revalidatePathMock).toHaveBeenCalled();
  });

  it("surfaces a delete error", async () => {
    fx.forceDeleteError = "no permission";
    const r = await deleteMicrocycleTest({ microcycleId: MICROCYCLE_UUID });
    expect(r.ok).toBe(false);
  });
});

describe("upsertMicrocycleNote", () => {
  it("updates microcycles.notes and revalidates the periodization page", async () => {
    const r = await upsertMicrocycleNote({
      microcycleId: MICROCYCLE_UUID,
      note: "Semana de exámenes, baja disponibilidad",
    });
    expect(r.ok).toBe(true);
    const upd = fx.ops.find(
      (o) => o.table === "microcycles" && o.kind === "update",
    );
    expect(upd).toBeDefined();
    expect(upd!.values).toEqual({
      notes: "Semana de exámenes, baja disponibilidad",
    });
    expect(revalidatePathMock).toHaveBeenCalledWith(
      `/periodization/${PERIODIZATION_UUID}`,
      "page",
    );
  });

  it("accepts null to clear the note", async () => {
    const r = await upsertMicrocycleNote({
      microcycleId: MICROCYCLE_UUID,
      note: null,
    });
    expect(r.ok).toBe(true);
    const upd = fx.ops.find((o) => o.table === "microcycles");
    expect(upd!.values).toEqual({ notes: null });
  });

  it("trims whitespace and treats a blank string as null", async () => {
    const r = await upsertMicrocycleNote({
      microcycleId: MICROCYCLE_UUID,
      note: "   ",
    });
    expect(r.ok).toBe(true);
    const upd = fx.ops.find((o) => o.table === "microcycles");
    expect(upd!.values).toEqual({ notes: null });
  });

  it("rejects an invalid microcycleId", async () => {
    const r = await upsertMicrocycleNote({
      microcycleId: "not-a-uuid",
      note: "hola",
    });
    expect(r.ok).toBe(false);
  });

  it("rejects a note longer than 500 characters", async () => {
    const r = await upsertMicrocycleNote({
      microcycleId: MICROCYCLE_UUID,
      note: "a".repeat(501),
    });
    expect(r.ok).toBe(false);
  });

  it("surfaces a database error", async () => {
    fx.forceUpdateError = "RLS denied";
    const r = await upsertMicrocycleNote({
      microcycleId: MICROCYCLE_UUID,
      note: "hola",
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toContain("RLS denied");
  });
});

describe("invariants", () => {
  it("UUID variable used to satisfy lint of unused constant", () => {
    expect(UUID.length).toBe(36);
  });
});
