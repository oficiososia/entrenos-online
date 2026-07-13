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
    const rec = sessions.filter((s) => s.zone === "Z1" && !s.isLong);
    for (const s of rec) expect(s.objectiveCode).toBe("recuperacion");
    const q = sessions.filter((s) => s.zone === "Z4" || s.zone === "Z5");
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
