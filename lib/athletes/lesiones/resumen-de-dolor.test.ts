import { describe, expect, it } from "vitest";

import {
  datosDelResumen,
  leerPartesDesde,
  lunesDe,
  rangoDeLaSemana,
  resumenDeDolor,
  semanaQueSeResume,
  type ParteDeDolor,
} from "@/lib/athletes/lesiones/resumen-de-dolor";

const s = (fecha: string, dolor: number): ParteDeDolor => ({ fecha, tipo: "sesion", dolor, como_siempre: null });
const m = (fecha: string, como_siempre: boolean): ParteDeDolor => ({ fecha, tipo: "manana_siguiente", dolor: null, como_siempre });

describe("semanas", () => {
  it("lunes de cualquier día, domingo incluido", () => {
    expect(lunesDe("2026-11-12")).toBe("2026-11-09"); // jueves
    expect(lunesDe("2026-11-09")).toBe("2026-11-09");
    expect(lunesDe("2026-11-15")).toBe("2026-11-09"); // domingo
  });
  it("el domingo se resume la que acaba hoy; si no, la pasada", () => {
    expect(semanaQueSeResume("2026-11-15")).toEqual({ desde: "2026-11-09", hasta: "2026-11-15" });
    expect(semanaQueSeResume("2026-11-12")).toEqual({ desde: "2026-11-02", hasta: "2026-11-08" });
    expect(leerPartesDesde("2026-11-12")).toBe("2026-10-26");
  });
  it("rango en palabras, con cambio de mes", () => {
    expect(rangoDeLaSemana({ desde: "2026-11-02", hasta: "2026-11-08" })).toBe("2-8 nov");
    expect(rangoDeLaSemana({ desde: "2026-10-26", hasta: "2026-11-01" })).toBe("26 oct-1 nov");
  });
});

describe("resumenDeDolor", () => {
  const hoy = "2026-11-12";
  it("sin partes en la semana, nada", () => {
    expect(resumenDeDolor([s("2026-10-28", 5)], hoy)).toBeNull();
  });
  it("media, máximo, partes, mañanas peor y tendencia que baja", () => {
    const r = resumenDeDolor(
      [s("2026-10-27", 6), s("2026-10-29", 4), s("2026-11-03", 3), s("2026-11-05", 2), s("2026-11-07", 4), m("2026-11-06", false), m("2026-11-04", true), s("2026-11-10", 9)],
      hoy,
    )!;
    expect(r.semana).toMatchObject({ partes: 3, media: 3, maximo: 4, mananasMalas: 1 });
    expect(r.anterior.media).toBe(5);
    expect(r.tendencia).toBe("baja");
    expect(datosDelResumen(r)).toEqual(["media 3", "máx 4", "3 partes", "1 mañana peor", "baja (5)"]);
  });
  it("sube con un punto o más; igual por debajo", () => {
    expect(resumenDeDolor([s("2026-10-27", 2), s("2026-11-03", 3)], hoy)!.tendencia).toBe("sube");
    expect(resumenDeDolor([s("2026-10-27", 2), s("2026-11-03", 2.5)], hoy)!.tendencia).toBe("igual");
  });
  it("sin semana anterior no hay tendencia", () => {
    const r = resumenDeDolor([s("2026-11-03", 1), s("2026-11-04", 2)], hoy)!;
    expect(r.tendencia).toBeNull();
    expect(datosDelResumen(r)).toEqual(["media 1,5", "máx 2", "2 partes"]);
  });
});
