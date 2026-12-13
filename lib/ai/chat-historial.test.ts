/**
 * M2 (auditoría 13-dic-2026): el historial que manda el cliente al chat tiene tope.
 */
import { describe, expect, it } from "vitest";

import {
  CHAT_HISTORIAL_MAX_MENSAJES,
  recortarHistorial,
} from "@/lib/ai/chat-presupuesto";

const msg = (i: number, texto = "hola") => ({ id: `m${i}`, role: i % 2 ? "assistant" : "user", parts: [{ type: "text", text: texto }] });

describe("recortarHistorial", () => {
  it("un historial corto pasa entero", () => {
    const h = [msg(0), msg(1), msg(2)];
    expect(recortarHistorial(h)).toEqual({ ok: true, mensajes: h, descartados: 0 });
  });

  it("se queda con los ÚLTIMOS N mensajes, en su orden", () => {
    const h = Array.from({ length: CHAT_HISTORIAL_MAX_MENSAJES + 25 }, (_, i) => msg(i));
    const r = recortarHistorial(h);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.mensajes).toHaveLength(CHAT_HISTORIAL_MAX_MENSAJES);
    expect(r.mensajes.at(-1)).toBe(h.at(-1));
    expect(r.mensajes[0]).toBe(h[25]);
    expect(r.descartados).toBe(25);
  });

  it("tope de caracteres: corta los antiguos y conserva el último", () => {
    const h = [msg(0, "a".repeat(500)), msg(1, "b".repeat(500)), msg(2, "c")];
    const r = recortarHistorial(h, { maxCaracteres: 700 });
    expect(r).toMatchObject({ ok: true, descartados: 1 });
    if (r.ok) expect(r.mensajes.map((m) => m.id)).toEqual(["m1", "m2"]);
  });

  it("un último mensaje enorme se rechaza; vacío también", () => {
    expect(recortarHistorial([msg(0, "x".repeat(2000))], { maxPorMensaje: 1000 })).toEqual({
      ok: false,
      motivo: "mensaje_demasiado_grande",
    });
    expect(recortarHistorial([])).toEqual({ ok: false, motivo: "vacio" });
  });
});
