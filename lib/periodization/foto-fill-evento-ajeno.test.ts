/**
 * FALLO 3 (avisos del motor) · Un plan SIN evento se anclaba en eventos AJENOS.
 *
 * Medido en producción (2026-09-21) sobre un plan creado sin evento objetivo:
 *
 *   «El plan tiene 8 semanas para un objetivo de tipo "ironman", por debajo del
 *    mínimo razonable (~20)»
 *
 * El plan no tenía objetivo. El ironman era de OTRA periodización del mismo
 * atleta, y lo cogía `evs.find(vinculado) ?? evs[0]` — la consulta
 * (`athlete_goal_events` por `athlete_id`) no lleva `ORDER BY`, así que
 * `evs[0]` es una fila cualquiera. Peor que el aviso equivocado era su efecto
 * lateral: `hasEvent = true` silenciaba el aviso `sin_evento`, el único
 * accionable de los dos.
 *
 * `plan-warnings.ts` (computePlanWarnings) estaba BIEN: es puro y solo mira
 * `hasEvent`/`distance`. La mentira se fabricaba en el llamante. La fuente
 * única es `selectPlanLinkedEvent`: la carrera de un plan es la vinculada y
 * ninguna otra.
 *
 * Estrategia calcada de `foto-fill-warnings.test.ts`: mismo fake compartido,
 * mismo fixture mínimo y aserción sobre las filas persistidas en
 * `plan_warnings` (el fixture no trae objetivos de zona a propósito, así que
 * `fillFotoGridCore` devuelve `ok:false` DESPUÉS de haberlos escrito).
 */

import { describe, it, expect } from "vitest";

import { fillFotoGridCore, type SupabaseLike } from "./foto-fill-core";
import { makeFakeSupabase as makeFakeSupabaseCompartido, type FakeTables } from "./test-helpers/fake-supabase";

function makeFakeSupabase(tables: FakeTables) {
  return makeFakeSupabaseCompartido(tables, {
    withoutMethods: ["update", "neq", "not", "gte", "range", "single"],
  }).client as unknown as SupabaseLike;
}

const DISCIPLINES = [
  { id: 1, code: "natacion" },
  { id: 2, code: "ciclismo" },
  { id: 3, code: "carrera" },
];
const ATHLETE_LEVELS = Array.from({ length: 10 }, (_, i) => ({ id: i + 1, n: i + 1 }));

/** `periodization_id` del ÚNICO evento del atleta: "P1" = este plan; otro = ajeno. */
function makeTables(eventoDe: string | null): FakeTables {
  return {
    periodizations: [{ id: "P1", athlete_id: "AT1" }],
    athletes: [
      {
        id: "AT1",
        weekly_hours_target: 12,
        available_days: [1, 2, 3, 4, 5, 6],
        modality: "triathlon",
        performance_limiter_swim: null,
        performance_limiter_bike: null,
        performance_limiter_run: null,
      },
    ],
    // Un ironman del ATLETA. `eventoDe` decide si es de ESTE plan o de otro.
    athlete_goal_events:
      eventoDe === null
        ? []
        : [
            {
              athlete_id: "AT1",
              sport: "triathlon",
              distance: "ironman",
              periodization_id: eventoDe,
            },
          ],
    athlete_discipline_levels: [],
    athlete_levels: ATHLETE_LEVELS,
    disciplines: DISCIPLINES,
    coach_dial_overrides: [],
    training_phases: [{ id: 1, code: "base" }],
    mesocycles: [
      { id: "M1", periodization_id: "P1", loading_pattern: null, phase_id: 1, coach_limiter_discipline: null },
    ],
    // 2 semanas: muy por debajo del mínimo de un ironman (~20) — si el motor se
    // cree que este plan apunta a un ironman, `ventana_insuficiente` es seguro.
    microcycles: [
      { id: "mc1", microcycle_type: null, mesocycle_id: "M1", week_start: "2026-09-21" },
      { id: "mc2", microcycle_type: null, mesocycle_id: "M1", week_start: "2026-09-28" },
    ],
    microcycle_zone_targets: [],
    plan_warnings: [],
  };
}

async function warningCodes(eventoDe: string | null): Promise<string[]> {
  const tables = makeTables(eventoDe);
  await fillFotoGridCore(makeFakeSupabase(tables), "P1", "overwrite");
  return (tables.plan_warnings ?? []).map((w) => String(w.code));
}

describe("fillFotoGridCore → los avisos hablan de la carrera de ESTE plan, no de otra", () => {
  it("EL FALLO: ironman vinculado a OTRA periodización → SIN aviso de ventana insuficiente", async () => {
    const codes = await warningCodes("OTRA-PERIODIZACION");
    expect(codes).not.toContain("ventana_insuficiente");
  });

  it("…y en su lugar sale el que sí es verdad y sí es accionable: sin_evento", async () => {
    const codes = await warningCodes("OTRA-PERIODIZACION");
    expect(codes).toContain("sin_evento");
  });

  it("CONTROL (el test no es vacío): el MISMO ironman vinculado a ESTE plan sí avisa de la ventana", async () => {
    const codes = await warningCodes("P1");
    expect(codes).toContain("ventana_insuficiente");
    expect(codes).not.toContain("sin_evento");
  });

  it("atleta sin ningún evento: mismo resultado que con eventos ajenos (son el mismo caso)", async () => {
    const sinEventos = await warningCodes(null);
    const conEventoAjeno = await warningCodes("OTRA-PERIODIZACION");
    expect(sinEventos.includes("sin_evento")).toBe(true);
    expect(conEventoAjeno.includes("sin_evento")).toBe(true);
    expect(sinEventos.includes("ventana_insuficiente")).toBe(
      conEventoAjeno.includes("ventana_insuficiente"),
    );
  });
});
