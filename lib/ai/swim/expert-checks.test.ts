import { describe, it, expect } from "vitest";
import { runExpertChecks, volumeRangeForLevel, type ExpertCheckContext } from "./expert-checks";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";
import type { SwimSessionProposal } from "@/lib/ai/swim-generator";

/** Construye un `interval` de natación mínimo. */
function interval(distanceM: number, zone: string, extra: Partial<Step> = {}): Step {
  return {
    type: "interval",
    distance_m: distanceM,
    target: { zone },
    ...extra,
  };
}

function session(
  steps: Step[],
  warnings: string[] = [],
): Pick<SwimSessionProposal, "structure" | "warnings"> {
  const structure: WorkoutStructure = { version: 1, steps, pool_length_m: 25 };
  return { structure, warnings };
}

describe("runExpertChecks", () => {
  it("sesión sana (calentamiento, main en zona, cooldown largo tras Z4, material coherente, variedad) → []", () => {
    const s = session([
      interval(600, "Z1", { stroke: "crol" }),
      {
        type: "repeat",
        reps: 12,
        children: [
          interval(100, "Z4", { stroke: "crol", mode: "nado" }),
          { type: "rest", duration_s: 15 },
        ],
      },
      interval(400, "Z2", { stroke: "espalda", mode: "patada", equipment: ["tabla"] }),
      interval(400, "Z1", { stroke: "crol" }), // cooldown ≥300m tras Z4+
    ]);
    const ctx: ExpertCheckContext = { declaredZone: "Z4", levelN: 5 };
    expect(runExpertChecks(s, ctx)).toEqual([]);
  });

  it("estructura inválida (sin pasos) → issue P0 y no evalúa el resto", () => {
    const s = session([]);
    const issues = runExpertChecks(s, { declaredZone: "Z4", levelN: 5 });
    expect(issues).toHaveLength(1);
    expect(issues[0].severity).toBe("P0");
    expect(issues[0].id).toBe("estructura_invalida");
  });

  it("warning de segmento no parseable → issue P0", () => {
    const s = session(
      [interval(400, "Z1"), interval(300, "Z4")],
      [`Segmento "main" no parseable: "8x100 drill" (revisa la notación).`],
    );
    const issues = runExpertChecks(s, {});
    expect(issues.some((i) => i.id === "segmento_no_parseable" && i.severity === "P0")).toBe(true);
  });

  it("cooldown corto tras Z4+ → issue P1 en progresion_intensidad", () => {
    const s = session([
      interval(400, "Z1"),
      interval(800, "Z4", { stroke: "crol" }),
      interval(100, "Z1"), // cooldown corto (100 < 300)
    ]);
    const issues = runExpertChecks(s, { declaredZone: "Z4", levelN: 5 });
    const issue = issues.find((i) => i.id === "cooldown_corto_tras_alta_intensidad");
    expect(issue).toBeDefined();
    expect(issue?.severity).toBe("P1");
    expect(issue?.dimension).toBe("progresion_intensidad");
    expect(issue?.suggestedFix).toBeTruthy();
  });

  it("palas+snorkel combinados → issue de material (P1)", () => {
    const s = session([
      interval(400, "Z1"),
      interval(
        400,
        "Z3",
        { stroke: "crol", mode: "brazada", equipment: ["palas", "snorkel"] },
      ),
      interval(300, "Z1"),
    ]);
    const issues = runExpertChecks(s, {});
    const issue = issues.find((i) => i.id === "material_incoherente");
    expect(issue).toBeDefined();
    expect(issue?.severity).toBe("P1");
    expect(issue?.message).toMatch(/palas\+snorkel/);
  });

  it("≥3 equipos en la misma serie → issue de material", () => {
    const s = session([
      interval(400, "Z1"),
      interval(300, "Z3", {
        mode: "brazada",
        equipment: ["palas", "pull_buoy", "aletas"],
      }),
      interval(300, "Z1"),
    ]);
    const issues = runExpertChecks(s, {});
    expect(
      issues.some((i) => i.id === "material_incoherente" && /≥3 equipos/.test(i.message)),
    ).toBe(true);
  });

  it("zona del main ≠ zona declarada → issue P1 en ataca_objetivo", () => {
    const s = session([
      interval(400, "Z1"),
      interval(800, "Z3", { stroke: "crol" }), // declarado Z4 pero no hay volumen en Z4
      interval(300, "Z1"),
    ]);
    const issues = runExpertChecks(s, { declaredZone: "Z4", levelN: 5 });
    const issue = issues.find((i) => i.id === "zona_main_incorrecta");
    expect(issue).toBeDefined();
    expect(issue?.severity).toBe("P1");
    expect(issue?.dimension).toBe("ataca_objetivo");
  });

  it("volumen fuera de rango del nivel → issue P1 en realismo", () => {
    const { min } = volumeRangeForLevel(5);
    expect(min).toBeGreaterThan(0);
    // Sesión muy corta para N5 (rango esperado ~1939-2909m aprox, perfil triatleta §4).
    const s = session([interval(100, "Z1"), interval(200, "Z3"), interval(100, "Z1")]);
    const issues = runExpertChecks(s, { declaredZone: "Z3", levelN: 5 });
    const issue = issues.find((i) => i.id === "volumen_fuera_de_rango");
    expect(issue).toBeDefined();
    expect(issue?.severity).toBe("P1");
    expect(issue?.dimension).toBe("realismo");
  });

  it("variación: main no preservado → issue P1 en ataca_objetivo", () => {
    const s = session([
      interval(400, "Z1"),
      interval(300, "Z4"), // el correctivo NO incluye el volumen completo del main base
      interval(300, "Z1"),
    ]);
    const ctx: ExpertCheckContext = {
      isVariation: true,
      baseMainZone: "Z4",
      baseMainVolumeM: 800,
    };
    const issues = runExpertChecks(s, ctx);
    const issue = issues.find((i) => i.id === "main_no_preservado");
    expect(issue).toBeDefined();
    expect(issue?.severity).toBe("P1");
    expect(issue?.dimension).toBe("ataca_objetivo");
  });

  it("variación: main preservado íntegro → sin issue de preservación", () => {
    const s = session([
      interval(400, "Z1"),
      interval(800, "Z4"), // main base completo (800m Z4) preservado
      interval(200, "Z2", { mode: "patada", equipment: ["tabla"] }),
      interval(400, "Z1"),
    ]);
    const ctx: ExpertCheckContext = {
      isVariation: true,
      baseMainZone: "Z4",
      baseMainVolumeM: 800,
      declaredZone: "Z4",
    };
    const issues = runExpertChecks(s, ctx);
    expect(issues.some((i) => i.id === "main_no_preservado")).toBe(false);
  });

  it("poca variedad (un solo estilo, un solo modo) → issue P2", () => {
    const s = session([
      interval(400, "Z1", { stroke: "crol" }),
      interval(800, "Z2", { stroke: "crol" }),
      interval(300, "Z1", { stroke: "crol" }),
    ]);
    const issues = runExpertChecks(s, {});
    const issue = issues.find((i) => i.id === "poca_variedad");
    expect(issue).toBeDefined();
    expect(issue?.severity).toBe("P2");
    expect(issue?.dimension).toBe("variedad");
  });
});

/* -------------------------------------------------------------------------- */
/* F1b — Eje A NUEVO: calentamiento piso/techo, descanso Z5-Z8, cooldown       */
/* oversell, tope de continuo (estructura-sesion-validez.md §7.2)             */
/* -------------------------------------------------------------------------- */

describe("runExpertChecks — la forma del main NUNCA penaliza (estructura-sesion-validez.md §7.6)", () => {
  it.each([1, 3, 5, 7, 9, 10])("N%i con main recto → ningún issue atribuible a la forma", (levelN) => {
    const s = session([
      interval(400, "Z1", { stroke: "crol" }),
      {
        type: "repeat",
        reps: 8,
        children: [interval(100, "Z4", { stroke: "crol", mode: "nado" }), { type: "rest", duration_s: 15 }],
      },
      interval(300, "Z1", { stroke: "crol" }),
    ]);
    const deForma = runExpertChecks(s, { declaredZone: "Z4", levelN }).filter((i) =>
      /forma|complej|recto|piramide|roto|compuesto/i.test(i.id + " " + i.message),
    );
    expect(deForma).toEqual([]);
  });
});

describe("runExpertChecks — F1b calentamiento fuera de [piso, techo]", () => {
  it("calentamiento insuficiente (<400m) → issue P1 en progresion_intensidad", () => {
    const s = session([
      interval(200, "Z1", { stroke: "crol" }), // calentamiento corto: 200m < 400m piso
      {
        type: "repeat",
        reps: 12,
        children: [interval(100, "Z4", { stroke: "crol", mode: "nado" }), { type: "rest", duration_s: 15 }],
      },
      interval(400, "Z1", { stroke: "crol" }),
    ]);
    const issues = runExpertChecks(s, { declaredZone: "Z4", levelN: 5 });
    const issue = issues.find((i) => i.id === "calentamiento_insuficiente");
    expect(issue).toBeDefined();
    expect(issue?.severity).toBe("P1");
    expect(issue?.dimension).toBe("progresion_intensidad");
    expect(issue?.suggestedFix).toBeTruthy();
  });

  it("calentamiento excesivo (>25% del volumen total) → issue P1 en progresion_intensidad (Neiva et al. 2015)", () => {
    // Calentamiento 1200m sobre un total de 2600m (~46%), muy por encima del 25%.
    const s = session([
      interval(1200, "Z1", { stroke: "crol" }),
      {
        type: "repeat",
        reps: 12,
        children: [interval(100, "Z4", { stroke: "crol", mode: "nado" }), { type: "rest", duration_s: 15 }],
      },
      interval(200, "Z1", { stroke: "crol" }),
    ]);
    const issues = runExpertChecks(s, { declaredZone: "Z4", levelN: 8 });
    const issue = issues.find((i) => i.id === "calentamiento_excesivo");
    expect(issue).toBeDefined();
    expect(issue?.severity).toBe("P1");
    expect(issue?.dimension).toBe("progresion_intensidad");
    expect(issue?.message).toMatch(/Neiva/);
  });

  it("calentamiento dentro de [piso, techo] → sin issue de calentamiento", () => {
    const s = session([
      interval(600, "Z1", { stroke: "crol" }), // 600/2600 ≈ 23%, dentro de [400m, 25%]
      {
        type: "repeat",
        reps: 12,
        children: [interval(100, "Z4", { stroke: "crol", mode: "nado" }), { type: "rest", duration_s: 15 }],
      },
      interval(400, "Z2", { stroke: "espalda", mode: "patada", equipment: ["tabla"] }),
      interval(400, "Z1", { stroke: "crol" }),
    ]);
    const issues = runExpertChecks(s, { declaredZone: "Z4", levelN: 5 });
    expect(issues.some((i) => i.id === "calentamiento_insuficiente")).toBe(false);
    expect(issues.some((i) => i.id === "calentamiento_excesivo")).toBe(false);
  });

  it("sin zona declarada o sin volumen en la zona declarada → no evalúa calentamiento (evita falsos positivos)", () => {
    const s = session([interval(100, "Z1"), interval(200, "Z3"), interval(100, "Z1")]);
    const issues = runExpertChecks(s, { levelN: 5 }); // sin declaredZone
    expect(issues.some((i) => i.id === "calentamiento_insuficiente")).toBe(false);
    expect(issues.some((i) => i.id === "calentamiento_excesivo")).toBe(false);
  });
});

describe("runExpertChecks — F1b descanso corto en zonas Z5-Z8 (VO2max/velocidad)", () => {
  it("Z5 con descanso claramente por debajo de la tabla (tolerancia 70%) → issue P1 en realismo", () => {
    const s = session([
      interval(400, "Z1"),
      {
        type: "repeat",
        reps: 4,
        // restSecondsForRep(100,"Z5") = 35s (session-validity.test.ts); 15s está muy por debajo.
        children: [interval(100, "Z5", { stroke: "crol" }), { type: "rest", duration_s: 15 }],
      },
      interval(400, "Z1"),
    ]);
    const issues = runExpertChecks(s, { declaredZone: "Z5", levelN: 6 });
    const issue = issues.find((i) => i.id === "descanso_corto_zona_alta");
    expect(issue).toBeDefined();
    expect(issue?.severity).toBe("P1");
    expect(issue?.dimension).toBe("realismo");
    expect(issue?.message).toMatch(/Z5/);
    expect(issue?.suggestedFix).toBeTruthy();
  });

  it("Z5 con descanso coherente con la tabla → sin issue", () => {
    const s = session([
      interval(400, "Z1"),
      {
        type: "repeat",
        reps: 4,
        children: [interval(100, "Z5", { stroke: "crol" }), { type: "rest", duration_s: 35 }],
      },
      interval(400, "Z1"),
    ]);
    const issues = runExpertChecks(s, { declaredZone: "Z5", levelN: 6 });
    expect(issues.some((i) => i.id === "descanso_corto_zona_alta")).toBe(false);
  });

  it("Z4 con descanso corto NO dispara este check (fuera de alcance — Z4 ya tiene su propia doctrina vigente)", () => {
    const s = session([
      interval(400, "Z1"),
      {
        type: "repeat",
        reps: 12,
        children: [interval(100, "Z4", { stroke: "crol" }), { type: "rest", duration_s: 5 }], // muy corto para Z4 también
      },
      interval(400, "Z1"),
    ]);
    const issues = runExpertChecks(s, { declaredZone: "Z4", levelN: 5 });
    expect(issues.some((i) => i.id === "descanso_corto_zona_alta")).toBe(false);
  });
});

describe("runExpertChecks — F1b aviso suave de sobreventa de la vuelta a la calma", () => {
  it('rationale que sobre-vende ("previene lesiones") → issue P2 en realismo (aviso suave, no bloquea)', () => {
    const s = session([
      interval(600, "Z1", { stroke: "crol" }),
      {
        type: "repeat",
        reps: 12,
        children: [interval(100, "Z4", { stroke: "crol", mode: "nado" }), { type: "rest", duration_s: 15 }],
      },
      interval(400, "Z1", { stroke: "crol" }),
    ]);
    const withRationale = { ...s, rationale: "Vuelta a la calma suave que previene lesiones y agujetas." };
    const issues = runExpertChecks(withRationale, { declaredZone: "Z4", levelN: 5 });
    const issue = issues.find((i) => i.id === "cooldown_oversell");
    expect(issue).toBeDefined();
    expect(issue?.severity).toBe("P2");
    expect(issue?.dimension).toBe("realismo");
    expect(issue?.message).toMatch(/Van Hooren/);
  });

  it("nota del segmento de cooldown que sobre-vende → issue P2", () => {
    const s = session([
      interval(600, "Z1", { stroke: "crol" }),
      {
        type: "repeat",
        reps: 12,
        children: [interval(100, "Z4", { stroke: "crol", mode: "nado" }), { type: "rest", duration_s: 15 }],
      },
      interval(400, "Z1", { stroke: "crol" }),
    ]);
    const withSegments = {
      ...s,
      segments: [{ role: "cooldown" as const, text: "400Z1", note: "Esto evita agujetas del todo." }],
    };
    const issues = runExpertChecks(withSegments, { declaredZone: "Z4", levelN: 5 });
    expect(issues.some((i) => i.id === "cooldown_oversell")).toBe(true);
  });

  it("rationale honesto (aclarado de lactato) → sin issue de sobreventa", () => {
    const s = session([
      interval(600, "Z1", { stroke: "crol" }),
      {
        type: "repeat",
        reps: 12,
        children: [interval(100, "Z4", { stroke: "crol", mode: "nado" }), { type: "rest", duration_s: 15 }],
      },
      interval(400, "Z1", { stroke: "crol" }),
    ]);
    const withRationale = {
      ...s,
      rationale: "Vuelta a la calma de 400m Z1 para acelerar el aclarado de lactato.",
    };
    const issues = runExpertChecks(withRationale, { declaredZone: "Z4", levelN: 5 });
    expect(issues.some((i) => i.id === "cooldown_oversell")).toBe(false);
  });

  it("sin rationale ni segments (llamador antiguo que solo pasa structure/warnings) → sigue compilando y sin issue", () => {
    const s = session([interval(400, "Z1"), interval(300, "Z4"), interval(400, "Z1")]);
    const issues = runExpertChecks(s, { declaredZone: "Z4" });
    expect(issues.some((i) => i.id === "cooldown_oversell")).toBe(false);
  });
});

describe("runExpertChecks — F1b tope de continuo >800m en Z4+ (verificación, ya vigente en generación)", () => {
  it("tramo continuo de 1200m en Z4 (sin fraccionar) → issue P1 en realismo", () => {
    const s = session([
      interval(400, "Z1"),
      interval(1200, "Z4", { stroke: "crol" }),
      interval(400, "Z1"),
    ]);
    const issues = runExpertChecks(s, { declaredZone: "Z4" });
    const issue = issues.find((i) => i.id === "continuo_excesivo_zona_alta");
    expect(issue).toBeDefined();
    expect(issue?.severity).toBe("P1");
    expect(issue?.dimension).toBe("realismo");
  });

  it("800m exactos en Z4 (el tope, no lo supera) → sin issue", () => {
    const s = session([interval(400, "Z1"), interval(800, "Z4"), interval(400, "Z1")]);
    const issues = runExpertChecks(s, { declaredZone: "Z4" });
    expect(issues.some((i) => i.id === "continuo_excesivo_zona_alta")).toBe(false);
  });

  it("1200m continuo en Z2 (zona suave) → sin issue (el tope solo aplica a Z4+)", () => {
    const s = session([interval(400, "Z1"), interval(1200, "Z2"), interval(400, "Z1")]);
    const issues = runExpertChecks(s, { declaredZone: "Z2" });
    expect(issues.some((i) => i.id === "continuo_excesivo_zona_alta")).toBe(false);
  });
});
