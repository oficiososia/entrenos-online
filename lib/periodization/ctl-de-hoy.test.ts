/**
 * EL ANCLA de la forma (`ctl-de-hoy.ts`): tres estados que no se confunden.
 *   · `ok` solo con una serie que sostiene una proyección (la compuerta
 *     `resolveStartCtl` con sus días con carga);
 *   · `desconocido` con pocos días de carga (un hilo) o sin ninguno;
 *   · `error` cuando la LECTURA de la carga falla — antes era el mismo `null`
 *     que «CTL desconocido», y una caída se pintaba como un atleta sin datos.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const pmcMock = vi.fn();
let falla: string | null = null;
vi.mock("server-only", () => ({}));
vi.mock("@/lib/actividades/metrics-sql", () => ({
  getAthletePmcCompleto: async (...a: unknown[]) => {
    if (falla) throw new Error(falla);
    return pmcMock(...a);
  },
}));

import type { PmcPoint } from "@/lib/actividades/metrics";
import { MIN_DIAS_CON_CARGA_PARA_VEREDICTO } from "@/lib/planning/pmc";
import { anclaDe, ctlAnclaDeHoy, formaDeHoy, formaDeHoyDeLaSerie } from "./ctl-de-hoy";

/** Una serie de `n` días hasta el 15-oct con `conCarga` días de 60 TSS al final. */
function serie(n: number, conCarga: number): { global: PmcPoint[] } {
  const global: PmcPoint[] = [];
  let ctl = 0;
  let atl = 0;
  for (let i = 0; i < n; i += 1) {
    const d = new Date(Date.UTC(2026, 9, 15 - (n - 1 - i))).toISOString().slice(0, 10);
    const tss = i >= n - conCarga ? 60 : 0;
    ctl += (tss - ctl) * (1 - Math.exp(-1 / 42));
    atl += (tss - atl) * (1 - Math.exp(-1 / 7));
    global.push({ date: d, tss, ctl, atl, tsb: ctl - atl });
  }
  return { global };
}

beforeEach(() => {
  pmcMock.mockReset();
  falla = null;
});

describe("formaDeHoyDeLaSerie — la compuerta, pura", () => {
  it("con días de carga de sobra: el último punto, CTL y ATL del MISMO día", () => {
    const s = serie(60, 30);
    const f = formaDeHoyDeLaSerie(s);
    expect(f.estado).toBe("ok");
    const ultimo = s.global.at(-1)!;
    expect(anclaDe(f)).toEqual({ fecha: "2026-10-15", ctl: ultimo.ctl, atl: ultimo.atl });
  });

  it("pocos días con carga (un hilo) = DESCONOCIDO, aunque el CTL sea > 0", () => {
    const pocos = formaDeHoyDeLaSerie(serie(60, MIN_DIAS_CON_CARGA_PARA_VEREDICTO - 1));
    expect(pocos).toEqual({ estado: "desconocido", razon: "respaldo_insuficiente" });
    expect(formaDeHoyDeLaSerie(serie(60, MIN_DIAS_CON_CARGA_PARA_VEREDICTO)).estado).toBe("ok");
  });

  it("sin carga ninguna = desconocido (el 0 es el centinela); sin serie = desconocido", () => {
    expect(formaDeHoyDeLaSerie(serie(30, 0))).toEqual({ estado: "desconocido", razon: "cero_centinela" });
    expect(formaDeHoyDeLaSerie({ global: [] })).toEqual({ estado: "desconocido", razon: "sin_dato" });
  });

  it("una lectura fallida (`null`) es ERROR, no desconocido", () => {
    const f = formaDeHoyDeLaSerie(null);
    expect(f.estado).toBe("error");
    expect(anclaDe(f)).toBeNull();
  });

  it("con `pasadoDesde`, lo real de antes del ancla (sin el ancla)", () => {
    const f = formaDeHoyDeLaSerie(serie(60, 30), { pasadoDesde: "2026-10-12" });
    expect(anclaDe(f)!.pasado!.map((p) => p.fecha)).toEqual(["2026-10-12", "2026-10-13", "2026-10-14"]);
  });
});

describe("formaDeHoy — la lectura", () => {
  it("lee el PMC; si la lectura falla devuelve ERROR (y `ctlAnclaDeHoy` sigue dando null)", async () => {
    pmcMock.mockResolvedValue(null);
    expect((await formaDeHoy({ from: () => null }, "a1")).estado).toBe("error");
    expect(await ctlAnclaDeHoy({ from: () => null }, "a1")).toBeNull();
  });

  it("una excepción también es ERROR", async () => {
    falla = "57014 statement timeout";
    expect(await formaDeHoy({ from: () => null }, "a1")).toEqual({ estado: "error", mensaje: "57014 statement timeout" });
  });

  it("con el PMC traído no lee nada (`null` traído = lectura ya fallida)", async () => {
    expect((await formaDeHoy({ from: () => null }, "a1", { pmc: serie(60, 30) })).estado).toBe("ok");
    expect((await formaDeHoy({ from: () => null }, "a1", { pmc: null })).estado).toBe("error");
    expect(pmcMock).not.toHaveBeenCalled();
  });

  it("pocos días de carga: desconocido, y `ctlAnclaDeHoy` = null", async () => {
    pmcMock.mockResolvedValue(serie(60, 2));
    expect((await formaDeHoy({ from: () => null }, "a1")).estado).toBe("desconocido");
    expect(await ctlAnclaDeHoy({ from: () => null }, "a1")).toBeNull();
  });
});
