/**
 * Dos líneas de natación que el lector no entendía entero (26-oct-2026,
 * `entrenos-atleta/docs/PENDIENTES.md`). El porqué está en
 * `splitSwimAlternationRegions` (`parser.ts`) y en `SWIM_PALABRAS`
 * (`vocabulario-natacion.ts`).
 */
import { describe, expect, it } from "vitest";

import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { summarizeWorkload } from "@/lib/workouts/progression";

const nado = (t: string) => parseWorkoutDescription(t, "natacion");
const metros = (t: string) => summarizeWorkload(nado(t).structure!).total_distance_m;

describe("1 · un multiplicador desnudo delante de una alternancia es la serie entera N veces", () => {
  const t = '2X 8x75/15" 1-Z1 1-M/BZ/ESP';

  it("`2X 8x75/15\" 1-Z1 1-M/BZ/ESP` = 2 × (4 × [75 Z1 + 25 M + 25 BZ + 25 ESP])", () => {
    const r = nado(t);
    expect(r.status).toBe("parsed");
    expect(r.executionNotes ?? "").toBe("");
    const fuera = r.structure!.steps[0]!;
    expect(fuera).toMatchObject({ type: "repeat", reps: 2 });
    const dentro = fuera.children![0]!;
    expect(dentro).toMatchObject({ type: "repeat", reps: 4 });
    expect(dentro.children![0]).toMatchObject({ distance_m: 75, target: { zone: "Z1" } });
    expect(dentro.children!.filter((s) => s.stroke).map((s) => s.stroke)).toEqual(["mariposa", "braza", "espalda"]);
    expect(metros(t)).toBe(1200);
  });

  it("en minúscula también, y sin el multiplicador sigue siendo la mitad", () => {
    expect(metros('2x 8x75/15" 1-Z1 1-M/BZ/ESP')).toBe(1200);
    expect(metros('8x75/15" 1-Z1 1-M/BZ/ESP')).toBe(600);
  });

  it("lo que no tiene alternancia sigue su camino de siempre", () => {
    const r = nado('2x 8x75/15" Z1');
    expect(r.status).toBe("parsed");
    expect(r.structure!.steps[0]).toMatchObject({ type: "repeat", reps: 2 });
    expect(metros('2x 8x75/15" Z1')).toBe(1200);
  });
});

describe("2 · «patada» es patada, escrita entera", () => {
  it("`4x50/15\" 25 patada 25 nado` = 4 × [25 patada + 25 nado + 15\"], leída entera", () => {
    const t = '4x50/15" 25 patada 25 nado';
    const r = nado(t);
    expect(r.status).toBe("parsed");
    const rep = r.structure!.steps[0]!;
    expect(rep).toMatchObject({ type: "repeat", reps: 4 });
    expect(rep.children![0]).toMatchObject({ type: "interval", distance_m: 25, mode: "patada" });
    expect(rep.children![1]).toMatchObject({ type: "interval", distance_m: 25 });
    expect(rep.children![1]!.mode).not.toBe("patada");
    expect(rep.children![2]).toEqual({ type: "rest", duration_s: 15 });
    expect(metros(t)).toBe(200);
  });

  it("igual que sus siglas: `25 PIES 25 NADO` y `25 PATADAS 25 Z2`", () => {
    for (const t of ['4x50/15" 25 PIES 25 NADO', '4x50/15" 25 PATADAS 25 Z2']) {
      const r = nado(t);
      expect(r.status).toBe("parsed");
      expect(r.structure!.steps[0]!.children![0]).toMatchObject({ distance_m: 25, mode: "patada" });
    }
  });
});
