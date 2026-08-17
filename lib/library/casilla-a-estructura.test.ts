/**
 * Lo que se prueba aquí NO es que el objeto tenga la forma que tiene: es que el
 * TEXTO que acaba en el portapapeles del entrenador sea el suyo.
 *
 * Por eso casi ningún caso se para en la `WorkoutStructure`: sigue hasta
 * `structureToTrainingPeaksLaps` y `stepsToIcuWorkoutText`, que son los dos
 * formateadores REALES de la casa. Si mañana uno de ellos cambia de notación,
 * esto se entera — que es justo lo que no pasaba cuando cada pantalla escribía
 * su propio texto.
 *
 * La casilla de referencia es la de su celda de ciclismo·Z4·N10 del bloque 21
 * (`6x8' PZ4, subiendo puerto`): tiempo, potencia y sin descanso escrito, los
 * tres rasgos que hacen difícil este camino.
 */

import { describe, expect, it } from "vitest";

import {
  avisoDeCasillaSinDescanso,
  casillaAEstructura,
  metricaDeLaEstructura,
  type CasillaDeRejilla,
} from "@/lib/library/casilla-a-estructura";
import { stepsToIcuWorkoutText } from "@/lib/publish/icu-workout-text";
import { isValidStructure } from "@/lib/workouts/structure";
import { structureToTrainingPeaksLaps } from "@/lib/workouts/trainingpeaks-format";

/** Una casilla como la que produce el esqueleto: forma + volumen. */
function casilla(reps: number, piece: number): CasillaDeRejilla {
  return { reps, piece, volume: reps * piece, volumeDeviation: 0 };
}

describe("casillaAEstructura", () => {
  /* ------------------------------------------------------------------------ */
  /* reps > 1 en SEGUNDOS — su casilla del bloque 21                          */
  /* ------------------------------------------------------------------------ */

  it("6x8' en segundos → un repeat con un interval de 480 s", () => {
    const res = casillaAEstructura({
      casilla: casilla(6, 480),
      zona: "Z4",
      unidad: "s",
      metrica: "power",
    });
    if (!res.ok) throw new Error(`debería convertir: ${res.motivo}`);

    expect(res.estructura).toEqual({
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 6,
          children: [
            { type: "interval", duration_s: 480, target: { zone: "Z4", metric: "power" } },
          ],
        },
      ],
    });
    // Y pasa la validación del modelo compartido, no solo la del ojo.
    expect(isValidStructure(res.estructura)).toBe(true);
  });

  it("6x8' con potencia → TrainingPeaks lo escribe como él: PZ4 con su % de FTP", () => {
    const res = casillaAEstructura({
      casilla: casilla(6, 480),
      zona: "Z4",
      unidad: "s",
      metrica: "power",
    });
    if (!res.ok) throw new Error(res.motivo);

    expect(structureToTrainingPeaksLaps(res.estructura, "ciclismo")).toBe(
      "6x 8' @ PZ4 (94-105% FTP)",
    );
  });

  it("6x8' → intervals.icu lo escribe en SU mini-lenguaje (`m` son minutos)", () => {
    const res = casillaAEstructura({
      casilla: casilla(6, 480),
      zona: "Z4",
      unidad: "s",
      metrica: "power",
    });
    if (!res.ok) throw new Error(res.motivo);

    expect(stepsToIcuWorkoutText({ steps: res.estructura.steps, discipline: "ciclismo" })).toBe(
      ["6x", "- 8m 94-105%"].join("\n"),
    );
  });

  /* ------------------------------------------------------------------------ */
  /* reps === 1 — la fila más continua de cada rejilla                        */
  /* ------------------------------------------------------------------------ */

  it("reps === 1 NO se envuelve en repeat: emite el interval suelto", () => {
    const res = casillaAEstructura({
      casilla: casilla(1, 2880),
      zona: "Z4",
      unidad: "s",
      metrica: "power",
    });
    if (!res.ok) throw new Error(res.motivo);

    expect(res.estructura.steps).toEqual([
      { type: "interval", duration_s: 2880, target: { zone: "Z4", metric: "power" } },
    ]);
    // Ni rastro de un `repeat` de una vuelta.
    expect(res.estructura.steps.some((s) => s.type === "repeat")).toBe(false);
  });

  it("reps === 1 → sale `48'` a secas en TrainingPeaks y un paso suelto en icu, sin `1x`", () => {
    const res = casillaAEstructura({
      casilla: casilla(1, 2880),
      zona: "Z4",
      unidad: "s",
      metrica: "power",
    });
    if (!res.ok) throw new Error(res.motivo);

    expect(structureToTrainingPeaksLaps(res.estructura, "ciclismo")).toBe(
      "48' @ PZ4 (94-105% FTP)",
    );
    expect(stepsToIcuWorkoutText({ steps: res.estructura.steps, discipline: "ciclismo" })).toBe(
      "- 48m 94-105%",
    );
  });

  /* ------------------------------------------------------------------------ */
  /* METROS — la otra mitad del catálogo                                      */
  /* ------------------------------------------------------------------------ */

  it("en metros usa distance_m, no duration_s", () => {
    const res = casillaAEstructura({ casilla: casilla(7, 200), zona: "Z4", unidad: "m" });
    if (!res.ok) throw new Error(res.motivo);

    const repeticion = res.estructura.steps[0]?.children?.[0];
    expect(repeticion).toEqual({ type: "interval", distance_m: 200, target: { zone: "Z4" } });
    expect(repeticion?.duration_s).toBeUndefined();
  });

  it("7x200 de natación → `200m` en TrainingPeaks y `200 mtr` en icu (allí `m` sería minutos)", () => {
    const res = casillaAEstructura({ casilla: casilla(7, 200), zona: "Z4", unidad: "m" });
    if (!res.ok) throw new Error(res.motivo);

    expect(structureToTrainingPeaksLaps(res.estructura, "natacion")).toBe(
      "7x 200m @ Z4 (94-105% CSS)",
    );
    expect(stepsToIcuWorkoutText({ steps: res.estructura.steps, discipline: "natacion" })).toBe(
      ["7x", "- 200 mtr 94-105% Pace"].join("\n"),
    );
  });

  /* ------------------------------------------------------------------------ */
  /* LA MÉTRICA: presente vs ausente                                          */
  /* ------------------------------------------------------------------------ */

  it("sin métrica NO inventa una: en bici sale `Z4` pelado, sin la `P` y sin el % de FTP", () => {
    const res = casillaAEstructura({ casilla: casilla(6, 480), zona: "Z4", unidad: "s" });
    if (!res.ok) throw new Error(res.motivo);

    expect(res.estructura.steps[0]?.children?.[0]?.target).toEqual({ zone: "Z4" });
    // Una zona de bici a secas es ambigua (pulso o RPE): decirle un % sería
    // inventarse el umbral del que se mide. Mejor `Z4` honesto que `PZ4` falso.
    expect(structureToTrainingPeaksLaps(res.estructura, "ciclismo")).toBe("6x 8' @ Z4");
    expect(structureToTrainingPeaksLaps(res.estructura, "ciclismo")).not.toContain("PZ4");
    expect(structureToTrainingPeaksLaps(res.estructura, "ciclismo")).not.toContain("FTP");
  });

  it("la métrica solo cambia TrainingPeaks: intervals.icu manda el mismo % con y sin ella", () => {
    const con = casillaAEstructura({
      casilla: casilla(6, 480),
      zona: "Z4",
      unidad: "s",
      metrica: "power",
    });
    const sin = casillaAEstructura({ casilla: casilla(6, 480), zona: "Z4", unidad: "s" });
    if (!con.ok || !sin.ok) throw new Error("las dos deberían convertir");

    const texto = (steps: typeof con.estructura.steps) =>
      stepsToIcuWorkoutText({ steps, discipline: "ciclismo" });
    expect(texto(con.estructura.steps)).toBe(texto(sin.estructura.steps));
  });

  it("`metrica: null` se trata como ausente, no como un valor", () => {
    const res = casillaAEstructura({
      casilla: casilla(6, 480),
      zona: "Z4",
      unidad: "s",
      metrica: null,
    });
    if (!res.ok) throw new Error(res.motivo);
    expect(res.estructura.steps[0]?.children?.[0]?.target).toEqual({ zone: "Z4" });
  });

  /* ------------------------------------------------------------------------ */
  /* LOS FALLOS, CON MOTIVO — nunca un null mudo                              */
  /* ------------------------------------------------------------------------ */

  it("reps = 0 no convierte, y dice por qué en castellano", () => {
    const res = casillaAEstructura({ casilla: casilla(0, 480), zona: "Z4", unidad: "s" });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.motivo).toContain("repeticiones");
  });

  it("reps con decimales tampoco: `repeat` exige un entero", () => {
    const res = casillaAEstructura({ casilla: casilla(2.5, 480), zona: "Z4", unidad: "s" });
    expect(res.ok).toBe(false);
  });

  it("una repetición de 0 no convierte", () => {
    const res = casillaAEstructura({ casilla: casilla(6, 0), zona: "Z4", unidad: "s" });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.motivo).toContain("segundos");
  });

  it("sin zona no convierte: copiado así no diría a qué intensidad se hace", () => {
    const res = casillaAEstructura({ casilla: casilla(6, 480), zona: "   ", unidad: "s" });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.motivo).toContain("zona");
  });
});

/* ========================================================================== */

describe("avisoDeCasillaSinDescanso", () => {
  it("con reps > 1 avisa con SU cifra y en SU notación (48', no 2880 s)", () => {
    expect(
      avisoDeCasillaSinDescanso({ casilla: casilla(6, 480), zona: "Z4", unidad: "s" }),
    ).toBe("sin descanso: sale como 48' seguidos en Z4");
  });

  it("en metros dice la unidad, que un total suelto la necesita", () => {
    expect(
      avisoDeCasillaSinDescanso({ casilla: casilla(7, 200), zona: "Z4", unidad: "m" }),
    ).toBe("sin descanso: sale como 1400 m seguidos en Z4");
  });

  it("con una sola repetición NO avisa: ahí no falta ningún descanso", () => {
    expect(
      avisoDeCasillaSinDescanso({ casilla: casilla(1, 2880), zona: "Z4", unidad: "s" }),
    ).toBeNull();
  });

  it("nunca dice segundos crudos", () => {
    const aviso = avisoDeCasillaSinDescanso({
      casilla: casilla(4, 720),
      zona: "Z4",
      unidad: "s",
    })!;
    expect(aviso).toContain("48'");
    expect(aviso).not.toContain("2880");
    expect(aviso).not.toMatch(/\bs\b/);
  });
});

/* ========================================================================== */

describe("metricaDeLaEstructura", () => {
  it("encuentra la métrica dentro de un repeat (que es donde vive de verdad)", () => {
    expect(
      metricaDeLaEstructura({
        version: 1,
        steps: [
          {
            type: "repeat",
            reps: 6,
            children: [
              { type: "interval", duration_s: 480, target: { zone: "Z4", metric: "power" } },
            ],
          },
        ],
      }),
    ).toBe("power");
  });

  it("devuelve la PRIMERA del árbol, en preorden", () => {
    expect(
      metricaDeLaEstructura({
        version: 1,
        steps: [
          { type: "interval", duration_s: 600, target: { zone: "Z1", metric: "hr" } },
          {
            type: "repeat",
            reps: 6,
            children: [
              { type: "interval", duration_s: 480, target: { zone: "Z4", metric: "power" } },
            ],
          },
        ],
      }),
    ).toBe("hr");
  });

  it("mira también los extremos de una rampa, que no tiene target propio", () => {
    expect(
      metricaDeLaEstructura({
        version: 1,
        steps: [
          {
            type: "ramp",
            ramp_from: { zone: "Z5", metric: "power" },
            ramp_to: { zone: "Z6", metric: "power" },
          },
        ],
      }),
    ).toBe("power");
  });

  it("sin métrica escrita devuelve undefined — no adivina por la disciplina", () => {
    expect(
      metricaDeLaEstructura({
        version: 1,
        steps: [{ type: "interval", duration_s: 480, target: { zone: "Z4" } }],
      }),
    ).toBeUndefined();
  });

  it("un jsonb que no es una estructura válida devuelve undefined, sin reventar", () => {
    expect(metricaDeLaEstructura(null)).toBeUndefined();
    expect(metricaDeLaEstructura({ pasos: [] })).toBeUndefined();
    expect(metricaDeLaEstructura("6x8' PZ4")).toBeUndefined();
  });
});
