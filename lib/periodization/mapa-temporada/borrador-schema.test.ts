/**
 * El borde del borrador del mapa (`parsearBorrador`): la descarga cruza entera
 * de la pantalla al servidor — el patrón de cada bloque y las semanas puestas a
 * mano en carga, descarga o ENTRADA. Hasta el 17-oct-2026 zod las quitaba.
 */
import { describe, expect, it } from "vitest";

import { parsearBorrador } from "./borrador-schema";

const BLOQUE = { clave: "a", id: null, semanas: 4, objetivo: null, horas_semana: null, fase_sugerida: null, tipos: {} };

describe("parsearBorrador — la descarga del mapa", () => {
  it("conserva el patrón del bloque y las semanas a mano (también ENTRADA)", () => {
    const r = parsearBorrador({
      inicio: "2026-10-19",
      bloques: [{ ...BLOQUE, patron: "sin" }],
      semanas_a_mano: { "2026-10-26": "REC", "2026-11-02": "ENTRADA", "2026-11-09": "CARGA" },
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.borrador.bloques[0]!.patron).toBe("sin");
    expect(r.borrador.semanas_a_mano).toEqual({ "2026-10-26": "REC", "2026-11-02": "ENTRADA", "2026-11-09": "CARGA" });
  });

  it("sin descarga, igual que antes", () => {
    const r = parsearBorrador({ inicio: "2026-10-19", bloques: [BLOQUE] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.borrador.semanas_a_mano).toBeUndefined();
    expect(r.borrador.bloques[0]!.patron).toBeUndefined();
  });

  it("rechaza un tipo o un patrón que no existen", () => {
    expect(parsearBorrador({ inicio: "2026-10-19", bloques: [BLOQUE], semanas_a_mano: { "2026-10-26": "IMPACTO" } }).ok).toBe(false);
    expect(parsearBorrador({ inicio: "2026-10-19", bloques: [BLOQUE], semanas_a_mano: { lunes: "REC" } }).ok).toBe(false);
    expect(parsearBorrador({ inicio: "2026-10-19", bloques: [{ ...BLOQUE, patron: "5+1" }] }).ok).toBe(false);
  });
});

describe("parsearBorrador — horas de una semana a mano", () => {
  it("las conserva por lunes", () => {
    const r = parsearBorrador({ inicio: "2026-10-19", bloques: [BLOQUE], horas_a_mano: { "2026-10-26": 7.5, "2026-11-02": 0 } });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.borrador.horas_a_mano).toEqual({ "2026-10-26": 7.5, "2026-11-02": 0 });
  });

  it("rechaza fuera de 0-40, no números y claves que no son fechas", () => {
    expect(parsearBorrador({ inicio: "2026-10-19", bloques: [BLOQUE], horas_a_mano: { "2026-10-26": 41 } }).ok).toBe(false);
    expect(parsearBorrador({ inicio: "2026-10-19", bloques: [BLOQUE], horas_a_mano: { "2026-10-26": -1 } }).ok).toBe(false);
    expect(parsearBorrador({ inicio: "2026-10-19", bloques: [BLOQUE], horas_a_mano: { "2026-10-26": "8" } }).ok).toBe(false);
    expect(parsearBorrador({ inicio: "2026-10-19", bloques: [BLOQUE], horas_a_mano: { lunes: 8 } }).ok).toBe(false);
  });
});
