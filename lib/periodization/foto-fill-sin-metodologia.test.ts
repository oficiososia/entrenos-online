/**
 * «Rellenar foto» en un plan SIN metodología: se niega (no hay % por zona que
 * repartir) y tiene que decir DÓNDE se arregla. El formulario de «Nueva
 * periodización» deja crear el plan con «Sin metodología», así que es lo
 * primero que se encuentra quien empieza: en el barrido funcional del 13-oct
 * el mensaje decía qué faltaba pero no dónde ponerlo.
 */
import { describe, it, expect } from "vitest";

import { fillFotoGridCore, type SupabaseLike } from "./foto-fill-core";
import { makeFakeSupabase } from "./test-helpers/fake-supabase";

describe("fillFotoGridCore sin metodología", () => {
  it("se niega y dice dónde asignarla («Editar»)", async () => {
    const tables = {
      periodizations: [{ id: "P1", athlete_id: "AT1" }],
      athletes: [{ id: "AT1", weekly_hours_target: 8, available_days: [1, 2, 3, 4, 5, 6] }],
      athlete_goal_events: [],
      athlete_discipline_levels: [],
      athlete_levels: [],
      disciplines: [
        { id: 1, code: "natacion" },
        { id: 2, code: "ciclismo" },
        { id: 3, code: "carrera" },
      ],
      coach_dial_overrides: [],
      training_phases: [{ id: 1, code: "base" }],
      mesocycles: [{ id: "M1", periodization_id: "P1", loading_pattern: null, phase_id: 1 }],
      microcycles: [{ id: "mc1", microcycle_type: null, mesocycle_id: "M1", week_start: "2026-01-05" }],
      microcycle_zone_targets: [],
      plan_warnings: [],
    };
    const client = makeFakeSupabase(tables, {
      withoutMethods: ["update", "neq", "not", "gte", "range", "single"],
    }).client as unknown as SupabaseLike;
    const r = await fillFotoGridCore(client, "P1", "fill-empty");
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error).toContain("No hay objetivos de zona");
      expect(r.error).toMatch(/«Editar»/);
    }
  });
});
