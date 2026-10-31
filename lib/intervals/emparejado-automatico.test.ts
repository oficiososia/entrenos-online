import { describe, expect, it, vi } from "vitest";

import {
  emparejarPendientes,
  puertoSinSesion,
  respuestaAlAtleta,
  type PuertoEmparejado,
} from "./emparejado-automatico";
import type { AtletaParaEmparejar, IcuRosterEntry } from "./roster-match";

/**
 * El emparejado automático con un puerto falso (la base) y una API de
 * intervals.icu falsa. Ids, nombres y correos INVENTADOS.
 */

const ROSTER: IcuRosterEntry[] = [
  { id: "i100", name: "Entrenador Uno", email: "coach@example.com" },
  { id: "i200", name: "Ana Pérez", email: "ana@example.com" },
  { id: "i300", name: "Alejandro García López", email: "alex@example.com" },
];

function api(opts: { roster?: IcuRosterEntry[] | number; conexiones?: Record<string, unknown> | number } = {}) {
  const llamadas: string[] = [];
  const f = (async (url: string | URL) => {
    const u = String(url);
    llamadas.push(u);
    if (u.endsWith("/api/v1/athletes")) {
      const r = opts.roster ?? ROSTER;
      return typeof r === "number" ? new Response("no", { status: r }) : new Response(JSON.stringify(r), { status: 200 });
    }
    if (u.includes("/connections")) {
      const c = opts.conexiones ?? { garmin_training_connected: true, garmin_health_connected: true };
      return typeof c === "number" ? new Response("no", { status: c }) : new Response(JSON.stringify(c), { status: 200 });
    }
    return new Response("?", { status: 404 });
  }) as unknown as typeof fetch;
  return { fetchImpl: f, llamadas };
}

function puerto(atletas: AtletaParaEmparejar[], opts: { enlazarDevuelve?: boolean } = {}) {
  const enlazados: Array<[string, string]> = [];
  const plataformas: string[] = [];
  const p: PuertoEmparejado = {
    leerAtletas: async () => atletas,
    enlazar: async (a, i) => {
      enlazados.push([a, i]);
      return opts.enlazarDevuelve ?? true;
    },
    guardarPlataformas: async (a) => {
      plataformas.push(a);
      return true;
    },
  };
  return { p, enlazados, plataformas };
}

const ana: AtletaParaEmparejar = { athleteId: "a-ana", firstName: "Ana", lastName: "Pérez", email: "ana@example.com" };
const alex: AtletaParaEmparejar = { athleteId: "a-alex", firstName: "Alejandro", lastName: "García López", email: "otro@club.example" };
const nadie: AtletaParaEmparejar = { athleteId: "a-nadie", firstName: "Nadie", lastName: "Conocido", email: "n@example.com" };

describe("emparejarPendientes", () => {
  it("empareja por correo y guarda sus plataformas en el mismo paso; por nombre solo propone", async () => {
    const { p, enlazados, plataformas } = puerto([ana, alex, nadie]);
    const { fetchImpl } = api();
    const r = await emparejarPendientes({ puerto: p, apiKey: "k", fetchImpl });
    expect(r.ok).toBe(true);
    expect(enlazados).toEqual([["a-ana", "i200"]]);
    expect(plataformas).toEqual(["a-ana"]);
    if (!r.ok) return;
    expect(r.atletas.find((a) => a.athleteId === "a-nadie")?.desenlace).toBe("sin-emparejar");
    // El nombre lo escribe el atleta: con la clave global no se enlaza solo (auditoría 31-oct, A1).
    expect(r.atletas.find((a) => a.athleteId === "a-alex")).toEqual({
      athleteId: "a-alex",
      desenlace: "sin-emparejar",
      resultado: { estado: "ambiguo", candidatos: [expect.objectContaining({ id: "i300" })] },
    });
  });

  it("solo a UNO (el «Ya lo he hecho»): no escribe a nadie más", async () => {
    const { p, enlazados } = puerto([ana, alex]);
    const r = await emparejarPendientes({ puerto: p, apiKey: "k", soloAtleta: "a-ana", fetchImpl: api().fetchImpl });
    expect(enlazados).toEqual([["a-ana", "i200"]]);
    expect(respuestaAlAtleta(r, "a-ana")).toMatchObject({ resultado: "emparejado" });
  });

  it("si solo casa por nombre, no escribe: lo confirma su entrenador", async () => {
    const { p, enlazados } = puerto([ana, alex]);
    const r = await emparejarPendientes({ puerto: p, apiKey: "k", soloAtleta: "a-alex", fetchImpl: api().fetchImpl });
    expect(enlazados).toEqual([]);
    expect(respuestaAlAtleta(r, "a-alex")).toEqual({ resultado: "ambiguo" });
  });

  it("si ya tiene id no gasta cuota: ya-emparejado", async () => {
    const { p } = puerto([{ ...ana, icuAthleteId: "i200" }]);
    const { fetchImpl, llamadas } = api();
    const r = await emparejarPendientes({ puerto: p, apiKey: "k", soloAtleta: "a-ana", fetchImpl });
    expect(llamadas).toEqual([]);
    expect(respuestaAlAtleta(r, "a-ana")).toEqual({ resultado: "ya-emparejado" });
  });

  it("si él no está entre los candidatos (p. ej. ficha de prueba), pendiente sin llamar a nadie", async () => {
    const { p } = puerto([ana]);
    const { fetchImpl, llamadas } = api();
    const r = await emparejarPendientes({ puerto: p, apiKey: "k", soloAtleta: "a-prueba", fetchImpl });
    expect(llamadas).toEqual([]);
    expect(respuestaAlAtleta(r, "a-prueba")).toEqual({ resultado: "pendiente" });
  });

  it("todavía no está en la lista del entrenador: pendiente, y no escribe nada", async () => {
    const { p, enlazados } = puerto([nadie]);
    const r = await emparejarPendientes({ puerto: p, apiKey: "k", soloAtleta: "a-nadie", fetchImpl: api().fetchImpl });
    expect(enlazados).toEqual([]);
    expect(respuestaAlAtleta(r, "a-nadie")).toEqual({ resultado: "pendiente" });
  });

  it("ambiguo: no escribe, y se le dice que lo termina su entrenador", async () => {
    const { p, enlazados } = puerto([ana]);
    const r = await emparejarPendientes({
      puerto: p,
      apiKey: "k",
      soloAtleta: "a-ana",
      fetchImpl: api({ roster: [...ROSTER, { id: "i201", name: "Ana P", email: "ana@example.com" }] }).fetchImpl,
    });
    expect(enlazados).toEqual([]);
    expect(respuestaAlAtleta(r, "a-ana")).toEqual({ resultado: "ambiguo" });
  });

  it("emparejado aunque sus plataformas no se puedan leer (sin reloj en la respuesta)", async () => {
    const { p, plataformas } = puerto([ana]);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await emparejarPendientes({ puerto: p, apiKey: "k", soloAtleta: "a-ana", fetchImpl: api({ conexiones: 500 }).fetchImpl });
    expect(plataformas).toEqual([]);
    expect(respuestaAlAtleta(r, "a-ana")).toEqual({ resultado: "emparejado" });
  });

  it("si otro llegó antes y la base no lo escribe: error, sin plataformas", async () => {
    const { p, plataformas } = puerto([ana], { enlazarDevuelve: false });
    const r = await emparejarPendientes({ puerto: p, apiKey: "k", soloAtleta: "a-ana", fetchImpl: api().fetchImpl });
    expect(plataformas).toEqual([]);
    expect(respuestaAlAtleta(r, "a-ana")).toEqual({ resultado: "error" });
  });

  it("su API limitada → limitado; la base caída → error", async () => {
    const lim = await emparejarPendientes({ puerto: puerto([ana]).p, apiKey: "k", fetchImpl: api({ roster: 429 }).fetchImpl });
    expect(respuestaAlAtleta(lim, "a-ana").resultado).toBe("limitado");
    const caida = await emparejarPendientes({
      puerto: { ...puerto([]).p, leerAtletas: async () => null },
      apiKey: "k",
      fetchImpl: api().fetchImpl,
    });
    expect(respuestaAlAtleta(caida, "a-ana")).toEqual({ resultado: "error" });
  });
});

describe("puertoSinSesion", () => {
  it("habla solo por las RPC con secreto y traduce sus filas", async () => {
    const llamadas: Array<[string, Record<string, unknown>]> = [];
    const rpc = async (fn: string, args: Record<string, unknown>) => {
      llamadas.push([fn, args]);
      if (fn === "icu_emparejado_candidatos") {
        return {
          data: [{ athlete_id: "a1", first_name: "Ana", last_name: "Pérez", email: "a@x", icu_athlete_id: " " }],
          error: null,
        };
      }
      if (fn === "icu_emparejado_enlazar") return { data: true, error: null };
      return { data: null, error: null };
    };
    const p = puertoSinSesion({ rpc } as never, "s");
    expect(await p.leerAtletas()).toEqual([
      { athleteId: "a1", firstName: "Ana", lastName: "Pérez", email: "a@x", icuAthleteId: null },
    ]);
    expect(await p.enlazar("a1", "i1")).toBe(true);
    expect(await p.guardarPlataformas("a1", {} as never)).toBe(true);
    expect(llamadas.map(([f, a]) => [f, a.p_secret])).toEqual([
      ["icu_emparejado_candidatos", "s"],
      ["icu_emparejado_enlazar", "s"],
      ["icu_emparejado_plataformas", "s"],
    ]);
  });
});
