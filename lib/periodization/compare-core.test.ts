import { describe, it, expect } from "vitest";
import { buildCompareTable, classifyDeviation, type CompareAthleteInput } from "./compare-core";
import type { PeriodizationFoto } from "./fetch-foto-core";

/* -------------------------------------------------------------------------- */
/* Fixture helpers                                                            */
/* -------------------------------------------------------------------------- */

function makeWeek(
  overrides: Partial<PeriodizationFoto["weeks"][number]> = {},
): PeriodizationFoto["weeks"][number] {
  return {
    microcycle_id: "mc-1",
    week_number: 1,
    week_start: "2025-01-06",
    mesocycle_id: "m-1",
    mesocycle_label: "1",
    phase_code: "build",
    phase_label: "PREPARATORIO",
    microcycle_type: "CARGA",
    microcycle_type_is_derived: false,
    target_tss: 500,
    tss_real: null,
    eco_planned: null,
    planned_load_is_estimate: true,
    eco_real: null,
    notes: null,
    competition: null,
    test: null,
    plan_volume_by_discipline: {},
    zone_distribution: [],
    zone_targets: [],
    coach_metrics: {
      tsb_projected: null,
      tsb_status: null,
      ctl_projected: null,
      ramp_delta_ctl: null,
      ramp_cap_ctl: 0,
      ramp_exceeds_cap: false,
      long_run_hours: null,
      long_ride_hours: null,
      acwr: null,
      acwr_status: null,
      sessions_total: null,
    },
    ...overrides,
  };
}

function makeFoto(weeks: PeriodizationFoto["weeks"]): PeriodizationFoto {
  return {
    periodization: {
      id: "p-1",
      name: "Plan",
      start_date: "2025-01-06",
      end_date: "2025-06-01",
      methodology_name: null,
      recovery_cycle_weeks_override: null,
      athlete: {
        id: "a-1",
        first_name: "Ana",
        last_name: "Gomez",
        horas: { horas: 10, minimo: null, maximo: null, origen: "atleta", grupo: null },
        recovery_cycle_weeks: null,
        current_ctl: 60,
      },
    },
    weeks,
    disciplines: [
      { id: 1, code: "natacion", name: "Natación", order_index: 1 },
      { id: 2, code: "ciclismo", name: "Ciclismo", order_index: 2 },
      { id: 3, code: "carrera", name: "Carrera", order_index: 3 },
    ],
    zones: [
      { id: 1, code: "Z1", order_index: 1 },
      { id: 2, code: "Z2", order_index: 2 },
    ],
  };
}

/* -------------------------------------------------------------------------- */
/* Tests                                                                       */
/* -------------------------------------------------------------------------- */

describe("buildCompareTable", () => {
  it("returns one row per athlete with basic passthrough fields", () => {
    const inputs: CompareAthleteInput[] = [
      {
        periodization_id: "p-1",
        athlete_id: "a-1",
        athlete_name: "Ana Gómez",
        limiter: "run",
        target_ctl: 100,
        foto: makeFoto([makeWeek()]),
      },
    ];
    const result = buildCompareTable(inputs);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]!.athlete_name).toBe("Ana Gómez");
    expect(result.rows[0]!.limiter).toBe("run");
    expect(result.rows[0]!.target_ctl).toBe(100);
  });

  it("averages Z2 target_pct only over PREPARATORIO (build) weeks", () => {
    const buildWeek = makeWeek({
      phase_label: "PREPARATORIO",
      zone_targets: [{ zone_code: "Z2", target_pct: 40, is_manual_override: false }],
    });
    const peakWeek = makeWeek({
      microcycle_id: "mc-2",
      phase_label: "ESPECÍFICO",
      zone_targets: [{ zone_code: "Z2", target_pct: 20, is_manual_override: false }],
    });
    const inputs: CompareAthleteInput[] = [
      {
        periodization_id: "p-1",
        athlete_id: "a-1",
        athlete_name: "Ana",
        limiter: null,
        target_ctl: null,
        foto: makeFoto([buildWeek, peakWeek]),
      },
    ];
    const result = buildCompareTable(inputs);
    // Only the build week (40%) should count, not the peak week (20%).
    expect(result.rows[0]!.emphasis_z2_build_pct).toBe(40);
  });

  it("returns null emphasis_z2_build_pct when there are no build-phase weeks", () => {
    const peakOnly = makeWeek({ phase_label: "ESPECÍFICO", zone_targets: [] });
    const inputs: CompareAthleteInput[] = [
      {
        periodization_id: "p-1",
        athlete_id: "a-1",
        athlete_name: "Ana",
        limiter: null,
        target_ctl: null,
        foto: makeFoto([peakOnly]),
      },
    ];
    const result = buildCompareTable(inputs);
    expect(result.rows[0]!.emphasis_z2_build_pct).toBeNull();
  });

  it("averages discipline hours per week from plan_volume_by_discipline", () => {
    const week1 = makeWeek({
      plan_volume_by_discipline: {
        carrera: { planned_distance_m: null, planned_duration_s: 14400, planned_sessions_count: 4, notes: null, is_manual_override: false },
      },
    });
    const week2 = makeWeek({
      microcycle_id: "mc-2",
      plan_volume_by_discipline: {
        carrera: { planned_distance_m: null, planned_duration_s: 10800, planned_sessions_count: 3, notes: null, is_manual_override: false },
      },
    });
    const inputs: CompareAthleteInput[] = [
      {
        periodization_id: "p-1",
        athlete_id: "a-1",
        athlete_name: "Ana",
        limiter: null,
        target_ctl: null,
        foto: makeFoto([week1, week2]),
      },
    ];
    const result = buildCompareTable(inputs);
    // (4h + 3h) / 2 = 3.5h
    expect(result.rows[0]!.horas_run_avg).toBe(3.5);
  });

  it("usa el respaldo computado cuando plan_volume_by_discipline está vacío (como la Foto)", () => {
    const week1 = makeWeek({
      plan_volume_computed_by_discipline: { ciclismo: { duration_s: 7200, sessions_count: 2 } },
    });
    const week2 = makeWeek({
      microcycle_id: "mc-2",
      plan_volume_by_discipline: {
        ciclismo: { planned_distance_m: null, planned_duration_s: 18000, planned_sessions_count: 3, notes: null, is_manual_override: true },
      },
      plan_volume_computed_by_discipline: { ciclismo: { duration_s: 3600, sessions_count: 1 } },
    });
    const result = buildCompareTable([
      { periodization_id: "p-1", athlete_id: "a-1", athlete_name: "Ana", limiter: null, target_ctl: null, foto: makeFoto([week1, week2]) },
    ]);
    // semana 1: respaldo 2 h; semana 2: manda el propio 5 h (no el computado) -> 3.5 h
    expect(result.rows[0]!.horas_bike_avg).toBe(3.5);
  });

  it("averages ramp_delta_ctl across weeks, ignoring null (first week)", () => {
    const week1 = makeWeek({
      coach_metrics: {
        ...makeWeek().coach_metrics,
        ramp_delta_ctl: null,
      },
    });
    const week2 = makeWeek({
      microcycle_id: "mc-2",
      coach_metrics: { ...makeWeek().coach_metrics, ramp_delta_ctl: 3 },
    });
    const week3 = makeWeek({
      microcycle_id: "mc-3",
      coach_metrics: { ...makeWeek().coach_metrics, ramp_delta_ctl: 5 },
    });
    const inputs: CompareAthleteInput[] = [
      {
        periodization_id: "p-1",
        athlete_id: "a-1",
        athlete_name: "Ana",
        limiter: null,
        target_ctl: null,
        foto: makeFoto([week1, week2, week3]),
      },
    ];
    const result = buildCompareTable(inputs);
    expect(result.rows[0]!.ramp_rate_avg).toBe(4);
  });

  it("computes group_averages across multiple athletes", () => {
    const inputA: CompareAthleteInput = {
      periodization_id: "p-1",
      athlete_id: "a-1",
      athlete_name: "Ana",
      limiter: null,
      target_ctl: 100,
      foto: makeFoto([makeWeek()]),
    };
    const inputB: CompareAthleteInput = {
      periodization_id: "p-2",
      athlete_id: "a-2",
      athlete_name: "Beto",
      limiter: null,
      target_ctl: 80,
      foto: makeFoto([makeWeek()]),
    };
    const result = buildCompareTable([inputA, inputB]);
    expect(result.group_averages.target_ctl).toBe(90);
  });

  it("returns empty rows and null group_averages for an empty input", () => {
    const result = buildCompareTable([]);
    expect(result.rows).toEqual([]);
    expect(result.group_averages.target_ctl).toBeNull();
  });
});

describe("classifyDeviation", () => {
  it("returns null when value or groupAverage is null/zero", () => {
    expect(classifyDeviation(null, 50)).toBeNull();
    expect(classifyDeviation(50, null)).toBeNull();
    expect(classifyDeviation(50, 0)).toBeNull();
  });

  it("classifies low deviation (<15%)", () => {
    expect(classifyDeviation(52, 50)).toBe("low");
  });

  it("classifies mid deviation (15-35%)", () => {
    expect(classifyDeviation(60, 50)).toBe("mid");
  });

  it("classifies high deviation (>35%)", () => {
    expect(classifyDeviation(80, 50)).toBe("high");
  });
});
