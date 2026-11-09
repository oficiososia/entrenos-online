import { describe, expect, it } from "vitest";

import { fechaHora, filaDeSugerencia, leerFiltro } from "./sugerencias";

describe("sugerencias (entrenador)", () => {
  it("el filtro solo admite fallo o idea", () => {
    expect(leerFiltro("fallo")).toBe("fallo");
    expect(leerFiltro("idea")).toBe("idea");
    expect(leerFiltro("x")).toBe("todas");
    expect(leerFiltro(undefined)).toBe("todas");
  });

  it("compone la fila con el nombre del atleta embebido", () => {
    expect(
      filaDeSugerencia({
        id: "1",
        created_at: "2026-11-09T17:42:00Z",
        tipo: "idea",
        pantalla: "Analítica · /analitica",
        texto: "Más gráficas",
        athletes: { first_name: "Ana", last_name: "Ruiz" },
      }),
    ).toEqual({
      id: "1",
      createdAt: "2026-11-09T17:42:00Z",
      atleta: "Ana Ruiz",
      tipo: "idea",
      pantalla: "Analítica · /analitica",
      texto: "Más gráficas",
    });
    expect(filaDeSugerencia({ id: "2", tipo: "raro", athletes: null })).toMatchObject({ atleta: "—", tipo: "fallo", pantalla: "—" });
  });

  it("fecha y hora de Madrid", () => {
    expect(fechaHora("2026-11-09T17:42:00Z")).toBe("09/11/26 18:42");
    expect(fechaHora("nada")).toBe("—");
  });
});
