/**
 * Tests de coach-week-pattern-actions.ts — la semana tipo del COACH.
 *
 * Estrategia calcada de los tests hermanos (actions.test.ts /
 * ai-proposal-actions.test.ts): mock de requireUser + cliente Supabase falso
 * inyectado por @/lib/supabase/server que registra las operaciones, y
 * aserciones sobre lo escrito/leído.
 *
 * Camino crítico bajo prueba: DEPLOY-GATED. Este código llega a producción
 * ANTES de aplicar supabase/migrations/20260803110000_coach_week_pattern.sql,
 * así que:
 *  - fetchMyCoachWeekPattern con la tabla ausente (42P01/PGRST205) → null
 *    (la UI oculta el chip), sin lanzar;
 *  - upsert/delete con la tabla ausente → {ok:false} con el mensaje amigable,
 *    nunca un 500.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

/* -------------------------------------------------------------------------- */
/* Mocks                                                                       */
/* -------------------------------------------------------------------------- */

vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(async () => ({ id: "coach-123" })),
}));

interface OpLog {
  table: string;
  kind: "select" | "insert" | "update" | "delete";
  values?: unknown;
  filters: Array<{ col: string; val: unknown }>;
}

interface Fx {
  /**
   * Filas crudas del SELECT de coach_week_pattern (o error). Para el flujo de
   * escritura de CALIDAD son los días ya fijados ({day_of_week}); para el
   * fetch del patrón, las filas con embed de disciplina.
   */
  patternRows: unknown[];
  patternError: { code?: string; message: string } | null;
  /** Error de escritura (insert/update/delete) sobre coach_week_pattern (null = éxito). */
  writeError: { code?: string; message: string } | null;
  /** Filas afectadas por el UPDATE (mover la larga): 0 = no había pin. */
  updateAffected: number;
  /** disciplines.code conocidos por el catálogo falso. */
  disciplineIdByCode: Record<string, number>;
  ops: OpLog[];
}

function makeFixture(over: Partial<Fx> = {}): Fx {
  return {
    patternRows: [],
    patternError: null,
    writeError: null,
    updateAffected: 0,
    disciplineIdByCode: { natacion: 1, ciclismo: 2, carrera: 3 },
    ops: [],
    ...over,
  };
}

let fx: Fx = makeFixture();

const MISSING_TABLE_ERROR = {
  code: "42P01",
  message: 'relation "public.coach_week_pattern" does not exist',
};

function makeSupabase(fixture: Fx) {
  return {
    from(table: string) {
      const op: OpLog = { table, kind: "select", filters: [] };
      let selectedCode: string | null = null;
      let pushed = false;
      function push() {
        if (!pushed) {
          pushed = true;
          fixture.ops.push(op);
        }
      }

      function resolve(): { data: unknown; error: unknown } {
        if (table === "coach_week_pattern") {
          if (op.kind === "select") {
            return fixture.patternError
              ? { data: null, error: fixture.patternError }
              : { data: fixture.patternRows, error: null };
          }
          if (op.kind === "update") {
            return {
              data: Array.from({ length: fixture.updateAffected }, (_, i) => ({ id: `u${i}` })),
              error: fixture.writeError,
            };
          }
          return { data: null, error: fixture.writeError };
        }
        if (table === "disciplines") {
          const id = selectedCode != null ? fixture.disciplineIdByCode[selectedCode] : undefined;
          return { data: id != null ? { id } : null, error: null };
        }
        return { data: null, error: null };
      }

      const api = {
        select(_cols?: string) {
          void _cols;
          return api;
        },
        eq(col: string, val: unknown) {
          op.filters.push({ col, val });
          if (table === "disciplines" && col === "code") selectedCode = String(val);
          return api;
        },
        insert(values: unknown) {
          op.kind = "insert";
          op.values = values;
          push();
          return Promise.resolve(resolve());
        },
        update(values: unknown) {
          op.kind = "update";
          op.values = values;
          return api;
        },
        delete() {
          op.kind = "delete";
          return api;
        },
        async maybeSingle() {
          return resolve();
        },
        then<T>(
          onFulfilled?: (v: { data: unknown; error: unknown }) => T,
          onRejected?: (e: unknown) => T,
        ) {
          push();
          return Promise.resolve(resolve()).then(onFulfilled, onRejected);
        },
      };
      return api;
    },
  };
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => makeSupabase(fx)),
}));

/* -------------------------------------------------------------------------- */
/* Import under test                                                          */
/* -------------------------------------------------------------------------- */

import {
  deleteMyCoachWeekPatternPin,
  fetchMyCoachWeekPattern,
  upsertMyCoachWeekPatternPin,
} from "./coach-week-pattern-actions";

/* -------------------------------------------------------------------------- */
/* Tests                                                                       */
/* -------------------------------------------------------------------------- */

beforeEach(() => {
  fx = makeFixture();
  vi.clearAllMocks();
});

describe("fetchMyCoachWeekPattern", () => {
  it("devuelve los pines del coach mapeados a código de disciplina", async () => {
    fx.patternRows = [
      { slot_kind: "larga", day_of_week: 7, disciplines: { code: "ciclismo" } },
      { slot_kind: "calidad", day_of_week: 2, disciplines: { code: "carrera" } },
    ];
    const items = await fetchMyCoachWeekPattern();
    expect(items).toEqual([
      { disciplineCode: "ciclismo", slotKind: "larga", dayOfWeek: 7 },
      { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 2 },
    ]);
  });

  it("tabla desplegada pero sin patrón → [] (la UI ofrece 'Definir mi semana tipo')", async () => {
    expect(await fetchMyCoachWeekPattern()).toEqual([]);
  });

  it("DEPLOY-GATED: tabla ausente (42P01) → null, sin lanzar (la UI oculta el chip)", async () => {
    fx.patternError = MISSING_TABLE_ERROR;
    expect(await fetchMyCoachWeekPattern()).toBeNull();
  });

  it("DEPLOY-GATED: también con PGRST205 (schema cache de PostgREST sin recargar)", async () => {
    fx.patternError = {
      code: "PGRST205",
      message: "Could not find the table 'public.coach_week_pattern' in the schema cache",
    };
    expect(await fetchMyCoachWeekPattern()).toBeNull();
  });
});

describe("upsertMyCoachWeekPatternPin", () => {
  it("LARGA sin pin previo: el UPDATE no toca filas y cae al INSERT con el coach_id del usuario", async () => {
    const r = await upsertMyCoachWeekPatternPin({
      disciplineCode: "ciclismo",
      slotKind: "larga",
      dayOfWeek: 7,
    });
    expect(r).toEqual({ ok: true });

    const writes = fx.ops.filter((o) => o.table === "coach_week_pattern");
    expect(writes.map((o) => o.kind)).toEqual(["update", "insert"]);
    expect(writes[0]?.filters).toEqual([
      { col: "coach_id", val: "coach-123" },
      { col: "discipline_id", val: 2 },
      { col: "slot_kind", val: "larga" },
    ]);
    expect(writes[1]?.values).toEqual({
      coach_id: "coach-123",
      discipline_id: 2,
      slot_kind: "larga",
      day_of_week: 7,
    });
  });

  it("LARGA con pin previo: se MUEVE con un único UPDATE (sin insert — sigue única por disciplina)", async () => {
    fx.updateAffected = 1;
    const r = await upsertMyCoachWeekPatternPin({
      disciplineCode: "ciclismo",
      slotKind: "larga",
      dayOfWeek: 6,
    });
    expect(r).toEqual({ ok: true });
    const writes = fx.ops.filter((o) => o.table === "coach_week_pattern");
    expect(writes.map((o) => o.kind)).toEqual(["update"]);
    expect(writes[0]?.values).toEqual({ day_of_week: 6 });
  });

  it("CALIDAD multi-pin: con un día ya fijado, otro día se AÑADE con INSERT (no reemplaza)", async () => {
    fx.patternRows = [{ day_of_week: 2 }];
    const r = await upsertMyCoachWeekPatternPin({
      disciplineCode: "carrera",
      slotKind: "calidad",
      dayOfWeek: 4,
    });
    expect(r).toEqual({ ok: true });
    const writes = fx.ops.filter(
      (o) => o.table === "coach_week_pattern" && o.kind !== "select",
    );
    expect(writes.map((o) => o.kind)).toEqual(["insert"]);
    expect(writes[0]?.values).toEqual({
      coach_id: "coach-123",
      discipline_id: 3,
      slot_kind: "calidad",
      day_of_week: 4,
    });
  });

  it("CALIDAD: el 4º día se rechaza con mensaje legible sin escribir (tope 3 por disciplina)", async () => {
    fx.patternRows = [{ day_of_week: 1 }, { day_of_week: 3 }, { day_of_week: 5 }];
    vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await upsertMyCoachWeekPatternPin({
      disciplineCode: "carrera",
      slotKind: "calidad",
      dayOfWeek: 7,
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toMatch(/Máximo 3 días de calidad/);
    expect(
      fx.ops.filter((o) => o.table === "coach_week_pattern" && o.kind === "insert"),
    ).toEqual([]);
  });

  it("valida el día (fuera de 1-7 → error SIN tocar la BD)", async () => {
    const r = await upsertMyCoachWeekPatternPin({
      disciplineCode: "carrera",
      slotKind: "calidad",
      dayOfWeek: 8,
    });
    expect(r.ok).toBe(false);
    expect(fx.ops.filter((o) => o.table === "coach_week_pattern")).toEqual([]);
  });

  it("disciplina desconocida → error legible", async () => {
    const r = await upsertMyCoachWeekPatternPin({
      disciplineCode: "esgrima",
      slotKind: "larga",
      dayOfWeek: 3,
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toContain("esgrima");
  });

  it("DEPLOY-GATED: tabla ausente en la escritura → {ok:false} con mensaje amigable, sin 500", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    fx.writeError = MISSING_TABLE_ERROR;
    const r = await upsertMyCoachWeekPatternPin({
      disciplineCode: "carrera",
      slotKind: "calidad",
      dayOfWeek: 2,
    });
    expect(r).toEqual({
      ok: false,
      error: "La semana tipo estará disponible tras la próxima actualización.",
    });
  });
});

describe("deleteMyCoachWeekPatternPin", () => {
  it("borra por (coach_id, discipline_id, slot_kind) del usuario autenticado", async () => {
    const r = await deleteMyCoachWeekPatternPin({
      disciplineCode: "carrera",
      slotKind: "calidad",
    });
    expect(r).toEqual({ ok: true });

    const del = fx.ops.find((o) => o.kind === "delete" && o.table === "coach_week_pattern");
    expect(del).toBeDefined();
    expect(del?.filters).toEqual([
      { col: "coach_id", val: "coach-123" },
      { col: "discipline_id", val: 3 },
      { col: "slot_kind", val: "calidad" },
    ]);
  });

  it("con dayOfWeek borra SOLO ese día (multi-calidad): el filtro incluye day_of_week", async () => {
    const r = await deleteMyCoachWeekPatternPin({
      disciplineCode: "carrera",
      slotKind: "calidad",
      dayOfWeek: 4,
    });
    expect(r).toEqual({ ok: true });
    const del = fx.ops.find((o) => o.kind === "delete" && o.table === "coach_week_pattern");
    expect(del?.filters).toEqual([
      { col: "coach_id", val: "coach-123" },
      { col: "discipline_id", val: 3 },
      { col: "slot_kind", val: "calidad" },
      { col: "day_of_week", val: 4 },
    ]);
  });

  it("slot_kind fuera de dominio → error SIN tocar la BD", async () => {
    const r = await deleteMyCoachWeekPatternPin({
      disciplineCode: "carrera",
      slotKind: "tempo" as never,
    });
    expect(r.ok).toBe(false);
    expect(fx.ops.filter((o) => o.table === "coach_week_pattern")).toEqual([]);
  });
});
