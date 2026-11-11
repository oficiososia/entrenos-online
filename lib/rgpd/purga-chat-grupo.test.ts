import { describe, expect, it, vi } from "vitest";

import { pasadaDelChatDelGrupo } from "@/lib/rgpd/purga-chat-grupo";

function cliente(rpc: { data: unknown; error: { message: string; code?: string } | null }, quitar = vi.fn()) {
  const llamadas: { fn: string; args?: Record<string, unknown> }[] = [];
  return {
    llamadas,
    quitar,
    c: {
      rpc: async (fn: string, args?: Record<string, unknown>) => {
        llamadas.push({ fn, args });
        return rpc;
      },
      storage: {
        from: (bucket: string) => ({
          remove: async (paths: string[]) => {
            quitar(bucket, paths);
            return { data: paths.map((p) => ({ name: p })), error: null };
          },
        }),
      },
    },
  };
}

describe("pasadaDelChatDelGrupo", () => {
  it("manda los cortes de plazos.ts y quita la cola de fotos", async () => {
    const { c, llamadas, quitar } = cliente({
      data: { mensajes: 3, fotos: 2, sistema: 1, avisos: 4, por_quitar: ["g/chat/a.jpg", "g/chat/b.jpg"] },
      error: null,
    });
    const r = await pasadaDelChatDelGrupo({ cliente: c, secreto: "s", ahora: new Date("2026-11-11T03:30:00Z") });
    expect(llamadas[0]!.fn).toBe("grupo_chat_purgar");
    expect(llamadas[0]!.args).toMatchObject({
      p_secreto: "s",
      p_mensajes_antes: "2025-11-11T03:30:00.000Z",
      p_fotos_antes: "2026-08-13T03:30:00.000Z",
      p_avisos_antes: "2026-08-13T03:30:00.000Z",
    });
    expect(quitar).toHaveBeenCalledWith("grupo-adjuntos", ["g/chat/a.jpg", "g/chat/b.jpg"]);
    expect(r).toEqual({ ok: true, mensajes: 3, fotos: 2, sistema: 1, avisos: 4, fotosQuitadas: 2, fotosPendientes: 0 });
  });

  it("sin la migración: no falla la pasada, dice que no está activada", async () => {
    const { c } = cliente({ data: null, error: { message: "Could not find the function", code: "PGRST202" } });
    expect(await pasadaDelChatDelGrupo({ cliente: c, secreto: "s", ahora: new Date() })).toEqual({ ok: false, sinActivar: true });
  });
});
