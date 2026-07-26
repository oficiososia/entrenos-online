/**
 * resolve-target-event.test.ts
 *
 * Cubre `selectPlanTargetEvent`, el helper extraído del fix del bug de clase
 * `evs[0]` (createPeriodization cogía un evento arbitrario del atleta; un plan
 * OLÍMPICO podía sembrarse con la banda de distancia de un IRONMAN → pico sin
 * Z5). Orden de prioridad ejercitado aquí:
 *
 *   1. Evento ya enlazado por periodization_id (gana siempre, sin mirar fechas).
 *   2. Sin enlace: el evento cuya event_date cae dentro de [startDate, endDate].
 *   3. Con varios dentro de la ventana: el más cercano a endDate.
 *   4. Sin ninguno dentro de la ventana: el más cercano a endDate aunque quede fuera.
 *   5. Lista vacía → null.
 *   6. Eventos sin event_date no rompen la selección.
 */

import { describe, expect, it } from "vitest";

import {
  selectPlanTargetEvent,
  type GoalEventForTargetSelection,
} from "./resolve-target-event";

interface Ev extends GoalEventForTargetSelection {
  label: string;
}

function ev(
  label: string,
  event_date: string | null,
  opts: { periodization_id?: string | null; distance?: string | null } = {},
): Ev {
  return {
    label,
    event_date,
    periodization_id: opts.periodization_id ?? null,
    distance: opts.distance ?? "olympic",
  };
}

describe("selectPlanTargetEvent", () => {
  it("el evento ya enlazado por periodization_id gana, aunque otro caiga mejor en la ventana", () => {
    const linked = ev("linked-fuera-de-ventana", "2026-01-01", {
      periodization_id: "plan-1",
    });
    const betterByDate = ev("dentro-de-ventana-sin-enlace", "2026-06-15");
    const result = selectPlanTargetEvent(
      [betterByDate, linked],
      "plan-1",
      "2026-06-01",
      "2026-06-30",
    );
    expect(result).toBe(linked);
  });

  it("el evento enlazado gana incluso sin event_date", () => {
    const linkedNoDate = ev("linked-sin-fecha", null, {
      periodization_id: "plan-1",
    });
    const otherInside = ev("otro-dentro-de-ventana", "2026-06-15");
    const result = selectPlanTargetEvent(
      [otherInside, linkedNoDate],
      "plan-1",
      "2026-06-01",
      "2026-06-30",
    );
    expect(result).toBe(linkedNoDate);
  });

  it("sin enlace, elige el evento cuya event_date cae DENTRO de [startDate, endDate]", () => {
    const outside = ev("fuera-de-ventana", "2026-01-01");
    const inside = ev("dentro-de-ventana", "2026-06-15");
    const result = selectPlanTargetEvent(
      [outside, inside],
      "plan-1",
      "2026-06-01",
      "2026-06-30",
    );
    expect(result).toBe(inside);
  });

  it("con varios eventos dentro de la ventana, elige el más cercano a end_date", () => {
    const early = ev("dentro-lejos-de-end", "2026-06-05");
    const late = ev("dentro-cerca-de-end", "2026-06-28");
    const mid = ev("dentro-a-medio-camino", "2026-06-15");
    const result = selectPlanTargetEvent(
      [early, mid, late],
      "plan-1",
      "2026-06-01",
      "2026-06-30",
    );
    expect(result).toBe(late);
  });

  it("sin ninguno dentro de la ventana, elige el más cercano a end_date aunque quede fuera", () => {
    const veryFar = ev("muy-lejos-de-end", "2025-01-01");
    const closerButOutside = ev("mas-cerca-de-end-pero-fuera", "2026-07-10");
    const result = selectPlanTargetEvent(
      [veryFar, closerButOutside],
      "plan-1",
      "2026-06-01",
      "2026-06-30",
    );
    expect(result).toBe(closerButOutside);
  });

  it("devuelve null con una lista de eventos vacía", () => {
    const result = selectPlanTargetEvent(
      [],
      "plan-1",
      "2026-06-01",
      "2026-06-30",
    );
    expect(result).toBeNull();
  });

  it("eventos sin event_date no rompen la selección (se ignoran para el ranking por fecha)", () => {
    const noDate = ev("sin-fecha", null);
    const withDate = ev("con-fecha-dentro-de-ventana", "2026-06-15");
    const result = selectPlanTargetEvent(
      [noDate, withDate],
      "plan-1",
      "2026-06-01",
      "2026-06-30",
    );
    expect(result).toBe(withDate);
  });

  it("si NINGÚN evento tiene event_date, cae al primero de la lista (último recurso, sin romper)", () => {
    const first = ev("primero-sin-fecha", null);
    const second = ev("segundo-sin-fecha", null);
    const result = selectPlanTargetEvent(
      [first, second],
      "plan-1",
      "2026-06-01",
      "2026-06-30",
    );
    expect(result).toBe(first);
  });

  it("regresión del bug evs[0]: Ironman primero en el array no gana frente al Olímpico dentro de la ventana del plan", () => {
    // Reproduce el escenario real del bug: atleta con Ironman (lejano) y
    // Olímpico (el que se está planificando ahora). El array llega con el
    // Ironman primero — orden arbitrario de la consulta a athlete_goal_events.
    // Sin el fix, `evs[0]` habría devuelto el Ironman y el plan olímpico se
    // habría sembrado con banda "long" (pico sin Z5).
    const ironman = ev("ironman", "2026-09-20", { distance: "ironman" });
    const olympic = ev("olimpico", "2026-06-25", { distance: "olympic" });
    const result = selectPlanTargetEvent(
      [ironman, olympic],
      "plan-olimpico",
      "2026-06-01",
      "2026-06-30",
    );
    expect(result).toBe(olympic);
    expect(result?.distance).toBe("olympic");
  });

  it("boundary: event_date igual a start_date o end_date cuenta como DENTRO de la ventana", () => {
    const atStart = ev("en-start-date", "2026-06-01");
    const outsideButCloserInTime = ev("fuera-pero-cronologicamente-mas-cerca-de-end", "2026-07-01");
    const result = selectPlanTargetEvent(
      [outsideButCloserInTime, atStart],
      "plan-1",
      "2026-06-01",
      "2026-06-30",
    );
    // "Dentro de la ventana" siempre gana a "fuera", aunque fuera esté
    // cronológicamente más cerca de endDate.
    expect(result).toBe(atStart);

    const atEnd = ev("en-end-date", "2026-06-30");
    const result2 = selectPlanTargetEvent(
      [atEnd],
      "plan-1",
      "2026-06-01",
      "2026-06-30",
    );
    expect(result2).toBe(atEnd);
  });
});
