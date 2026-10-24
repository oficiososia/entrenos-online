import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";

const { backfillMock } = vi.hoisted(() => ({ backfillMock: vi.fn() }));
vi.mock("@/lib/actividades/metrics-backfill", () => ({ backfillTssForAthlete: backfillMock }));

import { recalcularTssDelAtleta } from "./recalcular-tss";

const cliente = {} as SupabaseClient<Database>;

beforeEach(() => {
  backfillMock.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("recalcularTssDelAtleta", () => {
  it("recalcula TODAS (forceAll, sin `soloFuente`) y cuenta lo que pasó", async () => {
    backfillMock.mockResolvedValue({ updated: 7, skipped: 0, unscored: 2, blocked: 1 });
    const r = await recalcularTssDelAtleta(cliente, "a1", "prueba");
    expect(backfillMock).toHaveBeenCalledWith(cliente, "a1", { forceAll: true });
    expect(r).toEqual({ estado: "recalculado", actualizadas: 7, sinBase: 2, bloqueadas: 1 });
  });

  it("si revienta, no tumba el guardado: lo devuelve como «fallido»", async () => {
    backfillMock.mockRejectedValue(new Error("timeout"));
    expect(await recalcularTssDelAtleta(cliente, "a1", "prueba")).toEqual({ estado: "fallido", motivo: "timeout" });
  });
});
