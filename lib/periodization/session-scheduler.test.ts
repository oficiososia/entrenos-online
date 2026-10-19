import { describe, it, expect } from "vitest";
import {
  scheduleWeek,
  isHardZone,
  countPlacementBreaches,
  type PrescribedSession,
} from "./session-scheduler";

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
    // Sin esta guarda el test era verde vacío: la única aserción vivía dentro
    // de un `if (day1.sessions.length === 2)`, así que bastaba con que el
    // scheduler dejara de apilar las dos (desbordarlas, o bajar
    // DEFAULT_MAX_SESSIONS_PER_DAY) para que la doctrina "la dura en fresco"
    // se quedara sin red y nadie se enterara.
    expect(day1.sessions).toHaveLength(2);
    expect(isHardZone(day1.sessions[0]!.zone)).toBe(true);
    expect(isHardZone(day1.sessions[1]!.zone)).toBe(false);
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

  it("DOS días de larga y UNA larga: gana el primero (por día) sin avisar; el segundo no hace nada", () => {
    const sessions: PrescribedSession[] = [
      { discipline: "ciclismo", zone: "Z2", isLong: true },
      sess("carrera", "Z2"),
    ];
    const { days, warnings } = scheduleWeek(sessions, {
      availableDays: [1, 2, 3, 4, 5, 6, 7],
      pinnedDays: [
        { discipline: "ciclismo", kind: "long", dayOfWeek: 6 },
        { discipline: "ciclismo", kind: "long", dayOfWeek: 7 },
      ],
    });
    expect(days.filter((d) => d.sessions.some((s) => s.isLong)).map((d) => d.day)).toEqual([6]);
    expect(warnings).toEqual([]);
  });

  it("DOS días de larga y el primero no está disponible: la larga pasa al segundo SIN aviso (acabó en un día marcado)", () => {
    const sessions: PrescribedSession[] = [{ discipline: "ciclismo", zone: "Z2", isLong: true }, sess("carrera", "Z2")];
    const { days, warnings } = scheduleWeek(sessions, {
      availableDays: [1, 2, 3, 4, 5, 7], // sin sábado
      pinnedDays: [
        { discipline: "ciclismo", kind: "long", dayOfWeek: 6 },
        { discipline: "ciclismo", kind: "long", dayOfWeek: 7 },
      ],
    });
    expect(days.filter((d) => d.sessions.some((s) => s.isLong)).map((d) => d.day)).toEqual([7]);
    expect(warnings).toEqual([]);
  });

  it("DOS días de larga y NINGUNO libre: se avisa de ambos y la larga cae con el reparto automático", () => {
    const sessions: PrescribedSession[] = [{ discipline: "ciclismo", zone: "Z2", isLong: true }];
    const { days, warnings } = scheduleWeek(sessions, {
      availableDays: [1, 2, 3, 4, 5],
      pinnedDays: [
        { discipline: "ciclismo", kind: "long", dayOfWeek: 6 },
        { discipline: "ciclismo", kind: "long", dayOfWeek: 7 },
      ],
    });
    expect(warnings).toHaveLength(2);
    expect(days.some((d) => d.sessions.some((s) => s.isLong))).toBe(true);
  });

  it("DOS días de larga y DOS largas esa semana: una por día marcado", () => {
    const sessions: PrescribedSession[] = [
      { discipline: "ciclismo", zone: "Z2", isLong: true },
      { discipline: "ciclismo", zone: "Z1", isLong: true },
    ];
    const { days } = scheduleWeek(sessions, {
      availableDays: [1, 2, 3, 4, 5, 6, 7],
      pinnedDays: [
        { discipline: "ciclismo", kind: "long", dayOfWeek: 3 },
        { discipline: "ciclismo", kind: "long", dayOfWeek: 7 },
      ],
    });
    expect(days.filter((d) => d.sessions.some((s) => s.isLong)).map((d) => d.day)).toEqual([3, 7]);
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

// MULTI-CALIDAD (fix "el UNIQUE impedía dos días de calidad"): una disciplina
// puede clavar VARIOS pines de calidad ("la calidad de carrera va martes Y
// jueves") y el scheduler los honra en orden. Bordes cubiertos: exacto
// (duras == pines), sobran duras (empaqueta alrededor de TODAS las anclas),
// faltan duras (usa los primeros pines), pines a <48h (se respetan AMBOS pero
// se avisa — el pin del coach gana a la heurística, nunca en silencio), pin en
// día no disponible y choque entre pines de distinta disciplina.
describe("scheduleWeek — multi-calidad (varios pines de calidad por disciplina)", () => {
  /** Días con dura de la disciplina, ascendente. */
  function hardDaysOf(days: { day: number; sessions: PrescribedSession[] }[], disc: string): number[] {
    return days
      .filter((d) => d.sessions.some((s) => s.discipline === disc && isHardZone(s.zone)))
      .map((d) => d.day)
      .sort((a, b) => a - b);
  }

  it("dos pines (martes+jueves) con dos duras → exactamente esos días, sin avisos", () => {
    const sessions = [sess("carrera", "Z4"), sess("carrera", "Z5"), sess("carrera", "Z2")];
    const { days, warnings } = scheduleWeek(sessions, {
      availableDays: [1, 2, 3, 4, 5, 6, 7],
      pinnedDays: [
        { discipline: "carrera", kind: "hard", dayOfWeek: 2 },
        { discipline: "carrera", kind: "hard", dayOfWeek: 4 },
      ],
    });
    expect(hardDaysOf(days, "carrera")).toEqual([2, 4]);
    expect(warnings).toHaveLength(0);
  });

  it("tres pines con tres duras → los tres días clavados", () => {
    const sessions = [sess("ciclismo", "Z4"), sess("ciclismo", "Z5"), sess("ciclismo", "Z4")];
    const { days, warnings } = scheduleWeek(sessions, {
      availableDays: [1, 2, 3, 4, 5, 6, 7],
      pinnedDays: [
        { discipline: "ciclismo", kind: "hard", dayOfWeek: 1 },
        { discipline: "ciclismo", kind: "hard", dayOfWeek: 3 },
        { discipline: "ciclismo", kind: "hard", dayOfWeek: 5 },
      ],
    });
    expect(hardDaysOf(days, "ciclismo")).toEqual([1, 3, 5]);
    expect(warnings).toHaveLength(0);
  });

  it("los pines se honran EN ORDEN: la 1ª dura de la semana cae en el 1er pin del array", () => {
    const primera = { discipline: "carrera", zone: "Z4", label: "VO2 clave" };
    const segunda = { discipline: "carrera", zone: "Z5", label: "series cortas" };
    const { days } = scheduleWeek([primera, segunda], {
      availableDays: [1, 2, 3, 4, 5, 6, 7],
      pinnedDays: [
        { discipline: "carrera", kind: "hard", dayOfWeek: 4 },
        { discipline: "carrera", kind: "hard", dayOfWeek: 2 },
      ],
    });
    const day4 = days.find((d) => d.day === 4)!;
    const day2 = days.find((d) => d.day === 2)!;
    expect(day4.sessions).toContain(primera);
    expect(day2.sessions).toContain(segunda);
  });

  it("SOBRAN duras (3 duras, 2 pines): las clavadas en sus días y la extra ≥minRest de AMBAS anclas", () => {
    const sessions = [sess("ciclismo", "Z4"), sess("ciclismo", "Z5"), sess("ciclismo", "Z4")];
    const { days, warnings } = scheduleWeek(sessions, {
      availableDays: [1, 2, 3, 4, 5, 6, 7],
      pinnedDays: [
        { discipline: "ciclismo", kind: "hard", dayOfWeek: 1 },
        { discipline: "ciclismo", kind: "hard", dayOfWeek: 3 },
      ],
    });
    const dd = hardDaysOf(days, "ciclismo");
    expect(dd).toHaveLength(3);
    expect(dd).toContain(1);
    expect(dd).toContain(3);
    for (let i = 1; i < dd.length; i++) {
      expect(dd[i]! - dd[i - 1]!).toBeGreaterThanOrEqual(2);
    }
    expect(warnings).toHaveLength(0);
  });

  it("FALTAN duras (1 dura, 2 pines): usa el primer pin, el sobrante no hace nada (sin aviso)", () => {
    const sessions = [sess("carrera", "Z4"), sess("carrera", "Z2")];
    const { days, warnings } = scheduleWeek(sessions, {
      availableDays: [1, 2, 3, 4, 5, 6, 7],
      pinnedDays: [
        { discipline: "carrera", kind: "hard", dayOfWeek: 2 },
        { discipline: "carrera", kind: "hard", dayOfWeek: 4 },
      ],
    });
    expect(hardDaysOf(days, "carrera")).toEqual([2]);
    expect(warnings).toHaveLength(0);
  });

  it("pines a <48h (martes+miércoles): se RESPETAN AMBOS (el pin del coach manda) pero se AVISA", () => {
    const sessions = [sess("carrera", "Z4"), sess("carrera", "Z5")];
    const { days, warnings } = scheduleWeek(sessions, {
      availableDays: [1, 2, 3, 4, 5, 6, 7],
      pinnedDays: [
        { discipline: "carrera", kind: "hard", dayOfWeek: 2 },
        { discipline: "carrera", kind: "hard", dayOfWeek: 3 },
      ],
    });
    // Ambos pines colocados: el explícito del coach gana a la heurística…
    expect(hardDaysOf(days, "carrera")).toEqual([2, 3]);
    // …pero NUNCA en silencio: un único aviso, del canal de siempre.
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/martes y miércoles/);
    expect(warnings[0]).toMatch(/Se respetan/);
  });

  it("pines a <48h + una dura extra: el aviso de pines no se duplica con el de empaquetado", () => {
    const sessions = [sess("carrera", "Z4"), sess("carrera", "Z5"), sess("carrera", "Z4")];
    const { days, warnings } = scheduleWeek(sessions, {
      availableDays: [1, 2, 3, 4, 5, 6, 7],
      pinnedDays: [
        { discipline: "carrera", kind: "hard", dayOfWeek: 2 },
        { discipline: "carrera", kind: "hard", dayOfWeek: 3 },
      ],
    });
    expect(hardDaysOf(days, "carrera")).toHaveLength(3);
    // Un solo aviso de proximidad para la disciplina (fase 0b), no dos.
    expect(warnings.filter((w) => w.includes("carrera"))).toHaveLength(1);
  });

  it("un pin de calidad en día NO disponible cede a la heurística (esa dura se coloca igual) y avisa; el otro pin se respeta", () => {
    const sessions = [sess("natacion", "Z4"), sess("natacion", "Z4"), sess("natacion", "Z2")];
    const avail = [1, 2, 3, 4, 5];
    const { days, warnings } = scheduleWeek(sessions, {
      availableDays: avail,
      pinnedDays: [
        { discipline: "natacion", kind: "hard", dayOfWeek: 2 },
        { discipline: "natacion", kind: "hard", dayOfWeek: 7 }, // fuera de availableDays
      ],
    });
    const dd = hardDaysOf(days, "natacion");
    expect(dd).toContain(2); // el pin válido se respeta
    expect(dd).toHaveLength(2); // la dura del pin caído se coloca igual
    expect(warnings.some((w) => w.includes("no está entre los disponibles"))).toBe(true);
  });

  it("choque entre pines de calidad de DISTINTA disciplina al mismo día: gana el primero, el otro cede con aviso", () => {
    const sessions = [sess("carrera", "Z4"), sess("ciclismo", "Z5")];
    const { days, warnings } = scheduleWeek(sessions, {
      availableDays: [1, 2, 3, 4, 5, 6, 7],
      pinnedDays: [
        { discipline: "carrera", kind: "hard", dayOfWeek: 3 },
        { discipline: "ciclismo", kind: "hard", dayOfWeek: 3 },
      ],
    });
    expect(hardDaysOf(days, "carrera")).toEqual([3]);
    const bike = hardDaysOf(days, "ciclismo");
    expect(bike).toHaveLength(1);
    expect(bike[0]).not.toBe(3);
    expect(warnings.some((w) => w.includes("ya está reclamado"))).toBe(true);
  });

  it("multi-pin de calidad convive con el pin de larga de la misma disciplina", () => {
    const sessions: PrescribedSession[] = [
      { discipline: "ciclismo", zone: "Z2", isLong: true },
      sess("ciclismo", "Z4"),
      sess("ciclismo", "Z5"),
    ];
    const { days, warnings } = scheduleWeek(sessions, {
      availableDays: [1, 2, 3, 4, 5, 6, 7],
      pinnedDays: [
        { discipline: "ciclismo", kind: "long", dayOfWeek: 7 },
        { discipline: "ciclismo", kind: "hard", dayOfWeek: 2 },
        { discipline: "ciclismo", kind: "hard", dayOfWeek: 4 },
      ],
    });
    expect(warnings).toHaveLength(0);
    expect(days.find((d) => d.sessions.some((s) => s.isLong))!.day).toBe(7);
    expect(hardDaysOf(days, "ciclismo")).toEqual([2, 4]);
  });
});

// ---------------------------------------------------------------------------
// allowedDays — F1 · LESIÓN/MATERIAL (días de piscina de la ficha del atleta)
// ---------------------------------------------------------------------------
//
// El caso real: `build-week-schedule.ts` pone `allowedDays` en las sesiones
// de NATACIÓN cuando `EngineConstraints.poolDays` acota la piscina. Aquí se
// prueba el mecanismo GENÉRICO del scheduler, sin esa capa.

describe("scheduleWeek — allowedDays (subconjunto de días permitido por sesión)", () => {
  it("una sesión FÁCIL con allowedDays solo cae en uno de sus días permitidos", () => {
    const restringida: PrescribedSession = { discipline: "natacion", zone: "Z2", allowedDays: [2, 4] };
    const { days } = scheduleWeek([restringida], { availableDays: [1, 2, 3, 4, 5, 6, 7] });
    const day = days.find((d) => d.sessions.length > 0)!.day;
    expect([2, 4]).toContain(day);
  });

  it("NO afecta a sesiones de otra disciplina sin allowedDays — solo se acota la que lo trae", () => {
    const nadoRestringido: PrescribedSession = { discipline: "natacion", zone: "Z2", allowedDays: [2] };
    const bici = sess("ciclismo", "Z2");
    const { days } = scheduleWeek([nadoRestringido, bici], { availableDays: [1, 2, 3] });
    const nadoDay = days.find((d) => d.sessions.some((s) => s.discipline === "natacion"))!.day;
    expect(nadoDay).toBe(2);
    // La bici pudo colocarse en cualquier día libre — no heredó la restricción.
    const totalPlaced = days.reduce((n, d) => n + d.sessions.length, 0);
    expect(totalPlaced).toBe(2);
  });

  it("intersección VACÍA con availableDays → la sesión NO se coloca y lo avisa (nunca en silencio)", () => {
    const imposible: PrescribedSession = { discipline: "natacion", zone: "Z1", allowedDays: [6, 7] };
    const { days, warnings } = scheduleWeek([imposible], { availableDays: [1, 2, 3] });
    const totalPlaced = days.reduce((n, d) => n + d.sessions.length, 0);
    expect(totalPlaced).toBe(0);
    expect(warnings.length).toBeGreaterThan(0);
    expect(warnings.join(" ")).toMatch(/restricción de días de la ficha del atleta/);
  });

  it("allowedDays SATURADO (todos los días permitidos ya llenos) → mensaje de 'lleno', no de 'sin días permitidos'", () => {
    const dos: PrescribedSession[] = [
      { discipline: "natacion", zone: "Z1", allowedDays: [2] },
      { discipline: "natacion", zone: "Z2", allowedDays: [2] },
      { discipline: "natacion", zone: "Z1", allowedDays: [2] },
    ];
    const { warnings } = scheduleWeek(dos, { availableDays: [1, 2, 3], maxSessionsPerDay: 2 });
    expect(warnings.length).toBeGreaterThan(0);
    expect(warnings.join(" ")).toMatch(/todos los días llenos/);
  });

  it("sesión DURA (Z4+) con allowedDays respeta el tope Y el subconjunto de días", () => {
    const duraNado: PrescribedSession = { discipline: "natacion", zone: "Z4", allowedDays: [1, 3, 5] };
    const { days } = scheduleWeek([duraNado], { availableDays: [1, 2, 3, 4, 5, 6, 7] });
    const day = days.find((d) => d.sessions.length > 0)!.day;
    expect([1, 3, 5]).toContain(day);
  });

  it("DOS duras de natación con allowedDays siguen espaciándose ≥minRest DENTRO del subconjunto permitido", () => {
    const dos: PrescribedSession[] = [
      { discipline: "natacion", zone: "Z4", allowedDays: [1, 2, 3, 4, 5] },
      { discipline: "natacion", zone: "Z5", allowedDays: [1, 2, 3, 4, 5] },
    ];
    const { days } = scheduleWeek(dos, { availableDays: [1, 2, 3, 4, 5, 6, 7] });
    const hardDays = days.filter((d) => d.sessions.some((s) => isHardZone(s.zone))).map((d) => d.day);
    expect(hardDays).toHaveLength(2);
    expect(Math.abs(hardDays[1]! - hardDays[0]!)).toBeGreaterThanOrEqual(2);
    for (const d of hardDays) expect([1, 2, 3, 4, 5]).toContain(d);
  });

  it("sin allowedDays (ausente): comportamiento IDÉNTICO al de antes — mismo resultado con y sin el campo", () => {
    const sinCampo = sess("natacion", "Z2");
    const conUndefined: PrescribedSession = { discipline: "natacion", zone: "Z2", allowedDays: undefined };
    const a = scheduleWeek([sinCampo], { availableDays: [1, 2, 3, 4, 5] });
    const b = scheduleWeek([conUndefined], { availableDays: [1, 2, 3, 4, 5] });
    expect(a).toEqual(b);
  });
});


describe("pin del coach vs. días permitidos de la ficha (piscina)", () => {
  // EL CONFLICTO QUE SE RESOLVÍA EN SILENCIO: un pin de calidad de natación
  // en un día SIN piscina se colocaba igual. Los pines nunca pasaban por el
  // filtro de `allowedDays` (fase 2), así que nadie —ni el motor ni el
  // coach— se enteraba de que el plan mandaba nadar un día sin piscina.
  const poolDays = [1, 3]; // lunes y miércoles
  const swim = (zone: string): PrescribedSession => ({
    discipline: "natacion",
    zone,
    allowedDays: poolDays,
  });

  it("un pin en un día SIN piscina CEDE a la heurística y se avisa", () => {
    const res = scheduleWeek([swim("Z4")], {
      availableDays: [1, 2, 3, 4, 5],
      pinnedDays: [{ discipline: "natacion", kind: "hard", dayOfWeek: 2 }], // martes: sin piscina
    });
    const placed = res.days.flatMap((d) => d.sessions.map(() => d.day));
    expect(placed).toHaveLength(1);
    expect(poolDays).toContain(placed[0]); // NO el martes
    expect(res.warnings.some((w) => /días permitidos/i.test(w))).toBe(true);
  });

  it("un pin en un día CON piscina se respeta y no avisa nada", () => {
    const res = scheduleWeek([swim("Z4")], {
      availableDays: [1, 2, 3, 4, 5],
      pinnedDays: [{ discipline: "natacion", kind: "hard", dayOfWeek: 3 }], // miércoles: sí
    });
    const day = res.days.find((d) => d.sessions.length > 0)?.day;
    expect(day).toBe(3);
    expect(res.warnings).toEqual([]);
  });
});

describe("countPlacementBreaches — auditar el reparto FINAL, no la intención", () => {
  it("cuenta dos duras el mismo día", () => {
    const b = countPlacementBreaches([
      { discipline: "carrera", zone: "Z4", day: 2 },
      { discipline: "ciclismo", zone: "Z5", day: 2 },
    ]);
    expect(b.twoHardSameDay).toBe(1);
  });

  it("cuenta los días por encima del tope", () => {
    const b = countPlacementBreaches(
      [
        { discipline: "natacion", zone: "Z1", day: 1 },
        { discipline: "ciclismo", zone: "Z1", day: 1 },
        { discipline: "carrera", zone: "Z1", day: 1 },
      ],
      { maxSessionsPerDay: 2 },
    );
    expect(b.overCapacity).toBe(1);
  });

  it("cuenta la fuerza junto a una dura de resistencia (la regla CON evidencia)", () => {
    const b = countPlacementBreaches([
      { discipline: "carrera", zone: "Z4", day: 3 },
      { discipline: "gimnasio", zone: "-", day: 3, strength: true },
    ]);
    expect(b.strengthWithHard).toBe(1);
    // Una sesión de fuerza NO cuenta como "dura" a efectos de la otra regla.
    expect(b.twoHardSameDay).toBe(0);
  });

  it("cuenta duras del MISMO sistema a menos de 48 h", () => {
    const b = countPlacementBreaches([
      { discipline: "carrera", zone: "Z4", day: 2 },
      { discipline: "carrera", zone: "Z5", day: 3 },
    ]);
    expect(b.sameSystemTooClose).toBe(1);
  });

  it("NO cuenta duras de DISTINTA disciplina en días contiguos (eso es legal)", () => {
    const b = countPlacementBreaches([
      { discipline: "carrera", zone: "Z4", day: 2 },
      { discipline: "ciclismo", zone: "Z5", day: 3 },
    ]);
    expect(b.sameSystemTooClose).toBe(0);
    expect(b.twoHardSameDay).toBe(0);
  });

  it("cuenta las sesiones fuera de sus días permitidos", () => {
    const b = countPlacementBreaches([
      { discipline: "natacion", zone: "Z2", day: 2, allowedDays: [1, 3] },
    ]);
    expect(b.outsideAllowedDays).toBe(1);
  });

  it("un reparto limpio no rompe nada", () => {
    const b = countPlacementBreaches([
      { discipline: "natacion", zone: "Z2", day: 1 },
      { discipline: "carrera", zone: "Z4", day: 3 },
      { discipline: "ciclismo", zone: "Z4", day: 6 },
    ]);
    expect(b).toMatchObject({
      twoHardSameDay: 0,
      overCapacity: 0,
      strengthWithHard: 0,
      sameSystemTooClose: 0,
      outsideAllowedDays: 0,
    });
    expect(b.details).toEqual([]);
  });
});

describe("etiqueta de zona en los AVISOS — un rango no se concatena", () => {
  it("una dura que no cabe se nombra por su extremo alto (Z5), no como Z45", () => {
    // Tres duras de carrera con un solo día entre semana: dos no caben.
    const r = scheduleWeek(
      [sess("carrera", "Z4-Z5"), sess("carrera", "Z4-Z5"), sess("carrera", "Z4-Z5")],
      { availableDays: [3] },
    );
    const aviso = r.warnings.find((w) => w.includes("no caben"));
    expect(aviso).toBeDefined();
    expect(aviso).toContain("carrera Z5");
    expect(aviso).not.toContain("Z45");
  });

  it("una fácil que no cabe se nombra Z2, no Z12", () => {
    // Un solo día, tope 2/día: la tercera fácil no cabe.
    const r = scheduleWeek(
      [sess("natacion", "Z1-Z2"), sess("natacion", "Z1-Z2"), sess("natacion", "Z1-Z2")],
      { availableDays: [3] },
    );
    const aviso = r.warnings.find((w) => w.includes("No cabe una sesión"));
    expect(aviso).toBeDefined();
    expect(aviso).toContain("(Z2)");
    expect(aviso).not.toContain("Z12");
  });
});

describe("J1 · shieldedDays — la víspera del evento objetivo blindada", () => {
  // Semana completa; víspera blindada el sábado (6). El domingo (7) — el día
  // del EVENTO — no aparece: el caller lo quita de availableDays (contrato).
  const DIAS = [1, 2, 3, 4, 5, 6];

  it("una DURA (Z4+) jamás cae en el día blindado", () => {
    const r = scheduleWeek([sess("carrera", "Z4"), sess("ciclismo", "Z5")], {
      availableDays: DIAS,
      shieldedDays: [6],
    });
    const sabado = r.days.find((d) => d.day === 6);
    expect(sabado?.sessions ?? []).toEqual([]);
  });

  it("una Z3 tampoco (la activación es Z1/Z2, no «casi calidad»)", () => {
    // Z3 no es dura para isHardZone, pero está por encima de VISPERA_ZONA_MAX.
    const r = scheduleWeek(
      Array.from({ length: 6 }, () => sess("carrera", "Z3")),
      { availableDays: DIAS, shieldedDays: [6], maxSessionsPerDay: 1 },
    );
    const sabado = r.days.find((d) => d.day === 6);
    expect(sabado?.sessions ?? []).toEqual([]);
  });

  it("la LARGA no cae en el día blindado aunque sea Z2 (prefiere el último día libre)", () => {
    const larga: PrescribedSession = { discipline: "ciclismo", zone: "Z2", isLong: true };
    const r = scheduleWeek([larga], { availableDays: DIAS, shieldedDays: [6] });
    const diaDeLaLarga = r.days.find((d) => d.sessions.includes(larga))?.day;
    expect(diaDeLaLarga).toBe(5); // sin blindaje iría al 6 (weekendScore)
  });

  it("en el día blindado cabe UNA activación Z1/Z2 como máximo, aunque el tope general sea 2", () => {
    const r = scheduleWeek(
      Array.from({ length: 12 }, () => sess("natacion", "Z1")),
      { availableDays: DIAS, shieldedDays: [6], maxSessionsPerDay: 2 },
    );
    const sabado = r.days.find((d) => d.day === 6);
    expect(sabado?.sessions.length).toBe(1);
    expect(sabado?.sessions[0]?.zone).toBe("Z1");
  });

  it("un pin del coach sobre el día blindado CEDE con aviso si no es la activación", () => {
    const r = scheduleWeek([sess("carrera", "Z4")], {
      availableDays: DIAS,
      shieldedDays: [6],
      pinnedDays: [{ discipline: "carrera", kind: "hard", dayOfWeek: 6 }],
    });
    const sabado = r.days.find((d) => d.day === 6);
    expect(sabado?.sessions ?? []).toEqual([]);
    expect(r.warnings.some((w) => w.includes("víspera del evento objetivo"))).toBe(true);
  });

  it("sin shieldedDays el resultado es EXACTAMENTE el de siempre (bit a bit)", () => {
    const sesiones = [
      sess("carrera", "Z4"),
      sess("ciclismo", "Z2"),
      sess("natacion", "Z1"),
      { discipline: "carrera", zone: "Z2", isLong: true },
    ];
    const sin = scheduleWeek(sesiones.map((s) => ({ ...s })), { availableDays: DIAS });
    const vacio = scheduleWeek(sesiones.map((s) => ({ ...s })), {
      availableDays: DIAS,
      shieldedDays: [],
    });
    expect(vacio.days.map((d) => ({ day: d.day, zones: d.sessions.map((s) => s.zone) }))).toEqual(
      sin.days.map((d) => ({ day: d.day, zones: d.sessions.map((s) => s.zone) })),
    );
    expect(vacio.warnings).toEqual(sin.warnings);
  });
});

describe("softDays — transición «baja volumen e intensidad» (nada por encima de Z2)", () => {
  // Lunes a miércoles de transición suave tras una carrera del domingo anterior.
  const DIAS = [1, 2, 3, 4, 5, 6, 7];
  const SUAVES = [1, 2, 3];

  it("ni una dura (Z4+) ni una Z3 caen en un día suave", () => {
    const r = scheduleWeek(
      [sess("carrera", "Z4"), sess("ciclismo", "Z5"), sess("natacion", "Z3"), sess("carrera", "Z3")],
      { availableDays: DIAS, softDays: SUAVES },
    );
    for (const d of r.days.filter((x) => SUAVES.includes(x.day))) {
      expect(d.sessions.map((s) => s.zone)).toEqual([]);
    }
  });

  it("lo suave (Z1/Z2) sí, larga incluida, y sin bajar el tope de sesiones (eso es de la víspera)", () => {
    const larga: PrescribedSession = { discipline: "ciclismo", zone: "Z2", isLong: true };
    const r = scheduleWeek(
      [larga, ...Array.from({ length: 6 }, () => sess("natacion", "Z1"))],
      { availableDays: [1, 2, 3], softDays: SUAVES, maxSessionsPerDay: 3 },
    );
    expect(r.days.flatMap((d) => d.sessions)).toHaveLength(7);
    expect(r.days.some((d) => d.sessions.length > 1)).toBe(true);
  });

  it("un pin de calidad sobre un día suave CEDE con aviso en sus palabras", () => {
    const r = scheduleWeek([sess("carrera", "Z4")], {
      availableDays: DIAS,
      softDays: SUAVES,
      pinnedDays: [{ discipline: "carrera", kind: "hard", dayOfWeek: 2 }],
    });
    expect(r.days.find((d) => d.day === 2)?.sessions ?? []).toEqual([]);
    expect(r.warnings.some((w) => w.includes("baja volumen e intensidad"))).toBe(true);
  });

  it("sin softDays el resultado es EXACTAMENTE el de siempre (bit a bit)", () => {
    const sesiones = [sess("carrera", "Z4"), sess("ciclismo", "Z3"), sess("natacion", "Z1")];
    const sin = scheduleWeek(sesiones.map((s) => ({ ...s })), { availableDays: DIAS });
    const vacio = scheduleWeek(sesiones.map((s) => ({ ...s })), { availableDays: DIAS, softDays: [] });
    expect(vacio).toEqual(sin);
  });
});

describe("scheduleWeek — PINES EXACTOS de la mini semana (F6, §5.1)", () => {
  type S = PrescribedSession;
  const exact = (s: S, day: number, orden = 0) => ({
    discipline: s.discipline,
    kind: "exact" as const,
    dayOfWeek: day,
    zone: s.zone,
    orden,
    sesionTipoId: s.sesionTipoId,
  });
  const dayOf = (r: ReturnType<typeof scheduleWeek>, s: S) => r.days.find((d) => d.sessions.includes(s))?.day;

  it("dos duras de deportes distintos el mismo día: se respetan y NO se avisa (decisión 10, H4, H5)", () => {
    const bici: S = { discipline: "ciclismo", zone: "Z4", sesionTipoId: "b" };
    const nado: S = { discipline: "natacion", zone: "Z6", sesionTipoId: "n" };
    const r = scheduleWeek([bici, nado], { pinnedDays: [exact(bici, 2, 0), exact(nado, 2, 1)] });
    expect(dayOf(r, bici)).toBe(2);
    expect(dayOf(r, nado)).toBe(2);
    expect(r.warnings).toEqual([]);
    // En SU orden dentro del día.
    expect(r.days.find((d) => d.day === 2)!.sessions).toEqual([bici, nado]);
  });

  it("su orden del día manda sobre «la dura primero»", () => {
    const suave: S = { discipline: "natacion", zone: "Z2", sesionTipoId: "a" };
    const dura: S = { discipline: "carrera", zone: "Z5", sesionTipoId: "b" };
    const r = scheduleWeek([dura, suave], { pinnedDays: [exact(suave, 3, 0), exact(dura, 3, 1)] });
    expect(r.days.find((d) => d.day === 3)!.sessions).toEqual([suave, dura]);
  });

  it("dos duras del MISMO deporte a menos de 48 h: se respetan las dos y se avisa", () => {
    const a: S = { discipline: "carrera", zone: "Z4", sesionTipoId: "a" };
    const b: S = { discipline: "carrera", zone: "Z5", sesionTipoId: "b" };
    const r = scheduleWeek([a, b], { pinnedDays: [exact(a, 2), exact(b, 3)] });
    expect([dayOf(r, a), dayOf(r, b)]).toEqual([2, 3]);
    expect(r.warnings.some((w) => w.includes("carrera") && w.includes("<2 días"))).toBe(true);
  });

  it("sin tope de sesiones por día: nado + carrera + bici el lunes (decisión 11, H6)", () => {
    const s3: S[] = [
      { discipline: "natacion", zone: "Z2", sesionTipoId: "1" },
      { discipline: "carrera", zone: "Z1", sesionTipoId: "2" },
      { discipline: "ciclismo", zone: "Z2", sesionTipoId: "3" },
    ];
    const r = scheduleWeek(s3, { pinnedDays: s3.map((s, i) => exact(s, 1, i)) });
    expect(r.days.find((d) => d.day === 1)!.sessions).toEqual(s3);
    expect(r.warnings).toEqual([]);
  });

  it("los 7 días con entreno se respetan (decisión 12: no se quita ninguno)", () => {
    const s7: S[] = [1, 2, 3, 4, 5, 6, 7].map((d) => ({ discipline: "carrera", zone: "Z2", sesionTipoId: `d${d}` }));
    const r = scheduleWeek(s7, { pinnedDays: s7.map((s, i) => exact(s, i + 1)) });
    expect(s7.map((s) => dayOf(r, s))).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("dos largas del mismo deporte van cada una a su día; y la larga de natación existe (decisión 14, H1, H2)", () => {
    const sab: S = { discipline: "ciclismo", zone: "Z2", isLong: true, sesionTipoId: "sab" };
    const dom: S = { discipline: "ciclismo", zone: "Z2", isLong: true, sesionTipoId: "dom" };
    const nado: S = { discipline: "natacion", zone: "Z2", isLong: true, sesionTipoId: "nado" };
    const r = scheduleWeek([sab, dom, nado], { pinnedDays: [exact(sab, 6), exact(dom, 7), exact(nado, 1)] });
    expect([dayOf(r, sab), dayOf(r, dom), dayOf(r, nado)]).toEqual([6, 7, 1]);
    expect(r.warnings).toEqual([]);
  });

  it("las guardas NO se relajan: día no disponible, sin piscina, víspera y transición ceden con aviso", () => {
    const fuera: S = { discipline: "carrera", zone: "Z2", sesionTipoId: "fuera" };
    const sinPiscina: S = { discipline: "natacion", zone: "Z2", allowedDays: [1, 3], sesionTipoId: "pisc" };
    const enVispera: S = { discipline: "ciclismo", zone: "Z4", sesionTipoId: "visp" };
    const enTransicion: S = { discipline: "carrera", zone: "Z5", sesionTipoId: "trans" };
    const r = scheduleWeek([fuera, sinPiscina, enVispera, enTransicion], {
      availableDays: [1, 2, 3, 4, 5, 6],
      shieldedDays: [6],
      softDays: [5],
      pinnedDays: [exact(fuera, 7), exact(sinPiscina, 2), exact(enVispera, 6), exact(enTransicion, 5)],
    });
    expect(dayOf(r, fuera)).not.toBe(7);
    expect(dayOf(r, sinPiscina)).not.toBe(2);
    expect(dayOf(r, enVispera)).not.toBe(6);
    expect(dayOf(r, enTransicion)).not.toBe(5);
    expect(r.warnings.filter((w) => w.includes("mini semana del bloque"))).toHaveLength(4);
  });

  it("lo que la Foto trae de más va con la heurística y no pisa sus días con otra dura", () => {
    const suya: S = { discipline: "ciclismo", zone: "Z4", sesionTipoId: "suya" };
    const deMas: S = { discipline: "carrera", zone: "Z5" };
    const r = scheduleWeek([suya, deMas], { pinnedDays: [exact(suya, 3)] });
    expect(dayOf(r, suya)).toBe(3);
    expect(dayOf(r, deMas)).not.toBe(3);
  });

  it("sin pines exactos, el mismo resultado que antes (decisión 17)", () => {
    const sessions = [sess("carrera", "Z4"), sess("carrera", "Z2"), sess("ciclismo", "Z5"), sess("natacion", "Z2")];
    const a = scheduleWeek(sessions.map((s) => ({ ...s })));
    const b = scheduleWeek(sessions.map((s) => ({ ...s })), { pinnedDays: [] });
    expect(b).toEqual(a);
  });
});

describe("countPlacementBreaches — lo que puso su mini semana (F6)", () => {
  it("dos duras de deportes distintos fijadas por él no cuentan; del mismo deporte, sí", () => {
    const distintas = countPlacementBreaches([
      { discipline: "ciclismo", zone: "Z4", day: 2, fijadaPorLaMiniSemana: true },
      { discipline: "natacion", zone: "Z6", day: 2, fijadaPorLaMiniSemana: true },
    ]);
    expect(distintas.twoHardSameDay).toBe(0);
    const mismas = countPlacementBreaches([
      { discipline: "carrera", zone: "Z4", day: 2, fijadaPorLaMiniSemana: true },
      { discipline: "carrera", zone: "Z5", day: 2, fijadaPorLaMiniSemana: true },
    ]);
    expect(mismas.twoHardSameDay).toBe(1);
  });

  it("tres sesiones suyas en un día no pasan el tope; con una del motor encima, sí", () => {
    const tres = [1, 2, 3].map(() => ({ discipline: "carrera", zone: "Z2", day: 1, fijadaPorLaMiniSemana: true }));
    expect(countPlacementBreaches(tres).overCapacity).toBe(0);
    expect(countPlacementBreaches([...tres, { discipline: "natacion", zone: "Z2", day: 1 }]).overCapacity).toBe(1);
  });
});
