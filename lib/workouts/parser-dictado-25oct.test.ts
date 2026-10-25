/**
 * Las respuestas del entrenador del 25-oct-2026 a las dos dudas de lectura de
 * natación que dejó abiertas el 24-oct, con SUS literales (su TrainingPeaks).
 * El porqué está en `parseSwimBreakdown` y `descansoDesnudoDeNado` (`parser.ts`).
 */
import { describe, expect, it } from "vitest";

import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { summarizeWorkload } from "@/lib/workouts/progression";
import type { Step } from "@/lib/workouts/structure";

const nado = (t: string) => parseWorkoutDescription(t, "natacion");
const metros = (t: string) => summarizeWorkload(nado(t).structure!).total_distance_m;

describe("1 · el desglose que cabe un número EXACTO de veces se repite dentro de la repetición", () => {
  it("`4x200/15\" br tubo pa (25 rem - 25 prog)` = 4 × ((25 rem + 25 prog) ×4 + 15\")", () => {
    const r = nado('4x200/15" br tubo pa (25 rem - 25 prog)');
    expect(r.status).toBe("parsed");
    const rep = r.structure!.steps[0]!;
    expect(rep.reps).toBe(4);
    const hijos = rep.children!;
    expect(hijos).toHaveLength(9);
    for (let i = 0; i < 8; i += 2) {
      expect(hijos[i]).toMatchObject({ type: "interval", distance_m: 25, note: "rem", mode: "brazada" });
      expect(hijos[i + 1]).toMatchObject({ type: "interval", distance_m: 25, target: { modifier: "PROG" } });
    }
    expect(hijos[8]).toEqual({ type: "rest", duration_s: 15 });
    expect(metros('4x200/15" br tubo pa (25 rem - 25 prog)')).toBe(800);
  });

  it("`3x300/20\" 1º 25 PMD - 75 Z1 2º 25 PN ESP- 25Z1 AL 3º 5CL Z1- 5 CL PROG`: el 1º es (25 PMD + 75 Z1) ×3", () => {
    const t = '3x300/20" 1º 25 PMD - 75 Z1 2º 25 PN ESP- 25Z1 AL 3º 5CL Z1- 5 CL PROG';
    const r = nado(t);
    expect(r.status).toBe("parsed");
    const primera = r.structure!.steps.slice(0, 7) as Step[];
    expect(primera.filter((s) => s.note === "PMD" && s.distance_m === 25)).toHaveLength(3);
    expect(primera.filter((s) => s.target?.zone === "Z1" && s.distance_m === 75)).toHaveLength(3);
    expect(primera[6]).toEqual({ type: "rest", duration_s: 20 });
    expect(metros(t)).toBe(900);
  });

  it("`4x600 1º-25Z2-75Z1 2º-50 Z2 - 50Z1 3º-100 Z2 - 100Z1 4º- …`: ×6, ×6, ×3 y el 4º exacto", () => {
    const t = "4x600 1º-25Z2-75Z1 2º-50 Z2 - 50Z1 3º-100 Z2 - 100Z1 4º- 200Z1-200Z2 - 200Z1";
    const r = nado(t);
    expect(r.status).toBe("parsed");
    const hojas = r.structure!.steps as Step[];
    expect(hojas.filter((s) => s.distance_m === 25 && s.target?.zone === "Z2")).toHaveLength(6);
    expect(hojas.filter((s) => s.distance_m === 50 && s.target?.zone === "Z2")).toHaveLength(6);
    expect(hojas.filter((s) => s.distance_m === 100 && s.target?.zone === "Z2")).toHaveLength(3);
    expect(metros(t)).toBe(2400);
  });

  it("la mitad sigue igual: `8x100/10\" br pa tubo (25 REM-25Z1)` = (25 REM + 25 Z1) ×2", () => {
    const hijos = nado('8x100/10" br pa tubo (25 REM-25Z1)').structure!.steps[0]!.children!;
    expect(hijos.filter((s) => s.type === "interval")).toHaveLength(4);
  });

  it("sin todos sus números leídos no se repite nada (`8x50 /1 50tec - 50 Prog`)", () => {
    expect(nado("8x50 /1 50tec - 50 Prog").status).toBe("unparsed");
  });

  it("lo que no cabe exacto sigue llevando el RESTO en Z1 (`1- 25 SUB/50Z1` en un 100)", () => {
    expect(metros('6x100/10" AL pa 1- M/ESP/BZ/CR 1- 25 SUB/50Z1')).toBe(600);
  });
});

describe("2 · `/N` sin comillas tras una distancia de nado = N segundos", () => {
  it("`8x50/5` = 8 × (50 + 5\"), no 5 metros de descanso", () => {
    const hijos = nado("8x50/5").structure!.steps[0]!.children!;
    expect(hijos).toEqual([
      { type: "interval", distance_m: 50 },
      { type: "rest", duration_s: 5 },
    ]);
    expect(metros("8x50/5")).toBe(400);
  });

  it("`4x100/1` = 1 segundo; y el `/10` del 24-oct sigue igual", () => {
    expect(nado("4x100/1").structure!.steps[0]!.children![1]).toEqual({ type: "rest", duration_s: 1 });
    expect(nado("2x200/10 MAT CRUZ").structure!.steps[0]!.children![1]).toEqual({ type: "rest", duration_s: 10 });
  });

  it("hasta 90 segundos; tres cifras (`/102`, `/100`) no son segundos", () => {
    expect(nado("4x100/90").structure!.steps[0]!.children![1]).toEqual({ type: "rest", duration_s: 90 });
    expect(nado("8x25/102").structure!.steps[0]!.children![1]!.duration_s).toBeUndefined();
  });

  it("con zona detrás es un tramo o una recuperación en metros, como siempre (`12x75/25 Z1`, `25 SUB/50Z1`)", () => {
    expect(nado("12x75/25 Z1").structure!.steps[0]!.children![1]).toMatchObject({ type: "rest", distance_m: 25 });
  });

  it("la cifra de una sigla no es una distancia: `RESP C3/5` no lleva descanso", () => {
    const r = nado("400. 50 RECP C3/5 - 50Z1");
    const todos = JSON.stringify(r.structure);
    expect(todos).not.toContain('"duration_s":5');
  });

  it("en carrera `/200` sigue siendo metros", () => {
    const r = parseWorkoutDescription("4x400/200", "carrera");
    expect(r.structure!.steps[0]!.children![1]).toMatchObject({ type: "rest", distance_m: 200 });
  });
});
