/**
 * Las escrituras de la pestaña «Comunidad»: validan antes de llamar a la base,
 * mandan a la RPC lo que espera, quitan la foto del bucket al borrar y no
 * dan por buena una meta que la RLS no dejó escribir.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  borrarComentario,
  borrarDelTablon,
  comentar,
  fijarEnTablon,
  guardarMetaSemanal,
  MENSAJE_SIN_ACTIVAR,
  publicarEnTablon,
  type ComunidadEscrituraSupabase,
} from "@/lib/grupo-social/comunidad-escritura";

const GRUPO = "11111111-1111-4111-8111-111111111111";
const FICHERO = "33333333-3333-4333-8333-333333333333";
const FOTO = { path: `${GRUPO}/${FICHERO}.jpg`, mime: "image/jpeg", bytes: 1234 };

type Respuesta = { data: unknown; error: { code?: string; message?: string } | null };

function cliente(rpcs: Record<string, Respuesta> = {}, update: Respuesta = { data: [{ id: GRUPO }], error: null }) {
  const rpc = vi.fn(async (...a: [fn: string, args?: Record<string, unknown>]) => rpcs[a[0]] ?? { data: null, error: null });
  const remove = vi.fn(async () => ({ error: null }));
  const storageFrom = vi.fn(() => ({ remove }));
  const select = vi.fn(async () => update);
  const eq = vi.fn(() => ({ select }));
  const upd = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ update: upd }));
  const c: ComunidadEscrituraSupabase = { rpc, from, storage: { from: storageFrom } };
  return { ...c, rpc, from, remove, storageFrom, upd, eq };
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

describe("publicarEnTablon", () => {
  it("texto: llama a la RPC con el texto recortado y sin foto", async () => {
    const c = cliente({ grupo_tablon_publicar: { data: "t1", error: null } });
    const r = await publicarEnTablon(c, { groupId: GRUPO, cuerpo: "  Mañana, quedada a las 8  ", fijado: true });
    expect(r).toEqual({ ok: true, datos: { id: "t1", cuerpo: "Mañana, quedada a las 8", adjunto: null } });
    expect(c.rpc).toHaveBeenCalledWith("grupo_tablon_publicar", {
      p_group_id: GRUPO,
      p_cuerpo: "Mañana, quedada a las 8",
      p_adjunto_path: null,
      p_adjunto_mime: null,
      p_adjunto_bytes: null,
      p_fijado: true,
    });
  });

  it("solo foto: vale sin texto y manda la ruta", async () => {
    const c = cliente({ grupo_tablon_publicar: { data: "t2", error: null } });
    const r = await publicarEnTablon(c, { groupId: GRUPO, cuerpo: "", adjunto: FOTO });
    expect(r.ok).toBe(true);
    expect(c.rpc.mock.calls[0]![1]).toMatchObject({ p_adjunto_path: FOTO.path, p_adjunto_mime: "image/jpeg", p_adjunto_bytes: 1234 });
  });

  it("no llama a la base si no hay nada o si la foto es de otro grupo", async () => {
    const c = cliente();
    expect((await publicarEnTablon(c, { groupId: GRUPO, cuerpo: "  " })).ok).toBe(false);
    expect((await publicarEnTablon(c, { groupId: GRUPO, cuerpo: "x", adjunto: { ...FOTO, path: `otro/${FICHERO}.jpg` } })).ok).toBe(false);
    expect(c.rpc).not.toHaveBeenCalled();
  });

  it("los motivos de la RPC llegan legibles; sin la migración, lo dice", async () => {
    const ajeno = cliente({ grupo_tablon_publicar: { data: null, error: { code: "42501", message: "grupo_social: solo_entrenador" } } });
    expect(await publicarEnTablon(ajeno, { groupId: GRUPO, cuerpo: "x" })).toEqual({ ok: false, error: "Este grupo no es tuyo." });
    const sin = cliente({ grupo_tablon_publicar: { data: null, error: { code: "PGRST202", message: "Could not find the function" } } });
    expect(await publicarEnTablon(sin, { groupId: GRUPO, cuerpo: "x" })).toEqual({ ok: false, error: MENSAJE_SIN_ACTIVAR });
  });
});

describe("fijar y borrar en el tablón", () => {
  it("fijar: false de la RPC = ya no está", async () => {
    expect(await fijarEnTablon(cliente({ grupo_tablon_fijar: { data: true, error: null } }), "t1", true)).toEqual({ ok: true, datos: undefined });
    expect((await fijarEnTablon(cliente({ grupo_tablon_fijar: { data: false, error: null } }), "t1", true)).ok).toBe(false);
  });

  it("borrar con foto: quita el fichero de grupo-adjuntos", async () => {
    const c = cliente({ grupo_tablon_borrar: { data: FOTO.path, error: null } });
    expect((await borrarDelTablon(c, "t1")).ok).toBe(true);
    expect(c.storageFrom).toHaveBeenCalledWith("grupo-adjuntos");
    expect(c.remove).toHaveBeenCalledWith([FOTO.path]);
  });

  it("borrar sin foto: no toca el bucket; y si el bucket falla, la entrada ya no está (ok)", async () => {
    const sinFoto = cliente({ grupo_tablon_borrar: { data: null, error: null } });
    expect((await borrarDelTablon(sinFoto, "t1")).ok).toBe(true);
    expect(sinFoto.remove).not.toHaveBeenCalled();

    const falla = cliente({ grupo_tablon_borrar: { data: FOTO.path, error: null } });
    falla.remove.mockResolvedValueOnce({ error: { message: "x" } } as never);
    expect((await borrarDelTablon(falla, "t1")).ok).toBe(true);
  });
});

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
