/**
 * foto-fill-zone-override.test.ts — "Regenerar" ya no borra lo que el coach
 * escribió en el popover de zonas.
 *
 * EL BUG (review 03-periodizacion §3.B, issue #10): `microcycle_zone_distribution`
 * no tenía columna `is_manual_override` — a diferencia de sus hermanas
 * `microcycle_plan_volume` (RPC seed_microcycle_plan_volume, migración
 * 20260701150000) y `microcycle_zone_targets`. Como `fillFotoGridCore` en modo
 * overwrite hacía `delete().in("microcycle_id", …)` INCONDICIONAL, cada
 * "Regenerar" se llevaba por delante, sin decir nada, las sesiones por zona que
 * el entrenador había editado a mano.
 *
 * Lo que se prueba aquí es el EFECTO sobre la tabla (BD en memoria), no el
 * predicado: una fila marcada sobrevive con su valor; una sin marcar no.
 *
 * DOS guardas, y las dos hacen falta: no basta con excluirlas del DELETE,
 * porque el upsert posterior usa el MISMO `onConflict` y las pisaría igual.
 */

import { describe, it, expect } from "vitest";

import {
  fillFotoGridCore,
  isMissingManualOverrideColumn,
  type SupabaseLike,
} from "./foto-fill-core";

/* -------------------------------------------------------------------------- */
/* Fake Supabase respaldado por tablas en memoria                             */
/* -------------------------------------------------------------------------- */

type FakeRow = Record<string, unknown>;
type FakeTables = Record<string, FakeRow[]>;
type FakeError = { code: string; message: string };

interface FakeOptions {
  /**
   * Error que devuelve SOLO la lectura de overrides (select sobre
   * microcycle_zone_distribution filtrando por `is_manual_override`). El resto
   * de operaciones sobre esa misma tabla siguen funcionando: así se simula
   * exactamente "la migración no está aplicada" sin romper nada más.
   */
  overrideReadError?: FakeError;
}

function makeFakeSupabase(tables: FakeTables, options: FakeOptions = {}) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const from = (table: string): any => {
    const filters: Array<(r: FakeRow) => boolean> = [];
    const filterCols: string[] = [];
    let action: "select" | "update" | "delete" | "write" = "select";
    let patch: FakeRow = {};
    let payload: FakeRow[] = [];

    const run = (): { data: FakeRow[] | null; error: FakeError | null } => {
      if (
        action === "select" &&
        table === "microcycle_zone_distribution" &&
        filterCols.includes("is_manual_override") &&
        options.overrideReadError
      ) {
        return { data: null, error: options.overrideReadError };
      }
      const src = tables[table] ?? (tables[table] = []);
      const matched = src.filter((r) => filters.every((f) => f(r)));
      if (action === "update") {
        for (const r of matched) Object.assign(r, patch);
        return { data: null, error: null };
      }
      if (action === "delete") {
        tables[table] = src.filter((r) => !matched.includes(r));
        return { data: null, error: null };
      }
      if (action === "write") {
        // Emula la BD real: `is_manual_override boolean not null default false`
        // (lo que el motor inserta NUNCA lleva marca) + el UPSERT por la clave
        // lógica (microcycle_id, zone_id, discipline_id).
        const next = [...src];
        for (const p of payload) {
          const row =
            table === "microcycle_zone_distribution"
              ? { is_manual_override: false, ...p }
              : p;
          const i = next.findIndex(
            (r) =>
              r.microcycle_id === row.microcycle_id &&
              r.zone_id === row.zone_id &&
              r.discipline_id === row.discipline_id,
          );
          if (table === "microcycle_zone_distribution" && i >= 0) next[i] = { ...next[i], ...row };
          else next.push(row);
        }
        tables[table] = next;
        return { data: null, error: null };
      }
      return { data: matched, error: null };
    };

    const asRows = (p: unknown): FakeRow[] => (Array.isArray(p) ? (p as FakeRow[]) : [p as FakeRow]);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const chain: any = {
      select: () => chain,
      order: () => chain,
      limit: () => chain,
      range: () => chain,
      eq: (col: string, val: unknown) => {
        filterCols.push(col);
        filters.push((r) => r[col] === val);
        return chain;
      },
      in: (col: string, vals: unknown[]) => {
        filterCols.push(col);
        filters.push((r) => vals.includes(r[col]));
        return chain;
      },
      is: (col: string, val: unknown) => {
        filterCols.push(col);
        filters.push((r) => (r[col] ?? null) === val);
        return chain;
      },
      neq: (col: string, val: unknown) => {
        filterCols.push(col);
        filters.push((r) => r[col] !== val);
        return chain;
      },
      not: (col: string, op: string, val: unknown) => {
        filterCols.push(col);
        if (op === "is") filters.push((r) => (r[col] ?? null) !== val);
        return chain;
      },
      update: (p: FakeRow) => {
        action = "update";
        patch = p;
        return chain;
      },
      delete: () => {
        action = "delete";
        return chain;
      },
      upsert: (p: unknown) => {
        action = "write";
        payload = asRows(p);
        return chain;
      },
      insert: (p: unknown) => {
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

  return { from, rpc: async () => ({ data: null, error: null }) } as unknown as SupabaseLike;
}

/* -------------------------------------------------------------------------- */
/* Fixture: plan olímpico de 7 semanas, 3 disciplinas, 6 días entrenables      */
/* -------------------------------------------------------------------------- */

const SHORT_TARGETS = [
  { zone_code: "Z1", target_pct: 15 },
  { zone_code: "Z2", target_pct: 50 },
  { zone_code: "Z3", target_pct: 10 },
  { zone_code: "Z4", target_pct: 15 },
  { zone_code: "Z5", target_pct: 7 },
  { zone_code: "Z6", target_pct: 3 },
];

const CORE_ZONES = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6"] as const;
const CORE_DISCIPLINES = [
  { id: 1, code: "natacion" },
  { id: 2, code: "ciclismo" },
  { id: 3, code: "carrera" },
  { id: 4, code: "gimnasio" },
];

const MICRO_IDS = ["mc1", "mc2", "mc3", "mc4", "mc5", "mc6", "mc7"];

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
      { id: "M1", periodization_id: "P1", loading_pattern: null, phase_id: 1 },
      { id: "M2", periodization_id: "P1", loading_pattern: null, phase_id: 2 },
    ],
    microcycles: MICRO_IDS.map((id, i) => ({
      id,
      microcycle_type: null,
      mesocycle_id: i < 4 ? "M1" : "M2",
      week_start: `2026-01-${String(5 + i * 7).padStart(2, "0")}`,
    })),
    microcycle_zone_targets: MICRO_IDS.flatMap((id) =>
      SHORT_TARGETS.map((z) => ({ microcycle_id: id, ...z })),
    ),
    disciplines: CORE_DISCIPLINES,
    zones: CORE_DISCIPLINES.filter((d) => d.code !== "gimnasio").flatMap((d) =>
      CORE_ZONES.map((code, zi) => ({ id: d.id * 100 + zi + 1, code, discipline_id: d.id })),
    ),
    microcycle_plan_volume: [],
    microcycle_zone_distribution: [],
    plan_warnings: [],
  };
}

/** Celda de la rejilla tal y como la deja el coach desde el popover de la foto. */
function coachCell(microcycleId: string, zoneId: number, disciplineId: number, sessions: number): FakeRow {
  return {
    microcycle_id: microcycleId,
    zone_id: zoneId,
    discipline_id: disciplineId,
    planned_sessions_count: sessions,
    is_manual_override: true,
    updated_at: "2026-01-01T00:00:00.000Z",
  };
}

/** Celda sembrada por el motor en una pasada anterior (sin marca). */
function engineCell(microcycleId: string, zoneId: number, disciplineId: number, sessions: number): FakeRow {
  return { ...coachCell(microcycleId, zoneId, disciplineId, sessions), is_manual_override: false };
}

const findCell = (tables: FakeTables, microcycleId: string, zoneId: number, disciplineId: number) =>
  (tables.microcycle_zone_distribution ?? []).find(
    (r) =>
      r.microcycle_id === microcycleId && r.zone_id === zoneId && r.discipline_id === disciplineId,
  );

/* -------------------------------------------------------------------------- */
/* Tests                                                                       */
/* -------------------------------------------------------------------------- */

describe("fillFotoGridCore · overwrite respeta microcycle_zone_distribution.is_manual_override", () => {
  it("la celda marcada sobrevive con SU número; la del motor se regenera", async () => {
    const tables = makeTables();
    // Z2 de natación en mc1: el coach escribió 4 sesiones (el motor reparte 1).
    // Z2 de ciclismo en mc1: valor del motor de una pasada anterior, absurdo.
    tables.microcycle_zone_distribution = [
      coachCell("mc1", 102, 1, 4),
      engineCell("mc1", 202, 2, 99),
    ];
    const supabase = makeFakeSupabase(tables);

    const result = await fillFotoGridCore(supabase, "P1", "overwrite");

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    // 1. La marcada sigue ahí, intacta y con la marca puesta.
    const kept = findCell(tables, "mc1", 102, 1);
    expect(kept).toBeDefined();
    expect(kept!.planned_sessions_count).toBe(4);
    expect(kept!.is_manual_override).toBe(true);
    expect(kept!.updated_at).toBe("2026-01-01T00:00:00.000Z");

    // 2. La del motor NO sobrevivió con su valor viejo (se rehízo o se borró).
    expect(findCell(tables, "mc1", 202, 2)?.planned_sessions_count ?? 0).not.toBe(99);

    // 3. Y el motor sí hizo su trabajo con el resto de la rejilla.
    expect(result.cells).toBeGreaterThan(10);
    expect(result.zoneOverridesPreserved).toBe(1);
  });

  it("SABOTAJE — sin la marca, esa misma celda desaparece (es el bug de origen)", async () => {
    const tables = makeTables();
    // Misma celda, mismo valor, ÚNICA diferencia: is_manual_override = false.
    // Z6 de natación no la reparte el motor en este plan → nadie la reescribe.
    tables.microcycle_zone_distribution = [engineCell("mc1", 106, 1, 4)];
    const supabase = makeFakeSupabase(tables);

    expect((await fillFotoGridCore(supabase, "P1", "overwrite")).ok).toBe(true);
    expect(findCell(tables, "mc1", 106, 1)).toBeUndefined();
  });

  it("la marcada tampoco la pisa el UPSERT (la coordenada sale del payload)", async () => {
    const tables = makeTables();
    // Z1 de carrera en mc1 SÍ es una coordenada que el motor reparte: si solo
    // se hubiera arreglado el DELETE, el upsert la sobrescribiría igual.
    tables.microcycle_zone_distribution = [coachCell("mc1", 301, 3, 7)];
    const supabase = makeFakeSupabase(tables);

    expect((await fillFotoGridCore(supabase, "P1", "overwrite")).ok).toBe(true);
    expect(findCell(tables, "mc1", 301, 3)!.planned_sessions_count).toBe(7);
  });

  it("dos regeneraciones seguidas siguen sin tocarla (idempotente)", async () => {
    const tables = makeTables();
    tables.microcycle_zone_distribution = [coachCell("mc3", 302, 3, 5)];
    const supabase = makeFakeSupabase(tables);

    expect((await fillFotoGridCore(supabase, "P1", "overwrite")).ok).toBe(true);
    expect((await fillFotoGridCore(supabase, "P1", "overwrite")).ok).toBe(true);
    expect(findCell(tables, "mc3", 302, 3)!.planned_sessions_count).toBe(5);
  });

  it("'Rellenar' (fill-empty) ni mira la marca: esas semanas no tienen rejilla", async () => {
    const tables = makeTables();
    tables.microcycle_zone_distribution = [coachCell("mc1", 102, 1, 4)];
    const supabase = makeFakeSupabase(tables);

    const result = await fillFotoGridCore(supabase, "P1", "fill-empty");

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // mc1 ya tenía rejilla → fill-empty la salta entera y la celda no se toca.
    expect(findCell(tables, "mc1", 102, 1)!.planned_sessions_count).toBe(4);
    expect(result.filledMicrocycles).toBe(MICRO_IDS.length - 1);
  });
});

describe("DEGRADACIÓN SUAVE — la migración 20260809120000 todavía sin aplicar", () => {
  const sinColumna: FakeError[] = [
    { code: "42703", message: 'column microcycle_zone_distribution.is_manual_override does not exist' },
    {
      code: "PGRST204",
      message:
        "Could not find the 'is_manual_override' column of 'microcycle_zone_distribution' in the schema cache",
    },
  ];

  it.each(sinColumna)("con %o el rellenado NO revienta: se comporta como antes", async (error) => {
    const tables = makeTables();
    tables.microcycle_zone_distribution = [engineCell("mc1", 106, 1, 4)];
    const supabase = makeFakeSupabase(tables, { overrideReadError: error });

    const result = await fillFotoGridCore(supabase, "P1", "overwrite");

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // Sin columna no hay nada que preservar (y el motor no finge que sí).
    expect(result.zoneOverridesPreserved).toBeUndefined();
    expect(result.cells).toBeGreaterThan(10);
    // Comportamiento previo a la migración: borrado incondicional.
    expect(findCell(tables, "mc1", 106, 1)).toBeUndefined();
  });

  it("un fallo REAL de BD aborta en vez de regenerar a ciegas (no borra nada)", async () => {
    const tables = makeTables();
    tables.microcycle_zone_distribution = [coachCell("mc1", 102, 1, 4)];
    const supabase = makeFakeSupabase(tables, {
      overrideReadError: { code: "57014", message: "statement timeout" },
    });

    const result = await fillFotoGridCore(supabase, "P1", "overwrite");

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("editadas a mano");
    expect(findCell(tables, "mc1", 102, 1)!.planned_sessions_count).toBe(4);
  });
});

describe("isMissingManualOverrideColumn", () => {
  it("reconoce la lectura (42703) y la escritura (PGRST204) sin la columna", () => {
    expect(isMissingManualOverrideColumn({ code: "42703", message: "whatever" })).toBe(true);
    expect(
      isMissingManualOverrideColumn({
        code: "PGRST204",
        message: "Could not find the 'is_manual_override' column of 'x' in the schema cache",
      }),
    ).toBe(true);
    expect(
      isMissingManualOverrideColumn({
        code: null,
        message: "Could not find the 'is_manual_override' column of 'x' in the schema cache",
      }),
    ).toBe(true);
  });

  it("no confunde un error genuino con la migración sin aplicar", () => {
    expect(isMissingManualOverrideColumn(null)).toBe(false);
    expect(isMissingManualOverrideColumn(undefined)).toBe(false);
    expect(isMissingManualOverrideColumn({ code: "57014", message: "statement timeout" })).toBe(false);
    // La TABLA ausente es otra cosa (42P01): quien reintenta "sin la columna"
    // no puede reintentar "sin la tabla".
    expect(
      isMissingManualOverrideColumn({ code: "42P01", message: "relation … does not exist" }),
    ).toBe(false);
  });
});
