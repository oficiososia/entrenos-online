import { describe, expect, it } from "vitest";

import { MARCA_DE_PRUEBA, consentimientosDePrueba } from "./de-prueba";
import { VERSIONES, estadoDeConsentimientos, obligatoriosQueFaltan } from "./textos";

const CARLA = { id: "c", is_test: true, email: "carla.prueba@entrenos.test" };
const ANA = { id: "a", is_test: true, email: "ana.prueba@entrenos.test" };
const vigente = (athlete_id: string, tipo: string, version: string, otorgado = true) => ({ athlete_id, tipo, version, otorgado, en: "2026-11-29T10:00:00Z" });

describe("consentimientosDePrueba", () => {
  it("sin ninguno: términos y salud de cada una, con la marca, la versión vigente y origen migracion", () => {
    const filas = consentimientosDePrueba([CARLA, ANA], []);
    expect(filas.map((f) => `${f.athlete_id}:${f.tipo}`)).toEqual(["c:terminos", "c:salud", "a:terminos", "a:salud"]);
    for (const f of filas) {
      expect(f).toMatchObject({ otorgado: true, origen: "migracion", version: VERSIONES[f.tipo] });
      expect(f.texto.startsWith(MARCA_DE_PRUEBA)).toBe(true);
      expect(f.texto.length).toBeLessThanOrEqual(2000); // consentimientos_texto_largo
    }
  });

  it("nunca la de la IA (es opcional)", () => {
    expect(consentimientosDePrueba([CARLA], []).some((f) => f.tipo === "ia_salud")).toBe(false);
  });

  it("idempotente: con lo que acaba de dar, ya pasa la regla de Nexo y no da nada más", () => {
    const dadas = consentimientosDePrueba([CARLA], []).map((f) => vigente(f.athlete_id, f.tipo, f.version));
    expect(obligatoriosQueFaltan(estadoDeConsentimientos(dadas))).toEqual([]);
    expect(consentimientosDePrueba([CARLA], dadas)).toEqual([]);
  });

  it("solo lo que falta, y lo de un texto anterior", () => {
    const filas = consentimientosDePrueba([CARLA], [vigente("c", "terminos", VERSIONES.terminos), vigente("c", "salud", "salud-2026-01-01.1")]);
    expect(filas.map((f) => f.tipo)).toEqual(["salud"]);
  });

  it("NUNCA a un atleta real: sin is_test o sin correo .test, se niega entera", () => {
    expect(() => consentimientosDePrueba([CARLA, { id: "r", is_test: false, email: "r@entrenos.test" }], [])).toThrow(/no es de prueba/);
    expect(() => consentimientosDePrueba([{ id: "r", is_test: true, email: "real@gmail.com" }], [])).toThrow(/no es de prueba/);
    expect(() => consentimientosDePrueba([{ id: "r", is_test: true, email: null }], [])).toThrow(/no es de prueba/);
  });
});
