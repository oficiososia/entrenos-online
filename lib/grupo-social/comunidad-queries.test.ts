/**
 * Las lecturas de la pestaña «Comunidad»: que pidan con `p_group_id` (el
 * entrenador ve el grupo, no «su» grupo), que la migración sin aplicar sea
 * «pendiente» y un fallo sea «error» (nunca «vacío»), y la paginación del feed.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  esSinActivar,
  FEED_LIMITE,
  leerComunidad,
  leerFeed,
  leerMeta,
  leerMetaFijada,
  mensajeDeError,
  type ComunidadSupabase,
} from "@/lib/grupo-social/comunidad-queries";

const GRUPO = "11111111-1111-4111-8111-111111111111";

type Respuesta = { data: unknown; error: { code?: string; message?: string } | null };

function cliente(rpcs: Record<string, Respuesta>, tabla: Respuesta = { data: { meta_semanal_pct: null }, error: null }) {
  const rpc = vi.fn(async (fn: string) => rpcs[fn] ?? { data: [], error: null });
  const eq = vi.fn(() => ({ maybeSingle: async () => tabla }));
  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select }));
  const c: ComunidadSupabase = { rpc, from };
  return { ...c, rpc, from, select, eq };
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

describe("esSinActivar y mensajeDeError", () => {
  it("función, tabla o columna que no existe = pendiente", () => {
    expect(esSinActivar({ code: "PGRST202", message: "Could not find the function" })).toBe(true);
    expect(esSinActivar({ code: "42883" })).toBe(true);
    expect(esSinActivar({ code: "42703" })).toBe(true);
    expect(esSinActivar({ code: "42501", message: "grupo_social: solo_entrenador" })).toBe(false);
    expect(esSinActivar(null)).toBe(false);
  });

  it("los motivos de las RPC salen en castellano", () => {
    expect(mensajeDeError({ message: "grupo_social: solo_entrenador" })).toBe("Este grupo no es tuyo.");
    expect(mensajeDeError({ message: "otra cosa" }, "x")).toBe("x");
  });
});

describe("leerComunidad", () => {
  it("lee las seis secciones con p_group_id (los anuncios, del chat del grupo)", async () => {
    const c = cliente({});
    const r = await leerComunidad(c, GRUPO);
    const llamadas = c.rpc.mock.calls.map((x) => x[0]);
    expect(llamadas.sort()).toEqual(
      ["grupo_chat_fijados", "grupo_consentimientos", "grupo_feed", "grupo_meta_semana", "grupo_rankings_semana"].sort(),
    );
    for (const [, args] of c.rpc.mock.calls as unknown as Array<[string, Record<string, unknown>]>) {
      expect(args.p_group_id).toBe(GRUPO);
    }
    expect(c.from).toHaveBeenCalledWith("athlete_groups");
    expect(r.anuncios).toEqual({ estado: "ok", datos: [] });
    expect(r.metaFijada).toEqual({ estado: "ok", datos: null });
  });

  it("sin la migración: pendiente; con otro fallo: error con mensaje (no vacío)", async () => {
    const c = cliente({
      grupo_chat_fijados: { data: null, error: { code: "PGRST202", message: "Could not find the function" } },
      grupo_meta_semana: { data: null, error: { code: "PGRST202", message: "Could not find the function" } },
      grupo_rankings_semana: { data: null, error: { code: "42501", message: "grupo_social: solo_entrenador" } },
    });
    const r = await leerComunidad(c, GRUPO);
    expect(r.anuncios).toEqual({ estado: "no_activado" });
    expect(r.meta).toEqual({ estado: "pendiente" });
    expect(r.rankings).toEqual({ estado: "error", mensaje: "Este grupo no es tuyo." });
  });

  it("una excepción del cliente es «error», no revienta la página", async () => {
    const c = cliente({});
    c.rpc.mockRejectedValueOnce(new Error("red"));
    const r = await leerComunidad(c, GRUPO);
    const estados = [r.anuncios, r.meta, r.rankings, r.consentimientos, r.feed].map((s) => s.estado);
    expect(estados).toContain("error");
  });
});

describe("leerMeta", () => {
  it("normaliza números (numeric llega como texto) y respeta los null de un grupo pequeño", async () => {
    const c = cliente({
      grupo_meta_semana: {
        data: [{ semana: "2026-10-26", planificadas: null, hechas: null, pct: null, meta_pct: "85", alcanzada: true, participantes: null }],
        error: null,
      },
    });
    expect(await leerMeta(c, GRUPO)).toEqual({
      estado: "ok",
      datos: { semana: "2026-10-26", planificadas: null, hechas: null, pct: null, meta_pct: 85, alcanzada: true, participantes: null },
    });
  });
});

describe("leerMetaFijada", () => {
  it("la columna sin crear = pendiente", async () => {
    const c = cliente({}, { data: null, error: { code: "42703", message: "column meta_semanal_pct does not exist" } });
    expect(await leerMetaFijada(c, GRUPO)).toEqual({ estado: "pendiente" });
  });

  it("lee el número fijado", async () => {
    const c = cliente({}, { data: { meta_semanal_pct: 80 }, error: null });
    expect(await leerMetaFijada(c, GRUPO)).toEqual({ estado: "ok", datos: 80 });
  });
});

describe("leerFeed", () => {
  const item = (i: number) => ({ item_tipo: "sesion", item_id: `s${i}`, cursor_feed: `k${i}` });

  it("página llena: siguiente = el cursor de la última; incompleta: sin siguiente", async () => {
    const llena = cliente({ grupo_feed: { data: Array.from({ length: FEED_LIMITE }, (_, i) => item(i)), error: null } });
    const r = await leerFeed(llena, GRUPO);
    expect(r.estado === "ok" && r.datos.siguiente).toBe(`k${FEED_LIMITE - 1}`);

    const corta = cliente({ grupo_feed: { data: [item(1)], error: null } });
    const r2 = await leerFeed(corta, GRUPO, "k0");
    expect(r2.estado === "ok" && r2.datos.siguiente).toBeNull();
    expect(corta.rpc).toHaveBeenCalledWith("grupo_feed", { p_group_id: GRUPO, p_limite: FEED_LIMITE, p_antes: "k0" });
  });
});
