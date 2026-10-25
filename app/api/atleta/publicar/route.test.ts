import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * La puerta de «Mandar a mi reloj»: origen, JWT, rango, que la cuenta sea de
 * UN atleta, y el límite de frecuencia. La orquestación tiene su propio test
 * (`lib/publish/mandar-a-mi-reloj.test.ts`).
 */

const atletas = vi.hoisted(() => ({ filas: [{ id: "atleta-1" }] as Array<{ id: string }>, usuario: "u1" as string | null }));
const mandar = vi.hoisted(() => vi.fn(async () => ({ resultado: "enviado", enviadas: 1 })));

vi.mock("@/lib/supabase/con-jwt", async (orig) => {
  const real = await orig<typeof import("@/lib/supabase/con-jwt")>();
  return {
    ...real,
    clienteConJwt: () => ({
      from: () => ({ select: () => ({ eq: () => ({ limit: async () => ({ data: atletas.filas, error: null }) }) }) }),
    }),
    usuarioDelJwt: async () => atletas.usuario,
  };
});
vi.mock("@/lib/publish/mandar-a-mi-reloj", () => ({ mandarAMiReloj: mandar }));
const refrescar = vi.hoisted(() => vi.fn(async () => ({ ok: true, reloj: "garmin-sin-entrenos", checkedAt: "t" })));
vi.mock("@/lib/intervals/refrescar-plataformas", () => ({ refrescarPlataformas: refrescar }));

const emparejar = vi.hoisted(() => vi.fn(async () => ({ ok: true, atletas: [], roster: [] })));
vi.mock("@/lib/intervals/emparejado-automatico", async (orig) => ({
  ...(await orig<typeof import("@/lib/intervals/emparejado-automatico")>()),
  emparejarPendientes: emparejar,
  puertoSinSesion: () => ({}),
}));
vi.mock("@/lib/supabase/sin-sesion", () => ({ clienteSinSesion: () => ({ rpc: vi.fn() }) }));

const { POST, OPTIONS } = await import("./route");
const conexiones = await import("../conexiones/route");
const emparejarRuta = await import("../emparejar/route");

function peticion(cuerpo: unknown, cabeceras: Record<string, string> = { authorization: "Bearer jwt" }) {
  return new NextRequest("http://localhost/api/atleta/publicar", {
    method: "POST",
    headers: { "content-type": "application/json", ...cabeceras },
    body: JSON.stringify(cuerpo),
  });
}

const DIA = { desde: "2026-10-26", hasta: "2026-10-26" };

describe("POST /api/atleta/publicar", () => {
  beforeEach(() => {
    atletas.filas = [{ id: `atleta-${Math.random()}` }];
    atletas.usuario = "u1";
    mandar.mockClear();
  });

  it("sin Bearer o con un JWT que no vale: 401", async () => {
    expect((await POST(peticion(DIA, {}))).status).toBe(401);
    atletas.usuario = null;
    expect((await POST(peticion(DIA))).status).toBe(401);
    expect(mandar).not.toHaveBeenCalled();
  });

  it("un origen que no es la app del atleta: 403", async () => {
    const r = await POST(peticion(DIA, { authorization: "Bearer jwt", origin: "https://malo.example" }));
    expect(r.status).toBe(403);
  });

  it("rango de más de 14 días: 400", async () => {
    expect((await POST(peticion({ desde: "2026-10-01", hasta: "2026-10-31" }))).status).toBe(400);
  });

  it("una cuenta sin ficha de atleta: 403", async () => {
    atletas.filas = [];
    expect((await POST(peticion(DIA))).status).toBe(403);
  });

  it("bien: delega con SU ficha y devuelve el resultado", async () => {
    const id = atletas.filas[0].id;
    const r = await POST(peticion(DIA));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ resultado: "enviado", enviadas: 1 });
    expect(mandar).toHaveBeenCalledWith(expect.anything(), id, "2026-10-26", "2026-10-26");
  });

  it("más de 5 por minuto del mismo atleta: 429 con Retry-After", async () => {
    for (let i = 0; i < 5; i++) expect((await POST(peticion(DIA))).status).toBe(200);
    const r = await POST(peticion(DIA));
    expect(r.status).toBe(429);
    expect(Number(r.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await r.json()).resultado).toBe("limitado");
  });

  it("OPTIONS de un origen ajeno: 403", async () => {
    const r = await OPTIONS(new NextRequest("http://localhost/api/atleta/publicar", { method: "OPTIONS", headers: { origin: "https://malo.example" } }));
    expect(r.status).toBe(403);
  });
});

describe("POST /api/atleta/conexiones", () => {
  beforeEach(() => {
    atletas.filas = [{ id: `atleta-${Math.random()}` }];
    atletas.usuario = "u1";
    refrescar.mockClear();
  });

  it("la misma puerta: sin JWT 401, sin ficha 403, y no se gasta la lectura", async () => {
    expect((await conexiones.POST(peticion({}, {}))).status).toBe(401);
    atletas.filas = [];
    expect((await conexiones.POST(peticion({}))).status).toBe(403);
    expect(refrescar).not.toHaveBeenCalled();
  });

  it("bien: refresca con SU ficha y dice si le llega al reloj", async () => {
    const id = atletas.filas[0].id;
    const r = await conexiones.POST(peticion({}));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ resultado: "comprobado", reloj: "garmin-sin-entrenos", checkedAt: "t" });
    expect(refrescar).toHaveBeenCalledWith(expect.anything(), id);
  });

  it("un fallo del refresco va en 200 con su resultado", async () => {
    refrescar.mockResolvedValueOnce({ ok: false, resultado: "no-aceptado" } as never);
    const r = await conexiones.POST(peticion({}));
    expect(await r.json()).toEqual({ resultado: "no-aceptado" });
  });
});

describe("POST /api/atleta/emparejar", () => {
  beforeEach(() => {
    atletas.filas = [{ id: `atleta-${Math.random()}` }];
    atletas.usuario = "u1";
    emparejar.mockClear();
    vi.stubEnv("ICU_TRAIDA_DB_SECRET", "s");
    vi.stubEnv("INTERVALS_ICU_API_KEY", "k");
  });

  it("la misma puerta: sin JWT 401, sin ficha 403, y no se lee la lista", async () => {
    expect((await emparejarRuta.POST(peticion({}, {}))).status).toBe(401);
    atletas.filas = [];
    expect((await emparejarRuta.POST(peticion({}))).status).toBe(403);
    expect(emparejar).not.toHaveBeenCalled();
  });

  it("empareja SOLO a su ficha y contesta en el acto", async () => {
    const id = atletas.filas[0].id;
    emparejar.mockResolvedValueOnce({
      ok: true,
      atletas: [{ athleteId: id, desenlace: "emparejado", entry: { id: "i1", name: "X", email: null }, flags: null, plataformas: false }],
      roster: [],
    } as never);
    const r = await emparejarRuta.POST(peticion({}));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ resultado: "emparejado" });
    expect(emparejar.mock.calls[0]).toMatchObject([{ soloAtleta: id, apiKey: "k" }]);
  });

  it("todavía no está en la lista: pendiente", async () => {
    const r = await emparejarRuta.POST(peticion({}));
    expect(await r.json()).toEqual({ resultado: "pendiente" });
  });

  it("sin la clave del entrenador: «sin-configurar» en 200, sin nombrar variables", async () => {
    vi.stubEnv("INTERVALS_ICU_API_KEY", "");
    vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await emparejarRuta.POST(peticion({}));
    expect(r.status).toBe(200);
    expect(await r.text()).toBe(JSON.stringify({ resultado: "sin-configurar" }));
    expect(emparejar).not.toHaveBeenCalled();
  });
});
