import { describe, it, expect, vi } from "vitest";
import { reviewSwimSession, type ExpertReviewDeps } from "./expert-review";
import type { SwimSessionProposal } from "@/lib/ai/swim-generator";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";

function interval(distanceM: number, zone: string, extra: Partial<Step> = {}): Step {
  return { type: "interval", distance_m: distanceM, target: { zone }, ...extra };
}

function proposal(steps: Step[], overrides: Partial<SwimSessionProposal> = {}): SwimSessionProposal {
  const structure: WorkoutStructure = { version: 1, steps, pool_length_m: 25 };
  return {
    structure,
    segments: [
      { role: "warmup", text: "600Z1", stroke: "crol" },
      { role: "main", text: `12x100Z4 r=15"`, stroke: "crol", mode: "nado" },
      { role: "cooldown", text: "400Z1", stroke: "crol" },
    ],
    rationale: "Sesión de umbral con calentamiento y vuelta a la calma progresivos.",
    total_volume_m: 2400,
    main_zone_volume_m: 1200,
    main_signature: "12x100z4|crol|nado",
    warnings: [],
    examples_used: 0,
    citations: [],
    ...overrides,
  };
}

/** Sesión sana: calentamiento suficiente, main en zona, cooldown largo tras Z4, variada. */
function healthySession(): SwimSessionProposal {
  return proposal([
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

/** Sesión con cooldown corto tras un main de alta intensidad (Z4). */
function sessionWithShortCooldown(): SwimSessionProposal {
  return proposal(
    [
      interval(600, "Z1", { stroke: "crol" }),
      {
        type: "repeat",
        reps: 12,
        children: [interval(100, "Z4", { stroke: "crol", mode: "nado" }), { type: "rest", duration_s: 15 }],
      },
      interval(100, "Z1", { stroke: "crol" }), // cooldown corto: 100m < 300m mínimo
    ],
    { total_volume_m: 1900 },
  );
}

function mockDeps(critiqueResult: Parameters<ExpertReviewDeps["critique"]>[0] extends never
  ? never
  : Awaited<ReturnType<ExpertReviewDeps["critique"]>>): ExpertReviewDeps {
  return {
    critique: vi.fn().mockResolvedValue(critiqueResult),
    searchKnowledge: vi.fn().mockResolvedValue([]),
  };
}

const HEALTHY_CRITIC_OUTPUT = {
  scores: {
    coherencia: { score: 9, comment: "Estructura clásica y coherente." },
    progresion_intensidad: { score: 9, comment: "Progresión correcta, cooldown suficiente." },
    ataca_objetivo: { score: 9, comment: "Respeta zona y nivel pedidos." },
    variedad: { score: 8, comment: "Alterna estilo y modo en el cooldown." },
    realismo: { score: 9, comment: "Send-offs y volumen realistas." },
  },
  issues: [],
  summary: "Sesión sólida, sin cambios necesarios.",
};

describe("reviewSwimSession", () => {
  it("sesión sana → verdict 'ok', sin proposedSession", async () => {
    const deps = mockDeps(HEALTHY_CRITIC_OUTPUT);
    const result = await reviewSwimSession(healthySession(), { declaredZone: "Z4", levelN: 5 }, deps);

    expect(result.verdict).toBe("ok");
    expect(result.proposedSession).toBeUndefined();
    expect(result.issues).toEqual([]);
    expect(result.overall).toBeGreaterThan(8);
    expect(deps.critique).toHaveBeenCalledTimes(1);
  });

  it("sesión con cooldown corto → verdict 'needs_work' + proposedSession con cooldown alargado", async () => {
    const criticWithIssue = {
      ...HEALTHY_CRITIC_OUTPUT,
      scores: {
        ...HEALTHY_CRITIC_OUTPUT.scores,
        progresion_intensidad: { score: 4, comment: "Cooldown demasiado corto tras el main de Z4." },
      },
      issues: [
        {
          dimension: "progresion_intensidad" as const,
          severity: "P1" as const,
          message: "La vuelta a la calma es demasiado corta tras una serie principal de alta intensidad.",
          rationale: `Tras un main en Z4+ conviene alargar la vuelta a la calma para ayudar a limpiar lactato ${"[heuristica]"} (la longitud exacta es juicio de entrenador, no una cifra medida).`,
        },
      ],
      summary: "Alargar la vuelta a la calma tras el main de alta intensidad.",
    };
    const deps = mockDeps(criticWithIssue);

    const session = sessionWithShortCooldown();
    const result = await reviewSwimSession(session, { declaredZone: "Z4", levelN: 5 }, deps);

    expect(result.verdict).toBe("needs_work");
    expect(result.proposedSession).toBeDefined();
    expect(result.issues.length).toBeGreaterThan(0);
    expect(result.issues.some((i) => i.id === "cooldown_corto_tras_alta_intensidad")).toBe(true);

    // La propuesta debe tener MÁS volumen en Z1 al final que la original.
    const proposedTotal = result.proposedSession!.total_volume_m;
    expect(proposedTotal).toBeGreaterThan(session.total_volume_m);
    // No debe mutar la sesión original.
    expect(session.total_volume_m).toBe(1900);
  });

  it("estructura inválida (P0) → verdict 'blocked' sin llamar al LLM", async () => {
    const deps = mockDeps(HEALTHY_CRITIC_OUTPUT);
    const brokenSession = proposal([], { total_volume_m: 0 });

    const result = await reviewSwimSession(brokenSession, {}, deps);

    expect(result.verdict).toBe("blocked");
    expect(result.proposedSession).toBeUndefined();
    expect(deps.critique).not.toHaveBeenCalled();
    expect(result.issues.some((i) => i.severity === "P0")).toBe(true);
  });

  it("regla de oro: ningún rationale usa [evidencia] para una magnitud no medida (guard)", async () => {
    // El crítico intenta (incorrectamente) citar evidencia para el número
    // exacto de metros del cooldown; el propio prompt se lo prohíbe, pero
    // este test verifica que NUESTRO código (issues deterministas +
    // fixShortCooldown) nunca emite [evidencia] para magnitudes de heurística.
    const criticWithIssue = {
      ...HEALTHY_CRITIC_OUTPUT,
      issues: [
        {
          dimension: "progresion_intensidad" as const,
          severity: "P1" as const,
          message: "Cooldown corto.",
          rationale: `Alargar el cooldown a 300m es una recomendación de entrenador ${"[heuristica]"}, no hay RCT que fije esa cifra exacta.`,
        },
      ],
    };
    const deps = mockDeps(criticWithIssue);
    const result = await reviewSwimSession(
      sessionWithShortCooldown(),
      { declaredZone: "Z4", levelN: 5 },
      deps,
    );

    for (const issue of result.issues) {
      if (issue.rationale.includes("[evidencia]")) {
        // Si alguna vez aparece [evidencia], debe venir acompañada de un
        // autor real del allow-list (guard mínimo, mismo patrón que
        // lib/periodization/zone-emphasis.test.ts).
        const allowList = [
          "Bosquet",
          "Mujika",
          "Nielsen",
          "Impellizzeri",
          "Buist",
          "Silva Oliveira",
          "Filipas",
          "Karsten",
          "Joyner",
        ];
        expect(allowList.some((a) => issue.rationale.includes(a))).toBe(true);
      }
    }
    // Las magnitudes de heurística (cooldown, volumen, material) SIEMPRE
    // llevan [heuristica], nunca [evidencia].
    const heuristicIssues = result.issues.filter((i) =>
      /cooldown|volumen|material/i.test(i.message),
    );
    for (const issue of heuristicIssues) {
      expect(issue.rationale).toContain("[heuristica]");
      expect(issue.rationale).not.toContain("[evidencia]");
    }
    // La propuesta pulida (si existe) tampoco debe inventar [evidencia].
    if (result.proposedSession) {
      expect(result.proposedSession.rationale).not.toContain("[evidencia]");
    }
  });
});
