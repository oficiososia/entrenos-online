import { describe, expect, it } from "vitest";

import { STRENGTH_LADDER } from "../periodization/strength-volume";
import { strengthExerciseByCode } from "./catalog";
import {
  STRENGTH_SLOT_VARIANTS,
  buildStrengthSession,
  buildStrengthSessionPlan,
  describeStrengthSession,
  formatStrengthItem,
  strengthPhaseForMotorPhase,
  strengthPhaseLabel,
  strengthPhaseShape,
  strengthSessionFormat,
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
    const items = buildStrengthSession("aa").filter((i) => i.regimen === "tiempo");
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

  it("fuerza maxima es SU sesion tipo: 5 ejercicios de cuerpo entero, todos a la dosis del peldano", () => {
    const items = buildStrengthSession("mxs");
    expect(items.length).toBe(5);
    for (const i of items.filter((x) => x.regimen === "carga")) {
      expect(i.pct1rm!).toBeGreaterThanOrEqual(65);
    }
  });

  it("mantenimiento recorta a lo minimo sin bajar la carga (Spiering 2021)", () => {
    const items = buildStrengthSession("mantenimiento", { stepIndex: 3 });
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
      // El descanso es el del FORMATO: entre ejercicios en circuito, entre
      // series en acumulado.
      expect(principal.restS).toBe(rung.format === "circuito" ? rung.circuitRestS : rung.restS);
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
  it("sin barra el principal cae en sus pasos profundos (mancuernas), no se queda vacia la sesion", () => {
    const items = buildStrengthSession("mxs", {
      availableEquipment: ["maquina", "mancuernas"],
    });
    expect(items.length).toBeGreaterThan(0);
    const principal = items.find((i) => i.principal);
    expect(principal?.exerciseCode).toBe("zancada_caminando");
    for (const i of items) {
      expect(strengthExerciseByCode(i.exerciseCode)!.equipment).not.toBe("barra");
    }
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
    const principal = buildStrengthSession("mxs", { stepIndex: 0 }).find((i) => i.principal)!;
    expect(formatStrengthItem(principal)).toBe("Sentadilla — 3 x 8 ~65% 1RM. R:1m30");
  });

  it("tiempo: series x segundos, sin %", () => {
    const iso = buildStrengthSession("aa").find((i) => i.regimen === "tiempo")!;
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

// ---------------------------------------------------------------------------
// La estructura del entrenador (corpus TrainingPeaks 2024-26)
// ---------------------------------------------------------------------------

const patternOf = (code: string) => strengthExerciseByCode(code)!.pattern;

describe("buildStrengthSessionPlan — SU sesion tipo", () => {
  it("bisagra/olimpico + empuje horizontal + rodilla + empuje vertical + traccion, en ese orden", () => {
    const items = buildStrengthSession("mxs", { stepIndex: 0 });
    expect(items.map((i) => patternOf(i.exerciseCode))).toEqual([
      "cadera_dominante",
      "empuje",
      "rodilla_dominante",
      "empuje",
      "traccion",
    ]);
    expect(items.map((i) => i.name)).toEqual([
      "Cargada",
      "Press de banca",
      "Sentadilla",
      "Press de hombro",
      "Dominadas",
    ]);
  });

  it("toda la estructura va a la dosis del titulo (las dominadas sin %)", () => {
    const plan = buildStrengthSessionPlan("mxs", { stepIndex: 3 });
    for (const i of plan.items) {
      expect(i.sets).toBe(4);
      expect(i.reps).toBe(5);
      expect(i.pct1rm).toBe(i.regimen === "carga" ? 80 : null);
    }
  });

  it("exactamente un principal, y rota rodilla/cadera con la sesion de la semana", () => {
    for (let s = 0; s < 4; s++) {
      const items = buildStrengthSession("mxs", { stepIndex: 1, sessionIndexInWeek: s });
      expect(items.filter((i) => i.principal)).toHaveLength(1);
    }
  });

  it("conversion: los saltos de longitud van ANTES y el peso muerto no entra", () => {
    for (let k = 0; k < 6; k++) {
      const plan = buildStrengthSessionPlan("conversion", { stepIndex: k });
      expect(plan.items[0]!.exerciseCode).toBe("saltos_longitud_max");
      expect(plan.items[0]!.tramo).toBe("antes");
      expect(plan.items.map((i) => i.exerciseCode)).not.toContain("peso_muerto");
    }
  });

  it("AA lleva su estructura en circuito + core al final, con la dosis ligera de doctrina", () => {
    const plan = buildStrengthSessionPlan("aa");
    expect(plan.format).toBe("circuito");
    expect(plan.items.at(-1)!.tramo).toBe("despues");
    expect(patternOf(plan.items.at(-1)!.exerciseCode)).toBe("core");
  });
});

describe("rotacion de variantes — determinista y sin repetir siempre lo mismo", () => {
  const firstOfSlot = (step: number, session: number, pattern: string) =>
    buildStrengthSession("mxs", { stepIndex: step, sessionIndexInWeek: session }).find(
      (i) => patternOf(i.exerciseCode) === pattern,
    )!.exerciseCode;

  it("la bisagra recorre cargada → peso muerto → hip thrust", () => {
    const seen = [0, 1, 2].map((s) => firstOfSlot(s, 0, "cadera_dominante"));
    expect(seen).toEqual(STRENGTH_SLOT_VARIANTS.bisagra);
  });

  it("la rodilla alterna sentadilla / pasos profundos y la traccion dominadas / remo dorsal", () => {
    const rodillas = new Set([0, 1, 2, 3].map((s) => firstOfSlot(s, 0, "rodilla_dominante")));
    expect(rodillas).toEqual(new Set(["sentadilla_trasera", "zancada_caminando"]));
    const tracciones = new Set([0, 1, 2, 3].map((s) => firstOfSlot(s, 0, "traccion")));
    expect(tracciones).toEqual(new Set(["dominada", "remo_barra"]));
  });

  it("las dos sesiones de una semana no son iguales", () => {
    const a = buildStrengthSession("mxs", { stepIndex: 2, sessionIndexInWeek: 0 }).map((i) => i.exerciseCode);
    const b = buildStrengthSession("mxs", { stepIndex: 2, sessionIndexInWeek: 1 }).map((i) => i.exerciseCode);
    expect(a).not.toEqual(b);
  });

  it("la semana se usa SIN acotar para rotar: la 5.ª no copia la 4.ª aunque la dosis sea la misma", () => {
    const w4 = buildStrengthSession("mxs", { stepIndex: 3 });
    const w5 = buildStrengthSession("mxs", { stepIndex: 4 });
    expect(w5.map((i) => `${i.sets}x${i.reps}`)).toEqual(w4.map((i) => `${i.sets}x${i.reps}`));
    expect(w5.map((i) => i.exerciseCode)).not.toEqual(w4.map((i) => i.exerciseCode));
  });

  it("la misma entrada da la misma sesion (idempotencia)", () => {
    expect(buildStrengthSessionPlan("conversion", { stepIndex: 5, sessionIndexInWeek: 1 })).toEqual(
      buildStrengthSessionPlan("conversion", { stepIndex: 5, sessionIndexInWeek: 1 }),
    );
  });
});

describe("formatos — circuito y acumulado (seguido o por pares)", () => {
  it("el formato lo marca el peldano: 3x8/4x8 acumulado, 4x6/4x5 circuito", () => {
    expect(strengthSessionFormat("mxs", 0, 0)).toBe("acumulado");
    expect(strengthSessionFormat("mxs", 1, 1)).toBe("acumulado");
    expect(strengthSessionFormat("mxs", 2, 0)).toBe("circuito");
    expect(strengthSessionFormat("mxs", 3, 1)).toBe("circuito");
    expect(strengthSessionFormat("mxs", 0, 1)).toBe("acumulado_pares");
  });

  it("AA siempre circuito; mantenimiento siempre acumulado", () => {
    expect(strengthSessionFormat("aa", 3, 0)).toBe("circuito");
    expect(strengthSessionFormat("mantenimiento", 3, 1)).toBe("acumulado");
  });

  it("circuito: 20-25\" entre ejercicios; acumulado: 1'30-2' entre series", () => {
    expect(buildStrengthSession("mxs", { stepIndex: 2 }).every((i) => i.restS === 25)).toBe(true);
    expect(buildStrengthSession("mxs", { stepIndex: 0 }).every((i) => i.restS === 90)).toBe(true);
  });

  it("por pares: seis ejercicios en tres pares, sentadilla en el 2º y pasos profundos en el 3º", () => {
    const plan = buildStrengthSessionPlan("mxs", { stepIndex: 0, sessionIndexInWeek: 1 });
    expect(plan.format).toBe("acumulado_pares");
    expect(plan.items.map((i) => i.par)).toEqual([1, 1, 2, 2, 3, 3]);
    expect(plan.items[2]!.exerciseCode).toBe("sentadilla_trasera");
    expect(plan.items[4]!.exerciseCode).toBe("zancada_caminando");
  });
});

describe("texto mostrado — titulo y descripcion a SU manera", () => {
  it("circuito: «4 x 6 (12) ~75% 1RM. R:25\"/3m00» + «Trabajo en circuito: …»", () => {
    const plan = buildStrengthSessionPlan("mxs", { stepIndex: 2 });
    expect(plan.title).toBe('4 x 6 (12) ~75% 1RM. R:25"/3m00');
    expect(plan.description).toBe(
      "Trabajo en circuito: Hip thrust, Press de banca, Sentadilla, Press de hombro, Remo dorsal",
    );
  });

  it("acumulado: «4 x 8 (16) ~70% 1RM. R:1m30» + «Trabajo acumulado: …»", () => {
    const plan = buildStrengthSessionPlan("mxs", { stepIndex: 1, sessionIndexInWeek: 1 });
    expect(plan.title).toBe("4 x 8 (16) ~70% 1RM. R:1m30");
    expect(plan.description).toMatch(/^Trabajo acumulado: /);
  });

  it("pares: «Trabajo acumulado por pares: 1º … + … · 2º … · 3º …»", () => {
    const plan = buildStrengthSessionPlan("mxs", { stepIndex: 0, sessionIndexInWeek: 1 });
    expect(plan.title).toBe("3 x 8 (20) ~65% 1RM. R:1m30");
    expect(plan.description).toBe(
      "Trabajo acumulado por pares: 1º Peso muerto + Press de banca · 2º Sentadilla + Press de hombro · 3º Pasos profundos + Dominadas",
    );
  });

  it("lo que va fuera del bloque se dice aparte", () => {
    const conv = buildStrengthSessionPlan("conversion", { stepIndex: 2 });
    expect(conv.description).toMatch(/^Antes: Saltos de longitud máxima\. Trabajo en circuito: /);
    const aa = buildStrengthSessionPlan("aa");
    expect(aa.description).toMatch(/^Trabajo en circuito: .*\. Al final: Plancha frontal\.$/);
  });

  it("describeStrengthSession sin tramos ni pares es una lista simple", () => {
    const items = buildStrengthSession("mantenimiento");
    expect(describeStrengthSession(items, "acumulado")).toBe("Trabajo acumulado: Sentadilla, Plancha frontal");
  });
});

describe("strengthPhaseShape — los patrones que la fase pide, sin repetir", () => {
  it("el empuje sale una vez aunque su sesion lleve dos (horizontal y vertical)", () => {
    expect(strengthPhaseShape("mxs").patterns).toEqual([
      "cadera_dominante",
      "empuje",
      "rodilla_dominante",
      "traccion",
    ]);
  });
});

describe("buildStrengthSessionPlan — rotationWeek (la descarga vuelve al peldaño 0 pero rota por su semana real)", () => {
  it("sin rotationWeek es idéntico a antes (rota por stepIndex)", () => {
    const a = buildStrengthSessionPlan("mxs", { stepIndex: 1, sessionIndexInWeek: 0 });
    const b = buildStrengthSessionPlan("mxs", { stepIndex: 1, rotationWeek: 1, sessionIndexInWeek: 0 });
    expect(b.items.map((i) => i.exerciseCode)).toEqual(a.items.map((i) => i.exerciseCode));
    expect(b.title).toBe(a.title);
  });

  it("el peldaño (título) sale de stepIndex y no de rotationWeek", () => {
    const plan = buildStrengthSessionPlan("mxs", { stepIndex: 0, rotationWeek: 3, sessionIndexInWeek: 0 });
    expect(plan.stepIndex).toBe(0);
    expect(plan.title).toBe(buildStrengthSessionPlan("mxs", { stepIndex: 0 }).title);
  });
});
