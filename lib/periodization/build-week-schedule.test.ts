import { describe, it, expect } from "vitest";
import { buildWeekSchedule, type ZoneCount } from "./build-week-schedule";
import { isHardZone } from "./session-scheduler";

const baseWeek: ZoneCount[] = [
  { discipline: "carrera", zone: "Z1", count: 2 },
  { discipline: "carrera", zone: "Z2", count: 1 },
  { discipline: "carrera", zone: "Z4", count: 1 },
  { discipline: "ciclismo", zone: "Z1", count: 2 },
  { discipline: "ciclismo", zone: "Z2", count: 1 },
  { discipline: "ciclismo", zone: "Z5", count: 1 },
  { discipline: "natacion", zone: "Z1", count: 2 },
  { discipline: "natacion", zone: "Z2", count: 1 },
];

describe("buildWeekSchedule", () => {
  it("deriva el objetivo exacto de cada sesión", () => {
    const { sessions } = buildWeekSchedule({ zoneCounts: baseWeek, phase: "base", levelN: 6 });
    for (const s of sessions) {
      expect(s.objectiveCode).toBeTruthy();
      expect(s.levelN).toBe(6);
      expect(s.label).toBeTruthy();
    }
    // Una sesión Z1/Z2 de bici y otra de carrera son la larga.
    const longs = sessions.filter((s) => s.isLong);
    expect(longs.map((s) => s.discipline).sort()).toEqual(["carrera", "ciclismo"]);
    for (const l of longs) expect(l.objectiveCode).toBe("salida_larga");
    // La larga cae en zona aeróbica (Z1 o Z2).
    for (const l of longs) expect(["Z1", "Z2"]).toContain(l.zone);
  });

  it("Z1 no-largo → recuperación; Z2 no-largo → base aeróbica; Z4/Z5 → calidad", () => {
    const { sessions } = buildWeekSchedule({ zoneCounts: baseWeek, phase: "base", levelN: 6 });

    // Los tres grupos tienen que EXISTIR: los bucles de abajo con cero
    // iteraciones dejaban el test verde sin comprobar nada.
    const rec = sessions.filter((s) => s.zone === "Z1" && !s.isLong);
    expect(rec.length).toBeGreaterThan(0);
    for (const s of rec) expect(s.objectiveCode).toBe("recuperacion");

    // La cláusula "Z2 no-largo → base aeróbica" del nombre no se comprobaba en
    // ninguna línea: no existía el filtro de Z2.
    const base = sessions.filter((s) => s.zone === "Z2" && !s.isLong);
    expect(base.length).toBeGreaterThan(0);
    for (const s of base) expect(s.objectiveCode).toBe("base_aerobica");

    const q = sessions.filter((s) => s.zone === "Z4" || s.zone === "Z5");
    expect(q.length).toBeGreaterThan(0);
    for (const s of q) expect(s.objectiveCode).toBe("desarrollo_progresion"); // fase base
  });

  it("programa respetando las reglas (nunca dos duras el mismo día)", () => {
    const { days } = buildWeekSchedule({
      zoneCounts: baseWeek,
      phase: "base",
      levelN: 6,
      availableDays: [1, 2, 3, 4, 5, 6, 7],
    });
    const hardPerDay = days.map((d) => d.sessions.filter((s) => isHardZone(s.zone)).length);
    expect(Math.max(...hardPerDay)).toBeLessThanOrEqual(1);
    // La larga en finde.
    const longDay = days.find((d) => d.sessions.some((s) => s.isLong));
    if (longDay) expect(longDay.day).toBeGreaterThanOrEqual(6);
  });

  it("si una disciplina larga solo tiene Z1, la larga va en Z1 (Ironman)", () => {
    const onlyZ1: ZoneCount[] = [
      { discipline: "ciclismo", zone: "Z1", count: 3 },
      { discipline: "carrera", zone: "Z2", count: 2 },
    ];
    const { sessions } = buildWeekSchedule({ zoneCounts: onlyZ1, phase: "base", levelN: 6 });
    const bikeLong = sessions.find((s) => s.discipline === "ciclismo" && s.isLong)!;
    expect(bikeLong.zone).toBe("Z1");
    expect(bikeLong.objectiveCode).toBe("salida_larga");
  });
});

// ---------------------------------------------------------------------------
// poolDays — F1 · LESIÓN/MATERIAL (días de piscina de la ficha del atleta)
// ---------------------------------------------------------------------------

describe("buildWeekSchedule — poolDays (días de piscina)", () => {
  it("las sesiones de NATACIÓN solo caen en días de piscina; el resto de disciplinas no lo nota", () => {
    const week: ZoneCount[] = [
      { discipline: "natacion", zone: "Z1", count: 2 },
      { discipline: "natacion", zone: "Z2", count: 1 },
      { discipline: "ciclismo", zone: "Z2", count: 1 },
    ];
    const { days } = buildWeekSchedule({
      zoneCounts: week,
      phase: "base",
      levelN: 6,
      availableDays: [1, 2, 3, 4, 5, 6, 7],
      poolDays: [2, 4],
    });
    const swimDays = days.filter((d) => d.sessions.some((s) => s.discipline === "natacion")).map((d) => d.day);
    for (const d of swimDays) expect([2, 4]).toContain(d);
    // Las 3 sesiones de nado caben en los 2 días de piscina (maxPerDay=2 por defecto).
    const totalSwim = days.reduce((n, d) => n + d.sessions.filter((s) => s.discipline === "natacion").length, 0);
    expect(totalSwim).toBe(3);
    // Ciclismo se coloca sin más restricción que sus días disponibles.
    const bikeDay = days.find((d) => d.sessions.some((s) => s.discipline === "ciclismo"))!.day;
    expect([1, 2, 3, 4, 5, 6, 7]).toContain(bikeDay);
  });

  it("sin poolDays (ausente/null): comportamiento IDÉNTICO al de antes — natación no lleva allowedDays", () => {
    const week: ZoneCount[] = [{ discipline: "natacion", zone: "Z2", count: 1 }];
    const a = buildWeekSchedule({ zoneCounts: week, phase: "base", levelN: 6, availableDays: [1, 2, 3, 4, 5] });
    const b = buildWeekSchedule({
      zoneCounts: week,
      phase: "base",
      levelN: 6,
      availableDays: [1, 2, 3, 4, 5],
      poolDays: null,
    });
    expect(a).toEqual(b);
  });

  it("poolDays FUERA de availableDays (conflicto de ficha) → el nado no se coloca, no inventa un día", () => {
    const week: ZoneCount[] = [{ discipline: "natacion", zone: "Z1", count: 1 }];
    const { days, warnings } = buildWeekSchedule({
      zoneCounts: week,
      phase: "base",
      levelN: 6,
      availableDays: [1, 2, 3],
      poolDays: [6, 7],
    });
    const totalSwim = days.reduce((n, d) => n + d.sessions.filter((s) => s.discipline === "natacion").length, 0);
    expect(totalSwim).toBe(0);
    expect(warnings.length).toBeGreaterThan(0);
  });
});
