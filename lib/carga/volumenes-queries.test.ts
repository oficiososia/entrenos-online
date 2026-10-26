/**
 * La lectura de la tabla de volúmenes (`volumenes-queries.ts`): que NUNCA lance
 * (corre dentro del `Promise.all` de la ficha), que un plan ilegible llegue
 * como `errorDelPlan` y no como «sin plan», qué semanas pide, y que lea las
 * correcciones del entrenador que tocan a sus actividades aunque la sesión
 * corregida caiga fuera de la ventana (el TSS tiene que ser el del PMC).
 *
 * Las lecturas de las que depende van falsas (`vi.mock`); la de las
 * correcciones respeta su ventana como la de verdad, para que un filtro de
 * fechas que deje fuera una corrección se note.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Actividad } from "@/lib/actividades/fusion";
import type { CorreccionDeCarga } from "@/lib/actividades/metrics";
import { leerPeriodoCurva } from "./periodo-curva";

const datos = vi.hoisted(() => ({
  actividades: [] as Array<Record<string, unknown>>,
  correcciones: [] as Array<{ assignment_id: string; scheduled_date: string; discipline_id: number | null; actual_tss: number }>,
  planes: [] as Array<{ id: string; start_date: string; end_date: string }>,
  semanas: new Map<string, Array<{ id: string; lunes: string }>>(),
  asignaciones: [] as Array<Record<string, unknown>>,
  lanzaActividades: false,
  falloDelPuesto: null as string | null,
  pedidosDelPuesto: [] as Array<{ semanas: Array<{ id: string; planId: string }> }>,
  ventanasDeCorrecciones: [] as Array<{ desde?: string | null; hasta?: string | null }>,
  marcadas: [] as Array<Record<string, unknown>>,
}));

vi.mock("@/lib/actividades/hecho-del-dia-queries", () => ({
  leerSesionesMarcadas: vi.fn(async (_s: unknown, ids: string[]) => ({ ok: true, porAtleta: new Map([[ids[0], datos.marcadas]]) })),
}));

vi.mock("@/lib/actividades/leer", () => ({
  leerActividades: vi.fn(async () => {
    if (datos.lanzaActividades) throw new Error("se cayó la red");
    return { ok: true, actividades: datos.actividades };
  }),
}));

vi.mock("@/lib/actividades/metrics-sql", () => ({
  // Como la de verdad: solo las de la ventana pedida.
  leerCorreccionesDeCarga: vi.fn(async (_s: unknown, ids: string[], ventana: { desde?: string | null; hasta?: string | null } = {}) => {
    datos.ventanasDeCorrecciones.push(ventana);
    const suyas = datos.correcciones.filter(
      (c) => (!ventana.desde || c.scheduled_date >= ventana.desde) && (!ventana.hasta || c.scheduled_date <= ventana.hasta),
    );
    return { ok: true, porAtleta: new Map([[ids[0], suyas]]) };
  }),
}));

vi.mock("@/lib/periodization/mapa-temporada/estructura-guardada-queries", () => ({
  leerEstructurasGuardadas: vi.fn(async (_s: unknown, planes: Array<{ id: string }>) => {
    const out = new Map();
    for (const p of planes) {
      out.set(p.id, {
        ok: true,
        data: { guardado: { semanas: (datos.semanas.get(p.id) ?? []).map((s) => ({ ...s, mesocycle_id: "m", microcycle_type: null, huecos: 0 })) } },
      });
    }
    return out;
  }),
}));

vi.mock("@/lib/periodization/carga-del-plan-queries", () => ({
  leerLoPuestoDeAtletas: vi.fn(async (pedidos: Array<{ athleteId: string; semanas: Array<{ id: string; planId: string }> }>) => {
    datos.pedidosDelPuesto.push(...pedidos);
    const out = new Map();
    for (const p of pedidos) {
      out.set(
        p.athleteId,
        datos.falloDelPuesto
          ? { ok: false, error: datos.falloDelPuesto }
          : { ok: true, porPlan: new Map([["p1", [{ assignments: datos.asignaciones }]]]), colocada: { porDia: {}, porSemana: {} } },
      );
    }
    return out;
  }),
}));

const { leerVolumenes } = await import("./volumenes-queries");

/** El cliente: solo `periodizations` (los planes del atleta). */
function cliente() {
  const api = {
    select: () => api,
    eq: () => api,
    lte: () => api,
    gte: () => api,
    then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: datos.planes, error: null }).then(ok),
  };
  return { from: () => api } as never;
}

const HOY = "2026-10-16";
const ATLETA = "a1";

function act(dia: string, sport: string, o: Partial<Actividad> = {}): Partial<Actividad> {
  return {
    athlete_id: ATLETA,
    start_date_local: `${dia}T08:00:00Z`,
    sport_type: sport,
    moving_time_s: 3600,
    elapsed_time_s: null,
    distance_m: null,
    total_elevation_gain: null,
    tss: null,
    matched_assignment_id: null,
    ...o,
  };
}

const correccion = (id: string, dia: string, tss: number, disc = 2): CorreccionDeCarga & { actual_tss: number } => ({
  assignment_id: id,
  scheduled_date: dia,
  discipline_id: disc,
  actual_tss: tss,
});

beforeEach(() => {
  datos.marcadas = [];
  datos.actividades = [];
  datos.correcciones = [];
  datos.planes = [];
  datos.semanas = new Map();
  datos.asignaciones = [];
  datos.lanzaActividades = false;
  datos.falloDelPuesto = null;
  datos.pedidosDelPuesto = [];
  datos.ventanasDeCorrecciones = [];
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("leerVolumenes — nunca tumba la ficha", () => {
  it("una excepción al leer es `ok: false` con su motivo, no un throw", async () => {
    datos.lanzaActividades = true;
    const r = await leerVolumenes(cliente(), ATLETA, leerPeriodoCurva({ curva: "90d" }, HOY), "semanas", HOY);
    expect(r).toEqual({ ok: false, error: "se cayó la red" });
  });

  it("unas «Fechas» con un año absurdo (que la URL ya no deja pasar) tampoco lanzan", async () => {
    const absurdo = { ...leerPeriodoCurva({ curva: "90d" }, HOY), preset: "fechas" as const, desde: "1026-10-01", anterior: null };
    const r = await leerVolumenes(cliente(), ATLETA, absurdo, "meses", HOY);
    expect(r.ok).toBe(true);
  });
});

describe("leerVolumenes — el plan", () => {
  it("un plan que no se pudo leer es `errorDelPlan` (la tabla sigue con lo hecho), nunca «sin plan»", async () => {
    datos.actividades = [act("2026-10-13", "Run")];
    datos.planes = [{ id: "p1", start_date: "2026-09-01", end_date: "2026-12-31" }];
    datos.semanas.set("p1", [{ id: "s1", lunes: "2026-10-12" }]);
    datos.falloDelPuesto = "canceling statement due to statement timeout";
    const r = await leerVolumenes(cliente(), ATLETA, leerPeriodoCurva({ curva: "90d" }, HOY), "semanas", HOY);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.errorDelPlan).toBe("canceling statement due to statement timeout");
    expect(r.tabla.filas.every((f) => f.plan === null)).toBe(true);
    expect(r.tabla.total.hecho.sesiones).toBe(1);
  });

  it("pide SOLO las semanas que tocan las filas (del lunes 13-jul al domingo 18-oct en 90 d)", async () => {
    datos.planes = [{ id: "p1", start_date: "2026-01-01", end_date: "2026-12-31" }];
    datos.semanas.set("p1", [
      { id: "antes", lunes: "2026-07-06" },
      { id: "primera", lunes: "2026-07-13" },
      { id: "ultima", lunes: "2026-10-12" },
      { id: "despues", lunes: "2026-10-19" },
    ]);
    await leerVolumenes(cliente(), ATLETA, leerPeriodoCurva({ curva: "90d" }, HOY), "semanas", HOY);
    expect(datos.pedidosDelPuesto).toHaveLength(1);
    expect(datos.pedidosDelPuesto[0]!.semanas.map((s) => s.id)).toEqual(["primera", "ultima"]);
  });
});

describe("leerVolumenes — el TSS es el del PMC también en los bordes", () => {
  it("actividad del 13-jul emparejada con una sesión del 12-jul ya corregida: la corrección manda y el 13-jul no cuenta su TSS", async () => {
    datos.actividades = [act("2026-07-13", "Ride", { tss: 100, matched_assignment_id: "as-12jul" })];
    datos.correcciones = [correccion("as-12jul", "2026-07-12", 130)];
    const r = await leerVolumenes(cliente(), ATLETA, { ...leerPeriodoCurva({ curva: "90d" }, HOY), comparar: false, anterior: null }, "semanas", HOY);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const semana13 = r.tabla.filas.find((f) => f.inicio === "2026-07-13")!;
    expect(semana13.hecho.tss.valor).toBe(0);
    expect(semana13.hecho.tss.sinDato).toBe(0);
    expect(r.tabla.total.hecho.tss.valor).toBe(0);
  });

  it("actividad de hoy emparejada con la sesión de mañana ya corregida: tampoco cuenta hoy", async () => {
    datos.actividades = [act(HOY, "Run", { tss: 50, matched_assignment_id: "as-manana" })];
    datos.correcciones = [correccion("as-manana", "2026-10-17", 70, 3)];
    const r = await leerVolumenes(cliente(), ATLETA, { ...leerPeriodoCurva({ curva: "90d" }, HOY), comparar: false, anterior: null }, "semanas", HOY);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.tabla.filas[0]!.inicio).toBe("2026-10-12");
    expect(r.tabla.filas[0]!.hecho.tss.valor).toBe(0);
    expect(r.tabla.total.hecho.tss.valor).toBe(0);
  });
});

describe("leerVolumenes — lo marcado hecho sin datos (caso (b), hecho-del-dia.ts)", () => {
  const marcada = (id: string, fecha: string, o: Record<string, unknown> = {}) => ({
    id,
    fecha,
    status: "completed",
    disciplina: "natacion",
    esFuerza: false,
    duracionS: 3117,
    metros: 3200,
    tss: 40,
    ...o,
  });
  const periodo = () => ({ ...leerPeriodoCurva({ curva: "90d" }, HOY), comparar: false, anterior: null });
  it("cuenta lo planificado (horas, metros, sesión y TSS) y lo dice con `segunPlan`", async () => {
    datos.marcadas = [marcada("nado", "2026-10-13")];
    const r = await leerVolumenes(cliente(), ATLETA, periodo(), "semanas", HOY);
    if (!r.ok) throw new Error(r.error);
    const semana = r.tabla.filas.find((f) => f.inicio === "2026-10-12")!;
    expect(semana.hecho.columnas.natacion).toMatchObject({ sesiones: 1, segunPlan: 1 });
    expect(semana.hecho.columnas.natacion.segundos.valor).toBe(3117);
    expect(semana.hecho.columnas.natacion.metros.valor).toBe(3200);
    expect(semana.hecho.tss.valor).toBe(40);
    expect(semana.hecho.segunPlan).toBe(1);
  });
  it("si llega la actividad de ese día y deporte, manda la real", async () => {
    datos.marcadas = [marcada("nado", "2026-10-13")];
    datos.actividades = [act("2026-10-13", "Swim", { moving_time_s: 2000, tss: 30 })];
    const r = await leerVolumenes(cliente(), ATLETA, periodo(), "semanas", HOY);
    if (!r.ok) throw new Error(r.error);
    const semana = r.tabla.filas.find((f) => f.inicio === "2026-10-12")!;
    expect(semana.hecho.columnas.natacion).toMatchObject({ sesiones: 1, segunPlan: 0 });
    expect(semana.hecho.tss.valor).toBe(30);
  });
});
