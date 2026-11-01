import { describe, expect, it } from "vitest";

import { esFranja, etiquetaDeFranja, franjaDeHora } from "@/lib/grupo-social/franja";

describe("franja del día", () => {
  it("mañana [5,14), tarde [14,21), noche el resto", () => {
    expect(franjaDeHora(5)).toBe("mañana");
    expect(franjaDeHora(13)).toBe("mañana");
    expect(franjaDeHora(14)).toBe("tarde");
    expect(franjaDeHora(20)).toBe("tarde");
    expect(franjaDeHora(21)).toBe("noche");
    expect(franjaDeHora(23)).toBe("noche");
    expect(franjaDeHora(0)).toBe("noche");
    expect(franjaDeHora(4)).toBe("noche");
  });

  it("sin hora o fuera de rango, sin franja", () => {
    expect(franjaDeHora(null)).toBeNull();
    expect(franjaDeHora(undefined)).toBeNull();
    expect(franjaDeHora(24)).toBeNull();
    expect(franjaDeHora(-1)).toBeNull();
    expect(franjaDeHora(Number.NaN)).toBeNull();
  });

  it("límites configurables", () => {
    expect(franjaDeHora(6, { mananaDesde: 7, tardeDesde: 13, nocheDesde: 20 })).toBe("noche");
    expect(franjaDeHora(13, { mananaDesde: 7, tardeDesde: 13, nocheDesde: 20 })).toBe("tarde");
  });

  it("etiqueta y validación", () => {
    expect(etiquetaDeFranja("tarde")).toBe("por la tarde");
    expect(etiquetaDeFranja(null)).toBeNull();
    expect(esFranja("noche")).toBe(true);
    expect(esFranja("10:30")).toBe(false);
  });
});
