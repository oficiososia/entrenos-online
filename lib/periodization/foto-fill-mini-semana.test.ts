/**
 * foto-fill-mini-semana.test.ts — F6 de la mini semana (propuesta
 * mini-semana-mesociclo §5.1.1): en un bloque con mini semana PROPIA, la Foto
 * (`microcycle_zone_distribution`) de cada semana se DERIVA de sus sesiones
 * (una sesión tipo = una sesión en su disciplina × zona); en un bloque sin
 * ella, la Foto es la de la doctrina, como siempre (decisión 17). Y una celda
 * editada a mano (`is_manual_override`) sigue mandando.
 *
 * Se prueba el EFECTO sobre la tabla (BD en memoria), con el fake compartido.
 */

import { describe, it, expect } from "vitest";

import { fillFotoGridCore, type SupabaseLike } from "./foto-fill-core";
import { makeFakeSupabase } from "./test-helpers/fake-supabase";

type FakeRow = Record<string, unknown>;
type FakeTables = Record<string, FakeRow[]>;

const SHORT_TARGETS = [
  { zone_code: "Z1", target_pct: 15 },
  { zone_code: "Z2", target_pct: 50 },
  { zone_code: "Z3", target_pct: 10 },
  { zone_code: "Z4", target_pct: 15 },
  { zone_code: "Z5", target_pct: 7 },
  { zone_code: "Z6", target_pct: 3 },
];
const ZONES = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6"] as const;
const DISCIPLINES = [
  { id: 1, code: "natacion" },
  { id: 2, code: "ciclismo" },
  { id: 3, code: "carrera" },
  { id: 4, code: "gimnasio" },
];
const MICRO_IDS = ["mc1", "mc2", "mc3", "mc4", "mc5", "mc6", "mc7"];
/** zone_id de (disciplina, zona): el mismo esquema que la fixture de foto-fill-zone-override. */
const zid = (discId: number, zone: string) => discId * 100 + ZONES.indexOf(zone as (typeof ZONES)[number]) + 1;

function makeTables(): FakeTables {
  return {
    periodizations: [{ id: "P1", athlete_id: "AT1" }],
    athletes: [{ id: "AT1", weekly_hours_target: 10, available_days: [1, 2, 3, 4, 5, 6] }],
    athlete_goal_events: [{ sport: "triathlon", distance: "olympic", periodization_id: "P1" }],
    athlete_discipline_levels: [{ discipline_id: 1 }, { discipline_id: 2 }, { discipline_id: 3 }],
    coach_dial_overrides: [],
    training_phases: [
      { id: 1, code: "base" },
      { id: 2, code: "especifico" },
    ],
    mesocycles: [
      // M1 tiene la SUYA; M2 usa la de la temporada.
      { id: "M1", periodization_id: "P1", loading_pattern: null, phase_id: 1, start_date: "2026-01-05", end_date: "2026-02-01", order_index: 0, semana_tipo_propia: true },
      { id: "M2", periodization_id: "P1", loading_pattern: null, phase_id: 2, start_date: "2026-02-02", end_date: "2026-02-22", order_index: 1, semana_tipo_propia: false },
    ],
    // Su ejemplo: lunes nado largo + gym + carrera suave; martes bici Z4 + nado Z6.
    mesocycle_week_sessions: [
      { id: "s1", mesocycle_id: "M1", day_of_week: 1, orden: 0, discipline: "natacion", tipo: "larga", zonas: "Z2", caracter: null, duracion_s: null, nota: null },
      { id: "s2", mesocycle_id: "M1", day_of_week: 1, orden: 1, discipline: "gimnasio", tipo: "gym", zonas: null, caracter: null, duracion_s: null, nota: null },
      { id: "s3", mesocycle_id: "M1", day_of_week: 1, orden: 2, discipline: "carrera", tipo: "suave", zonas: "Z1", caracter: null, duracion_s: null, nota: null },
      { id: "s4", mesocycle_id: "M1", day_of_week: 2, orden: 0, discipline: "ciclismo", tipo: "series", zonas: "Z4", caracter: "base", duracion_s: null, nota: null },
      { id: "s5", mesocycle_id: "M1", day_of_week: 2, orden: 1, discipline: "natacion", tipo: "series", zonas: "Z6", caracter: null, duracion_s: null, nota: null },
    ],
    periodization_day_preferences: [],
    microcycles: MICRO_IDS.map((id, i) => ({
      id,
      microcycle_type: null,
      mesocycle_id: i < 4 ? "M1" : "M2",
      week_start: `2026-01-${String(5 + i * 7).padStart(2, "0")}`,
    })),
    microcycle_zone_targets: MICRO_IDS.flatMap((id) => SHORT_TARGETS.map((z) => ({ microcycle_id: id, ...z }))),
    disciplines: DISCIPLINES,
    zones: DISCIPLINES.filter((d) => d.code !== "gimnasio").flatMap((d) =>
      ZONES.map((code, zi) => ({ id: d.id * 100 + zi + 1, code, discipline_id: d.id })),
    ),
    microcycle_plan_volume: [],
    microcycle_zone_distribution: [],
    plan_warnings: [],
  };
}

function fake(tables: FakeTables): SupabaseLike {
  return makeFakeSupabase(tables, {
    withoutMethods: ["gte"],
    upsertKeys: { microcycle_zone_distribution: ["microcycle_id", "zone_id", "discipline_id"] },
    rowDefaults: { microcycle_zone_distribution: { is_manual_override: false } },
  }).client as unknown as SupabaseLike;
}

/** La Foto escrita de una semana como «disciplina·zona=n», ordenada. */
function fotoDe(tables: FakeTables, microId: string): string[] {
  const disc = new Map(DISCIPLINES.map((d) => [d.id, d.code] as const));
  return (tables.microcycle_zone_distribution ?? [])
    .filter((r) => r.microcycle_id === microId && Number(r.planned_sessions_count) > 0)
    .map((r) => `${disc.get(Number(r.discipline_id))}·Z${(Number(r.zone_id) % 100)}=${r.planned_sessions_count}`)
    .sort();
}

describe("fillFotoGridCore · la Foto de un bloque con mini semana se DERIVA de ella (F6)", () => {
  it("en las semanas del bloque con la suya: una sesión tipo = una sesión, sin gimnasio", async () => {
    const tables = makeTables();
    const r = await fillFotoGridCore(fake(tables), "P1", "overwrite");
    expect(r.ok).toBe(true);
    for (const mc of ["mc1", "mc2", "mc3", "mc4"]) {
      expect(fotoDe(tables, mc)).toEqual(["carrera·Z1=1", "ciclismo·Z4=1", "natacion·Z2=1", "natacion·Z6=1"]);
    }
  });

  it("en el bloque SIN mini semana, la Foto de la doctrina (más sesiones, otras zonas)", async () => {
    const tables = makeTables();
    await fillFotoGridCore(fake(tables), "P1", "overwrite");
    const m2 = fotoDe(tables, "mc5");
    expect(m2.length).toBeGreaterThan(4);
    expect(m2).not.toEqual(["carrera·Z1=1", "ciclismo·Z4=1", "natacion·Z2=1", "natacion·Z6=1"]);
  });

  it("una celda editada a mano sigue mandando sobre la derivada", async () => {
    const tables = makeTables();
    tables.microcycle_zone_distribution = [
      { microcycle_id: "mc2", zone_id: zid(2, "Z4"), discipline_id: 2, planned_sessions_count: 3, is_manual_override: true, updated_at: "x" },
    ];
    await fillFotoGridCore(fake(tables), "P1", "overwrite");
    expect(fotoDe(tables, "mc2")).toContain("ciclismo·Z4=3");
  });

  it("SABOTAJE — sin la marca de propia, el bloque vuelve a la Foto de la doctrina", async () => {
    const tables = makeTables();
    tables.mesocycles = tables.mesocycles!.map((m) => ({ ...m, semana_tipo_propia: false }));
    await fillFotoGridCore(fake(tables), "P1", "overwrite");
    expect(fotoDe(tables, "mc1")).not.toEqual(["carrera·Z1=1", "ciclismo·Z4=1", "natacion·Z2=1", "natacion·Z6=1"]);
  });
});
