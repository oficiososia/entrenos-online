/**
 * Tests de `saveMesocycleBlockMode` — en concreto la extensión de G7 Fase 1:
 * el parámetro `objectiveText` (columna `mesocycles.coach_block_objective`),
 * que se añadió SIN test colocado.
 *
 * Estrategia calcada de `foto-actions.test.ts`: se mockean requireUser +
 * next/cache, se inyecta un supabase falso que REGISTRA las operaciones, y se
 * asierta sobre el payload del update. El motor de recálculo
 * (recomputeZoneTargetsForDials) y el re-render de la foto (fillFotoGridCore)
 * se mockean como espías: aquí interesa que la action los DISPARE, no lo que
 * calculan (eso ya tiene sus propios tests).
 *
 * Contrato bajo prueba (ver el JSDoc de saveMesocycleBlockMode):
 *   - objectiveText AUSENTE (undefined) => la columna NO se toca (no borra).
 *   - objectiveText null / "" / espacios => la columna se pone a null (borrar
 *     es una acción explícita del coach).
 *   - objectiveText con texto => se persiste TRIMADO.
 *   - en todos los casos OK se recalculan los targets y se re-renderiza la foto.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// UUIDs v4 válidos (nibble de versión = 4, de variante en 8..b).
const PERIODIZATION_UUID = "33333333-3333-4333-8333-333333333333";
const MESOCYCLE_UUID = "44444444-4444-4444-8444-444444444444";
const MICROCYCLE_UUID = "55555555-5555-4555-8555-555555555555";

/* -------------------------------------------------------------------------- */
/* Mocks                                                                       */
/* -------------------------------------------------------------------------- */

vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(async () => ({ id: "coach-1" })),
}));

const revalidatePathMock = vi.fn();
vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => revalidatePathMock(...args),
}));

const fetchCoachDialsMock = vi.fn(async () => ({ volume_vs_intensity: 0 }));
vi.mock("./dial-actions", () => ({
  fetchCoachDials: (...args: unknown[]) => fetchCoachDialsMock(...(args as [])),
}));

const recomputeMock = vi.fn(async () => ({
  ok: true as const,
  inverseActive: false,
  diffs: [
    {
      microcycleId: MICROCYCLE_UUID,
      mesocycleId: MESOCYCLE_UUID,
      before: [{ zone_code: "Z2", target_pct: 70 }],
      after: [{ zone_code: "Z2", target_pct: 65 }],
      skippedReason: null,
    },
  ],
}));
vi.mock("@/lib/periodization/coach-dial-recompute", () => ({
  recomputeZoneTargetsForDials: (...args: unknown[]) => recomputeMock(...(args as [])),
}));

const fillFotoGridCoreMock = vi.fn(async () => ({ ok: true as const }));
vi.mock("@/lib/periodization/foto-fill-core", () => ({
  fillFotoGridCore: (...args: unknown[]) => fillFotoGridCoreMock(...(args as [])),
}));

interface Op {
  table: string;
  kind: "update" | "upsert";
  values?: unknown;
  conflict?: string;
  filters?: Array<{ col: string; val: unknown }>;
}

interface Fx {
  isInverseActive: boolean;
  ops: Op[];
  /**
   * Simula que `coach_block_objective` NO existe todavía en BD: cualquier
   * update que la incluya devuelve 42703 (ruta defensiva pre-deploy).
   */
  objectiveColumnMissing: boolean;
  forceUpdateError: string | null;
}

function makeFixture(): Fx {
  return {
    isInverseActive: false,
    ops: [],
    objectiveColumnMissing: false,
    forceUpdateError: null,
  };
}

let fx: Fx = makeFixture();

function makeSupabase(fx: Fx) {
  function builder(table: string) {
    const filters: Array<{ col: string; val: unknown }> = [];
    let pendingUpdate: Record<string, unknown> | null = null;
    let pendingUpsert: { values: unknown; conflict?: string } | null = null;
    let isMaybeSingle = false;

    function readSelect(): Array<Record<string, unknown>> {
      if (table === "periodizations") {
        return [{ id: PERIODIZATION_UUID, is_inverse_active: fx.isInverseActive }];
      }
      return [];
    }

    async function exec() {
      if (pendingUpdate !== null) {
        if (
          fx.objectiveColumnMissing &&
          Object.prototype.hasOwnProperty.call(pendingUpdate, "coach_block_objective")
        ) {
          return {
            data: null,
            error: { code: "42703", message: 'column "coach_block_objective" does not exist' },
          };
        }
        if (fx.forceUpdateError) {
          return { data: null, error: { code: "P0001", message: fx.forceUpdateError } };
        }
        fx.ops.push({ table, kind: "update", values: pendingUpdate, filters: [...filters] });
        return { data: null, error: null };
      }
      if (pendingUpsert !== null) {
        fx.ops.push({
          table,
          kind: "upsert",
          values: pendingUpsert.values,
          conflict: pendingUpsert.conflict,
        });
        return { data: null, error: null };
      }
      let rows = readSelect();
      for (const f of filters) rows = rows.filter((r) => r[f.col] === f.val);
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
      update(values: Record<string, unknown>) {
        pendingUpdate = values;
        return api;
      },
      upsert(values: unknown, opts?: { onConflict?: string }) {
        pendingUpsert = { values, conflict: opts?.onConflict };
        return api;
      },
      async maybeSingle() {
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

/* -------------------------------------------------------------------------- */
/* Import under test                                                          */
/* -------------------------------------------------------------------------- */

import { saveMesocycleBlockMode } from "./mesocycle-mode-actions";

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

const BASE_INPUT = {
  periodizationId: PERIODIZATION_UUID,
  mesocycleId: MESOCYCLE_UUID,
  mode: "calidad" as const,
  limiterDiscipline: "natacion" as const,
};

function mesocycleUpdate(): Op | undefined {
  return fx.ops.find((o) => o.table === "mesocycles" && o.kind === "update");
}

beforeEach(() => {
  fx = makeFixture();
  revalidatePathMock.mockClear();
  recomputeMock.mockClear();
  fillFotoGridCoreMock.mockClear();
  fetchCoachDialsMock.mockClear();
});

/* -------------------------------------------------------------------------- */
/* (a) persiste objectiveText                                                  */
/* -------------------------------------------------------------------------- */

describe("saveMesocycleBlockMode · objectiveText (G7 Fase 1)", () => {
  it("persiste el objetivo del bloque junto al modo y el limitador", async () => {
    const r = await saveMesocycleBlockMode({
      ...BASE_INPUT,
      objectiveText: "Subir el umbral en bici sin perder frecuencia de nado",
    });

    expect(r.ok).toBe(true);
    expect(mesocycleUpdate()!.values).toEqual({
      coach_block_mode: "calidad",
      coach_limiter_discipline: "natacion",
      coach_block_objective: "Subir el umbral en bici sin perder frecuencia de nado",
    });
    // Alcance: SOLO ese mesociclo, y solo dentro de esa periodización.
    expect(mesocycleUpdate()!.filters).toEqual([
      { col: "id", val: MESOCYCLE_UUID },
      { col: "periodization_id", val: PERIODIZATION_UUID },
    ]);
  });

  it("normaliza el objetivo: se guarda TRIMADO", async () => {
    await saveMesocycleBlockMode({
      ...BASE_INPUT,
      objectiveText: "   Consolidar la base aeróbica   ",
    });
    expect(
      (mesocycleUpdate()!.values as Record<string, unknown>).coach_block_objective,
    ).toBe("Consolidar la base aeróbica");
  });

  it("rechaza un objetivo de más de 500 caracteres (calza con el CHECK de la columna)", async () => {
    const r = await saveMesocycleBlockMode({
      ...BASE_INPUT,
      objectiveText: "x".repeat(501),
    });
    expect(r.ok).toBe(false);
    // No debe haber escrito nada.
    expect(mesocycleUpdate()).toBeUndefined();
  });

  it("500 caracteres justos SÍ se aceptan (el límite es inclusivo)", async () => {
    const r = await saveMesocycleBlockMode({
      ...BASE_INPUT,
      objectiveText: "x".repeat(500),
    });
    expect(r.ok).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
/* (b) null / ausente no rompe ni borra lo que no procede                      */
/* -------------------------------------------------------------------------- */

describe("saveMesocycleBlockMode · objectiveText ausente o vacío", () => {
  it("AUSENTE (undefined) → la columna NO entra en el payload: no pisa el objetivo existente", async () => {
    // Es la llamada del editor de modo (coach-dials-panel), que no sabe nada
    // del objetivo: guardar el modo no debe borrar lo que escribió el coach.
    const r = await saveMesocycleBlockMode({ ...BASE_INPUT });

    expect(r.ok).toBe(true);
    const values = mesocycleUpdate()!.values as Record<string, unknown>;
    expect(values).toEqual({
      coach_block_mode: "calidad",
      coach_limiter_discipline: "natacion",
    });
    expect(Object.prototype.hasOwnProperty.call(values, "coach_block_objective")).toBe(false);
  });

  it("null explícito → borra el objetivo (poner a null SÍ procede: es acción del coach)", async () => {
    const r = await saveMesocycleBlockMode({ ...BASE_INPUT, objectiveText: null });

    expect(r.ok).toBe(true);
    const values = mesocycleUpdate()!.values as Record<string, unknown>;
    expect(Object.prototype.hasOwnProperty.call(values, "coach_block_objective")).toBe(true);
    expect(values.coach_block_objective).toBeNull();
  });

  it('cadena vacía y solo-espacios se normalizan a null (no guarda "" ni "   ")', async () => {
    for (const objectiveText of ["", "   ", "\n\t "]) {
      fx = makeFixture();
      const r = await saveMesocycleBlockMode({ ...BASE_INPUT, objectiveText });
      expect(r.ok, JSON.stringify(objectiveText)).toBe(true);
      expect(
        (mesocycleUpdate()!.values as Record<string, unknown>).coach_block_objective,
      ).toBeNull();
    }
  });

  it("si la columna aún no existe en BD (42703), reintenta SIN ella: modo y limitador se guardan igual", async () => {
    fx.objectiveColumnMissing = true;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const r = await saveMesocycleBlockMode({
      ...BASE_INPUT,
      objectiveText: "Objetivo que aún no cabe en BD",
    });

    expect(r.ok).toBe(true);
    expect(mesocycleUpdate()!.values).toEqual({
      coach_block_mode: "calidad",
      coach_limiter_discipline: "natacion",
    });
    warn.mockRestore();
  });
});

/* -------------------------------------------------------------------------- */
/* (c) se dispara el recompute                                                 */
/* -------------------------------------------------------------------------- */

describe("saveMesocycleBlockMode · recálculo tras guardar", () => {
  it("recalcula los targets RE-LEYENDO de BD (sin mesocycleOverride) y re-renderiza la foto", async () => {
    const r = await saveMesocycleBlockMode({
      ...BASE_INPUT,
      objectiveText: "Bloque de calidad",
    });

    expect(r.ok).toBe(true);

    // El recompute se dispara SIN override: la prueba de que el motor lee el
    // modo/objetivo recién persistidos desde BD, no de un valor en memoria.
    expect(recomputeMock).toHaveBeenCalledTimes(1);
    const recomputeArgs = recomputeMock.mock.calls[0] as unknown[];
    expect(recomputeArgs).toHaveLength(3); // sin 4º argumento = sin mesocycleOverride
    expect(recomputeArgs[1]).toBe(PERIODIZATION_UUID);

    // Los targets recalculados se escriben SIN marcar is_manual_override.
    const upsert = fx.ops.find((o) => o.table === "microcycle_zone_targets");
    expect(upsert).toBeDefined();
    expect(upsert!.conflict).toBe("microcycle_id,zone_code");
    expect(upsert!.values).toMatchObject([
      {
        microcycle_id: MICROCYCLE_UUID,
        zone_code: "Z2",
        target_pct: 65,
        is_manual_override: false,
      },
    ]);

    // Y la foto se re-renderiza en modo overwrite con el coach autenticado.
    expect(fillFotoGridCoreMock).toHaveBeenCalledTimes(1);
    const fillArgs = fillFotoGridCoreMock.mock.calls[0] as unknown[];
    expect(fillArgs[1]).toBe(PERIODIZATION_UUID);
    expect(fillArgs[2]).toBe("overwrite");
    expect(fillArgs[3]).toBe("coach-1");

    expect(revalidatePathMock).toHaveBeenCalledWith(
      `/periodization/${PERIODIZATION_UUID}`,
      "page",
    );
  });

  it("el recompute también se dispara cuando NO se pasa objectiveText", async () => {
    await saveMesocycleBlockMode({ ...BASE_INPUT });
    expect(recomputeMock).toHaveBeenCalledTimes(1);
    expect(fillFotoGridCoreMock).toHaveBeenCalledTimes(1);
  });

  it("con periodización inversa activa NO escribe nada ni recalcula (mismo guard que saveCoachDials)", async () => {
    fx.isInverseActive = true;

    const r = await saveMesocycleBlockMode({ ...BASE_INPUT, objectiveText: "No debería guardarse" });

    expect(r.ok).toBe(false);
    expect(mesocycleUpdate()).toBeUndefined();
    expect(recomputeMock).not.toHaveBeenCalled();
    expect(fillFotoGridCoreMock).not.toHaveBeenCalled();
  });

  it("si el update falla, el error se propaga y NO se recalcula", async () => {
    fx.forceUpdateError = "RLS denied";
    const err = vi.spyOn(console, "error").mockImplementation(() => {});

    const r = await saveMesocycleBlockMode({ ...BASE_INPUT, objectiveText: "algo" });

    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("RLS denied");
    expect(recomputeMock).not.toHaveBeenCalled();
    err.mockRestore();
  });

  it("rechaza ids inválidos antes de tocar BD", async () => {
    const r = await saveMesocycleBlockMode({ ...BASE_INPUT, mesocycleId: "not-a-uuid" });
    expect(r.ok).toBe(false);
    expect(mesocycleUpdate()).toBeUndefined();
    expect(recomputeMock).not.toHaveBeenCalled();
  });
});
