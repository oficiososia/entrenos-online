import { describe, expect, it, vi } from "vitest";

import { pedirAcceso, textoDelAcceso, type ClienteFunciones } from "./acceso-del-atleta";

const ID = "33333333-3333-4333-8333-333333333333";
const cliente = (r: { data: unknown; error: unknown } | (() => never)) => {
  const invoke = vi.fn(async () => (typeof r === "function" ? r() : r));
  return { c: { functions: { invoke } } as ClienteFunciones, invoke };
};

describe("pedirAcceso", () => {
  it("invoca la función acceso-atleta con la ficha y el correo", async () => {
    const { c, invoke } = cliente({ data: { estado: "enviado", email: "ana@ejemplo.test" }, error: null });
    expect(await pedirAcceso(c, ID, "ana@ejemplo.test")).toEqual({ estado: "enviado", email: "ana@ejemplo.test" });
    expect(invoke).toHaveBeenCalledWith("acceso-atleta", { body: { athleteId: ID, email: "ana@ejemplo.test" } });
  });

  it("ya tenía cuenta y los motivos de no enviar pasan tal cual", async () => {
    expect(await pedirAcceso(cliente({ data: { estado: "ya_tiene_cuenta" }, error: null }).c, ID, "a@b.test")).toEqual({
      estado: "ya_tiene_cuenta",
    });
    expect(await pedirAcceso(cliente({ data: { estado: "no_enviado", motivo: "sin_alta" }, error: null }).c, ID, "a@b.test")).toEqual({
      estado: "no_enviado",
      motivo: "sin_alta",
    });
  });

  it("error HTTP, respuesta rara o red caída: no revienta la creación", async () => {
    const sin = { estado: "no_enviado", motivo: "sin_respuesta" };
    expect(await pedirAcceso(cliente({ data: null, error: new Error("401") }).c, ID, "a@b.test")).toEqual(sin);
    expect(await pedirAcceso(cliente({ data: "hola", error: null }).c, ID, "a@b.test")).toEqual(sin);
    expect(
      await pedirAcceso(
        cliente(() => {
          throw new Error("red");
        }).c,
        ID,
        "a@b.test",
      ),
    ).toEqual(sin);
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
