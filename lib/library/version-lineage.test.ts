import { describe, it, expect } from "vitest";

import {
  asWorkoutSource,
  badgeForSource,
  esDeMaquina,
  esDelEntrenador,
  resolveLineages,
  hasVersionLineage,
  WORKOUT_SOURCES,
  SOURCE_FAMILY,
  type LineageInput,
} from "@/lib/library/version-lineage";

describe("asWorkoutSource", () => {
  it("acepta los 7 orígenes del vocabulario", () => {
    for (const s of WORKOUT_SOURCES) expect(asWorkoutSource(s)).toBe(s);
  });

  it("traduce el vocabulario heredado que sigue vivo en BD", () => {
    // Las 37 filas con 'coach' NO se teclearon en la app: 10 las puso una
    // migración de siembra y 27 dos scripts de eval. Por eso `coach_imported`.
    expect(asWorkoutSource("coach")).toBe("coach_imported");
    expect(asWorkoutSource("voice")).toBe("coach_dictated");
    expect(asWorkoutSource("llm_variation")).toBe("machine_generated");
  });

  it("NULL ya no es 'del entrenador': es 'unknown'", () => {
    // La regresión que este test existe para impedir. Mientras NULL significó
    // «suyo», 90 filas sembradas por dos migraciones pasaron por suyas.
    expect(asWorkoutSource(null)).toBe("unknown");
    expect(asWorkoutSource(undefined)).toBe("unknown");
    expect(asWorkoutSource("cualquier_cosa")).toBe("unknown");
  });
});

describe("esDelEntrenador / esDeMaquina — la única definición de «suyo»", () => {
  it("es true solo para lo que salió de su cabeza", () => {
    expect(esDelEntrenador("coach_authored")).toBe(true);
    expect(esDelEntrenador("coach_dictated")).toBe(true);
    expect(esDelEntrenador("coach_imported")).toBe(true);
    // Los valores viejos que siguen vivos se traducen antes de decidir.
    expect(esDelEntrenador("coach")).toBe(true);
    expect(esDelEntrenador("voice")).toBe(true);
  });

  it("lo que él guarda tal cual (coach_approved) es SUYO: su decisión del 15-oct", () => {
    // Una derivada que guarda sin tocar entra en sus diez como suya. La
    // diferencia con escribirla se queda en la etiqueta, no en «de quién es».
    expect(esDelEntrenador("coach_approved")).toBe(true);
    expect(esDeMaquina("coach_approved")).toBe(false);
    expect(badgeForSource("coach_approved").label).toBe("Aprobado");
  });

  it("es false para máquina y para lo desconocido: su «el resto son variaciones hechas con IA»", () => {
    for (const s of ["machine_generated", "machine_composed", "llm_variation", "unknown", null, undefined, "cualquier_cosa"]) {
      expect(esDelEntrenador(s), String(s)).toBe(false);
    }
  });

  it("esDeMaquina es exactamente su contrario, para cada origen", () => {
    for (const s of [...WORKOUT_SOURCES, "coach", "voice", "llm_variation", null, undefined]) {
      expect(esDeMaquina(s), String(s)).toBe(!esDelEntrenador(s));
    }
  });
});

describe("badgeForSource", () => {
  it("SIEMPRE devuelve un badge: ninguna fila se pinta sin procedencia", () => {
    for (const s of WORKOUT_SOURCES) {
      expect(badgeForSource(s).label.length).toBeGreaterThan(0);
    }
    expect(badgeForSource(null).label).toBe("Sin determinar");
    expect(badgeForSource("histórico").label).toBe("Sin determinar");
  });

  it("lo desconocido se pinta como problema, no como neutro", () => {
    // Si `unknown` se pintara gris, volvería a leerse como "base = suyo".
    expect(badgeForSource(null).variant).toBe("destructive");
  });

  it("distingue en pantalla escrito de aprobado", () => {
    expect(badgeForSource("coach_authored").label).not.toBe(
      badgeForSource("coach_approved").label,
    );
  });

  it("cada origen del vocabulario tiene familia", () => {
    for (const s of WORKOUT_SOURCES) expect(SOURCE_FAMILY[s]).toBeTruthy();
  });
});

describe("resolveLineages", () => {
  it("resuelve el variation_index del padre vía parent_workout_id", () => {
    const workouts: LineageInput[] = [
      { id: 10, variation_index: 1, parent_workout_id: null, source: "coach_authored" },
      { id: 11, variation_index: 2, parent_workout_id: 10, source: "machine_generated" },
      { id: 12, variation_index: 3, parent_workout_id: 11, source: "coach_dictated" },
    ];
    const map = resolveLineages(workouts);

    expect(map.get(10)?.badge.label).toBe("Suyo");
    expect(map.get(10)?.parentVariationIndex).toBeNull();
    expect(map.get(11)?.parentVariationIndex).toBe(1);
    expect(map.get(11)?.badge.label).toBe("Máquina");
    expect(map.get(12)?.parentVariationIndex).toBe(2);
    expect(map.get(12)?.badge.label).toBe("Suyo · dictado");
  });

  it("padre inexistente → parentVariationIndex null pero conserva el id", () => {
    const workouts: LineageInput[] = [
      { id: 20, variation_index: 1, parent_workout_id: 999, source: "coach_approved" },
    ];
    const map = resolveLineages(workouts);
    expect(map.get(20)?.parentVariationIndex).toBeNull();
    expect(map.get(20)?.parentWorkoutId).toBe(999);
    expect(map.get(20)?.badge.label).toBe("Aprobado");
  });
});

describe("hasVersionLineage", () => {
  it("false cuando TODO lo escribió el entrenador y nada deriva de nada", () => {
    const workouts: LineageInput[] = [
      { id: 1, variation_index: 1, parent_workout_id: null, source: "coach_authored" },
      { id: 2, variation_index: 2, parent_workout_id: null, source: "coach_imported" },
    ];
    expect(hasVersionLineage(workouts)).toBe(false);
  });

  it("true cuando hay filas con `source` NULL — antes daba false", () => {
    // El cambio de criterio: NULL dejó de ser "base tranquila". Una pieza
    // entera sin procedencia es exactamente lo que hay que enseñar.
    const workouts: LineageInput[] = [
      { id: 1, variation_index: 1, parent_workout_id: null, source: null },
    ];
    expect(hasVersionLineage(workouts)).toBe(true);
  });

  it("true cuando hay algo de máquina", () => {
    const workouts: LineageInput[] = [
      { id: 1, variation_index: 1, parent_workout_id: null, source: "machine_composed" },
    ];
    expect(hasVersionLineage(workouts)).toBe(true);
  });

  it("true cuando hay parent_workout_id", () => {
    const workouts: LineageInput[] = [
      { id: 1, variation_index: 1, parent_workout_id: null, source: "coach_authored" },
      { id: 2, variation_index: 2, parent_workout_id: 1, source: "coach_authored" },
    ];
    expect(hasVersionLineage(workouts)).toBe(true);
  });

  it("false para lista vacía", () => {
    expect(hasVersionLineage([])).toBe(false);
  });
});
