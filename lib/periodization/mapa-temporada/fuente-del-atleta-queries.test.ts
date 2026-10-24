/**
 * LA LECTURA del mapa de temporada en tanda (`leerMapasDeAtletas`) y su
 * composición en la forma (`formaDelPlanLeido`): lo que fija la revisión del
 * 15-oct-2026.
 *
 *   1. Un plan que NO se pudo leer es un `error`, nunca «sin plan». Antes
 *      `leerMapaDelAtleta` dejaba `plan: null` con un aviso que nadie leía: el
 *      mapa abría un borrador en blanco, la Foto perdía TSB/CTL/rampa/ACWR sin
 *      aviso, el roster perdía sus chips y el análisis cambiaba de carga.
 *   2. Una carga real que no se pudo leer es `forma: error`, no «sin ancla».
 *   3. Una tanda de N atletas pide cada tabla UNA vez.
 *   4. Los días entre hoy y el plan: lo puesto en CUALQUIER plan y la
 *      estimación del plan que los cubra.
 *   5. Unas mezclas de zonas que no se pudieron leer no son «sin mezclas»:
 *      el mapa sigue, pero la forma lo dice (la Foto y el roster lo pintan
 *      como «Forma a medias»).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const estructuras = vi.hoisted(() => ({ fallaPara: new Set<string>(), pedidos: [] as string[][] }));
const puesto = vi.hoisted(() => ({ pedidos: [] as unknown[] }));
const carga = vi.hoisted(() => ({ falla: false, llamadas: 0 }));
const mezclas = vi.hoisted(() => ({ falla: false }));

vi.mock("@/lib/carreras/leer-carreras", () => ({
  leerCarrerasEfectivasDeVarios: vi.fn(async () => ({ porAtleta: new Map(), error: null })),
  leerPertenenciasDeVariosConFallo: vi.fn(async () => ({ porAtleta: new Map(), error: null })),
}));
vi.mock("@/lib/grupos/plan-del-grupo-queries", () => ({
  cargarTraducciones: vi.fn(async () => ({ discCodigoPorId: new Map(), discIdPorCodigo: new Map(), levelIdByN: new Map(), nByLevelId: new Map() })),
  nivelesDeAtletas: vi.fn(async () => new Map()),
}));
vi.mock("./mezclas-queries", async () => {
  const real = await vi.importActual<typeof import("./mezclas-queries")>("./mezclas-queries");
  return {
    ...real,
    leerMezclasDeZonas: vi.fn(async () =>
      mezclas.falla ? { ok: false, error: "57014" } : { ok: true, mezclasPorBanda: { short: {}, long: {}, all: {} }, metodologia: null },
    ),
  };
});
vi.mock("./estructura-guardada-queries", () => ({
  leerEstructurasGuardadas: vi.fn(async (_s: unknown, planes: Array<{ id: string; start_date: string; end_date: string }>) => {
    estructuras.pedidos.push(planes.map((p) => p.id));
    return new Map(
      planes.map((p) => [
        p.id,
        estructuras.fallaPara.has(p.id)
          ? { ok: false, error: "No se pudieron leer los bloques del plan (57014)." }
          : {
              ok: true,
              data: {
                guardado: {
                  inicio: p.start_date,
                  fin: p.end_date,
                  bloques: [{ id: `${p.id}-b1`, inicio: p.start_date, fin: p.end_date, phase_code: "base", objetivo: null, horas: null, tipos: {} }],
                  semanas: semanasDe(p),
                },
                bloquesAMano: {},
                casillasCompletas: true,
                avisos: [],
              },
            },
      ]),
    );
  }),
}));
vi.mock("@/lib/periodization/carga-del-plan-queries", () => ({
  leerLoPuestoDeAtletas: vi.fn(async (pedidos: Array<{ athleteId: string }>) => {
    puesto.pedidos.push(...pedidos);
    return new Map(
      pedidos.map((p) => [
        p.athleteId,
        {
          ok: true,
          // Una sesión puesta el sábado 17 (de OTRO plan): cae en el hueco.
          colocada: { porDia: { "2026-10-17": 90 }, porSemana: { "2026-10-12": { conTss: 1, sinTss: 0, horas: 1.5 } } },
          porPlan: new Map(),
        },
      ]),
    );
  }),
}));
vi.mock("@/lib/actividades/metrics-sql", async () => {
  const real = await vi.importActual<typeof import("@/lib/actividades/metrics-sql")>("@/lib/actividades/metrics-sql");
  return {
    ...real,
    leerCargaDeAtletas: vi.fn(async (_s: unknown, ids: string[]) => {
      carga.llamadas += 1;
      if (carga.falla) return null;
      return new Map(
        ids.map((id) => [
          id,
          {
            // 30 días de 60 TSS: ancla con respaldo.
            actividades: Array.from({ length: 30 }, (_, i) => ({
              start_date_local: new Date(Date.UTC(2026, 8, 15 + i)).toISOString(),
              sport_type: "Ride",
              tss: 60,
              matched_assignment_id: null,
            })),
            correcciones: [],
          },
        ]),
      );
    }),
  };
});

import { makeFakeSupabase } from "../test-helpers/fake-supabase";
import { formaDelPlanLeido } from "../forma-del-plan";
import { leerMapaDelAtleta, leerMapasDeAtletas } from "./fuente-del-atleta-queries";

function semanasDe(p: { id: string; start_date: string; end_date: string }) {
  const out = [];
  for (let d = new Date(`${p.start_date}T00:00:00Z`); d.toISOString().slice(0, 10) <= p.end_date; d.setUTCDate(d.getUTCDate() + 7)) {
    const lunes = d.toISOString().slice(0, 10);
    out.push({ id: `${p.id}-${lunes}`, lunes, mesocycle_id: `${p.id}-b1`, microcycle_type: null, huecos: 0 });
  }
  return out;
}

const HOY = "2026-10-15";
const ficha = (id: string) => ({ id, first_name: id, last_name: "X", weekly_hours_target: 8, recovery_cycle_weeks: null });
const planDe = (id: string, athlete: string, inicio: string, fin: string) => ({
  id,
  name: id,
  start_date: inicio,
  end_date: fin,
  athlete_id: athlete,
  group_plan_id: null,
  methodology_id: null,
  recovery_cycle_weeks_override: null,
});

function cliente(tableErrors: Record<string, { message: string }> = {}) {
  return makeFakeSupabase(
    {
      athletes: [ficha("a1"), ficha("a2"), ficha("a3")],
      periodizations: [
        // a1: su plan empieza el lunes 19; otro plan suyo cubre hasta el domingo 18.
        planDe("p-a1", "a1", "2026-10-19", "2026-11-15"),
        planDe("p-a1-antes", "a1", "2026-09-21", "2026-10-18"),
        planDe("p-a2", "a2", "2026-10-19", "2026-11-15"),
        planDe("p-a3", "a3", "2026-10-19", "2026-11-15"),
      ],
    },
    { tableErrors },
  );
}

beforeEach(() => {
  estructuras.fallaPara.clear();
  estructuras.pedidos.length = 0;
  puesto.pedidos.length = 0;
  carga.falla = false;
  carga.llamadas = 0;
  mezclas.falla = false;
});

describe("un plan que no se pudo leer es ERROR, no «sin plan»", () => {
  it("la estructura del plan falla → el mapa es `error` y la forma también (antes: plan null → borrador y «sin plan»)", async () => {
    estructuras.fallaPara.add("p-a1");
    const { client } = cliente();
    const leido = await leerMapaDelAtleta(client, "a1", { hoy: HOY, planId: "p-a1" });
    expect(leido).toEqual({ estado: "error", mensaje: "No se pudieron leer los bloques del plan (57014)." });
    expect(formaDelPlanLeido(leido).estado).toBe("error");
  });

  it("un atleta SIN planes sí es «sin plan» (confirmado, no una lectura caída)", async () => {
    const { client } = makeFakeSupabase({ athletes: [ficha("a9")], periodizations: [] });
    const forma = formaDelPlanLeido(await leerMapaDelAtleta(client, "a9", { hoy: HOY }));
    expect(forma.estado).toBe("sin_plan");
  });

  it("la lectura de los planes falla → error para todos", async () => {
    const { client } = cliente({ periodizations: { message: "57014" } });
    expect((await leerMapaDelAtleta(client, "a1", { hoy: HOY })).estado).toBe("error");
  });
});

describe("la forma de hoy: una carga que no se pudo leer es `error`", () => {
  it("con la carga caída, el mapa sigue (bloques y estimación) pero `forma` es error y no hay ancla", async () => {
    carga.falla = true;
    const { client } = cliente();
    const leido = await leerMapaDelAtleta(client, "a1", { hoy: HOY });
    if (leido.estado !== "ok") throw new Error(leido.estado);
    expect(leido.forma?.estado).toBe("error");
    expect(leido.atleta.forma).toBeNull();
    const forma = formaDelPlanLeido(leido);
    if (forma.estado !== "ok") throw new Error(forma.estado);
    expect(forma.formaDeHoy.estado).toBe("error");
  });

  it("con el PMC traído (`pmc`) no se lee la carga", async () => {
    const { client } = cliente();
    await leerMapaDelAtleta(client, "a1", { hoy: HOY, pmc: null });
    expect(carga.llamadas).toBe(0);
  });
});

describe("en tanda: cada tabla una vez para todos", () => {
  it("tres atletas: una lectura de atletas, una de planes, una de estructuras y una de lo puesto", async () => {
    const { client, calls } = cliente();
    const r = await leerMapasDeAtletas(client, [{ athleteId: "a1" }, { athleteId: "a2" }, { athleteId: "a3" }], { hoy: HOY, soloForma: true });
    expect([...r.values()].every((x) => x.estado === "ok")).toBe(true);
    expect(calls.filter((t) => t === "athletes")).toHaveLength(1);
    expect(calls.filter((t) => t === "periodizations")).toHaveLength(1);
    expect(estructuras.pedidos).toHaveLength(1);
    expect(carga.llamadas).toBe(1);
    expect(puesto.pedidos).toHaveLength(3);
  });
});

describe("los días entre hoy y el plan", () => {
  it("lo puesto en ellos (de cualquier plan) y la estimación del plan que los cubre llegan al atleta", async () => {
    const { client } = cliente();
    // El plan que empieza el lunes 19 (el vigente hoy es el de antes).
    const leido = await leerMapaDelAtleta(client, "a1", { hoy: HOY, planId: "p-a1" });
    if (leido.estado !== "ok") throw new Error(leido.estado);
    // La ventana de lo puesto empieza el lunes de hoy, no el del plan.
    expect(puesto.pedidos[0]).toMatchObject({ athleteId: "a1", desde: "2026-10-12", hasta: "2026-11-15" });
    // El plan de antes cubre del 16 al 18: su estimación entra en el hueco.
    const previa = leido.atleta.estimacionPrevia ?? {};
    expect(Object.keys(previa).sort()).toEqual(["2026-10-12", "2026-10-13", "2026-10-14", "2026-10-15", "2026-10-16", "2026-10-17", "2026-10-18"]);
    expect(previa["2026-10-17"]!.tss).toBeGreaterThan(0);
    // Y la forma del plan usa las dos cosas en esos días.
    const forma = formaDelPlanLeido(leido);
    if (forma.estado !== "ok") throw new Error(forma.estado);
    expect(forma.mapa.carga_forma["2026-10-17"]).toBeGreaterThan(90);
    expect(forma.mapa.carga_forma["2026-10-16"]).toBeGreaterThan(0);
  });
});

describe("las mezclas de zonas que no se pudieron leer", () => {
  it("el mapa sigue, pero la forma lo dice: aviso de forma (la Foto y el roster: «Forma a medias»)", async () => {
    mezclas.falla = true;
    const { client } = cliente();
    const leido = await leerMapaDelAtleta(client, "a1", { hoy: HOY, planId: "p-a1" });
    if (leido.estado !== "ok") throw new Error(leido.estado);
    const delPlan = leido.avisosDeForma?.filter((a) => a.startsWith("No se pudo leer el reparto de zonas")) ?? [];
    expect(delPlan).toHaveLength(1);
    expect(delPlan[0]).toContain("57014");
    // El plan de antes, que cubre los días hasta este, también lo dice (con su nombre).
    expect(leido.avisosDeForma?.some((a) => a.startsWith("Plan «p-a1-antes»: No se pudo leer el reparto de zonas"))).toBe(true);
    // Y en el mapa: todo aviso de forma es también de lectura.
    expect(leido.avisosDeLectura).toEqual(expect.arrayContaining(leido.avisosDeForma ?? []));
    const forma = formaDelPlanLeido(leido);
    if (forma.estado !== "ok") throw new Error(forma.estado);
    expect(forma.avisos.some((a) => a.includes("reparto de zonas"))).toBe(true);
  });

  it("leídas, ningún aviso de mezclas", async () => {
    const { client } = cliente();
    const leido = await leerMapaDelAtleta(client, "a1", { hoy: HOY, planId: "p-a1" });
    if (leido.estado !== "ok") throw new Error(leido.estado);
    expect(leido.avisosDeLectura.some((a) => a.includes("reparto de zonas"))).toBe(false);
  });

  it("sin plan (borrador): se dice en el mapa, pero no toca a la forma (no hay plan que proyectar)", async () => {
    mezclas.falla = true;
    const { client } = makeFakeSupabase({ athletes: [ficha("a9")], periodizations: [] });
    const leido = await leerMapaDelAtleta(client, "a9", { hoy: HOY });
    if (leido.estado !== "ok") throw new Error(leido.estado);
    expect(leido.avisosDeLectura.some((a) => a.includes("reparto de zonas"))).toBe(true);
    expect(leido.avisosDeForma ?? []).toEqual([]);
  });
});
