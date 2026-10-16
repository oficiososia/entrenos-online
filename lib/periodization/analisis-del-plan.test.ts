/**
 * Las progresiones y el cumplimiento de debajo de la Foto
 * (`cargarAnalisisDelPlan`) salen del mapa que la página YA leyó: el plan y
 * sus asignaciones no se leen otra vez. Antes los releía `fetchPeriodizationById`
 * (plan, atleta, niveles, bloques, semanas y todas sus asignaciones): un
 * segundo lector de lo mismo, y unas asignaciones que no se pudieron leer
 * salían como cero entrenos.
 *
 * Se cuentan las consultas (`from()`) con el cliente falso: con el mapa, solo
 * las del análisis (escaleras, objetivos de zona, etiquetas).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const bd = vi.hoisted(() => ({ cliente: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(async () => bd.cliente) }));
const asignaciones = vi.hoisted(() => ({ leer: vi.fn() }));
vi.mock("./asignaciones-de-semanas-queries", () => ({
  fetchAsignacionesDeSemanas: (...a: unknown[]) => asignaciones.leer(...a),
}));

import { makeFakeSupabase } from "./test-helpers/fake-supabase";
import { bloquesDelAnalisis, cargarAnalisisDelPlan } from "./analisis-del-plan";
import type { SemanaConAsignaciones } from "./asignaciones-de-semanas-queries";
import type { MapaDelAtletaLeido, PlanDelAtletaEnElMapa } from "./mapa-temporada/fuente-del-atleta";
import type { AssignmentRow } from "./queries";

const GUARDADO: PlanDelAtletaEnElMapa["guardado"] = {
  inicio: "2026-10-19",
  fin: "2026-11-15",
  // Desordenados a propósito: el análisis va por fecha.
  bloques: [
    { id: "b2", inicio: "2026-11-02", fin: "2026-11-15", phase_code: "especifico", objetivo: null, horas: null, tipos: {} },
    { id: "b1", inicio: "2026-10-19", fin: "2026-11-01", phase_code: "base", objetivo: null, horas: null, tipos: {} },
  ],
  semanas: [
    { id: "s1", lunes: "2026-10-19", mesocycle_id: "b1", microcycle_type: null, huecos: 0 },
    { id: "s2", lunes: "2026-10-26", mesocycle_id: "b1", microcycle_type: null, huecos: 0 },
    { id: "s3", lunes: "2026-11-02", mesocycle_id: "b2", microcycle_type: null, huecos: 0 },
  ],
};

/** Una sesión del catálogo de la celda (bloque de biblioteca) 7. */
const sesion = (id: string, fecha: string) =>
  ({
    id,
    scheduled_date: fecha,
    custom_description: null,
    workout: {
      id: 70,
      description: "6x400",
      variation_index: 1,
      structure: null,
      block: {
        id: 7,
        target_duration_seconds: 3600,
        target_volume_meters: null,
        progression_rules: null,
        default_warmup_session_id: null,
        default_cooldown_session_id: null,
        disc_code: "carrera",
        zone_code: "Z4",
        obj_code: "umbral",
        obj_name: "Umbral",
        level_n: 5,
      },
    },
    session: null,
  }) as unknown as AssignmentRow;

const semana = (id: string, lunes: string, bloque: string, sesiones: AssignmentRow[] = []): SemanaConAsignaciones => ({
  id,
  mesocycle_id: bloque,
  week_start: lunes,
  notes: null,
  target_tss: null,
  microcycle_type: null,
  assignments: sesiones,
});

const SEMANAS = [
  semana("s3", "2026-11-02", "b2"),
  semana("s1", "2026-10-19", "b1", [sesion("a1", "2026-10-21")]),
  semana("s2", "2026-10-26", "b1", [sesion("a2", "2026-10-28")]),
];

function mapa(over: { metodologiaId?: string | null; asignacionesDelPlan?: SemanaConAsignaciones[] | null } = {}): MapaDelAtletaLeido {
  const plan = { id: "p1", nombre: "Ironman", inicio: GUARDADO.inicio, fin: GUARDADO.fin, metodologiaId: over.metodologiaId ?? null, guardado: GUARDADO };
  return {
    estado: "ok",
    hoy: "2026-10-16",
    plan: plan as PlanDelAtletaEnElMapa,
    ...("asignacionesDelPlan" in over ? { asignacionesDelPlan: over.asignacionesDelPlan } : { asignacionesDelPlan: SEMANAS }),
  } as MapaDelAtletaLeido;
}

let calls: string[] = [];
beforeEach(() => {
  asignaciones.leer.mockReset();
  const fake = makeFakeSupabase({
    workouts: [{ id: 70, block_id: 7, variation_index: 1, hardness: null, description: "6x400", source: null, parent_workout_id: null }],
    microcycle_zone_targets: [],
    workout_tag_assignments: [],
  });
  bd.cliente = fake.client;
  calls = fake.calls;
});

describe("cargarAnalisisDelPlan: con el mapa ya leído", () => {
  it("no relee el plan ni sus asignaciones: solo las consultas del análisis", async () => {
    const r = await cargarAnalisisDelPlan(mapa({ metodologiaId: "m1" }));
    if (r.estado !== "ok") throw new Error(r.estado);
    expect(asignaciones.leer).not.toHaveBeenCalled();
    // Escaleras de la celda 7, objetivos de zona y etiquetas: una consulta cada una.
    expect([...calls].sort()).toEqual(["microcycle_zone_targets", "workout_tag_assignments", "workouts"]);
    for (const t of ["periodizations", "athletes", "mesocycles", "microcycles", "workout_assignments"]) expect(calls).not.toContain(t);
    // La celda 7, con sus dos paradas (semanas 1 y 2).
    expect(r.trayectoria.celdas.map((c) => c.blockId)).toEqual([7]);
    expect(r.trayectoria.celdas[0]!.paradas.map((p) => p.semana)).toEqual([1, 2]);
  });

  it("con metodología, una tarjeta de cumplimiento por semana, por fecha y con el nombre de su fase", async () => {
    const r = await cargarAnalisisDelPlan(mapa({ metodologiaId: "m1" }));
    if (r.estado !== "ok") throw new Error(r.estado);
    expect(r.cumplimiento?.map((s) => s.microcycleId)).toEqual(["s1", "s2", "s3"]);
    expect(r.cumplimiento?.map((s) => s.etiqueta.replace(/Sem\. .* \(/, "Sem. ("))).toEqual([
      "Base — Sem. (1/2)",
      "Base — Sem. (2/2)",
      "Específico — Sem. (1/1)",
    ]);
  });

  it("sin metodología no hay cumplimiento (ni se leen sus objetivos)", async () => {
    const r = await cargarAnalisisDelPlan(mapa({ metodologiaId: null }));
    if (r.estado !== "ok") throw new Error(r.estado);
    expect(r.cumplimiento).toBeNull();
    expect(calls).not.toContain("microcycle_zone_targets");
  });

  it("unas asignaciones que el mapa NO pudo leer son `error`, nunca cero entrenos", async () => {
    const r = await cargarAnalisisDelPlan(mapa({ asignacionesDelPlan: null }));
    expect(r).toEqual({ estado: "error", mensaje: "No se pudieron leer los entrenos del plan." });
    expect(calls).toEqual([]);
  });
});

describe("cargarAnalisisDelPlan: sin las asignaciones en el mapa", () => {
  it("las lee UNA vez con la lectura única, por los bloques del plan", async () => {
    asignaciones.leer.mockResolvedValue({ semanas: SEMANAS, dataIssues: [] });
    const r = await cargarAnalisisDelPlan(mapa({ asignacionesDelPlan: undefined }));
    expect(r.estado).toBe("ok");
    expect(asignaciones.leer).toHaveBeenCalledTimes(1);
    expect(asignaciones.leer).toHaveBeenCalledWith("p1", ["b2", "b1"]);
  });

  it("si esa lectura falla a medias, `error` con su porqué", async () => {
    asignaciones.leer.mockResolvedValue({ semanas: [], dataIssues: [{ query: "assignments", message: "57014" }] });
    expect(await cargarAnalisisDelPlan(mapa({ asignacionesDelPlan: undefined }))).toEqual({ estado: "error", mensaje: "57014" });
  });
});

describe("cargarAnalisisDelPlan: el mapa sin plan", () => {
  it("un mapa que no se pudo leer es `error`; sin plan, `no_existe`", async () => {
    expect(await cargarAnalisisDelPlan({ estado: "error", mensaje: "57014" })).toEqual({ estado: "error", mensaje: "57014" });
    expect(await cargarAnalisisDelPlan({ estado: "no_existe" })).toEqual({ estado: "no_existe" });
    expect(await cargarAnalisisDelPlan({ ...mapa(), plan: null } as MapaDelAtletaLeido)).toEqual({ estado: "no_existe" });
  });
});

describe("bloquesDelAnalisis", () => {
  it("una fase sin código conocido sale con su código; sin código, «Bloque N»", () => {
    const g = {
      ...GUARDADO,
      bloques: [
        { ...GUARDADO.bloques[1]!, phase_code: "rara" },
        { ...GUARDADO.bloques[0]!, phase_code: null },
      ],
    };
    expect(bloquesDelAnalisis(g, SEMANAS).map((b) => [b.fase, b.microcycles.map((m) => m.id)])).toEqual([
      ["rara", ["s1", "s2"]],
      ["Bloque 2", ["s3"]],
    ]);
  });
});
