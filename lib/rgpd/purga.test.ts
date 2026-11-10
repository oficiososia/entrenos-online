import { describe, expect, it, vi } from "vitest";

import { pasadaDeLaPurga } from "./purga";

function cliente(rpc: { data: unknown; error: { message: string; code?: string } | null }) {
  const llamadas: Array<{ fn: string; args?: Record<string, unknown> }> = [];
  const c = {
    rpc: (fn: string, args?: Record<string, unknown>) => {
      llamadas.push({ fn, args });
      return Promise.resolve(rpc);
    },
  };
  return { c, llamadas };
}

describe("pasadaDeLaPurga", () => {
  it("pasa a la base las fechas de corte de los plazos y devuelve los ficheros como pendientes, sin quitarlos", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { c, llamadas } = cliente({
      data: {
        altas_vaciadas: 2,
        atletas_borrados: 1,
        pendientes: [{ bucket: "chat-adjuntos", path: "a/1.jpg" }],
      },
      error: null,
    });
    // Sin `storage`: la purga no puede (ni debe) tocar el almacén.
    const r = await pasadaDeLaPurga({ cliente: c, secreto: "s", ahora: new Date("2026-11-01T03:30:00Z") });
    expect(llamadas).toEqual([
      {
        fn: "rgpd_purga",
        args: {
          p_secret: "s",
          p_baja_antes_de: "2025-11-01T03:30:00.000Z",
          p_alta_resuelta_antes_de: "2026-10-02T03:30:00.000Z",
        },
      },
      { fn: "consentimientos_purgar", args: { p_secret: "s", p_bloqueada_antes_de: "2023-11-01T03:30:00.000Z" } },
    ]);
    expect(r).toEqual({
      ok: true,
      altasVaciadas: 2,
      atletasBorrados: 1,
      pendientes: [{ bucket: "chat-adjuntos", path: "a/1.jpg" }],
      pruebasPurgadas: 0,
    });
    expect(console.warn).toHaveBeenCalledOnce();
  });

  it("si falta consentimientos_purgar (sin la migración 13), la pasada sigue siendo buena", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const c = {
      rpc: (fn: string) =>
        Promise.resolve(
          fn === "rgpd_purga"
            ? { data: { altas_vaciadas: 0, atletas_borrados: 0, pendientes: [] }, error: null }
            : { data: null, error: { message: "no existe", code: "PGRST202" } },
        ),
    };
    expect(await pasadaDeLaPurga({ cliente: c, secreto: "s", ahora: new Date() })).toMatchObject({
      ok: true,
      pruebasPurgadas: null,
    });
  });

  it("si la RPC falla, lo dice", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { c } = cliente({ data: null, error: { message: "unauthorized", code: "28000" } });
    expect(await pasadaDeLaPurga({ cliente: c, secreto: "x", ahora: new Date() })).toMatchObject({ ok: false });
  });
});
