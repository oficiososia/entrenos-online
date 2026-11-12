import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/athletes/lesiones/lesiones-escritura", () => ({
  darElAltaGuardada: vi.fn(async () => ({ ok: true, data: null })),
}));

import { darElAltaGuardada } from "@/lib/athletes/lesiones/lesiones-escritura";
import { aunNoRecuperado, confirmarRecuperacion, leerRecuperacionesPedidas } from "@/lib/athletes/lesiones/recuperacion-queries";

/** Un cliente de mentira: cada cadena termina en `{ data, error }`. */
function cliente(resultado: { data: unknown; error: { code?: string; message: string } | null }) {
  const llamadas: Array<[string, unknown[]]> = [];
  const q: Record<string, unknown> = {};
  for (const m of ["select", "in", "neq", "not", "update", "eq"]) {
    q[m] = (...a: unknown[]) => {
      llamadas.push([m, a]);
      return q;
    };
  }
  q.then = (r: (v: unknown) => unknown) => Promise.resolve(resultado).then(r);
  return { from: () => q, llamadas };
}

describe("leerRecuperacionesPedidas", () => {
  it("las pedidas de lesiones abiertas", async () => {
    const c = cliente({ data: [{ id: "L1", athlete_id: "A", recuperacion_pedida_en: "2026-11-10T08:00:00Z" }], error: null });
    const r = await leerRecuperacionesPedidas(c, ["A"]);
    expect(r).toEqual({ ok: true, data: [{ injuryId: "L1", athleteId: "A", pedidaEn: "2026-11-10T08:00:00Z" }] });
    expect(c.llamadas).toContainEqual(["neq", ["status", "historica"]]);
  });
  it("sin la migración (42703) es «nada pedido»; otro fallo se dice", async () => {
    expect(await leerRecuperacionesPedidas(cliente({ data: null, error: { code: "42703", message: "x" } }), ["A"])).toEqual({ ok: true, data: [] });
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await leerRecuperacionesPedidas(cliente({ data: null, error: { code: "57014", message: "x" } }), ["A"])).ok).toBe(false);
    err.mockRestore();
  });
  it("sin atletas no consulta", async () => {
    expect(await leerRecuperacionesPedidas({ from: () => { throw new Error("no"); } }, [])).toEqual({ ok: true, data: [] });
  });
});

describe("contestar", () => {
  it("«Confirmar alta» es el alta de siempre, hoy", async () => {
    await confirmarRecuperacion({}, "L1", "A", "2026-11-12");
    expect(darElAltaGuardada).toHaveBeenCalledWith({}, "L1", "A", "2026-11-12", "2026-11-12");
  });
  it("«Aún no» borra la petición y anota cuándo", async () => {
    const c = cliente({ data: [{ id: "L1" }], error: null });
    expect(await aunNoRecuperado(c, "L1", "A")).toEqual({ ok: true, data: null });
    const upd = c.llamadas.find(([m]) => m === "update")![1][0] as Record<string, unknown>;
    expect(upd.recuperacion_pedida_en).toBeNull();
    expect(typeof upd.recuperacion_rechazada_en).toBe("string");
  });
  it("«Aún no» sobre una lesión que no es suya no finge que fue bien", async () => {
    expect((await aunNoRecuperado(cliente({ data: [], error: null }), "L1", "A")).ok).toBe(false);
  });
});
