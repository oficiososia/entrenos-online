import { describe, expect, it } from "vitest";

import { hoyEnMadrid } from "./utils";

/**
 * «Hoy» de las acciones de la Temporada: el día de Madrid, no el del
 * servidor (Vercel en UTC). Sin depender de la zona de la máquina que corre
 * la prueba: se le pasa el instante.
 */
describe("hoyEnMadrid", () => {
  it("a las 23:30 UTC de un sábado de invierno en Madrid ya es domingo", () => {
    expect(hoyEnMadrid(new Date("2026-12-19T23:30:00Z"))).toBe("2026-12-20");
  });

  it("en verano (UTC+2) a las 22:30 UTC ya es el día siguiente", () => {
    expect(hoyEnMadrid(new Date("2026-07-04T22:30:00Z"))).toBe("2026-07-05");
  });

  it("a mediodía coincide con el día UTC", () => {
    expect(hoyEnMadrid(new Date("2026-12-20T12:00:00Z"))).toBe("2026-12-20");
  });
});
