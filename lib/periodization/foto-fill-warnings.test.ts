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

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;

function makeFakeSupabase(tables: Tables) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const from = (table: string): any => {
    const filters: Array<(r: Row) => boolean> = [];
    let action: "select" | "delete" | "write" = "select";
    let payload: Row[] = [];

    const run = (): { data: Row[] | null; error: null } => {
      const src = tables[table] ?? (tables[table] = []);
      const matched = src.filter((r) => filters.every((f) => f(r)));
      if (action === "delete") {
        tables[table] = src.filter((r) => !matched.includes(r));
        return { data: null, error: null };
      }
      if (action === "write") {
        tables[table] = [...src, ...payload];
        return { data: null, error: null };
      }
      return { data: matched, error: null };
    };

    const asRows = (p: unknown): Row[] => (Array.isArray(p) ? (p as Row[]) : [p as Row]);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const chain: any = {
      select: () => chain,
      order: () => chain,
      limit: () => chain,
      eq: (col: string, val: unknown) => {
        filters.push((r) => r[col] === val);
        return chain;
      },
      in: (col: string, vals: unknown[]) => {
        filters.push((r) => vals.includes(r[col]));
        return chain;
      },
      is: (col: string, val: unknown) => {
        filters.push((r) => (r[col] ?? null) === val);
        return chain;
      },
      delete: () => {
        action = "delete";
        return chain;
      },
      insert: (p: unknown) => {
        action = "write";
        payload = asRows(p);
        return chain;
      },
      upsert: (p: unknown) => {
        action = "write";
        payload = asRows(p);
        return chain;
      },
      maybeSingle: async () => {
        const r = run();
        return { data: r.data?.[0] ?? null, error: r.error };
      },
      then: (onOk: (v: unknown) => unknown, onErr?: (e: unknown) => unknown) =>
        Promise.resolve(run()).then(onOk, onErr),
    };
    return chain;
  };
  return { from, rpc: async () => ({ data: null, error: null }) } as unknown as SupabaseLike;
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
