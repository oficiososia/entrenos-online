import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import { BUCKET_FOTOS, SEGUNDOS_URL_FOTO, firmarFotosDeAtletas, type ClienteDeFotos } from "./photo";

function cliente(respuesta: Awaited<ReturnType<ReturnType<ClienteDeFotos["storage"]["from"]>["createSignedUrls"]>>) {
  const llamadas: Array<{ bucket: string; paths: string[]; ttl: number }> = [];
  const c: ClienteDeFotos = {
    storage: {
      from: (bucket) => ({
        createSignedUrls: (paths, ttl) => {
          llamadas.push({ bucket, paths, ttl });
          return Promise.resolve(respuesta);
        },
      }),
    },
  };
  return { c, llamadas };
}

describe("firmarFotosDeAtletas", () => {
  it("firma en UNA petición, sin nulos ni repetidos, en el bucket privado", async () => {
    const { c, llamadas } = cliente({
      data: [
        { path: "c/a1/avatar.jpg", signedUrl: "https://s/1?token=x", error: null },
        { path: "c/a2/avatar.png", signedUrl: null, error: "Object not found" },
      ],
      error: null,
    });
    const urls = await firmarFotosDeAtletas(c, ["c/a1/avatar.jpg", null, "c/a2/avatar.png", "c/a1/avatar.jpg", ""]);
    expect(llamadas).toEqual([
      { bucket: BUCKET_FOTOS, paths: ["c/a1/avatar.jpg", "c/a2/avatar.png"], ttl: SEGUNDOS_URL_FOTO },
    ]);
    expect([...urls]).toEqual([["c/a1/avatar.jpg", "https://s/1?token=x"]]);
  });

  it("sin fotos no pide nada; si la firma falla, no hay foto (nunca la URL pública)", async () => {
    const vacio = cliente({ data: [], error: null });
    expect((await firmarFotosDeAtletas(vacio.c, [null, undefined])).size).toBe(0);
    expect(vacio.llamadas).toEqual([]);

    vi.spyOn(console, "error").mockImplementation(() => {});
    const falla = cliente({ data: null, error: { message: "new row violates row-level security" } });
    expect((await firmarFotosDeAtletas(falla.c, ["c/a/avatar.jpg"])).size).toBe(0);
  });
});
