/**
 * La pasada diaria de insignias: lee con el secreto, evalúa con
 * `evaluarInsignias`, otorga por lotes y avisa SOLO de lo que de verdad entró
 * (lo que `grupo_otorgar_insignias` devuelve), con el nombre del catálogo.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  entradaDesdeEstadisticas,
  LOTE_DE_ESTADISTICAS,
  LOTE_DE_OTORGAR,
  pasadaDeInsignias,
  titulosPorAtleta,
  type CronRpcLike,
} from "@/lib/grupo-social/cron-insignias";
import { evaluarInsignias } from "@/lib/grupo-social/insignias";

const HOY = "2026-11-12";
const SEMANA = {
  semana: "2026-11-02",
  planificadas: 4,
  hechas: 4,
  nados_hechos: 1,
  segundos_hechos: 18000,
  meta_alcanzada: false,
};

type Respuesta = { data: unknown; error: { message?: string } | null };

/**
 * El cliente simulado: `grupo_atletas_para_insignias` devuelve los atletas de
 * las estadísticas (o `atletas`), y `grupo_estadisticas_para_insignias` solo
 * las filas del lote pedido (`p_athlete_ids`).
 */
function cliente(
  estadisticas: Respuesta,
  otorgar: (lote: unknown[]) => Respuesta = (l) => ({ data: l.map(conId), error: null }),
  atletas?: Respuesta,
) {
  const filas = Array.isArray(estadisticas.data) ? (estadisticas.data as Array<{ athlete_id: string }>) : null;
  const lista: Respuesta = atletas ?? { data: (filas ?? [{ athlete_id: "a" }]).map((f) => ({ athlete_id: f.athlete_id })), error: null };
  const rpc = vi.fn(async (fn: string, args?: Record<string, unknown>) => {
    if (fn === "grupo_atletas_para_insignias") return lista;
    if (fn === "grupo_estadisticas_para_insignias") {
      if (!filas) return estadisticas;
      const ids = args!.p_athlete_ids as string[];
      return { data: filas.filter((f) => ids.includes(f.athlete_id)), error: null };
    }
    if (fn === "grupo_otorgar_insignias") return otorgar(args!.p_insignias as unknown[]);
    return { data: null, error: null };
  });
  const c: CronRpcLike = { rpc };
  return { ...c, rpc };
}

let n = 0;
const conId = (x: unknown) => ({ ...(x as object), id: `i${++n}`, ganada_en: "2026-11-12T06:00:00Z" });

beforeEach(() => {
  n = 0;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

describe("entradaDesdeEstadisticas", () => {
  it("pasa el jsonb snake_case a la entrada de evaluarInsignias y descarta lo que no encaja", () => {
    const e = entradaDesdeEstadisticas({
      semanas: [SEMANA, { semana: "mal" }],
      meses: [{ mes: "2026-10", segundos: "3600", planificadas: 10, hechas: 9 }, { mes: 3 }],
      records: [
        { deporte: "carrera", dia: "2026-11-01", metros: 21100 },
        { deporte: "remo", dia: "2026-11-01", metros: 1 },
        { deporte: "desnivel_ciclismo", dia: "2026-11-05", metros: 1250 },
        { deporte: "desnivel_carrera", dia: "2026-11-06", metros: 640 },
        { deporte: "desnivel_natacion", dia: "2026-11-06", metros: 5 },
      ],
      ganadas: [{ clave: "racha_4", periodo: "2026-W40" }, { clave: "inventada", periodo: "x" }],
    });
    expect(e.semanas).toEqual([
      {
        semana: "2026-11-02",
        planificadas: 4,
        hechas: 4,
        nadosHechos: 1,
        segundosHechos: 18000,
        metaAlcanzada: false,
      },
    ]);
    expect(e.meses).toEqual([{ mes: "2026-10", segundos: 3600, planificadas: 10, hechas: 9 }]);
    expect(e.records).toEqual([{ deporte: "carrera", dia: "2026-11-01", metros: 21100 }]);
    expect(e.desniveles).toEqual([
      { deporte: "ciclismo", dia: "2026-11-05", metros: 1250 },
      { deporte: "carrera", dia: "2026-11-06", metros: 640 },
    ]);
    expect(e.ganadas).toEqual([{ clave: "racha_4", periodo: "2026-W40" }]);
  });

  it("el desnivel llega hasta evaluarInsignias: bici y carrera; lo cruzado antes del lanzamiento no se otorga", () => {
    const e = entradaDesdeEstadisticas({
      records: [
        { deporte: "desnivel_ciclismo", dia: "2026-10-30", metros: 900 }, // antes de inicioInsignias (2026-11-02)
        { deporte: "desnivel_ciclismo", dia: "2026-11-05", metros: 1250 },
        { deporte: "desnivel_carrera", dia: "2026-11-06", metros: 640 },
      ],
    });
    const r = evaluarInsignias(e, { hoy: HOY }).filter((x) => x.clave === "desnivel");
    // La bici ya había cruzado 500 m el 30-oct: solo es nuevo el 1000. La carrera da su 500.
    expect(r.map((x) => x.periodo).sort()).toEqual(["carrera-500", "ciclismo-1000"]);
  });

  it("los hechos de logros llegan al evaluador: gran fondo, salida larga y brick; lo de antes del lanzamiento no se otorga", () => {
    const e = entradaDesdeEstadisticas({
      records: [
        { deporte: "gran_fondo", dia: "2026-11-05", metros: 120000, extra: 1800 },
        { deporte: "tiempo_ciclismo", dia: "2026-11-05", metros: 11000 },
        { deporte: "brick", dia: "2026-10-20", metros: 1 }, // antes de inicioInsignias
        { deporte: "brick", dia: "2026-11-06", metros: 1 },
      ],
    });
    expect(e.logros).toHaveLength(4);
    const r = evaluarInsignias(e, { hoy: HOY }).map((x) => `${x.clave}@${x.periodo}`);
    expect(r).toContain("gran_fondo@ciclismo");
    expect(r).toContain("salida_larga@ciclismo-10800");
    expect(r).not.toContain("brick@1"); // el primer brick fue el 20-oct; el segundo (nov) no llega al hito 5
  });

  it("acepta el jsonb como texto y lo vacío", () => {
    expect(entradaDesdeEstadisticas({ semanas: JSON.stringify([SEMANA]) }).semanas).toHaveLength(1);
    expect(entradaDesdeEstadisticas({})).toEqual({ semanas: [], meses: [], records: [], desniveles: [], logros: [], ganadas: [] });
  });
});

describe("titulosPorAtleta", () => {
  it("agrupa por atleta con el nombre visible del catálogo", () => {
    const m = titulosPorAtleta([
      { athlete_id: "a", clave: "semana_cumplida", periodo: "2026-W45" },
      { athlete_id: "a", clave: "primera_distancia", periodo: "carrera-21100" },
      { athlete_id: "b", clave: "racha_8", periodo: "2026-W45" },
    ]);
    expect(m.get("a")).toEqual(["Semana cumplida", "Primeros 21,1 km corriendo"]);
    expect(m.get("b")).toEqual(["8 semanas seguidas"]);
  });
});

describe("pasadaDeInsignias", () => {
  it("lee con el secreto, otorga lo nuevo y avisa con lo que entró", async () => {
    const c = cliente({ data: [{ athlete_id: "a", group_id: "g", semanas: [SEMANA], meses: [], records: [], ganadas: [] }], error: null });
    const avisar = vi.fn(async () => ({ sent: 1, dropped: 0, failed: 0 }));
    const r = await pasadaDeInsignias({ supabase: c, secreto: "s3", hoy: HOY, avisar });

    expect(c.rpc).toHaveBeenCalledWith("grupo_atletas_para_insignias", { p_secreto: "s3" });
    expect(c.rpc).toHaveBeenCalledWith("grupo_estadisticas_para_insignias", { p_secreto: "s3", p_athlete_ids: ["a"] });
    const otorgar = c.rpc.mock.calls.find((x) => x[0] === "grupo_otorgar_insignias")!;
    expect(otorgar[1]).toMatchObject({ p_secreto: "s3" });
    expect(otorgar[1]!.p_insignias).toEqual([{ athlete_id: "a", clave: "semana_cumplida", periodo: "2026-W45", detalle: { pct: 100 } }]);
    expect(avisar).toHaveBeenCalledWith(new Map([["a", ["Semana cumplida"]]]));
    expect(r).toEqual({ ok: true, atletas: 1, propuestas: 1, otorgadas: 1, avisos: { sent: 1, dropped: 0, failed: 0 } });
  });

  it("si la base no devuelve nada nuevo (ya estaban), no avisa", async () => {
    const c = cliente(
      { data: [{ athlete_id: "a", semanas: [SEMANA] }], error: null },
      () => ({ data: [], error: null }),
    );
    const avisar = vi.fn();
    const r = await pasadaDeInsignias({ supabase: c, secreto: "s", hoy: HOY, avisar });
    expect(r).toMatchObject({ ok: true, propuestas: 1, otorgadas: 0, avisos: null });
    expect(avisar).not.toHaveBeenCalled();
  });

  it("sin nada que otorgar no llama a otorgar", async () => {
    const c = cliente({ data: [{ athlete_id: "a", semanas: [] }], error: null });
    const r = await pasadaDeInsignias({ supabase: c, secreto: "s", hoy: HOY });
    expect(r).toMatchObject({ ok: true, propuestas: 0, otorgadas: 0 });
    expect(c.rpc.mock.calls.map((x) => x[0])).toEqual(["grupo_atletas_para_insignias", "grupo_estadisticas_para_insignias"]);
  });

  it("estadísticas que fallan (secreto mal, migración sin aplicar): ok false sin otorgar", async () => {
    const c = cliente({ data: null, error: { message: "secreto no válido" } });
    expect(await pasadaDeInsignias({ supabase: c, secreto: "s", hoy: HOY })).toMatchObject({ ok: false, motivo: "estadisticas" });
    expect(c.rpc).toHaveBeenCalledTimes(2);
  });

  it("la lista de atletas que falla: ok false sin leer ni otorgar", async () => {
    const c = cliente({ data: [], error: null }, undefined, { data: null, error: { message: "unauthorized" } });
    expect(await pasadaDeInsignias({ supabase: c, secreto: "s", hoy: HOY })).toMatchObject({ ok: false, motivo: "estadisticas" });
    expect(c.rpc).toHaveBeenCalledTimes(1);
  });

  it("lee las estadísticas en lotes de atletas (lejos del statement_timeout)", async () => {
    const sesenta = Array.from({ length: 60 }, (_, i) => ({ athlete_id: `a${i}`, semanas: [] }));
    const c = cliente({ data: sesenta, error: null });
    const r = await pasadaDeInsignias({ supabase: c, secreto: "s", hoy: HOY });
    const lotes = c.rpc.mock.calls.filter((x) => x[0] === "grupo_estadisticas_para_insignias").map((x) => (x[1]!.p_athlete_ids as string[]).length);
    expect(LOTE_DE_ESTADISTICAS).toBe(25);
    expect(lotes).toEqual([25, 25, 10]);
    expect(r).toMatchObject({ ok: true, atletas: 60 });
  });

  it("por lotes; si un lote falla, avisa de lo ya guardado y lo dice", async () => {
    const muchos = Array.from({ length: LOTE_DE_OTORGAR + 1 }, (_, i) => ({ athlete_id: `a${i}`, semanas: [SEMANA] }));
    let llamada = 0;
    const c = cliente({ data: muchos, error: null }, (lote) => {
      llamada += 1;
      return llamada === 1 ? { data: lote.map(conId), error: null } : { data: null, error: { message: "x" } };
    });
    const avisar = vi.fn(async () => null);
    const r = await pasadaDeInsignias({ supabase: c, secreto: "s", hoy: HOY, avisar });
    expect(r).toMatchObject({ ok: false, motivo: "otorgar" });
    expect(llamada).toBe(2);
    const avisados = (avisar.mock.calls[0] as unknown as [Map<string, string[]>])[0];
    expect(avisados.size).toBe(LOTE_DE_OTORGAR);
  });
});
