import { describe, expect, it } from "vitest";

import { stepsToIcuWorkoutText } from "@/lib/publish/icu-workout-text";
import type { Step } from "@/lib/workouts/structure";

const swim = (steps: Step[]) =>
  stepsToIcuWorkoutText({ steps, discipline: "natacion" });
const run = (steps: Step[]) => stepsToIcuWorkoutText({ steps, discipline: "carrera" });
const bike = (steps: Step[]) => stepsToIcuWorkoutText({ steps, discipline: "ciclismo" });

describe("stepsToIcuWorkoutText — natación", () => {
  it("una serie por distancia cruza estructurada, que es lo que el .zwo no puede", () => {
    const text = swim([
      {
        type: "repeat",
        reps: 4,
        children: [
          { type: "interval", target: { zone: "Z4" }, distance_m: 100 },
          { type: "rest", duration_s: 20 },
        ],
      },
    ]);

    expect(text).toBe(["4x", "- 100 mtr 94-105% Pace", "- 20s"].join("\n"));
  });

  it("el descanso va SIN objetivo: con target, el Garmin no para el crono", () => {
    const text = swim([{ type: "rest", target: { zone: "Z1" }, duration_s: 30 }]);
    expect(text).toBe("- 30s");
    expect(text).not.toContain("%");
  });

  it("estilo, material y la salida cada X van como comentario", () => {
    // Su modelo no tiene campos para esto (es una petición abierta en su
    // foro), pero al menos el atleta lo lee.
    const text = swim([
      {
        type: "interval",
        target: { zone: "Z2" },
        distance_m: 50,
        mode: "tecnica",
        equipment: ["palas", "pull_buoy"],
        send_off_s: 90,
      },
    ]);

    expect(text).toContain("- 50 mtr 75-85% Pace");
    expect(text).toContain("// tecnica palas+pull_buoy c/1m30");
  });

  it("aplana las repeticiones anidadas, que su sintaxis no admite", () => {
    // 2x(8x50) → dos bloques 8x seguidos. Es lo que su desarrollador dice
    // que hay que hacer a mano.
    const text = swim([
      {
        type: "repeat",
        reps: 2,
        children: [
          {
            type: "repeat",
            reps: 8,
            children: [{ type: "interval", distance_m: 50, send_off_s: 60 }],
          },
        ],
      },
    ]);

    expect(text!.match(/8x/g)).toHaveLength(2);
    expect(text).not.toContain("2x");
  });
});

describe("stepsToIcuWorkoutText — carrera", () => {
  it("las series por distancia cruzan (las 19 del plan que iban como texto)", () => {
    const text = run([
      {
        type: "repeat",
        reps: 24,
        children: [
          { type: "interval", target: { zone: "Z3" }, distance_m: 800 },
          { type: "rest", target: { zone: "Z1" }, duration_s: 25 },
        ],
      },
    ]);

    expect(text).toBe(["24x", "- 800 mtr 85-94% Pace", "- 25s"].join("\n"));
  });

  it("un continuo por tiempo sale como un paso suelto", () => {
    const text = run([{ type: "interval", target: { zone: "Z2" }, duration_s: 4560 }]);
    expect(text).toBe("- 76m 75-85% Pace");
  });
});

describe("stepsToIcuWorkoutText — ciclismo", () => {
  it("en bici el % es sobre el FTP y no lleva sufijo Pace", () => {
    const text = bike([{ type: "interval", target: { zone: "Z6" }, duration_s: 60 }]);
    expect(text).toBe("- 1m 112-120%");
    expect(text).not.toContain("Pace");
  });
});

describe("stepsToIcuWorkoutText — casos límite", () => {
  it("un paso sin distancia ni duración se descarta (su parser lo rechazaría)", () => {
    expect(swim([{ type: "interval", target: { zone: "Z2" } }])).toBeNull();
  });

  it("una hora exacta va como 1h, no como 60m", () => {
    expect(bike([{ type: "interval", duration_s: 3600 }])).toBe("- 1h");
  });

  it("el mixto minutos+segundos usa su formato documentado", () => {
    // `1m30` es como lo escribe un entrenador y como lo documentan ellos.
    expect(bike([{ type: "interval", duration_s: 90 }])).toBe("- 1m30");
    expect(bike([{ type: "interval", duration_s: 65 }])).toBe("- 1m05");
    // Por debajo del minuto, segundos a secas.
    expect(bike([{ type: "interval", duration_s: 40 }])).toBe("- 40s");
  });

  it("una estructura vacía devuelve null", () => {
    expect(swim([])).toBeNull();
  });
});
