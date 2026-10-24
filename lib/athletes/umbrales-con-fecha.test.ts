import { describe, expect, it } from "vitest";

import type { FotoDeUmbrales } from "@/lib/actividades/metrics-sql";
import {
  cambioPrevio,
  comprobarVigenteDesde,
  diaLocal,
  hayQueFechar,
  inicioDelValorQueSeVa,
  textosDeCambiosPrevios,
} from "./umbrales-con-fecha";

const BASE = { ftpWatts: 250, thresholdHr: 165, maxHr: 190, thresholdPaceSPerKm: 220, cssSwimSPer100m: 90 };
const foto = (validFrom: string, cambios: Partial<FotoDeUmbrales> = {}): FotoDeUmbrales => ({
  ...BASE,
  validFrom,
  ...cambios,
});

describe("«vigente desde»", () => {
  const HOY = "2026-10-16";

  it("vacío es hoy; un día pasado vale; mañana (UTC) también, por la medianoche local", () => {
    expect(comprobarVigenteDesde(null, HOY)).toBeNull();
    expect(comprobarVigenteDesde("", HOY)).toBeNull();
    expect(comprobarVigenteDesde("2026-10-13", HOY)).toBeNull();
    expect(comprobarVigenteDesde("2026-10-17", HOY)).toBeNull();
  });

  it("futuro, no; ni una fecha que no existe", () => {
    expect(comprobarVigenteDesde("2026-10-18", HOY)).toMatch(/futura/);
    expect(comprobarVigenteDesde("2026-02-30", HOY)).toMatch(/no es válida/);
    expect(comprobarVigenteDesde("13/10/2026", HOY)).toMatch(/no es válida/);
  });

  it("solo hay que fechar si es antes de hoy", () => {
    expect(hayQueFechar("2026-10-13", HOY)).toBe(true);
    expect(hayQueFechar(HOY, HOY)).toBe(false);
    expect(hayQueFechar("2026-10-17", HOY)).toBe(false);
    expect(hayQueFechar(null, HOY)).toBe(false);
  });

  it("el día local del navegador, YYYY-MM-DD", () => {
    expect(diaLocal(new Date(2026, 9, 3, 23, 30))).toBe("2026-10-03");
  });
});

describe("descartar: desde cuándo vale el número que se va", () => {
  it("el tramo final que lo lleva, aunque empiece en la siembra", () => {
    const fotos = [foto("1900-01-01"), foto("2026-10-02", { thresholdHr: 170 })];
    expect(inicioDelValorQueSeVa(fotos, "thresholdPaceSPerKm", 220)).toBe("1900-01-01");
  });

  it("solo el tramo final: un valor anterior distinto lo corta", () => {
    const fotos = [
      foto("1900-01-01", { thresholdPaceSPerKm: 230 }),
      foto("2026-08-29"),
      foto("2026-10-02", { thresholdHr: 170 }),
    ];
    expect(inicioDelValorQueSeVa(fotos, "thresholdPaceSPerKm", 220)).toBe("2026-08-29");
  });

  it("si la última foto no lo lleva, nada; sin fotos, nada", () => {
    expect(inicioDelValorQueSeVa([foto("1900-01-01")], "thresholdPaceSPerKm", 215)).toBeNull();
    expect(inicioDelValorQueSeVa([], "thresholdPaceSPerKm", 220)).toBeNull();
  });
});

describe("el valor anterior de cada fila", () => {
  it("«3:40 hasta 12 oct»: el de antes del último cambio y su último día", () => {
    const fotos = [foto("1900-01-01"), foto("2026-10-13", { thresholdPaceSPerKm: 215 })];
    expect(cambioPrevio(fotos, "thresholdPaceSPerKm")).toEqual({ valor: 220, hasta: "2026-10-12" });
    expect(textosDeCambiosPrevios(fotos)).toEqual({ carrera: "3:40 hasta 12 oct" });
  });

  it("solo las filas que cambiaron; un cambio de otra columna no cuenta", () => {
    const fotos = [
      foto("1900-01-01"),
      foto("2026-09-01", { cssSwimSPer100m: 88 }),
      foto("2026-10-02", { cssSwimSPer100m: 88, ftpWatts: 262, maxHr: 192 }),
    ];
    expect(textosDeCambiosPrevios(fotos)).toEqual({
      natacion: "1:30 hasta 31 ago",
      ciclismo: "250 W hasta 1 oct",
      fc: "máx 190 hasta 1 oct",
    });
  });

  it("si antes no había valor, no hay línea; con una sola foto, tampoco", () => {
    expect(textosDeCambiosPrevios([foto("1900-01-01", { thresholdHr: null }), foto("2026-10-02")])).toEqual({});
    expect(textosDeCambiosPrevios([foto("1900-01-01")])).toEqual({});
  });

  it("en la FC manda la umbral (la que entra en el TSS)", () => {
    const fotos = [foto("1900-01-01"), foto("2026-10-05", { thresholdHr: 168, maxHr: 193 })];
    expect(textosDeCambiosPrevios(fotos).fc).toBe("165 hasta 4 oct");
  });
});
