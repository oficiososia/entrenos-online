import { describe, expect, it } from "vitest";

import { fechaLarga, marcasDeFechas, marcasDelEje, marcasDeRitmo, pasoRedondo } from "./ejes-de-grafica";

describe("ejes de las gráficas de carga", () => {
  it("pasos redondos", () => {
    expect(pasoRedondo(130, 4)).toBe(50);
    expect(pasoRedondo(330, 4)).toBe(100);
    expect(pasoRedondo(38, 2)).toBe(20);
    expect(marcasDelEje(130, 4)).toEqual({ paso: 50, tope: 150, valores: [0, 50, 100, 150] });
  });

  it("fecha larga en castellano", () => {
    expect(fechaLarga("2026-03-14")).toBe("sáb 14 mar 2026");
  });

  it("serie larga: un mes por marca, con el año en la primera y en enero", () => {
    const dias: string[] = [];
    for (let d = new Date("2025-11-15T00:00:00Z"); d <= new Date("2026-03-10T00:00:00Z"); d.setUTCDate(d.getUTCDate() + 1)) dias.push(d.toISOString().slice(0, 10));
    expect(marcasDeFechas(dias).map((m) => m.etiqueta)).toEqual(["dic 25", "ene 26", "feb", "mar"]);
  });

  it("serie corta: lunes", () => {
    const dias = ["2026-10-01", "2026-10-02", "2026-10-03", "2026-10-04", "2026-10-05", "2026-10-06"];
    expect(marcasDeFechas(dias)).toEqual([{ i: 4, etiqueta: "5 oct" }]);
  });

  it("eje de ritmo: pasos de reloj y extremos en múltiplos del paso", () => {
    // De 3:05 a 5:10 /km: paso de 1 min, de 3:00 a 6:00.
    expect(marcasDeRitmo(185, 310)).toEqual({ desde: 180, hasta: 360, valores: [180, 240, 300, 360] });
    expect(marcasDeRitmo(200, 230).valores).toEqual([200, 210, 220, 230]);
    expect(marcasDeRitmo(240, 240).valores).toEqual([240, 270, 300]);
  });
});
