import { describe, expect, it, vi } from "vitest";

import { pasadaDelChatDeLaCarrera } from "@/lib/rgpd/purga-chat-carrera";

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

describe("pasadaDelChatDeLaCarrera", () => {
  it("manda el corte de 30 días de plazos.ts y devuelve lo borrado", async () => {
    const { c, llamadas } = cliente({ data: { mensajes: 7 }, error: null });
    const r = await pasadaDelChatDeLaCarrera({ cliente: c, secreto: "s", ahora: new Date("2027-03-31T03:30:00Z") });
    expect(llamadas).toEqual([{ fn: "chat_carrera_purgar", args: { p_secret: "s", p_antes_de: "2027-03-01T03:30:00.000Z" } }]);
    expect(r).toEqual({ ok: true, mensajes: 7 });
  });

  it("sin la migración: no falla la pasada, dice que no está activada", async () => {
    const { c } = cliente({ data: null, error: { message: "Could not find the function", code: "PGRST202" } });
    expect(await pasadaDelChatDeLaCarrera({ cliente: c, secreto: "s", ahora: new Date() })).toEqual({ ok: false, sinActivar: true });
  });

  it("otro error: lo registra y no dice «sin activar»", async () => {
    const espia = vi.spyOn(console, "error").mockImplementation(() => {});
    const { c } = cliente({ data: null, error: { message: "corte fuera de rango", code: "22023" } });
    expect(await pasadaDelChatDeLaCarrera({ cliente: c, secreto: "s", ahora: new Date() })).toEqual({ ok: false, sinActivar: false });
    expect(espia).toHaveBeenCalled();
    espia.mockRestore();
  });
});
