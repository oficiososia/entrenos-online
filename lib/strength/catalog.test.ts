import { describe, expect, it } from "vitest";

import {
  STRENGTH_CATALOG,
  STRENGTH_PHASES,
  strengthExerciseByCode,
  strengthExercisesForPhase,
} from "./catalog";

describe("STRENGTH_CATALOG", () => {
  it("los codes son unicos (son la clave del seed)", () => {
    const codes = STRENGTH_CATALOG.map((e) => e.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("todo ejercicio sirve al menos a una fase", () => {
    for (const e of STRENGTH_CATALOG) {
      expect(e.phases.length, `${e.code} no sirve a ninguna fase`).toBeGreaterThan(0);
    }
  });

  it("toda fase tiene ejercicios (ninguna se queda sin sesion posible)", () => {
    for (const phase of STRENGTH_PHASES) {
      expect(strengthExercisesForPhase(phase).length, `fase ${phase} vacia`).toBeGreaterThan(0);
    }
  });

  it("cubre los patrones que la doctrina nombra como P1 de triatlon", () => {
    const p1 = STRENGTH_CATALOG.filter((e) => e.priority === 1);
    const patterns = new Set(p1.map((e) => e.pattern));
    // Tren inferior (bici + carrera), pliometria (economia de carrera) y core.
    expect(patterns).toContain("rodilla_dominante");
    expect(patterns).toContain("cadera_dominante");
    expect(patterns).toContain("pliometria");
    expect(patterns).toContain("core");
  });

  it("el seco de natacion es P3 por doctrina, nunca P1", () => {
    const seco = STRENGTH_CATALOG.filter((e) => e.pattern === "natacion_seco");
    expect(seco.length).toBeGreaterThan(0);
    for (const e of seco) expect(e.priority).toBe(3);
  });

  it("la pliometria nunca es de regimen carga (no lleva %1RM)", () => {
    for (const e of STRENGTH_CATALOG.filter((x) => x.pattern === "pliometria")) {
      expect(e.regimen, `${e.code} deberia ser contactos`).toBe("contactos");
    }
  });

  it("el core nunca es de regimen carga", () => {
    for (const e of STRENGTH_CATALOG.filter((x) => x.pattern === "core")) {
      expect(["tiempo", "reps"]).toContain(e.regimen);
    }
  });

  it("el peso muerto no entra en conversion (carga excentrica)", () => {
    expect(strengthExerciseByCode("peso_muerto")!.phases).not.toContain("conversion");
    expect(strengthExerciseByCode("peso_muerto_rumano")!.phases).not.toContain("conversion");
  });
});

describe("strengthExercisesForPhase", () => {
  it("filtra por material: sin barra no hay sentadilla trasera", () => {
    const sinBarra = strengthExercisesForPhase("mxs", {
      availableEquipment: ["mancuernas", "maquina"],
    });
    expect(sinBarra.map((e) => e.code)).not.toContain("sentadilla_trasera");
    // La prensa sigue disponible: es la alternativa documentada.
    expect(sinBarra.map((e) => e.code)).toContain("prensa_piernas");
  });

  it("los ejercicios sin material (`ninguno`) siempre estan disponibles", () => {
    const nada = strengthExercisesForPhase("mxs", { availableEquipment: [] });
    expect(nada.length).toBeGreaterThan(0);
    for (const e of nada) expect(e.equipment).toBe("ninguno");
  });

  it("filtra por prioridad maxima", () => {
    const soloP1 = strengthExercisesForPhase("aa", { maxPriority: 1 });
    for (const e of soloP1) expect(e.priority).toBe(1);
  });

  it("filtra por patron", () => {
    const core = strengthExercisesForPhase("aa", { pattern: "core" });
    expect(core.length).toBeGreaterThan(0);
    for (const e of core) expect(e.pattern).toBe("core");
  });
});
