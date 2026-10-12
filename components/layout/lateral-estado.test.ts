import { describe, expect, it } from "vitest";

import { leerEstadoLateral, seVeComoRiel } from "@/components/layout/lateral-estado";

describe("leerEstadoLateral", () => {
  it("sin cookie o con basura queda en auto", () => {
    expect(leerEstadoLateral(undefined)).toBe("auto");
    expect(leerEstadoLateral(null)).toBe("auto");
    expect(leerEstadoLateral("true")).toBe("auto");
  });

  it("respeta lo que eligió el entrenador", () => {
    expect(leerEstadoLateral("plegado")).toBe("plegado");
    expect(leerEstadoLateral("desplegado")).toBe("desplegado");
  });
});

describe("seVeComoRiel", () => {
  it("en móvil nunca es carril: el lateral es un cajón", () => {
    expect(seVeComoRiel("plegado", false, false)).toBe(false);
  });

  it("auto: carril solo en el tramo 1024–1279 (iPad en vertical)", () => {
    expect(seVeComoRiel("auto", true, true)).toBe(true);
    expect(seVeComoRiel("auto", true, false)).toBe(false);
  });

  it("la elección manual manda en cualquier ancho de escritorio", () => {
    expect(seVeComoRiel("plegado", true, false)).toBe(true);
    expect(seVeComoRiel("desplegado", true, true)).toBe(false);
  });
});
