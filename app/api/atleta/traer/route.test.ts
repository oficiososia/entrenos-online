import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * La puerta de «traer al momento» del atleta: JWT, que la cuenta sea de UN
 * atleta, que se traiga SU ficha con SU sesión, el límite, y la respuesta. La
 * traída tiene su propio test (`lib/intervals/traer-al-momento.test.ts`).
 */

const atletas = vi.hoisted(() => ({ filas: [{ id: "atleta-1" }] as Array<{ id: string }>, usuario: "u1" as string | null }));
const traer = vi.hoisted(() =>
  vi.fn(async (): Promise<Record<string, unknown>> => ({ estado: "traidas", recibidas: 1, guardadas: 1, nuevas: 1 })),
);
const sesion = vi.hoisted(() => ({
  from: () => ({ select: () => ({ eq: () => ({ limit: async () => ({ data: atletas.filas, error: null }) }) }) }),
}));

vi.mock("@/lib/supabase/con-jwt", async (orig) => ({
  ...(await orig<typeof import("@/lib/supabase/con-jwt")>()),
  clienteConJwt: () => sesion,
  usuarioDelJwt: async () => atletas.usuario,
}));
vi.mock("@/lib/intervals/traer-al-momento", () => ({
  depsDelServidor: (cliente: unknown) => ({ cliente }),
  traerAlMomento: traer,
}));

const { POST } = await import("./route");

function peticion(cuerpo: unknown, cabeceras: Record<string, string> = { authorization: "Bearer jwt" }) {
  return new NextRequest("http://localhost/api/atleta/traer", {
    method: "POST",
    headers: { "content-type": "application/json", ...cabeceras },
    body: JSON.stringify(cuerpo),
  });
}

describe("POST /api/atleta/traer", () => {
  beforeEach(() => {
    atletas.filas = [{ id: `atleta-${Math.random()}` }];
    atletas.usuario = "u1";
    traer.mockClear();
  });

  it("sin JWT válido: 401, sin traer", async () => {
    expect((await POST(peticion({}, {}))).status).toBe(401);
    atletas.usuario = null;
    expect((await POST(peticion({}))).status).toBe(401);
    expect(traer).not.toHaveBeenCalled();
  });

  it("una cuenta sin ficha de atleta: 403", async () => {
    atletas.filas = [];
    expect((await POST(peticion({}))).status).toBe(403);
  });

  it("trae SU ficha, con SU sesión, y dice cuántas son nuevas", async () => {
    const id = atletas.filas[0].id;
    const r = await POST(peticion({ aMano: true }));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ resultado: "traidas", nuevas: 1, guardadas: 1 });
    expect(traer).toHaveBeenCalledWith({ cliente: sesion }, { athleteId: id, aMano: true });
  });

  it("sin cuerpo es en segundo plano (límite largo)", async () => {
    const id = atletas.filas[0].id;
    await POST(new NextRequest("http://localhost/api/atleta/traer", { method: "POST", headers: { authorization: "Bearer jwt" } }));
    expect(traer).toHaveBeenCalledWith(expect.anything(), { athleteId: id, aMano: false });
  });

  it("el error no se cuenta: 200 con resultado error", async () => {
    traer.mockResolvedValueOnce({ estado: "error", motivo: "intervals.icu: 500" });
    const r = await POST(peticion({}));
    expect(await r.json()).toEqual({ resultado: "error" });
  });

  it("más de 6 por minuto: 429", async () => {
    for (let i = 0; i < 6; i++) await POST(peticion({}));
    expect((await POST(peticion({}))).status).toBe(429);
  });
});
