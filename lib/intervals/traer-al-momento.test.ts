import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  DIAS_AL_MOMENTO,
  MINUTOS_ENTRE_TRAIDAS,
  SEGUNDOS_ENTRE_TRAIDAS_A_MANO,
  faltaLaFuncion,
  fraseAlMomento,
  nuevasEnTotal,
  traerAlMomento,
  traerAlMomentoVarios,
  turnoEnMemoria,
  turnosEnMemoria,
  type DepsAlMomento,
} from "./traer-al-momento";

/**
 * Traer al momento: la misma traída por atleta que el cron, con quién pregunta
 * (la ficha la lee su sesión) y el límite por atleta.
 */

const ATLETA = "7a2f1fe3-0000-4000-8000-000000000001";
const HOY = new Date("2026-10-26T12:00:00Z");

function cliente(opts: { icu?: string | null; ficha?: boolean; previas?: string[] } = {}) {
  const ficha = opts.ficha === false ? null : { id: ATLETA, intervals_icu_athlete_id: opts.icu === undefined ? "i768513" : opts.icu };
  const consultas: Array<{ tabla: string; filtros: Array<[string, string, unknown]> }> = [];
  return {
    consultas,
    from(tabla: string) {
      const q = { tabla, filtros: [] as Array<[string, string, unknown]> };
      consultas.push(q);
      const b = {
        select: () => b,
        eq: (c: string, v: unknown) => (q.filtros.push(["eq", c, v]), b),
        gte: (c: string, v: unknown) => {
          q.filtros.push(["gte", c, v]);
          return Promise.resolve({ data: (opts.previas ?? []).map((id) => ({ id })), error: null });
        },
        maybeSingle: () => Promise.resolve({ data: tabla === "athletes" ? ficha : null, error: null }),
      };
      return b;
    },
  };
}

function deps(over: Partial<DepsAlMomento> & { turno?: boolean | "sin-funcion"; c?: ReturnType<typeof cliente> } = {}) {
  const rpc = vi.fn(async (nombre: string) => {
    if (nombre !== "icu_traida_al_momento") return { data: null, error: null };
    if (over.turno === "sin-funcion") return { data: null, error: { code: "PGRST202", message: "Could not find the function public.icu_traida_al_momento" } };
    return { data: over.turno ?? true, error: null };
  });
  const traer = vi.fn(async () => ({
    athleteId: ATLETA,
    ok: true as const,
    recibidas: 2,
    deStrava: 0,
    guardadas: 2,
    ids: ["i201822434", "i200000001"],
  }));
  const d: DepsAlMomento = {
    cliente: (over.c ?? cliente()) as never,
    sinSesion: { rpc } as never,
    secreto: "s",
    apiKey: "k",
    resolverCredencial: async () => ({ kind: "coach-key", apiKey: "k" }),
    ahora: HOY,
    traer: traer as never,
    ...over,
  };
  return { d, rpc, traer };
}

beforeEach(() => turnosEnMemoria.clear());

describe("traerAlMomento", () => {
  it("trae con la traída del cron, la ventana corta, y cuenta como nuevas solo las que no estaban", async () => {
    const { d, traer, rpc } = deps({ c: cliente({ previas: ["i200000001"] }) });
    const r = await traerAlMomento(d, { athleteId: ATLETA });
    expect(r).toEqual({ estado: "traidas", recibidas: 2, guardadas: 2, nuevas: 1 });
    expect(traer).toHaveBeenCalledWith(
      expect.objectContaining({ athleteId: ATLETA, icuAthleteId: "i768513", dias: DIAS_AL_MOMENTO, secreto: "s" }),
    );
    expect(rpc).toHaveBeenCalledWith("icu_traida_al_momento", {
      p_secret: "s",
      p_athlete_id: ATLETA,
      p_segundos: MINUTOS_ENTRE_TRAIDAS * 60,
    });
  });

  it("a mano el límite es el corto", async () => {
    const { d, rpc } = deps();
    await traerAlMomento(d, { athleteId: ATLETA, aMano: true });
    expect(rpc).toHaveBeenCalledWith("icu_traida_al_momento", expect.objectContaining({ p_segundos: SEGUNDOS_ENTRE_TRAIDAS_A_MANO }));
  });

  it("dentro del límite no pregunta a intervals.icu", async () => {
    const { d, traer } = deps({ turno: false });
    expect(await traerAlMomento(d, { athleteId: ATLETA })).toEqual({ estado: "al-dia" });
    expect(traer).not.toHaveBeenCalled();
  });

  it("sin la migración, el límite cae a la memoria de la instancia", async () => {
    const { d, traer } = deps({ turno: "sin-funcion" });
    expect((await traerAlMomento(d, { athleteId: ATLETA })).estado).toBe("traidas");
    expect(await traerAlMomento(d, { athleteId: ATLETA })).toEqual({ estado: "al-dia" });
    expect(traer).toHaveBeenCalledTimes(1);
  });

  it("una ficha que su sesión no ve no se trae", async () => {
    const { d, traer, rpc } = deps({ c: cliente({ ficha: false }) });
    expect((await traerAlMomento(d, { athleteId: ATLETA })).estado).toBe("error");
    expect(rpc).not.toHaveBeenCalled();
    expect(traer).not.toHaveBeenCalled();
  });

  it("sin id de intervals.icu, empareja primero y trae con el id encontrado", async () => {
    const emparejar = vi.fn(async () => ({
      ok: true as const,
      roster: [],
      atletas: [
        { athleteId: ATLETA, desenlace: "emparejado" as const, entry: { id: "i768513", name: "Gonzalo", email: null }, flags: null, plataformas: false },
      ],
    }));
    const { d, traer } = deps({ c: cliente({ icu: null }), emparejar: emparejar as never });
    expect((await traerAlMomento(d, { athleteId: ATLETA })).estado).toBe("traidas");
    expect(emparejar).toHaveBeenCalledWith(expect.objectContaining({ soloAtleta: ATLETA, apiKey: "k" }));
    expect(traer).toHaveBeenCalledWith(expect.objectContaining({ icuAthleteId: "i768513" }));
  });

  it("sin id y sin casamiento: sin-emparejar, sin traer", async () => {
    const emparejar = vi.fn(async () => ({
      ok: true as const,
      roster: [],
      atletas: [{ athleteId: ATLETA, desenlace: "sin-emparejar" as const, resultado: { estado: "no-encontrado" as const } }],
    }));
    const { d, traer } = deps({ c: cliente({ icu: null }), emparejar: emparejar as never });
    expect(await traerAlMomento(d, { athleteId: ATLETA })).toEqual({ estado: "sin-emparejar" });
    expect(traer).not.toHaveBeenCalled();
  });

  it("sin el secreto de la base no hace nada", async () => {
    const { d, rpc } = deps({ secreto: null });
    expect(await traerAlMomento(d, { athleteId: ATLETA })).toEqual({ estado: "sin-configurar" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("sin credencial: sin-configurar", async () => {
    const { d } = deps({ resolverCredencial: async () => null });
    expect(await traerAlMomento(d, { athleteId: ATLETA })).toEqual({ estado: "sin-configurar" });
  });

  it("el fallo de la traída sale como error, sin lanzar", async () => {
    const { d } = deps({ traer: (async () => ({ athleteId: ATLETA, ok: false, motivo: "intervals.icu: 500" })) as never });
    expect(await traerAlMomento(d, { athleteId: ATLETA })).toEqual({ estado: "error", motivo: "intervals.icu: 500" });
  });
});

describe("traerAlMomentoVarios", () => {
  it("uno por atleta, sin repetir", async () => {
    const { d, traer } = deps();
    const rs = await traerAlMomentoVarios(d, { athleteIds: [ATLETA, ATLETA] });
    expect(rs).toHaveLength(1);
    expect(traer).toHaveBeenCalledTimes(1);
    expect(nuevasEnTotal(rs)).toBe(2);
  });
});

describe("las piezas puras", () => {
  it("turnoEnMemoria respeta la ventana", () => {
    const m = new Map<string, number>();
    expect(turnoEnMemoria(m, "a", 60, 0)).toBe(true);
    expect(turnoEnMemoria(m, "a", 60, 59_000)).toBe(false);
    expect(turnoEnMemoria(m, "a", 60, 60_000)).toBe(true);
  });

  it("faltaLaFuncion reconoce la RPC que aún no existe", () => {
    expect(faltaLaFuncion({ code: "PGRST202" })).toBe(true);
    expect(faltaLaFuncion({ code: "42501", message: "permission denied" })).toBe(false);
  });

  it("fraseAlMomento", () => {
    expect(fraseAlMomento({ estado: "traidas", recibidas: 1, guardadas: 1, nuevas: 1 })).toBe("1 actividad nueva de intervals.icu.");
    expect(fraseAlMomento({ estado: "traidas", recibidas: 3, guardadas: 3, nuevas: 0 })).toMatch(/nada nuevo/);
  });
});
