import { describe, expect, it, vi } from "vitest";

import { COLUMNAS_DEL_CHAT, leerChatDelAtleta, mensajesDelChat, PREGUNTA_DE_SALUD_GUARDADA } from "./chat-del-atleta";

/**
 * El hilo que ve el entrenador (decisión P-2): quién escribió cada mensaje
 * (la IA solo si `generado_por_ia`, RIA art. 50.2), la pregunta de salud sin
 * texto y «sin activar» cuando falta la migración 37.
 */

const fila = (id: string, rol: string, texto: string, at: string, ia: boolean | null = null) => ({ id, rol, texto, created_at: at, generado_por_ia: ia, rechazo: null });

describe("mensajesDelChat", () => {
  it("del más antiguo al más nuevo, con su autor", () => {
    const m = mensajesDelChat([
      fila("r2", "asistente", "Respuesta automática, sin IA: …", "2026-12-01T10:01:00Z", false),
      fila("p2", "atleta", PREGUNTA_DE_SALUD_GUARDADA, "2026-12-01T10:00:00Z"),
      fila("r1", "asistente", "La consigna cierra a las 07:45.", "2026-11-30T10:00:01Z", true),
      fila("p1", "atleta", "¿Consigna?", "2026-11-30T10:00:00Z"),
    ]);
    expect(m.map((x) => [x.id, x.autor, x.deSalud])).toEqual([
      ["p1", "atleta", false],
      ["r1", "ia", false],
      ["p2", "atleta", true],
      ["r2", "reglas", false],
    ]);
  });

  it("el entrenador ve las citas como se guardaron, con la regla y su grado (al atleta no: juicio 29-nov #10)", () => {
    const [m] = mensajesDelChat([
      {
        ...fila("r", "asistente", "Come 2-3 h antes.", "2026-12-01T10:00:00Z", true),
        citas: [{ tipo: "regla", texto: "Regla H1 del informe · evidencia muy baja", url: null }, { tipo: "regla", texto: "Regla H1 del informe · evidencia muy baja", url: null }, { x: 1 }],
      },
    ]);
    expect(m!.citas).toEqual(["Regla H1 del informe · evidencia muy baja"]);
  });

  it("sin la marca de IA, no se da por IA; lo que no tiene forma, fuera", () => {
    const m = mensajesDelChat([fila("r", "asistente", "x", "2026-12-01T10:00:00Z"), { id: 1 }, null, fila("q", "otro", "x", "2026-12-01T10:00:00Z")]);
    expect(m).toEqual([{ id: "r", autor: "reglas", texto: "x", deSalud: false, at: "2026-12-01T10:00:00Z", citas: [] }]);
  });
});

function cliente(r: { data: unknown; error: { code: string; message: string } | null }) {
  const llamadas: Array<[string, unknown[]]> = [];
  const q = {
    select: (...a: unknown[]) => (llamadas.push(["select", a]), q),
    eq: (...a: unknown[]) => (llamadas.push(["eq", a]), q),
    order: (...a: unknown[]) => (llamadas.push(["order", a]), q),
    limit: (...a: unknown[]) => (llamadas.push(["limit", a]), Promise.resolve(r)),
  };
  return { cliente: { from: (t: string) => (llamadas.push(["from", [t]]), q) }, llamadas };
}

describe("leerChatDelAtleta", () => {
  it("lee el hilo del informe con la sesión (la RLS filtra lo de antes de la política)", async () => {
    const { cliente: c, llamadas } = cliente({ data: [fila("p1", "atleta", "¿Consigna?", "2026-11-30T10:00:00Z")], error: null });
    const r = await leerChatDelAtleta(c, "inf-1");
    expect(r).toEqual({ ok: true, mensajes: [{ id: "p1", autor: "atleta", texto: "¿Consigna?", deSalud: false, at: "2026-11-30T10:00:00Z", citas: [] }] });
    expect(llamadas).toContainEqual(["from", ["chat_carrera_mensajes"]]);
    expect(llamadas).toContainEqual(["select", [COLUMNAS_DEL_CHAT]]);
    expect(llamadas).toContainEqual(["eq", ["informe_id", "inf-1"]]);
  });

  it("sin la migración 37 (no existe `generado_por_ia`): sin activar, no «vacío»", async () => {
    const { cliente: c } = cliente({ data: null, error: { code: "42703", message: "column chat_carrera_mensajes.generado_por_ia does not exist" } });
    expect(await leerChatDelAtleta(c, "inf-1")).toEqual({ ok: false, sinActivar: true });
  });

  it("otro fallo: error, y no deja el texto en el registro", async () => {
    const espia = vi.spyOn(console, "error").mockImplementation(() => {});
    const { cliente: c } = cliente({ data: null, error: { code: "57014", message: "canceling statement" } });
    expect(await leerChatDelAtleta(c, "inf-1")).toEqual({ ok: false, sinActivar: false });
    expect(espia).toHaveBeenCalledWith("[competiciones.chat]", "57014");
    espia.mockRestore();
  });
});
