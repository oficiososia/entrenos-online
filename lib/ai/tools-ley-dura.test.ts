/**
 * La ley dura en las tools del copiloto que escriben entrenos:
 * `generate_variation`, `modify_workout` (la IA reescribe la estructura) y
 * `progress_workout` (una operación aritmética). Lo de la IA que no la cumple
 * se reintenta UNA vez con sus violaciones y, si sigue sin cumplirla, vuelve
 * CON ellas; la progresión que la rompe no se propone. Lo legal pasa intacto.
 *
 * Unit puro, sin LLM ni red: la IA es un mock y supabase un fake que devuelve
 * un entreno de carrera·Z4 escrito en texto (se lee al vuelo).
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

import { parseWorkoutDescription } from "@/lib/workouts/parser";
import type { WorkoutStructure } from "@/lib/workouts/structure";

const state = vi.hoisted(() => ({ descripcion: "" }));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const b: any = {
        select: () => b,
        eq: () => b,
        maybeSingle: async () => ({
          data: {
            id: 1,
            description: state.descripcion,
            structure: null,
            structure_status: "parsed",
            workout_blocks: { structure: null, disciplines: { code: "carrera" }, zones: { code: "Z4" } },
          },
          error: null,
        }),
      };
      return b;
    },
  }),
}));
vi.mock("@/lib/auth", () => ({ requireCoach: vi.fn(async () => ({ id: "coach-1" })),
  requireCoachPage: vi.fn(async () => ({ id: "coach-1" })),
  getCurrentCoach: vi.fn(async () => ({ id: "coach-1" })),
  requireUser: vi.fn(async () => ({ id: "coach-1" })) }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: vi.fn(() => ({ ok: true, remaining: 99 })) }));

const generar = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ai/generate-object-guarded", () => ({ generateObjectGuarded: generar }));
vi.mock("@/lib/ai/usage-recorder", () => ({ recordAiUsage: vi.fn(async () => {}) }));

import { chatTools } from "./tools";

function leer(texto: string): WorkoutStructure {
  const p = parseWorkoutDescription(texto, "carrera");
  if (!p.structure) throw new Error(texto);
  return p.structure;
}

type Ejecutar = (args: Record<string, unknown>) => Promise<Record<string, unknown>>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ejecutar = (nombre: keyof typeof chatTools): Ejecutar => (chatTools[nombre] as any).execute;

const LEGAL = `10x2’Z4 r=1’30"Z1`;
/** 25' seguidos en carrera·Z5 (tope 5'), sin descanso: rompe la ley en Z4 también. */
const ILEGAL = leer(`3x(25’Z5 r=2’Z1)`);

beforeEach(() => {
  generar.mockReset();
  state.descripcion = LEGAL;
});

describe.each(["generate_variation", "modify_workout"] as const)("%s — la ley dura sobre lo de la IA", (tool) => {
  const args = tool === "generate_variation" ? { workout_id: 1, change: "más duro" } : { workout_id: 1, instruction: "más duro" };

  it("legal a la primera: una llamada, sin violaciones y tal cual", async () => {
    const legal = leer(LEGAL);
    generar.mockResolvedValue({ object: legal, usage: {} });
    const r = await ejecutar(tool)(args);
    expect(generar).toHaveBeenCalledTimes(1);
    expect(r.doctrine_ok).toBe(true);
    expect(r.doctrine_violations).toEqual([]);
    expect(r.proposed_structure).toEqual(legal);
  });

  it("ilegal y luego legal: UN reintento con las violaciones en el prompt", async () => {
    generar.mockResolvedValueOnce({ object: ILEGAL, usage: {} }).mockResolvedValueOnce({ object: leer(LEGAL), usage: {} });
    const r = await ejecutar(tool)(args);
    expect(generar).toHaveBeenCalledTimes(2);
    expect((generar.mock.calls[1]![0] as { prompt: string }).prompt).toMatch(/NO vale por esto:\n- /);
    expect(r.doctrine_ok).toBe(true);
    expect(r.ai_attempts).toBe(2);
  });

  it("ilegal dos veces: vuelve CON las violaciones para el chat", async () => {
    generar.mockResolvedValue({ object: ILEGAL, usage: {} });
    const r = await ejecutar(tool)(args);
    expect(generar).toHaveBeenCalledTimes(2);
    expect(r.doctrine_ok).toBe(false);
    expect((r.doctrine_violations as string[]).length).toBeGreaterThan(0);
    expect(r.doctrine_message).toMatch(/NO cumple la ley dura/);
  });

  it("un descanso bajo su suelo se acota y se dice", async () => {
    generar.mockResolvedValue({ object: leer(`10x2’Z4 r=10"Z1`), usage: {} });
    const r = await ejecutar(tool)(args);
    expect(r.rest_corrections).toEqual([`r=10" → r=30": su suelo en carrera·Z4`]);
  });
});

describe("progress_workout — no propone lo que rompe su doctrina", () => {
  it("bajar el descanso bajo su suelo: rechazado con su porqué", async () => {
    const r = await ejecutar("progress_workout")({ workout_id: 1, operation: "reduce_rest", amount: 0.2 });
    expect(r.error).toMatch(/rompe su doctrina/);
    expect(r.proposed_structure).toBeUndefined();
  });

  it("pasar de 29 repeticiones: rechazado", async () => {
    const r = await ejecutar("progress_workout")({ workout_id: 1, operation: "add_reps", amount: 25 });
    expect(r.error).toMatch(/35 repeticiones/);
  });

  it("subir a una zona cuyo tope cruza: rechazado", async () => {
    state.descripcion = `5x6’Z4 r=2’Z1`;
    const r = await ejecutar("progress_workout")({ workout_id: 1, operation: "raise_zone", amount: 1 });
    expect(r.error).toMatch(/tope/);
  });

  it("una progresión legal se propone", async () => {
    const r = await ejecutar("progress_workout")({ workout_id: 1, operation: "add_reps", amount: 1 });
    expect(r.error).toBeUndefined();
    expect(r.proposed_structure).toBeDefined();
  });
});
