/**
 * reseed-zone-targets.test.ts — la re-siembra NO se lleva por delante el
 * reparto que el entrenador escribió a mano.
 *
 * CONTEXTO (docs/specs/intencion-mesociclo/fase3-reparto-por-bloque.md §6.1
 * punto 2): el DELETE de `reseedPlanZoneTargets` era TOTAL — no filtraba por
 * `is_manual_override`, y el propio módulo lo documentaba como limitación
 * asumida. Era tolerable mientras nadie había editado nada; con el reparto por
 * bloque, cualquier re-siembra le borra el trabajo al entrenador.
 *
 * Lo que se prueba aquí es exactamente eso: que sus filas vuelven, con sus
 * números, su marca y su fecha; que la re-siembra sí rehace todo lo demás; y
 * que se leen ANTES de borrar nada (si el orden se invierte, no hay nada que
 * restaurar y el bug vuelve en silencio).
 *
 * `seedMicrocycleZoneTargets` va mockeado: es una función COMPARTIDA con
 * createPeriodization y con el harness de eval, y lo que se verifica aquí es el
 * contrato de la re-siembra alrededor de ella, no su cálculo de %.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

/** Filas que la siembra (mockeada) escribe: el % que pone la máquina. */
const SEEDED_ROWS = [
  { microcycle_id: "mc-1", zone_code: "Z1", target_pct: 10, is_manual_override: false },
  { microcycle_id: "mc-1", zone_code: "Z2", target_pct: 70, is_manual_override: false },
  { microcycle_id: "mc-1", zone_code: "Z4", target_pct: 20, is_manual_override: false },
  { microcycle_id: "mc-2", zone_code: "Z1", target_pct: 10, is_manual_override: false },
  { microcycle_id: "mc-2", zone_code: "Z2", target_pct: 70, is_manual_override: false },
  { microcycle_id: "mc-2", zone_code: "Z4", target_pct: 20, is_manual_override: false },
];

const seedMock = vi.fn(async () => {
  for (const r of SEEDED_ROWS) upsertZoneRow({ ...r, updated_at: "2026-01-01T00:00:00.000Z" });
  return { inserted: SEEDED_ROWS.length, error: null as string | null };
});

vi.mock("@/lib/methodologies/seed-zone-targets", () => ({
  seedMicrocycleZoneTargets: (...args: unknown[]) => seedMock(...(args as [])),
}));

import { reseedPlanZoneTargets } from "@/lib/periodization/reseed-zone-targets";

// ---------------------------------------------------------------------------
// Tabla `microcycle_zone_targets` en memoria + supabase de mentira
// ---------------------------------------------------------------------------

interface ZoneRow {
  microcycle_id: string;
  zone_code: string;
  target_pct: number;
  is_manual_override: boolean;
  updated_at: string;
}

/** El estado real de la tabla, con su PK (microcycle_id, zone_code). */
let zoneTable: ZoneRow[] = [];
/** Traza de operaciones sobre la tabla, en ORDEN — el orden es parte del contrato. */
let trace: string[] = [];

function upsertZoneRow(row: ZoneRow) {
  const i = zoneTable.findIndex(
    (r) => r.microcycle_id === row.microcycle_id && r.zone_code === row.zone_code,
  );
  if (i >= 0) zoneTable[i] = row;
  else zoneTable.push(row);
}

/**
 * Constructor encadenable mínimo: acumula filtros y resuelve al await. Solo
 * modela lo que este módulo usa (select/eq/in/limit/maybeSingle/delete/upsert).
 */
function makeSupabase() {
  function builder(table: string) {
    const filters: Array<[string, unknown]> = [];
    let op: "select" | "delete" | "upsert" = "select";
    let payload: ZoneRow[] = [];

    const has = (col: string, val: unknown) =>
      filters.some(([c, v]) => c === col && v === val);
    const idsIn = (col: string): string[] | null => {
      const f = filters.find(([c]) => c === col);
      return f && Array.isArray(f[1]) ? (f[1] as string[]) : null;
    };

    function exec(): Promise<{ data: unknown; error: null }> {
      if (table === "periodizations") {
        return Promise.resolve({
          data: {
            id: "plan-1",
            athlete_id: "ath-1",
            methodology_id: "meth-1",
            start_date: "2026-03-01",
            end_date: "2026-05-31",
          },
          error: null,
        });
      }
      if (table === "mesocycles") {
        return Promise.resolve({
          data: [
            { id: "ms-1", phase_id: 1, order_index: 0, coach_block_mode: null, coach_limiter_discipline: null },
          ],
          error: null,
        });
      }
      if (table === "microcycles") {
        return Promise.resolve({
          data: [
            { id: "mc-1", mesocycle_id: "ms-1" },
            { id: "mc-2", mesocycle_id: "ms-1" },
          ],
          error: null,
        });
      }
      if (table === "training_phases") {
        return Promise.resolve({ data: [{ id: 1, code: "base" }], error: null });
      }
      if (table === "methodology_zone_templates") {
        return Promise.resolve({ data: [{ phase_code: "base" }], error: null });
      }
      if (table === "microcycle_zone_targets") {
        const ids = idsIn("microcycle_id");
        const inScope = (r: ZoneRow) => (ids ? ids.includes(r.microcycle_id) : true);

        if (op === "delete") {
          trace.push(`delete:${zoneTable.filter(inScope).length}`);
          zoneTable = zoneTable.filter((r) => !inScope(r));
          return Promise.resolve({ data: null, error: null });
        }
        if (op === "upsert") {
          trace.push(`upsert:${payload.length}`);
          for (const r of payload) upsertZoneRow(r);
          return Promise.resolve({ data: null, error: null });
        }
        const onlyManual = has("is_manual_override", true);
        const rows = zoneTable.filter((r) => inScope(r) && (!onlyManual || r.is_manual_override));
        trace.push(`select:${rows.length}${onlyManual ? ":manual" : ""}`);
        return Promise.resolve({ data: rows.map((r) => ({ ...r })), error: null });
      }
      // athletes / athlete_discipline_levels / disciplines / athlete_levels /
      // athlete_goal_events: sin datos → limitador "none", gap 0, banda "all".
      return Promise.resolve({ data: [], error: null });
    }

    const api = {
      select: () => api,
      eq: (col: string, val: unknown) => {
        filters.push([col, val]);
        return api;
      },
      in: (col: string, val: unknown) => {
        filters.push([col, val]);
        return api;
      },
      not: () => api,
      limit: () => exec(),
      maybeSingle: () => exec(),
      single: () => exec(),
      delete: () => {
        op = "delete";
        return api;
      },
      upsert: (rows: ZoneRow[]) => {
        op = "upsert";
        payload = rows;
        return exec();
      },
      then(
        onFulfilled?: (v: { data: unknown; error: unknown }) => unknown,
        onRejected?: (e: unknown) => unknown,
      ) {
        return exec().then(onFulfilled, onRejected);
      },
    };
    return api;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { from: (t: string) => builder(t) } as any;
}

/** Reparto que el ENTRENADOR escribió a mano en dos coordenadas del plan. */
const COACH_ROWS: ZoneRow[] = [
  {
    microcycle_id: "mc-1",
    zone_code: "Z2",
    target_pct: 55,
    is_manual_override: true,
    updated_at: "2026-02-14T09:30:00.000Z",
  },
  {
    microcycle_id: "mc-2",
    zone_code: "Z4",
    target_pct: 45,
    is_manual_override: true,
    updated_at: "2026-02-14T09:31:00.000Z",
  },
];

beforeEach(() => {
  seedMock.mockClear();
  trace = [];
  zoneTable = [
    // Lo que puso la máquina en la creación del plan (banda equivocada).
    { microcycle_id: "mc-1", zone_code: "Z1", target_pct: 5, is_manual_override: false, updated_at: "2026-01-01T00:00:00.000Z" },
    { microcycle_id: "mc-1", zone_code: "Z4", target_pct: 40, is_manual_override: false, updated_at: "2026-01-01T00:00:00.000Z" },
    { microcycle_id: "mc-2", zone_code: "Z1", target_pct: 5, is_manual_override: false, updated_at: "2026-01-01T00:00:00.000Z" },
    { microcycle_id: "mc-2", zone_code: "Z2", target_pct: 55, is_manual_override: false, updated_at: "2026-01-01T00:00:00.000Z" },
    ...COACH_ROWS.map((r) => ({ ...r })),
  ];
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("reseedPlanZoneTargets — el trabajo del entrenador sobrevive a la re-siembra", () => {
  it("devuelve sus filas con el MISMO % , la marca puesta y su fecha original", async () => {
    const res = await reseedPlanZoneTargets(makeSupabase(), "plan-1");

    expect(res.ok).toBe(true);
    expect(res.overridesPreserved).toBe(2);

    for (const coach of COACH_ROWS) {
      const after = zoneTable.find(
        (r) => r.microcycle_id === coach.microcycle_id && r.zone_code === coach.zone_code,
      );
      expect(after).toEqual(coach);
    }
  });

  it("gana el entrenador donde chocan: su % pisa al de la plantilla, no al revés", async () => {
    // La siembra escribe Z2=70 en mc-1; él tenía escrito 55 a mano.
    await reseedPlanZoneTargets(makeSupabase(), "plan-1");
    const z2 = zoneTable.find((r) => r.microcycle_id === "mc-1" && r.zone_code === "Z2");
    expect(z2?.target_pct).toBe(55);
    expect(z2?.is_manual_override).toBe(true);
  });

  it("todo lo que NO marcó él sí se rehace desde la plantilla", async () => {
    await reseedPlanZoneTargets(makeSupabase(), "plan-1");
    // Z1 de mc-1 valía 5 (siembra vieja) y pasa a 10 (siembra nueva).
    const z1 = zoneTable.find((r) => r.microcycle_id === "mc-1" && r.zone_code === "Z1");
    expect(z1?.target_pct).toBe(10);
    expect(z1?.is_manual_override).toBe(false);
    // Y no queda ninguna fila huérfana de la siembra vieja.
    expect(zoneTable).toHaveLength(SEEDED_ROWS.length);
  });

  it("lee los overrides ANTES de borrar: si no, no habría nada que restaurar", async () => {
    await reseedPlanZoneTargets(makeSupabase(), "plan-1");
    const readIdx = trace.findIndex((t) => t.endsWith(":manual"));
    const delIdx = trace.findIndex((t) => t.startsWith("delete"));
    const upIdx = trace.findIndex((t) => t.startsWith("upsert"));
    expect(readIdx).toBeGreaterThanOrEqual(0);
    expect(readIdx).toBeLessThan(delIdx);
    expect(delIdx).toBeLessThan(upIdx);
  });

  it("es idempotente: correrla dos veces deja exactamente la misma tabla", async () => {
    await reseedPlanZoneTargets(makeSupabase(), "plan-1");
    const first = [...zoneTable].sort((a, b) => `${a.microcycle_id}${a.zone_code}`.localeCompare(`${b.microcycle_id}${b.zone_code}`));

    const res2 = await reseedPlanZoneTargets(makeSupabase(), "plan-1");
    const second = [...zoneTable].sort((a, b) => `${a.microcycle_id}${a.zone_code}`.localeCompare(`${b.microcycle_id}${b.zone_code}`));

    expect(res2.overridesPreserved).toBe(2);
    expect(second).toEqual(first);
  });

  it("sin overrides no toca nada extra: no hay upsert de restauración", async () => {
    zoneTable = zoneTable.filter((r) => !r.is_manual_override);
    const res = await reseedPlanZoneTargets(makeSupabase(), "plan-1");
    expect(res.ok).toBe(true);
    expect(res.overridesPreserved).toBe(0);
    expect(trace.some((t) => t.startsWith("upsert"))).toBe(false);
  });

  it("si la siembra falla, los overrides se devuelven IGUAL antes de reportar el fallo", async () => {
    seedMock.mockImplementationOnce(async () => ({ inserted: 0, error: "insert: boom" }));

    const res = await reseedPlanZoneTargets(makeSupabase(), "plan-1");

    expect(res.ok).toBe(false);
    expect(res.error).toContain("boom");
    expect(res.overridesPreserved).toBe(2);
    for (const coach of COACH_ROWS) {
      expect(
        zoneTable.find(
          (r) => r.microcycle_id === coach.microcycle_id && r.zone_code === coach.zone_code,
        ),
      ).toEqual(coach);
    }
  });
});
