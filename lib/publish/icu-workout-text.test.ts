import { describe, expect, it } from "vitest";

import { stepsToIcuWorkoutText } from "@/lib/publish/icu-workout-text";
import {
  SWIM_EQUIPMENT,
  SWIM_MODES,
  SWIM_STROKES,
  type Step,
} from "@/lib/workouts/structure";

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

    expect(text).toBe(
      ["4x", "- 100 mtr 98-102% Pace", "- 20s intensity=rest"].join("\n"),
    );
  });

  it("el descanso lleva SU palabra y su zona: es lo que para el crono del reloj", () => {
    // Esta prueba afirmaba lo contrario hasta el 2026-08-29 («va sin objetivo o
    // el Garmin no para el crono»). La premisa era falsa en las dos mitades:
    //  · sin `intensity=rest` el reloj lo cuenta como serie y sigue midiendo
    //    (forum.intervals.icu/t/71582);
    //  · y SIN objetivo el paso se cae entero del export al reloj — lo dice su
    //    desarrollador: «Add a pace target: `- 2m Z1 Pace intensity=rest`.
    //    Then it works.» (t/120529).
    const text = swim([{ type: "rest", target: { zone: "Z1" }, duration_s: 30 }]);
    expect(text).toBe("- 30s 60-82% Pace intensity=rest");
  });

  it("un descanso sin zona no se la inventa, pero sigue marcado como descanso", () => {
    expect(swim([{ type: "rest", duration_s: 20 }])).toBe("- 20s intensity=rest");
  });

  it("el descanso EN METROS de su notación (`r=100Z1`) cruza como descanso, no como serie", () => {
    // Su `r=100Z1` es 100 metros suaves, no un tiempo. El formato admite la
    // distancia y admite la marca; lo que NO está verificado en vivo es que su
    // exportador a Garmin respete un descanso por distancia (nadie lo ha
    // probado en su foro).
    expect(swim([{ type: "rest", target: { zone: "Z1" }, distance_m: 100 }])).toBe(
      "- 100 mtr 60-82% Pace intensity=rest",
    );
  });

  it("el material y el estilo van DELANTE, que es donde el reloj los enseña", () => {
    // «Any text before the first duration becomes the cue text» (su guía, §7).
    // Detrás, en el `//`, no se convierten en nada: es texto tolerado.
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

    expect(text).toBe("- tecnica palas+pull_buoy 50 mtr 82-85% Pace // c/1m30");
  });

  it("la SALIDA CADA X se queda detrás: delante la leería como la magnitud", () => {
    // Es el candado que impide el peor fallo posible de este formato. Un
    // `c/1m30` antes de la distancia y el paso mediría 1m30 en vez de 100 m.
    const text = swim([{ type: "interval", distance_m: 100, send_off_s: 90 }])!;
    expect(text.indexOf("100 mtr")).toBeLessThan(text.indexOf("c/1m30"));
    expect(text).toBe("- 100 mtr // c/1m30");
  });

  it("TODO su vocabulario de nado cabe delante sin cifras — que es lo que hace segura la etiqueta", () => {
    // El candado de `formatCue` mira la CADENA, no el campo, y hoy no salta
    // nunca: los tres vocabularios son enums cerrados y ninguno lleva un
    // número. Esta prueba verifica esa premisa sobre el vocabulario entero, que
    // es de lo que depende poner el material delante de la magnitud. El día que
    // alguien añada un `palas 2`, esto lo dice — y el candado lo recoge.
    for (const palabra of [...SWIM_STROKES, ...SWIM_MODES, ...SWIM_EQUIPMENT]) {
      expect(palabra, `«${palabra}» lleva una cifra`).not.toMatch(/\d/);
    }
  });

  it("cada palabra suya de nado sale, y sale DELANTE", () => {
    for (const equipo of SWIM_EQUIPMENT) {
      const text = swim([{ type: "interval", distance_m: 50, equipment: [equipo] }])!;
      expect(text.indexOf(equipo)).toBeLessThan(text.indexOf("50 mtr"));
    }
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

    expect(text).toBe(
      ["24x", "- 800 mtr 90-98% Pace", "- 25s 60-86% Pace intensity=rest"].join("\n"),
    );
  });

  it("un continuo por tiempo sale como un paso suelto", () => {
    const text = run([{ type: "interval", target: { zone: "Z2" }, duration_s: 4560 }]);
    expect(text).toBe("- 76m 86-90% Pace");
  });
});

describe("stepsToIcuWorkoutText — ciclismo", () => {
  it("en bici el % es sobre el FTP y no lleva sufijo Pace", () => {
    const text = bike([{ type: "interval", target: { zone: "Z6" }, duration_s: 60 }]);
    expect(text).toBe("- 1m 123-129%");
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
    // La cuesta lleva cifras: se queda detrás, no puede ser etiqueta.
    expect(text).toBe(
      ["10x", "- 1m 123-129% // cuesta 5-7%", "- 1m 73-78% intensity=rest"].join("\n"),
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
    expect(text).toBe(["6x", "- 8m 98-102% // subiendo puerto"].join("\n"));
  });

  it("si el primer paso ya tenía comentario, el contexto se antepone sin pisarlo", () => {
    const text = stepsToIcuWorkoutText({
      steps: [
        { type: "interval", distance_m: 100, target: { zone: "Z3" }, send_off_s: 120 },
      ],
      discipline: "natacion",
      contexto: "piscina de 25",
    });
    expect(text).toBe("- 100 mtr 85-98% Pace // piscina de 25 c/2m");
  });

  it("el contexto no desplaza la etiqueta del material: cada uno en su sitio", () => {
    // El material va delante (lo lee el reloj) y el contexto del entreno entero
    // detrás, que es el único hueco de texto libre que su formato admite.
    const text = stepsToIcuWorkoutText({
      steps: [
        { type: "interval", distance_m: 100, target: { zone: "Z3" }, equipment: ["palas"] },
      ],
      discipline: "natacion",
      contexto: "piscina de 25",
    });
    expect(text).toBe("- palas 100 mtr 85-98% Pace // piscina de 25");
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

describe("stepsToIcuWorkoutText — repeticiones anidadas con pasos sueltos", () => {
  it("3x(2x(1x100 + 3x50) + 200): el exterior queda como 3x y lo de dentro en un solo nivel, sin bloques 1x", () => {
    const text = stepsToIcuWorkoutText({
      discipline: "natacion",
      steps: [
        {
          type: "repeat",
          reps: 3,
          children: [
            {
              type: "repeat",
              reps: 2,
              children: [
                { type: "repeat", reps: 1, children: [{ type: "interval", distance_m: 100, target: { zone: "Z6" } }] },
                { type: "repeat", reps: 3, children: [{ type: "interval", distance_m: 50, target: { zone: "Z6" } }] },
              ],
            },
            { type: "rest", distance_m: 200, target: { zone: "Z1" } },
          ],
        },
      ],
    })!;
    expect(text.match(/^\d+x$/gm)).toEqual(["3x"]);
    expect(text.split("\n").filter((l) => l.startsWith("- 50 mtr"))).toHaveLength(6);
    expect(text.endsWith("- 200 mtr 60-82% Pace intensity=rest")).toBe(true);
  });
});
