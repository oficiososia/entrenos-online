import { describe, expect, it } from "vitest";

import type { EstructuraGuardada } from "./cambios-de-bloques";
import { formaDeLasVecinas } from "./forma-de-las-vecinas";
import { pasadoDesdeConLaAnterior } from "./fuente-del-atleta-queries";
import { SIN_MEZCLAS } from "./fuente";
import type { TemporadaVecina } from "./temporadas-vecinas";

/** La temporada de antes: dos semanas de «Base» que acaban el 1-nov. */
const ANTES: TemporadaVecina = {
  id: "p25",
  inicio: "2026-10-19",
  fin: "2026-11-01",
  guardado: {
    inicio: "2026-10-19",
    fin: "2026-11-01",
    bloques: [{ id: "m1", inicio: "2026-10-19", fin: "2026-11-01", phase_code: null, objetivo: "Base", horas: null, tipos: {} }],
    semanas: [
      { id: "w1", lunes: "2026-10-19", mesocycle_id: "m1", microcycle_type: "CARGA", huecos: 0 },
      { id: "w2", lunes: "2026-10-26", mesocycle_id: "m1", microcycle_type: "REC", huecos: 0, horas_a_mano: 6 },
    ],
  } as unknown as EstructuraGuardada,
};

/** La de después (futura): una semana. */
const DESPUES: TemporadaVecina = {
  id: "p27",
  inicio: "2027-11-01",
  fin: "2027-11-07",
  guardado: {
    inicio: "2027-11-01",
    fin: "2027-11-07",
    bloques: [{ id: "m9", inicio: "2027-11-01", fin: "2027-11-07", phase_code: null, objetivo: null, horas: null, tipos: {} }],
    semanas: [{ id: "w9", lunes: "2027-11-01", mesocycle_id: "m9", microcycle_type: "CARGA", huecos: 0 }],
  } as unknown as EstructuraGuardada,
};

const MEZCLAS = SIN_MEZCLAS;
const GRUPO = { horas: 10, horasMaximas: null, ciclo: 3, forma: null, colocada: null };

/** Su serie real del 12-oct al 9-nov (CTL 45 plano), con el ancla el 10-nov. */
const pasado = Array.from({ length: 29 }, (_, i) => {
  const d = new Date(Date.UTC(2026, 9, 12 + i)).toISOString().slice(0, 10);
  return { fecha: d, ctl: 45, atl: 40 };
});
const ANCLA = { fecha: "2026-11-10", ctl: 45, atl: 40, pasado };

describe("formaDeLasVecinas", () => {
  it("las horas de sus semanas, de SUS bloques (y las de a mano); sin serie real, CTL y TSB null", () => {
    const f = formaDeLasVecinas({ vecinas: [ANTES], atleta: null, grupo: GRUPO, carrerasDelGrupo: [], mezclasPorBanda: MEZCLAS, ciclo: 3 });
    expect([...f.keys()]).toEqual(["2026-10-19", "2026-10-26"]);
    expect(f.get("2026-10-19")!.horas_total).toBeGreaterThan(0);
    expect(f.get("2026-10-26")!.horas_total).toBe(6);
    expect(f.get("2026-10-19")!.ctl).toBeNull();
    expect(f.get("2026-10-19")!.tsb).toBeNull();
  });

  it("con la serie real que trae el ancla, el CTL y el TSB REALES de la temporada pasada", () => {
    const f = formaDeLasVecinas({
      vecinas: [ANTES],
      atleta: null,
      grupo: { ...GRUPO, forma: ANCLA },
      carrerasDelGrupo: [],
      mezclasPorBanda: MEZCLAS,
      ciclo: 3,
    });
    expect(f.get("2026-10-19")).toMatchObject({ ctl: 45, tsb: 5 });
  });

  it("la de después NO enseña CTL previsto (sería inventado): solo sus horas", () => {
    const f = formaDeLasVecinas({
      vecinas: [DESPUES],
      atleta: null,
      grupo: { ...GRUPO, forma: ANCLA },
      carrerasDelGrupo: [],
      mezclasPorBanda: MEZCLAS,
      ciclo: 3,
    });
    expect(f.get("2027-11-01")!.horas_total).toBeGreaterThan(0);
    expect(f.get("2027-11-01")!.ctl).toBeNull();
  });
});

describe("pasadoDesdeConLaAnterior", () => {
  const planes = [
    { id: "p26", start_date: "2026-11-02", end_date: "2027-10-31" },
    { id: "p25", start_date: "2025-11-03", end_date: "2026-11-01" },
    { id: "p24", start_date: "2024-11-04", end_date: "2025-11-02" },
  ];
  it("con temporada justo antes, desde su inicio menos una semana", () => {
    expect(pasadoDesdeConLaAnterior("2026-10-18", planes, planes[0]!)).toBe("2025-10-27");
  });
  it("sin anterior (o sin plan), lo de siempre", () => {
    expect(pasadoDesdeConLaAnterior("2024-10-28", planes, planes[2]!)).toBe("2024-10-28");
    expect(pasadoDesdeConLaAnterior("2026-10-18", planes, null)).toBe("2026-10-18");
  });
});
