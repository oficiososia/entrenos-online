/**
 * Las actions de la pestaña «Comunidad»: piden la puerta de entrenador,
 * rechazan ids que no son uuid sin tocar la base, y cada escritura devuelve la sección releída (o
 * `null` si la relectura falla: la escritura ya está hecha). Las capas de
 * abajo se simulan: aquí solo la orquestación.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const requireCoach = vi.fn(async () => ({ id: "coach-1" }));
vi.mock("@/lib/auth", () => ({ requireCoach: () => requireCoach() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(async () => ({ fake: true })) }));

const escritura = {
  comentar: vi.fn(),
  borrarComentario: vi.fn(),
  guardarMetaSemanal: vi.fn(),
};
vi.mock("@/lib/grupo-social/comunidad-escritura", () => ({
  comentar: (...a: unknown[]) => escritura.comentar(...a),
  borrarComentario: (...a: unknown[]) => escritura.borrarComentario(...a),
  guardarMetaSemanal: (...a: unknown[]) => escritura.guardarMetaSemanal(...a),
}));

const lecturas = { leerComentarios: vi.fn(), leerFeed: vi.fn(), leerMeta: vi.fn() };
vi.mock("@/lib/grupo-social/comunidad-queries", () => ({
  leerComentarios: (...a: unknown[]) => lecturas.leerComentarios(...a),
  leerFeed: (...a: unknown[]) => lecturas.leerFeed(...a),
  leerMeta: (...a: unknown[]) => lecturas.leerMeta(...a),
}));

const programarAvisoDeComentario = vi.fn();
vi.mock("@/lib/push/comentario-push", () => ({
  programarAvisoDeComentario: (...a: unknown[]) => programarAvisoDeComentario(...a),
}));

import {
  borrarComentarioAction,
  cargarFeedAction,
  comentarAction,
  guardarMetaAction,
} from "./comunidad-actions";

const GRUPO = "11111111-1111-4111-8111-111111111111";
const ENTRADA = "22222222-2222-4222-8222-222222222222";

beforeEach(() => {
  for (const f of [...Object.values(escritura), ...Object.values(lecturas)]) f.mockReset();
  programarAvisoDeComentario.mockReset();
  requireCoach.mockClear();
  lecturas.leerComentarios.mockResolvedValue({ estado: "ok", datos: [] });
});

describe("feed, comentarios y meta", () => {
  it("el feed pasa el cursor tal cual", async () => {
    lecturas.leerFeed.mockResolvedValue({ estado: "ok", datos: { filas: [], siguiente: null } });
    await cargarFeedAction(GRUPO, "k1");
    expect(lecturas.leerFeed).toHaveBeenCalledWith({ fake: true }, GRUPO, "k1");
    expect((await cargarFeedAction("x", null)).estado).toBe("error");
  });

  it("comentar y borrar comentario validan el ítem y devuelven la lista releída", async () => {
    expect((await comentarAction("post", "a", "hola")).ok).toBe(false);
    escritura.comentar.mockResolvedValue({ ok: false, error: "x" });
    await comentarAction("sesion", "a1", "hola");
    expect(programarAvisoDeComentario).not.toHaveBeenCalled();

    escritura.comentar.mockResolvedValue({ ok: true, datos: { id: "c1" } });
    expect(await comentarAction("sesion", "a1", " hola ")).toEqual({ ok: true, datos: [] });
    expect(lecturas.leerComentarios).toHaveBeenCalledWith({ fake: true }, "sesion", "a1");
    expect(programarAvisoDeComentario).toHaveBeenCalledWith(
      { fake: true },
      // El título del ítem NO lo manda el cliente: lo lee la base (titulo_item).
      { tipo: "sesion", itemId: "a1", cuerpo: "hola" },
    );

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
