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
 *   4. Sin ninguno dentro de la ventana: el más cercano a endDate, pero solo entre
 *      los que caen DESPUÉS del plan; los anteriores a startDate se ignoran
 *      (20-oct-2026, carreras pasadas importadas de TrainingPeaks).
 *   5. Lista vacía → null.
 *   6. Eventos sin event_date no rompen la selección.
 */

import { describe, expect, it } from "vitest";

import {
  describeTargetEventAmbiguity,
  selectPlanTargetEvent,
  type GoalEventForTargetSelection,
} from "./resolve-target-event";

interface Ev extends GoalEventForTargetSelection {
  label: string;
}

function ev(
  label: string,
  event_date: string | null,
  opts: { periodization_id?: string | null; distance?: string | null; created_at?: string | null } = {},
): Ev {
  return {
    label,
    event_date,
    periodization_id: opts.periodization_id ?? null,
    distance: opts.distance ?? "olympic",
    created_at: opts.created_at ?? null,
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

  it("sin ninguno dentro de la ventana, elige el más cercano a end_date aunque quede DESPUÉS del plan", () => {
    // 20-oct-2026: antes este test fijaba que una carrera ANTERIOR al inicio
    // también valía como «la más cercana» (2025-01-01 vs 2026-07-10 no lo
    // probaba; ganaba la de después por cercanía). Ahora las anteriores a
    // startDate se excluyen: aquí solo compiten las posteriores.
    const farAfter = ev("muy-lejos-de-end", "2027-03-01");
    const closerButOutside = ev("mas-cerca-de-end-pero-fuera", "2026-07-10");
    const result = selectPlanTargetEvent(
      [farAfter, closerButOutside],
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

  // ---------------------------------------------------------------------
  // Segundo hermano del bug (2026-08-10): varios candidatos con la MISMA
  // event_date pero DISTINTA distance — caso real "Olimpico Vitoria Prueba 2".
  // ---------------------------------------------------------------------

  it("regresión 'Olimpico Vitoria Prueba 2': misma event_date que 3 Ironman duplicados — gana el creado más recientemente (el Olímpico real)", () => {
    // Reproduce el dato real: 3 "Ironman de Vitoria" (creados en fechas
    // distintas, todos ANTES) y el "Olimpico de Vitoria" real, los 4 con la
    // MISMA event_date. Sin desempate por created_at, el orden de sort()
    // estable habría dejado ganar al primer Ironman del array.
    const ironman1 = ev("ironman-1", "2027-05-30", {
      distance: "ironman",
      created_at: "2026-07-29T16:26:42.192Z",
    });
    const ironman2 = ev("ironman-2", "2027-05-30", {
      distance: "ironman",
      created_at: "2026-08-03T14:51:51.760Z",
    });
    const ironman3 = ev("ironman-3", "2027-05-30", {
      distance: "ironman",
      created_at: "2026-08-09T12:45:32.413Z",
    });
    const olympic = ev("olimpico-real", "2027-05-30", {
      distance: "olympic",
      created_at: "2026-08-10T16:29:48.217Z", // el más reciente de los 4
    });
    const result = selectPlanTargetEvent(
      [ironman1, ironman2, ironman3, olympic], // orden de llegada: Ironman primero
      "plan-olimpico-prueba-2",
      "2026-09-07",
      "2027-05-30",
    );
    expect(result).toBe(olympic);
    expect(result?.distance).toBe("olympic");
  });

  it("misma event_date, distinta distance, SIN created_at en ninguno: degrada al orden estable de siempre (no revienta, no inventa criterio)", () => {
    const ironman = ev("ironman-sin-created-at", "2027-05-30", { distance: "ironman" });
    const olympic = ev("olimpico-sin-created-at", "2027-05-30", { distance: "olympic" });
    const result = selectPlanTargetEvent(
      [ironman, olympic],
      "plan-1",
      "2026-09-07",
      "2027-05-30",
    );
    // Sin ninguna señal de creación, el ORDEN DE LLEGADA decide — mismo
    // comportamiento (estable, sin criterio inventado) que antes del fix.
    expect(result).toBe(ironman);
  });

  it("created_at desempata SOLO cuando la proximidad está exactamente empatada — nunca invalida el criterio de fecha/ventana", () => {
    // El Ironman cae DENTRO de la ventana; el Olímpico, aunque creado mucho
    // más tarde, cae FUERA. Dentro-de-ventana sigue ganando siempre.
    const ironmanInside = ev("ironman-dentro", "2026-06-15", {
      distance: "ironman",
      created_at: "2026-01-01T00:00:00Z",
    });
    const olympicOutsideNewer = ev("olimpico-fuera-pero-mas-nuevo", "2027-01-01", {
      distance: "olympic",
      created_at: "2026-12-31T00:00:00Z",
    });
    const result = selectPlanTargetEvent(
      [ironmanInside, olympicOutsideNewer],
      "plan-1",
      "2026-06-01",
      "2026-06-30",
    );
    expect(result).toBe(ironmanInside);
  });
});

describe("selectPlanTargetEvent — carreras pasadas importadas (20-oct-2026)", () => {
  it("plan futuro sin carrera: una carrera importada ANTERIOR al inicio no se elige (→ null)", () => {
    const pasada = ev("importada-pasada-C", "2026-05-10", { distance: "ironman" });
    const result = selectPlanTargetEvent([pasada], "plan-1", "2026-11-01", "2027-03-01");
    expect(result).toBeNull();
  });

  it("la pasada tampoco gana por estar más cerca de end_date que una posterior lejana", () => {
    const pasada = ev("pasada-cerca-de-end", "2026-10-25", { distance: "ironman" });
    const futura = ev("futura-lejana", "2027-09-01", { distance: "olympic" });
    const result = selectPlanTargetEvent([pasada, futura], "plan-1", "2026-11-01", "2026-11-30");
    expect(result).toBe(futura);
  });

  it("la carrera dentro de las fechas del plan sigue ganando a la pasada", () => {
    const pasada = ev("pasada", "2026-10-30", { distance: "ironman" });
    const dentro = ev("dentro", "2026-11-20", { distance: "olympic" });
    const result = selectPlanTargetEvent([pasada, dentro], "plan-1", "2026-11-01", "2026-11-30");
    expect(result).toBe(dentro);
  });

  it("la carrera enlazada al plan sigue ganando aunque sea anterior a su inicio", () => {
    const enlazada = ev("enlazada-pasada", "2026-05-10", { periodization_id: "plan-1" });
    const result = selectPlanTargetEvent([enlazada], "plan-1", "2026-11-01", "2027-03-01");
    expect(result).toBe(enlazada);
  });

  it("paso 4: sin fechas válidas, el primero sin fecha vale; uno fechado en el pasado se salta", () => {
    const pasada = ev("pasada", "2026-05-10");
    const sinFecha = ev("sin-fecha", null);
    const result = selectPlanTargetEvent([pasada, sinFecha], "plan-1", "2026-11-01", "2027-03-01");
    expect(result).toBe(sinFecha);
  });
});

describe("describeTargetEventAmbiguity", () => {
  it("detecta la ambigüedad real: ≥2 distancias distintas comparten la event_date elegida", () => {
    const ironman = ev("ironman", "2027-05-30", { distance: "ironman" });
    const olympic = ev("olimpico", "2027-05-30", { distance: "olympic" });
    const warning = describeTargetEventAmbiguity([ironman, olympic], olympic);
    expect(warning).not.toBeNull();
    expect(warning?.event_date).toBe("2027-05-30");
    expect(warning?.distances.sort()).toEqual(["ironman", "olympic"]);
    expect(warning?.selected_distance).toBe("olympic");
  });

  it("null cuando todos los candidatos de esa fecha comparten la MISMA distancia (no hay ambigüedad real)", () => {
    const a = ev("a", "2027-05-30", { distance: "ironman" });
    const b = ev("b", "2027-05-30", { distance: "ironman" });
    expect(describeTargetEventAmbiguity([a, b], a)).toBeNull();
  });

  it("null cuando el seleccionado es null o no tiene event_date", () => {
    expect(describeTargetEventAmbiguity([], null)).toBeNull();
    const noDate = ev("sin-fecha", null, { distance: "ironman" });
    expect(describeTargetEventAmbiguity([noDate], noDate)).toBeNull();
  });

  it("no revienta con distancias null (custom implícito)", () => {
    // Construido a mano (no con `ev()`, que por defecto pone "olympic"):
    // distance:null real, como llegaría una fila sin distancia declarada.
    const a: Ev = { label: "a", event_date: "2027-05-30", periodization_id: null, distance: null, created_at: null };
    const b = ev("b", "2027-05-30", { distance: "ironman" });
    const warning = describeTargetEventAmbiguity([a, b], a);
    expect(warning?.distances.sort()).toEqual(["custom", "ironman"]);
  });
});
