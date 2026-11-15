import { afterEach, describe, expect, it, vi } from "vitest";

import { abrirMetasDelMes } from "@/lib/grupo-social/metas-abrir-mes";

afterEach(() => vi.restoreAllMocks());

describe("abrirMetasDelMes", () => {
  it("llama a grupo_metas_abrir_mes con el secreto y devuelve cuántos grupos abrió", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 2, error: null });
    expect(await abrirMetasDelMes({ rpc }, "s3")).toEqual({ ok: true, abiertos: 2 });
    expect(rpc).toHaveBeenCalledWith("grupo_metas_abrir_mes", { p_secreto: "s3" });
  });

  it("un error de la base (o la migración sin pegar) no lanza", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: "function does not exist" } });
    expect(await abrirMetasDelMes({ rpc }, "s3")).toEqual({ ok: false, mensaje: "function does not exist" });
    expect(await abrirMetasDelMes({ rpc: vi.fn().mockRejectedValue(new Error("red")) }, "s3")).toMatchObject({ ok: false });
  });
});
