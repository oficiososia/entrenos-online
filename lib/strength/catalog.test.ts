import { describe, expect, it } from "vitest";

import {
  STRENGTH_CATALOG,
  STRENGTH_PHASES,
  normalizeStrengthName,
  strengthExerciseByCode,
  strengthExerciseByName,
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

// ---------------------------------------------------------------------------
// Su vocabulario (corpus TrainingPeaks 2024-26)
// ---------------------------------------------------------------------------

describe("catalogo — los ejercicios que el entrenador manda, con SU nombre", () => {
  /** Cada termino tal y como aparece en sus descripciones → code y patron. */
  const SU_VOCABULARIO: ReadonlyArray<[string, string, string]> = [
    ["Cargada", "cargada", "cadera_dominante"],
    ["Press de banca", "press_banca", "empuje"],
    ["press banca", "press_banca", "empuje"],
    ["paso profundo", "zancada_caminando", "rodilla_dominante"],
    ["Pasos profundos", "zancada_caminando", "rodilla_dominante"],
    ["Press de Hombro", "press_militar", "empuje"],
    ["press hombro", "press_militar", "empuje"],
    ["Dominadas", "dominada", "traccion"],
    ["Dominada", "dominada", "traccion"],
    ["dominadas asistidas", "dominada_asistida", "traccion"],
    ["Peso muerto", "peso_muerto", "cadera_dominante"],
    ["Sentadillas", "sentadilla_trasera", "rodilla_dominante"],
    ["sentadilla", "sentadilla_trasera", "rodilla_dominante"],
    ["Dorsal remo", "remo_barra", "traccion"],
    ["remo dorsal", "remo_barra", "traccion"],
    ["hip thrust", "hip_thrust", "cadera_dominante"],
    ["zancada trasera con kettlebell encima de la cabeza", "zancada_trasera_kb_cabeza", "rodilla_dominante"],
    ["aperturas de hombros", "aperturas_hombro", "natacion_seco"],
    ["saltos máxima longitud", "saltos_longitud_max", "pliometria"],
    ["press banca buscando máxima velocidad en la subida", "press_banca_velocidad", "empuje"],
    ["flexiones", "flexiones", "empuje"],
    ["planchas abdominales rodillas a codos alternos", "plancha_rodilla_codo", "core"],
    ["remo en valla", "remo_valla", "traccion"],
    ["gomas", "gomas_prevencion_hombro", "natacion_seco"],
    ["circuito CORE", "circuito_core", "core"],
  ];

  for (const [termino, code, pattern] of SU_VOCABULARIO) {
    it(`«${termino}» → ${code} (${pattern})`, () => {
      const e = strengthExerciseByName(termino);
      expect(e?.code).toBe(code);
      expect(e?.pattern).toBe(pattern);
    });
  }

  it("ignora mayusculas, tildes y espacios de mas", () => {
    expect(strengthExerciseByName("  PRESS   DE  BANCA ")?.code).toBe("press_banca");
    expect(strengthExerciseByName("saltos de longitud maxima")?.code).toBe("saltos_longitud_max");
    expect(strengthExerciseByName("no existe")).toBeUndefined();
  });

  it("ningun nombre ni alias apunta a dos ejercicios distintos", () => {
    const seen = new Map<string, string>();
    for (const e of STRENGTH_CATALOG) {
      for (const n of [e.name, ...(e.aliases ?? [])]) {
        const key = normalizeStrengthName(n);
        const prev = seen.get(key);
        expect(prev == null || prev === e.code, `«${n}» en ${prev} y ${e.code}`).toBe(true);
        seen.set(key, e.code);
      }
    }
  });

  it("la referencia externa es opcional: solo la llevan los 35 enlazados (ver exercisedb.test.ts)", () => {
    expect(STRENGTH_CATALOG.filter((e) => e.externalRef != null)).toHaveLength(35);
  });

  it("la cargada es un tiron de cadera con carga y sirve a las fases de su sesion tipo", () => {
    const c = strengthExerciseByCode("cargada")!;
    expect(c).toMatchObject({ pattern: "cadera_dominante", regimen: "carga", equipment: "barra" });
    expect(c.phases).toEqual(expect.arrayContaining(["mxs", "conversion"]));
  });
});
