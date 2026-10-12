import { describe, expect, it } from "vitest";

import { ALL_DISTANCE_OPTIONS } from "./distance-options";
import { resolveModality } from "./modalidad";
import {
  DEPORTES_EVENTO,
  DISTANCIAS_EVENTO,
  MODALIDADES_FICHA,
  OPCIONES_DEPORTE_EVENTO,
  OPCIONES_MODALIDAD_FICHA,
  deporteEventoONull,
  etiquetaDeporteEvento,
} from "./vocabulario-modalidad";

describe("vocabulario-modalidad — UN sitio para los valores y sus etiquetas", () => {
  it("las distancias con etiqueta (distance-options) son EXACTAMENTE el vocabulario del evento", () => {
    expect(ALL_DISTANCE_OPTIONS.map((o) => o.value).sort()).toEqual([...DISTANCIAS_EVENTO].sort());
  });

  it("toda distancia «de un deporte» apunta a un deporte del vocabulario", () => {
    for (const o of ALL_DISTANCE_OPTIONS) {
      for (const s of o.sports) expect(DEPORTES_EVENTO).toContain(s);
    }
  });

  it("las opciones de los selectores salen del vocabulario, en su orden y con etiqueta", () => {
    expect(OPCIONES_DEPORTE_EVENTO.map((o) => o.value)).toEqual([...DEPORTES_EVENTO]);
    expect(OPCIONES_MODALIDAD_FICHA.map((o) => o.value)).toEqual([...MODALIDADES_FICHA]);
    expect(OPCIONES_DEPORTE_EVENTO.every((o) => o.label.length > 0)).toBe(true);
    expect(etiquetaDeporteEvento("duathlon")).toBe("Duatlón");
    expect(etiquetaDeporteEvento("raro")).toBe("raro");
  });

  it("deporteEventoONull descarta lo desconocido sin inventar", () => {
    expect(deporteEventoONull("bike")).toBe("bike");
    expect(deporteEventoONull("cycling")).toBeNull();
    expect(deporteEventoONull(null)).toBeNull();
  });

  it("el traductor cubre cada deporte del evento (y 'other' cae a la red de la distancia)", () => {
    expect(resolveModality("run", "custom")).toBe("running");
    expect(resolveModality("bike", "custom")).toBe("cycling");
    expect(resolveModality("swim", "custom")).toBe("swimming");
    expect(resolveModality("duathlon", "custom")).toBe("duathlon");
    expect(resolveModality("triathlon", "custom")).toBe("triathlon");
    expect(resolveModality("other", "marathon")).toBe("running");
  });
});
