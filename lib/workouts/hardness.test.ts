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

/* -------------------------------------------------------------------------- */
/* P0-1 (revisión 2026-08-05): la salida `c/` corta la racha                  */
/* -------------------------------------------------------------------------- */

/**
 * El parser YA guardaba el send-off como `send_off_s` del interval — la
 * convención del repo es que la salida NO emite un `rest` (ver parser.test.ts
 * «c/ (send_off) NO se confunde con /rest»: el publicador cuenta la salida,
 * un rest extra doblaría el descanso). Pero la MEDIDA lo ignoraba: las
 * repeticiones quedaban adyacentes y se fundían en un continuo imposible.
 * `9x100 Z7 c/4'` (workout #647) constaba como 900 m SEGUIDOS a Z7 con
 * dureza 1,000 — así 74 peldaños de nado (P0-1 de
 * docs/specs/autoria-directa-entrenador/revision-catalogo-2026-08-05.md).
 *
 * El descanso del send-off existe (se nada la pieza y se ESPERA el siguiente
 * arranque) pero no está cuantificado como paso — depende del ritmo real del
 * atleta. Tratamiento: como un descanso en la otra unidad — no suma dosis,
 * CORTA la racha y deja la densidad sin fiar. Textos literales del catálogo.
 */
describe("measureHardness — la salida c/ corta la racha (P0-1)", () => {
  it("8x100Z8 c/1'40 — 8 piezas de 100, no un 800 continuo", () => {
    const m = measureDesc("8x100Z8 c/1'40", "natacion");
    expect(m.unit).toBe("m");
    expect(m.zoneSeconds).toBe(800);
    expect(m.pieces).toBe(8);
    expect(m.longestBoutSeconds).toBe(100);
    expect(m.continuity).toBeCloseTo(1 / 8, 6);
    expect(m.densityReliable).toBe(false); // el descanso implícito no se puede sumar
    expect(m.hardness).toBeCloseTo(1 / 8, 6); // dureza = continuidad pura
  });

  it("9x100 Z7 c/4' (#647, espacio antes de la zona) — deja de ser un 900 continuo a Z7", () => {
    const m = measureDesc("9x100 Z7 c/4'", "natacion");
    expect(m.zoneSeconds).toBe(900);
    expect(m.pieces).toBe(9);
    expect(m.longestBoutSeconds).toBe(100);
    expect(m.hardness).toBeCloseTo(1 / 9, 6);
  });

  it("zona minúscula pegada: 3x75z7 c/4' (#49)", () => {
    const m = measureDesc("3x75z7 c/4'", "natacion");
    expect(m.pieces).toBe(3);
    expect(m.longestBoutSeconds).toBe(75);
  });

  it("zona DETRÁS del send-off desnudo en minutos: 3x50 c/2 Z8 (#213)", () => {
    const m = measureDesc("3x50 c/2 Z8", "natacion");
    expect(m.pieces).toBe(3);
    expect(m.longestBoutSeconds).toBe(50);
  });

  it("send-off M:SS: 4x50 c/1:45 Z8 (#499)", () => {
    const m = measureDesc("4x50 c/1:45 Z8", "natacion");
    expect(m.pieces).toBe(4);
    expect(m.longestBoutSeconds).toBe(50);
  });

  it('multi-serie con C/ mayúscula: 3x100Z6 C/2\'15  + 12x25Z6 C/45" (#6) → 15 piezas', () => {
    const m = measureDesc(`3x100Z6 C/2'15  + 12x25Z6 C/45"`, "natacion");
    expect(m.zoneSeconds).toBe(600);
    expect(m.pieces).toBe(15);
    expect(m.longestBoutSeconds).toBe(100);
  });

  it("la salida y el R= de serie conviven: 4x50Z6 C/1' R=200Z1 (#401) → 4 piezas", () => {
    const m = measureDesc("4x50Z6 C/1' R=200Z1", "natacion");
    expect(m.pieces).toBe(4);
    expect(m.zoneSeconds).toBe(200);
    expect(m.recoverySeconds).toBe(200); // el rest en metros SÍ suma dosis
  });

  it("gemelos de nado Z3: 6x100Z3 c/2' (#2688) — la dureza deja de ser 1,000", () => {
    const m = measureDesc("6x100Z3 c/2'", "natacion");
    expect(m.pieces).toBe(6);
    expect(m.hardness).toBeCloseTo(1 / 6, 6);
    expect(m.hardness).toBeLessThan(0.7);
  });

  it("sin zona en el texto sigue sin medirse (P0-5), pero NO miente: 6x50 c/2'", () => {
    const m = measureDesc("6x50 c/2'", "natacion");
    expect(m.measurable).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* P0-1: R= sin zona + progresión solo-destino (#2791)                        */
/* -------------------------------------------------------------------------- */

describe("measureHardness — 2x60\" prog a Z8 R=3' (#2791) mide dos piezas", () => {
  it("el R= sin zona corta entre las repes: 2 piezas de 60\", no una de 120", () => {
    const m = measureDesc(`2x60" prog a Z8 R=3'`, "carrera");
    expect(m.unit).toBe("s");
    expect(m.zoneSeconds).toBe(120);
    expect(m.pieces).toBe(2);
    expect(m.longestBoutSeconds).toBe(60);
    // N descansos para N repes — el convenio de la recuperación intra.
    expect(m.recoverySeconds).toBe(360);
    expect(m.densityReliable).toBe(true); // todo en segundos: densidad medible
  });

  it("la variante de 30\": 2x30\" prog a Z8 R=3' (#2737)", () => {
    const m = measureDesc(`2x30" prog a Z8 R=3'`, "carrera");
    expect(m.pieces).toBe(2);
    expect(m.longestBoutSeconds).toBe(30);
  });
});

/* -------------------------------------------------------------------------- */
/* P0-5 (decisión del coach 2026-08-05): la zona de la CELDA alimenta la medida */
/* -------------------------------------------------------------------------- */

/**
 * Decisión del coach (2026-08-05): cuando una pieza de TRABAJO no lleva
 * etiqueta de zona en el texto, la zona de la CELDA alimenta la medida. Hasta
 * hoy ese trabajo contaba como recuperación EN SILENCIO: nado Z7 estaba ciega
 * al 80 % (160/200 sin medir) y los `4x25` sin zona del v8 de nado Z6 activar
 * fabricaban picos falsos (flag `za_falsos_parser`).
 *
 * La herencia es de MEDIDA, no de espina: la structure del coach no se toca.
 * Reglas duras (docs/specs/autoria-directa-entrenador/zona-de-celda-en-la-medida.md):
 *  (a) solo pasos con forma de trabajo — los `rest` siguen siendo rest;
 *  (b) pasos con OTRA zona explícita, intocables;
 *  (c) guard de unanimidad: si CUALQUIER paso no-rest del entreno declara una
 *      zona distinta de la declarada por el caller, NO se hereda nada;
 *  (d) sin zona declarada por el caller (cellZone/targetZone) NO hay herencia:
 *      una llamada a secas mide exactamente igual que antes.
 */
function measureDescCell(
  desc: string,
  disc: "natacion" | "ciclismo" | "carrera",
  cellZone: string,
) {
  const r = parseWorkoutDescription(desc, disc);
  expect(r.structure).not.toBeNull();
  return measureHardness(r.structure, { cellZone });
}

describe("measureHardness — la zona de la celda mide el trabajo mudo (P0-5)", () => {
  it("18x50 c/1' (#498, nado Z7): de ciega a 18 piezas de 50", () => {
    const m = measureDescCell("18x50 c/1'", "natacion", "Z7");
    expect(m.measurable).toBe(true);
    expect(m.unit).toBe("m");
    expect(m.zoneSeconds).toBe(900);
    expect(m.pieces).toBe(18);
    expect(m.longestBoutSeconds).toBe(50);
    expect(m.continuity).toBeCloseTo(1 / 18, 6);
    // el send-off sigue cortando la racha (el arreglo de AYER no se deshace)
    expect(m.densityReliable).toBe(false);
    expect(m.hardness).toBeCloseTo(1 / 18, 6);
  });

  it("sin zona declarada, el mismo texto sigue sin medirse (regla d)", () => {
    const m = measureDesc("18x50 c/1'", "natacion");
    expect(m.measurable).toBe(false);
  });

  it("6x50 c/2' (b195-214): la pareja del test P0-1 ahora mide con la celda", () => {
    const m = measureDescCell("6x50 c/2'", "natacion", "Z7");
    expect(m.zoneSeconds).toBe(300);
    expect(m.pieces).toBe(6);
    expect(m.hardness).toBeCloseTo(1 / 6, 6);
  });

  it("2x(3x50 c/2' ) R';3' o 200Z1 (#5): la alternativa 'o 200Z1' es NOTA, no trabajo", () => {
    const m = measureDescCell("2x(3x50 c/2’ ) R’;3’ o 200Z1", "natacion", "Z7");
    expect(m.zoneSeconds).toBe(300); // 6x50 — el 200Z1 de la nota NO suma
    expect(m.pieces).toBe(6);
    expect(m.longestBoutSeconds).toBe(50);
    // el R' de 3' va en segundos dentro de un entreno en metros: corta, no suma
    expect(m.recoverySeconds).toBe(0);
    expect(m.densityReliable).toBe(false);
    expect(m.hardness).toBeCloseTo(1 / 6, 6);
  });

  it("10+9+8+…+1' r=3'Z1 (#2315, carrera Z3): el rest Z1 sigue siendo rest y la densidad es FIABLE", () => {
    const m = measureDescCell("10+9+8+7+6+5+4+3+2+1' r=3'Z1", "carrera", "Z3");
    expect(m.measurable).toBe(true);
    expect(m.unit).toBe("s");
    expect(m.zoneSeconds).toBe(3300); // 10'+9'+…+1'
    expect(m.recoverySeconds).toBe(9 * 180); // regla (a): el rest no se vuelve trabajo
    expect(m.pieces).toBe(10);
    expect(m.longestBoutSeconds).toBe(600);
    expect(m.densityReliable).toBe(true); // todo en segundos: sin crossUnit
    expect(m.density).toBeCloseTo(3300 / 4920, 6);
    expect(m.continuity).toBeCloseTo(600 / 3300, 6);
    expect(m.hardness).toBeCloseTo(0.7 * (600 / 3300) + 0.3 * (3300 / 4920), 6);
  });

  it("5x6\" al 100% R'=2' (#652, bici Z8): pct/modificador sin zona TAMBIÉN hereda", () => {
    const m = measureDescCell(`5x6" al 100% R'=2'`, "ciclismo", "Z8");
    expect(m.measurable).toBe(true);
    expect(m.zoneSeconds).toBe(30);
    expect(m.recoverySeconds).toBe(600);
    expect(m.pieces).toBe(5);
    expect(m.hardness).toBeCloseTo(0.7 * 0.2 + 0.3 * (30 / 630), 6);
  });

  it("2x(3'+2'+1' r=1'30) r=3'z1 (#1386, carrera Z4): la pirámide muda mide de libro", () => {
    const m = measureDescCell("2x(3'+2'+1' r=1'30) r=3'z1", "carrera", "Z4");
    expect(m.zoneSeconds).toBe(720);
    expect(m.recoverySeconds).toBe(720);
    expect(m.pieces).toBe(6);
    expect(m.longestBoutSeconds).toBe(180);
    expect(m.densityReliable).toBe(true);
    expect(m.hardness).toBeCloseTo(0.7 * 0.25 + 0.3 * 0.5, 6);
  });
});

describe("measureHardness — herencia con etiquetas hermanas (guard de unanimidad)", () => {
  it("v8 nado Z6: 3x(100Z6 C/2'15 + 4x25 C/45\") R=200Z1 (#36) — el pico falso se desinfla", () => {
    const antes = measureDesc(`3x(100Z6 C/2'15 + 4x25 C/45") R=200Z1`, "natacion");
    // sin celda, los 25s siguen fuera (za_falsos_parser: 300 medidos de 600)
    expect(antes.zoneSeconds).toBe(300);
    expect(antes.hardness).toBeCloseTo(1 / 3, 6);

    const m = measureDescCell(`3x(100Z6 C/2'15 + 4x25 C/45") R=200Z1`, "natacion", "Z6");
    expect(m.zoneSeconds).toBe(600); // 3x(100 + 4x25)
    expect(m.pieces).toBe(15);
    expect(m.longestBoutSeconds).toBe(100);
    expect(m.recoverySeconds).toBe(600); // R=200Z1 en metros sí suma
    expect(m.hardness).toBeCloseTo(100 / 600, 6); // 0,333 → 0,167
  });

  it("b124 v4: 2x(3x200Z6 r=100Z1 + 3x100 C/1'45)200Z1 (#596) — el volumen real es 1.800 clavado", () => {
    const m = measureDescCell("2x(3x200Z6 r=100Z1 + 3x100 C/1’45)200Z1", "natacion", "Z6");
    expect(m.zoneSeconds).toBe(1800); // za_falsos_parser curado: 1200 → 1800
    expect(m.pieces).toBe(12);
    expect(m.longestBoutSeconds).toBe(200);
    expect(m.hardness).toBeCloseTo(200 / 1800, 6);
  });

  it("carrera Z4 #1565: 2x(1000Z4 r=2'+3x500 r=1')R=4'Z1 — los 500 dejan de contar como descanso", () => {
    const antes = measureDesc("2x(1000Z4 r=2'+3x500 r=1')R=4'Z1", "carrera");
    expect(antes.zoneSeconds).toBe(2000);
    expect(antes.hardness).toBeCloseTo(0.5, 6); // la mentira: mitad "continua"

    const m = measureDescCell("2x(1000Z4 r=2'+3x500 r=1')R=4'Z1", "carrera", "Z4");
    expect(m.zoneSeconds).toBe(5000);
    expect(m.pieces).toBe(8);
    expect(m.longestBoutSeconds).toBe(1000);
    expect(m.hardness).toBeCloseTo(0.2, 6);
  });

  it("b69 #386 (celda Z5, etiquetas Z6): el guard BLOQUEA — mejor sin medir que mal medido", () => {
    const texto = `8x50/15" + 4x300 /100Z1 + 2x200/100Z1 (95%RZ6)`;
    const antes = measureDesc(texto, "natacion");
    const m = measureDescCell(texto, "natacion", "Z5");
    // idéntico a la llamada a secas: los pasos mudos NO heredan Z5 con hermanos Z6
    expect(m).toEqual(antes);
    expect(m.zoneSeconds).toBe(1200); // solo los 4x300 etiquetados Z6 (8x50 y 2x200 van mudos)
  });

  it("mixta Z6/Z7 sin pasos mudos: idéntica con o sin celda (regla b)", () => {
    const texto = `4x(60"Z6 r'=60"Z1 + 40"Z7) R'=3'`;
    expect(measureDescCell(texto, "ciclismo", "Z7")).toEqual(measureDesc(texto, "ciclismo"));
  });

  it("entreno ya bien medido (23x300Z3 r=25\"Z1, b1 vi1): la celda no cambia NADA", () => {
    const texto = `23x300Z3 r=25"Z1`;
    const m = measureDescCell(texto, "carrera", "Z3");
    expect(m).toEqual(measureDesc(texto, "carrera"));
    expect(m.zoneSeconds).toBe(6900);
    expect(m.pieces).toBe(23);
  });

  it("celda Z7 con etiquetas Z6 y pasos mudos: la celda NO secuestra el ranking ni hereda", () => {
    const s: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 4,
          children: [
            { type: "interval", distance_m: 50, target: { zone: "Z6" }, send_off_s: 120 },
            { type: "interval", distance_m: 25 },
          ],
        },
      ],
    } as WorkoutStructure;
    const m = measureHardness(s, { cellZone: "Z7" });
    // la inferencia (Z6) sigue mandando el ranking; los 25 mudos NO heredan
    expect(m.zoneSeconds).toBe(200);
    expect(m.pieces).toBe(4);
  });

  it("una zona irreconocible en el trabajo bloquea la herencia (seguridad)", () => {
    const s: WorkoutStructure = {
      version: 1,
      steps: [
        { type: "interval", distance_m: 50, target: { zone: "suave" } },
        { type: "interval", distance_m: 25 },
      ],
    } as WorkoutStructure;
    expect(measureHardness(s, { cellZone: "Z7" }).measurable).toBe(false);
  });
});
