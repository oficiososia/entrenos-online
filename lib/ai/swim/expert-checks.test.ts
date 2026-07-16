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
