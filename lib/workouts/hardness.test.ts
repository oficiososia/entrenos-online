import { describe, it, expect } from "vitest";

import {
  measureHardness,
  inferTargetZone,
  hardnessToRung,
} from "@/lib/workouts/hardness";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import type { WorkoutStructure } from "@/lib/workouts/structure";

/** `Nx(trabajo en zona + descanso)` — la forma más común del catálogo. */
function repeatStructure(
  reps: number,
  workS: number,
  restS: number,
  zone = "Z4",
  restZone = "Z1",
): WorkoutStructure {
  return {
    version: 1,
    steps: [
      {
        type: "repeat",
        reps,
        children: [
          { type: "interval", duration_s: workS, target: { zone } },
          { type: "interval", duration_s: restS, target: { zone: restZone } },
        ],
      },
    ],
  } as WorkoutStructure;
}

/** Un solo tramo continuo. */
function continuous(seconds: number, zone = "Z4"): WorkoutStructure {
  return {
    version: 1,
    steps: [{ type: "interval", duration_s: seconds, target: { zone } }],
  } as WorkoutStructure;
}

describe("inferTargetZone", () => {
  it("la zona objetivo es la MÁS ALTA presente (los Z1 son recuperación)", () => {
    expect(inferTargetZone(repeatStructure(4, 360, 240, "Z3", "Z1"))).toBe("Z3");
  });

  it("devuelve null si ningún tramo declara zona", () => {
    expect(
      inferTargetZone({ version: 1, steps: [{ type: "interval", duration_s: 600 }] } as WorkoutStructure),
    ).toBeNull();
  });
});

describe("measureHardness — la mecánica de DENSIDAD (estrangular el descanso)", () => {
  // Escalera literal del Excel del coach: 8x3'Z4 con r de 2' a 30".
  it("el trabajo en zona NO cambia, la densidad SÍ sube", () => {
    const suave = measureHardness(repeatStructure(8, 180, 120));
    const duro = measureHardness(repeatStructure(8, 180, 30));

    expect(suave.zoneSeconds).toBe(1440);
    expect(duro.zoneSeconds).toBe(1440); // mismo volumen en zona
    expect(suave.density).toBeCloseTo(0.6, 3); // 1440 / 2400
    expect(duro.density).toBeCloseTo(1440 / 1680, 3); // ≈0,857
    expect(duro.density).toBeGreaterThan(suave.density);
  });

  it("la continuidad se queda quieta: esta mecánica no junta trozos", () => {
    const suave = measureHardness(repeatStructure(8, 180, 120));
    const duro = measureHardness(repeatStructure(8, 180, 30));
    expect(suave.continuity).toBeCloseTo(duro.continuity, 6);
    expect(suave.continuity).toBeCloseTo(180 / 1440, 3);
  });

  it("la dureza sube con el descanso más corto", () => {
    const escalera = [120, 110, 100, 90, 80, 70, 60, 50, 40, 30].map(
      (rest) => measureHardness(repeatStructure(8, 180, rest)).hardness,
    );
    for (let i = 1; i < escalera.length; i++) {
      expect(escalera[i]!).toBeGreaterThan(escalera[i - 1]!);
    }
  });
});

describe("measureHardness — la mecánica de CONSOLIDACIÓN (juntar los trozos)", () => {
  // Escalera literal: 9x2' → 6x3' → 3x6' → 2x9' → 18' seguidos (~18' en zona).
  it("el trozo más largo crece y con él la continuidad", () => {
    const troceado = measureHardness(repeatStructure(9, 120, 60, "Z4"));
    const medio = measureHardness(repeatStructure(3, 360, 60, "Z4"));
    const seguido = measureHardness(continuous(1080));

    expect(troceado.longestBoutSeconds).toBe(120);
    expect(medio.longestBoutSeconds).toBe(360);
    expect(seguido.longestBoutSeconds).toBe(1080);

    expect(troceado.continuity).toBeLessThan(medio.continuity);
    expect(medio.continuity).toBeLessThan(seguido.continuity);
    expect(seguido.continuity).toBe(1);
  });

  it("cuenta bien los trozos", () => {
    expect(measureHardness(repeatStructure(9, 120, 60)).pieces).toBe(9);
    expect(measureHardness(continuous(1080)).pieces).toBe(1);
  });

  it("el continuo íntegro es el más duro posible: densidad y continuidad a 1", () => {
    const m = measureHardness(continuous(2400, "Z3"));
    expect(m.density).toBe(1);
    expect(m.continuity).toBe(1);
    expect(m.hardness).toBe(1);
  });
});

describe("measureHardness — la escalera real de carrera Z3 (bloque 20)", () => {
  // vi1 10x(1'+3') · vi7 4x(6'+4') · vi10 40' — los tres duran 40' en total.
  it("ordena los tres peldaños igual que el coach", () => {
    const vi1 = measureHardness(repeatStructure(10, 60, 180, "Z3"));
    const vi7 = measureHardness(repeatStructure(4, 360, 240, "Z3"));
    const vi10 = measureHardness(continuous(2400, "Z3"));

    expect(vi1.hardness).toBeLessThan(vi7.hardness);
    expect(vi7.hardness).toBeLessThan(vi10.hardness);
  });

  it("los tres ocupan 40 minutos de reloj, lo que cambia es cuánto es zona", () => {
    for (const m of [
      measureHardness(repeatStructure(10, 60, 180, "Z3")),
      measureHardness(repeatStructure(4, 360, 240, "Z3")),
      measureHardness(continuous(2400, "Z3")),
    ]) {
      expect(m.zoneSeconds + m.recoverySeconds).toBe(2400);
    }
  });
});

describe("measureHardness — el descanso corta la racha", () => {
  it("dos tramos en zona separados por descanso NO cuentan como un trozo largo", () => {
    const partido: WorkoutStructure = {
      version: 1,
      steps: [
        { type: "interval", duration_s: 600, target: { zone: "Z4" } },
        { type: "rest", duration_s: 120, target: { zone: "Z1" } },
        { type: "interval", duration_s: 600, target: { zone: "Z4" } },
      ],
    } as WorkoutStructure;
    const m = measureHardness(partido);
    expect(m.zoneSeconds).toBe(1200);
    expect(m.longestBoutSeconds).toBe(600);
    expect(m.pieces).toBe(2);
  });

  it("un tramo de zona MENOR también corta (aunque venga tipado como interval)", () => {
    // El catálogo tipa los Z1 de recuperación como `interval`, no como `rest`.
    const m = measureHardness(repeatStructure(4, 360, 240, "Z3", "Z1"));
    expect(m.pieces).toBe(4);
    expect(m.recoverySeconds).toBe(960);
  });
});

describe("measureHardness — lo que NO se puede medir se declara", () => {
  it("estructura vacía o nula: measurable=false, sin inventar", () => {
    expect(measureHardness(null).measurable).toBe(false);
    expect(measureHardness({ version: 1, steps: [] } as WorkoutStructure).measurable).toBe(false);
  });

  it("series por DISTANCIA sí se miden: densidad y continuidad valen igual en metros", () => {
    // Natación y buena parte de carrera van en metros. No hace falta convertir
    // a tiempo (eso exigiría el ritmo del atleta): las dos proporciones se
    // calculan dentro de la propia unidad.
    const porMetros: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 8,
          children: [
            { type: "interval", distance_m: 500, target: { zone: "Z3" } },
            { type: "rest", distance_m: 100, target: { zone: "Z1" } },
          ],
        },
      ],
    } as WorkoutStructure;
    const m = measureHardness(porMetros);
    expect(m.measurable).toBe(true);
    expect(m.unit).toBe("m");
    expect(m.zoneSeconds).toBe(4000); // 8x500 m en zona
    expect(m.recoverySeconds).toBe(800);
    expect(m.pieces).toBe(8);
    expect(m.continuity).toBeCloseTo(500 / 4000, 4);
  });

  it("en metros la escalera ordena igual: 8x500 es más blando que 4000 seguidos", () => {
    const troceado = measureHardness({
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 8,
          children: [
            { type: "interval", distance_m: 500, target: { zone: "Z3" } },
            { type: "rest", distance_m: 100, target: { zone: "Z1" } },
          ],
        },
      ],
    } as WorkoutStructure);
    const seguido = measureHardness({
      version: 1,
      steps: [{ type: "interval", distance_m: 4000, target: { zone: "Z3" } }],
    } as WorkoutStructure);
    expect(seguido.hardness).toBeGreaterThan(troceado.hardness);
  });
});

describe("measureHardness — la unidad la marca el TRABAJO, no los descansos", () => {
  // Regresión medida sobre el catálogo: 34 filas de series por DISTANCIA con
  // recuperación larga en TIEMPO salían `measurable:false` porque los segundos
  // del descanso superaban en número a los metros del trabajo y arrastraban la
  // unidad dominante a "s" — con lo que el trabajo, en metros, no sumaba nada.
  it('3x75 Z7 r=1\'30" (225 m de trabajo contra 270 s de descanso) se mide en METROS', () => {
    const m = measureHardness({
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 3,
          children: [
            { type: "interval", distance_m: 75, target: { zone: "Z7" } },
            { type: "rest", duration_s: 90 },
          ],
        },
      ],
    } as WorkoutStructure);
    expect(m.measurable).toBe(true);
    expect(m.unit).toBe("m");
    expect(m.zoneSeconds).toBe(225);
    expect(m.pieces).toBe(3); // el descanso en la otra unidad SIGUE cortando la racha
    expect(m.densityReliable).toBe(false); // …y deja la densidad sin fiar
  });

  it("un descanso de serie largo tampoco decide la unidad: 2x(3x100Z8 r=2')R=5'Z1", () => {
    const m = measureHardness({
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 2,
          children: [
            {
              type: "repeat",
              reps: 3,
              children: [
                { type: "interval", distance_m: 100, target: { zone: "Z8" } },
                { type: "rest", duration_s: 120 },
              ],
            },
          ],
        },
        { type: "rest", duration_s: 300, target: { zone: "Z1" } },
      ],
    } as WorkoutStructure);
    expect(m.measurable).toBe(true);
    expect(m.unit).toBe("m"); // 600 m de trabajo contra 1020 s de descanso
    expect(m.zoneSeconds).toBe(600);
    expect(m.pieces).toBe(6);
  });

  it("un entreno que solo tiene descansos sigue cayendo a la unidad de lo que haya", () => {
    // Sin trabajo cuantificado no hay a quién preguntar: se mira la estructura
    // entera para no perder el caso degenerado.
    const m = measureHardness({
      version: 1,
      steps: [{ type: "rest", duration_s: 600, target: { zone: "Z1" } }],
    } as WorkoutStructure);
    expect(m.measurable).toBe(false); // un `rest` nunca es trabajo → sin dosis en zona
  });
});

describe("hardnessToRung", () => {
  it("mapea la dureza al peldaño 1-10 del coach", () => {
    expect(hardnessToRung(0)).toBe(1);
    expect(hardnessToRung(1)).toBe(10);
    expect(hardnessToRung(0.5)).toBe(6);
  });

  it("aguanta valores fuera de rango sin romperse", () => {
    expect(hardnessToRung(-5)).toBe(1);
    expect(hardnessToRung(99)).toBe(10);
  });
});

/* -------------------------------------------------------------------------- */
/* El descanso entre series, medido de punta a punta (parser → medida)        */
/* -------------------------------------------------------------------------- */

/**
 * El fallo no se veía en el parser sino AQUÍ: con el `R'` colgando de hermano
 * del repeat, la medida contaba una sola recuperación para N series (densidad
 * inflada) y, si la serie no traía descanso propio, fundía las repeticiones en
 * un único tramo continuo (continuidad inflada). Estos casos van desde el TEXTO
 * para que la cadena entera quede clavada.
 */
function measureDesc(desc: string, disc: "natacion" | "ciclismo" | "carrera") {
  const r = parseWorkoutDescription(desc, disc);
  expect(r.structure).not.toBeNull();
  return measureHardness(r.structure);
}

describe("measureHardness — la recuperación entre series ocurre N veces", () => {
  it("10x(1'10\"Z6 +50\" Z7)R'=3'Z1 — 10 recuperaciones de 3', no una", () => {
    const m = measureDesc(`10x(1'10"Z6 +50" Z7)R'=3'Z1`, "ciclismo");
    expect(m.zoneSeconds).toBe(500); // 10x50" en Z7 (la zona objetivo)
    // 10x1'10" de Z6 + 10x3' de recuperación (antes: 700 + UN solo 3')
    expect(m.recoverySeconds).toBe(700 + 10 * 180);
    expect(m.density).toBeCloseTo(500 / 3000, 6);
    expect(m.pieces).toBe(10);
  });

  it("3x40\"Z7 R':3'Z1 — las repeticiones ya no se funden en un continuo", () => {
    const m = measureDesc(`3x40"Z7 R':3'Z1`, "ciclismo");
    expect(m.pieces).toBe(3);
    // 40" es el tramo continuo real; fundidas daban 120" seguidos a Z7, por
    // encima del tope de 50" de la doctrina (doctrina-escalera.md §2.1).
    expect(m.longestBoutSeconds).toBe(40);
    expect(m.continuity).toBeCloseTo(1 / 3, 6);
    expect(m.recoverySeconds).toBe(3 * 180);
  });

  it("una serie con descanso propio no cambia: 3x300Z6 r=1'Z1 R=5'Z1", () => {
    const m = measureDesc("3x300Z6 r=1'Z1 R=5'Z1", "carrera");
    expect(m.unit).toBe("m");
    expect(m.zoneSeconds).toBe(900); // 3x300 m
    expect(m.pieces).toBe(3);
  });
});
