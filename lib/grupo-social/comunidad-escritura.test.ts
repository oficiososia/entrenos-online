/**
 * Las escrituras de la pestaña «Comunidad»: validan antes de llamar a la base,
 * mandan a la RPC lo que espera y no
 * dan por buena una meta que la RLS no dejó escribir.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  borrarComentario,
  comentar,
  guardarMetaSemanal,
  MENSAJE_SIN_ACTIVAR,
  type ComunidadEscrituraSupabase,
} from "@/lib/grupo-social/comunidad-escritura";

const GRUPO = "11111111-1111-4111-8111-111111111111";

type Respuesta = { data: unknown; error: { code?: string; message?: string } | null };

function cliente(rpcs: Record<string, Respuesta> = {}, update: Respuesta = { data: [{ id: GRUPO }], error: null }) {
  const rpc = vi.fn(async (...a: [fn: string, args?: Record<string, unknown>]) => rpcs[a[0]] ?? { data: null, error: null });
  const select = vi.fn(async () => update);
  const eq = vi.fn(() => ({ select }));
  const upd = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ update: upd }));
  const c: ComunidadEscrituraSupabase = { rpc, from };
  return { ...c, rpc, from, upd, eq };
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

describe("comentarios", () => {
  it("comentar valida y manda el texto recortado", async () => {
    const c = cliente({ grupo_comentar: { data: "c1", error: null } });
    expect(await comentar(c, "sesion", "a1", "  ¡Bien!  ")).toEqual({ ok: true, datos: { id: "c1" } });
    expect(c.rpc).toHaveBeenCalledWith("grupo_comentar", { p_item_tipo: "sesion", p_item_id: "a1", p_cuerpo: "¡Bien!" });
    expect((await comentar(c, "sesion", "a1", " ")).ok).toBe(false);
  });

  it("borrar comentario: false = ya no está", async () => {
    expect((await borrarComentario(cliente({ grupo_borrar_comentario: { data: true, error: null } }), "c1")).ok).toBe(true);
    expect((await borrarComentario(cliente({ grupo_borrar_comentario: { data: false, error: null } }), "c1")).ok).toBe(false);
  });
});

describe("guardarMetaSemanal", () => {
  it("escribe la columna con un update normal", async () => {
    const c = cliente();
    expect(await guardarMetaSemanal(c, GRUPO, "80")).toEqual({ ok: true, datos: { meta: 80 } });
    expect(c.from).toHaveBeenCalledWith("athlete_groups");
    expect(c.upd).toHaveBeenCalledWith({ meta_semanal_pct: 80 });
    expect(c.eq).toHaveBeenCalledWith("id", GRUPO);
  });

  it("vacía = null (la de por defecto)", async () => {
    const c = cliente();
    expect(await guardarMetaSemanal(c, GRUPO, "")).toEqual({ ok: true, datos: { meta: null } });
    expect(c.upd).toHaveBeenCalledWith({ meta_semanal_pct: null });
  });

  it("cero filas (RLS: grupo ajeno) no es un éxito; fuera de rango ni llama", async () => {
    expect((await guardarMetaSemanal(cliente({}, { data: [], error: null }), GRUPO, "80")).ok).toBe(false);
    const c = cliente();
    expect((await guardarMetaSemanal(c, GRUPO, "150")).ok).toBe(false);
    expect(c.from).not.toHaveBeenCalled();
  });

  it("sin la columna: pendiente de activar", async () => {
    const c = cliente({}, { data: null, error: { code: "42703", message: "column does not exist" } });
    expect(await guardarMetaSemanal(c, GRUPO, "80")).toEqual({ ok: false, error: MENSAJE_SIN_ACTIVAR });
  });
});
