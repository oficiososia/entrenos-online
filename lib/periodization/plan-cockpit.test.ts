import { describe, expect, it } from "vitest";

import {
  computeHoursKpi,
  computeLoadKpi,
  computePlanCockpit,
  resolveCockpitEvent,
  resolveCockpitWeek,
  weekLoad,
  weekPlannedSeconds,
  weeksUntil,
  type CockpitWeekInput,
} from "./plan-cockpit";

/**
 * Los KPIs de la cabina de mando sustituyen a cuatro cifras de vanidad, así que
 * lo que se prueba aquí es sobre todo que NO mientan: que la precedencia de
 * horas sea la misma que pinta la foto, que el Δ de carga se calle cuando las
 * dos semanas no están en la misma moneda, y que una semana futura no se
 * disfrace de "esta semana".
 */

function week(over: Partial<CockpitWeekInput> = {}): CockpitWeekInput {
  return {
    microcycle_id: "mc-1",
    week_number: 1,
    week_start: "2026-03-02",
    mesocycle_id: "meso-1",
    eco_planned: null,
    target_tss: null,
    plan_volume_by_discipline: {},
    ...over,
  };
}

const DISCS = ["natacion", "ciclismo", "carrera"] as const;

/* -------------------------------------------------------------------------- */
/* Horas planificadas                                                         */
/* -------------------------------------------------------------------------- */

describe("weekPlannedSeconds", () => {
  it("suma las disciplinas usando el valor GUARDADO cuando existe", () => {
    const w = week({
      plan_volume_by_discipline: {
        natacion: { planned_duration_s: 3600 },
        ciclismo: { planned_duration_s: 7200 },
        carrera: { planned_duration_s: 1800 },
      },
    });
    expect(weekPlannedSeconds(w, DISCS)).toEqual({ seconds: 12600, hasData: true });
  });

  it("cae al fallback COMPUTADO sólo en las celdas sin dato propio", () => {
    // Misma precedencia que PlanVolumeCell en la foto: guardado ?? computado.
    const w = week({
      plan_volume_by_discipline: { natacion: { planned_duration_s: 3600 } },
      plan_volume_computed_by_discipline: {
        natacion: { duration_s: 9999 },
        ciclismo: { duration_s: 7200 },
      },
    });
    expect(weekPlannedSeconds(w, DISCS).seconds).toBe(10800);
  });

  it("marca hasData=false cuando ninguna disciplina tiene horas", () => {
    expect(weekPlannedSeconds(week(), DISCS)).toEqual({ seconds: 0, hasData: false });
  });

  it("ignora disciplinas fuera del set canónico de la foto", () => {
    const w = week({
      plan_volume_by_discipline: {
        natacion: { planned_duration_s: 3600 },
        gimnasio: { planned_duration_s: 3600 },
      },
    });
    expect(weekPlannedSeconds(w, DISCS).seconds).toBe(3600);
  });
});

describe("computeHoursKpi", () => {
  it("está en verde dentro de ±10%", () => {
    // 9,5 h contra 10 h objetivo = −5%.
    const kpi = computeHoursKpi(9.5 * 3600, 10, "athlete");
    expect(kpi.status).toBe("ok");
    expect(kpi.deviationPct).toBe(-5);
  });

  it("se va a ámbar fuera de la tolerancia", () => {
    expect(computeHoursKpi(13 * 3600, 10, "mesocycle").status).toBe("off");
    expect(computeHoursKpi(8 * 3600, 10, "mesocycle").status).toBe("off");
  });

  it("el borde exacto del ±10% sigue siendo verde", () => {
    expect(computeHoursKpi(11 * 3600, 10, "athlete").status).toBe("ok");
    expect(computeHoursKpi(9 * 3600, 10, "athlete").status).toBe("ok");
  });

  it("sin objetivo (o con objetivo 0) no inventa desviación", () => {
    expect(computeHoursKpi(10 * 3600, null, null)).toMatchObject({
      status: "unknown",
      deviationPct: null,
    });
    expect(computeHoursKpi(10 * 3600, 0, "athlete").status).toBe("unknown");
  });

  it("sin horas planificadas tampoco", () => {
    expect(computeHoursKpi(null, 10, "athlete")).toMatchObject({
      status: "unknown",
      deviationPct: null,
    });
  });
});

/* -------------------------------------------------------------------------- */
/* Carga                                                                      */
/* -------------------------------------------------------------------------- */

describe("weekLoad", () => {
  it("prefiere ECO sobre TSS (la moneda de la foto)", () => {
    expect(weekLoad(week({ eco_planned: 420, target_tss: 500 }))).toEqual({
      value: 420,
      unit: "ECO",
    });
  });

  it("cae a TSS cuando no hay ECO", () => {
    expect(weekLoad(week({ target_tss: 500 }))).toEqual({ value: 500, unit: "TSS" });
  });

  it("devuelve null sin ninguna de las dos", () => {
    expect(weekLoad(week())).toBeNull();
  });
});

describe("computeLoadKpi", () => {
  it("calcula el Δ% contra la semana anterior", () => {
    const kpi = computeLoadKpi(week({ eco_planned: 440 }), week({ eco_planned: 400 }));
    expect(kpi).toMatchObject({ value: 440, unit: "ECO", prevValue: 400, deltaPct: 10 });
  });

  it("se calla el Δ cuando las monedas no coinciden (ECO vs TSS)", () => {
    const kpi = computeLoadKpi(week({ eco_planned: 440 }), week({ target_tss: 400 }));
    expect(kpi.deltaPct).toBeNull();
    expect(kpi.prevValue).toBeNull();
    expect(kpi.value).toBe(440);
  });

  it("sin semana anterior no hay Δ (primera semana del plan)", () => {
    expect(computeLoadKpi(week({ eco_planned: 440 }), null).deltaPct).toBeNull();
  });

  it("no divide por cero", () => {
    expect(computeLoadKpi(week({ eco_planned: 440 }), week({ eco_planned: 0 })).deltaPct).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* Semana de referencia                                                       */
/* -------------------------------------------------------------------------- */

describe("resolveCockpitWeek", () => {
  const weeks = [
    week({ microcycle_id: "a", week_number: 1, week_start: "2026-03-02" }),
    week({ microcycle_id: "b", week_number: 2, week_start: "2026-03-09" }),
    week({ microcycle_id: "c", week_number: 3, week_start: "2026-03-16" }),
  ];

  it("encuentra la semana que contiene a hoy (incluido el domingo)", () => {
    expect(resolveCockpitWeek(weeks, "2026-03-09")).toMatchObject({ index: 1, kind: "current" });
    expect(resolveCockpitWeek(weeks, "2026-03-15")).toMatchObject({ index: 1, kind: "current" });
  });

  it("con el plan aún sin empezar señala la PRIMERA semana y lo marca", () => {
    expect(resolveCockpitWeek(weeks, "2026-02-20")).toMatchObject({ index: 0, kind: "next" });
  });

  it("con el plan terminado señala la ÚLTIMA y lo marca", () => {
    expect(resolveCockpitWeek(weeks, "2026-05-01")).toMatchObject({ index: 2, kind: "last" });
  });

  it("no asume que el array venga ordenado", () => {
    const shuffled = [weeks[2]!, weeks[0]!, weeks[1]!];
    expect(resolveCockpitWeek(shuffled, "2026-03-09")).toMatchObject({
      microcycleId: "b",
      kind: "current",
    });
  });

  it("null sin semanas", () => {
    expect(resolveCockpitWeek([], "2026-03-09")).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* Evento                                                                     */
/* -------------------------------------------------------------------------- */

describe("weeksUntil", () => {
  it("redondea al alza", () => {
    expect(weeksUntil("2026-03-02", "2026-03-02")).toBe(0);
    expect(weeksUntil("2026-03-02", "2026-03-03")).toBe(1);
    expect(weeksUntil("2026-03-02", "2026-03-09")).toBe(1);
    expect(weeksUntil("2026-03-02", "2026-03-10")).toBe(2);
  });

  it("es negativo si el evento ya pasó", () => {
    expect(weeksUntil("2026-03-10", "2026-03-02")).toBe(-2);
  });
});

describe("resolveCockpitEvent", () => {
  const eventoA = { name: "Ironman Vitoria", event_date: "2026-07-12", priority: "A" };
  const eventoB = { name: "Media de Madrid", event_date: "2026-04-05", priority: "B" };

  it("el evento VINCULADO manda, aunque no sea prioridad A", () => {
    const kpi = resolveCockpitEvent(eventoB, [eventoA, eventoB], "2026-03-02");
    expect(kpi).toMatchObject({ name: "Media de Madrid", priority: "B", isLinked: true });
  });

  it("sin vinculado coge el próximo A del atleta", () => {
    const kpi = resolveCockpitEvent(null, [eventoA, eventoB], "2026-03-02");
    expect(kpi).toMatchObject({ name: "Ironman Vitoria", isLinked: false, weeks: 19 });
  });

  it("ignora los A ya pasados", () => {
    const pasado = { name: "Viejo", event_date: "2026-01-01", priority: "A" };
    expect(resolveCockpitEvent(null, [pasado], "2026-03-02")).toBeNull();
  });

  it("marca isPast en un evento vinculado que ya se corrió", () => {
    const kpi = resolveCockpitEvent(eventoB, [], "2026-05-01");
    expect(kpi).toMatchObject({ isPast: true });
    expect(kpi!.weeks).toBeLessThan(0);
  });

  it("null si no hay nada que enseñar", () => {
    expect(resolveCockpitEvent(null, [], "2026-03-02")).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* Orquestador                                                                */
/* -------------------------------------------------------------------------- */

describe("computePlanCockpit", () => {
  const weeks: CockpitWeekInput[] = [
    week({
      microcycle_id: "a",
      week_number: 1,
      week_start: "2026-03-02",
      mesocycle_id: "meso-1",
      eco_planned: 400,
      plan_volume_by_discipline: { ciclismo: { planned_duration_s: 10 * 3600 } },
    }),
    week({
      microcycle_id: "b",
      week_number: 2,
      week_start: "2026-03-09",
      mesocycle_id: "meso-1",
      eco_planned: 440,
      plan_volume_by_discipline: {
        natacion: { planned_duration_s: 3 * 3600 },
        ciclismo: { planned_duration_s: 7 * 3600 },
      },
    }),
  ];

  it("resuelve semana, horas, carga y evento de una pasada", () => {
    const out = computePlanCockpit({
      weeks,
      disciplineCodes: DISCS,
      today: "2026-03-11",
      athleteHours: { horas: 10, origen: "atleta", grupo: null },
      mesocycleWeeklyHours: {},
      linkedEvent: { name: "Ironman", event_date: "2026-07-12", priority: "A" },
      goalEvents: [],
    });
    expect(out.week).toMatchObject({ weekNumber: 2, kind: "current" });
    expect(out.hours).toMatchObject({ seconds: 10 * 3600, targetHours: 10, status: "ok" });
    expect(out.load).toMatchObject({ value: 440, prevValue: 400, deltaPct: 10 });
    expect(out.event).toMatchObject({ name: "Ironman", isLinked: true });
  });

  it("el objetivo del MESOCICLO manda sobre el del atleta", () => {
    const out = computePlanCockpit({
      weeks,
      disciplineCodes: DISCS,
      today: "2026-03-11",
      athleteHours: { horas: 10, origen: "atleta", grupo: null },
      mesocycleWeeklyHours: { "meso-1": 14 },
      linkedEvent: null,
      goalEvents: [],
    });
    expect(out.hours.targetSource).toBe("mesocycle");
    expect(out.hours.targetHours).toBe(14);
    // 10 h contra 14 h objetivo: fuera de banda, y eso es justo lo que hay que ver.
    expect(out.hours.status).toBe("off");
  });

  it("sin horas del bloque, manda lo del atleta resuelto — y si viene del GRUPO, lo dice", () => {
    const out = computePlanCockpit({
      weeks,
      disciplineCodes: DISCS,
      today: "2026-03-11",
      athleteHours: { horas: 12, origen: "grupo", grupo: { id: "g1", nombre: "Élite", color: "azul" } },
      mesocycleWeeklyHours: {},
      linkedEvent: null,
      goalEvents: [],
    });
    expect(out.hours.targetHours).toBe(12);
    expect(out.hours.targetSource).toBe("group");
  });

  it("un plan sin foto no rompe nada: todo a null, evento aparte", () => {
    const out = computePlanCockpit({
      weeks: [],
      disciplineCodes: DISCS,
      today: "2026-03-11",
      athleteHours: { horas: 10, origen: "atleta", grupo: null },
      mesocycleWeeklyHours: {},
      linkedEvent: { name: "Ironman", event_date: "2026-07-12", priority: "A" },
      goalEvents: [],
    });
    expect(out.week).toBeNull();
    expect(out.hours.status).toBe("unknown");
    expect(out.load.value).toBeNull();
    expect(out.event).toMatchObject({ name: "Ironman" });
  });
});
