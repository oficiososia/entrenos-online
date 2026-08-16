/**
 * foto-fill-gimnasio-warnings.test.ts — CABLEADO de los avisos del REPARTO DEL
 * GIMNASIO, de punta a punta.
 *
 * POR QUÉ EXISTE, y por qué no basta con probar `repartirSemana`: el patrón que
 * este proyecto persigue es «una regla que se calcula y no se aplica, un aviso
 * que salta siempre, un parámetro que se acepta y se ignora». `repartirSemana`
 * puede estar perfecto y aun así el coach no enterarse de nada — los avisos se
 * computan DESPUÉS de `persistPlanWarnings` (paso 1c), así que tienen que
 * viajar por `appendPlanWarning` en el paso 3b; si alguien los metiera en el
 * array de `computePlanWarnings` no llegarían a la BD y ningún test unitario lo
 * vería.
 *
 * Aquí se sigue el dato hasta el final: ficha del atleta → `seedPlanVolumeCore`
 * → `fillFotoGridCore` → filas en `plan_warnings` → códigos que
 * `components/periodization/plan-warnings.tsx` sabe titular.
 *
 * Los cuatro códigos tienen además su NEGATIVO: con la agenda holgada la tabla
 * `plan_warnings` no contiene ninguno.
 */

import { describe, it, expect } from "vitest";

import { fillFotoGridCore, type SupabaseLike } from "./foto-fill-core";

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;

function makeFakeSupabase(tables: Tables) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const from = (table: string): any => {
    const filters: Array<(r: Row) => boolean> = [];
    let action: "select" | "delete" | "write" | "update" = "select";
    let payload: Row[] = [];
    let patch: Row = {};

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
      if (action === "update") {
        for (const r of matched) Object.assign(r, patch);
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
      neq: (col: string, val: unknown) => {
        filters.push((r) => r[col] !== val);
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
      // `.not("col", "is", true)` — el filtro que usa fillFotoGridCore para no
      // borrar las celdas marcadas a mano por el coach.
      not: (col: string, _op: string, val: unknown) => {
        filters.push((r) => (r[col] ?? null) !== val);
        return chain;
      },
      gte: () => chain,
      range: () => chain,
      delete: () => {
        action = "delete";
        return chain;
      },
      update: (p: Row) => {
        action = "update";
        patch = p;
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
      single: async () => {
        const r = run();
        return { data: r.data?.[0] ?? null, error: r.error };
      },
      then: (onOk: (v: unknown) => unknown, onErr?: (e: unknown) => unknown) =>
        Promise.resolve(run()).then(onOk, onErr),
    };
    return chain;
  };
  return {
    from,
    // El seed de horas escribe por el RPC privilegiado; aquí solo hace falta
    // que no falle (lo que se audita es el AVISO, no la fila sembrada).
    rpc: async () => ({ data: 1, error: null }),
  } as unknown as SupabaseLike;
}

const DISCIPLINES = [
  { id: 1, code: "natacion" },
  { id: 2, code: "ciclismo" },
  { id: 3, code: "carrera" },
  { id: 4, code: "gimnasio" },
];

/** Atleta de CARRERA (10k · base · N5 → 4 sesiones/semana de carrera). */
function makeTables(opts: { availableDays: number[]; weeklyHours: number; includesGym: boolean }): Tables {
  return {
    periodizations: [
      { id: "P1", athlete_id: "AT1", start_date: "2026-01-05", end_date: "2026-03-01" },
    ],
    athletes: [
      {
        id: "AT1",
        weekly_hours_target: opts.weeklyHours,
        max_weekly_hours: null,
        includes_gym: opts.includesGym,
        available_days: opts.availableDays,
        current_ctl: 40,
        performance_limiter_swim: null,
        performance_limiter_bike: null,
        performance_limiter_run: null,
      },
    ],
    athlete_goal_events: [
      {
        athlete_id: "AT1",
        sport: "run",
        distance: "10k",
        periodization_id: "P1",
        event_date: "2026-03-01",
      },
    ],
    athlete_discipline_levels: [{ athlete_id: "AT1", discipline_id: 3, level_id: 5 }],
    athlete_levels: Array.from({ length: 10 }, (_, i) => ({ id: i + 1, n: i + 1 })),
    disciplines: DISCIPLINES,
    zones: [
      { id: 1, code: "Z2", discipline_id: 3 },
      { id: 2, code: "Z4", discipline_id: 3 },
    ],
    coach_dial_overrides: [],
    training_phases: [{ id: 1, code: "base" }],
    mesocycles: [
      {
        id: "M1",
        periodization_id: "P1",
        loading_pattern: null,
        phase_id: 1,
        coach_limiter_discipline: null,
      },
    ],
    microcycles: [
      { id: "mc1", microcycle_type: "CARGA", mesocycle_id: "M1", week_start: "2026-01-05" },
      { id: "mc2", microcycle_type: "CARGA", mesocycle_id: "M1", week_start: "2026-01-12" },
    ],
    microcycle_zone_targets: [
      { microcycle_id: "mc1", zone_code: "Z2", target_pct: 80 },
      { microcycle_id: "mc1", zone_code: "Z4", target_pct: 20 },
      { microcycle_id: "mc2", zone_code: "Z2", target_pct: 80 },
      { microcycle_id: "mc2", zone_code: "Z4", target_pct: 20 },
    ],
    microcycle_plan_volume: [],
    microcycle_zone_distribution: [],
    workout_assignments: [],
    plan_warnings: [],
  };
}

async function codigosDeAviso(opts: {
  availableDays: number[];
  weeklyHours: number;
  includesGym?: boolean;
}): Promise<string[]> {
  const tables = makeTables({
    availableDays: opts.availableDays,
    weeklyHours: opts.weeklyHours,
    includesGym: opts.includesGym ?? true,
  });
  await fillFotoGridCore(makeFakeSupabase(tables), "P1", "overwrite", "COACH1");
  return (tables.plan_warnings ?? []).map((w) => String(w.code));
}

const CODIGOS_REPARTO = [
  "gym_comparte_dia",
  "gym_recortado",
  "volumen_recortado",
  "frecuencia_recortada",
];

describe("fillFotoGridCore → avisos del reparto del gimnasio (la señal llega al coach)", () => {
  it("agenda HOLGADA: ninguno de los cuatro códigos se persiste (pueden no dispararse)", async () => {
    const codes = await codigosDeAviso({ availableDays: [1, 2, 3, 4, 5, 6, 7], weeklyHours: 6 });
    for (const c of CODIGOS_REPARTO) expect(codes).not.toContain(c);
  });

  it("sin gimnasio (includes_gym = false) tampoco: no hay nada que repartir", async () => {
    const codes = await codigosDeAviso({
      availableDays: [1, 2],
      weeklyHours: 6,
      includesGym: false,
    });
    for (const c of CODIGOS_REPARTO) expect(codes).not.toContain(c);
  });

  it("agenda JUSTA: se persiste `gym_comparte_dia` y NINGUNO de los otros tres", async () => {
    // 2 días → capacidad 4; 4 carrera + 2 gym = 6 → la fuerza comparte los 2.
    const codes = await codigosDeAviso({ availableDays: [1, 2], weeklyHours: 6 });
    expect(codes).toContain("gym_comparte_dia");
    expect(codes).not.toContain("gym_recortado");
    expect(codes).not.toContain("volumen_recortado");
    expect(codes).not.toContain("frecuencia_recortada");
  });

  it("agenda IMPOSIBLE: se persisten los cuatro, en el orden de la doctrina", async () => {
    const codes = await codigosDeAviso({ availableDays: [1], weeklyHours: 6 });
    for (const c of CODIGOS_REPARTO) expect(codes).toContain(c);
    const posiciones = CODIGOS_REPARTO.map((c) => codes.indexOf(c));
    for (let i = 1; i < posiciones.length; i += 1) {
      expect(posiciones[i]!).toBeGreaterThan(posiciones[i - 1]!);
    }
  });

  it("el MENSAJE persistido dice qué se cedió y cita la regla que lo autoriza", async () => {
    const tables = makeTables({ availableDays: [1], weeklyHours: 6, includesGym: true });
    await fillFotoGridCore(makeFakeSupabase(tables), "P1", "overwrite", "COACH1");
    const porCodigo = new Map(
      (tables.plan_warnings ?? []).map((w) => [String(w.code), String(w.message)]),
    );

    expect(porCodigo.get("gym_comparte_dia")).toContain("Doma & Deakin 2014");
    expect(porCodigo.get("gym_comparte_dia")).toMatch(/Z1\/Z2/);
    expect(porCodigo.get("gym_recortado")).toContain("Spiering 2021");
    expect(porCodigo.get("gym_recortado")).toContain("80% de 1RM");
    expect(porCodigo.get("volumen_recortado")).toContain("Frandsen 2025");
    expect(porCodigo.get("frecuencia_recortada")).toContain("Ristolainen 2014");
  });
});
