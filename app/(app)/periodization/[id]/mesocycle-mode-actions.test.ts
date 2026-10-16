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
  kind: "update" | "upsert" | "delete";
  values?: unknown;
  conflict?: string;
  /** `upsert(..., { ignoreDuplicates: true })`: alta que no pisa lo que ya existe. */
  ignoreDuplicates?: boolean;
  filters?: Array<{ col: string; val: unknown }>;
  /** Filtros negativos registrados por `.not(col, op, val)` (delete de Fase 2a). */
  notFilters?: Array<{ col: string; op: string; val: unknown }>;
}

interface Fx {
  isInverseActive: boolean;
  ops: Op[];
  /**
   * Simula que `coach_block_objective` NO existe todavía en BD: cualquier
   * update que la incluya devuelve 42703 (ruta defensiva pre-deploy).
   */
  objectiveColumnMissing: boolean;
  /**
   * Simula que `coach_block_adjusted` (procedencia DURABLE, mejora 2,
   * 20260727123142_mesocycle_coach_block_adjusted.sql, DEPLOY-GATED) NO
   * existe todavía en BD: cualquier update que la incluya devuelve 42703.
   */
  adjustedColumnMissing: boolean;
  forceUpdateError: string | null;
  /**
   * Fase 2a: simula que la TABLA `mesocycle_discipline_intent` no existe
   * todavía (42P01, NO 42703 — el error de una tabla ausente es otro).
   */
  intentTableMissing: boolean;
  /** Mesociclos que devuelve el SELECT de `mesocycles` (para el reader). */
  mesocycleIds: string[];
  /** Filas que YA hay en `mesocycle_discipline_intent` (p. ej. las del mapa). */
  existingIntents: Array<{ mesocycle_id: string; discipline_code: string }>;
}

function makeFixture(): Fx {
  return {
    isInverseActive: false,
    ops: [],
    objectiveColumnMissing: false,
    adjustedColumnMissing: false,
    forceUpdateError: null,
    intentTableMissing: false,
    mesocycleIds: [],
    existingIntents: [],
  };
}

let fx: Fx = makeFixture();

const MISSING_TABLE_ERROR = {
  code: "42P01",
  message: 'relation "public.mesocycle_discipline_intent" does not exist',
};

function makeSupabase(fx: Fx) {
  function builder(table: string) {
    const filters: Array<{ col: string; val: unknown }> = [];
    const notFilters: Array<{ col: string; op: string; val: unknown }> = [];
    let pendingUpdate: Record<string, unknown> | null = null;
    let pendingUpsert: { values: unknown; conflict?: string; ignoreDuplicates?: boolean } | null = null;
    let pendingDelete = false;
    let isMaybeSingle = false;

    function readSelect(): Array<Record<string, unknown>> {
      if (table === "periodizations") {
        return [{ id: PERIODIZATION_UUID, is_inverse_active: fx.isInverseActive }];
      }
      if (table === "mesocycles") {
        return fx.mesocycleIds.map((id) => ({ id, periodization_id: PERIODIZATION_UUID }));
      }
      if (table === "mesocycle_discipline_intent") return fx.existingIntents.map((r) => ({ ...r }));
      return [];
    }

    async function exec() {
      // Tabla ausente (migración sin aplicar): 42P01 para CUALQUIER operación.
      if (fx.intentTableMissing && table === "mesocycle_discipline_intent") {
        return { data: null, error: MISSING_TABLE_ERROR };
      }
      if (pendingUpdate !== null) {
        if (
          fx.adjustedColumnMissing &&
          Object.prototype.hasOwnProperty.call(pendingUpdate, "coach_block_adjusted")
        ) {
          return {
            data: null,
            error: { code: "42703", message: 'column "coach_block_adjusted" does not exist' },
          };
        }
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
          ignoreDuplicates: pendingUpsert.ignoreDuplicates,
        });
        return { data: null, error: null };
      }
      if (pendingDelete) {
        fx.ops.push({
          table,
          kind: "delete",
          filters: [...filters],
          notFilters: [...notFilters],
        });
        return { data: null, error: null };
      }
      let rows = readSelect();
      for (const f of filters) {
        rows = rows.filter((r) => (Array.isArray(f.val) ? f.val.includes(r[f.col]) : r[f.col] === f.val));
      }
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
      in(col: string, vals: unknown[]) {
        filters.push({ col, val: vals });
        return api;
      },
      not(col: string, op: string, val: unknown) {
        notFilters.push({ col, op, val });
        return api;
      },
      update(values: Record<string, unknown>) {
        pendingUpdate = values;
        return api;
      },
      upsert(values: unknown, opts?: { onConflict?: string; ignoreDuplicates?: boolean }) {
        pendingUpsert = { values, conflict: opts?.onConflict, ignoreDuplicates: opts?.ignoreDuplicates };
        return api;
      },
      delete() {
        pendingDelete = true;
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

import {
  saveBlockIntents,
  saveMesocycleBlockMode,
  saveMesocycleBlockObjective,
} from "./mesocycle-mode-actions";
import type { BlockDisciplineIntent } from "@/lib/periodization/discipline-intent";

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

/* -------------------------------------------------------------------------- */
/* saveMesocycleBlockObjective — SOLO coach_block_objective, sin recompute    */
/* (fusión "Objetivo del bloque": editor inline de mesocycle-bar.tsx)        */
/* -------------------------------------------------------------------------- */

describe("saveMesocycleBlockObjective", () => {
  it("persiste coach_block_objective TRIMADO, sin tocar modo/limitador — Y marca coach_block_adjusted", async () => {
    const r = await saveMesocycleBlockObjective({
      periodizationId: PERIODIZATION_UUID,
      mesocycleId: MESOCYCLE_UUID,
      objectiveText: "  Subir el umbral en bici  ",
    });

    expect(r.ok).toBe(true);
    // NO toca coach_block_mode/coach_limiter_discipline (sigue siendo "solo
    // anotación"), pero SÍ marca coach_block_adjusted en el MISMO update —
    // bugfix audit/errores-tragados-como-vacio: guardar el objetivo desde el
    // timeline dejaba la pantalla de "Objetivos" mostrando "Propuesta del
    // plan" sobre un texto que había escrito el coach (la app se atribuía su
    // trabajo). Ver saveBlockIntents más abajo, que YA marcaba esta columna
    // desde el otro editor — esto cierra la MISMA garantía en este.
    expect(mesocycleUpdate()!.values).toEqual({
      coach_block_objective: "Subir el umbral en bici",
      coach_block_adjusted: true,
    });
    // Alcance: SOLO ese mesociclo, y solo dentro de esa periodización — mismo
    // patrón de defensa en profundidad que saveMesocycleBlockMode.
    expect(mesocycleUpdate()!.filters).toEqual([
      { col: "id", val: MESOCYCLE_UUID },
      { col: "periodization_id", val: PERIODIZATION_UUID },
    ]);
  });

  it("null/vacío/solo-espacios borra el objetivo (se guarda null) Y TAMBIÉN marca coach_block_adjusted — borrar es una acción del coach igual que escribir", async () => {
    for (const objectiveText of [null, "", "   ", "\n\t "]) {
      fx = makeFixture();
      const r = await saveMesocycleBlockObjective({
        periodizationId: PERIODIZATION_UUID,
        mesocycleId: MESOCYCLE_UUID,
        objectiveText,
      });
      expect(r.ok, JSON.stringify(objectiveText)).toBe(true);
      const values = mesocycleUpdate()!.values as Record<string, unknown>;
      expect(values.coach_block_objective).toBeNull();
      expect(values.coach_block_adjusted).toBe(true);
    }
  });

  it("si coach_block_adjusted aún no existe (42703, migración DEPLOY-GATED sin aplicar), reintenta sin ella: el objetivo SIGUE guardándose", async () => {
    fx.adjustedColumnMissing = true;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const r = await saveMesocycleBlockObjective({
      periodizationId: PERIODIZATION_UUID,
      mesocycleId: MESOCYCLE_UUID,
      objectiveText: "Objetivo que aún no cabe en BD",
    });

    expect(r.ok).toBe(true);
    // El reintento (sin coach_block_adjusted) es la ÚLTIMA op registrada —
    // ver makeSupabase: la variante CON la columna falla 42703 y NO se
    // registra en fx.ops (el fake solo empuja updates que "tuvieron éxito").
    expect(mesocycleUpdate()!.values).toEqual({
      coach_block_objective: "Objetivo que aún no cabe en BD",
    });
    warn.mockRestore();
  });

  it("rechaza más de 500 caracteres (mismo CHECK que la columna) y no escribe nada", async () => {
    const r = await saveMesocycleBlockObjective({
      periodizationId: PERIODIZATION_UUID,
      mesocycleId: MESOCYCLE_UUID,
      objectiveText: "x".repeat(501),
    });
    expect(r.ok).toBe(false);
    expect(mesocycleUpdate()).toBeUndefined();
  });

  it("500 caracteres justos SÍ se aceptan (el límite es inclusivo)", async () => {
    const r = await saveMesocycleBlockObjective({
      periodizationId: PERIODIZATION_UUID,
      mesocycleId: MESOCYCLE_UUID,
      objectiveText: "x".repeat(500),
    });
    expect(r.ok).toBe(true);
  });

  it("NO recalcula targets ni re-renderiza la foto — es SOLO ANOTACIÓN, no mueve la foto", async () => {
    await saveMesocycleBlockObjective({
      periodizationId: PERIODIZATION_UUID,
      mesocycleId: MESOCYCLE_UUID,
      objectiveText: "Algo",
    });
    expect(recomputeMock).not.toHaveBeenCalled();
    expect(fillFotoGridCoreMock).not.toHaveBeenCalled();
    expect(fx.ops.some((o) => o.table === "microcycle_zone_targets")).toBe(false);
  });

  it("revalida el plan Y el paso de objetivos (las dos superficies leen la misma columna)", async () => {
    await saveMesocycleBlockObjective({
      periodizationId: PERIODIZATION_UUID,
      mesocycleId: MESOCYCLE_UUID,
      objectiveText: "Algo",
    });
    expect(revalidatePathMock).toHaveBeenCalledWith(`/periodization/${PERIODIZATION_UUID}`, "page");
    expect(revalidatePathMock).toHaveBeenCalledWith(
      `/periodization/${PERIODIZATION_UUID}/objetivos`,
      "page",
    );
  });

  it("rechaza ids inválidos antes de tocar BD", async () => {
    const r = await saveMesocycleBlockObjective({
      periodizationId: PERIODIZATION_UUID,
      mesocycleId: "not-a-uuid",
      objectiveText: "algo",
    });
    expect(r.ok).toBe(false);
    expect(mesocycleUpdate()).toBeUndefined();

    const r2 = await saveMesocycleBlockObjective({
      periodizationId: "not-a-uuid",
      mesocycleId: MESOCYCLE_UUID,
      objectiveText: "algo",
    });
    expect(r2.ok).toBe(false);
  });

  it("si falla el update, propaga el error", async () => {
    fx.forceUpdateError = "RLS denied";
    const err = vi.spyOn(console, "error").mockImplementation(() => {});

    const r = await saveMesocycleBlockObjective({
      periodizationId: PERIODIZATION_UUID,
      mesocycleId: MESOCYCLE_UUID,
      objectiveText: "algo",
    });

    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("RLS denied");
    err.mockRestore();
  });
});

/* ========================================================================== */
/* FASE 2a — saveBlockIntents                                                 */
/* (docs/specs/intencion-mesociclo/fase2-disciplinas-y-fuerza.md §3.1 y §5)   */
/* ========================================================================== */

const MESO_2_UUID = "66666666-6666-4666-8666-666666666666";
const MESO_3_UUID = "77777777-7777-4777-8777-777777777777";

function intent(
  disciplineCode: BlockDisciplineIntent["disciplineCode"],
  over: Partial<BlockDisciplineIntent> = {},
): BlockDisciplineIntent {
  return { disciplineCode, intentText: null, qualityEmphasis: 0, qualityBand: null, ...over };
}

function intentUpsert(): Op | undefined {
  return fx.ops.find((o) => o.table === "mesocycle_discipline_intent" && o.kind === "upsert");
}

function intentDeletes(): Op[] {
  return fx.ops.filter((o) => o.table === "mesocycle_discipline_intent" && o.kind === "delete");
}

function intentUpdates(): Op[] {
  return fx.ops.filter((o) => o.table === "mesocycle_discipline_intent" && o.kind === "update");
}

function mesocycleUpdates(): Op[] {
  return fx.ops.filter((o) => o.table === "mesocycles" && o.kind === "update");
}

describe("saveBlockIntents · persiste TODOS los bloques en una sola llamada", () => {
  it("escribe modo + frase de CADA bloque y las filas que faltan en UN alta que no pisa lo que ya hay", async () => {
    const r = await saveBlockIntents(PERIODIZATION_UUID, [
      {
        mesocycleId: MESOCYCLE_UUID,
        mode: "base",
        limiterDiscipline: "natacion",
        objectiveText: "Base aeróbica",
        disciplines: [
          intent("natacion", { intentText: "Técnica", qualityEmphasis: -1 }),
          intent("gimnasio", { intentText: "Fuerza máxima", qualityEmphasis: 2 }),
        ],
      },
      {
        mesocycleId: MESO_2_UUID,
        mode: "calidad",
        limiterDiscipline: null,
        objectiveText: "Subir umbral",
        disciplines: [intent("carrera", { qualityEmphasis: 1, qualityBand: "mid" })],
      },
    ]);

    expect(r.ok).toBe(true);

    // Un update por bloque, cada uno acotado a su mesociclo Y a la periodización.
    const updates = mesocycleUpdates();
    expect(updates).toHaveLength(2);
    expect(updates[0].values).toEqual({
      coach_block_mode: "base",
      coach_limiter_discipline: "natacion",
      coach_block_objective: "Base aeróbica",
      coach_block_adjusted: true,
    });
    expect(updates[0].filters).toEqual([
      { col: "id", val: MESOCYCLE_UUID },
      { col: "periodization_id", val: PERIODIZATION_UUID },
    ]);
    expect(updates[1].filters).toEqual([
      { col: "id", val: MESO_2_UUID },
      { col: "periodization_id", val: PERIODIZATION_UUID },
    ]);

    // UN SOLO alta, que no pisa (`ignoreDuplicates`). Los dos bloques no
    // tenían filas («todos entran en blanco» para el mapa): entran los cuatro
    // deportes de cada uno, con lo que trae la llamada en los suyos.
    const upserts = fx.ops.filter(
      (o) => o.table === "mesocycle_discipline_intent" && o.kind === "upsert",
    );
    expect(upserts).toHaveLength(1);
    expect(upserts[0].conflict).toBe("mesocycle_id,discipline_code");
    expect(upserts[0].ignoreDuplicates).toBe(true);
    const rows = upserts[0].values as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(8);
    const fila = (meso: string, d: string) => rows.find((x) => x.mesocycle_id === meso && x.discipline_code === d);
    expect(fila(MESOCYCLE_UUID, "natacion")).toMatchObject({
      intent_text: "Técnica",
      quality_emphasis: -1,
      quality_band: null,
    });
    // La FUERZA viaja como una disciplina más, en la misma tabla y el mismo alta.
    expect(fila(MESOCYCLE_UUID, "gimnasio")).toMatchObject({ quality_emphasis: 2 });
    expect(fila(MESO_2_UUID, "carrera")).toMatchObject({ quality_emphasis: 1, quality_band: "mid" });
    expect(fila(MESOCYCLE_UUID, "ciclismo")).toMatchObject({ intent_text: null, quality_emphasis: 0, quality_band: null });
    expect(intentDeletes()).toHaveLength(0);
  });

  it("normaliza la frase por disciplina: trim, y vacío/espacios → null", async () => {
    await saveBlockIntents(PERIODIZATION_UUID, [
      {
        mesocycleId: MESOCYCLE_UUID,
        disciplines: [
          intent("ciclismo", { intentText: "   Volumen en Z2   " }),
          intent("carrera", { intentText: "   " }),
        ],
      },
    ]);
    const rows = intentUpsert()!.values as Array<Record<string, unknown>>;
    expect(rows.find((x) => x.discipline_code === "ciclismo")!.intent_text).toBe("Volumen en Z2");
    expect(rows.find((x) => x.discipline_code === "carrera")!.intent_text).toBeNull();
  });

  it("NUNCA borra: un deporte que no viene sigue en su sitio, y de los que ya existen solo cambian énfasis y banda", async () => {
    // Lo que escribió el mapa: nado, bici y carrera entran en este bloque.
    fx.existingIntents = ["natacion", "ciclismo", "carrera"].map((d) => ({
      mesocycle_id: MESOCYCLE_UUID,
      discipline_code: d,
    }));
    await saveBlockIntents(PERIODIZATION_UUID, [
      {
        mesocycleId: MESOCYCLE_UUID,
        disciplines: [intent("natacion", { intentText: "no la pisa", qualityEmphasis: 1 }), intent("gimnasio")],
      },
    ]);

    expect(intentDeletes()).toHaveLength(0);
    // Solo entra la que faltaba (gimnasio), sin pisar.
    const alta = intentUpsert()!;
    expect(alta.ignoreDuplicates).toBe(true);
    expect((alta.values as Array<Record<string, unknown>>).map((x) => x.discipline_code)).toEqual(["gimnasio"]);
    // La que ya existía: solo énfasis, banda y fecha — ni su nota ni su casilla.
    const cambios = intentUpdates();
    expect(cambios).toHaveLength(1);
    expect(Object.keys(cambios[0].values as object).sort()).toEqual(["quality_band", "quality_emphasis", "updated_at"]);
    expect(cambios[0].values).toMatchObject({ quality_emphasis: 1, quality_band: null });
    expect(cambios[0].filters).toEqual([
      { col: "mesocycle_id", val: MESOCYCLE_UUID },
      { col: "discipline_code", val: "natacion" },
    ]);
  });

  it("un bloque con 0 disciplinas no toca sus filas", async () => {
    fx.existingIntents = [{ mesocycle_id: MESOCYCLE_UUID, discipline_code: "carrera" }];
    await saveBlockIntents(PERIODIZATION_UUID, [
      { mesocycleId: MESOCYCLE_UUID, disciplines: [] },
    ]);
    expect(intentDeletes()).toHaveLength(0);
    expect(intentUpsert()).toBeUndefined();
    expect(intentUpdates()).toHaveLength(0);
  });

  it("`disciplines` ausente (undefined) NO toca las filas de ese bloque", async () => {
    await saveBlockIntents(PERIODIZATION_UUID, [
      { mesocycleId: MESOCYCLE_UUID, mode: "descarga" },
    ]);
    expect(intentUpsert()).toBeUndefined();
    expect(intentDeletes()).toHaveLength(0);
    expect(mesocycleUpdates()[0].values).toEqual({
      coach_block_mode: "descarga",
      coach_block_adjusted: true,
    });
  });

  it("solo escribe las columnas OPCIONALES que el caller pasó (undefined = no tocar); coach_block_adjusted es la EXCEPCIÓN, siempre se marca", async () => {
    await saveBlockIntents(PERIODIZATION_UUID, [
      { mesocycleId: MESOCYCLE_UUID, objectiveText: "Solo la frase", disciplines: [] },
    ]);
    const values = mesocycleUpdates()[0].values as Record<string, unknown>;
    expect(values).toEqual({ coach_block_objective: "Solo la frase", coach_block_adjusted: true });
    expect(Object.prototype.hasOwnProperty.call(values, "coach_block_mode")).toBe(false);
  });

  it("marca coach_block_adjusted = true (procedencia DURABLE, mejora 2) para cada bloque guardado, incluso si SOLO cambiaron las disciplinas", async () => {
    const r = await saveBlockIntents(PERIODIZATION_UUID, [
      { mesocycleId: MESOCYCLE_UUID, mode: "base", disciplines: [intent("natacion")] },
      // Sin mode/limiterDiscipline/objectiveText: solo disciplinas. Igualmente
      // se marca ajustado -- llegar hasta `blocks` ya significa que el coach
      // guardó algo en este bloque (ver el docblock del paso 1).
      { mesocycleId: MESO_2_UUID, disciplines: [intent("carrera")] },
    ]);

    expect(r.ok).toBe(true);
    const updates = mesocycleUpdates();
    expect(updates).toHaveLength(2);
    expect((updates[0].values as Record<string, unknown>).coach_block_adjusted).toBe(true);
    expect((updates[1].values as Record<string, unknown>).coach_block_adjusted).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
/* UN SOLO recompute — la razón de existir de esta action (§5, "Coste O(N)")   */
/* -------------------------------------------------------------------------- */

describe("saveBlockIntents · un solo recompute para todo el plan", () => {
  it("con 3 bloques x 4 disciplinas dispara UN recompute y UN fill, no uno por bloque", async () => {
    const allFour: BlockDisciplineIntent[] = [
      intent("natacion"),
      intent("ciclismo"),
      intent("carrera"),
      intent("gimnasio"),
    ];

    const r = await saveBlockIntents(PERIODIZATION_UUID, [
      { mesocycleId: MESOCYCLE_UUID, mode: "base", disciplines: allFour },
      { mesocycleId: MESO_2_UUID, mode: "calidad", disciplines: allFour },
      { mesocycleId: MESO_3_UUID, mode: "descarga", disciplines: allFour },
    ]);

    expect(r.ok).toBe(true);
    // 12 filas de intención, pero UNA sola pasada de motor.
    expect((intentUpsert()!.values as unknown[]).length).toBe(12);
    expect(recomputeMock).toHaveBeenCalledTimes(1);
    expect(fillFotoGridCoreMock).toHaveBeenCalledTimes(1);

    // El recompute re-lee de BD (sin mesocycleOverride: 3 argumentos).
    expect(recomputeMock.mock.calls[0] as unknown[]).toHaveLength(3);
    expect((recomputeMock.mock.calls[0] as unknown[])[1]).toBe(PERIODIZATION_UUID);

    // Y la foto se re-renderiza una vez, en overwrite y con el coach autenticado.
    const fillArgs = fillFotoGridCoreMock.mock.calls[0] as unknown[];
    expect(fillArgs[1]).toBe(PERIODIZATION_UUID);
    expect(fillArgs[2]).toBe("overwrite");
    expect(fillArgs[3]).toBe("coach-1");

    // Los targets recalculados se escriben SIN marcar is_manual_override.
    const targets = fx.ops.find((o) => o.table === "microcycle_zone_targets");
    expect(targets!.conflict).toBe("microcycle_id,zone_code");
    expect(targets!.values).toMatchObject([{ is_manual_override: false }]);

    expect(revalidatePathMock).toHaveBeenCalledWith(
      `/periodization/${PERIODIZATION_UUID}`,
      "page",
    );
    expect(revalidatePathMock).toHaveBeenCalledWith(
      `/periodization/${PERIODIZATION_UUID}/objetivos`,
      "page",
    );
  });

  it("sin bloques sale antes de pagar el recompute (que es lo que esta action evita)", async () => {
    const r = await saveBlockIntents(PERIODIZATION_UUID, []);
    expect(r.ok).toBe(true);
    expect(fx.ops).toHaveLength(0);
    expect(recomputeMock).not.toHaveBeenCalled();
    expect(fillFotoGridCoreMock).not.toHaveBeenCalled();
  });
});

/* -------------------------------------------------------------------------- */
/* Guards heredados y validación                                              */
/* -------------------------------------------------------------------------- */

describe("saveBlockIntents · guards", () => {
  it("con periodización inversa activa NO escribe nada ni recalcula (guard heredado de saveMesocycleBlockMode)", async () => {
    fx.isInverseActive = true;

    const r = await saveBlockIntents(PERIODIZATION_UUID, [
      {
        mesocycleId: MESOCYCLE_UUID,
        mode: "calidad",
        objectiveText: "No debería guardarse",
        disciplines: [intent("natacion")],
      },
    ]);

    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("inversa");
    expect(fx.ops).toHaveLength(0);
    expect(recomputeMock).not.toHaveBeenCalled();
    expect(fillFotoGridCoreMock).not.toHaveBeenCalled();
  });

  it("si la TABLA de intención no existe todavía (42P01, no 42703) avisa en vez de reventar", async () => {
    fx.intentTableMissing = true;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const r = await saveBlockIntents(PERIODIZATION_UUID, [
      { mesocycleId: MESOCYCLE_UUID, mode: "base", disciplines: [intent("natacion")] },
    ]);

    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("migración");
    // El modo SÍ se guardó antes de toparse con la tabla ausente.
    expect(mesocycleUpdates()).toHaveLength(1);
    expect(recomputeMock).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("rechaza una frase por disciplina de más de 500 caracteres (calza con el CHECK)", async () => {
    const r = await saveBlockIntents(PERIODIZATION_UUID, [
      {
        mesocycleId: MESOCYCLE_UUID,
        disciplines: [intent("carrera", { intentText: "x".repeat(501) })],
      },
    ]);
    expect(r.ok).toBe(false);
    expect(fx.ops).toHaveLength(0);
    expect(recomputeMock).not.toHaveBeenCalled();
  });

  it("rechaza un énfasis fuera de -2..+2 (calza con mdi_emphasis_check)", async () => {
    for (const qualityEmphasis of [-3, 3]) {
      fx = makeFixture();
      const r = await saveBlockIntents(PERIODIZATION_UUID, [
        { mesocycleId: MESOCYCLE_UUID, disciplines: [intent("ciclismo", { qualityEmphasis })] },
      ]);
      expect(r.ok, String(qualityEmphasis)).toBe(false);
      expect(fx.ops).toHaveLength(0);
    }
  });

  it("rechaza la misma disciplina repetida en un bloque (reventaría el ON CONFLICT)", async () => {
    const r = await saveBlockIntents(PERIODIZATION_UUID, [
      { mesocycleId: MESOCYCLE_UUID, disciplines: [intent("natacion"), intent("natacion")] },
    ]);
    expect(r.ok).toBe(false);
    expect(fx.ops).toHaveLength(0);
  });

  it("rechaza el mismo bloque repetido en la misma llamada", async () => {
    const r = await saveBlockIntents(PERIODIZATION_UUID, [
      { mesocycleId: MESOCYCLE_UUID, mode: "base" },
      { mesocycleId: MESOCYCLE_UUID, mode: "calidad" },
    ]);
    expect(r.ok).toBe(false);
    expect(fx.ops).toHaveLength(0);
  });

  it("rechaza ids inválidos antes de tocar BD", async () => {
    const bad = await saveBlockIntents("not-a-uuid", [{ mesocycleId: MESOCYCLE_UUID }]);
    expect(bad.ok).toBe(false);

    const badMeso = await saveBlockIntents(PERIODIZATION_UUID, [{ mesocycleId: "nope" }]);
    expect(badMeso.ok).toBe(false);
    expect(fx.ops).toHaveLength(0);
    expect(recomputeMock).not.toHaveBeenCalled();
  });

  it("si falla el update de un bloque, corta y NO recalcula", async () => {
    fx.forceUpdateError = "RLS denied";
    const err = vi.spyOn(console, "error").mockImplementation(() => {});

    const r = await saveBlockIntents(PERIODIZATION_UUID, [
      { mesocycleId: MESOCYCLE_UUID, mode: "base", disciplines: [intent("natacion")] },
    ]);

    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("RLS denied");
    expect(intentUpsert()).toBeUndefined();
    expect(recomputeMock).not.toHaveBeenCalled();
    err.mockRestore();
  });

  it("si coach_block_objective aún no existe (42703), reintenta sin ella y sigue con la intención", async () => {
    fx.objectiveColumnMissing = true;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const r = await saveBlockIntents(PERIODIZATION_UUID, [
      {
        mesocycleId: MESOCYCLE_UUID,
        mode: "base",
        objectiveText: "Frase que aún no cabe en BD",
        disciplines: [intent("natacion")],
      },
    ]);

    expect(r.ok).toBe(true);
    expect(mesocycleUpdates()[0].values).toEqual({ coach_block_mode: "base" });
    expect(intentUpsert()).toBeDefined();
    expect(recomputeMock).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it("si coach_block_adjusted aún no existe (42703, migración DEPLOY-GATED sin aplicar), reintenta sin ella y guarda el resto del bloque", async () => {
    fx.adjustedColumnMissing = true;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const r = await saveBlockIntents(PERIODIZATION_UUID, [
      {
        mesocycleId: MESOCYCLE_UUID,
        mode: "base",
        limiterDiscipline: "natacion",
        disciplines: [intent("natacion")],
      },
    ]);

    expect(r.ok).toBe(true);
    // La procedencia durable no se pudo marcar, pero modo+limitador+intención
    // se guardan igual -- el chip cae al fallback de sesión (touchedIds) en
    // block-objective-editor.tsx mientras la migración no esté aplicada.
    expect(mesocycleUpdates()[0].values).toEqual({
      coach_block_mode: "base",
      coach_limiter_discipline: "natacion",
    });
    expect(intentUpsert()).toBeDefined();
    expect(recomputeMock).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it("si coach_block_adjusted Y coach_block_objective faltan a la vez, pela las dos y guarda solo modo+limitador", async () => {
    fx.adjustedColumnMissing = true;
    fx.objectiveColumnMissing = true;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const r = await saveBlockIntents(PERIODIZATION_UUID, [
      {
        mesocycleId: MESOCYCLE_UUID,
        mode: "calidad",
        limiterDiscipline: "ciclismo",
        objectiveText: "Subir umbral",
      },
    ]);

    expect(r.ok).toBe(true);
    expect(mesocycleUpdates()[0].values).toEqual({
      coach_block_mode: "calidad",
      coach_limiter_discipline: "ciclismo",
    });
    expect(recomputeMock).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});
