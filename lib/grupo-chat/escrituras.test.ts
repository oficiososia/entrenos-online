import { describe, expect, it, vi } from "vitest";

import { leerMensajes } from "@/lib/grupo-chat/contrato";
import { cancelarCita, enviarAlChat, guardarCita, MENSAJE_CHAT_SIN_ACTIVAR, silenciarEnElChat } from "@/lib/grupo-chat/escrituras";
import { leerPaginaDelChat } from "@/lib/grupo-chat/lecturas";
import { rutaDeFoto, validarCita, validarFotoChat, validarTextoChat } from "@/lib/grupo-chat/validar";

const G = "11111111-1111-4111-8111-111111111111";
const F = "22222222-2222-4222-8222-222222222222";

type R = { data: unknown; error: { code?: string; message?: string } | null };
function cliente(respuestas: Record<string, R>) {
  return { rpc: vi.fn(async (fn: string): Promise<R> => respuestas[fn] ?? { data: null, error: { message: "?" } }) };
}

describe("validar", () => {
  it("texto: recortado, vacío solo con foto, tope 2000", () => {
    expect(validarTextoChat("  hola ", false)).toEqual({ ok: true, valor: "hola" });
    expect(validarTextoChat("  ", false).ok).toBe(false);
    expect(validarTextoChat("", true)).toEqual({ ok: true, valor: "" });
    expect(validarTextoChat("a".repeat(2001), false).ok).toBe(false);
  });

  it("foto: en <grupo>/chat/, imagen y ≤ 2 MB", () => {
    const path = rutaDeFoto(G, F, "image/jpeg");
    expect(path).toBe(`${G}/chat/${F}.jpg`);
    expect(validarFotoChat({ path, mime: "image/jpeg", bytes: 1000 }, G).ok).toBe(true);
    expect(validarFotoChat({ path: `${G}/${F}.jpg`, mime: "image/jpeg", bytes: 1000 }, G).ok).toBe(false);
    expect(validarFotoChat({ path, mime: "image/heic", bytes: 1000 }, G).ok).toBe(false);
    expect(validarFotoChat({ path, mime: "image/jpeg", bytes: 3 * 1024 * 1024 }, G).ok).toBe(false);
  });

  it("cita: días para un horario, fecha para una quedada", () => {
    const base = { groupId: G, titulo: " Piscina ", deporte: "natacion" as const, hora: "07:00" };
    expect(validarCita({ ...base, tipo: "horario", diasSemana: [5, 1, 1] })).toMatchObject({ ok: true, valor: { titulo: "Piscina", diasSemana: [1, 5] } });
    expect(validarCita({ ...base, tipo: "horario", diasSemana: [] }).ok).toBe(false);
    expect(validarCita({ ...base, tipo: "quedada" }).ok).toBe(false);
    expect(validarCita({ ...base, tipo: "quedada", fecha: "2026-11-15", hora: "25:00" }).ok).toBe(false);
  });
});

describe("escrituras", () => {
  it("enviar: manda lo validado y devuelve el id", async () => {
    const c = cliente({ grupo_chat_enviar: { data: "m1", error: null } });
    expect(await enviarAlChat(c, { groupId: G, cuerpo: " hola ", fijar: true }, G)).toEqual({ ok: true, datos: { id: "m1", cuerpo: "hola" } });
    expect(c.rpc).toHaveBeenCalledWith("grupo_chat_enviar", expect.objectContaining({ p_group_id: G, p_cuerpo: "hola", p_fijar: true }));
  });

  it("los errores de la base se dicen en palabras; sin la migración, «no activado»", async () => {
    const menor = cliente({ grupo_chat_enviar: { data: null, error: { code: "42501", message: "grupo_chat: menor_solo_lee" } } });
    expect(await enviarAlChat(menor, { groupId: null, cuerpo: "x" }, null)).toEqual({ ok: false, error: "Puedes leer el chat, pero no escribir en él." });
    const sin = cliente({ grupo_chat_enviar: { data: null, error: { code: "PGRST202", message: "Could not find the function" } } });
    expect(await enviarAlChat(sin, { groupId: null, cuerpo: "x" }, null)).toEqual({ ok: false, error: MENSAJE_CHAT_SIN_ACTIVAR });
  });

  it("silenciar: hasta una fecha, «infinity» o quitar", async () => {
    const c = cliente({ grupo_chat_silenciar: { data: true, error: null } });
    expect((await silenciarEnElChat(c, F, "infinity")).ok).toBe(true);
    expect((await silenciarEnElChat(c, F, null)).ok).toBe(true);
    expect((await silenciarEnElChat(c, F, "mañana")).ok).toBe(false);
  });

  it("citas: guardar devuelve la cita y el aviso; cancelar un día", async () => {
    const c = cliente({
      grupo_citas_guardar: { data: [{ cita_id: "c1", mensaje_id: "m9" }], error: null },
      grupo_citas_cancelar: { data: "m10", error: null },
    });
    expect(await guardarCita(c, { groupId: G, tipo: "quedada", titulo: "Tirada", deporte: "carrera", fecha: "2026-11-15", hora: "08:30" })).toEqual({
      ok: true,
      datos: { citaId: "c1", mensajeId: "m9" },
    });
    expect(await cancelarCita(c, F, "2026-11-12", "cierre")).toEqual({ ok: true, datos: { mensajeId: "m10" } });
  });
});

describe("lecturas", () => {
  it("la página llega de lo último a lo primero y se ordena para leer", async () => {
    const c = cliente({
      grupo_chat_leer: {
        data: [
          { id: "b", group_id: G, tipo: "texto", cuerpo: "dos", creado_en: "2026-11-11T10:01:00Z" },
          { id: "a", group_id: G, tipo: "sistema", sistema_clave: "recordatorio", cuerpo: "uno", creado_en: "2026-11-11T10:00:00Z" },
        ],
        error: null,
      },
    });
    const r = await leerPaginaDelChat(c, G);
    expect(r.estado).toBe("ok");
    expect(r.estado === "ok" && r.datos.map((m) => m.cuerpo)).toEqual(["uno", "dos"]);
    expect(leerMensajes(null)).toEqual([]);
  });

  it("sin la migración: no_activado; sin grupo: sin_grupo", async () => {
    expect(await leerPaginaDelChat(cliente({ grupo_chat_leer: { data: null, error: { code: "42883", message: "x" } } }), null)).toEqual({ estado: "no_activado" });
    expect(await leerPaginaDelChat(cliente({ grupo_chat_leer: { data: null, error: { code: "42501", message: "grupo_chat: sin_grupo" } } }), null)).toEqual({
      estado: "sin_grupo",
    });
  });
});
