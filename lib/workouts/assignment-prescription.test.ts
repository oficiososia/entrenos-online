import { describe, expect, it } from "vitest";

import {
  avisoDeDosisDistinta,
  estructuraServida,
  prescripcionServida,
} from "./assignment-prescription";

/**
 * LA REGLA DEL TEXTO, fijada con los DOS casos reales que la destaparon y con
 * la frontera que los separa.
 *
 * Testigo 1 — jueves 5-feb-2026, «IM ancla · batería itv1diff»: el catálogo
 * dice 12.480 s y escribe «208' continuo Z2»; el plan fija 10.800 s. La
 * tarjeta decía «3h» arriba y «208'» abajo.
 *
 * Testigo 2 — sábado 7-feb-2026, el mismo plan: catálogo 6.240 s / «104'
 * continuo Z2», plan 4.800 s. Arriba «1h 20'», abajo «104'».
 *
 * Testigo 3 — la frontera: «30' suaves + 6x40" progresivos + 5' suaves» es de
 * `coach_imported` y lleva tres pasos. Su texto NO se toca.
 */

const asig = (
  planned: number | null,
  catalogo: number | null,
  description: string | null,
  disc = "ciclismo",
) => ({
  planned_duration_s: planned,
  workout: {
    description,
    block: { target_duration_seconds: catalogo, disc_code: disc },
  },
});

describe("prescripcionServida — la etiqueta de máquina se regenera", () => {
  it("testigo 1: «208' continuo Z2» con plan de 3h → «180' continuo Z2»", () => {
    const p = prescripcionServida(asig(10800, 12480, "208' continuo Z2"));
    expect(p.texto).toBe("180' continuo Z2");
    expect(p.ajuste).toBe("reescalado");
    expect(p.segundosDelTexto).toBe(10800);
  });

  it("testigo 2: «104' continuo Z2» con plan de 1h20 → «80' continuo Z2»", () => {
    const p = prescripcionServida(asig(4800, 6240, "104' continuo Z2", "carrera"));
    expect(p.texto).toBe("80' continuo Z2");
    expect(p.ajuste).toBe("reescalado");
  });

  it("también ALARGA: el motor sube 267 de las 630", () => {
    const p = prescripcionServida(asig(12600, 7860, "131' continuo Z2"));
    expect(p.texto).toBe("210' continuo Z2");
    expect(p.ajuste).toBe("reescalado");
  });

  it("la ZONA y la prosa salen intactas — solo cambia el número", () => {
    const p = prescripcionServida(asig(2700, 3900, "65' continuo Z1"));
    expect(p.texto).toBe("45' continuo Z1");
  });
});

describe("prescripcionServida — SU notación no se reescribe", () => {
  const suyo = '30\' suaves + 6x40" progresivos + 5\' suaves';

  it("una pieza de tres pasos con plan distinto se sirve INTACTA y avisa", () => {
    const p = prescripcionServida(asig(900, 2340, suyo, "carrera"));
    expect(p.texto).toBe(suyo);
    expect(p.ajuste).toBe("irreconciliable");
    expect(p.segundosDelPlan).toBe(900);
    expect(p.segundosDelTexto).toBe(2340);
  });

  it("el aviso dice cuál de los dos números manda", () => {
    const p = prescripcionServida(asig(900, 2340, suyo, "carrera"));
    expect(avisoDeDosisDistinta(p)).toBe("El plan fija 15' · tu texto suma 39'");
  });

  it("no hay aviso cuando el texto y el plan ya coinciden", () => {
    const p = prescripcionServida(asig(null, 2340, suyo, "carrera"));
    expect(avisoDeDosisDistinta(p)).toBeNull();
  });
});

describe("prescripcionServida — cuándo NO se toca nada", () => {
  it("sin duración de plan, el texto del catálogo sale byte a byte", () => {
    const p = prescripcionServida(asig(null, 12480, "208' continuo Z2"));
    expect(p.texto).toBe("208' continuo Z2");
    expect(p.ajuste).toBe("intacto");
    expect(p.segundosDelPlan).toBeNull();
  });

  it("plan IGUAL al catálogo: intacto (no se reescribe por reescribir)", () => {
    const p = prescripcionServida(asig(12480, 12480, "208' continuo Z2"));
    expect(p.texto).toBe("208' continuo Z2");
    expect(p.ajuste).toBe("intacto");
  });

  it("`custom_description` es prosa del entrenador: nunca se reescala", () => {
    const p = prescripcionServida({
      planned_duration_s: 1800,
      custom_description: "⚙ GENERADO: adaptado de Z3 para Z4 — 60' continuo Z3",
      workout: { description: null, block: { target_duration_seconds: 3600 } },
    });
    expect(p.texto).toBe("⚙ GENERADO: adaptado de Z3 para Z4 — 60' continuo Z3");
    expect(p.ajuste).toBe("intacto");
  });

  it("sin asignación, o sin texto, devuelve vacío sin reventar", () => {
    expect(prescripcionServida(null).texto).toBeNull();
    expect(prescripcionServida({}).texto).toBeNull();
    expect(prescripcionServida(asig(1800, 3600, null)).texto).toBeNull();
  });

  it("nado: los metros no son minutos, el texto sale intacto", () => {
    const p = prescripcionServida(
      asig(1800, 3600, "10x100 Z4 r:20\"", "natacion"),
    );
    expect(p.texto).toBe("10x100 Z4 r:20\"");
    expect(p.ajuste).toBe("irreconciliable");
  });
});

describe("estructuraServida — lo MEDIBLE, conciliado igual que el texto", () => {
  const unPaso = (segundos: number) => ({
    version: 1 as const,
    steps: [{ type: "interval" as const, duration_s: segundos, target: { zone: "Z2" } }],
  });

  it("testigo 1: el paso pasa a durar lo que el plan fija (10.800 s)", () => {
    const e = estructuraServida(
      asig(10800, 12480, "208' continuo Z2"),
      unPaso(12480),
    );
    expect(e?.steps).toHaveLength(1);
    expect(e?.steps[0]!.duration_s).toBe(10800);
    // …y coincide con el texto servido POR CONSTRUCCIÓN.
    expect(prescripcionServida(asig(10800, 12480, "208' continuo Z2")).texto).toBe(
      "180' continuo Z2",
    );
  });

  it("la zona del paso sale intacta: solo cambia la duración", () => {
    const e = estructuraServida(
      asig(10800, 12480, "208' continuo Z2"),
      unPaso(12480),
    );
    expect(e?.steps[0]!.target).toEqual({ zone: "Z2" });
  });

  it("sin duración de plan no se toca nada", () => {
    expect(estructuraServida(asig(null, 12480, "208' continuo Z2"), unPaso(12480)))
      .toBeNull();
  });

  it("una pieza de VARIOS pasos se abandona: repartir el recorte es del coach", () => {
    const suyo = '30\' suaves + 6x40" progresivos + 5\' suaves';
    const compuesta = {
      version: 1 as const,
      steps: [
        { type: "interval" as const, duration_s: 1800 },
        {
          type: "repeat" as const,
          reps: 6,
          children: [{ type: "interval" as const, duration_s: 40 }],
        },
        { type: "interval" as const, duration_s: 300 },
      ],
    };
    expect(estructuraServida(asig(900, 2340, suyo, "carrera"), compuesta)).toBeNull();
  });

  it("un paso en METROS (nado) se abandona: no es una duración que escalar", () => {
    const enMetros = {
      version: 1 as const,
      steps: [{ type: "interval" as const, distance_m: 2000 }],
    };
    expect(
      estructuraServida(asig(1800, 3600, "2000 continuo", "natacion"), enMetros),
    ).toBeNull();
  });

  it("si el paso NO dura lo que el catálogo dice, se abandona", () => {
    // El total del catálogo y el del paso no cuadran: no hay identidad que
    // aplicar, así que no se inventa.
    expect(estructuraServida(asig(10800, 12480, "208' continuo Z2"), unPaso(9999)))
      .toBeNull();
  });

  it("estructura inválida o ausente devuelve null sin reventar", () => {
    expect(estructuraServida(asig(10800, 12480, "208' continuo Z2"), null)).toBeNull();
    expect(estructuraServida(asig(10800, 12480, "208' continuo Z2"), {})).toBeNull();
  });
});
