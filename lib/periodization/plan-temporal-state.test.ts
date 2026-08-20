import { describe, it, expect } from "vitest";

import {
  planTemporalState,
  pickFirstMicrocycle,
  pickLastMicrocycle,
  weekTemporalState,
  isWeekLived,
  isDateLived,
  offsetSemanas,
  estadoDeSemana,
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

/* -------------------------------------------------------------------------- */
/* Estado temporal de UNA SEMANA — la guarda del pasado                        */
/* -------------------------------------------------------------------------- */

/**
 * POR QUÉ EXISTE: el núcleo confundía dos preguntas distintas.
 * `workout_assignments.status` responde «¿lo hizo el atleta?»; `week_start`
 * responde «¿pasó la semana?». El atleta que desaparece dos semanas deja sus
 * sesiones en `planned`, así que cualquier borrado filtrado sólo por
 * `.eq("status","planned")` se llevaba por delante semanas ya vividas — justo
 * el histórico del que depende la progresión adaptativa. Estos tests fijan el
 * eje TIEMPO por separado del eje CONTENIDO.
 *
 * Semana de referencia: 2026-07-06 es lunes (verificado contra el calendario,
 * mismo criterio que duplicate-week.test.ts); su domingo es 2026-07-12.
 */
describe("weekTemporalState — ¿pasó la semana?", () => {
  const lunes = "2026-07-06";

  it("la semana entera por delante es 'futura'", () => {
    expect(weekTemporalState(lunes, "2026-07-05")).toBe("futura");
    expect(weekTemporalState(lunes, "2026-06-01")).toBe("futura");
  });

  it("el LUNES mismo ya es 'en_curso' (borde inclusive, como planTemporalState)", () => {
    expect(weekTemporalState(lunes, "2026-07-06")).toBe("en_curso");
  });

  it("el DOMINGO todavía es 'en_curso' — el último día aún es semana viva", () => {
    expect(weekTemporalState(lunes, "2026-07-12")).toBe("en_curso");
  });

  it("cualquier día de en medio es 'en_curso'", () => {
    expect(weekTemporalState(lunes, "2026-07-09")).toBe("en_curso");
  });

  it("el lunes SIGUIENTE ya la deja 'vivida'", () => {
    expect(weekTemporalState(lunes, "2026-07-13")).toBe("vivida");
  });

  it("es estable cruzando el fin de año", () => {
    // 2025-12-29 es lunes; su domingo es 2026-01-04.
    expect(weekTemporalState("2025-12-29", "2026-01-04")).toBe("en_curso");
    expect(weekTemporalState("2025-12-29", "2026-01-05")).toBe("vivida");
  });
});

describe("isWeekLived / isDateLived — el grano grueso y el fino", () => {
  it("isWeekLived sólo es cierto cuando la semana pasó ENTERA", () => {
    expect(isWeekLived("2026-07-06", "2026-07-12")).toBe(false); // domingo
    expect(isWeekLived("2026-07-06", "2026-07-13")).toBe(true);
  });

  it("isDateLived: HOY todavía es plan, ayer ya no", () => {
    // El entreno de hoy aún se puede mover; el de ayer es historia.
    expect(isDateLived("2026-07-09", "2026-07-09")).toBe(false);
    expect(isDateLived("2026-07-08", "2026-07-09")).toBe(true);
    expect(isDateLived("2026-07-10", "2026-07-09")).toBe(false);
  });

  it("dentro de una semana EN CURSO conviven días vividos y días de plan", () => {
    // Jueves de la semana del 6: lunes-miércoles son historia, jueves-domingo plan.
    const hoy = "2026-07-09";
    expect(isWeekLived("2026-07-06", hoy)).toBe(false);
    expect(isDateLived("2026-07-06", hoy)).toBe(true);
    expect(isDateLived("2026-07-12", hoy)).toBe(false);
  });
});

describe("offsetSemanas — la primitiva del eje de tiempo", () => {
  // 2026-07-09 es JUEVES; el lunes de su semana es 2026-07-06.
  const HOY = "2026-07-09";

  it("0 la semana en curso, negativo el pasado, positivo el futuro", () => {
    expect(offsetSemanas("2026-07-06", HOY)).toBe(0);
    expect(offsetSemanas("2026-06-29", HOY)).toBe(-1);
    expect(offsetSemanas("2026-07-13", HOY)).toBe(1);
    expect(offsetSemanas("2026-07-20", HOY)).toBe(2);
  });

  it("no depende de qué día de la semana sea hoy: cuenta SEMANAS, no días", () => {
    for (const dia of ["2026-07-06", "2026-07-08", "2026-07-12"]) {
      expect(offsetSemanas("2026-07-20", dia)).toBe(2);
    }
  });

  it("coincide por construcción con weekTemporalState (son el mismo eje)", () => {
    for (const semana of ["2026-06-22", "2026-06-29", "2026-07-06", "2026-07-13"]) {
      const off = offsetSemanas(semana, HOY);
      const tramo = weekTemporalState(semana, HOY);
      expect(tramo).toBe(off < 0 ? "vivida" : off === 0 ? "en_curso" : "futura");
    }
  });

  it("es estable cruzando el fin de año y el cambio de hora", () => {
    expect(offsetSemanas("2025-12-29", "2026-01-05")).toBe(-1);
    // Último domingo de octubre (fin del horario de verano en Europa).
    expect(offsetSemanas("2026-11-02", "2026-10-26")).toBe(1);
  });
});

describe("estadoDeSemana — las 6 casillas: 4 legales y 2 anomalías", () => {
  const HOY = "2026-07-09"; // jueves de la semana del 6
  const PASADA = "2026-06-29";
  const EN_CURSO = "2026-07-06";
  const FUTURA = "2026-07-20";

  it("futura + sin entrenos = SEMBRADA (el estado normal del futuro, no un fallo)", () => {
    const r = estadoDeSemana({ week_start: FUTURA, entrenos: 0 }, HOY);
    expect(r.estado).toBe("sembrada");
    expect(r.tramo).toBe("futura");
    expect(r.offset).toBe(2);
    expect(r.esAnomalia).toBe(false);
  });

  it("futura + con entrenos = MATERIALIZADA", () => {
    const r = estadoDeSemana({ week_start: FUTURA, entrenos: 9 }, HOY);
    expect(r.estado).toBe("materializada");
    expect(r.esAnomalia).toBe(false);
  });

  it("en curso + con entrenos = EN_CURSO", () => {
    const r = estadoDeSemana({ week_start: EN_CURSO, entrenos: 6 }, HOY);
    expect(r.estado).toBe("en_curso");
    expect(r.offset).toBe(0);
    expect(r.esAnomalia).toBe(false);
  });

  it("pasada + con entrenos = VIVIDA", () => {
    const r = estadoDeSemana({ week_start: PASADA, entrenos: 6 }, HOY);
    expect(r.estado).toBe("vivida");
    expect(r.offset).toBe(-1);
    expect(r.esAnomalia).toBe(false);
  });

  // ── LAS DOS ANOMALÍAS ────────────────────────────────────────────────────
  // Hoy son IMPOSIBLES (el motor escribe las 52 semanas el día 1). Con el
  // horizonte de materialización pasan a ser posibles, y por eso tienen nombre
  // ANTES de que ocurran.

  it("ANOMALÍA · en curso + SIN entrenos = HUECO_EN_CURSO (el atleta no tiene qué hacer hoy)", () => {
    const r = estadoDeSemana({ week_start: EN_CURSO, entrenos: 0 }, HOY);
    expect(r.estado).toBe("hueco_en_curso");
    expect(r.esAnomalia).toBe(true);
  });

  it("ANOMALÍA · pasada + SIN entrenos = HUECO_VIVIDO (la semana pasó y nadie le puso entrenos)", () => {
    const r = estadoDeSemana({ week_start: PASADA, entrenos: 0 }, HOY);
    expect(r.estado).toBe("hueco_vivido");
    expect(r.esAnomalia).toBe(true);
  });

  it("un recuento imposible (negativo, NaN) NO asciende la semana a materializada", () => {
    expect(estadoDeSemana({ week_start: FUTURA, entrenos: -3 }, HOY).estado).toBe("sembrada");
    expect(estadoDeSemana({ week_start: FUTURA, entrenos: Number.NaN }, HOY).estado).toBe("sembrada");
  });

  it("el estado cambia SOLO con el calendario: la misma semana, dos lunes seguidos", () => {
    const semana = { week_start: "2026-07-13", entrenos: 5 };
    // Es la prueba de por qué el estado se DERIVA y no se guarda: nadie escribe
    // nada entre estas tres líneas y aun así el estado cambia dos veces.
    expect(estadoDeSemana(semana, "2026-07-10").estado).toBe("materializada");
    expect(estadoDeSemana(semana, "2026-07-13").estado).toBe("en_curso");
    expect(estadoDeSemana(semana, "2026-07-20").estado).toBe("vivida");
  });
});
