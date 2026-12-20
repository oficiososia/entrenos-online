import { describe, expect, it } from "vitest";

import {
  FUNCIONES_EN_RESERVA,
  conmutarVisible,
  esClaveFuncionEnReserva,
  esVisible,
  normalizarVisibles,
} from "./funciones-en-reserva";

describe("funciones en reserva", () => {
  it("las cuatro del 12-oct y las que dejó la pantalla del plan el 15-oct, cada una con qué hace y dónde sale", () => {
    expect(FUNCIONES_EN_RESERVA.map((f) => f.clave)).toEqual([
      "generar_semanas_ia",
      "plantillas",
      "objetivos_periodo",
      "semana_test",
      "objetivos_bloques",
      "motor_foto",
      "avisos_por_semana",
      "clonar_plan",
      "comparar_atletas",
    ]);
    for (const f of FUNCIONES_EN_RESERVA) {
      expect(f.nombre.length).toBeGreaterThan(0);
      expect(f.queHace.length).toBeGreaterThan(0);
      expect(f.donde.length).toBeGreaterThan(0);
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

  it("solo reconoce las claves del catálogo (las borradas el 20-dic ya no)", () => {
    expect(esClaveFuncionEnReserva("objetivos_periodo")).toBe(true);
    expect(esClaveFuncionEnReserva("individualizacion")).toBe(false);
    expect(normalizarVisibles(["por_validar", "cuentame_temporada", "plantillas"])).toEqual(["plantillas"]);
    expect(esClaveFuncionEnReserva("biblioteca")).toBe(false);
    expect(esClaveFuncionEnReserva(null)).toBe(false);
  });
});
