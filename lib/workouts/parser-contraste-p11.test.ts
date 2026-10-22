/**
 * Su contraste P11 (17-oct): `1Z4-1Z1` pegado y la `X` de su contraste, que
 * el lector dejaba a medias y la verificación de «Pide un entreno» tumbaba
 * (revisión `swim-pro-revision-2026-10-17.md`, §2.4).
 */
import { describe, expect, it } from "vitest";

import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { summarizeWorkload } from "@/lib/workouts/progression";

describe("natación: su contraste dentro de la serie (P11)", () => {
  it("`8x100 1Z4-1Z1` es la alternancia de una en una: 4 vueltas de 100Z4 + 100Z1", () => {
    const r = parseWorkoutDescription("8x100 1Z4-1Z1", "natacion");
    expect(r.status).toBe("parsed");
    expect(r.structure!.steps).toEqual([
      {
        type: "repeat",
        reps: 4,
        children: [
          { type: "interval", distance_m: 100, target: { zone: "Z4" } },
          { type: "interval", distance_m: 100, target: { zone: "Z1" } },
        ],
      },
    ]);
  });

  it("con descanso de cabecera (`8x25/10\" 1Z4-1Z1`, su corpus 28-dic-2024): mide 200 m", () => {
    const r = parseWorkoutDescription("8x25/10\" 1Z4-1Z1", "natacion");
    expect(r.status).toBe("parsed");
    expect(summarizeWorkload(r.structure!).total_distance_m).toBe(200);
  });

  it("`12x50 (25X-25Z1)`: la X son ESTILOS (no una zona) y la serie se lee entera", () => {
    const r = parseWorkoutDescription("12x50 (25X-25Z1)", "natacion");
    expect(r.status).toBe("parsed");
    const hijos = r.structure!.steps[0]!.children!;
    expect(hijos[0]).toEqual({ type: "interval", distance_m: 25, stroke: "estilos" });
    expect(hijos[1]!.target?.zone).toBe("Z1");
    expect(parseWorkoutDescription("4x100/10\" 1-X 1-Z1", "natacion").status).toBe("parsed");
  });

  it("lo que NO es su contraste pegado sigue igual", () => {
    // Metros, no cuentas: el desglose de siempre.
    const metros = parseWorkoutDescription("12x50 (25Z6-25Z1)", "natacion");
    expect(metros.status).toBe("parsed");
    expect(metros.structure!.steps[0]!.reps).toBe(12);
    // Zona contra estilo: DICTADA el 22-oct-2026 (patrón en bucle, ver
    // `parser-dictado-22oct.test.ts`): ya se lee, 3 en Z1 y 1 a estilos.
    expect(parseWorkoutDescription("8x100/10\" 3Z1-1EST", "natacion").status).toBe("parsed");
    // Con una zona común delante no se adivina cuál manda: el 1Z5 no sale como Z4.
    const comun = parseWorkoutDescription("4x200 Z4 /50\" 1Z4-1Z5", "natacion");
    expect(JSON.stringify(comun.structure)).not.toMatch(/"reps":2/);
    // La x de las repeticiones y el `2X` de una cabecera no son la X del contraste.
    const cab = parseWorkoutDescription("2X 6x25/10\" PN tabla", "natacion");
    expect(cab.status).toBe("parsed");
    expect(JSON.stringify(cab.structure)).not.toMatch(/"stroke":"estilos"/);
  });
});
