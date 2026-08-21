/**
 * materializacion-actions.test.ts — el DISPARO al abrir el plan.
 *
 * Lo que se fija aquí es el CONTRATO de la acción, que es el que sostiene «la
 * materialización es un extra y jamás puede tumbar la página»:
 *   · nunca lanza — ni con el núcleo reventando, ni sin sesión;
 *   · solo revalida cuando de verdad se ha escrito algo;
 *   · un id que no es un UUID no llega al núcleo.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const PLAN = "33333333-3333-4333-8333-333333333333";

const requireUserMock = vi.fn(async () => ({ id: "coach-1" }));
vi.mock("@/lib/auth", () => ({ requireUser: () => requireUserMock() }));

const revalidatePathMock = vi.fn();
vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => revalidatePathMock(...args),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ from: () => ({}), rpc: async () => ({}) }),
}));

const materializarMock = vi.fn();
vi.mock("@/lib/periodization/materializacion-automatica", () => ({
  materializarSemanasDelHorizonte: (...args: unknown[]) => materializarMock(...args),
}));

import { materializarAlAbrir } from "./materializacion-actions";

const NADA = { materializadas: [], weekStarts: [], created: 0, motivo: "sin_candidatas" };

beforeEach(() => {
  vi.clearAllMocks();
  requireUserMock.mockResolvedValue({ id: "coach-1" });
  materializarMock.mockResolvedValue(NADA);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("materializarAlAbrir", () => {
  it("devuelve las semanas y revalida cuando se ha materializado algo", async () => {
    materializarMock.mockResolvedValue({
      materializadas: ["mc2"],
      weekStarts: ["2026-01-05"],
      created: 6,
      motivo: null,
    });

    await expect(materializarAlAbrir(PLAN)).resolves.toEqual({
      weekStarts: ["2026-01-05"],
      created: 6,
    });
    expect(revalidatePathMock).toHaveBeenCalledWith(`/periodization/${PLAN}`, "page");
  });

  it("NO revalida cuando no se ha tocado nada — el caso normal", async () => {
    await expect(materializarAlAbrir(PLAN)).resolves.toEqual({ weekStarts: [], created: 0 });
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("un id que no es UUID no llega al núcleo", async () => {
    await expect(materializarAlAbrir("no-soy-un-uuid")).resolves.toEqual({
      weekStarts: [],
      created: 0,
    });
    expect(materializarMock).not.toHaveBeenCalled();
  });

  it("si el núcleo LANZA, la acción no propaga: la página se sigue viendo", async () => {
    materializarMock.mockRejectedValue(new Error("boom"));
    await expect(materializarAlAbrir(PLAN)).resolves.toEqual({ weekStarts: [], created: 0 });
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("sin sesión tampoco propaga", async () => {
    requireUserMock.mockRejectedValue(new Error("no auth"));
    await expect(materializarAlAbrir(PLAN)).resolves.toEqual({ weekStarts: [], created: 0 });
    expect(materializarMock).not.toHaveBeenCalled();
  });
});
