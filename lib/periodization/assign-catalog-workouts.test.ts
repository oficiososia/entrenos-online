import { describe, it, expect } from "vitest";

import { assignDays } from "./assign-catalog-workouts";

describe("assignDays (reparto de días del scheduler — donde vivía el P0 it11)", () => {
  const schedule = [
    { day: 2, sessions: [{ discipline: "ciclismo", zone: "Z4" }] },
    { day: 4, sessions: [{ discipline: "natacion", zone: "Z2" }, { discipline: "ciclismo", zone: "Z2" }] },
    { day: 6, sessions: [{ discipline: "natacion", zone: "Z2" }] },
  ];
  const ALL = [1, 2, 3, 4, 5, 6, 7];

  it("da a cada sesión el día que el scheduler le asignó, por (disciplina|zona), en orden", () => {
    const days = assignDays(
      schedule,
      [
        { discipline: "ciclismo", zone: "Z4" },
        { discipline: "natacion", zone: "Z2" },
        { discipline: "natacion", zone: "Z2" },
        { discipline: "ciclismo", zone: "Z2" },
      ],
      ALL,
    );
    expect(days).toEqual([2, 4, 6, 4]); // cicloZ4→2; natZ2→4 luego 6; cicloZ2→4
  });

  it("NO apila: dos sesiones de la misma (disc,zona) caen en días distintos (regresión P0 it11)", () => {
    const days = assignDays(schedule, [
      { discipline: "natacion", zone: "Z2" },
      { discipline: "natacion", zone: "Z2" },
    ], ALL);
    expect(new Set(days).size).toBe(2); // 4 y 6, no dos veces el mismo día
  });

  it("fallback rotatorio SOLO por días disponibles si el scheduler no colocó la sesión", () => {
    const days = assignDays(
      [],
      [
        { discipline: "carrera", zone: "Z5" },
        { discipline: "carrera", zone: "Z5" },
        { discipline: "carrera", zone: "Z5" },
      ],
      [2, 4], // atleta que NO entrena lunes
    );
    expect(days).toEqual([2, 4, 2]); // rota por [2,4], nunca isodow fuera de disponibles
    for (const d of days) expect([2, 4]).toContain(d);
  });

  it("alinea 1:1 con el array de sesiones (misma longitud)", () => {
    const sessions = [
      { discipline: "ciclismo", zone: "Z4" },
      { discipline: "natacion", zone: "Z2" },
    ];
    expect(assignDays(schedule, sessions, ALL)).toHaveLength(sessions.length);
  });

  it("es determinista", () => {
    const s = [{ discipline: "ciclismo", zone: "Z4" }];
    expect(assignDays(schedule, s, ALL)).toEqual(assignDays(schedule, s, ALL));
  });
});
