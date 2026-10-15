// @vitest-environment node
/**
 * La marca «máquina» y los casos del §5 sobre SUS celdas del fixture (SELECT
 * del 15-oct): rehacer (natación·Z6·mantenimiento N7…N1, su N8 encima), otro
 * suyo en el nivel (carrera·Z3 #1-#4), sin nada suyo (natación·Z3/Z4) y el
 * suyo por debajo (ciclismo·Z3 N9-N10, los 2 del §5).
 */
import { describe, expect, it } from "vitest";

import { celdaFija } from "./oraculo-fixture";
import { peldanoEn } from "./celda";
import { estadoDeMaquina } from "./maquina";

describe("estadoDeMaquina(peldaño, celda)", () => {
  it("lo suyo no lleva marca", () => {
    const c = celdaFija("natacion", "Z6", "mantenimiento");
    expect(estadoDeMaquina(peldanoEn(c, 8, 1)!, c)).toEqual({ maquina: false, caso: null, desde: null });
  });

  it("uno suyo más arriba en su posición → rehacer, desde el suyo MÁS BAJO de arriba", () => {
    const c = celdaFija("natacion", "Z6", "mantenimiento");
    const e = estadoDeMaquina(peldanoEn(c, 3, 2)!, c);
    expect(e).toMatchObject({ maquina: true, caso: "rehacer", desde: { nivel: 8, variation_index: 2 } });
  });

  it("solo suyos de OTRA posición en su nivel → otro_suyo_en_el_nivel", () => {
    const c = celdaFija("carrera", "Z3", "desarrollo_activar");
    expect(estadoDeMaquina(peldanoEn(c, 10, 1)!, c).caso).toBe("otro_suyo_en_el_nivel");
    // Y #6 de N4 tiene su #6 de N10 encima: se rehace.
    expect(estadoDeMaquina(peldanoEn(c, 4, 6)!, c).caso).toBe("rehacer");
  });

  it("una celda sin NADA suyo → sin_nada_suyo (esperan a que escriba uno)", () => {
    for (const c of [celdaFija("natacion", "Z3", "desarrollo_activar"), celdaFija("natacion", "Z4", "desarrollo_progresion")]) {
      expect(c.peldanos.every((p) => estadoDeMaquina(p, c).caso === "sin_nada_suyo")).toBe(true);
    }
  });

  it("el suyo por DEBAJO → suyo_por_debajo (ciclismo·Z3 N9-N10)", () => {
    const c = celdaFija("ciclismo", "Z3", "desarrollo_progresion");
    expect(estadoDeMaquina(peldanoEn(c, 10, 1)!, c).caso).toBe("suyo_por_debajo");
    expect(estadoDeMaquina(peldanoEn(c, 9, 1)!, c).caso).toBe("suyo_por_debajo");
    expect(estadoDeMaquina(peldanoEn(c, 4, 1)!, c)).toMatchObject({ caso: "rehacer", desde: { nivel: 5 } });
  });

  it("`unknown` lleva la marca: no es suyo (su regla del 15-oct)", () => {
    const c = celdaFija("natacion", "Z4", "desarrollo_progresion");
    const p = { ...peldanoEn(c, 5, 1)!, source: "unknown" };
    expect(estadoDeMaquina(p, c).maquina).toBe(true);
  });
});
