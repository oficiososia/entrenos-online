/**
 * La progresión avanza en N1–N9 «también por los derivados» (su decisión del
 * 25-oct-2026): `cuentaParaProgresar` (siguiente-peldano.ts), `conSusSemillas`
 * (progresion-por-orden.ts) y los que progresan con ellos.
 */
import { describe, it, expect } from "vitest";
import {
  cuentaParaProgresar,
  DERIVADOS_PARA_PROGRESAR,
  peldanoDePartida,
  peldanoDelMotor,
  siguientePeldano,
  type PeldanoMedido,
} from "./siguiente-peldano";
import { conSusSemillas, peldanoDeLaSemana, type FilaConPadre } from "./progresion-por-orden";

const SUYA_N10 = { workoutId: 9001, source: "coach_imported", levelId: 110, nivel: 10 };

/** Un peldaño de N`nivel`: id = nivel*100 + vi; volumen en segundos. */
const p = (
  nivel: number,
  vi: number,
  zoneAmount: number,
  source: string,
  semilla: PeldanoMedido["semilla"] = null,
): PeldanoMedido => ({
  workoutId: nivel * 100 + vi,
  variationIndex: vi,
  source,
  nivel,
  semilla,
  zoneAmount,
  measureUnit: "s",
  hardness: 0.5,
});

describe("cuentaParaProgresar", () => {
  it("lo suyo cuenta siempre, en todos los niveles", () => {
    expect(cuentaParaProgresar({ source: "coach_imported", nivel: 10 })).toBe(true);
    expect(cuentaParaProgresar({ source: "coach_approved", nivel: 3 })).toBe(true);
  });

  it("en N1–N9, la derivada de máquina de SU escalera de N10 cuenta", () => {
    for (const n of [1, 5, 9]) {
      expect(cuentaParaProgresar({ source: "machine_generated", nivel: n, semilla: SUYA_N10 })).toBe(true);
    }
    // El viejo `llm_variation` es `machine_generated`.
    expect(cuentaParaProgresar({ source: "llm_variation", nivel: 4, semilla: SUYA_N10 })).toBe(true);
  });

  it("N10 no cambia: allí solo lo suyo", () => {
    expect(cuentaParaProgresar({ source: "machine_generated", nivel: 10, semilla: { ...SUYA_N10, nivel: 9 } })).toBe(false);
  });

  it("lo de máquina suelto, sin semilla suya, sigue sin contar", () => {
    expect(cuentaParaProgresar({ source: "machine_generated", nivel: 5 })).toBe(false);
    expect(cuentaParaProgresar({ source: "machine_generated", nivel: 5, semilla: null })).toBe(false);
    // Semilla de máquina.
    expect(
      cuentaParaProgresar({ source: "machine_generated", nivel: 5, semilla: { ...SUYA_N10, source: "machine_generated" } }),
    ).toBe(false);
    // Semilla en su mismo nivel (una variación, no la cadena).
    expect(cuentaParaProgresar({ source: "machine_generated", nivel: 5, semilla: { ...SUYA_N10, nivel: 5 } })).toBe(false);
    // Lo compuesto o sin origen, con semilla y todo.
    expect(cuentaParaProgresar({ source: "machine_composed", nivel: 5, semilla: SUYA_N10 })).toBe(false);
    expect(cuentaParaProgresar({ source: "unknown", nivel: 5, semilla: SUYA_N10 })).toBe(false);
    expect(cuentaParaProgresar({ source: null, nivel: 5, semilla: SUYA_N10 })).toBe(false);
  });

  it("solo de SU escalera de N10 por defecto; es un parámetro", () => {
    const deN7 = { source: "machine_generated", nivel: 5, semilla: { ...SUYA_N10, nivel: 7 } };
    expect(DERIVADOS_PARA_PROGRESAR.nivelesDeLaSemilla).toEqual([10]);
    expect(cuentaParaProgresar(deN7)).toBe(false);
    expect(cuentaParaProgresar(deN7, { nivelesDeLaSemilla: [7, 10] })).toBe(true);
    // Sin niveles, vuelve a «solo SUS peldaños».
    expect(cuentaParaProgresar({ source: "machine_generated", nivel: 5, semilla: SUYA_N10 }, { niveles: [] })).toBe(false);
  });
});

describe("conSusSemillas", () => {
  const fila = (id: number, nivel: number, source: string, parent: number | null = null, zona = 6): FilaConPadre => ({
    workoutId: id,
    variationIndex: 1,
    source,
    levelId: 100 + nivel,
    nivel,
    disciplineId: 1,
    zoneId: zona,
    objectiveId: 3,
    parentWorkoutId: parent,
  });

  it("resuelve el padre de OTRO nivel de la misma celda, y nada más", () => {
    const index = [
      fila(1, 10, "coach_imported"),
      fila(2, 5, "machine_generated", 1), // derivada de su N10
      fila(3, 5, "machine_generated", 2), // variación del mismo nivel
      fila(4, 5, "machine_generated", 99), // padre fuera del índice
      fila(5, 5, "machine_generated", 6), // padre de OTRA celda
      fila(6, 10, "coach_imported", null, 7),
    ];
    const r = conSusSemillas(index);
    expect(r[1]!.semilla).toEqual({ workoutId: 1, source: "coach_imported", levelId: 110, nivel: 10 });
    expect(r[2]!.semilla).toBeUndefined();
    expect(r[3]!.semilla).toBeUndefined();
    expect(r[4]!.semilla).toBeUndefined();
    expect(r[0]).toBe(index[0]);
  });

  it("sin coordenada, la misma familia", () => {
    const a: FilaConPadre = { workoutId: 1, levelId: 10, source: "coach_imported", familyId: "f" };
    const b: FilaConPadre = { workoutId: 2, levelId: 4, source: "machine_generated", familyId: "f", parentWorkoutId: 1 };
    const c: FilaConPadre = { workoutId: 3, levelId: 4, source: "machine_generated", familyId: "g", parentWorkoutId: 1 };
    const r = conSusSemillas([a, b, c]);
    expect(r[1]!.semilla?.workoutId).toBe(1);
    expect(r[2]!.semilla).toBeUndefined();
  });
});

describe("la progresión en N1–N9 avanza por lo derivado de su escalera", () => {
  // N5: su peldaño en el 1 y dos derivadas de su N10 que suben +25 % cada una.
  const n5 = [
    p(5, 1, 1200, "coach_imported"),
    p(5, 2, 1500, "machine_generated", SUYA_N10),
    p(5, 3, 1875, "machine_generated", SUYA_N10),
  ];
  const sueltas = n5.map((x) => (x.source === "machine_generated" ? { ...x, semilla: null } : x));

  it("siguientePeldano sube por la derivada", () => {
    expect(siguientePeldano({ escalera: n5, desde: 501 })).toMatchObject({ workoutId: 502, eje: "volumen" });
    expect(siguientePeldano({ escalera: sueltas, desde: 501 }).eje).toBe("ninguno");
  });

  it("peldanoDeLaSemana: sube en vez de quedarse en «repite_sin_suyos»", () => {
    const args = { base: 501, descarga: false, zona: "Z4" } as const;
    expect(peldanoDeLaSemana({ ...args, escalera: n5, pasos: 1 })).toMatchObject({ workoutId: 502, estado: "sube" });
    expect(peldanoDeLaSemana({ ...args, escalera: n5, pasos: 2 })).toMatchObject({ workoutId: 503, estado: "sube" });
    expect(peldanoDeLaSemana({ ...args, escalera: n5, pasos: 3 })).toMatchObject({
      workoutId: 503,
      estado: "repite_fin_de_escalera",
    });
    // Sin semilla (lo de antes del relleno), lo mismo que hasta hoy.
    expect(peldanoDeLaSemana({ ...args, escalera: sueltas, pasos: 1 })).toMatchObject({
      workoutId: 501,
      estado: "repite_sin_suyos",
    });
    // Con el parámetro vacío, también.
    expect(peldanoDeLaSemana({ ...args, escalera: n5, pasos: 1, derivados: { niveles: [] } })?.estado).toBe("repite_sin_suyos");
  });

  it("la descarga baja por la derivada", () => {
    const r = peldanoDeLaSemana({ escalera: n5, base: 503, pasos: 0, descarga: true, zona: "Z4", factorDescarga: 0.8 });
    expect(r).toMatchObject({ workoutId: 502, estado: "descarga" });
  });

  it("el motor y la partida ven un nivel sin nada suyo pero con derivadas de su N10", () => {
    const soloDerivadas = n5.slice(1);
    expect(peldanoDePartida({ escalera: soloDerivadas, fase: "base" })).toBe(502);
    expect(peldanoDePartida({ escalera: soloDerivadas.map((x) => ({ ...x, semilla: null })), fase: "base" })).toBeNull();
    expect(
      peldanoDelMotor({ escalera: soloDerivadas, cursor: 502, descarga: false, fase: "peak", factorDescarga: 0.7 }),
    ).toMatchObject({ workoutId: 503, eje: "volumen" });
  });
});

describe("loadCatalogIndex trae la semilla y el número del nivel", () => {
  it("una derivada de N5 con su semilla en N10 sale contando para progresar", async () => {
    const { loadCatalogIndex } = await import("./assign-catalog-workouts");
    const bloque = (nivel: number) => ({
      discipline_id: 1,
      zone_id: 6,
      objective_id: 3,
      level_id: 100 + nivel,
      estimated_tss: null,
      family_id: null,
      athlete_levels: { n: nivel },
    });
    const filas = [
      { id: 1, block_id: 10, variation_index: 1, source: "coach_imported", parent_workout_id: null, workout_blocks: bloque(10) },
      { id: 2, block_id: 5, variation_index: 1, source: "machine_generated", parent_workout_id: 1, workout_blocks: bloque(5) },
      { id: 3, block_id: 5, variation_index: 2, source: "machine_generated", parent_workout_id: null, workout_blocks: bloque(5) },
    ];
    const q = {
      select: () => q,
      not: () => q,
      order: () => q,
      range: () => q,
      then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: filas, error: null }).then(ok),
    };
    const supabase = { from: () => q } as unknown as Parameters<typeof loadCatalogIndex>[0];
    const index = await loadCatalogIndex(supabase, new Map([[6, "Z6"]]));
    const porId = new Map(index.map((r) => [r.workoutId, r]));
    expect(porId.get(2)).toMatchObject({ nivel: 5, parentWorkoutId: 1, semilla: { workoutId: 1, nivel: 10 } });
    expect(cuentaParaProgresar(porId.get(2)!)).toBe(true);
    expect(cuentaParaProgresar(porId.get(3)!)).toBe(false);
  });
});
