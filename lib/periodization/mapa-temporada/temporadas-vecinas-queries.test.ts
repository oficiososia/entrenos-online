import { beforeEach, describe, expect, it, vi } from "vitest";

const leer = vi.fn();
vi.mock("./estructura-guardada-queries", () => ({ leerEstructurasGuardadas: (...a: unknown[]) => leer(...a) }));

import { leerTemporadasVecinas } from "./temporadas-vecinas-queries";

const GUARDADO = { inicio: "2026-06-01", fin: "2026-11-01", bloques: [], semanas: [] };

beforeEach(() => leer.mockReset());

describe("leerTemporadasVecinas", () => {
  it("sin vecinas no lee nada", async () => {
    expect(await leerTemporadasVecinas({} as never, [])).toEqual({ vecinas: [], avisos: [] });
    expect(leer).not.toHaveBeenCalled();
  });

  it("lee las vecinas en tanda y sin contar lo de cada semana; la que falla no sale y se dice", async () => {
    leer.mockResolvedValue(
      new Map([
        ["p25", { ok: true, data: { guardado: GUARDADO } }],
        ["p27", { ok: false, error: "caída" }],
      ]),
    );
    const r = await leerTemporadasVecinas({} as never, [
      { id: "p25", inicio: "2026-06-01", fin: "2026-11-01" },
      { id: "p27", inicio: "2027-11-01", fin: "2027-12-26" },
    ]);
    expect(leer.mock.calls[0]![1]).toEqual([
      { id: "p25", start_date: "2026-06-01", end_date: "2026-11-01" },
      { id: "p27", start_date: "2027-11-01", end_date: "2027-12-26" },
    ]);
    expect(await leer.mock.calls[0]![2](["s1"])).toEqual({ porSemana: new Map(), error: null });
    expect(r.vecinas).toEqual([{ id: "p25", inicio: "2026-06-01", fin: "2026-11-01", guardado: GUARDADO }]);
    expect(r.avisos).toEqual(["No se pudo leer la temporada vecina: caída"]);
  });
});
