import { describe, expect, it } from "vitest";

import {
  afinamientosQueOfrecer,
  carrerasAElegibles,
  frasesDeSemanas,
  planDeMover,
  propuestaDeMover,
  queHacerConLaCarrera,
  semanasQueSeMovio,
  type SemanaDelBloque,
} from "./ancla";

describe("semanasQueSeMovio", () => {
  it("cuenta semanas de lunes a lunes", () => {
    expect(semanasQueSeMovio("2027-05-23", "2027-06-06")).toBe(2);
    expect(semanasQueSeMovio("2027-05-23", "2027-05-17")).toBe(0);
    expect(semanasQueSeMovio("2027-05-23", "2027-05-09")).toBe(-2);
  });
});

describe("queHacerConLaCarrera", () => {
  it("la A anclada propone mover; B y C, afinamiento; sin ancla o sin cambio, nada", () => {
    expect(queHacerConLaCarrera({ prioridad: "A", esLaAncla: true, anclaFecha: "2027-05-23", carreraFecha: "2027-06-06" })).toEqual({
      tipo: "mover_bloques",
      semanas: 2,
    });
    expect(queHacerConLaCarrera({ prioridad: "B", esLaAncla: false, anclaFecha: null, carreraFecha: "2027-06-06" })).toEqual({ tipo: "afinamiento" });
    expect(queHacerConLaCarrera({ prioridad: "A", esLaAncla: false, anclaFecha: "2027-05-23", carreraFecha: "2027-06-06" })).toEqual({ tipo: "nada" });
    expect(queHacerConLaCarrera({ prioridad: "A", esLaAncla: true, anclaFecha: "2027-05-23", carreraFecha: "2027-05-20" })).toEqual({ tipo: "nada" });
  });
});

describe("propuestaDeMover", () => {
  const todas = [
    { id: "s0", lunes: "2026-12-07" },
    { id: "s1", lunes: "2026-12-21" },
    { id: "s2", lunes: "2026-12-28" },
    { id: "s3", lunes: "2027-01-04" },
  ];
  it("mueve las de hoy en adelante; respeta las pasadas y las protegidas", () => {
    const p = propuestaDeMover({ semanas: 2, todas, protegidas: new Set(["s2"]), hoy: "2026-12-20" });
    expect(p.mover).toEqual([
      { id: "s1", de: "2026-12-21", a: "2027-01-04" },
      { id: "s3", de: "2027-01-04", a: "2027-01-18" },
    ]);
    expect(p.respetadas.map((s) => s.id)).toEqual(["s0", "s2"]);
  });
  it("hacia atrás no propone dejar semanas antes de hoy", () => {
    const p = propuestaDeMover({ semanas: -2, todas, protegidas: new Set(), hoy: "2026-12-20" });
    expect(p.alPasado.map((s) => s.id)).toEqual(["s1"]);
    expect(p.mover).toEqual([
      { id: "s2", de: "2026-12-28", a: "2026-12-14" },
      { id: "s3", de: "2027-01-04", a: "2026-12-21" },
    ]);
  });
});

describe("planDeMover", () => {
  // Hoy domingo 20-dic-2026: la semana de hoy es la del lunes 14-dic.
  const HOY = "2026-12-20";
  const bloques = [
    { id: "B1", nombre: "Construcción", inicio: "2026-11-30", fin: "2026-12-27" },
    { id: "B2", nombre: "Específico", inicio: "2026-12-28", fin: "2027-01-24" },
  ];
  const semanasDelPlan: SemanaDelBloque[] = [
    { id: "a1", bloqueId: "B1", lunes: "2026-11-30" },
    { id: "a2", bloqueId: "B1", lunes: "2026-12-07" },
    { id: "a3", bloqueId: "B1", lunes: "2026-12-14" },
    { id: "a4", bloqueId: "B1", lunes: "2026-12-21" },
    { id: "b1", bloqueId: "B2", lunes: "2026-12-28" },
    { id: "b2", bloqueId: "B2", lunes: "2027-01-04" },
    { id: "b3", bloqueId: "B2", lunes: "2027-01-11" },
    { id: "b4", bloqueId: "B2", lunes: "2027-01-18" },
  ];
  const plan = { inicio: "2026-11-30", fin: "2027-01-24" };
  const base = { bloques, semanasDelPlan, plan, hoy: HOY, conSesiones: new Set<string>() };

  it("hacia delante: el bloque en curso gana las semanas, el siguiente se mueve entero", () => {
    const p = planDeMover({ ...base, semanas: 2, protegidas: new Set(["a3"]) });
    expect(p.puedeMover).toBe(true);
    expect(p.choques).toEqual([]);
    expect(p.mover.map((m) => `${m.id}:${m.a}`)).toEqual([
      "a4:2027-01-04",
      "b1:2027-01-11",
      "b2:2027-01-18",
      "b3:2027-01-25",
      "b4:2027-02-01",
    ]);
    expect(p.conRastro.map((s) => s.id)).toEqual(["a3"]);
    expect(p.pasadas.map((s) => s.id)).toEqual(["a1", "a2"]);
    expect(p.nuevas).toEqual([
      { bloqueId: "B1", lunes: "2026-12-21" },
      { bloqueId: "B1", lunes: "2026-12-28" },
    ]);
    expect(p.bloques).toEqual([
      { id: "B1", nombre: "Construcción", antes: { inicio: "2026-11-30", fin: "2026-12-27" }, despues: { inicio: "2026-11-30", fin: "2027-01-10" } },
      { id: "B2", nombre: "Específico", antes: { inicio: "2026-12-28", fin: "2027-01-24" }, despues: { inicio: "2027-01-11", fin: "2027-02-07" } },
    ]);
    expect(p.plan).toEqual({ inicio: "2026-11-30", fin: "2027-02-07" });
  });

  it("una semana con rastro en el camino es un choque: no se mueve nada", () => {
    const p = planDeMover({ ...base, semanas: 1, protegidas: new Set(["b1"]) });
    expect(p.puedeMover).toBe(false);
    expect(p.choques.join(" ")).toMatch(/28 dic/);
  });

  it("hacia atrás: la vacía que no cabe se quita; si tiene sesiones, choque", () => {
    const p = planDeMover({ ...base, semanas: -1, protegidas: new Set() });
    expect(p.quitadas.map((s) => s.id)).toEqual(["a3"]);
    expect(p.puedeMover).toBe(true);
    expect(p.bloques[0]).toEqual({
      id: "B1",
      nombre: "Construcción",
      antes: { inicio: "2026-11-30", fin: "2026-12-27" },
      despues: { inicio: "2026-11-30", fin: "2026-12-20" },
    });
    expect(p.nuevas).toEqual([]);
    expect(p.plan).toEqual({ inicio: "2026-11-30", fin: "2027-01-17" });

    const conSesiones = planDeMover({ ...base, semanas: -1, protegidas: new Set(), conSesiones: new Set(["a3"]) });
    expect(conSesiones.puedeMover).toBe(false);
    expect(conSesiones.choques[0]).toMatch(/tiene sesiones/);
  });

  it("hacia atrás, a la semana en curso: si una sesión caería en un día ya pasado, choque (M8)", () => {
    // a4 (21-dic) cae en la de hoy (14-dic); su sesión del martes 22 iría al martes 15, ya pasado.
    const pasado = planDeMover({ ...base, semanas: -1, protegidas: new Set(), fechasDeSesiones: new Map([["a4", ["2026-12-22", "2026-12-27"]]]) });
    expect(pasado.puedeMover).toBe(false);
    expect(pasado.choques.join(" ")).toMatch(/21 dic.*días ya pasados/);
    // Si solo tiene la del domingo 27 (→ domingo 20, hoy), se puede.
    const hoy = planDeMover({ ...base, semanas: -1, protegidas: new Set(), fechasDeSesiones: new Map([["a4", ["2026-12-27"]]]) });
    expect(hoy.puedeMover).toBe(true);
  });

  it("dos bloques que comparten frontera desde antes no son un choque", () => {
    const p = planDeMover({
      ...base,
      bloques: [
        { id: "B1", nombre: "Base", inicio: "2027-01-04", fin: "2027-01-18" },
        { id: "B2", nombre: "Pico", inicio: "2027-01-18", fin: "2027-01-31" },
      ],
      semanasDelPlan: [
        { id: "x1", bloqueId: "B1", lunes: "2027-01-04" },
        { id: "x2", bloqueId: "B1", lunes: "2027-01-11" },
        { id: "x3", bloqueId: "B1", lunes: "2027-01-18" },
        { id: "y1", bloqueId: "B2", lunes: "2027-01-18" },
        { id: "y2", bloqueId: "B2", lunes: "2027-01-25" },
      ],
      semanas: 3,
      protegidas: new Set(),
    });
    expect(p.choques).toEqual([]);
    expect(p.puedeMover).toBe(true);
  });
});

describe("lo que enseña la Temporada", () => {
  const carreras = [
    { carreraId: "c1", nombre: "Vieja", fecha: "2026-10-04", prioridad: "A" as const },
    { carreraId: "c2", nombre: "Vitoria", fecha: "2027-07-11", prioridad: "A" as const },
    { carreraId: "c3", nombre: "Logroño", fecha: "2027-01-10", prioridad: "B" as const },
    { carreraId: "c4", nombre: "Lejana", fecha: "2027-05-10", prioridad: "C" as const },
  ];
  it("elige entre las A de hoy en adelante, más la anclada", () => {
    expect(carrerasAElegibles(carreras, "2026-12-20", null).map((c) => c.carreraId)).toEqual(["c2"]);
    expect(carrerasAElegibles(carreras, "2026-12-20", "c1").map((c) => c.carreraId)).toEqual(["c1", "c2"]);
  });
  it("las B y C cercanas de la temporada ofrecen afinamiento con su semana", () => {
    expect(afinamientosQueOfrecer({ carreras, plan: { inicio: "2026-11-30", fin: "2027-07-18" }, hoy: "2026-12-20" })).toEqual([
      { carreraId: "c3", nombre: "Logroño", fecha: "2027-01-10", prioridad: "B", lunes: "2027-01-04" },
    ]);
  });
  it("dice hacia dónde", () => {
    expect(frasesDeSemanas(2)).toBe("2 semanas más tarde");
    expect(frasesDeSemanas(-1)).toBe("1 semana antes");
  });
});
