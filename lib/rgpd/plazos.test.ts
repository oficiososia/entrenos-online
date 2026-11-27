import { describe, expect, it } from "vitest";

import { DIAS_DATOS_DEL_ALTA, MESES_TRAS_LA_BAJA, limitesDeConservacion, limitesDePrepararCarrera, restarMeses } from "./plazos";

describe("plazos de conservación", () => {
  it("son los que decidió el responsable", () => {
    expect(MESES_TRAS_LA_BAJA).toBe(12);
    expect(DIAS_DATOS_DEL_ALTA).toBe(30);
  });

  it("la baja cuenta 12 meses de calendario y el alta 30 días", () => {
    const ahora = new Date("2026-11-01T03:30:00.000Z");
    const l = limitesDeConservacion(ahora);
    expect(l.bajaAntesDe.toISOString()).toBe("2025-11-01T03:30:00.000Z");
    expect(l.altaResueltaAntesDe.toISOString()).toBe("2026-10-02T03:30:00.000Z");
  });

  it("restar meses no se sale del mes (31-mar − 1 = 28-feb; bisiesto, 29)", () => {
    expect(restarMeses(new Date("2026-03-31T10:00:00Z"), 1).toISOString()).toBe("2026-02-28T10:00:00.000Z");
    expect(restarMeses(new Date("2024-03-31T10:00:00Z"), 1).toISOString()).toBe("2024-02-29T10:00:00.000Z");
    expect(restarMeses(new Date("2027-02-28T00:00:00Z"), 12).toISOString()).toBe("2026-02-28T00:00:00.000Z");
    expect(restarMeses(new Date("2026-01-15T00:00:00Z"), 13).toISOString()).toBe("2024-12-15T00:00:00.000Z");
  });

  it("los cortes caen siempre en el pasado (la RPC rechaza los de menos de un día)", () => {
    const ahora = new Date();
    const l = limitesDeConservacion(ahora);
    const unDia = 86_400_000;
    expect(ahora.getTime() - l.bajaAntesDe.getTime()).toBeGreaterThan(unDia);
    expect(ahora.getTime() - l.altaResueltaAntesDe.getTime()).toBeGreaterThan(unDia);
  });
});

describe("plazos de «Preparar carrera»", () => {
  it("72 h sin confirmar, 30 días tras la carrera, 12 meses de tope y de lista comercial, 25 h de contadores, 3 años de envíos", () => {
    const l = limitesDePrepararCarrera(new Date("2027-03-31T03:30:00.000Z"));
    expect(l.sinConfirmarAntesDe.toISOString()).toBe("2027-03-28T03:30:00.000Z");
    expect(l.carreraAntesDe).toBe("2027-03-01");
    expect(l.pedidaAntesDe.toISOString()).toBe("2026-03-31T03:30:00.000Z");
    expect(l.comercialAntesDe.toISOString()).toBe("2026-03-31T03:30:00.000Z");
    expect(l.contadoresAntesDe.toISOString()).toBe("2027-03-30T02:30:00.000Z");
    expect(l.enviosAntesDe.toISOString()).toBe("2024-03-31T03:30:00.000Z");
  });
});
