import { describe, expect, it, vi } from "vitest";

import { accesoDeLaFicha, pedirAcceso, textoDelAcceso, type ClienteFicha, type ClienteFunciones } from "./acceso-del-atleta";

const ID = "33333333-3333-4333-8333-333333333333";
const cliente = (r: { data: unknown; error: unknown } | (() => never)) => {
  const invoke = vi.fn(async () => (typeof r === "function" ? r() : r));
  return { c: { functions: { invoke } } as ClienteFunciones, invoke };
};
const ENLACE = "https://entrenos-atleta.vercel.app/auth/enlace?token_hash=h&type=invite";
const SIN = { estado: "no_disponible", motivo: "sin_respuesta" };

describe("pedirAcceso", () => {
  it("invoca acceso-atleta con la ficha, el correo (campo `correo`, no `email`) y la acción", async () => {
    const { c, invoke } = cliente({ data: { estado: "enlace", enlace: ENLACE, tipo: "invite" }, error: null });
    expect(await pedirAcceso(c, ID, "ana@ejemplo.test", "enlace")).toEqual({ estado: "enlace", enlace: ENLACE, tipo: "invite" });
    expect(invoke).toHaveBeenCalledWith("acceso-atleta", { body: { athleteId: ID, correo: "ana@ejemplo.test", accion: "enlace" } });
  });

  it("pasa los estados de la función tal cual", async () => {
    for (const estado of ["sin_cuenta", "sin_entrar", "dentro"]) {
      expect(await pedirAcceso(cliente({ data: { estado }, error: null }).c, ID, "a@b.test", "estado")).toEqual({ estado });
    }
    expect(
      await pedirAcceso(cliente({ data: { estado: "no_disponible", motivo: "sin_alta" }, error: null }).c, ID, "a@b.test", "enlace"),
    ).toEqual({ estado: "no_disponible", motivo: "sin_alta" });
  });

  it("un enlace que no es https, o de un tipo que no es el nuestro, no se da por bueno", async () => {
    const malo = (enlace: string, tipo: string) =>
      pedirAcceso(cliente({ data: { estado: "enlace", enlace, tipo }, error: null }).c, ID, "a@b.test", "enlace");
    expect(await malo("javascript:alert(1)", "invite")).toEqual(SIN);
    expect(await malo(ENLACE, "magiclink")).toEqual(SIN);
  });

  it("la función vieja (la del correo) contesta otra cosa: sin respuesta, nunca «enviado»", async () => {
    expect(await pedirAcceso(cliente({ data: { estado: "enviado", email: "a@b.test" }, error: null }).c, ID, "a@b.test", "enlace")).toEqual(SIN);
    expect(await pedirAcceso(cliente({ data: null, error: new Error("400") }).c, ID, "a@b.test", "enlace")).toEqual(SIN);
  });

  it("un fallo de red o una respuesta rara no rompen", async () => {
    expect(await pedirAcceso(cliente({ data: "hola", error: null }).c, ID, "a@b.test", "enlace")).toEqual(SIN);
    const red = cliente(() => {
      throw new Error("red");
    });
    expect(await pedirAcceso(red.c, ID, "a@b.test", "enlace")).toEqual(SIN);
  });
});

describe("textoDelAcceso", () => {
  it("dice por qué no hay enlace, en pocas palabras", () => {
    expect(textoDelAcceso({ estado: "dentro" })).toContain("Ya ha entrado");
    expect(textoDelAcceso({ estado: "no_disponible", motivo: "email_distinto" })).toContain("Revisa su email");
    expect(textoDelAcceso({ estado: "no_disponible", motivo: "cuenta_ajena" })).toContain("otra cuenta");
    expect(textoDelAcceso({ estado: "no_disponible", motivo: "sin_alta" })).toContain("alta verificada");
    expect(textoDelAcceso({ estado: "no_disponible", motivo: "sin_respuesta" })).toContain("Inténtalo de nuevo");
    expect(textoDelAcceso({ estado: "enlace", enlace: ENLACE, tipo: "invite" })).toBe("");
  });
});

function ficha(o: { email?: string | null; altas?: unknown[]; estado?: string } = {}) {
  const invoke = vi.fn(async () => ({ data: { estado: o.estado ?? "sin_cuenta" }, error: null }));
  const c = {
    functions: { invoke },
    from: (tabla: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: tabla === "athletes" ? { email: o.email === undefined ? "ana@ejemplo.test" : o.email } : null,
            error: null,
          }),
          eq: () => ({ limit: async () => ({ data: o.altas ?? [{ id: "a1" }], error: null }) }),
        }),
      }),
    }),
  } as unknown as ClienteFicha;
  return { c, invoke };
}

describe("accesoDeLaFicha", () => {
  it("con email y alta creada pregunta a la función en modo «estado» (sin generar nada)", async () => {
    const f = ficha();
    expect(await accesoDeLaFicha(f.c, ID)).toBe("sin_cuenta");
    expect(f.invoke).toHaveBeenCalledWith("acceso-atleta", { body: { athleteId: ID, correo: "ana@ejemplo.test", accion: "estado" } });
    expect(await accesoDeLaFicha(ficha({ estado: "sin_entrar" }).c, ID)).toBe("sin_entrar");
  });

  it("si ya entró, o la función no contesta bien, no se enseña nada", async () => {
    expect(await accesoDeLaFicha(ficha({ estado: "dentro" }).c, ID)).toBeNull();
    expect(await accesoDeLaFicha(ficha({ estado: "rara" }).c, ID)).toBeNull();
  });

  it("sin email o sin alta creada ni se llama a la función", async () => {
    const sinEmail = ficha({ email: null });
    expect(await accesoDeLaFicha(sinEmail.c, ID)).toBeNull();
    expect(sinEmail.invoke).not.toHaveBeenCalled();
    const sinAlta = ficha({ altas: [] });
    expect(await accesoDeLaFicha(sinAlta.c, ID)).toBeNull();
    expect(sinAlta.invoke).not.toHaveBeenCalled();
  });
});
