import { describe, it, expect } from "vitest";
import { scheduleWeek, isHardZone, type PrescribedSession } from "./session-scheduler";

function sess(discipline: string, zone: string): PrescribedSession {
  return { discipline, zone };
}

/** Cuenta sesiones duras (Z4+) por día en un resultado. */
function hardPerDay(days: { day: number; sessions: PrescribedSession[] }[]): number[] {
  return days.map((d) => d.sessions.filter((s) => isHardZone(s.zone)).length);
}

describe("isHardZone", () => {
  it("Z4+ es dura; Z1-Z3 no", () => {
    expect(isHardZone("Z1")).toBe(false);
    expect(isHardZone("Z3")).toBe(false);
    expect(isHardZone("Z4")).toBe(true);
    expect(isHardZone("Z6")).toBe(true);
  });
});

describe("scheduleWeek", () => {
  it("NUNCA pone dos sesiones duras el mismo día (misma o distinta disciplina)", () => {
    const sessions = [
      sess("carrera", "Z4"),
      sess("ciclismo", "Z5"),
      sess("natacion", "Z4"),
      sess("carrera", "Z2"),
      sess("ciclismo", "Z2"),
      sess("natacion", "Z1"),
    ];
    const { days } = scheduleWeek(sessions);
    expect(Math.max(...hardPerDay(days))).toBeLessThanOrEqual(1);
  });

  it("coloca TODAS las sesiones cuando caben", () => {
    const sessions = [
      sess("carrera", "Z4"),
      sess("ciclismo", "Z5"),
      sess("carrera", "Z2"),
      sess("ciclismo", "Z2"),
      sess("natacion", "Z1"),
      sess("natacion", "Z2"),
    ];
    const { days, warnings } = scheduleWeek(sessions);
    const total = days.reduce((a, d) => a + d.sessions.length, 0);
    expect(total).toBe(sessions.length);
    expect(warnings).toHaveLength(0);
  });

  it("espacia las duras ≥2 días entre sí cuando hay margen", () => {
    const sessions = [sess("carrera", "Z4"), sess("ciclismo", "Z5")];
    const { days } = scheduleWeek(sessions, { availableDays: [1, 2, 3, 4, 5, 6, 7] });
    const hardDays = days.filter((d) => d.sessions.some((s) => isHardZone(s.zone))).map((d) => d.day);
    expect(hardDays).toHaveLength(2);
    expect(Math.abs(hardDays[1]! - hardDays[0]!)).toBeGreaterThanOrEqual(2);
  });

  it("intercala disciplinas: dos duras del MISMO sistema nunca en días contiguos aunque la agenda vaya justa (P1 it15)", () => {
    // 4 duras (2 ciclismo + 2 carrera) en 4 días → una por día, seguidas. Sin
    // intercalar, ciclismo caía en días 1-2 (<48h). Intercalado → 1 y 3.
    const sessions = [
      sess("ciclismo", "Z4"),
      sess("ciclismo", "Z5"),
      sess("carrera", "Z4"),
      sess("carrera", "Z5"),
    ];
    const { days } = scheduleWeek(sessions, { availableDays: [1, 2, 3, 4] });
    const hardDaysOf = (disc: string) =>
      days
        .filter((d) => d.sessions.some((s) => s.discipline === disc && isHardZone(s.zone)))
        .map((d) => d.day)
        .sort((a, b) => a - b);
    for (const disc of ["ciclismo", "carrera"]) {
      const dd = hardDaysOf(disc);
      expect(dd).toHaveLength(2);
      // ≥48h entre duras del MISMO sistema (la regla real; cross-disciplina sí puede pegarse).
      expect(dd[1]! - dd[0]!).toBeGreaterThanOrEqual(2);
    }
  });

  it("respeta availableDays (no coloca fuera de ellos)", () => {
    const sessions = [sess("carrera", "Z4"), sess("ciclismo", "Z2"), sess("natacion", "Z2")];
    const avail = [1, 3, 5];
    const { days } = scheduleWeek(sessions, { availableDays: avail });
    for (const d of days) expect(avail).toContain(d.day);
    const used = days.filter((d) => d.sessions.length > 0).map((d) => d.day);
    for (const d of used) expect(avail).toContain(d);
  });

  it("no supera maxSessionsPerDay", () => {
    const sessions = Array.from({ length: 8 }, (_, i) => sess("carrera", i === 0 ? "Z4" : "Z2"));
    const { days } = scheduleWeek(sessions, { availableDays: [1, 2, 3, 4], maxSessionsPerDay: 2 });
    expect(Math.max(...days.map((d) => d.sessions.length))).toBeLessThanOrEqual(2);
  });

  it("avisa (no falla) cuando hay más duras que días disponibles", () => {
    const sessions = [sess("carrera", "Z4"), sess("ciclismo", "Z5"), sess("natacion", "Z4")];
    const { warnings, days } = scheduleWeek(sessions, { availableDays: [2, 4] });
    expect(warnings.length).toBeGreaterThan(0);
    // Aun así coloca todas las que puede, ≤1 dura/día en los días que hay.
    expect(Math.max(...hardPerDay(days))).toBeLessThanOrEqual(1);
  });

  it("la sesión dura del día va primera (en fresco)", () => {
    const sessions = [sess("carrera", "Z2"), sess("ciclismo", "Z5")];
    const { days } = scheduleWeek(sessions, { availableDays: [1] });
    const day1 = days.find((d) => d.day === 1)!;
    if (day1.sessions.length === 2) {
      expect(isHardZone(day1.sessions[0]!.zone)).toBe(true);
    }
  });

  it("caso realista: 2 Z4 + volumen aeróbico → duras separadas, resto repartido", () => {
    const sessions = [
      sess("carrera", "Z4"),
      sess("carrera", "Z2"),
      sess("carrera", "Z1"),
      sess("ciclismo", "Z5"),
      sess("ciclismo", "Z2"),
      sess("ciclismo", "Z2"),
      sess("natacion", "Z2"),
      sess("natacion", "Z1"),
    ];
    const { days, warnings } = scheduleWeek(sessions, { availableDays: [1, 2, 3, 4, 5, 6] });
    expect(warnings).toHaveLength(0);
    expect(Math.max(...hardPerDay(days))).toBeLessThanOrEqual(1);
    const hardDays = days.filter((d) => d.sessions.some((s) => isHardZone(s.zone))).map((d) => d.day);
    expect(hardDays).toHaveLength(2);
    expect(Math.abs(hardDays[1]! - hardDays[0]!)).toBeGreaterThanOrEqual(2);
  });

  it("reparte cada disciplina en días NO consecutivos (nado L-X-V, no L-M-X)", () => {
    const sessions = [
      sess("natacion", "Z2"),
      sess("natacion", "Z1"),
      sess("natacion", "Z2"),
    ];
    const { days } = scheduleWeek(sessions, { availableDays: [1, 2, 3, 4, 5, 6, 7] });
    const swimDays = days.filter((d) => d.sessions.some((s) => s.discipline === "natacion")).map((d) => d.day).sort((a, b) => a - b);
    expect(swimDays).toHaveLength(3);
    // Ningún par consecutivo: separación ≥2 entre nados.
    for (let i = 1; i < swimDays.length; i++) {
      expect(swimDays[i]! - swimDays[i - 1]!).toBeGreaterThanOrEqual(2);
    }
  });

  it("coloca la sesión LARGA en finde (sábado/domingo)", () => {
    const sessions = [
      { discipline: "ciclismo", zone: "Z2", isLong: true },
      sess("ciclismo", "Z2"),
      sess("carrera", "Z2"),
      sess("natacion", "Z1"),
    ];
    const { days } = scheduleWeek(sessions, { availableDays: [1, 2, 3, 4, 5, 6, 7] });
    const longDay = days.find((d) => d.sessions.some((s) => s.isLong))!.day;
    expect(longDay).toBeGreaterThanOrEqual(6);
  });

  it("NUNCA dos largas el mismo día (larga bici y larga carrera van a días distintos)", () => {
    const sessions: PrescribedSession[] = [
      { discipline: "ciclismo", zone: "Z2", isLong: true },
      { discipline: "carrera", zone: "Z2", isLong: true },
      sess("natacion", "Z2"),
      sess("carrera", "Z1"),
      sess("ciclismo", "Z1"),
    ];
    const { days } = scheduleWeek(sessions, { availableDays: [1, 2, 3, 4, 5, 6, 7] });
    const longDays = days.filter((d) => d.sessions.some((s) => s.isLong)).map((d) => d.day);
    expect(longDays).toHaveLength(2); // dos días distintos
    expect(new Set(longDays).size).toBe(2);
    // Ningún día tiene dos largas.
    for (const d of days) {
      expect(d.sessions.filter((s) => s.isLong).length).toBeLessThanOrEqual(1);
    }
    // Ambas en finde/tardías (≥ viernes).
    for (const ld of longDays) expect(ld).toBeGreaterThanOrEqual(5);
  });

  it("microciclo tri completo: nado/carrera/bici repartidos + larga domingo", () => {
    const sessions = [
      sess("carrera", "Z4"),
      sess("carrera", "Z2"),
      sess("carrera", "Z1"),
      sess("natacion", "Z2"),
      sess("natacion", "Z1"),
      sess("natacion", "Z2"),
      sess("ciclismo", "Z5"),
      sess("ciclismo", "Z2"),
      { discipline: "ciclismo", zone: "Z2", isLong: true },
    ];
    const { days, warnings } = scheduleWeek(sessions, { availableDays: [1, 2, 3, 4, 5, 6, 7] });
    expect(warnings).toHaveLength(0);
    expect(Math.max(...hardPerDay(days))).toBeLessThanOrEqual(1);
    // La larga en finde.
    expect(days.find((d) => d.sessions.some((s) => s.isLong))!.day).toBeGreaterThanOrEqual(6);
    // Cada disciplina repartida (≥2 de separación entre sesiones de la misma).
    for (const disc of ["natacion", "carrera"]) {
      const dd = days.filter((d) => d.sessions.some((s) => s.discipline === disc)).map((d) => d.day).sort((a, b) => a - b);
      for (let i = 1; i < dd.length; i++) expect(dd[i]! - dd[i - 1]!).toBeGreaterThanOrEqual(2);
    }
  });
});

// F1 autoría-directa-entrenador (docs/specs/app-atleta/direccion-diseno.md):
// el coach fija el patrón semanal por (disciplina, larga|calidad) y el
// scheduler lo OBEDECE antes de sus heurísticas — ver `ScheduleConstraints.
// pinnedDays`. Estos tests son ADITIVOS: ninguno de los `it` de arriba se
// tocó, y todos siguen pasando sin `pinnedDays` (constraints por defecto).
describe("scheduleWeek — patrón semanal del coach (pinnedDays)", () => {
  it("un pin de LARGA fija su día aunque no sea finde", () => {
    const sessions: PrescribedSession[] = [
      { discipline: "ciclismo", zone: "Z2", isLong: true },
      sess("carrera", "Z2"),
      sess("natacion", "Z1"),
    ];
    const { days } = scheduleWeek(sessions, {
      availableDays: [1, 2, 3, 4, 5, 6, 7],
      pinnedDays: [{ discipline: "ciclismo", kind: "long", dayOfWeek: 2 }],
    });
    const longDay = days.find((d) => d.sessions.some((s) => s.isLong))!.day;
    expect(longDay).toBe(2);
  });

  it("un pin de CALIDAD fija su día entre semana", () => {
    const sessions = [sess("carrera", "Z4"), sess("carrera", "Z2"), sess("ciclismo", "Z2")];
    const { days } = scheduleWeek(sessions, {
      availableDays: [1, 2, 3, 4, 5, 6, 7],
      pinnedDays: [{ discipline: "carrera", kind: "hard", dayOfWeek: 3 }],
    });
    const hardDay = days.find((d) => d.sessions.some((s) => s.discipline === "carrera" && isHardZone(s.zone)))!.day;
    expect(hardDay).toBe(3);
  });

  it("pin en un día NO disponible: cae a la heurística (se coloca igual) y reporta el conflicto", () => {
    const sessions: PrescribedSession[] = [
      { discipline: "ciclismo", zone: "Z2", isLong: true },
      sess("carrera", "Z2"),
    ];
    const avail = [1, 2, 3, 4, 5]; // sin finde
    const { days, warnings } = scheduleWeek(sessions, {
      availableDays: avail,
      pinnedDays: [{ discipline: "ciclismo", kind: "long", dayOfWeek: 7 }],
    });
    expect(warnings.length).toBeGreaterThan(0);
    const longDay = days.find((d) => d.sessions.some((s) => s.isLong))!.day;
    expect(avail).toContain(longDay); // no se pierde: cae dentro de lo disponible
  });

  it("dos pins al mismo día: gana el primero del array, el otro cede (y se reporta el conflicto)", () => {
    const sessions: PrescribedSession[] = [
      { discipline: "ciclismo", zone: "Z2", isLong: true },
      { discipline: "carrera", zone: "Z2", isLong: true },
      sess("natacion", "Z1"),
    ];
    const { days, warnings } = scheduleWeek(sessions, {
      availableDays: [1, 2, 3, 4, 5, 6, 7],
      pinnedDays: [
        { discipline: "ciclismo", kind: "long", dayOfWeek: 7 },
        { discipline: "carrera", kind: "long", dayOfWeek: 7 },
      ],
    });
    expect(warnings.length).toBeGreaterThan(0);
    const ciclismoDay = days.find((d) => d.sessions.some((s) => s.discipline === "ciclismo" && s.isLong))!.day;
    const carreraDay = days.find((d) => d.sessions.some((s) => s.discipline === "carrera" && s.isLong))!.day;
    expect(ciclismoDay).toBe(7); // el primer pin del array se lo queda
    expect(carreraDay).not.toBe(7); // el segundo cede pero SIGUE colocado
  });

  it("una CALIDAD pinned ancla: el resto de duras de esa disciplina se empaquetan alrededor respetando minRestDaysBetweenHard", () => {
    const sessions = [sess("ciclismo", "Z4"), sess("ciclismo", "Z5"), sess("ciclismo", "Z4")];
    const { days } = scheduleWeek(sessions, {
      availableDays: [1, 2, 3, 4, 5, 6, 7],
      pinnedDays: [{ discipline: "ciclismo", kind: "hard", dayOfWeek: 4 }],
    });
    const hardDays = days
      .filter((d) => d.sessions.some((s) => s.discipline === "ciclismo" && isHardZone(s.zone)))
      .map((d) => d.day)
      .sort((a, b) => a - b);
    expect(hardDays).toHaveLength(3);
    expect(hardDays).toContain(4); // el ancla se respeta
    for (let i = 1; i < hardDays.length; i++) {
      expect(hardDays[i]! - hardDays[i - 1]!).toBeGreaterThanOrEqual(2);
    }
  });

  it("un pin de una disciplina/tipo sin sesión esa semana no hace nada (sin aviso)", () => {
    const sessions = [sess("carrera", "Z2"), sess("natacion", "Z1")];
    const { days, warnings } = scheduleWeek(sessions, {
      availableDays: [1, 2, 3, 4, 5, 6, 7],
      pinnedDays: [{ discipline: "ciclismo", kind: "long", dayOfWeek: 7 }],
    });
    expect(warnings).toHaveLength(0);
    const total = days.reduce((a, d) => a + d.sessions.length, 0);
    expect(total).toBe(sessions.length);
  });

  it("sin pins (o pinnedDays: []) el resultado es IDÉNTICO al de no pasar la clave — no cambia el comportamiento actual", () => {
    const sessions = [
      sess("carrera", "Z4"),
      sess("carrera", "Z2"),
      sess("carrera", "Z1"),
      sess("natacion", "Z2"),
      sess("natacion", "Z1"),
      sess("natacion", "Z2"),
      sess("ciclismo", "Z5"),
      sess("ciclismo", "Z2"),
      { discipline: "ciclismo", zone: "Z2", isLong: true },
    ];
    const withoutKey = scheduleWeek(sessions, { availableDays: [1, 2, 3, 4, 5, 6, 7] });
    const withEmptyPins = scheduleWeek(sessions, { availableDays: [1, 2, 3, 4, 5, 6, 7], pinnedDays: [] });
    expect(withEmptyPins).toEqual(withoutKey);
  });
});
