import { describe, expect, it } from "vitest";

import { propuestaDeMover, queHacerConLaCarrera, semanasQueSeMovio } from "./ancla";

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
