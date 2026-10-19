/**
 * Tests de day-preferences.ts — el patrón semanal por plan en su modelo
 * MULTI-DÍA (larga hasta 2 por disciplina; calidad hasta 3 días).
 *
 * Lo PURO (toPinnedDays) se testea sin mocks. La escritura usa un supabase
 * falso mínimo por fixture (mismo estilo que coach-week-pattern.test.ts), con
 * especial atención al camino FAIL-SOFT: la migración 20260803150000 puede no
 * estar aplicada (tabla con el UNIQUE viejo de 3 columnas) y el 2º pin de
 * calidad debe devolver el mensaje claro de "migración pendiente" — degradar
 * a 1 pin, jamás romper la página.
 */

import { describe, it, expect, vi } from "vitest";

import {
  LARGA_DOBLE_MIGRATION_PENDING_MESSAGE,
  sembrarPinesEnElPlan,
  MAX_LONG_PINS_PER_DISCIPLINE,
  MAX_QUALITY_PINS_PER_DISCIPLINE,
  MULTI_QUALITY_MIGRATION_PENDING_MESSAGE,
  deleteDayPreference,
  toPinnedDays,
  upsertDayPreference,
} from "./day-preferences";

/* -------------------------------------------------------------------------- */
/* Puro — toPinnedDays                                                        */
/* -------------------------------------------------------------------------- */

const DISC_BY_ID = new Map<number, string>([
  [1, "natacion"],
  [2, "ciclismo"],
  [3, "carrera"],
]);

describe("toPinnedDays (multi-calidad)", () => {
  it("una disciplina puede aportar VARIOS pins hard (uno por día), ordenados por día", () => {
    const pins = toPinnedDays(
      [
        { discipline_id: 3, slot_kind: "calidad", day_of_week: 4 },
        { discipline_id: 3, slot_kind: "calidad", day_of_week: 2 },
        { discipline_id: 2, slot_kind: "larga", day_of_week: 7 },
      ],
      DISC_BY_ID,
    );
    expect(pins).toEqual([
      { discipline: "carrera", kind: "hard", dayOfWeek: 2 },
      { discipline: "carrera", kind: "hard", dayOfWeek: 4 },
      { discipline: "ciclismo", kind: "long", dayOfWeek: 7 },
    ]);
  });

  it("descarta filas con disciplina desconocida o slot fuera de dominio (defensivo)", () => {
    const pins = toPinnedDays(
      [
        { discipline_id: 99, slot_kind: "calidad", day_of_week: 2 },
        { discipline_id: 3, slot_kind: "tempo", day_of_week: 3 },
        { discipline_id: 1, slot_kind: "calidad", day_of_week: 5 },
      ],
      DISC_BY_ID,
    );
    expect(pins).toEqual([{ discipline: "natacion", kind: "hard", dayOfWeek: 5 }]);
  });
});

/* -------------------------------------------------------------------------- */
/* Escritura — supabase falso mínimo                                          */
/* -------------------------------------------------------------------------- */

interface Op {
  type: "select" | "insert" | "update" | "delete";
  table: string;
  values?: unknown;
  filters: Record<string, unknown>;
}

interface Fx {
  /** id que resuelve `disciplines` (null = disciplina desconocida). */
  disciplineId: number | null;
  /** Días de calidad ya fijados que devuelve el SELECT previo al insert. */
  qualityDays: number[];
  /** Filas afectadas por el UPDATE (mover la larga). */
  updateAffected: number;
  insertError: { code?: string; message: string } | null;
  updateError: { code?: string; message: string } | null;
  deleteError: { code?: string; message: string } | null;
  selectError: { code?: string; message: string } | null;
  ops: Op[];
}

function makeFixture(over: Partial<Fx> = {}): Fx {
  return {
    disciplineId: 3,
    qualityDays: [],
    updateAffected: 0,
    insertError: null,
    updateError: null,
    deleteError: null,
    selectError: null,
    ops: [],
    ...over,
  };
}

/** Builder encadenable + thenable, mismo truco que coach-week-pattern.test.ts. */
function makeSupabase(fx: Fx) {
  return {
    from(table: string) {
      const state: {
        mode: Op["type"];
        values?: unknown;
        filters: Record<string, unknown>;
      } = { mode: "select", filters: {} };

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const api: any = {
        select(_cols?: string) {
          void _cols;
          return api;
        },
        eq(col: string, val: unknown) {
          state.filters[col] = val;
          return api;
        },
        insert(values: unknown) {
          state.mode = "insert";
          state.values = values;
          return api;
        },
        update(values: unknown) {
          state.mode = "update";
          state.values = values;
          return api;
        },
        delete() {
          state.mode = "delete";
          return api;
        },
        async maybeSingle() {
          if (table === "disciplines") {
            return fx.disciplineId == null
              ? { data: null, error: null }
              : { data: { id: fx.disciplineId }, error: null };
          }
          return { data: null, error: null };
        },
        then<T>(
          onFulfilled?: (v: { data: unknown; error: unknown }) => T,
          onRejected?: (e: unknown) => T,
        ) {
          fx.ops.push({ type: state.mode, table, values: state.values, filters: { ...state.filters } });
          let result: { data: unknown; error: unknown };
          switch (state.mode) {
            case "insert":
              result = { data: null, error: fx.insertError };
              break;
            case "update":
              result = {
                data: Array.from({ length: fx.updateAffected }, (_, i) => ({ id: `u${i}` })),
                error: fx.updateError,
              };
              break;
            case "delete":
              result = { data: null, error: fx.deleteError };
              break;
            default:
              result = {
                data: fx.qualityDays.map((d) => ({ day_of_week: d })),
                error: fx.selectError,
              };
          }
          return Promise.resolve(result).then(onFulfilled, onRejected);
        },
      };
      return api;
    },
  };
}

const PLAN_ID = "99999999-9999-4999-8999-999999999999";

function upsert(fx: Fx, slotKind: "larga" | "calidad", dayOfWeek: number) {
  return upsertDayPreference(makeSupabase(fx), {
    periodizationId: PLAN_ID,
    disciplineCode: "carrera",
    slotKind,
    dayOfWeek,
  });
}

describe("upsertDayPreference — larga (hasta 2 por disciplina)", () => {
  it("sin larga previa: INSERT directo", async () => {
    const fx = makeFixture({ qualityDays: [] });
    const result = await upsert(fx, "larga", 7);
    expect(result).toEqual({ ok: true });
    const writes = fx.ops.filter((o) => o.table === "periodization_day_preferences" && o.type !== "select");
    expect(writes.map((o) => o.type)).toEqual(["insert"]);
    expect(writes[0]!.values).toEqual({
      periodization_id: PLAN_ID,
      discipline_id: 3,
      slot_kind: "larga",
      day_of_week: 7,
    });
  });

  it("con una larga previa: la 2ª AÑADE un día (ya no mueve)", async () => {
    const fx = makeFixture({ qualityDays: [7] });
    const result = await upsert(fx, "larga", 6);
    expect(result).toEqual({ ok: true });
    expect(fx.ops.filter((o) => o.type === "update")).toHaveLength(0);
    expect(fx.ops.find((o) => o.type === "insert")?.values).toMatchObject({ slot_kind: "larga", day_of_week: 6 });
  });

  it("el mismo día otra vez: idempotente, sin escribir", async () => {
    const fx = makeFixture({ qualityDays: [7] });
    expect(await upsert(fx, "larga", 7)).toEqual({ ok: true });
    expect(fx.ops.filter((o) => o.type === "insert")).toHaveLength(0);
  });

  it(`tope de ${MAX_LONG_PINS_PER_DISCIPLINE}: el 3er día se rechaza con mensaje legible, sin tocar la BD`, async () => {
    const fx = makeFixture({ qualityDays: [6, 7] });
    const result = await upsert(fx, "larga", 3);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toMatch(/Máximo 2 días de larga/);
    expect(fx.ops.filter((o) => o.type === "insert")).toHaveLength(0);
  });

  it("FAIL-SOFT índice viejo (20261019120000 sin aplicar): la 2ª larga choca con 23505 → mensaje de migración pendiente", async () => {
    const fx = makeFixture({
      qualityDays: [7],
      insertError: { code: "23505", message: 'duplicate key value violates unique constraint "periodization_day_preferences_larga_unica_idx"' },
    });
    const result = await upsert(fx, "larga", 6);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe(LARGA_DOBLE_MIGRATION_PENDING_MESSAGE);
    expect(result.error).toMatch(/20261019120000_larga_hasta_dos/);
  });
});

describe("upsertDayPreference — calidad (multi-pin, hasta 3)", () => {
  it("primer pin: INSERT directo", async () => {
    const fx = makeFixture({ qualityDays: [] });
    const result = await upsert(fx, "calidad", 2);
    expect(result).toEqual({ ok: true });
    const insert = fx.ops.find((o) => o.type === "insert");
    expect(insert?.values).toEqual({
      periodization_id: PLAN_ID,
      discipline_id: 3,
      slot_kind: "calidad",
      day_of_week: 2,
    });
  });

  it("segundo pin en OTRO día: se AÑADE (no reemplaza)", async () => {
    const fx = makeFixture({ qualityDays: [2] });
    const result = await upsert(fx, "calidad", 4);
    expect(result).toEqual({ ok: true });
    expect(fx.ops.filter((o) => o.type === "insert")).toHaveLength(1);
    expect(fx.ops.filter((o) => o.type === "delete")).toHaveLength(0);
  });

  it("día YA fijado: salida idempotente sin escribir nada", async () => {
    const fx = makeFixture({ qualityDays: [2, 4] });
    const result = await upsert(fx, "calidad", 4);
    expect(result).toEqual({ ok: true });
    expect(fx.ops.filter((o) => o.type === "insert")).toHaveLength(0);
  });

  it(`tope de ${MAX_QUALITY_PINS_PER_DISCIPLINE}: el 4º día se rechaza con mensaje legible, sin tocar la BD`, async () => {
    const fx = makeFixture({ qualityDays: [1, 3, 5] });
    const result = await upsert(fx, "calidad", 7);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toMatch(/Máximo 3 días de calidad/);
    expect(fx.ops.filter((o) => o.type === "insert")).toHaveLength(0);
  });

  it("FAIL-SOFT esquema viejo (migración 20260803150000 sin aplicar): el 2º pin choca con 23505 → mensaje de migración pendiente, la página no rompe", async () => {
    const fx = makeFixture({
      qualityDays: [2],
      insertError: {
        code: "23505",
        message:
          'duplicate key value violates unique constraint "periodization_day_preferences_periodization_id_discipline_i_key"',
      },
    });
    const result = await upsert(fx, "calidad", 4);
    expect(result).toEqual({ ok: false, error: MULTI_QUALITY_MIGRATION_PENDING_MESSAGE, code: "23505" });
  });

  it("un 23505 SIN pines previos (carrera de escrituras) devuelve el error crudo, no el de migración", async () => {
    const fx = makeFixture({
      qualityDays: [],
      insertError: { code: "23505", message: "duplicate key value" },
    });
    const result = await upsert(fx, "calidad", 4);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).not.toBe(MULTI_QUALITY_MIGRATION_PENDING_MESSAGE);
  });
});

describe("deleteDayPreference", () => {
  it("con dayOfWeek borra SOLO ese día (multi-calidad: el pin del martes sobrevive al toggle del jueves)", async () => {
    const fx = makeFixture();
    const result = await deleteDayPreference(makeSupabase(fx), {
      periodizationId: PLAN_ID,
      disciplineCode: "carrera",
      slotKind: "calidad",
      dayOfWeek: 4,
    });
    expect(result).toEqual({ ok: true });
    const del = fx.ops.find((o) => o.type === "delete");
    expect(del?.filters).toEqual({
      periodization_id: PLAN_ID,
      discipline_id: 3,
      slot_kind: "calidad",
      day_of_week: 4,
    });
  });

  it("sin dayOfWeek borra el par (disciplina, slot) completo — el camino clásico de la larga", async () => {
    const fx = makeFixture();
    const result = await deleteDayPreference(makeSupabase(fx), {
      periodizationId: PLAN_ID,
      disciplineCode: "carrera",
      slotKind: "larga",
    });
    expect(result).toEqual({ ok: true });
    const del = fx.ops.find((o) => o.type === "delete");
    expect(del?.filters).toEqual({
      periodization_id: PLAN_ID,
      discipline_id: 3,
      slot_kind: "larga",
    });
  });
});

describe("disciplina desconocida", () => {
  it("upsert y delete devuelven error legible sin escribir", async () => {
    const fx = makeFixture({ disciplineId: null });
    const up = await upsert(fx, "calidad", 2);
    expect(up).toMatchObject({ ok: false });
    const del = await deleteDayPreference(makeSupabase(fx), {
      periodizationId: PLAN_ID,
      disciplineCode: "carrera",
      slotKind: "calidad",
      dayOfWeek: 2,
    });
    expect(del).toMatchObject({ ok: false });
    expect(fx.ops.filter((o) => o.type !== "select")).toHaveLength(0);
  });
});

describe("sembrarPinesEnElPlan — 2ª larga y esquema viejo", () => {
  function fakeSiembra(erroresDelUpsert: Array<{ code: string; message: string } | null>) {
    const upserts: Array<Array<{ slot_kind: string; day_of_week: number; discipline_id: number }>> = [];
    const supabase = {
      from(table: string) {
        if (table === "disciplines") {
          return { select: () => ({ in: async () => ({ data: [{ id: 2, code: "ciclismo" }], error: null }) }) };
        }
        return {
          upsert: async (rows: Array<{ slot_kind: string; day_of_week: number; discipline_id: number }>) => {
            upserts.push(rows);
            return { error: erroresDelUpsert.shift() ?? null };
          },
        };
      },
    };
    return { supabase, upserts };
  }
  const dos = [
    { disciplineCode: "ciclismo", slotKind: "larga" as const, dayOfWeek: 7 },
    { disciplineCode: "ciclismo", slotKind: "larga" as const, dayOfWeek: 6 },
    { disciplineCode: "ciclismo", slotKind: "calidad" as const, dayOfWeek: 2 },
  ];

  it("con el esquema nuevo siembra las dos largas de una vez", async () => {
    const { supabase, upserts } = fakeSiembra([null]);
    expect(await sembrarPinesEnElPlan(supabase, PLAN_ID, dos)).toEqual({ ok: true, seeded: 3 });
    expect(upserts).toHaveLength(1);
  });

  it("FAIL-SOFT índice viejo: el 23505 reintenta con UNA larga por disciplina (la del primer día) y la calidad intacta", async () => {
    const { supabase, upserts } = fakeSiembra([{ code: "23505", message: "larga_unica_idx" }, null]);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await sembrarPinesEnElPlan(supabase, PLAN_ID, dos)).toEqual({ ok: true, seeded: 2 });
    expect(upserts[1]!.map((r) => `${r.slot_kind}:${r.day_of_week}`).sort()).toEqual(["calidad:2", "larga:6"]);
  });
});
