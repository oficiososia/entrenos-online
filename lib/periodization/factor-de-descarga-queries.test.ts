import { describe, expect, it } from "vitest";

import {
  MENSAJE_FACTOR_DESCARGA_PENDIENTE,
  conFactoresDeDescarga,
  guardarFactoresDeDescarga,
  leerFactoresDeDescarga,
} from "./factor-de-descarga-queries";

const SIN_COLUMNA = { code: "42703", message: 'column mesocycles.deload_factor does not exist' };

/** Un cliente mínimo: `select(...).in(...)` y `update(...).eq(...)` devuelven lo que se le diga. */
function cliente(opts: { filas?: Array<{ id: string; deload_factor: unknown }>; error?: unknown }) {
  const updates: Array<{ valores: unknown; id: string }> = [];
  return {
    updates,
    from: () => ({
      select: () => ({
        in: async (_col: string, ids: string[]) =>
          opts.error ? { data: null, error: opts.error } : { data: (opts.filas ?? []).filter((f) => ids.includes(f.id)), error: null },
      }),
      update: (valores: unknown) => ({
        eq: async (_col: string, id: string) => {
          if (opts.error) return { error: opts.error };
          updates.push({ valores, id });
          return { error: null };
        },
      }),
    }),
  };
}

describe("factor-de-descarga-queries (fail-soft sin la migración 20261017200000)", () => {
  it("lee los ajustes (número o texto de numeric) y deja fuera los null", async () => {
    const r = await leerFactoresDeDescarga(
      cliente({ filas: [{ id: "a", deload_factor: 0.8 }, { id: "b", deload_factor: "0.65" }, { id: "c", deload_factor: null }] }),
      ["a", "b", "c"],
    );
    expect(r.migracion).toBe(true);
    expect([...r.porBloque]).toEqual([["a", 0.8], ["b", 0.65]]);
  });

  it("sin la columna (42703): mapa vacío y migracion=false; conFactoresDeDescarga deja null en todos", async () => {
    const r = await leerFactoresDeDescarga(cliente({ error: SIN_COLUMNA }), ["a"]);
    expect(r).toEqual({ porBloque: new Map(), migracion: false });
    expect(await conFactoresDeDescarga(cliente({ error: SIN_COLUMNA }), [{ id: "a", phase_id: 1 }])).toEqual([
      { id: "a", phase_id: 1, factorDescarga: null },
    ]);
  });

  it("guardar: escribe cada bloque; sin la columna no falla y avisa solo si había un porcentaje", async () => {
    const c = cliente({});
    expect(await guardarFactoresDeDescarga(c, [{ mesocycleId: "a", factor: 0.8 }, { mesocycleId: "b", factor: null }])).toEqual({ ok: true, aviso: null });
    expect(c.updates).toEqual([
      { valores: { deload_factor: 0.8 }, id: "a" },
      { valores: { deload_factor: null }, id: "b" },
    ]);
    expect(await guardarFactoresDeDescarga(cliente({ error: SIN_COLUMNA }), [{ mesocycleId: "a", factor: 0.8 }])).toEqual({
      ok: true,
      aviso: MENSAJE_FACTOR_DESCARGA_PENDIENTE,
    });
    expect(await guardarFactoresDeDescarga(cliente({ error: SIN_COLUMNA }), [{ mesocycleId: "a", factor: null }])).toEqual({ ok: true, aviso: null });
    const otro = await guardarFactoresDeDescarga(cliente({ error: { code: "23514", message: "check" } }), [{ mesocycleId: "a", factor: 0.8 }]);
    expect(otro.ok).toBe(false);
  });
});
