import { describe, expect, it } from "vitest";

import {
  FUNCIONES_EN_RESERVA,
  conmutarVisible,
  esClaveFuncionEnReserva,
  esVisible,
  normalizarVisibles,
} from "./funciones-en-reserva";

describe("funciones en reserva", () => {
  it("son las cuatro que archivó el entrenador, cada una con qué hace y dónde estaba", () => {
    expect(FUNCIONES_EN_RESERVA.map((f) => f.clave)).toEqual([
      "generar_semanas_ia",
      "plantillas",
      "objetivos_periodo",
      "semana_test",
    ]);
    for (const f of FUNCIONES_EN_RESERVA) {
      expect(f.nombre.length).toBeGreaterThan(0);
      expect(f.queHace.length).toBeGreaterThan(0);
      expect(f.dondeEstaba.length).toBeGreaterThan(0);
    }
  });

  it("por defecto todo oculto: sin columna, null o basura la lista es vacía", () => {
    expect(normalizarVisibles(null)).toEqual([]);
    expect(normalizarVisibles(undefined)).toEqual([]);
    expect(normalizarVisibles("plantillas")).toEqual([]);
    expect(esVisible({ visibles: normalizarVisibles(null) }, "plantillas")).toBe(false);
  });

  it("normaliza: solo claves conocidas, sin repetir y en el orden del catálogo", () => {
    expect(
      normalizarVisibles(["semana_test", "otra_cosa", "plantillas", "semana_test", 3]),
    ).toEqual(["plantillas", "semana_test"]);
  });

  it("conmutar enciende y apaga una sola sin tocar las demás", () => {
    const una = conmutarVisible([], "semana_test", true);
    expect(una).toEqual(["semana_test"]);
    const dos = conmutarVisible(una, "generar_semanas_ia", true);
    expect(dos).toEqual(["generar_semanas_ia", "semana_test"]);
    expect(conmutarVisible(dos, "semana_test", false)).toEqual(["generar_semanas_ia"]);
    expect(conmutarVisible(dos, "semana_test", true)).toEqual(dos);
  });

  it("solo reconoce las claves del catálogo", () => {
    expect(esClaveFuncionEnReserva("objetivos_periodo")).toBe(true);
    expect(esClaveFuncionEnReserva("biblioteca")).toBe(false);
    expect(esClaveFuncionEnReserva(null)).toBe(false);
  });
});
