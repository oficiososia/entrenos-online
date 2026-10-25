import { describe, expect, it } from "vitest";

import { distanciaEnTexto, leerDistancia, leerDuracion, relojLargo } from "./medida-escrita";

describe("duración y distancia escritas", () => {
  it("reloj con horas, como TrainingPeaks", () => {
    expect(relojLargo(2400)).toBe("0:40:00");
    expect(relojLargo(4500)).toBe("1:15:00");
    expect(relojLargo(null)).toBe("");
  });
  it("lee h:mm:ss, h:mm y minutos", () => {
    expect(leerDuracion("0:40:00")).toBe(2400);
    expect(leerDuracion("1:15")).toBe(4500);
    expect(leerDuracion("75")).toBe(4500);
    expect(leerDuracion("1h30")).toBe(5400);
    expect(leerDuracion("")).toBeNull();
    expect(leerDuracion("abc")).toBe(false);
    expect(leerDuracion("1:75:00")).toBe(false);
  });
  it("km en bici y carrera, metros en natación", () => {
    expect(leerDistancia("8,74", "carrera")).toBe(8740);
    expect(leerDistancia("8.74 km", "carrera")).toBe(8740);
    expect(leerDistancia("2.000", "natacion")).toBe(2000);
    expect(leerDistancia("", "natacion")).toBeNull();
    expect(leerDistancia("x", "carrera")).toBe(false);
    expect(distanciaEnTexto(8740, "carrera")).toBe("8,74");
    expect(distanciaEnTexto(2000, "natacion")).toBe("2000");
  });
});
