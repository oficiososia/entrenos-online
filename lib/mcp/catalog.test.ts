/**
 * catalog.test.ts — `search_catalog`.
 *
 * Lo que importa verificar aquí:
 * (a) La búsqueda REUSA la RPC `filter_workouts` (no reimplementa el SQL del
 *     catálogo) y le pasa la coordenada como los arrays que espera.
 * (b) El límite se recorta al techo y, cuando se pide dureza, se sobre-lee
 *     para no devolver páginas medio vacías después de filtrar.
 * (c) La dureza se cruza desde las columnas DERIVADAS de `workouts` y filtra
 *     por tolerancia ordenando por cercanía.
 * (d) Un peldaño sin dureza medida NO cuela como "blandísimo": se descarta.
 */

import { describe, it, expect, vi } from "vitest";

import { searchCatalog, DEFAULT_HARDNESS_TOLERANCE_SEARCH } from "./catalog";
import type { McpSupabase } from "./client";

interface RecordedCall {
  method: string;
  args: unknown[];
}

function chainable(response: unknown) {
  const calls: RecordedCall[] = [];
  const obj: Record<string, unknown> & { calls: RecordedCall[] } = { calls };
  for (const m of ["select", "in", "eq", "order", "limit"]) {
    obj[m] = (...args: unknown[]) => {
      calls.push({ method: m, args });
      return obj;
    };
  }
  obj["then"] = (resolve: (v: unknown) => unknown) =>
    Promise.resolve(response).then(resolve);
  return obj;
}

function makeSupabase(rpcResponse: unknown, workoutsResponse: unknown) {
  const rpcSpy = vi.fn(() => Promise.resolve(rpcResponse));
  const fromSpy = vi.fn(() => chainable(workoutsResponse));
  return {
    supabase: { rpc: rpcSpy, from: fromSpy } as unknown as McpSupabase,
    rpcSpy,
  };
}

function row(id: number, extra: Partial<Record<string, unknown>> = {}) {
  return {
    id,
    block_id: 100 + id,
    variation_index: 5,
    description: `entreno ${id}`,
    disc_code: "carrera",
    disc_name: "Carrera",
    disc_order: 3,
    zone_code: "Z4",
    zone_order: 4,
    obj_code: "mantenimiento",
    obj_name: "Mantenimiento",
    obj_order: 1,
    level_n: 7,
    notes: "Celda Z4 N7",
    structure_status: "parsed",
    target_duration_seconds: 3600,
    target_volume_meters: null,
    total_count: 3,
    ...extra,
  };
}

describe("searchCatalog", () => {
  it("reusa la RPC filter_workouts con la coordenada como arrays", async () => {
    const { supabase, rpcSpy } = makeSupabase({ data: [row(1)], error: null }, {
      data: [{ id: 1, hardness: 0.5, density: 0.6, continuity: 0.4, pieces: 10, longest_bout: 240, zone_amount: 2400, measure_unit: "s" }],
      error: null,
    });

    await searchCatalog(supabase, {
      disciplina: "carrera",
      zona: "Z4",
      objetivo: "mantenimiento",
      nivel: 7,
      texto: "series",
      limite: 10,
    });

    expect(rpcSpy).toHaveBeenCalledTimes(1);
    const [fn, args] = rpcSpy.mock.calls[0] as unknown as [string, Record<string, unknown>];
    expect(fn).toBe("filter_workouts");
    expect(args).toMatchObject({
      p_disc: ["carrera"],
      p_zone: ["Z4"],
      p_obj: ["mantenimiento"],
      p_lvl: [7],
      p_q: "series",
      p_limit: 10,
      p_offset: 0,
    });
  });

  it("recorta el límite al techo de 50", async () => {
    const { supabase, rpcSpy } = makeSupabase({ data: [], error: null }, { data: [], error: null });
    await searchCatalog(supabase, { limite: 900 });
    const [, args] = rpcSpy.mock.calls[0] as unknown as [string, Record<string, unknown>];
    expect(args.p_limit).toBe(50);
  });

  it("con dureza_objetivo sobre-lee para poder filtrar sin vaciar la página", async () => {
    const { supabase, rpcSpy } = makeSupabase({ data: [], error: null }, { data: [], error: null });
    await searchCatalog(supabase, { limite: 10, dureza_objetivo: 0.6 });
    const [, args] = rpcSpy.mock.calls[0] as unknown as [string, Record<string, unknown>];
    expect(args.p_limit).toBeGreaterThan(10);
  });

  it("filtra por tolerancia de dureza y ordena por cercanía", async () => {
    const { supabase } = makeSupabase(
      { data: [row(1), row(2), row(3)], error: null },
      {
        data: [
          { id: 1, hardness: 0.90, density: 0.9, continuity: 0.9, pieces: 2, longest_bout: 900, zone_amount: 1800, measure_unit: "s" },
          { id: 2, hardness: 0.62, density: 0.6, continuity: 0.64, pieces: 8, longest_bout: 300, zone_amount: 2400, measure_unit: "s" },
          { id: 3, hardness: 0.58, density: 0.55, continuity: 0.61, pieces: 10, longest_bout: 240, zone_amount: 2400, measure_unit: "s" },
        ],
        error: null,
      },
    );

    const res = await searchCatalog(supabase, { dureza_objetivo: 0.6, limite: 10 });
    expect("error" in res).toBe(false);
    if ("error" in res) return;

    // 0.90 queda fuera de la tolerancia por defecto (±0.08).
    expect(res.entrenos.map((e) => e.workout_id)).toEqual([2, 3]);
    expect(res.entrenos[0]!.dureza).toBe(0.62);
    expect(DEFAULT_HARDNESS_TOLERANCE_SEARCH).toBe(0.08);
  });

  it("un peldaño sin dureza medida se descarta (no cuenta como 0)", async () => {
    const { supabase } = makeSupabase(
      { data: [row(1), row(2)], error: null },
      {
        data: [
          { id: 1, hardness: null, density: null, continuity: null, pieces: null, longest_bout: null, zone_amount: null, measure_unit: null },
          { id: 2, hardness: 0.6, density: 0.6, continuity: 0.6, pieces: 8, longest_bout: 300, zone_amount: 2400, measure_unit: "s" },
        ],
        error: null,
      },
    );

    const res = await searchCatalog(supabase, { dureza_objetivo: 0.05, limite: 10 });
    expect("error" in res).toBe(false);
    if ("error" in res) return;
    // Sin el filtro, el `null` habría salido como el más cercano a 0.05.
    expect(res.entrenos).toEqual([]);
  });

  it("sin dureza pedida devuelve las filas tal cual, con sus métricas", async () => {
    const { supabase } = makeSupabase(
      { data: [row(1)], error: null },
      {
        data: [
          { id: 1, hardness: 0.71, density: 0.7, continuity: 0.72, pieces: 6, longest_bout: 600, zone_amount: 3000, measure_unit: "s" },
        ],
        error: null,
      },
    );

    const res = await searchCatalog(supabase, { limite: 10 });
    expect("error" in res).toBe(false);
    if ("error" in res) return;
    expect(res.entrenos).toHaveLength(1);
    expect(res.entrenos[0]).toMatchObject({
      workout_id: 1,
      peldano: 5,
      dureza: 0.71,
      unidad: "s",
      coordenada: { disciplina: "carrera", zona: "Z4", objetivo: "mantenimiento", nivel: 7 },
    });
    expect(res.total_catalogo).toBe(3);
  });

  it("rechaza una dureza fuera de [0,1] sin tocar la BD", async () => {
    const { supabase, rpcSpy } = makeSupabase({ data: [], error: null }, { data: [], error: null });
    const res = await searchCatalog(supabase, { dureza_objetivo: 7 });
    expect("error" in res && res.error.codigo).toBe("entrada_invalida");
    expect(rpcSpy).not.toHaveBeenCalled();
  });

  it("un error de la RPC sale como error tipado", async () => {
    const { supabase } = makeSupabase(
      { data: null, error: { code: "42883", message: "function does not exist" } },
      { data: [], error: null },
    );
    const res = await searchCatalog(supabase, {});
    expect("error" in res && res.error.codigo).toBe("error_bd");
  });
});
