/**
 * Las actions de la pestaña «Comunidad»: piden la puerta de entrenador,
 * rechazan ids que no son uuid sin tocar la base, publicar programa el aviso
 * push SOLO si se publicó, y cada escritura devuelve la sección releída (o
 * `null` si la relectura falla: la escritura ya está hecha). Las capas de
 * abajo se simulan: aquí solo la orquestación.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const requireCoach = vi.fn(async () => ({ id: "coach-1" }));
vi.mock("@/lib/auth", () => ({ requireCoach: () => requireCoach() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(async () => ({ fake: true })) }));

const escritura = {
  publicarEnTablon: vi.fn(),
  fijarEnTablon: vi.fn(),
  borrarDelTablon: vi.fn(),
  comentar: vi.fn(),
  borrarComentario: vi.fn(),
  guardarMetaSemanal: vi.fn(),
};
vi.mock("@/lib/grupo-social/comunidad-escritura", () => ({
  publicarEnTablon: (...a: unknown[]) => escritura.publicarEnTablon(...a),
  fijarEnTablon: (...a: unknown[]) => escritura.fijarEnTablon(...a),
  borrarDelTablon: (...a: unknown[]) => escritura.borrarDelTablon(...a),
  comentar: (...a: unknown[]) => escritura.comentar(...a),
  borrarComentario: (...a: unknown[]) => escritura.borrarComentario(...a),
  guardarMetaSemanal: (...a: unknown[]) => escritura.guardarMetaSemanal(...a),
}));

const lecturas = { leerTablon: vi.fn(), leerComentarios: vi.fn(), leerFeed: vi.fn(), leerMeta: vi.fn() };
vi.mock("@/lib/grupo-social/comunidad-queries", () => ({
  leerTablon: (...a: unknown[]) => lecturas.leerTablon(...a),
  leerComentarios: (...a: unknown[]) => lecturas.leerComentarios(...a),
  leerFeed: (...a: unknown[]) => lecturas.leerFeed(...a),
  leerMeta: (...a: unknown[]) => lecturas.leerMeta(...a),
}));

const programarAvisoDelTablon = vi.fn();
vi.mock("@/lib/push/tablon-push", () => ({
  programarAvisoDelTablon: (...a: unknown[]) => programarAvisoDelTablon(...a),
}));
const programarAvisoDeComentario = vi.fn();
vi.mock("@/lib/push/comentario-push", () => ({
  programarAvisoDeComentario: (...a: unknown[]) => programarAvisoDeComentario(...a),
}));

import {
  borrarComentarioAction,
  borrarDelTablonAction,
  cargarFeedAction,
  comentarAction,
  guardarMetaAction,
  publicarEnTablonAction,
} from "./comunidad-actions";

const GRUPO = "11111111-1111-4111-8111-111111111111";
const ENTRADA = "22222222-2222-4222-8222-222222222222";
const TABLON = [{ id: ENTRADA, cuerpo: "hola" }];

beforeEach(() => {
  for (const f of [...Object.values(escritura), ...Object.values(lecturas)]) f.mockReset();
  programarAvisoDelTablon.mockReset();
  programarAvisoDeComentario.mockReset();
  requireCoach.mockClear();
  lecturas.leerTablon.mockResolvedValue({ estado: "ok", datos: TABLON });
  lecturas.leerComentarios.mockResolvedValue({ estado: "ok", datos: [] });
});

describe("publicarEnTablonAction", () => {
  it("publica, programa el aviso al grupo y devuelve el tablón releído", async () => {
    escritura.publicarEnTablon.mockResolvedValue({ ok: true, datos: { id: "t1", cuerpo: "Quedada", adjunto: null } });
    const r = await publicarEnTablonAction({ groupId: GRUPO, cuerpo: " Quedada ", adjunto: null, fijado: false });
    expect(requireCoach).toHaveBeenCalled();
    expect(r).toEqual({ ok: true, datos: TABLON });
    expect(programarAvisoDelTablon).toHaveBeenCalledWith({ fake: true }, { groupId: GRUPO, cuerpo: "Quedada", conFoto: false });
  });

  it("si no se publicó, ni aviso ni relectura", async () => {
    escritura.publicarEnTablon.mockResolvedValue({ ok: false, error: "Este grupo no es tuyo." });
    const r = await publicarEnTablonAction({ groupId: GRUPO, cuerpo: "x", adjunto: null, fijado: false });
    expect(r).toEqual({ ok: false, error: "Este grupo no es tuyo." });
    expect(programarAvisoDelTablon).not.toHaveBeenCalled();
    expect(lecturas.leerTablon).not.toHaveBeenCalled();
  });

  it("publicado pero la relectura falla: ok con datos null (la foto NO se descarta)", async () => {
    escritura.publicarEnTablon.mockResolvedValue({ ok: true, datos: { id: "t1", cuerpo: "", adjunto: { path: "p" } } });
    lecturas.leerTablon.mockResolvedValue({ estado: "error", mensaje: "x" });
    const r = await publicarEnTablonAction({ groupId: GRUPO, cuerpo: "", adjunto: { path: "p", mime: "image/jpeg", bytes: 1 }, fijado: false });
    expect(r).toEqual({ ok: true, datos: null });
    expect(programarAvisoDelTablon.mock.calls[0]![1]).toMatchObject({ conFoto: true });
  });

  it("un grupo que no es uuid no llega a la base", async () => {
    expect((await publicarEnTablonAction({ groupId: "x", cuerpo: "x", adjunto: null, fijado: false })).ok).toBe(false);
    expect(escritura.publicarEnTablon).not.toHaveBeenCalled();
  });
});

describe("tablón, feed, comentarios y meta", () => {
  it("borrar valida los dos ids", async () => {
    expect((await borrarDelTablonAction(GRUPO, "no-uuid")).ok).toBe(false);
    escritura.borrarDelTablon.mockResolvedValue({ ok: true, datos: undefined });
    expect(await borrarDelTablonAction(GRUPO, ENTRADA)).toEqual({ ok: true, datos: TABLON });
  });

  it("el feed pasa el cursor tal cual", async () => {
    lecturas.leerFeed.mockResolvedValue({ estado: "ok", datos: { filas: [], siguiente: null } });
    await cargarFeedAction(GRUPO, "k1");
    expect(lecturas.leerFeed).toHaveBeenCalledWith({ fake: true }, GRUPO, "k1");
    expect((await cargarFeedAction("x", null)).estado).toBe("error");
  });

  it("comentar y borrar comentario validan el ítem y devuelven la lista releída", async () => {
    expect((await comentarAction("post", "a", "hola")).ok).toBe(false);
    escritura.comentar.mockResolvedValue({ ok: false, error: "x" });
    await comentarAction("sesion", "a1", "hola", "Series");
    expect(programarAvisoDeComentario).not.toHaveBeenCalled();

    escritura.comentar.mockResolvedValue({ ok: true, datos: { id: "c1" } });
    expect(await comentarAction("sesion", "a1", " hola ", "Series 6x400")).toEqual({ ok: true, datos: [] });
    expect(lecturas.leerComentarios).toHaveBeenCalledWith({ fake: true }, "sesion", "a1");
    expect(programarAvisoDeComentario).toHaveBeenCalledWith(
      { fake: true },
      { tipo: "sesion", itemId: "a1", cuerpo: "hola", tituloItem: "Series 6x400" },
    );
    await comentarAction("sesion", "a1", "hola", "x".repeat(200));
    expect(programarAvisoDeComentario.mock.calls[1]![1]).toMatchObject({ tituloItem: null });

    expect((await borrarComentarioAction("sesion", "a1", "no-uuid")).ok).toBe(false);
    escritura.borrarComentario.mockResolvedValue({ ok: true, datos: undefined });
    expect((await borrarComentarioAction("sesion", "a1", ENTRADA)).ok).toBe(true);
  });

  it("la meta devuelve la fijada y la meta releída", async () => {
    escritura.guardarMetaSemanal.mockResolvedValue({ ok: true, datos: { meta: 80 } });
    lecturas.leerMeta.mockResolvedValue({ estado: "ok", datos: { meta_pct: 80 } });
    expect(await guardarMetaAction(GRUPO, "80")).toEqual({ ok: true, datos: { fijada: 80, meta: { meta_pct: 80 } } });
  });
});
