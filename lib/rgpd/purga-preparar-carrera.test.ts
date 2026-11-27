import { describe, expect, it, vi } from "vitest";

import { pasadaDePrepararCarrera } from "@/lib/rgpd/purga-preparar-carrera";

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

describe("pasadaDePrepararCarrera", () => {
  it("manda los cortes de plazos.ts y devuelve lo borrado", async () => {
    const { c, llamadas } = cliente({
      data: { sin_confirmar: 2, peticiones: 1, informes_atletas: 3, comerciales: 0, contadores: 40, envios: 5 },
      error: null,
    });
    const r = await pasadaDePrepararCarrera({ cliente: c, secreto: "s", ahora: new Date("2027-03-31T03:30:00Z") });
    expect(llamadas[0]!.fn).toBe("preparar_carrera_purgar");
    expect(llamadas[0]!.args).toEqual({
      p_secret: "s",
      p_sin_confirmar_antes_de: "2027-03-28T03:30:00.000Z",
      p_carrera_antes_de: "2027-03-01",
      p_pedida_antes_de: "2026-03-31T03:30:00.000Z",
      p_comercial_antes_de: "2026-03-31T03:30:00.000Z",
      p_contadores_antes_de: "2027-03-30T02:30:00.000Z",
      p_envios_antes_de: "2024-03-31T03:30:00.000Z",
    });
    expect(r).toEqual({ ok: true, sinConfirmar: 2, peticiones: 1, informesAtletas: 3, comerciales: 0, contadores: 40, envios: 5 });
  });

  it("sin la migración: no falla la pasada, dice que no está activada", async () => {
    const { c } = cliente({ data: null, error: { message: "Could not find the function", code: "PGRST202" } });
    expect(await pasadaDePrepararCarrera({ cliente: c, secreto: "s", ahora: new Date() })).toEqual({ ok: false, sinActivar: true });
  });

  it("otro error: lo registra y no dice «sin activar»", async () => {
    const espia = vi.spyOn(console, "error").mockImplementation(() => {});
    const { c } = cliente({ data: null, error: { message: "corte fuera de rango", code: "22023" } });
    expect(await pasadaDePrepararCarrera({ cliente: c, secreto: "s", ahora: new Date() })).toEqual({ ok: false, sinActivar: false });
    expect(espia).toHaveBeenCalled();
    espia.mockRestore();
  });
});
