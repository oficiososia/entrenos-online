/**
 * horizonte-encendido.test.ts — EL HORIZONTE CON EL INTERRUPTOR PUESTO, de
 * punta a punta sobre la BD en memoria y SIN mocks del motor.
 *
 * foto-fill-horizonte.test.ts ya fija qué semanas de RESISTENCIA entran. Aquí
 * está lo que faltaba por mirar antes de poder encenderlo en un plan real:
 *   1. La FUERZA respeta el horizonte. Recorría el plan entero por su cuenta,
 *      así que con el gimnasio sembrado una pasada «de dos semanas» escribía
 *      fuerza en las siete — y esas semanas, al tener ya algo escrito, entraban
 *      después por el suelo del horizonte: el plan se materializaba entero por
 *      la puerta de atrás.
 *   2. Las semanas que el horizonte deja como INTENCIÓN no disparan el aviso de
 *      «hueco de calendario» (`capa3_fallida`): no tener entrenos es lo que
 *      se pidió, no un fallo.
 *   3. Las semanas del entrenador quedan fuera también por este camino.
 * (La «materialización al abrir», `materializacion-automatica.ts`, se borró
 * sin llamante en la limpieza del 20-dic-2026, y su caso con ella.)
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

import { fillFotoGridCore, type SupabaseLike } from "./foto-fill-core";
import { HORIZONTE_ENV_FLAG } from "./doctrina-horizonte";
import { horizonteActivoDelPlan } from "./horizonte-del-plan";
import { isStrengthDoseTitle } from "./strength-volume";
import { makeFakeSupabase as makeFakeSupabaseCompartido, type FakeTables } from "./test-helpers/fake-supabase";
import {
  MICRO_IDS,
  WEEK_STARTS,
  filasDe,
  makeTables,
  semanaDelEntrenador,
} from "./test-helpers/plan-siete-semanas";

function makeFakeSupabase(tables: FakeTables) {
  return makeFakeSupabaseCompartido(tables, { withoutMethods: ["gte"] }).client as unknown as SupabaseLike;
}

/** Lunes de la primera semana: mc1 = en curso, mc2 = la siguiente (horizonte 2). */
const HOY = new Date(2026, 0, 5, 12, 0, 0);

/** El atleta hace gimnasio: una sesión por semana ya sembrada en el volumen. */
function conGimnasio(tables: FakeTables): FakeTables {
  tables.microcycle_plan_volume = MICRO_IDS.map((id) => ({
    microcycle_id: id,
    discipline_id: 4,
    planned_sessions_count: 1,
    planned_duration_s: 3600,
  }));
  return tables;
}

const semanasConFuerza = (tables: FakeTables) => {
  const ids = new Set(
    (tables.workout_assignments ?? [])
      .filter((r) => r.workout_id == null && isStrengthDoseTitle(r.custom_description as string | null))
      .map((r) => String(r.microcycle_id)),
  );
  return MICRO_IDS.filter((id) => ids.has(id));
};

describe("horizonte ENCENDIDO · fillFotoGridCore", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(HOY);
    vi.stubEnv(HORIZONTE_ENV_FLAG, "1");
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("la FUERZA tampoco sale del horizonte (antes se escribía en las 7 semanas)", async () => {
    const tables = conGimnasio(makeTables());
    const result = await fillFotoGridCore(makeFakeSupabase(tables), "P1", "overwrite");
    expect(result.ok).toBe(true);

    expect(semanasConFuerza(tables)).toEqual(["mc1", "mc2"]);
  });

  it("las semanas que se quedan como intención NO disparan el aviso de hueco de calendario", async () => {
    const tables = makeTables();
    const result = await fillFotoGridCore(makeFakeSupabase(tables), "P1", "overwrite");
    expect(result.ok).toBe(true);

    const codigos = (tables.plan_warnings ?? []).map((w) => w.code);
    expect(codigos).not.toContain("capa3_fallida");
  });

  it("…pero un hueco DENTRO del horizonte sí se sigue avisando", async () => {
    const tables = makeTables();
    // Catálogo vacío de verdad para todo: nada que poner en mc1/mc2.
    tables.workouts = [];
    await fillFotoGridCore(makeFakeSupabase(tables), "P1", "overwrite");
    const codigos = (tables.plan_warnings ?? []).map((w) => w.code);
    expect(codigos).toContain("capa3_fallida");
  });

  it("la semana del entrenador dentro del horizonte se respeta y se dice", async () => {
    const tables = conGimnasio(makeTables());
    tables.workout_assignments = [...semanaDelEntrenador("mc1", WEEK_STARTS[0])];

    const result = await fillFotoGridCore(makeFakeSupabase(tables), "P1", "overwrite");
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(filasDe(tables, "mc1")).toHaveLength(6);
    expect(filasDe(tables, "mc2").length).toBeGreaterThan(0);
    expect(result.semanasDelEntrenadorExcluidas).toBe(1);
    // Ni fuerza encima de la suya ni fuera del horizonte.
    expect(semanasConFuerza(tables)).toEqual(["mc2"]);
  });
});

describe("horizonte encendido POR PLAN (`periodizations.horizonte_activo`)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(HOY);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("variable apagada + plan marcado → ese plan solo recibe el horizonte", async () => {
    const tables = makeTables();
    tables.periodizations = [{ id: "P1", athlete_id: "AT1", horizonte_activo: true }];
    await fillFotoGridCore(makeFakeSupabase(tables), "P1", "overwrite");

    const conCalendario = MICRO_IDS.filter((id) => filasDe(tables, id).length > 0);
    expect(conCalendario).toEqual(["mc1", "mc2"]);
  });

  it("«Semanas por delante» = 4 → el calendario recibe esas 4, no las 2 por defecto", async () => {
    const tables = makeTables();
    tables.periodizations = [{ id: "P1", athlete_id: "AT1", horizonte_activo: false, horizonte_semanas: 4 }];
    await fillFotoGridCore(makeFakeSupabase(tables), "P1", "overwrite");

    const conCalendario = MICRO_IDS.filter((id) => filasDe(tables, id).length > 0);
    expect(conCalendario).toEqual(["mc1", "mc2", "mc3", "mc4"]);
  });

  it("con la variable encendida el ajuste del plan también manda; sin ajuste, 2", async () => {
    vi.stubEnv(HORIZONTE_ENV_FLAG, "1");
    const conAjuste = makeTables();
    conAjuste.periodizations = [{ id: "P1", athlete_id: "AT1", horizonte_semanas: 3 }];
    await fillFotoGridCore(makeFakeSupabase(conAjuste), "P1", "overwrite");
    expect(MICRO_IDS.filter((id) => filasDe(conAjuste, id).length > 0)).toEqual(["mc1", "mc2", "mc3"]);

    const sinAjuste = makeTables();
    await fillFotoGridCore(makeFakeSupabase(sinAjuste), "P1", "overwrite");
    expect(MICRO_IDS.filter((id) => filasDe(sinAjuste, id).length > 0)).toEqual(["mc1", "mc2"]);
  });

  it("variable apagada + plan sin marcar → el plan entero, como siempre", async () => {
    const tables = makeTables();
    await fillFotoGridCore(makeFakeSupabase(tables), "P1", "overwrite");

    const conCalendario = MICRO_IDS.filter((id) => filasDe(tables, id).length > 0);
    expect(conCalendario).toEqual(MICRO_IDS);
  });

  it("si la columna aún no existe (migración sin aplicar) cuenta como APAGADO, no rompe", async () => {
    const supabase = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: { code: "42703", message: "column does not exist" } }),
          }),
        }),
      }),
    };
    expect(await horizonteActivoDelPlan(supabase, "P1", {})).toBe(false);
    expect(await horizonteActivoDelPlan(supabase, "P1", { [HORIZONTE_ENV_FLAG]: "1" })).toBe(true);
  });
});
