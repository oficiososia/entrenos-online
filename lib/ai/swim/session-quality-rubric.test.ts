import { describe, it, expect } from "vitest";
import {
  buildSessionQualityReport,
  detectMainShape,
  runSwimQualityBattery,
  tallySwimQualityBattery,
  RIQUEZA_ISSUE_IDS,
  type QualityBatteryCase,
  type QualityBatterySession,
} from "./session-quality-rubric";
import type { ExpertCheckContext } from "./expert-checks";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";

/** Construye un `interval` de natación mínimo (mismo helper que expert-checks.test.ts). */
function interval(distanceM: number, zone: string, extra: Partial<Step> = {}): Step {
  return { type: "interval", distance_m: distanceM, target: { zone }, ...extra };
}

function session(steps: Step[], overrides: Partial<QualityBatterySession> = {}): QualityBatterySession {
  const structure: WorkoutStructure = { version: 1, steps, pool_length_m: 25 };
  return { structure, warnings: [], ...overrides };
}

/* -------------------------------------------------------------------------- */
/* Fixtures — reusadas por varios tests de este fichero                       */
/* -------------------------------------------------------------------------- */

/** Sesión SANA: calentamiento en rango, main recto en zona, cooldown suficiente, variada. */
function healthySession(): QualityBatterySession {
  return session([
    interval(600, "Z1", { stroke: "crol" }),
    {
      type: "repeat",
      reps: 12,
      children: [interval(100, "Z4", { stroke: "crol", mode: "nado" }), { type: "rest", duration_s: 15 }],
    },
    interval(400, "Z2", { stroke: "espalda", mode: "patada", equipment: ["tabla"] }),
    interval(400, "Z1", { stroke: "crol" }),
  ]);
}

/** Calentamiento MUY por encima del 25% del volumen total (Neiva et al. 2015). */
function excessiveWarmupSession(): QualityBatterySession {
  return session([
    interval(1200, "Z1", { stroke: "crol" }),
    {
      type: "repeat",
      reps: 12,
      children: [interval(100, "Z4", { stroke: "crol", mode: "nado" }), { type: "rest", duration_s: 15 }],
    },
    interval(200, "Z1", { stroke: "crol" }),
  ]);
}

/** Descanso Z5 claramente por debajo de la tabla (`restSecondsForRep(100,"Z5")`=35s; aquí 15s). */
function shortZ5RestSession(): QualityBatterySession {
  return session([
    interval(400, "Z1", { stroke: "crol" }),
    {
      type: "repeat",
      reps: 6,
      children: [interval(100, "Z5", { stroke: "crol" }), { type: "rest", duration_s: 15 }],
    },
    interval(400, "Z1", { stroke: "crol" }),
  ]);
}

/* -------------------------------------------------------------------------- */
/* buildSessionQualityReport — forma general del informe                      */
/* -------------------------------------------------------------------------- */

describe("buildSessionQualityReport — separa validez (puede penalizar) de riqueza (descriptivo)", () => {
  it("sesión sana → validez limpia, riqueza describe forma 'recto' sin penalizar", () => {
    const ctx: ExpertCheckContext = { declaredZone: "Z4", levelN: 5 };
    const report = buildSessionQualityReport(healthySession(), ctx);

    expect(report.validez.issues).toEqual([]);
    expect(report.validez.blocked).toBe(false);
    expect(report.validez.counts).toEqual({ P0: 0, P1: 0, P2: 0 });

    expect(report.riqueza.mainZone).toBe("Z4");
    expect(report.riqueza.mainShape).toBe("recto");
    // El propio texto debe recordar que un recto NO es un problema.
    expect(report.riqueza.note).toMatch(/no penaliza|válido por sí mismo/i);
  });

  it("calentamiento >25% del volumen → validez.issues contiene calentamiento_excesivo (P1)", () => {
    const ctx: ExpertCheckContext = { declaredZone: "Z4", levelN: 8 };
    const report = buildSessionQualityReport(excessiveWarmupSession(), ctx);

    const issue = report.validez.issues.find((i) => i.id === "calentamiento_excesivo");
    expect(issue).toBeDefined();
    expect(issue?.severity).toBe("P1");
    expect(report.validez.counts.P1).toBeGreaterThanOrEqual(1);
    expect(report.validez.blocked).toBe(false); // P1 no bloquea
  });

  it("descanso Z5 corto → validez.issues contiene descanso_corto_zona_alta (P1)", () => {
    const ctx: ExpertCheckContext = { declaredZone: "Z5", levelN: 6 };
    const report = buildSessionQualityReport(shortZ5RestSession(), ctx);

    const issue = report.validez.issues.find((i) => i.id === "descanso_corto_zona_alta");
    expect(issue).toBeDefined();
    expect(issue?.severity).toBe("P1");
    expect(report.validez.blocked).toBe(false);
  });

  it("estructura inválida (P0) → validez.blocked=true", () => {
    const report = buildSessionQualityReport(session([]), {});
    expect(report.validez.blocked).toBe(true);
    expect(report.validez.counts.P0).toBe(1);
  });

  it("poca_variedad (id) se EXCLUYE de validez.issues y se refleja solo en riqueza (brief B4, §7.3)", () => {
    const monotoneSession = session([
      interval(400, "Z1", { stroke: "crol" }),
      interval(800, "Z2", { stroke: "crol" }),
      interval(300, "Z1", { stroke: "crol" }),
    ]);
    const report = buildSessionQualityReport(monotoneSession, {});

    expect(RIQUEZA_ISSUE_IDS.has("poca_variedad")).toBe(true);
    expect(report.validez.issues.some((i) => i.id === "poca_variedad")).toBe(false);
    expect(report.riqueza.styleVariety).toEqual({ strokes: 1, modes: 0 });
    expect(report.riqueza.note).toMatch(/poca variedad/i);
    expect(report.riqueza.note).toMatch(/no penaliza/i);
  });
});

/* -------------------------------------------------------------------------- */
/* PROHIBIDO penalizar un main recto por nivel (§7.6 — corrección del brief)   */
/* -------------------------------------------------------------------------- */

describe("riqueza NUNCA penaliza un main recto, en ningún nivel (regresión explícita del brief §7.6)", () => {
  it.each([1, 3, 5, 7, 9, 10])("N%i con main recto → cero issues de validez atribuibles a la forma", (levelN) => {
    const s = session([
      interval(400, "Z1", { stroke: "crol" }),
      {
        type: "repeat",
        reps: 8,
        children: [interval(100, "Z4", { stroke: "crol", mode: "nado" }), { type: "rest", duration_s: 15 }],
      },
      interval(300, "Z1", { stroke: "crol" }),
    ]);
    const report = buildSessionQualityReport(s, { declaredZone: "Z4", levelN });

    expect(report.riqueza.mainShape).toBe("recto");
    // Ningún id de validez debe mencionar la forma/complejidad del main.
    const shapeRelatedIds = report.validez.issues.filter((i) =>
      /forma|complej|recto|piramide|roto|compuesto/i.test(i.id + " " + i.message),
    );
    expect(shapeRelatedIds).toEqual([]);
    // La nota descriptiva es explícita: recto no penaliza.
    expect(report.riqueza.note).toMatch(/no penaliza/i);
  });
});

/* -------------------------------------------------------------------------- */
/* detectMainShape — vocabulario recto/roto/compuesto/pirámide (main-patterns) */
/* -------------------------------------------------------------------------- */

describe("detectMainShape", () => {
  it("recto: 1 repeat con 1 solo interval hijo", () => {
    const structure: WorkoutStructure = {
      version: 1,
      steps: [
        { type: "repeat", reps: 12, children: [interval(100, "Z4"), { type: "rest", duration_s: 15 }] },
      ],
    };
    expect(detectMainShape(structure, "Z4")).toBe("recto");
  });

  it("roto: 1 repeat con 2 intervals hijos (micro-pausa intra-bloque)", () => {
    const structure: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 4,
          children: [interval(200, "Z4"), { type: "rest", duration_s: 10 }, interval(100, "Z4")],
        },
        { type: "rest", duration_s: 30 },
      ],
    };
    expect(detectMainShape(structure, "Z4")).toBe("roto");
  });

  it("compuesto: repeat anidado dentro de repeat", () => {
    const structure: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 3,
          children: [
            {
              type: "repeat",
              reps: 4,
              children: [interval(100, "Z6"), { type: "rest", duration_s: 20 }],
            },
          ],
        },
        { type: "rest", duration_s: 60 },
      ],
    };
    expect(detectMainShape(structure, "Z6")).toBe("compuesto");
  });

  it("pirámide: 2+ intervals sueltos (sin repeat) con distancias distintas", () => {
    const structure: WorkoutStructure = {
      version: 1,
      steps: [
        interval(400, "Z4"),
        interval(300, "Z4"),
        interval(200, "Z4"),
        interval(100, "Z4"),
        { type: "rest", duration_s: 30 },
      ],
    };
    expect(detectMainShape(structure, "Z4")).toBe("piramide");
  });

  it("sin zona → 'otro'", () => {
    const structure: WorkoutStructure = { version: 1, steps: [interval(400, "Z1")] };
    expect(detectMainShape(structure, null)).toBe("otro");
    expect(detectMainShape(structure, undefined)).toBe("otro");
  });

  it("zona sin ningún volumen en la estructura → 'otro'", () => {
    const structure: WorkoutStructure = { version: 1, steps: [interval(400, "Z1")] };
    expect(detectMainShape(structure, "Z4")).toBe("otro");
  });
});

/* -------------------------------------------------------------------------- */
/* runSwimQualityBattery / tallySwimQualityBattery — harness con fixtures     */
/* -------------------------------------------------------------------------- */

describe("runSwimQualityBattery (fixtures, sin LLM ni generación en vivo)", () => {
  it("corre N casos fijos y devuelve un informe por sesión, etiquetado", () => {
    const cases: QualityBatteryCase[] = [
      { label: "sana", session: healthySession(), ctx: { declaredZone: "Z4", levelN: 5 } },
      {
        label: "calentamiento excesivo",
        session: excessiveWarmupSession(),
        ctx: { declaredZone: "Z4", levelN: 8 },
      },
      {
        label: "descanso Z5 corto",
        session: shortZ5RestSession(),
        ctx: { declaredZone: "Z5", levelN: 6 },
      },
    ];
    const results = runSwimQualityBattery(cases);

    expect(results).toHaveLength(3);
    expect(results.map((r) => r.label)).toEqual(["sana", "calentamiento excesivo", "descanso Z5 corto"]);
    expect(results[0].report.validez.issues).toEqual([]);
    expect(results[1].report.validez.issues.some((i) => i.id === "calentamiento_excesivo")).toBe(true);
    expect(results[2].report.validez.issues.some((i) => i.id === "descanso_corto_zona_alta")).toBe(true);
  });

  it("tallySwimQualityBattery cuenta severidades SIN calcular una nota agregada", () => {
    const cases: QualityBatteryCase[] = [
      { label: "sana", session: healthySession(), ctx: { declaredZone: "Z4", levelN: 5 } },
      {
        label: "calentamiento excesivo",
        session: excessiveWarmupSession(),
        ctx: { declaredZone: "Z4", levelN: 8 },
      },
      { label: "rota", session: session([]), ctx: {} },
    ];
    const results = runSwimQualityBattery(cases);
    const tally = tallySwimQualityBattery(results);

    expect(tally.total).toBe(3);
    expect(tally.clean).toBe(1); // solo "sana"
    expect(tally.withP1).toBe(1); // "calentamiento excesivo"
    expect(tally.withP0).toBe(1); // "rota"
    // No hay campo de score/nota — el tally es un conteo, no un veredicto.
    expect(tally).not.toHaveProperty("score");
    expect(tally).not.toHaveProperty("passed");
  });
});
