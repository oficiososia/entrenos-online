import { describe, expect, it } from "vitest";

import {
  formatHoras,
  resumenSemanaPrevista,
  resumenesPrevistosPorMicrociclo,
  type DisciplinaDeLaFoto,
  type SemanaConPlanPrevisto,
} from "./resumen-semana-prevista";

const DISCIPLINAS: DisciplinaDeLaFoto[] = [
  { code: "carrera", name: "Carrera", order_index: 3 },
  { code: "natacion", name: "Natación", order_index: 1 },
  { code: "ciclismo", name: "Ciclismo", order_index: 2 },
];

function semana(over: Partial<SemanaConPlanPrevisto> = {}): SemanaConPlanPrevisto {
  return {
    microcycle_id: "mc-1",
    week_start: "2026-09-07",
    microcycle_type: "CARGA",
    plan_volume_by_discipline: {},
    zone_targets: [],
    ...over,
  };
}

describe("Lo que una semana prevista SÍ tiene", () => {
  it("ordena las disciplinas por el orden del catálogo, no por el del objeto", () => {
    const r = resumenSemanaPrevista(
      semana({
        plan_volume_by_discipline: {
          carrera: { planned_duration_s: 3600, planned_sessions_count: 2 },
          natacion: { planned_duration_s: 5400, planned_sessions_count: 3 },
          ciclismo: { planned_duration_s: 7200, planned_sessions_count: 2 },
        },
      }),
      DISCIPLINAS,
    );
    expect(r.volumen.map((v) => v.code)).toEqual(["natacion", "ciclismo", "carrera"]);
    expect(r.volumen[0].label).toBe("Natación");
    expect(r.segundosTotales).toBe(3600 + 5400 + 7200);
  });

  it("las disciplinas sin volumen no aparecen: la lista dice lo que hay", () => {
    const r = resumenSemanaPrevista(
      semana({
        plan_volume_by_discipline: {
          natacion: { planned_duration_s: 3600, planned_sessions_count: 2 },
          carrera: { planned_duration_s: 0, planned_sessions_count: null },
          ciclismo: { planned_duration_s: null, planned_sessions_count: null },
        },
      }),
      DISCIPLINAS,
    );
    expect(r.volumen.map((v) => v.code)).toEqual(["natacion"]);
  });

  it("cae al respaldo COMPUTADO cuando la celda no trae dato propio", () => {
    const r = resumenSemanaPrevista(
      semana({
        plan_volume_by_discipline: {},
        plan_volume_computed_by_discipline: {
          ciclismo: { duration_s: 7200, sessions_count: 2 },
        },
      }),
      DISCIPLINAS,
    );
    expect(r.volumen).toHaveLength(1);
    expect(r.volumen[0]).toMatchObject({ code: "ciclismo", segundos: 7200, sesiones: 2 });
  });

  it("el dato propio manda sobre el computado", () => {
    const r = resumenSemanaPrevista(
      semana({
        plan_volume_by_discipline: {
          ciclismo: { planned_duration_s: 1800, planned_sessions_count: 1 },
        },
        plan_volume_computed_by_discipline: {
          ciclismo: { duration_s: 7200, sessions_count: 9 },
        },
      }),
      DISCIPLINAS,
    );
    expect(r.volumen[0].segundos).toBe(1800);
    expect(r.volumen[0].sesiones).toBe(1);
  });

  it("las zonas van de mayor a menor % y se descartan las de 0", () => {
    const r = resumenSemanaPrevista(
      semana({
        zone_targets: [
          { zone_code: "Z4", target_pct: 10 },
          { zone_code: "Z1", target_pct: 0 },
          { zone_code: "Z2", target_pct: 70 },
          { zone_code: "Z3", target_pct: 20 },
        ],
      }),
      DISCIPLINAS,
    );
    expect(r.zonas.map((z) => z.code)).toEqual(["Z2", "Z3", "Z4"]);
  });

  it("marca el tipo derivado para no atribuirle al coach lo que no guardó", () => {
    const derivado = resumenSemanaPrevista(
      semana({ microcycle_type: "REC", microcycle_type_is_derived: true }),
      DISCIPLINAS,
    );
    expect(derivado.tipo).toBe("REC");
    expect(derivado.tipoDerivado).toBe(true);
    expect(resumenSemanaPrevista(semana(), DISCIPLINAS).tipoDerivado).toBe(false);
  });
});

describe("`tieneContenido` — la mentira simétrica", () => {
  it("es false cuando la semana no tiene ni volumen ni zonas ni tipo", () => {
    const r = resumenSemanaPrevista(
      semana({ microcycle_type: null, plan_volume_by_discipline: {}, zone_targets: [] }),
      DISCIPLINAS,
    );
    expect(r.tieneContenido).toBe(false);
  });

  it("basta con una de las tres cosas", () => {
    expect(
      resumenSemanaPrevista(semana({ microcycle_type: "CARGA" }), DISCIPLINAS)
        .tieneContenido,
    ).toBe(true);
    expect(
      resumenSemanaPrevista(
        semana({
          microcycle_type: null,
          zone_targets: [{ zone_code: "Z2", target_pct: 80 }],
        }),
        DISCIPLINAS,
      ).tieneContenido,
    ).toBe(true);
  });
});

describe("Indexado por microciclo y formato", () => {
  it("`resumenesPrevistosPorMicrociclo` indexa por id", () => {
    const mapa = resumenesPrevistosPorMicrociclo(
      [semana({ microcycle_id: "a" }), semana({ microcycle_id: "b" })],
      DISCIPLINAS,
    );
    expect(Object.keys(mapa).sort()).toEqual(["a", "b"]);
    expect(mapa.b.microcycleId).toBe("b");
  });

  it("formatHoras redondea a minutos y rellena", () => {
    expect(formatHoras(18000)).toBe("5:00");
    expect(formatHoras(5400)).toBe("1:30");
    expect(formatHoras(300)).toBe("0:05");
    expect(formatHoras(0)).toBe("0:00");
  });
});
