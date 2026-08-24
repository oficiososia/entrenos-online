import { describe, it, expect } from "vitest";

import {
  computeWorkoutHardnessPatch,
  classifyProgressionMechanic,
  computeLadderMechanic,
  workoutHardnessPatchesEqual,
  ladderMechanicResultsEqual,
} from "@/lib/workouts/hardness-metrics";
import { measureHardness, type HardnessMetrics } from "@/lib/workouts/hardness";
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

function continuous(seconds: number, zone = "Z4"): WorkoutStructure {
  return {
    version: 1,
    steps: [{ type: "interval", duration_s: seconds, target: { zone } }],
  } as WorkoutStructure;
}

/** Fixture directo de HardnessMetrics — para aislar computeLadderMechanic de measureHardness. */
function fx(overrides: Partial<HardnessMetrics>): HardnessMetrics {
  return {
    unit: "s",
    densityReliable: true,
    zoneSeconds: 100,
    recoverySeconds: 50,
    offZoneSeconds: 0,
    longestBoutSeconds: 50,
    pieces: 2,
    piezasDeTrabajo: 2,
    descansosAbiertos: 0,
    recoveryDerivedSeconds: 0,
    density: 0.5,
    continuity: 0.5,
    effectivePieces: 2,
    shapeContinuity: 0.5,
    hardness: 0.5,
    measurable: true,
    ...overrides,
  };
}

describe("computeWorkoutHardnessPatch", () => {
  it("estructura medible: el patch refleja EXACTAMENTE lo que devuelve measureHardness", () => {
    const structure = repeatStructure(8, 180, 60);
    const m = measureHardness(structure);
    const patch = computeWorkoutHardnessPatch(structure);

    expect(patch.measure_unit).toBe(m.unit);
    expect(patch.zone_amount).toBe(m.zoneSeconds);
    expect(patch.recovery_amount).toBe(m.recoverySeconds);
    expect(patch.longest_bout).toBe(m.longestBoutSeconds);
    expect(patch.pieces).toBe(m.pieces);
    expect(patch.density).toBe(m.density);
    expect(patch.continuity).toBe(m.continuity);
    expect(patch.hardness).toBe(m.hardness);
  });

  it("SIEMPRE fija metrics_computed_at, incluso para una estructura medible", () => {
    const before = Date.now();
    const patch = computeWorkoutHardnessPatch(continuous(600));
    const computedAt = new Date(patch.metrics_computed_at).getTime();
    expect(computedAt).toBeGreaterThanOrEqual(before);
    expect(computedAt).toBeLessThanOrEqual(Date.now());
  });

  it("no medible (null): todas las columnas de métrica salen NULL, pero metrics_computed_at SÍ se fija", () => {
    const patch = computeWorkoutHardnessPatch(null);
    expect(patch.measure_unit).toBeNull();
    expect(patch.zone_amount).toBeNull();
    expect(patch.recovery_amount).toBeNull();
    expect(patch.longest_bout).toBeNull();
    expect(patch.pieces).toBeNull();
    expect(patch.density).toBeNull();
    expect(patch.continuity).toBeNull();
    expect(patch.hardness).toBeNull();
    expect(patch.metrics_computed_at).toBeTruthy();
    expect(() => new Date(patch.metrics_computed_at).toISOString()).not.toThrow();
  });

  it("no medible (estructura vacía): mismo resultado que null — honesto, no un cero falso", () => {
    const patch = computeWorkoutHardnessPatch({ version: 1, steps: [] } as WorkoutStructure);
    expect(patch.density).toBeNull();
    expect(patch.hardness).toBeNull();
    expect(patch.metrics_computed_at).toBeTruthy();
  });

  it("series por distancia (metros): measure_unit='m' y las columnas se llenan igual", () => {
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
    const patch = computeWorkoutHardnessPatch(porMetros);
    expect(patch.measure_unit).toBe("m");
    expect(patch.zone_amount).toBe(4000);
    expect(patch.recovery_amount).toBe(800);
    expect(patch.pieces).toBe(8);
  });

  it("cellZone atraviesa hasta la medida: 18x50 c/1' se mide con la celda y no sin ella (P0-5)", () => {
    const sinZona: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 18,
          children: [{ type: "interval", distance_m: 50, send_off_s: 60 }],
        },
      ],
    } as WorkoutStructure;

    const aSecas = computeWorkoutHardnessPatch(sinZona);
    expect(aSecas.hardness).toBeNull(); // sin celda declarada, honesto: no medible

    const conCelda = computeWorkoutHardnessPatch(sinZona, { cellZone: "Z7" });
    expect(conCelda.measure_unit).toBe("m");
    expect(conCelda.zone_amount).toBe(900);
    expect(conCelda.pieces).toBe(18);
    expect(conCelda.longest_bout).toBe(50);
    expect(conCelda.hardness).toBeCloseTo(1 / 18, 6);
  });
});

describe("classifyProgressionMechanic", () => {
  it("ninguna dimensión se mueve (recorrido < 0.02 en ambas) → plana", () => {
    expect(classifyProgressionMechanic([0.6, 0.61, 0.6], [0.3, 0.3, 0.31])).toBe("plana");
  });

  it("densidad se mueve mucho más que continuidad (rd > rc*1.5) → densidad", () => {
    // rd = 0.86-0.60 = 0.26; rc ~ 0 → 0.26 > 0*1.5
    expect(classifyProgressionMechanic([0.6, 0.7, 0.86], [0.15, 0.15, 0.15])).toBe("densidad");
  });

  it("continuidad se mueve mucho más que densidad (rc > rd*1.5) → consolidacion", () => {
    expect(classifyProgressionMechanic([0.5, 0.5, 0.5], [0.11, 0.5, 1.0])).toBe("consolidacion");
  });

  it("ambas se mueven de forma parecida → mixta", () => {
    // rd = 0.2, rc = 0.25 → ninguna supera 1.5x a la otra.
    expect(classifyProgressionMechanic([0.5, 0.6, 0.7], [0.2, 0.3, 0.45])).toBe("mixta");
  });

  it("arrays vacíos no rompen (recorrido 0,0 → plana)", () => {
    expect(classifyProgressionMechanic([], [])).toBe("plana");
  });

  it("reproduce la mecánica real de la escalera de DENSIDAD del Excel del coach (8x3' r=2'→30\")", () => {
    // La misma escalera de hardness.test.ts: el trabajo en zona no cambia, se
    // estrangula el descanso. Debe clasificar como "densidad".
    const restStops = [120, 110, 100, 90, 80, 70, 60, 50, 40, 30];
    const metrics = restStops.map((rest) => measureHardness(repeatStructure(8, 180, rest)));
    const mechanic = classifyProgressionMechanic(
      metrics.map((m) => m.density),
      metrics.map((m) => m.continuity),
    );
    expect(mechanic).toBe("densidad");
  });

  it("reproduce la mecánica real de la escalera de CONSOLIDACIÓN (9x2'→...→18' seguidos)", () => {
    const metrics = [
      measureHardness(repeatStructure(9, 120, 60)),
      measureHardness(repeatStructure(6, 180, 60)),
      measureHardness(repeatStructure(3, 360, 60)),
      measureHardness(repeatStructure(2, 540, 60)),
      measureHardness(continuous(1080)),
    ];
    const mechanic = classifyProgressionMechanic(
      metrics.map((m) => m.density),
      metrics.map((m) => m.continuity),
    );
    expect(mechanic).toBe("consolidacion");
  });
});

describe("computeLadderMechanic", () => {
  it("menos de 2 peldaños medibles → null (0 medibles)", () => {
    expect(computeLadderMechanic([])).toBeNull();
  });

  it("menos de 2 peldaños medibles → null (1 medible entre varios no medibles)", () => {
    const metrics = [fx({ measurable: false }), fx({}), fx({ measurable: false })];
    expect(computeLadderMechanic(metrics)).toBeNull();
  });

  it("con 2+ medibles calcula mecánica y span", () => {
    const metrics = [
      fx({ density: 0.6, continuity: 0.11, hardness: 0.2 }),
      fx({ density: 0.86, continuity: 0.11, hardness: 0.4 }),
    ];
    const result = computeLadderMechanic(metrics);
    expect(result).not.toBeNull();
    expect(result!.mechanic).toBe("densidad");
    expect(result!.hardnessSpan).toBeCloseTo(0.2, 6);
  });

  it("ignora filas no medibles intercaladas (no contaminan el recorrido con un 0 falso)", () => {
    const conTrampa: HardnessMetrics[] = [
      fx({ density: 0.6, continuity: 0.11, hardness: 0.2 }),
      fx({ measurable: false, density: 0, continuity: 0, hardness: 0 }),
      fx({ density: 0.86, continuity: 0.11, hardness: 0.4 }),
    ];
    const sinTrampa: HardnessMetrics[] = [
      fx({ density: 0.6, continuity: 0.11, hardness: 0.2 }),
      fx({ density: 0.86, continuity: 0.11, hardness: 0.4 }),
    ];
    expect(computeLadderMechanic(conTrampa)).toEqual(computeLadderMechanic(sinTrampa));
  });

  it("hardnessSpan es DEL PRIMERO AL ÚLTIMO (con signo), no el recorrido max-min", () => {
    // Pica en el peldaño intermedio y descarga de vuelta casi al punto de
    // partida (doctrina: la escalera termina con freno). El span first→last
    // debe salir CERCA DE 0 (delata que no progresa neto) aunque la mecánica
    // sí se movió mucho en el medio.
    const metrics = [
      fx({ density: 0.5, continuity: 0.2, hardness: 0.3 }),
      fx({ density: 0.9, continuity: 0.9, hardness: 0.9 }), // pico
      fx({ density: 0.5, continuity: 0.25, hardness: 0.32 }), // descarga
    ];
    const result = computeLadderMechanic(metrics);
    expect(result).not.toBeNull();
    expect(result!.hardnessSpan).toBeCloseTo(0.02, 6); // 0.32 - 0.3, no 0.9-0.3
  });

  it("escalera real ordenada (measureHardness end-to-end): span positivo, mecánica densidad", () => {
    const restStops = [120, 90, 60, 30];
    const metrics = restStops.map((rest) => measureHardness(repeatStructure(8, 180, rest)));
    const result = computeLadderMechanic(metrics);
    expect(result).not.toBeNull();
    expect(result!.mechanic).toBe("densidad");
    expect(result!.hardnessSpan).toBeGreaterThan(0);
  });
});

describe("workoutHardnessPatchesEqual", () => {
  it("un patch consigo mismo es igual (ignora metrics_computed_at)", () => {
    const structure = repeatStructure(8, 180, 60);
    const a = computeWorkoutHardnessPatch(structure);
    // Simula que se recalculó más tarde: mismo contenido, otro timestamp.
    const b = { ...computeWorkoutHardnessPatch(structure), metrics_computed_at: "2099-01-01T00:00:00.000Z" };
    expect(workoutHardnessPatchesEqual(a, b)).toBe(true);
  });

  it("tolera ruido de punto flotante por debajo del epsilon", () => {
    const a = computeWorkoutHardnessPatch(repeatStructure(8, 180, 60));
    const b = { ...a, density: a.density! + 1e-12, hardness: a.hardness! - 1e-12 };
    expect(workoutHardnessPatchesEqual(a, b)).toBe(true);
  });

  it("detecta una diferencia real (por encima del epsilon)", () => {
    const a = computeWorkoutHardnessPatch(repeatStructure(8, 180, 60));
    const b = { ...a, hardness: (a.hardness ?? 0) + 0.01 };
    expect(workoutHardnessPatchesEqual(a, b)).toBe(false);
  });

  it("dos NULL en la misma columna cuentan como iguales; NULL vs número no", () => {
    const nullPatch = computeWorkoutHardnessPatch(null);
    expect(workoutHardnessPatchesEqual(nullPatch, computeWorkoutHardnessPatch(null))).toBe(true);
    const measurable = computeWorkoutHardnessPatch(repeatStructure(8, 180, 60));
    expect(workoutHardnessPatchesEqual(nullPatch, measurable)).toBe(false);
  });
});

describe("ladderMechanicResultsEqual", () => {
  it("null contra null → iguales; null contra un resultado real → distintos", () => {
    expect(ladderMechanicResultsEqual(null, null)).toBe(true);
    expect(ladderMechanicResultsEqual(null, { mechanic: "densidad", hardnessSpan: 0.1 })).toBe(false);
  });

  it("mismo resultado (con ruido de punto flotante en el span) → iguales", () => {
    const a = { mechanic: "consolidacion" as const, hardnessSpan: 0.25 };
    const b = { mechanic: "consolidacion" as const, hardnessSpan: 0.25 + 1e-12 };
    expect(ladderMechanicResultsEqual(a, b)).toBe(true);
  });

  it("misma mecánica pero span distinto de verdad → distintos", () => {
    const a = { mechanic: "densidad" as const, hardnessSpan: 0.2 };
    const b = { mechanic: "densidad" as const, hardnessSpan: 0.3 };
    expect(ladderMechanicResultsEqual(a, b)).toBe(false);
  });

  it("mecánica distinta con el mismo span → distintos", () => {
    const a = { mechanic: "densidad" as const, hardnessSpan: 0.2 };
    const b = { mechanic: "mixta" as const, hardnessSpan: 0.2 };
    expect(ladderMechanicResultsEqual(a, b)).toBe(false);
  });
});
