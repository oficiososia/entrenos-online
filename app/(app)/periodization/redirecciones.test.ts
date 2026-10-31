/**
 * Las rutas viejas de `/periodization` (15-oct-2026: «Periodización» sale del
 * menú y la temporada vive en Atletas) ya no pintan nada: redirigen, de forma
 * permanente, a la pantalla del dueño de cada plan.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const PLAN = "deea0d1f-7942-480f-a626-a2452b8d1fe2";
const ATLETA = "f9c80290-70b2-4c30-8bfd-158a38746fd5";
const GRUPO = "a5832b89-4346-489d-bf33-c3caddb63a68";

class Salto extends Error {
  constructor(
    public tipo: "permanente" | "temporal",
    public destino: string,
  ) {
    super(`${tipo} ${destino}`);
  }
}
class NoEncontrado extends Error {}

vi.mock("next/navigation", () => ({
  permanentRedirect: (d: string) => {
    throw new Salto("permanente", d);
  },
  redirect: (d: string) => {
    throw new Salto("temporal", d);
  },
  notFound: () => {
    throw new NoEncontrado();
  },
}));
vi.mock("@/lib/auth", () => ({ requireCoach: vi.fn(async () => ({ id: "u1" })),
  requireCoachPage: vi.fn(async () => ({ id: "u1" })),
  getCurrentCoach: vi.fn(async () => ({ id: "u1" })),
  requireUser: vi.fn(async () => ({ id: "u1" })) }));
vi.mock("@/components/periodization/plan-viejo-sin-leer", () => ({ PlanViejoSinLeer: () => null }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(async () => ({})) }));
const dueno = vi.fn();
vi.mock("@/lib/periodization/mapa-temporada/fuente-del-atleta-queries", () => ({
  duenoDelPlan: (...a: unknown[]) => dueno(...a),
}));
const reserva = vi.fn();
vi.mock("@/lib/ajustes/funciones-en-reserva-queries", () => ({ leerFuncionesEnReserva: () => reserva() }));

import ListaVieja from "./page";
import NuevaVieja from "./nueva/page";
import PlanViejo from "./[id]/page";
import TemporadaVieja from "./[id]/temporada/page";
import ObjetivosViejos from "./[id]/objetivos/page";
import { PlanViejoSinLeer } from "@/components/periodization/plan-viejo-sin-leer";

async function salto(p: Promise<unknown>): Promise<Salto> {
  try {
    await p;
  } catch (e) {
    if (e instanceof Salto) return e;
    throw e;
  }
  throw new Error("no redirigió");
}

function plan(resto?: string[], tab?: string) {
  const Pagina = resto?.[0] === "temporada" ? TemporadaVieja : resto?.[0] === "objetivos" ? ObjetivosViejos : PlanViejo;
  return Pagina({ params: Promise.resolve({ id: PLAN }), searchParams: Promise.resolve(tab ? { tab } : {}) });
}

beforeEach(() => {
  dueno.mockReset();
  reserva.mockReset();
  reserva.mockResolvedValue({ estado: "ok", visibles: [] });
});

describe("/periodization → la temporada del equipo", () => {
  it("sin nada, a /athletes?vista=temporada; con testAthletes, lo conserva", async () => {
    expect(await salto(ListaVieja({ searchParams: Promise.resolve({}) }))).toMatchObject({
      tipo: "permanente",
      destino: "/athletes?vista=temporada",
    });
    expect((await salto(ListaVieja({ searchParams: Promise.resolve({ testAthletes: "1" }) }))).destino).toBe(
      "/athletes?testAthletes=1&vista=temporada",
    );
  });

  it("con ?athlete=<id> (los enlaces viejos del inicio), a la temporada de ese atleta", async () => {
    expect((await salto(ListaVieja({ searchParams: Promise.resolve({ athlete: ATLETA, addToday: "1" }) }))).destino).toBe(
      `/athletes/${ATLETA}/temporada`,
    );
  });
});

describe("/periodization/nueva → la temporada (ya no hay alta de plan)", () => {
  it("con atleta, su temporada (sin borrador nuevo); sin él, la temporada del equipo", async () => {
    expect(await salto(NuevaVieja({ searchParams: Promise.resolve({ athlete: ATLETA }) }))).toMatchObject({
      tipo: "permanente",
      destino: `/athletes/${ATLETA}/temporada`,
    });
    expect((await salto(NuevaVieja({ searchParams: Promise.resolve({}) }))).destino).toBe("/athletes?vista=temporada");
  });
});

describe("/periodization/[id]/… → la pantalla del dueño del plan", () => {
  it("plan de un atleta: su mapa; ?tab=foto, su Foto; /temporada, su mapa", async () => {
    dueno.mockResolvedValue({ athleteId: ATLETA });
    expect(await salto(plan())).toMatchObject({ tipo: "permanente", destino: `/athletes/${ATLETA}/temporada?plan=${PLAN}` });
    expect((await salto(plan(undefined, "foto"))).destino).toBe(`/athletes/${ATLETA}/temporada?vista=foto&plan=${PLAN}`);
    expect((await salto(plan(["temporada"]))).destino).toBe(`/athletes/${ATLETA}/temporada?plan=${PLAN}`);
  });

  it("plan de un grupo: la pestaña Temporada de su ficha", async () => {
    dueno.mockResolvedValue({ grupoId: GRUPO });
    expect((await salto(plan())).destino).toBe(`/athletes/grupos/${GRUPO}?tab=temporada&plan=${PLAN}`);
  });

  it("/objetivos: a su sección de reserva si «Objetivos de los bloques» está encendida; si no, al plan", async () => {
    dueno.mockResolvedValue({ athleteId: ATLETA });
    expect((await salto(plan(["objetivos"]))).destino).toBe(`/athletes/${ATLETA}/temporada?plan=${PLAN}`);
    reserva.mockResolvedValue({ estado: "ok", visibles: ["objetivos_bloques"] });
    expect(await salto(plan(["objetivos"]))).toMatchObject({
      tipo: "temporal",
      destino: `/athletes/${ATLETA}/temporada/reserva?plan=${PLAN}#objetivos_bloques`,
    });
  });

  it("si no se pudo leer de quién es, lo dice y no redirige ni da 404", async () => {
    dueno.mockResolvedValue("error");
    const arbol = (await plan()) as { type: unknown };
    expect(arbol.type).toBe(PlanViejoSinLeer);
  });

  it("un plan que no existe (o no es tuyo) es un 404", async () => {
    dueno.mockResolvedValue(null);
    await expect(plan()).rejects.toBeInstanceOf(NoEncontrado);
    await expect(
      PlanViejo({ params: Promise.resolve({ id: "no-es-un-uuid" }), searchParams: Promise.resolve({}) }),
    ).rejects.toBeInstanceOf(NoEncontrado);
  });
});
