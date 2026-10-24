// ESPEJO de entrenos-atleta/lib/carga/lectura-de-picos.test.ts — idéntico. Un arreglo aquí debe llevarse allí (y al revés).
import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

describe("leerAgregadosDeTrainingPeaks — los trozos de cien ids", () => {
  /** Un cliente que contesta cada trozo con sus filas y mide cuántos van a la vez. */
  function clienteQueCuenta(sinRitmo = false) {
    let enVuelo = 0;
    const s = { maxEnVuelo: 0, consultas: [] as string[] };
    const cliente = {
      from: () => ({
        select: (columnas: string) => ({
          in: (_c: string, ids: string[]) => {
            s.consultas.push(columnas);
            enVuelo++;
            s.maxEnVuelo = Math.max(s.maxEnVuelo, enVuelo);
            return new Promise((res) =>
              setTimeout(() => {
                enVuelo--;
                if (sinRitmo && columnas.includes("ritmo")) res({ data: null, error: { code: "42703", message: "no ritmo" } });
                else res({ data: ids.map((id) => ({ actividad_id: id, mmp: { "1200": 200 } })), error: null });
              }, 5),
            );
          },
        }),
      }),
    };
    return { cliente: cliente as unknown as SupabaseClient, s };
  }
  const ids = Array.from({ length: 250 }, (_, i) => `tp-${i}`);

  it("lee los tres trozos A LA VEZ y no pierde ninguna sesión", async () => {
    const { leerAgregadosDeTrainingPeaks } = await import("./lectura-de-picos");
    const { cliente, s } = clienteQueCuenta();
    const r = await leerAgregadosDeTrainingPeaks(cliente, ids);
    if (!r.ok) throw new Error("debía leer");
    expect(s.consultas).toHaveLength(3);
    expect(s.maxEnVuelo).toBe(3);
    expect(r.mmp.size).toBe(250);
  });

  it("sin la columna `ritmo`, repite todo sin ella (y no pierde la MMP)", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { leerAgregadosDeTrainingPeaks } = await import("./lectura-de-picos");
    const { cliente, s } = clienteQueCuenta(true);
    const r = await leerAgregadosDeTrainingPeaks(cliente, ids);
    if (!r.ok) throw new Error("debía leer");
    expect(s.consultas.filter((c) => !c.includes("ritmo"))).toHaveLength(3);
    expect(r.mmp.size).toBe(250);
    expect(r.ritmo.size).toBe(0);
  });
});
