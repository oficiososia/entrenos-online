/**
 * El TSS planeado de una semana con las horas puestas a mano (18-oct-2026,
 * `microcycles.planned_hours_override`): sale de ESAS horas × su mezcla de
 * zonas, aunque lo sembrado en `microcycle_plan_volume` sea de antes (la
 * siembra no pisa). Sin horas a mano, de lo sembrado, como siempre.
 */
import { describe, expect, it } from "vitest";

import { seedTargetTssCore, type SupabaseLike } from "./seed-target-tss-core";
import { computeZoneWeightedTss } from "./target-tss";

const ZONAS = [
  { microcycle_id: "m1", zone_code: "Z2", target_pct: 80, is_manual_override: false },
  { microcycle_id: "m1", zone_code: "Z4", target_pct: 20, is_manual_override: false },
];

/** Respuestas por tabla; cada `update` se apunta con los ids de su `.in("id", …)`. */
function fake(micro: Record<string, unknown>) {
  const escritos: Array<{ valores: Record<string, unknown>; ids: string[] }> = [];
  const tablas: Record<string, unknown> = {
    periodizations: { id: "p1", methodology_id: "met-1" },
    methodology_phase_guidance: [{ phase_code: "base", tss_weekly_min: 300, tss_weekly_max: 400 }],
    mesocycles: [{ id: "meso-1", phase_id: 1 }],
    training_phases: [{ id: 1, code: "base" }],
    microcycles: [{ id: "m1", mesocycle_id: "meso-1", microcycle_type: "CARGA", target_tss: null, week_start: "2026-10-19", ...micro }],
    microcycle_plan_volume: [
      { microcycle_id: "m1", planned_duration_s: 3 * 3600 },
      { microcycle_id: "m1", planned_duration_s: 3 * 3600 },
    ],
    microcycle_zone_targets: ZONAS,
  };
  const supabase: SupabaseLike = {
    from(tabla: string) {
      const data = tablas[tabla] ?? null;
      let actualizacion: { valores: Record<string, unknown>; ids: string[] } | null = null;
      const chain: Record<string, unknown> = {};
      for (const m of ["select", "eq", "is", "order", "limit"]) chain[m] = () => chain;
      chain.in = (_c: string, ids: string[]) => {
        if (actualizacion) actualizacion.ids = ids;
        return chain;
      };
      chain.update = (valores: Record<string, unknown>) => {
        actualizacion = { valores, ids: [] };
        escritos.push(actualizacion);
        return chain;
      };
      chain.maybeSingle = async () => ({ data, error: null });
      chain.single = async () => ({ data, error: null });
      chain.then = (ok: (v: unknown) => void, ko?: (e: unknown) => void) =>
        Promise.resolve(actualizacion ? { error: null } : { data, error: null }).then(ok, ko);
      return chain;
    },
  };
  return { supabase, escritos };
}

describe("seedTargetTssCore — horas de una semana a mano", () => {
  it("sin horas a mano: TSS de lo sembrado (6 h) × la mezcla", async () => {
    const { supabase, escritos } = fake({});
    expect(await seedTargetTssCore(supabase, "p1")).toEqual({ ok: true, rows: 1 });
    expect(escritos).toEqual([{ valores: { target_tss: computeZoneWeightedTss(6, ZONAS) }, ids: ["m1"] }]);
  });

  it("con horas a mano: TSS de ESAS horas (10 h), aunque lo sembrado diga 6", async () => {
    const { supabase, escritos } = fake({ planned_hours_override: 10 });
    await seedTargetTssCore(supabase, "p1");
    expect(escritos.map((e) => e.valores.target_tss)).toEqual([computeZoneWeightedTss(10, ZONAS)]);
    expect(computeZoneWeightedTss(10, ZONAS)).not.toBe(computeZoneWeightedTss(6, ZONAS));
  });
});
