import { describe, expect, it, vi } from "vitest";

import { claveDelPunto, clienteDelDem, DEM } from "./dem";

/** Un `fetch` de mentira que contesta como OpenTopoData: la altitud = la latitud × 10. */
function fetchDeMentira(estado = 200) {
  return vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    void init;
    const locs = new URL(String(url)).searchParams.get("locations")!.split("|");
    const results = locs.map((l) => ({ elevation: Number(l.split(",")[0]) * 10 }));
    return new Response(JSON.stringify({ status: "OK", results }), { status: estado });
  });
}

const puntos = (n: number) => Array.from({ length: n }, (_, i) => ({ lat: 40 + i / 1e4, lon: -3.7 }));
const sinEsperar = { esperar: async () => {} };

describe("el cliente del DEM (OpenTopoData)", () => {
  it("lotes de 100, User-Agent propio sin datos personales, los conjuntos en orden", async () => {
    const f = fetchDeMentira();
    const dem = clienteDelDem({ fetch: f as unknown as typeof fetch, ...sinEsperar });
    const r = await dem.alturas(puntos(250));
    expect(r).toHaveLength(250);
    expect(r[0]).toBeCloseTo(400);
    expect(f).toHaveBeenCalledTimes(3);
    expect(dem.llamadas).toBe(3);
    const [url, init] = f.mock.calls[0]!;
    expect(String(url)).toContain(`${DEM.url}${DEM.conjuntos}?locations=`);
    expect((init!.headers as Record<string, string>)["User-Agent"]).toBe(DEM.userAgent);
    expect(DEM.userAgent).not.toMatch(/@/);
  });

  it("respeta una llamada por segundo", async () => {
    const esperas: number[] = [];
    const t = 10_000;
    const dem = clienteDelDem({ fetch: fetchDeMentira() as unknown as typeof fetch, esperar: async (ms) => void esperas.push(ms), ahora: () => t });
    await dem.alturas(puntos(300));
    expect(esperas.every((ms) => ms > 0 && ms <= DEM.pausaMs)).toBe(true);
    expect(esperas).toHaveLength(2);
  });

  it("la caché evita repetir (y la usa quien llama: el script la guarda en disco)", async () => {
    const f = fetchDeMentira();
    const cache = new Map<string, number | null>([[claveDelPunto({ lat: 40, lon: -3.7 }), 123]]);
    const dem = clienteDelDem({ fetch: f as unknown as typeof fetch, cache, ...sinEsperar });
    expect(await dem.alturas([{ lat: 40, lon: -3.7 }])).toEqual([123]);
    expect(f).not.toHaveBeenCalled();
    await dem.alturas(puntos(3));
    await dem.alturas(puntos(3));
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("al primer 429 se para; y no pasa del tope de llamadas", async () => {
    await expect(clienteDelDem({ fetch: fetchDeMentira(429) as unknown as typeof fetch, ...sinEsperar }).alturas(puntos(2))).rejects.toThrow(/429/);
    const dem = clienteDelDem({ fetch: fetchDeMentira() as unknown as typeof fetch, tope: 1, ...sinEsperar });
    await expect(dem.alturas(puntos(150))).rejects.toThrow(/tope de 1/);
  });

  it("sin dato (el mar) es null", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ status: "OK", results: [{ elevation: null }] })));
    expect(await clienteDelDem({ fetch: f as unknown as typeof fetch, ...sinEsperar }).alturas(puntos(1))).toEqual([null]);
  });
});
