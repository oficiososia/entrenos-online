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

/* -------------------------------------------------------------------------- */
/* El contexto que se perdía (2026-08-17)                                      */
/* -------------------------------------------------------------------------- */

describe("stepsToIcuWorkoutText — el contexto del entrenador llega al reloj", () => {
  it("el modificador de la zona ya no se tira: la CUESTA viaja", () => {
    // Medido con su `10x1’ cuesta 5-7% PZ6 r’=1’ PZ2`: TrainingPeaks sí
    // imprimía la cuesta y esta vía no, así que el atleta recibía diez minutos
    // sueltos en Z6 sin saber que eran cuesta arriba.
    const text = bike([
      {
        type: "repeat",
        reps: 10,
        children: [
          {
            type: "interval",
            duration_s: 60,
            target: { zone: "Z6", metric: "power", modifier: "cuesta 5-7%" },
          },
          { type: "rest", duration_s: 60, target: { zone: "Z2", metric: "power" } },
        ],
      },
    ]);
    expect(text).toContain("cuesta 5-7%");
    // Y el descanso sigue SIN objetivo (si no, el Garmin no para el crono).
    expect(text).toBe(
      ["10x", "- 1m 112-120% // cuesta 5-7%", "- 1m"].join("\n"),
    );
  });

  it("el contexto del entreno ENTERO se pega al primer paso", () => {
    const text = stepsToIcuWorkoutText({
      steps: [
        {
          type: "repeat",
          reps: 6,
          children: [
            { type: "interval", duration_s: 480, target: { zone: "Z4", metric: "power" } },
          ],
        },
      ],
      discipline: "ciclismo",
      contexto: "subiendo puerto",
    });
    expect(text).toBe(["6x", "- 8m 94-105% // subiendo puerto"].join("\n"));
  });

  it("si el primer paso ya tenía comentario, el contexto se antepone sin pisarlo", () => {
    const text = stepsToIcuWorkoutText({
      steps: [{ type: "interval", distance_m: 100, target: { zone: "Z3" }, equipment: ["palas"] }],
      discipline: "natacion",
      contexto: "piscina de 25",
    });
    expect(text).toBe("- 100 mtr 85-94% Pace // piscina de 25 palas");
  });

  it("no repite un contexto que ya estaba escrito en el paso", () => {
    const text = stepsToIcuWorkoutText({
      steps: [{ type: "interval", duration_s: 600, note: "subiendo puerto" }],
      discipline: "ciclismo",
      contexto: "subiendo puerto",
    });
    expect(text).toBe("- 10m // subiendo puerto");
  });

  it("sin contexto, el texto sale EXACTAMENTE igual que antes", () => {
    const steps: Step[] = [{ type: "interval", duration_s: 600, target: { zone: "Z2" } }];
    expect(stepsToIcuWorkoutText({ steps, discipline: "ciclismo", contexto: null })).toBe(
      bike(steps),
    );
    expect(stepsToIcuWorkoutText({ steps, discipline: "ciclismo", contexto: "  " })).toBe(
      bike(steps),
    );
  });
});
