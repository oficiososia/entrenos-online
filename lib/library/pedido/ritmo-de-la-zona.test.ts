/**
 * `ritmoDeLaZonaN10` (`buscar-queries.ts`): el ritmo de la zona en N10 para el
 * piso de descanso de las salidas en el agua. Con un cliente falso: ninguna
 * consulta real.
 */
import { describe, expect, it } from "vitest";

import { ritmoDeLaZonaN10 } from "@/lib/library/pedido/buscar-queries";
import { zonePaceSecondsPer100 } from "@/lib/ai/swim/session-validity";

type Fila = Record<string, unknown> | null;

function cliente(filas: { level_thresholds: Fila; zone_definitions: Fila }, error = false) {
  const consulta = (tabla: keyof typeof filas) => {
    const q = {
      select: () => q,
      eq: () => q,
      maybeSingle: async () => (error ? { data: null, error: { message: "x" } } : { data: filas[tabla], error: null }),
    };
    return q;
  };
  return { from: (t: keyof typeof filas) => consulta(t) } as never;
}

describe("ritmoDeLaZonaN10", () => {
  it("su N10 de natación (umbral 65 s/100 m, Z6 = 1,12-1,20): el punto medio de la banda", async () => {
    // PostgREST devuelve los numeric como texto: se convierten.
    const r = await ritmoDeLaZonaN10(cliente({ level_thresholds: { z4_pace_seconds: 65 }, zone_definitions: { pct_low: "1.120", pct_high: "1.200" } }), 1, 10, "Z6");
    expect(r).toBeCloseTo(zonePaceSecondsPer100({ thresholdPaceSeconds: 65, pctLow: 1.12, pctHigh: 1.2 })!, 6);
    expect(r!).toBeGreaterThan(50);
    expect(r!).toBeLessThan(60);
  });

  it("sin nivel, sin fila o con la consulta fallida: null («no lo sé»), nunca un ritmo inventado", async () => {
    const ok = { level_thresholds: { z4_pace_seconds: 65 }, zone_definitions: { pct_low: 1.12, pct_high: 1.2 } };
    expect(await ritmoDeLaZonaN10(cliente(ok), 1, null, "Z6")).toBeNull();
    expect(await ritmoDeLaZonaN10(cliente({ ...ok, zone_definitions: null }), 1, 10, "Z6")).toBeNull();
    expect(await ritmoDeLaZonaN10(cliente(ok, true), 1, 10, "Z6")).toBeNull();
  });
});
