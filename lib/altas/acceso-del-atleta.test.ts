import { describe, expect, it, vi } from "vitest";

import { pedirAcceso, textoDelAcceso } from "./acceso-del-atleta";

const ID = "33333333-3333-4333-8333-333333333333";
const resp = (status: number, body: unknown) =>
  ({ ok: status >= 200 && status < 300, status, json: async () => body }) as Response;

describe("pedirAcceso", () => {
  it("manda a la app del atleta el token del entrenador, la ficha y el correo", async () => {
    const f = vi.fn(async () => resp(200, { estado: "enviado", email: "ana@ejemplo.test" }));
    const r = await pedirAcceso({ baseApp: "https://atleta.test", token: "tok", athleteId: ID, email: "ana@ejemplo.test", fetch: f as never });
    expect(r).toEqual({ estado: "enviado", email: "ana@ejemplo.test" });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://atleta.test/api/altas/acceso");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer tok");
    expect(JSON.parse(String(init.body))).toEqual({ athleteId: ID, email: "ana@ejemplo.test" });
  });

  it("sin sesión ni lo intenta", async () => {
    const f = vi.fn();
    expect(await pedirAcceso({ baseApp: "x", token: null, athleteId: ID, email: "a@b.test", fetch: f as never })).toMatchObject({
      estado: "no_enviado",
    });
    expect(f).not.toHaveBeenCalled();
  });

  it("ya tenía cuenta, error HTTP o red caída: no revienta la creación", async () => {
    const ya = vi.fn(async () => resp(200, { estado: "ya_tiene_cuenta" }));
    expect(await pedirAcceso({ baseApp: "x", token: "t", athleteId: ID, email: "a@b.test", fetch: ya as never })).toEqual({ estado: "ya_tiene_cuenta" });
    const e500 = vi.fn(async () => resp(500, null));
    expect(await pedirAcceso({ baseApp: "x", token: "t", athleteId: ID, email: "a@b.test", fetch: e500 as never })).toEqual({
      estado: "no_enviado",
      motivo: "http_500",
    });
    const red = vi.fn(async () => {
      throw new Error("ECONNRESET");
    });
    expect(await pedirAcceso({ baseApp: "x", token: "t", athleteId: ID, email: "a@b.test", fetch: red as never })).toEqual({
      estado: "no_enviado",
      motivo: "red",
    });
  });
});

describe("textoDelAcceso", () => {
  it("enviado no es aviso; no enviado sí", () => {
    expect(textoDelAcceso({ estado: "enviado", email: "a@b.test" })).toEqual({
      texto: "Le hemos enviado a a@b.test un correo para poner su contraseña.",
      aviso: false,
    });
    expect(textoDelAcceso({ estado: "ya_tiene_cuenta" }).aviso).toBe(false);
    expect(textoDelAcceso({ estado: "no_enviado", motivo: "sin_clave" }).aviso).toBe(true);
    expect(textoDelAcceso({ estado: "no_enviado", motivo: "email_distinto" }).texto).toContain("revisa su email");
  });
});
