import { describe, expect, it, vi } from "vitest";

import {
  accesoDeLaFicha,
  pasoSinAlta,
  pedirAcceso,
  textoDelAcceso,
  type ClienteFicha,
  type ClienteFunciones,
  type InvitacionDeLaFicha,
} from "./acceso-del-atleta";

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

interface Datos {
  email?: string | null;
  userId?: string | null;
  creadas?: unknown[];
  estado?: string;
  invitaciones?: unknown[];
  llegadas?: unknown[];
}

function ficha(o: Datos = {}) {
  const invoke = vi.fn(async () => ({ data: { estado: o.estado ?? "sin_cuenta" }, error: null }));
  const leidas: string[] = [];
  const lista = (data: unknown[]) => {
    const r = Promise.resolve({ data, error: null });
    return Object.assign(r, { limit: async () => ({ data, error: null }) });
  };
  const c = {
    functions: { invoke },
    from: (tabla: string) => ({
      select: () => {
        leidas.push(tabla);
        return {
          eq: () => ({
            maybeSingle: async () => ({
              data: tabla === "athletes" ? { email: o.email === undefined ? "ana@ejemplo.test" : o.email, user_id: o.userId ?? null } : null,
              error: null,
            }),
            eq: () => lista(tabla === "altas_pendientes" ? (o.creadas ?? [{ id: "a1" }]) : (o.invitaciones ?? [])),
          }),
          in: async () => ({ data: o.llegadas ?? [], error: null }),
        };
      },
    }),
  } as unknown as ClienteFicha;
  return { c, invoke, leidas };
}

const OPC = { altaDisponible: true, ahora: Date.parse("2026-10-26T12:00:00Z") };
const INV = { id: "i1", codigo: "COD1", caduca_en: "2026-11-20T00:00:00Z", revocada_en: null, usada_en: null };

describe("accesoDeLaFicha", () => {
  it("con email y alta creada pregunta a la función en modo «estado» (sin generar nada)", async () => {
    const f = ficha();
    expect(await accesoDeLaFicha(f.c, ID, OPC)).toEqual({ paso: "acceso", estado: "sin_cuenta" });
    expect(f.invoke).toHaveBeenCalledWith("acceso-atleta", { body: { athleteId: ID, correo: "ana@ejemplo.test", accion: "estado" } });
    expect(await accesoDeLaFicha(ficha({ estado: "sin_entrar" }).c, ID, OPC)).toEqual({ paso: "acceso", estado: "sin_entrar" });
  });

  it("si ya entró, o la función no contesta bien, no se enseña nada", async () => {
    expect(await accesoDeLaFicha(ficha({ estado: "dentro" }).c, ID, OPC)).toBeNull();
    expect(await accesoDeLaFicha(ficha({ estado: "rara" }).c, ID, OPC)).toBeNull();
  });

  it("con alta creada pero sin email no se llama a la función", async () => {
    const sinEmail = ficha({ email: null });
    expect(await accesoDeLaFicha(sinEmail.c, ID, OPC)).toBeNull();
    expect(sinEmail.invoke).not.toHaveBeenCalled();
  });

  it("sin alta creada (la creó el entrenador): mandar el enlace de su ficha, sin llamar a la función", async () => {
    const f = ficha({ creadas: [] });
    expect(await accesoDeLaFicha(f.c, ID, OPC)).toEqual({ paso: "mandar_ficha" });
    expect(f.invoke).not.toHaveBeenCalled();
    // Tampoco necesita email: lo trae el cuestionario.
    expect(await accesoDeLaFicha(ficha({ creadas: [], email: null }).c, ID, OPC)).toEqual({ paso: "mandar_ficha" });
  });

  it("sin alta creada y con su enlace ya mandado: esperando, con EL MISMO código", async () => {
    expect(await accesoDeLaFicha(ficha({ creadas: [], invitaciones: [INV] }).c, ID, OPC)).toEqual({
      paso: "esperando_ficha",
      codigo: "COD1",
    });
  });

  it("si ya la envió: a verificar su alta", async () => {
    const f = ficha({ creadas: [], invitaciones: [INV], llegadas: [{ id: "alta1", estado: "pendiente", invitacion_id: "i1" }] });
    expect(await accesoDeLaFicha(f.c, ID, OPC)).toEqual({ paso: "por_verificar", altaId: "alta1" });
  });

  it("una ficha que ya tiene cuenta por otro camino no enseña nada", async () => {
    const f = ficha({ creadas: [], userId: "u1" });
    expect(await accesoDeLaFicha(f.c, ID, OPC)).toBeNull();
    expect(f.leidas).not.toContain("alta_invitaciones");
  });
});

describe("pasoSinAlta", () => {
  const base = { conCuenta: false, altaDisponible: true, ahora: OPC.ahora };
  const inv = (o: Partial<InvitacionDeLaFicha> = {}): InvitacionDeLaFicha => ({
    codigo: "C",
    caducaEn: "2026-11-20T00:00:00Z",
    revocada: false,
    usada: false,
    altas: [],
    ...o,
  });

  it("un enlace revocado, caducado, usado o ya con alta no vale: otro nuevo", () => {
    for (const i of [inv({ revocada: true }), inv({ caducaEn: "2026-10-01T00:00:00Z" }), inv({ usada: true }), inv({ altas: [{ id: "x", estado: "descartado" }] })]) {
      expect(pasoSinAlta({ ...base, invitaciones: [i] })).toEqual({ paso: "mandar_ficha" });
    }
  });

  it("el alta pendiente manda sobre un enlace que aún vale", () => {
    expect(
      pasoSinAlta({ ...base, invitaciones: [inv({ codigo: "NUEVO" }), inv({ altas: [{ id: "p", estado: "pendiente" }] })] }),
    ).toEqual({ paso: "por_verificar", altaId: "p" });
  });

  it("sin responsable de los datos no se ofrece mandar la ficha (no se recogen datos de salud)", () => {
    expect(pasoSinAlta({ ...base, altaDisponible: false, invitaciones: [] })).toBeNull();
  });
});
