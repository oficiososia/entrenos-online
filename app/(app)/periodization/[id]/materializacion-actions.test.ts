/**
 * materializacion-actions.test.ts — el horizonte AVISA al abrir y solo ESCRIBE
 * al pulsar «Rellenar» (Funciona-3).
 *
 * Lo que se fija:
 *   · al abrir solo se DETECTA: la acción del aviso no llama nunca a la que
 *     escribe (antes `materializarAlAbrir` escribía sola);
 *   · «Rellenar» escribe SOLO las semanas que él vio (`soloEstas`);
 *   · el aviso nunca lanza, ni con el núcleo reventando ni sin sesión;
 *   · un id que no es un UUID no llega al núcleo.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const PLAN = "33333333-3333-4333-8333-333333333333";
const MC = "44444444-4444-4444-8444-444444444444";

const requireUserMock = vi.fn(async () => ({ id: "coach-1" }));
vi.mock("@/lib/auth", () => ({ requireCoach: () => requireUserMock(),
  requireCoachPage: () => requireUserMock(),
  getCurrentCoach: () => requireUserMock(),
  requireUser: () => requireUserMock() }));

const revalidatePathMock = vi.fn();
vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => revalidatePathMock(...args),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ from: () => ({}), rpc: async () => ({}) }),
}));

const detectarMock = vi.fn();
const materializarMock = vi.fn();
vi.mock("@/lib/periodization/materializacion-automatica", () => ({
  detectarSemanasDelHorizonte: (...args: unknown[]) => detectarMock(...args),
  materializarSemanasDelHorizonte: (...args: unknown[]) => materializarMock(...args),
}));

// Sin tabla de lotes en este cliente falso: la pasada corre sin «Deshacer».
vi.mock("@/lib/periodization/lotes-deshacer", () => ({
  conLote: async (_s: unknown, _a: unknown, pasada: () => Promise<unknown>) => ({
    resultado: await pasada(),
    loteId: null,
  }),
}));

import {
  rellenarSemanasDelHorizonte,
  semanasDelHorizontePorRellenar,
} from "./materializacion-actions";

beforeEach(() => {
  vi.clearAllMocks();
  requireUserMock.mockResolvedValue({ id: "coach-1" });
  detectarMock.mockResolvedValue({ ids: [MC], weekStarts: ["2026-10-19"], motivo: null });
  materializarMock.mockResolvedValue({
    materializadas: [MC],
    weekStarts: ["2026-10-19"],
    created: 6,
    motivo: null,
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("al abrir el plan: SOLO avisa", () => {
  it("devuelve las semanas vacías del horizonte y NO escribe nada", async () => {
    await expect(semanasDelHorizontePorRellenar(PLAN)).resolves.toEqual({
      ids: [MC],
      weekStarts: ["2026-10-19"],
    });
    expect(materializarMock).not.toHaveBeenCalled();
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("un id que no es UUID no llega al núcleo", async () => {
    await expect(semanasDelHorizontePorRellenar("no-soy-un-uuid")).resolves.toEqual({ ids: [], weekStarts: [] });
    expect(detectarMock).not.toHaveBeenCalled();
  });

  it("si el núcleo LANZA, no propaga: la página se sigue viendo", async () => {
    detectarMock.mockRejectedValue(new Error("boom"));
    await expect(semanasDelHorizontePorRellenar(PLAN)).resolves.toEqual({ ids: [], weekStarts: [] });
  });

  it("sin sesión tampoco propaga", async () => {
    requireUserMock.mockRejectedValue(new Error("no auth"));
    await expect(semanasDelHorizontePorRellenar(PLAN)).resolves.toEqual({ ids: [], weekStarts: [] });
    expect(detectarMock).not.toHaveBeenCalled();
  });
});

describe("«Rellenar»: escribe solo lo que él vio", () => {
  it("pasa las semanas pedidas como `soloEstas` y revalida", async () => {
    const r = await rellenarSemanasDelHorizonte(PLAN, [MC]);
    expect(r).toEqual({ ok: true, weekStarts: ["2026-10-19"], created: 6, loteId: null });
    expect(materializarMock).toHaveBeenCalledWith(expect.anything(), PLAN, "coach-1", { soloEstas: [MC] });
    expect(revalidatePathMock).toHaveBeenCalledWith(`/periodization/${PLAN}`, "page");
  });

  it("sin semanas válidas no escribe", async () => {
    const r = await rellenarSemanasDelHorizonte(PLAN, ["x"]);
    expect(r.ok).toBe(false);
    expect(materializarMock).not.toHaveBeenCalled();
  });
});
