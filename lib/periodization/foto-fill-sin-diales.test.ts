/**
 * foto-fill-sin-diales.test.ts — «RELLENAR FOTO» YA NO LEE LOS DIALES (fase 11,
 * 20-dic-2026). La individualización se retiró con su pantalla; lo guardado en
 * `coach_dial_overrides` no puede seguir cambiando la Foto sin que el
 * entrenador lo vea. Se fija sobre la función real: ni una lectura de la tabla,
 * y el mismo resultado con diales extremos que sin ellos. (Las horas del
 * sembrado: `seed-plan-volume-core.test.ts`.)
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

import { fillFotoGridCore, type SupabaseLike } from "./foto-fill-core";
import { makeFakeSupabase as makeFakeSupabaseCompartido, type FakeTables } from "./test-helpers/fake-supabase";
import { makeTables } from "./test-helpers/plan-siete-semanas";

function cliente(tables: FakeTables, tablasLeidas: string[]) {
  const c = makeFakeSupabaseCompartido(tables, { withoutMethods: ["gte"] }).client as unknown as SupabaseLike & {
    from: (t: string) => unknown;
  };
  const from = c.from.bind(c);
  c.from = (t: string) => {
    tablasLeidas.push(t);
    return from(t);
  };
  return c as unknown as SupabaseLike;
}

const HOY = new Date(2026, 0, 3, 12, 0, 0);

function huella(tables: FakeTables) {
  return (tables.workout_assignments as Array<Record<string, unknown>>)
    .map((r) => `${r.microcycle_id}|${r.scheduled_date}|${r.workout_id}|${r.planned_duration_s ?? ""}`)
    .sort();
}

describe("«Rellenar foto» no depende de los diales de individualización", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(HOY);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("no lee coach_dial_overrides y con diales a tope sale lo mismo que sin ellos", async () => {
    const leidasSin: string[] = [];
    const sin = makeTables();
    const r1 = await fillFotoGridCore(cliente(sin, leidasSin), "P1", "fill-empty");
    expect(r1.ok).toBe(true);

    const leidasCon: string[] = [];
    const con = makeTables();
    con.coach_dial_overrides = [
      { plan_id: "P1", dial_name: "volume_vs_intensity", value: -1 },
      { plan_id: "P1", dial_name: "progresion_base_vs_especifico", value: 1 },
    ];
    const r2 = await fillFotoGridCore(cliente(con, leidasCon), "P1", "fill-empty");
    expect(r2.ok).toBe(true);

    expect(leidasSin).not.toContain("coach_dial_overrides");
    expect(leidasCon).not.toContain("coach_dial_overrides");
    expect(huella(sin).length).toBeGreaterThan(0);
    expect(huella(con)).toEqual(huella(sin));
  });
});
