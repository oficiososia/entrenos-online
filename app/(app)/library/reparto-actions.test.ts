/**
 * Tests de `aplicarReparto` — la ÚNICA escritura del reparto.
 *
 * Lo que se protege:
 *  · que delegue en `updateBlockWarmupCooldown` en vez de escribir por su cuenta
 *    (si alguien mete aquí un `update` directo, el guard de propiedad se queda
 *    fuera y estos tests dejan de verlo);
 *  · que un fallo suelto no se lleve por delante el resto de la tanda;
 *  · que el mismo bloque repetido no pelee consigo mismo;
 *  · que la vuelta a la calma vaya a SU columna.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/auth", () => ({
  requireCoach: vi.fn(async () => ({ id: "user-123" })),
  requireCoachPage: vi.fn(async () => ({ id: "user-123" })),
  getCurrentCoach: vi.fn(async () => ({ id: "user-123" })),
  requireUser: vi.fn(async () => ({ id: "user-123" })),
}));

type Resultado = { ok: true } | { ok: false; error: string };
const updateMock = vi.fn(
  async (_input: { blockId: number }): Promise<Resultado> => ({ ok: true }),
);
vi.mock("@/app/(app)/library/blocks/[blockId]/actions", () => ({
  updateBlockWarmupCooldown: (input: { blockId: number }) => updateMock(input),
}));

import { aplicarReparto } from "./reparto-actions";

const PIEZA = "11111111-1111-4111-8111-111111111111";
const OTRA = "22222222-2222-4222-8222-222222222222";

beforeEach(() => {
  updateMock.mockReset();
  updateMock.mockResolvedValue({ ok: true });
});

describe("aplicarReparto — delega, no escribe", () => {
  it("llama una vez por bloque, con la columna del calentamiento", async () => {
    const res = await aplicarReparto({
      kind: "warmup",
      asignaciones: [
        { blockId: 1, sessionId: PIEZA },
        { blockId: 2, sessionId: OTRA },
      ],
    });
    expect(res.ok && res.data.aplicados).toBe(2);
    expect(updateMock).toHaveBeenCalledTimes(2);
    expect(updateMock).toHaveBeenCalledWith({
      blockId: 1,
      default_warmup_session_id: PIEZA,
    });
  });

  it("la vuelta a la calma va a su columna, no a la del calentamiento", async () => {
    await aplicarReparto({
      kind: "cooldown",
      asignaciones: [{ blockId: 7, sessionId: PIEZA }],
    });
    expect(updateMock).toHaveBeenCalledWith({
      blockId: 7,
      default_cooldown_session_id: PIEZA,
    });
  });

  it("`null` quita la pieza en vez de dejarla", async () => {
    await aplicarReparto({
      kind: "warmup",
      asignaciones: [{ blockId: 7, sessionId: null }],
    });
    expect(updateMock).toHaveBeenCalledWith({
      blockId: 7,
      default_warmup_session_id: null,
    });
  });

  it("un bloque repetido se resuelve una sola vez, con lo último", async () => {
    await aplicarReparto({
      kind: "warmup",
      asignaciones: [
        { blockId: 3, sessionId: PIEZA },
        { blockId: 3, sessionId: OTRA },
      ],
    });
    expect(updateMock).toHaveBeenCalledTimes(1);
    expect(updateMock).toHaveBeenCalledWith({
      blockId: 3,
      default_warmup_session_id: OTRA,
    });
  });
});

describe("aplicarReparto — un fallo no tira la tanda", () => {
  it("guarda los que puede y devuelve los que no, con su motivo", async () => {
    updateMock.mockImplementation(async ({ blockId }) =>
      blockId === 2
        ? { ok: false, error: "No tienes permisos sobre este bloque." }
        : { ok: true },
    );

    const res = await aplicarReparto({
      kind: "warmup",
      asignaciones: [1, 2, 3].map((blockId) => ({ blockId, sessionId: PIEZA })),
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.aplicados).toBe(2);
    expect(res.data.fallos).toEqual([
      { blockId: 2, error: "No tienes permisos sobre este bloque." },
    ]);
  });

  it("una excepción se convierte en fallo con nombre, no en pantalla en blanco", async () => {
    updateMock.mockRejectedValue(new Error("La red se cayó"));
    const res = await aplicarReparto({
      kind: "warmup",
      asignaciones: [{ blockId: 1, sessionId: PIEZA }],
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.aplicados).toBe(0);
    expect(res.data.fallos[0]!.error).toContain("La red se cayó");
  });
});

describe("aplicarReparto — la puerta de entrada", () => {
  it("una lista vacía no escribe nada y lo dice", async () => {
    const res = await aplicarReparto({ kind: "warmup", asignaciones: [] });
    expect(res.ok).toBe(false);
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("una tanda descomunal se rechaza entera, sin escribir la mitad", async () => {
    const res = await aplicarReparto({
      kind: "warmup",
      asignaciones: Array.from({ length: 601 }, (_, i) => ({
        blockId: i + 1,
        sessionId: PIEZA,
      })),
    });
    expect(res.ok).toBe(false);
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("un id de pieza que no es una pieza se rechaza antes de tocar nada", async () => {
    const res = await aplicarReparto({
      kind: "warmup",
      asignaciones: [{ blockId: 1, sessionId: "no-soy-un-uuid" }],
    });
    expect(res.ok).toBe(false);
    expect(updateMock).not.toHaveBeenCalled();
  });
});
