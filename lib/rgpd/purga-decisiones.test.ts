import { describe, expect, it, vi } from "vitest";

import { pasadaDeLasDecisiones } from "@/lib/rgpd/purga-decisiones";

function cliente(r: { data: unknown; error: { message: string; code?: string } | null }) {
  const llamadas: { fn: string; args?: Record<string, unknown> }[] = [];
  return {
    llamadas,
    c: {
      rpc: async (fn: string, args?: Record<string, unknown>) => {
        llamadas.push({ fn, args });
        return r;
      },
    },
  };
}

describe("pasadaDeLasDecisiones", () => {
  it("manda los cortes de plazos.ts (24 meses; 30 días lo nunca decidido) y devuelve lo hecho", async () => {
    const { c, llamadas } = cliente({ data: { viejas: 2, mostradas: 5, salud_quitada: 1 }, error: null });
    const r = await pasadaDeLasDecisiones({ cliente: c, secreto: "s", ahora: new Date("2027-03-31T03:30:00Z") });
    expect(llamadas).toEqual([
      {
        fn: "decisiones_purgar",
        args: { p_secret: "s", p_antes_de: "2025-03-31T03:30:00.000Z", p_mostradas_antes_de: "2027-03-01T03:30:00.000Z" },
      },
    ]);
    expect(r).toEqual({ ok: true, viejas: 2, mostradas: 5, saludQuitada: 1 });
  });

  it("sin la migración: no falla la pasada, dice que no está activada", async () => {
    const { c } = cliente({ data: null, error: { message: "Could not find the function", code: "PGRST202" } });
    expect(await pasadaDeLasDecisiones({ cliente: c, secreto: "s", ahora: new Date() })).toEqual({ ok: false, sinActivar: true });
  });

  it("otro error: lo registra y no dice «sin activar»", async () => {
    const espia = vi.spyOn(console, "error").mockImplementation(() => {});
    const { c } = cliente({ data: null, error: { message: "secreto", code: "42501" } });
    expect(await pasadaDeLasDecisiones({ cliente: c, secreto: "s", ahora: new Date() })).toEqual({ ok: false, sinActivar: false });
    expect(espia).toHaveBeenCalled();
    espia.mockRestore();
  });
});
