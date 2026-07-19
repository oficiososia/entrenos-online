import { describe, it, expect } from "vitest";

import {
  planTemporalState,
  pickFirstMicrocycle,
  pickLastMicrocycle,
} from "./plan-temporal-state";

const PLAN = { start_date: "2026-02-02", end_date: "2026-04-12" };

describe("planTemporalState (Hallazgo #6 Review 2.0 — conciencia de estado del plan)", () => {
  it("hoy dentro del rango → 'active'", () => {
    expect(planTemporalState(PLAN, "2026-03-01")).toEqual({
      status: "active",
      startDate: "2026-02-02",
      endDate: "2026-04-12",
    });
  });

  it("borde hoy===start_date → 'active' (el primer día YA es semana activa)", () => {
    const r = planTemporalState(PLAN, "2026-02-02");
    expect(r.status).toBe("active");
    expect(r.daysUntilStart).toBeUndefined();
    expect(r.daysSinceEnd).toBeUndefined();
  });

  it("borde hoy===end_date → 'active' (el último día AÚN es semana activa)", () => {
    const r = planTemporalState(PLAN, "2026-04-12");
    expect(r.status).toBe("active");
    expect(r.daysUntilStart).toBeUndefined();
    expect(r.daysSinceEnd).toBeUndefined();
  });

  it("hoy antes de start_date → 'not_started' con daysUntilStart", () => {
    const r = planTemporalState(PLAN, "2026-01-28");
    expect(r.status).toBe("not_started");
    expect(r.daysUntilStart).toBe(5);
    expect(r.daysSinceEnd).toBeUndefined();
  });

  it("un día antes de start_date → daysUntilStart===1 (borde exacto)", () => {
    const r = planTemporalState(PLAN, "2026-02-01");
    expect(r.status).toBe("not_started");
    expect(r.daysUntilStart).toBe(1);
  });

  it("hoy después de end_date → 'finished' con daysSinceEnd", () => {
    const r = planTemporalState(PLAN, "2026-07-18");
    expect(r.status).toBe("finished");
    expect(r.daysSinceEnd).toBe(97);
    expect(r.daysUntilStart).toBeUndefined();
  });

  it("un día después de end_date → daysSinceEnd===1 (borde exacto, este es el caso del Hallazgo #6)", () => {
    const r = planTemporalState(PLAN, "2026-04-13");
    expect(r.status).toBe("finished");
    expect(r.daysSinceEnd).toBe(1);
  });

  it("siempre incluye startDate/endDate tal cual, en los 3 estados", () => {
    for (const today of ["2026-01-01", "2026-03-01", "2026-12-01"]) {
      const r = planTemporalState(PLAN, today);
      expect(r.startDate).toBe(PLAN.start_date);
      expect(r.endDate).toBe(PLAN.end_date);
    }
  });

  it("today por defecto usa la fecha real (no lanza, siempre devuelve un status válido)", () => {
    const r = planTemporalState(PLAN);
    expect(["not_started", "active", "finished"]).toContain(r.status);
  });
});

describe("pickFirstMicrocycle / pickLastMicrocycle", () => {
  const weeks = [
    { id: "b", week_start: "2026-02-09" },
    { id: "a", week_start: "2026-02-02" },
    { id: "d", week_start: "2026-02-23" },
    { id: "c", week_start: "2026-02-16" },
  ];

  it("pickFirstMicrocycle devuelve la de menor week_start, sin importar el orden de entrada", () => {
    expect(pickFirstMicrocycle(weeks)?.id).toBe("a");
  });

  it("pickLastMicrocycle devuelve la de mayor week_start, sin importar el orden de entrada", () => {
    expect(pickLastMicrocycle(weeks)?.id).toBe("d");
  });

  it("lista vacía → null en ambos", () => {
    expect(pickFirstMicrocycle([])).toBeNull();
    expect(pickLastMicrocycle([])).toBeNull();
  });

  it("un solo elemento → esa misma fila en ambos", () => {
    const single = [{ id: "solo", week_start: "2026-05-01" }];
    expect(pickFirstMicrocycle(single)?.id).toBe("solo");
    expect(pickLastMicrocycle(single)?.id).toBe("solo");
  });
});
