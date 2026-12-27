import { describe, expect, it, vi } from "vitest";

import { credencialDelAtleta, permisoSinSesion, resolvedorSinSesion, tokenSinSesion } from "@/lib/intervals/token-sin-sesion";

const CLAVE = { kind: "coach-key" as const, apiKey: "clave" };
const conRpc = (r: { data?: unknown; error?: { code?: string; message?: string } | null } | Error) => ({
  rpc: vi.fn(async () => {
    if (r instanceof Error) throw r;
    return { data: r.data ?? null, error: r.error ?? null };
  }),
});

describe("tokenSinSesion", () => {
  it("pide el token con su secreto y lo da como credencial del atleta", async () => {
    const s = conRpc({ data: " tok-1 " });
    expect(await tokenSinSesion(s as never, "icu_traida_token", "sec", "a1")).toEqual({
      estado: "token",
      credential: { kind: "athlete-token", accessToken: "tok-1" },
    });
    expect(s.rpc).toHaveBeenCalledWith("icu_traida_token", { p_secret: "sec", p_athlete_id: "a1" });
  });

  it("NULL o vacío: sin token", async () => {
    expect(await tokenSinSesion(conRpc({ data: null }) as never, "reloj_cron_token", "s", "a")).toEqual({ estado: "sin_token" });
    expect(await tokenSinSesion(conRpc({ data: "  " }) as never, "reloj_cron_token", "s", "a")).toEqual({ estado: "sin_token" });
  });

  it("la función no existe: sin migración; otro fallo o una excepción: error", async () => {
    expect((await tokenSinSesion(conRpc({ error: { code: "PGRST202" } }) as never, "icu_traida_token", "s", "a")).estado).toBe("sin_migracion");
    expect((await tokenSinSesion(conRpc({ error: { code: "28000", message: "unauthorized" } }) as never, "icu_traida_token", "s", "a")).estado).toBe("error");
    expect((await tokenSinSesion(conRpc(new Error("red")) as never, "icu_traida_token", "s", "a")).estado).toBe("error");
  });
});

describe("credencialDelAtleta", () => {
  const token = { kind: "athlete-token" as const, accessToken: "t" };
  it("token → token; sin migración → la clave (lo de antes); sin token o error → nada", () => {
    expect(credencialDelAtleta({ estado: "token", credential: token }, CLAVE)).toBe(token);
    expect(credencialDelAtleta({ estado: "sin_migracion" }, CLAVE)).toBe(CLAVE);
    expect(credencialDelAtleta({ estado: "sin_token" }, CLAVE)).toBeNull();
    expect(credencialDelAtleta({ estado: "error", mensaje: "x" }, CLAVE)).toBeNull();
  });
});

describe("resolvedorSinSesion", () => {
  it("resuelve por atleta y nunca cae a la clave si la migración está", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const de = resolvedorSinSesion(conRpc({ data: null }) as never, "reloj_cron_token", "s", CLAVE);
    expect(await de("a1")).toBeNull();
  });
});

describe("permisoSinSesion", () => {
  it("distingue no haber dado el permiso de no haberlo podido leer", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const de = (r: unknown) => permisoSinSesion(conRpc(r as never) as never, "icu_traida_token", "s", CLAVE)("a1");
    expect(await de({ data: null })).toEqual({ estado: "sin_permiso" });
    expect(await de({ data: "tok" })).toEqual({ estado: "ok", credential: { kind: "athlete-token", accessToken: "tok" } });
    expect(await de({ error: { code: "57014", message: "timeout" } })).toEqual({ estado: "error" });
  });
});
