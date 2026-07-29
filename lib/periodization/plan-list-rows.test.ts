import { describe, expect, it } from "vitest";

import {
  buildPlanListGroups,
  buildPlanListRow,
  formatPlanWindow,
  selectPlanAEvent,
  type PlanListAEvent,
  type PlanListSourceRow,
} from "./plan-list-rows";

/* -------------------------------------------------------------------------- */
/* Factories                                                                   */
/* -------------------------------------------------------------------------- */

function makeSource(
  over: Partial<PlanListSourceRow> & Pick<PlanListSourceRow, "id">,
): PlanListSourceRow {
  return {
    name: `Plan ${over.id}`,
    start_date: "2026-01-05",
    end_date: "2026-05-24",
    athlete: { id: "ath-1", first_name: "Ana", last_name: "Ruiz" },
    current_phase: { name: "Base", color_hex: "#22c55e" },
    weekly_hours_target: 10,
    ...over,
  };
}

function makeEvent(over: Partial<PlanListAEvent> & Pick<PlanListAEvent, "id">): PlanListAEvent {
  return {
    athlete_id: "ath-1",
    periodization_id: null,
    event_date: "2026-05-24",
    name: `Carrera ${over.id}`,
    ...over,
  };
}

const PLAN = {
  id: "plan-1",
  athleteId: "ath-1",
  startDate: "2026-01-05",
  endDate: "2026-05-24",
};

/* -------------------------------------------------------------------------- */
/* selectPlanAEvent                                                            */
/* -------------------------------------------------------------------------- */

describe("selectPlanAEvent", () => {
  it("el enlace explícito manda por encima de la cercanía de fecha", () => {
    const linked = makeEvent({
      id: "e-linked",
      periodization_id: "plan-1",
      // Fuera de la ventana Y más lejos del final: aun así gana, porque el
      // entrenador lo ató a este plan a mano.
      event_date: "2026-09-12",
    });
    const nearer = makeEvent({ id: "e-near", event_date: "2026-05-23" });

    expect(selectPlanAEvent([nearer, linked], PLAN)?.id).toBe("e-linked");
  });

  it("sin enlace, coge la carrera dentro de la ventana más cercana al final", () => {
    const mid = makeEvent({ id: "e-mid", event_date: "2026-03-01" });
    const end = makeEvent({ id: "e-end", event_date: "2026-05-17" });

    expect(selectPlanAEvent([mid, end], PLAN)?.id).toBe("e-end");
  });

  it("NO inventa un evento fuera de la ventana (a diferencia de selectPlanTargetEvent)", () => {
    // El bug que evita: enseñar en la columna "Evento A" un Ironman de dentro
    // de dos años que no tiene nada que ver con este plan.
    const farFuture = makeEvent({ id: "e-far", event_date: "2028-06-01" });
    const past = makeEvent({ id: "e-past", event_date: "2025-04-01" });

    expect(selectPlanAEvent([farFuture, past], PLAN)).toBeNull();
  });

  it("ignora las carreras de OTROS atletas", () => {
    const otherAthlete = makeEvent({
      id: "e-other",
      athlete_id: "ath-2",
      event_date: "2026-05-20",
    });
    // Ni siquiera si está enlazada por periodization_id (dato incoherente).
    const otherLinked = makeEvent({
      id: "e-other-linked",
      athlete_id: "ath-2",
      periodization_id: "plan-1",
    });

    expect(selectPlanAEvent([otherAthlete, otherLinked], PLAN)).toBeNull();
  });

  it("una carrera el mismo día que acaba el plan cuenta como dentro", () => {
    const raceDay = makeEvent({ id: "e-race", event_date: "2026-05-24" });
    expect(selectPlanAEvent([raceDay], PLAN)?.id).toBe("e-race");
  });

  it("sin eventos devuelve null", () => {
    expect(selectPlanAEvent([], PLAN)).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* buildPlanListRow                                                            */
/* -------------------------------------------------------------------------- */

describe("buildPlanListRow", () => {
  it("clasifica los tres estados según dónde cae hoy", () => {
    const source = makeSource({ id: "plan-1" });

    expect(buildPlanListRow(source, null, "2026-01-04").status).toBe("upcoming");
    expect(buildPlanListRow(source, null, "2026-03-01").status).toBe("active");
    expect(buildPlanListRow(source, null, "2026-05-25").status).toBe("finished");
  });

  it("los días frontera del plan son 'en curso', no 'por empezar'/'finalizada'", () => {
    const source = makeSource({ id: "plan-1" });

    expect(buildPlanListRow(source, null, "2026-01-05").status).toBe("active");
    expect(buildPlanListRow(source, null, "2026-05-24").status).toBe("active");
  });

  it("el progreso queda acotado a 0-100 fuera de la ventana", () => {
    const source = makeSource({ id: "plan-1" });

    expect(buildPlanListRow(source, null, "2025-11-01").progressPct).toBe(0);
    expect(buildPlanListRow(source, null, "2027-01-01").progressPct).toBe(100);
  });

  it("cuenta las semanas totales de la ventana", () => {
    // 5 ene → 24 may 2026 = 140 días inclusive = 20 semanas.
    const row = buildPlanListRow(makeSource({ id: "plan-1" }), null, "2026-03-01");
    expect(row.totalWeeks).toBe(20);
  });

  it("un plan de un solo día no revienta ni divide por cero", () => {
    const source = makeSource({
      id: "plan-1",
      start_date: "2026-03-01",
      end_date: "2026-03-01",
    });
    const row = buildPlanListRow(source, null, "2026-03-01");

    expect(row.totalWeeks).toBe(1);
    expect(Number.isFinite(row.progressPct)).toBe(true);
    expect(row.status).toBe("active");
  });

  it("cuenta las semanas que quedan hasta la carrera A", () => {
    const event = makeEvent({ id: "e-1", event_date: "2026-05-24" });
    const row = buildPlanListRow(makeSource({ id: "plan-1" }), event, "2026-04-12");

    // 42 días = 6 semanas exactas.
    expect(row.weeksToEvent).toBe(6);
  });

  it("una carrera ya pasada no deja semanas restantes negativas", () => {
    const event = makeEvent({ id: "e-1", event_date: "2026-05-24" });
    const row = buildPlanListRow(makeSource({ id: "plan-1" }), event, "2026-06-10");

    expect(row.aEvent?.id).toBe("e-1");
    expect(row.weeksToEvent).toBeNull();
  });

  it("sin carrera A no hay ni evento ni cuenta atrás", () => {
    const row = buildPlanListRow(makeSource({ id: "plan-1" }), null, "2026-03-01");

    expect(row.aEvent).toBeNull();
    expect(row.weeksToEvent).toBeNull();
  });

  it("arrastra fase y horas objetivo, y tolera que no existan", () => {
    const withData = buildPlanListRow(makeSource({ id: "a" }), null, "2026-03-01");
    expect(withData.phase).toEqual({ name: "Base", colorHex: "#22c55e" });
    expect(withData.weeklyHoursTarget).toBe(10);

    const without = buildPlanListRow(
      makeSource({ id: "b", current_phase: null, weekly_hours_target: null }),
      null,
      "2026-03-01",
    );
    expect(without.phase).toBeNull();
    expect(without.weeklyHoursTarget).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* formatPlanWindow                                                            */
/* -------------------------------------------------------------------------- */

describe("formatPlanWindow", () => {
  it("dentro del mismo año escribe el año una sola vez, al final", () => {
    expect(formatPlanWindow("2026-01-05", "2026-05-24")).toEqual({
      start: "5 ene",
      end: "24 may 2026",
    });
  });

  it("a caballo entre dos años pone el año en AMBAS fechas", () => {
    // El caso que motivó el helper: "1 sep → 30 may" no decía de qué temporada
    // hablaba en una columna que existe para situar el plan en el calendario.
    expect(formatPlanWindow("2026-09-01", "2027-05-30")).toEqual({
      start: "1 sep 2026",
      end: "30 may 2027",
    });
  });
});

/* -------------------------------------------------------------------------- */
/* buildPlanListGroups                                                         */
/* -------------------------------------------------------------------------- */

describe("buildPlanListGroups", () => {
  const ana = { id: "ath-1", first_name: "Ana", last_name: "Ruiz" };
  const bruno = { id: "ath-2", first_name: "Bruno", last_name: "Díaz" };

  it("agrupa por atleta, ordena grupos por nombre y planes por inicio descendente", () => {
    const groups = buildPlanListGroups(
      [
        makeSource({ id: "p-b", athlete: bruno }),
        makeSource({ id: "p-a1", athlete: ana, start_date: "2026-01-05" }),
        makeSource({ id: "p-a2", athlete: ana, start_date: "2026-06-01", end_date: "2026-10-04" }),
      ],
      [],
      "2026-03-01",
    );

    expect(groups.map((g) => g.athlete.id)).toEqual(["ath-1", "ath-2"]);
    expect(groups[0].rows.map((r) => r.id)).toEqual(["p-a2", "p-a1"]);
  });

  it("empareja cada plan con SU carrera A, no con la del vecino", () => {
    const groups = buildPlanListGroups(
      [
        makeSource({ id: "p-ana", athlete: ana }),
        makeSource({ id: "p-bruno", athlete: bruno }),
      ],
      [
        makeEvent({ id: "e-ana", athlete_id: "ath-1", name: "Maratón de Sevilla" }),
        makeEvent({ id: "e-bruno", athlete_id: "ath-2", name: "Ironman Lanzarote" }),
      ],
      "2026-03-01",
    );

    const anaGroup = groups.find((g) => g.athlete.id === "ath-1");
    const brunoGroup = groups.find((g) => g.athlete.id === "ath-2");

    expect(anaGroup?.rows[0].aEvent?.name).toBe("Maratón de Sevilla");
    expect(brunoGroup?.rows[0].aEvent?.name).toBe("Ironman Lanzarote");
  });

  it("sin planes devuelve una lista vacía (el empty state lo decide la página)", () => {
    expect(buildPlanListGroups([], [], "2026-03-01")).toEqual([]);
  });
});
