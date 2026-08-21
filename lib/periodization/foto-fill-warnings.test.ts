/**
 * foto-fill-warnings.test.ts — CABLEADO del aviso `limitador_sin_efecto`.
 *
 * POR QUÉ EXISTE: el bug que arregla este aviso NO era de cálculo — la señal
 * (`computeGapNormalizado(...).hasEnoughData === false`) ya existía y era
 * correcta; lo que faltaba era que alguien la CONSUMIERA. Un test de
 * `computePlanWarnings` a secas (plan-warnings.test.ts) no habría detectado
 * nada: la función puede estar perfecta y el motor no pasarle nunca el
 * limitador. Aquí se comprueba el camino completo — mesocycles
 * .coach_limiter_discipline + athletes.performance_limiter_* + niveles →
 * fillFotoGridCore → fila persistida en `plan_warnings`.
 *
 * Solo interesa el paso 1c (avisos), que corre ANTES del relleno de la rejilla;
 * el fixture no trae objetivos de zona a propósito, así que `fillFotoGridCore`
 * devuelve `ok:false` después de haber escrito los avisos. La aserción es sobre
 * las filas persistidas, no sobre el valor de retorno.
 */

import { describe, it, expect } from "vitest";

import { fillFotoGridCore, type SupabaseLike } from "./foto-fill-core";

import { makeFakeSupabase as makeFakeSupabaseCompartido, type FakeTables } from "./test-helpers/fake-supabase";

type Row = Record<string, unknown>;
type Tables = FakeTables;

/**
 * Adaptador del builder COMPARTIDO (test-helpers/fake-supabase.ts, cirugía de
 * duplicación 2026-08-21) con la superficie EXACTA de la copia que vivía aquí:
 * sin update/neq/not/gte/range/single — hay pasos del motor que degradan por
 * try/catch cuando el fake no los sirve, y este test depende de esa
 * degradación tal cual era (ver § "la trampa" en el helper).
 */
function makeFakeSupabase(tables: Tables) {
  return makeFakeSupabaseCompartido(tables, {
    withoutMethods: ["update", "neq", "not", "gte", "range", "single"],
  }).client as unknown as SupabaseLike;
}

const DISCIPLINES = [
  { id: 1, code: "natacion" },
  { id: 2, code: "ciclismo" },
  { id: 3, code: "carrera" },
];

/** athlete_levels.id → n (escala 1-10 que consume computeGapNormalizado). */
const ATHLETE_LEVELS = Array.from({ length: 10 }, (_, i) => ({ id: i + 1, n: i + 1 }));

interface FixtureOpts {
  /** Override por bloque (mesocycles.coach_limiter_discipline). */
  blockLimiter?: string | null;
  /** Limitador declarado del atleta (athletes.performance_limiter_swim). */
  declaredSwimLimiter?: string | null;
  /** Niveles declarados: código de disciplina → n. */
  levels?: Record<string, number>;
}

function makeTables(opts: FixtureOpts): Tables {
  const levels = opts.levels ?? {};
  return {
    periodizations: [{ id: "P1", athlete_id: "AT1" }],
    athletes: [
      {
        id: "AT1",
        weekly_hours_target: 12,
        available_days: [1, 2, 3, 4, 5, 6],
        performance_limiter_swim: opts.declaredSwimLimiter ?? null,
        performance_limiter_bike: null,
        performance_limiter_run: null,
      },
    ],
    athlete_goal_events: [{ sport: "triathlon", distance: "70.3", periodization_id: "P1" }],
    athlete_discipline_levels: Object.entries(levels).map(([code, n]) => ({
      athlete_id: "AT1",
      discipline_id: DISCIPLINES.find((d) => d.code === code)!.id,
      level_id: n,
    })),
    athlete_levels: ATHLETE_LEVELS,
    disciplines: DISCIPLINES,
    coach_dial_overrides: [],
    training_phases: [{ id: 1, code: "base" }],
    mesocycles: [
      {
        id: "M1",
        periodization_id: "P1",
        loading_pattern: null,
        phase_id: 1,
        coach_limiter_discipline: opts.blockLimiter ?? null,
      },
    ],
    microcycles: [
      { id: "mc1", microcycle_type: null, mesocycle_id: "M1", week_start: "2026-01-05" },
      { id: "mc2", microcycle_type: null, mesocycle_id: "M1", week_start: "2026-01-12" },
    ],
    microcycle_zone_targets: [],
    plan_warnings: [],
  };
}

async function warningCodes(opts: FixtureOpts): Promise<string[]> {
  const tables = makeTables(opts);
  await fillFotoGridCore(makeFakeSupabase(tables), "P1", "overwrite");
  return (tables.plan_warnings ?? []).map((w) => String(w.code));
}

describe("fillFotoGridCore → limitador_sin_efecto (la señal llega al coach)", () => {
  it("prioridad de bloque + niveles de las 3 disciplinas → SIN aviso (el sesgo se aplica)", async () => {
    const codes = await warningCodes({
      blockLimiter: "natacion",
      levels: { natacion: 4, ciclismo: 7, carrera: 7 },
    });
    expect(codes).not.toContain("limitador_sin_efecto");
  });

  it("prioridad de bloque SIN niveles declarados → aviso persistido en plan_warnings", async () => {
    const codes = await warningCodes({ blockLimiter: "natacion", levels: {} });
    expect(codes).toContain("limitador_sin_efecto");
  });

  it("sin prioridad de bloque ni limitador declarado → NO molesta, aunque falten niveles", async () => {
    const codes = await warningCodes({ levels: {} });
    expect(codes).not.toContain("limitador_sin_efecto");
    // El aviso de niveles asumidos sí sigue saliendo: son cosas distintas.
    expect(codes).toContain("nivel_asumido");
  });

  it("limitador DECLARADO del atleta (sin override de bloque) sin niveles → también avisa", async () => {
    const codes = await warningCodes({ declaredSwimLimiter: "vo2max", levels: {} });
    expect(codes).toContain("limitador_sin_efecto");
  });
});
