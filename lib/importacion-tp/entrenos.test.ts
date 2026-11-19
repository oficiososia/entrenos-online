import { describe, expect, it, vi } from "vitest";

import { BYTES_DE_TRAZAS_POR_LLAMADA, CUENTA_DE_ENTRENOS_VACIA, guardarEntrenosEnOrden, pesoDeLaTraza, trocearEntrenos, trocearPorBytes, type EntrenoConTraza, type TrabajoDeEntrenos } from "./entrenos";
import type { EntrenoAEnviar } from "./pasada-entrenos";

const e = (dia: string): EntrenoAEnviar => ({ dia, deporte: "Ride", duracionS: 3600, mmp: { "5": 400 } });

describe("trocearEntrenos — por días ENTEROS", () => {
  it("nunca parte un día entre dos llamadas (el casado es por día), y va en orden de día", () => {
    const llamadas = trocearEntrenos([e("2026-05-03"), e("2026-05-01"), e("2026-05-02"), e("2026-05-02"), e("2026-05-01")], 3);
    expect(llamadas.map((l) => l.map((x) => x.dia))).toEqual([["2026-05-01", "2026-05-01"], ["2026-05-02", "2026-05-02", "2026-05-03"]]);
  });

  it("un día con más ficheros que el tope va entero en su llamada; sin ficheros, ninguna llamada", () => {
    expect(trocearEntrenos([e("2026-05-01"), e("2026-05-01"), e("2026-05-01")], 2).map((l) => l.length)).toEqual([3]);
    expect(trocearEntrenos([])).toEqual([]);
  });
});

describe("guardarEntrenosEnOrden — atleta a atleta, para si falla y sigue donde se quedó", () => {
  const trabajos: TrabajoDeEntrenos[] = [
    { atletaId: "a1", nombre: "Ana Muestra", llamadas: [[e("2026-05-01")], [e("2026-05-02")]] },
    { atletaId: "a2", nombre: "Bea Soto", llamadas: [[e("2026-05-01")]] },
  ];
  const bien = { ok: true as const, ...CUENTA_DE_ENTRENOS_VACIA, casan: 1, guardadas: 1 };

  it("suma por atleta y marca completo al llegar su última llamada", async () => {
    const guardar = vi.fn(async () => bien);
    const r = await guardarEntrenosEnOrden("imp", trabajos, guardar);
    expect(guardar).toHaveBeenCalledTimes(3);
    expect(r.parada).toBeNull();
    expect(r.porAtleta.map((a) => [a.nombre, a.guardadas, a.completo])).toEqual([
      ["Ana Muestra", 2, true],
      ["Bea Soto", 1, true],
    ]);
  });

  it("si una llamada falla PARA y dice cuál; reanudar sigue desde ahí sin contar dos veces", async () => {
    const guardar = vi
      .fn()
      .mockResolvedValueOnce(bien)
      .mockResolvedValueOnce({ ok: false, error: "statement timeout", ...CUENTA_DE_ENTRENOS_VACIA, guardadas: 1 })
      .mockResolvedValue(bien);
    const parada = await guardarEntrenosEnOrden("imp", trabajos, guardar);
    expect(parada.parada).toMatchObject({ atleta: 0, llamada: 1, mensaje: "Se paró con Ana Muestra (trozo 2 de 2): statement timeout" });
    // Lo del trozo que falló no se suma (al reintentar contará como «ya estaba»).
    expect(parada.porAtleta[0]).toMatchObject({ guardadas: 1, completo: false });

    const sigue = await guardarEntrenosEnOrden("imp", trabajos, guardar, {
      reanudar: { porAtleta: parada.porAtleta, atleta: 0, llamada: 1 },
    });
    expect(guardar).toHaveBeenCalledTimes(4);
    expect(sigue.parada).toBeNull();
    expect(sigue.porAtleta.map((a) => [a.guardadas, a.completo])).toEqual([
      [2, true],
      [1, true],
    ]);
  });

  it("si la red se cae, también para (no se da por guardado)", async () => {
    const r = await guardarEntrenosEnOrden("imp", trabajos, vi.fn().mockRejectedValue(new Error("Failed to fetch")));
    expect(r.parada?.error).toMatch(/No he podido contactar con el servidor \(Failed to fetch\)/);
  });
});

describe("trocearPorBytes — los recorridos, por lo que pesan y por días ENTEROS", () => {
  const conTraza = (dia: string, caracteres: number): EntrenoConTraza => ({
    dia,
    deporte: "Ride",
    duracionS: 3600,
    inicioMs: Date.parse(`${dia}T07:00:00Z`),
    traza: caracteres > 0 ? { version: 1, polilinea: "x".repeat(caracteres), canales: {}, min_lat: 40, min_lon: -4, max_lat: 41, max_lon: -3 } : null,
  });

  it("ninguna llamada pasa del tope (una server action admite 1 MB) y un día nunca se parte", () => {
    // 60 días con dos salidas de ~46 KB (las más grandes medidas) y un fichero sin traza.
    const entrenos = Array.from({ length: 60 }, (_, i) => `2026-03-${String((i % 28) + 1).padStart(2, "0")}`).flatMap((dia, i) => {
      const d = i < 28 ? dia : dia.replace("-03-", i < 56 ? "-04-" : "-05-");
      return [conTraza(d, 46_000), conTraza(d, 46_000), conTraza(d, 0)];
    });
    const llamadas = trocearPorBytes(entrenos, pesoDeLaTraza);
    expect(llamadas.flat()).toHaveLength(entrenos.length);
    for (const l of llamadas) expect(JSON.stringify(l).length).toBeLessThan(BYTES_DE_TRAZAS_POR_LLAMADA * 1.1);
    expect(llamadas.length).toBeGreaterThan(10);
    // Cada día, entero en UNA llamada.
    const dondeVa = new Map<string, number>();
    llamadas.forEach((l, n) => {
      for (const e of l) {
        expect(dondeVa.get(e.dia) ?? n).toBe(n);
        dondeVa.set(e.dia, n);
      }
    });
  });

  it("un día que por sí solo pasa del tope va solo; sin ficheros, ninguna llamada", () => {
    const llamadas = trocearPorBytes([conTraza("2026-03-01", 300_000), conTraza("2026-03-01", 300_000), conTraza("2026-03-02", 1_000)], pesoDeLaTraza);
    expect(llamadas.map((l) => l.map((e) => e.dia))).toEqual([["2026-03-01", "2026-03-01"], ["2026-03-02"]]);
    expect(trocearPorBytes([], pesoDeLaTraza)).toEqual([]);
  });
});
