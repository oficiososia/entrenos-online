import { describe, expect, it } from "vitest";

import { STRENGTH_LADDER } from "../periodization/strength-volume";
import { strengthExerciseByCode } from "./catalog";
import {
  buildStrengthSession,
  formatStrengthItem,
  strengthPhaseForMotorPhase,
  strengthPhaseLabel,
} from "./session-plan";

describe("strengthPhaseForMotorPhase", () => {
  it("base temprana es adaptacion anatomica; base tardia es fuerza maxima", () => {
    expect(strengthPhaseForMotorPhase("base")).toBe("aa");
    expect(strengthPhaseForMotorPhase("base", 0)).toBe("aa");
    expect(strengthPhaseForMotorPhase("base", 1)).toBe("mxs");
    expect(strengthPhaseForMotorPhase("base", 3)).toBe("mxs");
  });

  it("construccion pasa de fuerza maxima a conversion", () => {
    expect(strengthPhaseForMotorPhase("build", 0)).toBe("mxs");
    expect(strengthPhaseForMotorPhase("build", 1)).toBe("conversion");
  });

  it("pico es conversion; carrera y taper son mantenimiento", () => {
    expect(strengthPhaseForMotorPhase("peak")).toBe("conversion");
    expect(strengthPhaseForMotorPhase("race")).toBe("mantenimiento");
    expect(strengthPhaseForMotorPhase("taper")).toBe("mantenimiento");
  });

  it("transicion vuelve a adaptacion anatomica", () => {
    expect(strengthPhaseForMotorPhase("recovery")).toBe("aa");
  });
});

describe("buildStrengthSession — la invariante del %1RM", () => {
  it("SOLO el regimen `carga` lleva pct1rm; el resto es null, nunca 0", () => {
    for (const phase of ["aa", "mxs", "conversion", "mantenimiento"] as const) {
      for (const item of buildStrengthSession(phase)) {
        if (item.regimen === "carga") {
          expect(item.pct1rm, `${item.exerciseCode} en ${phase}`).toBeGreaterThan(0);
        } else {
          expect(item.pct1rm, `${item.exerciseCode} en ${phase} no debe llevar %`).toBeNull();
        }
      }
    }
  });

  it("el regimen `tiempo` lleva segundos y no repeticiones", () => {
    const items = buildStrengthSession("mxs").filter((i) => i.regimen === "tiempo");
    expect(items.length).toBeGreaterThan(0);
    for (const i of items) {
      expect(i.durationS).toBeGreaterThan(0);
      expect(i.reps).toBeNull();
    }
  });

  it("los regimenes con repeticiones no llevan duracion", () => {
    for (const phase of ["aa", "mxs", "conversion", "mantenimiento"] as const) {
      for (const i of buildStrengthSession(phase)) {
        if (i.regimen !== "tiempo") {
          expect(i.reps, `${i.exerciseCode}`).toBeGreaterThan(0);
          expect(i.durationS).toBeNull();
        }
      }
    }
  });
});

describe("buildStrengthSession — la forma por fase", () => {
  it("adaptacion anatomica es un circuito largo y ligero", () => {
    const items = buildStrengthSession("aa", { maxPriority: 3 });
    expect(items.length).toBeGreaterThanOrEqual(6);
    // Carga ligera: la banda AA de la doctrina es 40-60%.
    for (const i of items.filter((x) => x.regimen === "carga")) {
      expect(i.pct1rm!).toBeGreaterThanOrEqual(40);
      expect(i.pct1rm!).toBeLessThanOrEqual(60);
    }
  });

  it("fuerza maxima es una sesion corta y pesada", () => {
    const items = buildStrengthSession("mxs");
    expect(items.length).toBeLessThanOrEqual(4);
    for (const i of items.filter((x) => x.regimen === "carga")) {
      expect(i.pct1rm!).toBeGreaterThanOrEqual(65);
    }
  });

  it("mantenimiento recorta a lo minimo sin bajar la carga (Spiering 2021)", () => {
    const items = buildStrengthSession("mantenimiento", { stepIndex: 2 });
    expect(items.length).toBeLessThanOrEqual(2);
    const principal = items.find((i) => i.principal)!;
    // La regla critica del taper: baja el VOLUMEN, no la carga.
    expect(principal.pct1rm).toBe(80);
  });

  it("en conversion la pliometria va primera (musculo fresco)", () => {
    const items = buildStrengthSession("conversion");
    expect(items[0]!.regimen).toBe("contactos");
  });
});

describe("buildStrengthSession — la escalera medida manda en el principal", () => {
  it("el principal de fuerza maxima toma el peldano de STRENGTH_LADDER, sin tocarlo", () => {
    for (let step = 0; step < STRENGTH_LADDER.length; step++) {
      const principal = buildStrengthSession("mxs", { stepIndex: step }).find((i) => i.principal)!;
      const rung = STRENGTH_LADDER[step]!;
      expect(principal.sets).toBe(rung.sets);
      expect(principal.reps).toBe(rung.reps);
      expect(principal.pct1rm).toBe(rung.pct1rm);
      expect(principal.restS).toBe(rung.restS);
    }
  });

  it("el peldano se ACOTA fuera de rango, no cicla ni retrocede", () => {
    const alto = buildStrengthSession("mxs", { stepIndex: 99 }).find((i) => i.principal)!;
    const ultimo = STRENGTH_LADDER[STRENGTH_LADDER.length - 1]!;
    expect(alto.pct1rm).toBe(ultimo.pct1rm);

    const bajo = buildStrengthSession("mxs", { stepIndex: -5 }).find((i) => i.principal)!;
    expect(bajo.pct1rm).toBe(STRENGTH_LADDER[0]!.pct1rm);
  });

  it("en adaptacion anatomica el principal NO usa la escalera (arranca en 65%, fuera de banda)", () => {
    const principal = buildStrengthSession("aa", { stepIndex: 2 }).find((i) => i.principal)!;
    expect(principal.pct1rm).toBeLessThanOrEqual(60);
  });
});

describe("buildStrengthSession — rotacion del principal en la semana", () => {
  it("la primera sesion carga rodilla y la segunda cadera", () => {
    const s0 = buildStrengthSession("mxs", { sessionIndexInWeek: 0 }).find((i) => i.principal)!;
    const s1 = buildStrengthSession("mxs", { sessionIndexInWeek: 1 }).find((i) => i.principal)!;
    expect(strengthExerciseByCode(s0.exerciseCode)!.pattern).toBe("rodilla_dominante");
    expect(strengthExerciseByCode(s1.exerciseCode)!.pattern).toBe("cadera_dominante");
    expect(s0.exerciseCode).not.toBe(s1.exerciseCode);
  });

  it("la tercera sesion vuelve a rodilla", () => {
    const s2 = buildStrengthSession("mxs", { sessionIndexInWeek: 2 }).find((i) => i.principal)!;
    expect(strengthExerciseByCode(s2.exerciseCode)!.pattern).toBe("rodilla_dominante");
  });
});

describe("buildStrengthSession — determinismo e idempotencia", () => {
  it("la misma entrada da siempre la misma sesion", () => {
    const a = buildStrengthSession("mxs", { stepIndex: 1, sessionIndexInWeek: 1 });
    const b = buildStrengthSession("mxs", { stepIndex: 1, sessionIndexInWeek: 1 });
    expect(a).toEqual(b);
  });

  it("no repite ejercicio dentro de una sesion", () => {
    for (const phase of ["aa", "mxs", "conversion", "mantenimiento"] as const) {
      const codes = buildStrengthSession(phase, { maxPriority: 3 }).map((i) => i.exerciseCode);
      expect(new Set(codes).size, `${phase} repite ejercicio`).toBe(codes.length);
    }
  });

  it("el orden `ord` es 1..n sin huecos", () => {
    const items = buildStrengthSession("aa", { maxPriority: 3 });
    expect(items.map((i) => i.ord)).toEqual(items.map((_, idx) => idx + 1));
  });

  it("por defecto no prescribe P3 (catalogo amplio, prescripcion estrecha)", () => {
    for (const i of buildStrengthSession("aa")) {
      expect(strengthExerciseByCode(i.exerciseCode)!.priority).toBeLessThanOrEqual(2);
    }
  });
});

describe("buildStrengthSession — material del atleta", () => {
  it("sin barra el principal cae en la prensa, no se queda vacia la sesion", () => {
    const items = buildStrengthSession("mxs", {
      availableEquipment: ["maquina", "mancuernas"],
    });
    expect(items.length).toBeGreaterThan(0);
    const principal = items.find((i) => i.principal);
    expect(principal?.exerciseCode).toBe("prensa_piernas");
  });

  it("sin nada de material la sesion sigue existiendo (peso corporal)", () => {
    const items = buildStrengthSession("mxs", { availableEquipment: [], maxPriority: 3 });
    expect(items.length).toBeGreaterThan(0);
    for (const i of items) {
      expect(strengthExerciseByCode(i.exerciseCode)!.equipment).toBe("ninguno");
    }
  });
});

describe("formatStrengthItem — el formato del entrenador", () => {
  it("carga: series x reps ~%1RM. R:descanso", () => {
    const principal = buildStrengthSession("mxs", { stepIndex: 2 }).find((i) => i.principal)!;
    expect(formatStrengthItem(principal)).toBe("Sentadilla trasera — 4 x 5 ~80% 1RM. R:2m30");
  });

  it("tiempo: series x segundos, sin %", () => {
    const iso = buildStrengthSession("mxs").find((i) => i.regimen === "tiempo")!;
    expect(formatStrengthItem(iso)).toMatch(/^Plancha .* — 3 x 45s\. R:1m$/);
    expect(formatStrengthItem(iso)).not.toContain("1RM");
  });

  it("contactos: series x saltos, sin %", () => {
    const plio = buildStrengthSession("conversion").find((i) => i.regimen === "contactos")!;
    expect(formatStrengthItem(plio)).not.toContain("1RM");
    expect(formatStrengthItem(plio)).toMatch(/ — 4 x 6\. R:/);
  });
});

describe("strengthPhaseLabel", () => {
  it("da una etiqueta legible por fase", () => {
    expect(strengthPhaseLabel("aa")).toBe("Adaptacion anatomica");
    expect(strengthPhaseLabel("mxs")).toBe("Fuerza maxima");
    expect(strengthPhaseLabel("mantenimiento")).toBe("Mantenimiento");
  });
});
