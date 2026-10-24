import { describe, expect, it } from "vitest";

import { bloquesConSemanas, nivelesCompletos, semanasDelPlanEnElMes, semanasEnEsqueleto, tramosDelMes } from "./semanas-del-atleta";
import type { EstructuraGuardada } from "./cambios-de-bloques";
import type { SemanaConAsignaciones } from "@/lib/periodization/asignaciones-de-semanas-queries";

function bloque(id: string, inicio: string, fin: string): EstructuraGuardada["bloques"][number] {
  return { id, inicio, fin, phase_code: "base", objetivo: null, horas: null, tipos: {} };
}

function semana(id: string, mesocycle_id: string, week_start: string): SemanaConAsignaciones {
  return { id, mesocycle_id, week_start, notes: null, target_tss: null, microcycle_type: null, assignments: [] };
}

describe("bloquesConSemanas", () => {
  const bloques = [bloque("b1", "2026-10-19", "2026-11-01"), bloque("b2", "2026-11-02", "2026-11-15")];

  it("pone cada semana en su bloque, por fecha, y quita el id del bloque de la semana", () => {
    const r = bloquesConSemanas(bloques, [
      semana("s3", "b2", "2026-11-02"),
      semana("s2", "b1", "2026-10-26"),
      semana("s1", "b1", "2026-10-19"),
    ]);
    expect(r.map((b) => b.id)).toEqual(["b1", "b2"]);
    expect(r[0]!.microcycles.map((s) => s.id)).toEqual(["s1", "s2"]);
    expect(r[1]!.microcycles.map((s) => s.id)).toEqual(["s3"]);
    expect("mesocycle_id" in r[0]!.microcycles[0]!).toBe(false);
  });

  it("las fechas del bloque son las del mapa", () => {
    const r = bloquesConSemanas(bloques, []);
    expect(r[0]).toMatchObject({ start_date: "2026-10-19", end_date: "2026-11-01", microcycles: [] });
  });

  it("una semana de un bloque que el mapa no tiene no se pinta", () => {
    const r = bloquesConSemanas(bloques, [semana("x", "otro", "2026-10-19")]);
    expect(r.flatMap((b) => b.microcycles)).toEqual([]);
  });
});

describe("nivelesCompletos", () => {
  it("quita las disciplinas sin nivel", () => {
    expect(nivelesCompletos({ natacion: 5, ciclismo: undefined, carrera: 3 })).toEqual({ natacion: 5, carrera: 3 });
  });
});

describe("semanasDelPlanEnElMes — las que se leen enteras", () => {
  const guardadas = [
    { id: "s0", lunes: "2026-09-21" },
    { id: "s1", lunes: "2026-09-28" },
    { id: "s2", lunes: "2026-10-05" },
    { id: "s3", lunes: "2026-10-26" },
    { id: "s4", lunes: "2026-11-02" },
  ];

  it("octubre: también las partidas con septiembre (28-sep) y noviembre (26-oct)", () => {
    expect(semanasDelPlanEnElMes(guardadas, "2026-10").map((s) => s.id)).toEqual(["s1", "s2", "s3"]);
  });

  it("noviembre empieza en domingo: la del 26-oct es suya también", () => {
    expect(semanasDelPlanEnElMes(guardadas, "2026-11").map((s) => s.id)).toEqual(["s3", "s4"]);
  });

  it("un mes sin semanas del plan: ninguna", () => {
    expect(semanasDelPlanEnElMes(guardadas, "2027-01")).toEqual([]);
  });
});

describe("semanasEnEsqueleto — solo las semanas del mes abierto viajan enteras", () => {
  const guardadas: EstructuraGuardada["semanas"] = [
    { id: "s1", lunes: "2026-10-19", mesocycle_id: "b1", microcycle_type: "CARGA", huecos: 0 },
    { id: "s2", lunes: "2026-10-26", mesocycle_id: "b1", microcycle_type: "REC", huecos: 0 },
  ];

  it("la leída va entera; las demás, con su id, fecha y tipo y sin asignaciones", () => {
    const abierta = { ...semana("s2", "b1", "2026-10-26"), notes: "viaje", assignments: [{ id: "a1" } as never] };
    const r = semanasEnEsqueleto(guardadas, [abierta]);
    expect(r).toHaveLength(2);
    expect(r[0]).toEqual({ id: "s1", mesocycle_id: "b1", week_start: "2026-10-19", notes: null, target_tss: null, microcycle_type: "CARGA", assignments: [] });
    expect(r[1]).toBe(abierta);
  });

  it("sin semana leída, todas en esqueleto", () => {
    expect(semanasEnEsqueleto(guardadas, []).every((s) => s.assignments.length === 0)).toBe(true);
  });
});

describe("tramosDelMes — el mes que cruza el 1-nov, cada semana con su plan", () => {
  it("noviembre de 2026: la del 26-oct es de la temporada de antes; las demás, del abierto", () => {
    const abierto = new Set(["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23"]);
    const antes = new Set(["2026-10-19", "2026-10-26"]);
    expect(tramosDelMes(["2026-10-26", "2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"], [abierto, antes])).toEqual([
      { fuente: 1, lunes: ["2026-10-26"] },
      { fuente: 0, lunes: ["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23"] },
      { fuente: null, lunes: ["2026-11-30"] },
    ]);
  });

  it("si dos la tuvieran, manda el abierto (el primero)", () => {
    expect(tramosDelMes(["2026-11-02"], [new Set(["2026-11-02"]), new Set(["2026-11-02"])])).toEqual([{ fuente: 0, lunes: ["2026-11-02"] }]);
  });
});
