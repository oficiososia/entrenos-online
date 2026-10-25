import { describe, expect, it } from "vitest";

import { diaIso, huecosComunes } from "./comun-al-grupo";
import type { SesionPlanificada } from "./planificadas-al-calendario";

const s = (workout_day: string, tipo: string, descripcion: string, h = 0.5, titulo = ""): SesionPlanificada => ({
  workout_day,
  tipo,
  titulo,
  descripcion,
  duracion_planificada_h: h,
});

describe("diaIso", () => {
  it("lunes = 1, domingo = 7", () => {
    expect(diaIso("2026-10-19")).toBe(1);
    expect(diaIso("2026-10-25")).toBe(7);
  });
});

describe("huecosComunes", () => {
  it("igual en los dos → común; el otro no la tiene → solo de la referencia; otro texto → difiere (va la de la referencia)", () => {
    const g = [s("2026-10-05", "Run", "", 0.5), s("2026-10-07", "Run", "16'Z1 4x40\" PROG"), s("2026-10-11", "Run", "20'Z1 4x4'Z4/2' 10'Z1")];
    const i = [s("2026-10-05", "Run", "", 0.5), s("2026-10-07", "Run", "", 0.716)];
    const h = huecosComunes(g, i);
    expect(h.map((x) => [x.fecha, x.categoria])).toEqual([
      ["2026-10-05", "comun"],
      ["2026-10-07", "difiere"],
      ["2026-10-11", "solo_referencia"],
    ]);
    expect(h[1]).toMatchObject({ dia: 3, disciplina: "carrera", titulo: "Carrera\n16'Z1 4x40\" PROG", duracionS: 1800 });
  });

  it("la fuerza va al gimnasio, con el texto «Fuerza · …» del Libre", () => {
    const f = s("2026-10-05", "Strength", "Trabajo acumulado: Cargada", 0.75, "3 x 8 (20) ~65% 1RM. R:1m30");
    const [h] = huecosComunes([f], [f]);
    expect(h).toMatchObject({ categoria: "comun", disciplina: "gimnasio", titulo: "Fuerza · 3 x 8 (20) ~65% 1RM. R:1m30\nTrabajo acumulado: Cargada" });
  });

  it("lo que solo tiene el otro no sale; dos sesiones iguales del otro no se reutilizan", () => {
    const g = [s("2026-10-05", "Bike", "", 1.5), s("2026-10-05", "Bike", "", 1.5)];
    const i = [s("2026-10-05", "Bike", "", 1.5), s("2026-10-12", "Bike", "", 1.5)];
    expect(huecosComunes(g, i).map((x) => x.categoria)).toEqual(["comun", "solo_referencia"]);
  });
});

describe("huecosComunes · la distancia de TP", () => {
  it("el hueco lleva los metros planificados en TP (y sin ellos, null)", () => {
    const conMetros: SesionPlanificada = { ...s("2026-10-08", "Swim", "10x100 Z2"), distancia_planificada_m: 3000 };
    const [h1, h2] = huecosComunes([conMetros, s("2026-10-09", "Run", "40'Z1")], []);
    expect(h1).toMatchObject({ disciplina: "natacion", distanciaM: 3000 });
    expect(h2!.distanciaM).toBeNull();
  });
});
