import { describe, it, expect } from "vitest";

import { readComposition } from "@/lib/workouts/composition";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { isValidStructure, type WorkoutStructure } from "@/lib/workouts/structure";

/** Textos REALES del entrenador (workouts 3567, 3578, 3575). */
const PIRAMIDE = `2x200Z4 r=15" · R=100Z1 · 2x300Z4 r=20" · R=100Z1 · 2x400Z4 r=25"`;
const DOS_TAMANOS = `9x100Z4 r=15" · R=100Z1 · 18x50Z4 r=8"`;
const DOS_SETS = `3x200Z4 r=15" R=100Z1 · 4x200Z4 r=15"`;

function leer(texto: string) {
  const p = parseWorkoutDescription(texto, "natacion");
  expect(p.status).toBe("parsed");
  expect(isValidStructure(p.structure)).toBe(true);
  return readComposition(p.structure as WorkoutStructure, "Z4")!;
}

describe("readComposition", () => {
  it("lee su pirámide como TRES partes, no como un total", () => {
    const c = leer(PIRAMIDE);
    expect(c.parts).toEqual([
      { reps: 2, piece: 200, restSeconds: 15 },
      { reps: 2, piece: 300, restSeconds: 20 },
      { reps: 2, piece: 400, restSeconds: 25 },
    ]);
    expect(c.volume).toBe(1800);
    // La coordenada de fila es 1/piezas efectivas, no `pieza más larga /
    // volumen` (que daría 400/1800 = 0,222 y no distinguía composiciones):
    // Σ(p²·r)/V² = (200²·2 + 300²·2 + 400²·2) / 1800² = 580.000/3.240.000.
    expect(c.continuity).toBeCloseTo(580_000 / 3_240_000, 6);
    // Y siempre por debajo de la medida vieja, que solo miraba el trozo mayor.
    expect(c.continuity).toBeLessThan(400 / 1800);
  });

  it("lee su entreno de dos tamaños con sus dos granularidades", () => {
    const c = leer(DOS_TAMANOS);
    expect(c.parts.map((p) => `${p.reps}x${p.piece}`)).toEqual(["9x100", "18x50"]);
    expect(c.volume).toBe(1800);
  });

  it("los R=100Z1 de costura NO cuentan como volumen en zona", () => {
    // 2x200+2x300+2x400 = 1800 en Z4; los dos 100Z1 quedan fuera.
    expect(leer(PIRAMIDE).volume).toBe(1800);
    // Y en el de dos sets, 3x200+4x200 = 1400, no 1500.
    expect(leer(DOS_SETS).volume).toBe(1400);
  });

  it("DISTINGUE dos entrenos que antes salían iguales", () => {
    // El fallo que motivó este módulo: los dos miden 1800 m y la matriz vieja
    // los aplanaba al mismo número, produciendo matrices idénticas.
    const a = leer(PIRAMIDE);
    const b = leer(DOS_TAMANOS);
    expect(a.volume).toBe(b.volume);
    expect(a.parts).not.toEqual(b.parts);
    expect(a.continuity).not.toBeCloseTo(b.continuity, 3);
  });
});

describe("lo que ANTES no se podía leer (46,8% de su catálogo)", () => {
  it("entra en los `repeat` ANIDADOS en vez de rendirse", () => {
    // 109 de sus entrenos se perdían por esto: la versión anterior solo miraba
    // el primer nivel y un `2x(...)` la dejaba sin ninguna parte.
    const c = leer(`2x(2x100Z4 r=15" + 4x50Z4 r=10")`);
    expect(c).not.toBeNull();
    // El anidamiento MULTIPLICA: 2×2 = 4 piezas de 100, 2×4 = 8 de 50.
    expect(c.parts.map((p) => `${p.reps}x${p.piece}`)).toEqual(["4x100", "8x50"]);
    expect(c.volume).toBe(800);
  });

  it("lee un entreno que NO escribe la zona en cada pieza", () => {
    // Otros 30 se perdían por exigir `target.zone` en toda pieza. Él la escribe
    // una vez, o la lleva el encabezado.
    const p = parseWorkoutDescription(`2x100 c/4' · R=100Z1 · 2x50 c/1'15"`, "natacion");
    const c = readComposition(p.structure as WorkoutStructure, "Z4");
    expect(c).not.toBeNull();
    expect(c!.volume).toBe(300);
  });

  it("NO hereda cuando alguna pieza SÍ declara zona — subcontar antes que sobrecontar", () => {
    // `2x(4x50 Z8 + 400)`: el 400 suelto es rodaje, no una repetición de Z8.
    // Heredar a ciegas lo leía como 1.200 m de Z8 cuando son 400.
    const p = parseWorkoutDescription(`2x(4x50Z8 c/2' + 400)`, "natacion");
    const c = readComposition(p.structure as WorkoutStructure, "Z8");
    if (c) expect(c.volume).toBeLessThanOrEqual(400);
  });

  it("funde piezas idénticas contiguas en una sola parte", () => {
    const c = leer(`2x(1x200Z4 r=15")`);
    expect(c.parts).toHaveLength(1);
    expect(c.parts[0]).toMatchObject({ reps: 2, piece: 200 });
  });
});

/* -------------------------------------------------------------------------- */
/* LA PIEZA EN LA UNIDAD DE LA CELDA — el agujero por el que se caía la bici   */
/* -------------------------------------------------------------------------- */

describe("readComposition lee en la UNIDAD de la celda (2026-08-16)", () => {
  /** Sus entrenos reales de ciclismo·Z4 (`workout_blocks` 22). */
  const BICI_1 = "16x1' PZ4 en llano. R':1'PZ1";
  const BICI_2 = "15x2' PZ4 en llano. R':2'PZ1";

  const leerBici = (texto: string, unidad: "m" | "s") => {
    const p = parseWorkoutDescription(texto, "ciclismo");
    expect(p.status).toBe("parsed");
    return readComposition(p.structure as WorkoutStructure, "Z4", unidad);
  };

  it("en SEGUNDOS lee sus series de bici; en metros no hay nada que leer", () => {
    // El diagnóstico que devolvía la matriz —«ninguno de sus 10 peldaños deja
    // leer las series por distancia»— era literal y por eso engañaba: sonaba a
    // datos sucios y era falta de construcción. `measureHardness` mide este
    // mismo entreno sin despeinarse.
    expect(leerBici(BICI_1, "m")).toBeNull();
    const c = leerBici(BICI_1, "s")!;
    expect(c).not.toBeNull();
    expect(c.parts).toEqual([{ reps: 16, piece: 60, restSeconds: 60 }]);
    expect(c.volume).toBe(960);
    expect(c.continuity).toBeCloseTo(1 / 16, 9);
  });

  it("sus `2'` son piezas de 120 s, y el descanso sigue en segundos", () => {
    const c = leerBici(BICI_2, "s")!;
    expect(c.parts).toEqual([{ reps: 15, piece: 120, restSeconds: 120 }]);
    expect(c.volume).toBe(1800);
  });

  it("el DEFECTO sigue siendo metros: ningún llamante cambia de comportamiento", () => {
    const p = parseWorkoutDescription(DOS_SETS, "natacion");
    const conDefecto = readComposition(p.structure as WorkoutStructure, "Z4");
    const explicito = readComposition(p.structure as WorkoutStructure, "Z4", "m");
    expect(conDefecto).toEqual(explicito);
    expect(conDefecto!.volume).toBe(1400);
  });

  it("la natación leída en segundos NO inventa piezas: no las tiene", () => {
    // La otra rama de la condición. Pedirle segundos a un entreno en metros da
    // `null`, que es la respuesta honesta — no un volumen sacado del descanso.
    const p = parseWorkoutDescription(DOS_SETS, "natacion");
    expect(readComposition(p.structure as WorkoutStructure, "Z4", "s")).toBeNull();
  });
});

