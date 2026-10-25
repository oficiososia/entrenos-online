/**
 * «Si pone 1:40 tiene que salir de lo escrito» (25-oct-2026): lo que el lector
 * TIRABA de un texto de bici o carrera de TrainingPeaks y sí estaba escrito.
 * Dos formas, con SUS literales (corpus_sesiones), y la duración que suman
 * contra la que él planificó en TP:
 *
 *   1 · tramos separados por GUION dentro del grupo: `5x(2'Z4-2'suave)`,
 *       `6x(20"Z6-1'Z1)` (`tryParseTimedDashGroup`, parser.ts);
 *   2 · la palabra de soltar PEGADA al tiempo: `/1'suave`, `/1'40suave"`
 *       (`despegarPalabraDeSoltar`).
 *
 * Y lo que NO se toca: lo que falta y no está escrito (`4x22' faciles.` con
 * 1:40 planificado suma 1h28: los 12′ no están en el texto) y la natación.
 */
import { describe, expect, it } from "vitest";

import { despegarPalabraDeSoltar, parseWorkoutDescription } from "@/lib/workouts/parser";
import { summarizeWorkload } from "@/lib/workouts/progression";

const minutos = (t: string, d: "ciclismo" | "carrera") => {
  const r = parseWorkoutDescription(t, d);
  return summarizeWorkload(r.structure!).total_duration_s / 60;
};

describe("1 · tramos por guion dentro del grupo", () => {
  it("`10'Z1 2x(5'Z2-2'suave) 5'Z1 5x(2'Z4-2'suave) 5'Z1 2x(5'Z2-2'suave) 5'Z1` = 73′ (los 73 de TP)", () => {
    const t = "10'Z1 2x(5'Z2-2'suave) 5'Z1 5x(2'Z4-2'suave) 5'Z1 2x(5'Z2-2'suave) 5'Z1";
    const r = parseWorkoutDescription(t, "ciclismo");
    expect(r.status).toBe("parsed");
    expect(r.structure!.steps[1]).toEqual({
      type: "repeat",
      reps: 2,
      children: [
        { type: "interval", duration_s: 300, target: { zone: "Z2" } },
        { type: "rest", duration_s: 120, note: "suave" },
      ],
    });
    expect(minutos(t, "ciclismo")).toBe(73);
  });

  it("`8x(3'Z4/1'facil) 6x(20\"Z6-1'Z1)`: el 6x(…) ya no va a notas (32′ → 40′)", () => {
    const t = "8x(3'Z4/1'facil) 6x(20\"Z6-1'Z1)";
    const r = parseWorkoutDescription(t, "carrera");
    expect(r.status).toBe("parsed");
    expect(r.structure!.steps[1]).toEqual({
      type: "repeat",
      reps: 6,
      children: [
        { type: "interval", duration_s: 20, target: { zone: "Z6" } },
        { type: "rest", duration_s: 60, target: { zone: "Z1" } },
      ],
    });
    expect(minutos(t, "carrera")).toBe(40);
  });

  it("`20'Z1 4x(2'Z4-1'Z1-2x30\"Z5/30\"Z1-2'Z1) 10'Z1` = 58′ (los 58 de TP), con la serie anidada", () => {
    const t = "20'Z1 4x(2'Z4-1'Z1-2x30\"Z5/30\"Z1-2'Z1) 10'Z1";
    expect(parseWorkoutDescription(t, "carrera").status).toBe("parsed");
    expect(minutos(t, "carrera")).toBe(58);
  });

  it("`4x(30\"Z6-1'30 Z1)`: el tramo con minutos y segundos", () => {
    const r = parseWorkoutDescription("4x(30\"Z6-1'30 Z1)", "carrera");
    expect(r.status).toBe("parsed");
    expect(r.structure!.steps[0]!.children).toEqual([
      { type: "interval", duration_s: 30, target: { zone: "Z6" } },
      { type: "rest", duration_s: 90, target: { zone: "Z1" } },
    ]);
  });

  it("candados: un tramo sin zona ni palabra (`2'`), la rampa `Z3-Z5` y la natación no entran", () => {
    expect(parseWorkoutDescription("4x(2'Z4-2')", "carrera").status).not.toBe("parsed");
    const rampa = parseWorkoutDescription("3x(6'PROG Z3-Z5/2'Z1)", "ciclismo");
    expect(JSON.stringify(rampa.structure)).toContain("ramp");
    // En el agua el guion es su desglose: este camino no lo lee.
    const nado = parseWorkoutDescription("4x(2'Z4-2'Z1)", "natacion");
    expect(nado.status).not.toBe("parsed");
  });
});

describe("2 · la palabra de soltar pegada al tiempo", () => {
  it("se despega sin cambiar nada más", () => {
    expect(despegarPalabraDeSoltar("15'Z1 8x3'Z5/1'suave 8'Z1")).toBe("15'Z1 8x3'Z5/1' suave 8'Z1");
    expect(despegarPalabraDeSoltar("6x20\"Z7/1'40suave\" 3x3'Z4/2'Z1")).toBe("6x20\"Z7/1'40\" suave 3x3'Z4/2'Z1");
    expect(despegarPalabraDeSoltar("4x4'Z5/1'30suave 8'Z1")).toBe("4x4'Z5/1'30\" suave 8'Z1");
    expect(despegarPalabraDeSoltar("4x2'Z4/2'suaves")).toBe("4x2'Z4/2' suaves");
    expect(despegarPalabraDeSoltar("10' suaves 4x40\" progresivos")).toBe("10' suaves 4x40\" progresivos");
    // Una palabra que solo EMPIEZA igual no se toca.
    expect(despegarPalabraDeSoltar("5'suavemente")).toBe("5'suavemente");
  });

  it("`15'Z1 8x3'Z5/1'suave 8'Z1` = 55′ (antes 23′: la serie iba a notas)", () => {
    const t = "15'Z1 8x3'Z5/1'suave 8'Z1";
    expect(parseWorkoutDescription(t, "carrera").status).toBe("parsed");
    expect(minutos(t, "carrera")).toBe(55);
  });

  it("`20' Z1 10' Z1 6x20\"Z7/1'40suave\" 3x3'Z4/2'Z1` = 57′ (los 57 de TP)", () => {
    const t = "20' Z1 10' Z1 6x20\"Z7/1'40suave\" 3x3'Z4/2'Z1";
    expect(parseWorkoutDescription(t, "ciclismo").status).toBe("parsed");
    expect(minutos(t, "ciclismo")).toBe(57);
  });

  it("la lectura es la MISMA que la del texto con espacio", () => {
    const pegado = parseWorkoutDescription("8x3'Z5/1'suave", "carrera");
    const conEspacio = parseWorkoutDescription("8x3'Z5/1' suave", "carrera");
    expect(pegado).toEqual(conEspacio);
  });
});

describe("lo que NO está escrito no se inventa", () => {
  it("`4x22' faciles.` (1:40 en TP) suma 1h28: los 12′ que faltan no están en el texto", () => {
    const r = parseWorkoutDescription("4x22' faciles.", "ciclismo");
    expect(r.status).toBe("parsed");
    expect(minutos("4x22' faciles.", "ciclismo")).toBe(88);
  });
});
