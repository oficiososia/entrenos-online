/**
 * completar-semana.test.ts — «COMPLETAR ESTA SEMANA»: la excepción explícita a
 * la guarda de las semanas del entrenador.
 *
 * El entrenador empieza una semana (pone dos entrenos) y pide a la máquina que
 * la complete. Antes no había forma: la guarda de Funciona-1 la dejaba fuera
 * entera. Lo que tiene que ser verdad, sobre la función real
 * (`fillFotoGridCore` → `assignCatalogWorkouts`) con la BD en memoria:
 *   1. Lo suyo queda intacto (ni una fila borrada ni movida).
 *   2. Lo nuevo cae SOLO en días libres.
 *   3. La carga no se suma: lo suyo descuenta de la rejilla de la semana.
 *   4. Solo se toca ESA semana.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

import { fillFotoGridCore, type SupabaseLike } from "./foto-fill-core";
import { descontarSesionesExistentes, diasOcupados } from "./completar-semana";
import { makeFakeSupabase, type FakeTables } from "./test-helpers/fake-supabase";
import { MICRO_IDS, WEEK_STARTS, filasDe, makeTables } from "./test-helpers/plan-siete-semanas";

const HOY = new Date(2026, 0, 3, 12, 0, 0); // sábado anterior al plan

const cliente = (tables: FakeTables) =>
  makeFakeSupabase(tables, { withoutMethods: ["gte"] }).client as unknown as SupabaseLike;

/** Dos entrenos suyos en la semana 1: lunes (bici Z2) y martes (carrera Z4). */
function dosSuyos(): FakeTables["workout_assignments"] {
  return [
    {
      id: "suyo-lun",
      microcycle_id: "mc1",
      workout_id: 202,
      scheduled_date: "2026-01-05",
      scheduled_time: null,
      session_id: null,
      custom_description: null,
      status: "planned",
      planned_tss: null,
      generated_status: null,
      is_manual_override: true,
    },
    {
      id: "suyo-mar",
      microcycle_id: "mc1",
      workout_id: 304,
      scheduled_date: "2026-01-06",
      scheduled_time: null,
      session_id: null,
      custom_description: null,
      status: "planned",
      planned_tss: null,
      generated_status: null,
      is_manual_override: true,
    },
  ];
}

describe("«Completar esta semana»", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(HOY);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("rellena SOLO los días libres de su semana, sin tocar lo suyo ni sumarse a su carga", async () => {
    const tables = makeTables();
    // La rejilla ya existe (él rellenó la Foto antes): así se puede medir la carga.
    await fillFotoGridCore(cliente(tables), "P1", "fill-empty");
    const rejillaMc1 = (tables.microcycle_zone_distribution ?? [])
      .filter((r) => r.microcycle_id === "mc1")
      .reduce((n, r) => n + Number(r.planned_sessions_count ?? 0), 0);
    expect(rejillaMc1).toBeGreaterThan(2);
    // Vacía el calendario y pone lo suyo, como si hubiera empezado a mano.
    tables.workout_assignments = dosSuyos();

    const r = await fillFotoGridCore(cliente(tables), "P1", "fill-empty", undefined, {
      completarSemanaId: "mc1",
    });
    expect(r.ok).toBe(true);

    const mc1 = filasDe(tables, "mc1");
    // 1. Lo suyo, intacto.
    expect(mc1.filter((f) => String(f.id).startsWith("suyo-")).map((f) => f.scheduled_date)).toEqual([
      "2026-01-05",
      "2026-01-06",
    ]);
    const nuevas = mc1.filter((f) => !String(f.id ?? "").startsWith("suyo-"));
    expect(nuevas.length).toBeGreaterThan(0);
    // 2. Nada nuevo en lunes ni martes.
    expect(nuevas.some((f) => f.scheduled_date === "2026-01-05" || f.scheduled_date === "2026-01-06")).toBe(false);
    // 3. La semana no pasa de lo que pide la Foto: lo suyo descuenta.
    expect(mc1.length).toBeLessThanOrEqual(rejillaMc1);
    // 4. Las demás semanas, ni tocadas.
    for (const mc of MICRO_IDS.filter((id) => id !== "mc1")) expect(filasDe(tables, mc)).toHaveLength(0);
  });

  it("sin «Completar», la misma semana sigue protegida entera (la guarda de siempre)", async () => {
    const tables = makeTables();
    tables.workout_assignments = dosSuyos();
    const r = await fillFotoGridCore(cliente(tables), "P1", "fill-empty");
    expect(r.ok).toBe(true);
    expect(filasDe(tables, "mc1")).toHaveLength(2);
    expect(filasDe(tables, "mc2").length).toBeGreaterThan(0);
  });

  it("una semana de otro plan se rechaza", async () => {
    const tables = makeTables();
    const r = await fillFotoGridCore(cliente(tables), "P1", "fill-empty", undefined, {
      completarSemanaId: "ajena",
    });
    expect(r.ok).toBe(false);
  });
});

describe("las piezas puras", () => {
  it("diasOcupados: 1 = lunes … 7 = domingo", () => {
    expect([...diasOcupados(WEEK_STARTS[0]!, [{ scheduled_date: "2026-01-05" }, { scheduled_date: "2026-01-11" }])]).toEqual([1, 7]);
  });

  it("descontar: primero su casilla, luego la de su disciplina con más sesiones; lo que no casa se cuenta", () => {
    const casillas = [
      { microcycle_id: "mc1", discipline_id: 2, zone_id: 202, planned_sessions_count: 2 },
      { microcycle_id: "mc1", discipline_id: 2, zone_id: 204, planned_sessions_count: 1 },
      { microcycle_id: "mc1", discipline_id: 3, zone_id: 302, planned_sessions_count: 1 },
    ];
    const r = descontarSesionesExistentes(casillas, [
      { discipline_id: 2, zone_id: 204 }, // su casilla
      { discipline_id: 2, zone_id: 206 }, // zona que la rejilla no tiene → la de más sesiones
      { discipline_id: 1, zone_id: 101 }, // disciplina sin casilla
      { discipline_id: null, zone_id: null }, // texto libre
    ]);
    expect(r.descontadas).toBe(2);
    expect(r.sinCasilla).toBe(2);
    expect(r.casillas).toEqual([
      { microcycle_id: "mc1", discipline_id: 2, zone_id: 202, planned_sessions_count: 1 },
      { microcycle_id: "mc1", discipline_id: 3, zone_id: 302, planned_sessions_count: 1 },
    ]);
    // No muta la entrada.
    expect(casillas[0]!.planned_sessions_count).toBe(2);
  });
});
