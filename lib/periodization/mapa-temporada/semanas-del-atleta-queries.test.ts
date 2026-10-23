/**
 * `leerSemanasDelAtleta` — el MES abierto debajo del mapa de un atleta se lee
 * con UNA lectura de asignaciones para todas sus semanas (no una por semana),
 * por la lectura única `fetchAsignacionesDeSemanas`; las semanas de fuera del
 * mes viajan en esqueleto, y el contexto se carga una vez con las leídas.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SemanaConAsignaciones } from "@/lib/periodization/asignaciones-de-semanas-queries";
import type { EstructuraGuardada } from "./cambios-de-bloques";

const leerAsignaciones = vi.fn();
const cargarContexto = vi.fn();
const completables = vi.fn();

vi.mock("@/lib/periodization/asignaciones-de-semanas-queries", () => ({
  fetchAsignacionesDeSemanas: (...a: unknown[]) => leerAsignaciones(...a),
}));
vi.mock("@/lib/periodization/contexto-de-semana-queries", () => ({
  cargarContextoDeSemana: (...a: unknown[]) => cargarContexto(...a),
  fetchSemanasQueSePuedenCompletar: (...a: unknown[]) => completables(...a),
}));

const leerHecho = vi.fn(async (..._a: unknown[]) => ({ estado: "ok" as const, porLunes: {} }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
vi.mock("@/lib/strava/volumenes-queries", () => ({
  leerLoHechoDeLasSemanas: (...a: unknown[]) => leerHecho(...a),
}));

const { leerSemanasDelAtleta } = await import("./semanas-del-atleta-queries");

const PLAN = "p1";

/** Plan del 19-oct-2026 al 6-dic-2026: 7 semanas en dos bloques. */
const guardado: EstructuraGuardada = {
  inicio: "2026-10-19",
  fin: "2026-12-06",
  bloques: [
    { id: "b1", inicio: "2026-10-19", fin: "2026-11-15", phase_code: "base", objetivo: null, horas: null, tipos: {} },
    { id: "b2", inicio: "2026-11-16", fin: "2026-12-06", phase_code: "build", objetivo: null, horas: null, tipos: {} },
  ],
  semanas: [
    { id: "s1", lunes: "2026-10-19", mesocycle_id: "b1", microcycle_type: "CARGA", huecos: 0 },
    { id: "s2", lunes: "2026-10-26", mesocycle_id: "b1", microcycle_type: null, huecos: 0 },
    { id: "s3", lunes: "2026-11-02", mesocycle_id: "b1", microcycle_type: null, huecos: 0 },
    { id: "s4", lunes: "2026-11-09", mesocycle_id: "b1", microcycle_type: "REC", huecos: 0 },
    { id: "s5", lunes: "2026-11-16", mesocycle_id: "b2", microcycle_type: null, huecos: 0 },
    { id: "s6", lunes: "2026-11-23", mesocycle_id: "b2", microcycle_type: null, huecos: 0 },
    { id: "s7", lunes: "2026-11-30", mesocycle_id: "b2", microcycle_type: null, huecos: 0 },
  ],
};

function leida(id: string, mesocycle_id: string, week_start: string): SemanaConAsignaciones {
  return {
    id,
    mesocycle_id,
    week_start,
    notes: null,
    target_tss: null,
    microcycle_type: null,
    assignments: [{ id: `a-${id}`, scheduled_date: week_start } as never],
  };
}

beforeEach(() => {
  leerAsignaciones.mockReset();
  leerHecho.mockClear();
  cargarContexto.mockReset();
  completables.mockReset();
  leerAsignaciones.mockImplementation(async (_plan: string, _bloques: string[], opts: { soloSemanas: string[] }) => ({
    semanas: guardado.semanas.filter((s) => opts.soloSemanas.includes(s.id)).map((s) => leida(s.id, s.mesocycle_id, s.lunes)),
    dataIssues: [],
  }));
  cargarContexto.mockResolvedValue({
    userSessions: [],
    athleteZones: [],
    warmupOptions: [],
    cooldownOptions: [],
    unreadByAssignment: {},
    escalerasRes: { escaleras: {} },
    hechoPorAsignacion: {},
    vinculoDelGrupo: { estado: "sin_grupo" },
  });
  completables.mockResolvedValue([]);
});

describe("leerSemanasDelAtleta — el mes, de UNA lectura", () => {
  it("noviembre: sus seis semanas del plan (también la partida del 26-oct) en UNA llamada", async () => {
    const r = await leerSemanasDelAtleta({ id: PLAN, guardado }, { id: "atl", niveles: { natacion: 5 } }, "2026-11");
    expect(leerAsignaciones).toHaveBeenCalledTimes(1);
    expect(leerAsignaciones).toHaveBeenCalledWith(PLAN, [], { soloSemanas: ["s2", "s3", "s4", "s5", "s6", "s7"] });
    expect(r.estado).toBe("ok");
    if (r.estado !== "ok") return;
    expect(r.mes).toBe("2026-11");
    // Las del mes, enteras; la de fuera (19-oct), en esqueleto.
    const porId = new Map(r.bloques.flatMap((b) => b.microcycles).map((s) => [s.id, s] as const));
    expect(porId.get("s1")!.assignments).toEqual([]);
    for (const id of ["s2", "s3", "s4", "s5", "s6", "s7"]) expect(porId.get(id)!.assignments).toHaveLength(1);
    // El esqueleto conserva su fecha y su tipo (para el nº de semana y la tabla).
    expect(porId.get("s1")).toMatchObject({ week_start: "2026-10-19", microcycle_type: "CARGA" });
  });

  it("el contexto se carga UNA vez, con las semanas leídas del mes", async () => {
    await leerSemanasDelAtleta({ id: PLAN, guardado }, { id: "atl", niveles: {} }, "2026-10");
    expect(cargarContexto).toHaveBeenCalledTimes(1);
    const [plan, atleta, leidas] = cargarContexto.mock.calls[0]! as [string, string, SemanaConAsignaciones[]];
    expect([plan, atleta]).toEqual([PLAN, "atl"]);
    expect(leidas.map((s) => s.id)).toEqual(["s1", "s2"]);
    expect(completables).toHaveBeenCalledTimes(1);
  });

  it("lo hecho se lee UNA vez para los lunes del mes, y su fallo viaja dicho (no tumba el mes)", async () => {
    leerHecho.mockResolvedValueOnce({ estado: "error", mensaje: "sin red" } as never);
    const r = await leerSemanasDelAtleta({ id: PLAN, guardado }, { id: "atl", niveles: {} }, "2026-10");
    expect(leerHecho).toHaveBeenCalledTimes(1);
    const [, atleta, lunes] = leerHecho.mock.calls.at(-1)! as [unknown, string, string[]];
    expect(atleta).toBe("atl");
    expect(lunes).toEqual(["2026-09-28", "2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26"]);
    expect(r).toMatchObject({ estado: "ok", hecho: { estado: "error", mensaje: "sin red" } });
  });

  it("un mes sin semanas del plan no lee asignaciones", async () => {
    const r = await leerSemanasDelAtleta({ id: PLAN, guardado }, { id: "atl", niveles: {} }, "2027-03");
    expect(leerAsignaciones).not.toHaveBeenCalled();
    expect(r).toMatchObject({ estado: "ok", mes: "2027-03" });
  });

  it("un fallo de lectura vuelve como error (el mapa se pinta igual)", async () => {
    leerAsignaciones.mockRejectedValue(new Error("timeout"));
    const r = await leerSemanasDelAtleta({ id: PLAN, guardado }, { id: "atl", niveles: {} }, "2026-11");
    expect(r).toEqual({ estado: "error", mensaje: "timeout" });
  });
});
