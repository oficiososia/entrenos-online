/**
 * foto-actions-rellenar-desde.test.ts — el borde de «Rellenar desde la semana
 * X»: la acción `fillFotoGrid` hace llegar la semana elegida al núcleo
 * (`FillFotoOptions.desdeWeekStart`) y rechaza una fecha mal formada. El efecto
 * sobre la BD está probado en lib/periodization/foto-fill-semanas-del-entrenador.test.ts.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/auth", () => ({
  requireCoach: vi.fn(async () => ({ id: "coach-1" })),
  requireCoachPage: vi.fn(async () => ({ id: "coach-1" })),
  getCurrentCoach: vi.fn(async () => ({ id: "coach-1" })),
  requireUser: vi.fn(async () => ({ id: "coach-1" })),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({ from: () => ({}) })),
}));

const fillCore = vi.fn<(...args: unknown[]) => Promise<unknown>>(async () => ({
  ok: true as const,
  filledMicrocycles: 3,
  cells: 9,
  planVolumeRows: 0,
  tssRows: 0,
}));
vi.mock("@/lib/periodization/foto-fill-core", async (orig) => ({
  ...(await orig<typeof import("@/lib/periodization/foto-fill-core")>()),
  fillFotoGridCore: (...args: unknown[]) => fillCore(...args),
}));

import { fillFotoGrid } from "./foto-actions";

const PERIO = "10000000-0000-4000-8000-000000000001";

describe("fillFotoGrid · desdeSemana", () => {
  beforeEach(() => fillCore.mockClear());

  it("pasa la semana elegida al núcleo como desdeWeekStart", async () => {
    const r = await fillFotoGrid({ periodizationId: PERIO, mode: "fill-empty", desdeSemana: "2026-01-19" });
    expect(r.ok).toBe(true);
    expect(fillCore).toHaveBeenCalledWith(expect.anything(), PERIO, "fill-empty", "coach-1", {
      desdeWeekStart: "2026-01-19",
    });
  });

  it("sin semana → todo el plan, exactamente como antes (sin opciones)", async () => {
    await fillFotoGrid({ periodizationId: PERIO, mode: "overwrite" });
    expect(fillCore).toHaveBeenCalledWith(expect.anything(), PERIO, "overwrite", "coach-1", undefined);
  });

  it("una fecha mal formada no llega al motor", async () => {
    const r = await fillFotoGrid({ periodizationId: PERIO, mode: "fill-empty", desdeSemana: "semana 3" });
    expect(r.ok).toBe(false);
    expect(fillCore).not.toHaveBeenCalled();
  });
});
