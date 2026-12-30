/**
 * El motor de la Foto en un plan SIN objetivos de zona: se niega (no hay % por
 * zona que repartir) y dice qué falta, sin mandar a botones que ya no existen
 * («Editar» en la cabecera del plan salió con su pantalla; 30-dic-2026).
 * Si la lectura FALLA, dice que no ha podido leerlos: no es lo mismo que no haya.
 */
import { describe, it, expect } from "vitest";

import { fillFotoGridCore, type SupabaseLike } from "./foto-fill-core";
import { makeFakeSupabase } from "./test-helpers/fake-supabase";

describe("fillFotoGridCore sin objetivos de zona", () => {
  const rellenar = (fallaLaLectura: boolean) => {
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
      errorFor: ({ table }) => (fallaLaLectura && table === "microcycle_zone_targets" ? { code: "57014", message: "timeout" } : null),
    }).client as unknown as SupabaseLike;
    return fillFotoGridCore(client, "P1", "fill-empty");
  };

  it("se niega y dice qué falta, sin mandar a «Editar» ni a «Rellenar foto»", async () => {
    const r = await rellenar(false);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error).toContain("No hay objetivos de zona");
      expect(r.error).not.toMatch(/Editar|Rellenar foto|cabecera/);
    }
  });

  it("si la lectura falla, no dice que no hay", async () => {
    const r = await rellenar(true);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error).not.toContain("No hay objetivos de zona");
      expect(r.error).toContain("No he podido leer los objetivos de zona");
    }
  });
});
