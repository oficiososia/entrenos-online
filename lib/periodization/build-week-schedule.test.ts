import { describe, it, expect } from "vitest";
import { buildWeekSchedule, type ZoneCount } from "./build-week-schedule";
import { isHardZone } from "./session-scheduler";
import type { SesionTipo } from "./mini-semana";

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

  // ── LA LARGA ES Z1 — decisión del entrenador (2026-08-29) ────────────────
  // Antes esto era al revés (`aerobic.find(Z2) ?? aerobic[0]`) y NINGÚN test lo
  // sujetaba, así que la preferencia podía volver a darse la vuelta sin que
  // nada se pusiera rojo. La medición: en 129 semanas suyas (bici 64, carrera
  // 65) la sesión MÁS LARGA de la semana no es una Z2 pura ni una sola vez; la
  // Z1 es la primera entre las que llevan zona escrita (bici 15/35 = 43 %).
  it("teniendo Z1 y Z2, la larga se marca en Z1 — no en Z2", () => {
    const conLasDos: ZoneCount[] = [
      { discipline: "ciclismo", zone: "Z1", count: 2 },
      { discipline: "ciclismo", zone: "Z2", count: 2 },
      { discipline: "carrera", zone: "Z1", count: 2 },
      { discipline: "carrera", zone: "Z2", count: 2 },
    ];
    const { sessions } = buildWeekSchedule({ zoneCounts: conLasDos, phase: "base", levelN: 6 });
    const largas = sessions.filter((s) => s.isLong);
    expect(largas.length).toBe(2);
    for (const l of largas) expect(l.zone).toBe("Z1");
  });

  // ── LA FUNCIÓN VIAJA EN EL ENCARGO ──────────────────────────────────────
  // Las cuatro funciones ya se calculaban y se perdían al bajar al catálogo,
  // porque viajaban DENTRO de `objectiveCode` (que degrada: esos códigos no
  // existen en `objectives`). Ahora van en su propio campo y sobreviven.
  it("cada sesión de base lleva su función; las de calidad la llevan a null", () => {
    const { sessions } = buildWeekSchedule({ zoneCounts: baseWeek, phase: "base", levelN: 6 });

    const largas = sessions.filter((s) => s.isLong);
    expect(largas.length).toBeGreaterThan(0);
    for (const l of largas) expect(l.baseFunction).toBe("salida_larga");

    const z1 = sessions.filter((s) => s.zone === "Z1" && !s.isLong);
    expect(z1.length).toBeGreaterThan(0);
    for (const s of z1) expect(s.baseFunction).toBe("recuperacion");

    const z2 = sessions.filter((s) => s.zone === "Z2" && !s.isLong);
    expect(z2.length).toBeGreaterThan(0);
    for (const s of z2) expect(s.baseFunction).toBe("base_aerobica");

    const calidad = sessions.filter((s) => s.zone === "Z4" || s.zone === "Z5");
    expect(calidad.length).toBeGreaterThan(0);
    for (const s of calidad) expect(s.baseFunction).toBeNull();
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

describe("buildWeekSchedule — con la MINI SEMANA del bloque (F6, §5.1)", () => {
  const st = (p: Partial<SesionTipo> & Pick<SesionTipo, "id" | "dia" | "disciplina" | "tipo">): SesionTipo => ({
    orden: 0,
    zonas: [],
    caracter: null,
    duracionS: null,
    nota: null,
    ...p,
  });
  // Su ejemplo: «lunes suave largo nadando y carrera fácil; martes series bici Z4 con nadar Z6».
  const mini: SesionTipo[] = [
    st({ id: "lun-nado", dia: 1, orden: 0, disciplina: "natacion", tipo: "larga", zonas: ["Z2"] }),
    st({ id: "lun-carrera", dia: 1, orden: 1, disciplina: "carrera", tipo: "suave", zonas: ["Z1"] }),
    st({ id: "mar-bici", dia: 2, orden: 0, disciplina: "ciclismo", tipo: "series", zonas: ["Z4"], caracter: "base" }),
    st({ id: "mar-nado", dia: 2, orden: 1, disciplina: "natacion", tipo: "series", zonas: ["Z6"], caracter: "especifico" }),
  ];
  const foto: ZoneCount[] = [
    { discipline: "natacion", zone: "Z2", count: 1 },
    { discipline: "natacion", zone: "Z6", count: 1 },
    { discipline: "carrera", zone: "Z1", count: 1 },
    { discipline: "ciclismo", zone: "Z4", count: 1 },
  ];

  it("cada sesión a SU día y en su orden; martes bici Z4 + nado Z6 juntos (H4, H5)", () => {
    const r = buildWeekSchedule({ zoneCounts: foto, phase: "build", levelN: 5, miniSemana: mini });
    const dia = (d: number) => r.days.find((x) => x.day === d)!.sessions.map((s) => s.sesionTipoId);
    expect(dia(1)).toEqual(["lun-nado", "lun-carrera"]);
    expect(dia(2)).toEqual(["mar-bici", "mar-nado"]);
    expect(r.warnings).toEqual([]);
  });

  it("la larga es la que él marcó, aunque sea de natación y aunque bici/carrera no tengan (H1, H3)", () => {
    const r = buildWeekSchedule({ zoneCounts: foto, phase: "build", levelN: 5, miniSemana: mini });
    const largas = r.sessions.filter((s) => s.isLong);
    expect(largas.map((s) => s.sesionTipoId)).toEqual(["lun-nado"]);
    expect(largas[0]).toMatchObject({ objectiveCode: "salida_larga", baseFunction: "salida_larga" });
  });

  it("el objetivo de las series sale de SU carácter, no de la fase del bloque", () => {
    const r = buildWeekSchedule({ zoneCounts: foto, phase: "build", levelN: 5, miniSemana: mini });
    const de = (id: string) => r.sessions.find((s) => s.sesionTipoId === id)!;
    expect(de("mar-bici").objectiveCode).toBe("desarrollo_progresion"); // base, en un bloque de construcción
    expect(de("mar-nado").objectiveCode).toBe("desarrollo_generico"); // específico
  });

  it("los pines de la temporada no rigen en los deportes de los que habla; en los demás, sí", () => {
    const soloBici = [st({ id: "b", dia: 3, disciplina: "ciclismo", tipo: "series", zonas: ["Z4"] })];
    const r = buildWeekSchedule({
      zoneCounts: [
        { discipline: "ciclismo", zone: "Z4", count: 1 },
        { discipline: "carrera", zone: "Z4", count: 1 },
      ],
      levelN: 5,
      miniSemana: soloBici,
      pinnedDays: [
        { discipline: "ciclismo", kind: "hard", dayOfWeek: 5 },
        { discipline: "carrera", kind: "hard", dayOfWeek: 6 },
      ],
    });
    const diaDe = (disc: string) => r.days.find((d) => d.sessions.some((s) => s.discipline === disc))!.day;
    expect(diaDe("ciclismo")).toBe(3); // su mini semana, no el viernes de la temporada
    expect(diaDe("carrera")).toBe(6); // la carrera no está en su mini semana: la temporada manda
  });

  it("sin mini semana, exactamente como antes (decisión 17)", () => {
    const input = { zoneCounts: foto, phase: "build", levelN: 5 };
    expect(buildWeekSchedule({ ...input, miniSemana: null })).toEqual(buildWeekSchedule(input));
  });
});
