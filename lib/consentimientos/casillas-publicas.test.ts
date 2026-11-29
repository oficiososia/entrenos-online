import { describe, expect, it } from "vitest";

import {
  TEXTO_BAJA_COMERCIAL,
  TEXTO_CONFIRMAR_SOLO_EL_INFORME,
  TEXTOS_PUBLICOS_SON_BORRADOR,
  TIPOS_DE_CASILLA_PUBLICA,
  TIPOS_DE_CONSENTIMIENTO,
  textoDeCasillaPublica,
  VERSIONES,
  VERSIONES_CASILLA_PUBLICA,
} from "./textos";

describe("las casillas de la petición pública de «Preparar carrera»", () => {
  it("son BORRADOR y su versión lo dice; caben en el CHECK de la base", () => {
    expect(TEXTOS_PUBLICOS_SON_BORRADOR).toBe(true);
    for (const t of TIPOS_DE_CASILLA_PUBLICA) {
      expect(VERSIONES_CASILLA_PUBLICA[t]).toMatch(/^[a-z0-9.-]{1,40}$/);
      expect(VERSIONES_CASILLA_PUBLICA[t]).toContain("borrador");
      const texto = textoDeCasillaPublica(t, "Borja Pérez");
      expect(texto.length).toBeGreaterThan(20);
      expect(texto.length).toBeLessThanOrEqual(2000);
    }
    expect(TEXTO_CONFIRMAR_SOLO_EL_INFORME.length).toBeGreaterThan(0);
    expect(TEXTO_BAJA_COMERCIAL.length).toBeGreaterThan(0);
  });

  it("la comercial nombra al entrenador (LSSI art. 20) y la del informe dice que no es consejo médico", () => {
    expect(textoDeCasillaPublica("comunicaciones_entrenador", "Borja Pérez")).toContain("Borja Pérez");
    expect(textoDeCasillaPublica("informe_carrera", "x")).toMatch(/no consejo médico ni dietético/);
  });

  it("no tocan los consentimientos del atleta (ni tipos ni versiones)", () => {
    expect(TIPOS_DE_CONSENTIMIENTO).toEqual(["terminos", "salud", "ia_salud"]);
    expect(VERSIONES).toEqual({ terminos: "terminos-2026-11-29.1", salud: "salud-2026-11-10.1", ia_salud: "ia-salud-2026-11-10.1" });
  });
});
