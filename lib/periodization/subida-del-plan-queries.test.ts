import { describe, expect, it } from "vitest";

import {
  MENSAJE_SUBIDA_PENDIENTE,
  guardarSubidaDelPlan,
  leerSubidaDelPlan,
  leerSubidasDePlanes,
  subidaLeida,
} from "./subida-del-plan-queries";

const SIN_COLUMNA = { code: "42703", message: "column periodizations.load_ramp_per_week does not exist" };

type Fila = { id: string; load_ramp_per_week: unknown; group_plan_id: string | null };

/** Un cliente mínimo: `select(...).in(...)` y `update(...).eq(...)` devuelven lo que se le diga. */
function cliente(opts: { filas?: Fila[]; error?: unknown }) {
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

describe("subida-del-plan-queries (fail-soft sin la migración 20261026120000)", () => {
  it("lee el ajuste (número o texto de numeric) y el plan de un atleta sin ajuste usa el de su plan de grupo", async () => {
    const c = cliente({
      filas: [
        { id: "grupo", load_ramp_per_week: "0.065", group_plan_id: null },
        { id: "atleta", load_ramp_per_week: null, group_plan_id: "grupo" },
        { id: "propio", load_ramp_per_week: 0.02, group_plan_id: "grupo" },
        { id: "suelto", load_ramp_per_week: null, group_plan_id: null },
      ],
    });
    const r = await leerSubidasDePlanes(c, ["grupo", "atleta", "propio", "suelto"]);
    expect(r.migracion).toBe(true);
    expect(Object.fromEntries(r.porPlan)).toEqual({ grupo: 0.065, atleta: 0.065, propio: 0.02 });
    expect(await leerSubidaDelPlan(c, "suelto")).toBeNull();
    expect(await leerSubidaDelPlan(c, null)).toBeNull();
  });

  it("sin la columna (42703): mapa vacío y migracion=false (todos con la suya)", async () => {
    expect(await leerSubidasDePlanes(cliente({ error: SIN_COLUMNA }), ["a"])).toEqual({ porPlan: new Map(), migracion: false });
    expect(await leerSubidaDelPlan(cliente({ error: SIN_COLUMNA }), "a")).toBeNull();
  });

  it("lo que no es un ajuste válido no se lee", () => {
    expect(subidaLeida(0.2)).toBeNull();
    expect(subidaLeida("")).toBeNull();
    expect(subidaLeida(null)).toBeNull();
    expect(subidaLeida("0.13")).toBe(0.13);
  });

  it("guardar: redondea y escribe; sin la columna no falla y avisa solo si había un ajuste", async () => {
    const c = cliente({});
    expect(await guardarSubidaDelPlan(c, "p", 0.0650000001)).toEqual({ ok: true, aviso: null });
    expect(await guardarSubidaDelPlan(c, "p", null)).toEqual({ ok: true, aviso: null });
    expect(c.updates).toEqual([
      { valores: { load_ramp_per_week: 0.065 }, id: "p" },
      { valores: { load_ramp_per_week: null }, id: "p" },
    ]);
    expect(await guardarSubidaDelPlan(cliente({ error: SIN_COLUMNA }), "p", 0.13)).toEqual({ ok: true, aviso: MENSAJE_SUBIDA_PENDIENTE });
    expect(await guardarSubidaDelPlan(cliente({ error: SIN_COLUMNA }), "p", null)).toEqual({ ok: true, aviso: null });
    const otro = await guardarSubidaDelPlan(cliente({ error: { code: "42501", message: "denegado" } }), "p", 0.1);
    expect(otro.ok).toBe(false);
  });
});
