import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

import { puedeQuitarSobrantes } from "./sobrantes-en-icu-queries";

const conRpc = (r: { data: unknown; error: { code?: string; message: string } | null }) => {
  const rpc = vi.fn(async () => r);
  return { supabase: { rpc } as unknown as SupabaseClient, rpc };
};

describe("puedeQuitarSobrantes", () => {
  it("pregunta por el atleta y dice sí solo con un true", async () => {
    const { supabase, rpc } = conRpc({ data: true, error: null });
    expect(await puedeQuitarSobrantes(supabase, "a1")).toBe(true);
    expect(rpc).toHaveBeenCalledWith("icu_puede_quitar_sobrantes", { p_athlete_id: "a1" });
    expect(await puedeQuitarSobrantes(conRpc({ data: false, error: null }).supabase, "a1")).toBe(false);
    expect(await puedeQuitarSobrantes(conRpc({ data: null, error: null }).supabase, "a1")).toBe(false);
  });

  it("sin la migración, o si la base falla, no", async () => {
    expect(await puedeQuitarSobrantes(conRpc({ data: null, error: { code: "PGRST202", message: "no está" } }).supabase, "a1")).toBe(false);
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await puedeQuitarSobrantes(conRpc({ data: null, error: { code: "57014", message: "timeout" } }).supabase, "a1")).toBe(false);
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });
});
