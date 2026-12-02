import { describe, expect, it } from "vitest";

import { enlaceDelSitio, enlaceParaLlegar } from "@/lib/preparacion-carrera/enlace-al-mapa";

import {
  ENLACES_A_GOOGLE_MAPS,
  TEXTO_BAJA_COMERCIAL,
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
    expect(TEXTO_BAJA_COMERCIAL).toBe("Darme de baja de los avisos de Nexo");
  });

  it("«Avisos de Nexo» nombra al entrenador (LSSI art. 20), dice que es aparte y cómo retirarlo; la del informe, que no es consejo médico", () => {
    const nexo = textoDeCasillaPublica("comunicaciones_entrenador", "Borja Pérez");
    expect(nexo).toContain("Borja Pérez");
    expect(nexo).toMatch(/Nexo/);
    expect(nexo).toMatch(/aparte de mi plan/);
    expect(nexo).toMatch(/enlace personal/);
    expect(VERSIONES_CASILLA_PUBLICA.comunicaciones_entrenador).toBe("pc-nexo-borrador-2026-11-30.1");
    expect(textoDeCasillaPublica("informe_carrera", "x")).toMatch(/no consejo médico ni dietético/);
  });

  it("no tocan los consentimientos del atleta (ni tipos ni versiones)", () => {
    expect(TIPOS_DE_CONSENTIMIENTO).toEqual(["terminos", "salud", "ia_salud"]);
    expect(VERSIONES).toEqual({ terminos: "terminos-2026-12-01.1", salud: "salud-2026-11-10.1", ia_salud: "ia-salud-2026-11-10.1" });
  });

  it("los enlaces a Google Maps (2-dic): la línea dice que solo se abren al pulsar y que solo va el sitio; es informativa y no sube versiones", () => {
    expect(ENLACES_A_GOOGLE_MAPS).toMatch(/Solo se abre si lo pulsas/);
    expect(ENLACES_A_GOOGLE_MAPS).toMatch(/solo va el sitio \(público\), nunca tu hotel ni datos de tu informe/);
    expect(ENLACES_A_GOOGLE_MAPS).toMatch(/el PDF no se conecta a Google por sí solo/);
    // Lo que promete, en el código: «cómo llegar» sin origen (ni el hotel ni nada nuestro); un sitio, solo sus coordenadas.
    const llegar = enlaceParaLlegar({ lat: 39.45663, lon: -0.35576 })!.url;
    expect(llegar).not.toMatch(/origin=/);
    expect(new URL(llegar).searchParams.get("destination")).toBe("39.45663,-0.35576");
    expect(new URL(enlaceDelSitio({ lat: 39.45663, lon: -0.35576 })!.url).searchParams.get("query")).toBe("39.45663,-0.35576");
    expect(VERSIONES_CASILLA_PUBLICA.informe_carrera).toBe("pc-condiciones-borrador-2026-12-01.1");
  });
});
