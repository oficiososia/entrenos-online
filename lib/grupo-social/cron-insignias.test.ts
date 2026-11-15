/**
 * La pasada diaria de insignias: lee con el secreto, evalúa con
 * `evaluarInsignias`, otorga por lotes y avisa SOLO de lo que de verdad entró
 * (lo que `grupo_otorgar_insignias` devuelve), con el nombre del catálogo.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  entradaDesdeEstadisticas,
  filasDeHitos,
  LOTE_DE_ESTADISTICAS,
  LOTE_DE_OTORGAR,
  pasadaDeInsignias,
  titulosPorAtleta,
  type CronRpcLike,
} from "@/lib/grupo-social/cron-insignias";
import { evaluarInsignias } from "@/lib/grupo-social/insignias";

const HOY = "2026-11-12";
/** Un récord de 10 km corriendo, de después del lanzamiento: «Primeros 10 km corriendo». */
const DIEZ_KM = { deporte: "carrera", dia: "2026-11-08", metros: 10500 };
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
    // La bici ya había cruzado 500 m el 30-oct: solo es nuevo el 1000. La carrera da su 250 y su 500.
    expect(r.map((x) => x.periodo).sort()).toEqual(["carrera-250", "carrera-500", "ciclismo-1000"]);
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
    expect(r).toContain("gran_fondo@ciclismo-80");
    expect(r).toContain("gran_fondo@ciclismo-100");
    expect(r).toContain("salida_larga@ciclismo-10800");
    expect(r.filter((x) => x.startsWith("brick"))).toEqual([]); // dos bricks: aún no llega al primer peldaño (3)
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
    const c = cliente({ data: [{ athlete_id: "a", group_id: "g", semanas: [SEMANA], meses: [], records: [DIEZ_KM], ganadas: [] }], error: null });
    const avisar = vi.fn(async () => ({ sent: 1, dropped: 0, failed: 0 }));
    const r = await pasadaDeInsignias({ supabase: c, secreto: "s3", hoy: HOY, avisar });

    expect(c.rpc).toHaveBeenCalledWith("grupo_atletas_para_insignias", { p_secreto: "s3" });
    expect(c.rpc).toHaveBeenCalledWith("grupo_estadisticas_para_insignias", { p_secreto: "s3", p_athlete_ids: ["a"] });
    const otorgar = c.rpc.mock.calls.find((x) => x[0] === "grupo_otorgar_insignias")!;
    expect(otorgar[1]).toMatchObject({ p_secreto: "s3" });
    expect(otorgar[1]!.p_insignias).toEqual([
      { athlete_id: "a", clave: "primera_distancia", periodo: "carrera-10000", detalle: { deporte: "carrera", metros: 10000, dia: "2026-11-08" } },
    ]);
    expect(avisar).toHaveBeenCalledWith(new Map([["a", ["Primeros 10 km corriendo"]]]));
    expect(r).toEqual({ ok: true, atletas: 1, propuestas: 1, otorgadas: 1, avisos: { sent: 1, dropped: 0, failed: 0 }, avisosDeMetas: null });
  });

  it("si la base no devuelve nada nuevo (ya estaban), no avisa", async () => {
    const c = cliente(
      { data: [{ athlete_id: "a", semanas: [SEMANA], records: [DIEZ_KM] }], error: null },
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
    expect(c.rpc.mock.calls.map((x) => x[0])).toEqual(["grupo_atletas_para_insignias", "grupo_estadisticas_para_insignias", "grupo_metas_hitos"]);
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
    const muchos = Array.from({ length: LOTE_DE_OTORGAR + 1 }, (_, i) => ({ athlete_id: `a${i}`, semanas: [SEMANA], records: [DIEZ_KM] }));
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

describe("metas del mes del grupo (fase 2)", () => {
  const G = "00000000-0000-0000-0000-000000000031";
  const hito = (x: Record<string, unknown>) => ({
    group_id: G,
    mes: "2026-10-01",
    athlete_id: "a",
    clave: "natacion",
    alcanzada: true,
    record_batido: false,
    aporto: true,
    ...x,
  });

  /** Cliente con hitos por mes y marcar que devuelve lo que le pasen (o `marcados`). */
  function conMetas(hitosPorMes: Record<string, unknown[]>, marcados?: unknown[]) {
    const base = cliente({ data: [], error: null }, (l) => ({ data: l.map(conId), error: null }), { data: [], error: null });
    const rpc = vi.fn(async (fn: string, args?: Record<string, unknown>) => {
      if (fn === "grupo_metas_hitos") return { data: hitosPorMes[String(args!.p_mes).slice(0, 7)] ?? [], error: null };
      if (fn === "grupo_metas_avisos_marcar") return { data: marcados ?? (args!.p_avisos as unknown[]), error: null };
      return base.rpc(fn, args);
    });
    return { rpc };
  }

  it("al cerrar el mes otorga «Meta del mes» y «Récord del grupo» a quien aportó; el que no aportó, nada", async () => {
    const c = conMetas({ "2026-11": [hito({}), hito({ clave: "total", record_batido: true }), hito({ athlete_id: "b", aporto: false })].map((x) => ({ ...x, mes: "2026-11-01" })) });
    const avisar = vi.fn(async () => ({ sent: 1, dropped: 0, failed: 0 }));
    const r = await pasadaDeInsignias({ supabase: c, secreto: "s", hoy: "2026-12-02", avisar });
    expect(r).toMatchObject({ ok: true, otorgadas: 3 });
    const otorgar = c.rpc.mock.calls.find(([fn]) => fn === "grupo_otorgar_insignias")!;
    expect((otorgar[1]!.p_insignias as Array<{ athlete_id: string; clave: string; periodo: string }>).map((x) => `${x.athlete_id}:${x.clave}:${x.periodo}`)).toEqual([
      "a:meta_mes_natacion:2026-11",
      "a:meta_mes_total:2026-11",
      "a:record_grupo_total:2026-11",
    ]);
    expect(avisar).toHaveBeenCalledWith(new Map([["a", ["Meta del mes · Natación", "Meta del mes · Total", "Récord del grupo · Total"]]]));
  });

  it("del mes en curso: apunta los avisos y avisa SOLO de los nuevos, uno por atleta", async () => {
    const c = conMetas(
      { "2026-11": [hito({ mes: "2026-11-01" }), hito({ mes: "2026-11-01", clave: "ciclismo", record_batido: true })] },
      [
        { athlete_id: "a", motivo: "meta_mes", item_id: `${G}:2026-11:ciclismo` },
        { athlete_id: "a", motivo: "record_grupo", item_id: `${G}:2026-11:ciclismo` },
      ],
    );
    const avisarMetas = vi.fn(async () => ({ sent: 1, dropped: 0, failed: 0 }));
    const r = await pasadaDeInsignias({ supabase: c, secreto: "s", hoy: "2026-11-12", avisarMetas });
    expect(r).toMatchObject({ ok: true, avisosDeMetas: { sent: 1 } });
    const marcar = c.rpc.mock.calls.find(([fn]) => fn === "grupo_metas_avisos_marcar")!;
    expect(marcar[1]!.p_avisos).toEqual([
      { athlete_id: "a", motivo: "meta_mes", item_id: `${G}:2026-11:natacion` },
      { athlete_id: "a", motivo: "meta_mes", item_id: `${G}:2026-11:ciclismo` },
      { athlete_id: "a", motivo: "record_grupo", item_id: `${G}:2026-11:ciclismo` },
    ]);
    expect(avisarMetas).toHaveBeenCalledWith(
      new Map([["a", { tipo: "hitos", mes: "2026-11", avisos: [{ tipo: "meta", meta: "ciclismo" }, { tipo: "record", meta: "ciclismo" }] }]]),
    );
  });

  it("sin claves VAPID (sin avisarMetas) ni se apunta nada: se avisará cuando las haya", async () => {
    const c = conMetas({ "2026-11": [hito({ mes: "2026-11-01" })] });
    const r = await pasadaDeInsignias({ supabase: c, secreto: "s", hoy: "2026-11-12" });
    expect(r).toMatchObject({ ok: true, avisosDeMetas: null });
    expect(c.rpc.mock.calls.some(([fn]) => fn === "grupo_metas_avisos_marcar")).toBe(false);
  });

  it("sin la migración (la función de hitos falla) la pasada de insignias sigue", async () => {
    const base = cliente({ data: [], error: null }, undefined, { data: [], error: null });
    const rpc = vi.fn(async (fn: string, args?: Record<string, unknown>) =>
      fn === "grupo_metas_hitos" ? { data: null, error: { message: "function does not exist" } } : base.rpc(fn, args),
    );
    const r = await pasadaDeInsignias({ supabase: { rpc }, secreto: "s", hoy: "2026-11-12", avisarMetas: vi.fn() });
    expect(r).toMatchObject({ ok: true, otorgadas: 0, avisosDeMetas: null });
  });

  it("filasDeHitos descarta lo que no encaja", () => {
    expect(filasDeHitos([hito({ clave: "remo" }), hito({ mes: "x" }), null, hito({})])).toEqual([
      { group_id: G, mes: "2026-10", athlete_id: "a", clave: "natacion", alcanzada: true, record_batido: false, aporto: true },
    ]);
  });
});

describe("metas del mes: cierre y empujón (20261109130000)", () => {
  const G = "00000000-0000-0000-0000-000000000031";
  const fila = (x: Record<string, unknown>) => ({
    group_id: G,
    mes: "2026-11-01",
    clave: "total",
    modo: "auto",
    hecho: 96,
    objetivo: 120,
    alcanzada: false,
    record_batido: false,
    participantes: 5,
    athlete_id: "a",
    participa: true,
    de_descarga: false,
    ...x,
  });

  /** Cliente con estado e hitos por mes, parámetros y un marcar que recuerda lo apuntado (idempotente). */
  function conAvisos(opts: { estado?: Record<string, unknown[]>; hitos?: Record<string, unknown[]>; parametros?: unknown[] | "falla" }) {
    const base = cliente({ data: [], error: null }, (l) => ({ data: l.map(conId), error: null }), { data: [], error: null });
    const apuntados = new Set<string>();
    const rpc = vi.fn(async (fn: string, args?: Record<string, unknown>) => {
      const mes = String(args?.p_mes ?? "").slice(0, 7);
      if (fn === "grupo_metas_hitos") return { data: opts.hitos?.[mes] ?? [], error: null };
      if (fn === "grupo_metas_avisos_estado") return { data: opts.estado?.[mes] ?? [], error: null };
      if (fn === "grupo_metas_avisos_parametros") {
        return opts.parametros === "falla" ? { data: null, error: { message: "function does not exist" } } : { data: opts.parametros ?? [], error: null };
      }
      if (fn === "grupo_metas_avisos_marcar") {
        const nuevos = (args!.p_avisos as Array<{ athlete_id: string; motivo: string; item_id: string }>).filter((a) => {
          const k = `${a.athlete_id}|${a.motivo}|${a.item_id}`;
          if (apuntados.has(k)) return false;
          apuntados.add(k);
          return true;
        });
        return { data: nuevos, error: null };
      }
      return base.rpc(fn, args);
    });
    return { rpc, apuntados };
  }

  it("el día 2: el cierre de octubre, uno por atleta; la segunda pasada ya no avisa", async () => {
    const c = conAvisos({
      estado: {
        "2026-10": [
          fila({ mes: "2026-10-01", alcanzada: true }),
          fila({ mes: "2026-10-01", clave: "natacion", record_batido: true }),
          fila({ mes: "2026-10-01", athlete_id: "b", participa: false, alcanzada: true }),
          fila({ mes: "2026-10-01", clave: "natacion", athlete_id: "b", record_batido: true }),
        ],
      },
    });
    const avisarMetas = vi.fn(async () => ({ sent: 2, dropped: 0, failed: 0 }));
    await pasadaDeInsignias({ supabase: c, secreto: "s", hoy: "2026-11-02", avisarMetas });
    const cierre = { tipo: "cierre", mes: "2026-10", conseguidas: 1, total: 2, records: ["natacion"] };
    expect(avisarMetas).toHaveBeenCalledWith(new Map([["a", cierre], ["b", cierre]]));
    avisarMetas.mockClear();
    await pasadaDeInsignias({ supabase: c, secreto: "s", hoy: "2026-11-03", avisarMetas });
    expect(avisarMetas).not.toHaveBeenCalled();
  });

  it("como mucho UN aviso de metas al día: el cierre gana y la meta del mes en curso se apunta otro día", async () => {
    const hito = { group_id: G, mes: "2026-11-01", athlete_id: "a", clave: "ciclismo", alcanzada: true, record_batido: false, aporto: true };
    const c = conAvisos({ estado: { "2026-10": [fila({ mes: "2026-10-01", alcanzada: true })] }, hitos: { "2026-11": [hito] } });
    const avisarMetas = vi.fn(async () => null);
    await pasadaDeInsignias({ supabase: c, secreto: "s", hoy: "2026-11-02", avisarMetas });
    expect((avisarMetas.mock.calls[0] as unknown as [Map<string, { tipo: string }>])[0].get("a")!.tipo).toBe("cierre");
    expect([...c.apuntados].some((k) => k.includes("meta_mes"))).toBe(false);
    await pasadaDeInsignias({ supabase: c, secreto: "s", hoy: "2026-11-03", avisarMetas });
    expect((avisarMetas.mock.calls[1] as unknown as [Map<string, { tipo: string }>])[0].get("a")).toEqual({
      tipo: "hitos",
      mes: "2026-11",
      avisos: [{ tipo: "meta", meta: "ciclismo" }],
    });
  });

  it("el empujón a 5 días del fin: uno por atleta y mes aunque el cron corra a diario", async () => {
    // 26-nov: esperado = 120 × 26/30 = 104; hecho 100 → por detrás (96 %) y proyección 115,4 ≥ 114.
    const c = conAvisos({ estado: { "2026-11": [fila({ hecho: 100 }), fila({ clave: "ciclismo", hecho: 100 })] } });
    const avisarMetas = vi.fn(async () => null);
    await pasadaDeInsignias({ supabase: c, secreto: "s", hoy: "2026-11-26", avisarMetas });
    expect(avisarMetas).toHaveBeenCalledWith(new Map([["a", { tipo: "empujon", mes: "2026-11", metas: ["total", "ciclismo"] }]]));
    expect([...c.apuntados]).toEqual([`a|empujon_mes|${G}:2026-11:empujon`]);
    avisarMetas.mockClear();
    await pasadaDeInsignias({ supabase: c, secreto: "s", hoy: "2026-11-27", avisarMetas });
    expect(avisarMetas).not.toHaveBeenCalled();
  });

  it("fuera de la ventana no se pide ni el estado", async () => {
    const c = conAvisos({ estado: { "2026-11": [fila({ hecho: 100 })] } });
    await pasadaDeInsignias({ supabase: c, secreto: "s", hoy: "2026-11-12", avisarMetas: vi.fn() });
    expect(c.rpc.mock.calls.some(([fn]) => fn === "grupo_metas_avisos_estado")).toBe(false);
  });

  it("con los interruptores a 0, ni cierre ni empujón", async () => {
    const parametros = [{ clave: "metas_aviso_empujon", valor: 0 }, { clave: "metas_aviso_cierre", valor: "0" }];
    const c = conAvisos({
      parametros,
      estado: { "2026-10": [fila({ mes: "2026-10-01", alcanzada: true })], "2026-11": [fila({ hecho: 100 })] },
    });
    const avisarMetas = vi.fn(async () => null);
    await pasadaDeInsignias({ supabase: c, secreto: "s", hoy: "2026-11-02", avisarMetas });
    await pasadaDeInsignias({ supabase: c, secreto: "s", hoy: "2026-11-26", avisarMetas });
    expect(avisarMetas).not.toHaveBeenCalled();
    expect(c.apuntados.size).toBe(0);
  });

  it("sin la migración (parámetros que fallan) no hay ni cierre ni empujón, y la meta/récord sigue", async () => {
    const hito = { group_id: G, mes: "2026-11-01", athlete_id: "a", clave: "total", alcanzada: true, record_batido: false, aporto: true };
    const c = conAvisos({ parametros: "falla", hitos: { "2026-11": [hito] }, estado: { "2026-11": [fila({ hecho: 100 })] } });
    const avisarMetas = vi.fn(async () => null);
    const r = await pasadaDeInsignias({ supabase: c, secreto: "s", hoy: "2026-11-26", avisarMetas });
    expect(r).toMatchObject({ ok: true });
    expect((avisarMetas.mock.calls[0] as unknown as [Map<string, { tipo: string }>])[0].get("a")!.tipo).toBe("hitos");
    expect(c.rpc.mock.calls.some(([fn]) => fn === "grupo_metas_avisos_estado")).toBe(false);
  });

  it("sin claves VAPID (sin avisarMetas) no se lee ni se apunta nada", async () => {
    const c = conAvisos({ estado: { "2026-10": [fila({ mes: "2026-10-01", alcanzada: true })] } });
    await pasadaDeInsignias({ supabase: c, secreto: "s", hoy: "2026-11-02" });
    expect(c.apuntados.size).toBe(0);
    expect(c.rpc.mock.calls.some(([fn]) => String(fn).startsWith("grupo_metas_avisos"))).toBe(false);
  });
});
