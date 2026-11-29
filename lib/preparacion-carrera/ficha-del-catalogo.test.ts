import { describe, expect, it } from "vitest";

import { ESTADO_DE_LA_FECHA, fechaCorta, filasDeLaLogistica, filasDelRecorrido, nombreDeLaFuente, nombreDelDeporte } from "./ficha-del-catalogo";
import { ESTADOS_DE_FECHA } from "./modelo";

describe("la ficha del catálogo (QA 5.2–5.4)", () => {
  it("5.3: un maratón sin datos del tramo sale con sus 42,195 km; un tramo vacío no se pinta", () => {
    expect(filasDelRecorrido({ deporte: "run", distancia: "marathon", recorrido: { carrera: {} } })).toEqual([
      { tramo: "carrera", nombre: "Carrera a pie", distancia: "42,195 km", desnivel: null, perfil: null, circuito: null, vueltas: null },
    ]);
    expect(filasDelRecorrido({ deporte: "triathlon", distancia: "70.3", recorrido: { natacion: {}, bici: { perfil: "Rolling" } } })).toEqual([
      { tramo: "bici", nombre: "Bici", distancia: null, desnivel: null, perfil: "Rolling", circuito: null, vueltas: null },
    ]);
    // En un triatlón, la carrera a pie no se inventa de la distancia.
    expect(filasDelRecorrido({ deporte: "triathlon", distancia: "70.3", recorrido: { carrera: {} } })).toEqual([]);
  });

  it("5.2: la logística, en filas y sin bloques vacíos", () => {
    const filas = filasDeLaLogistica({
      dorsal: { lugar: "Feria del Corredor", direccion: null, dias: [{ fecha: "2026-12-04", desde: "10:00", hasta: "20:00" }], url: "https://x.es/dorsal" },
      consigna: { lugar: null, cierre: "07:45", url: null },
      feria: { nombre: null, lugar: null, url: null },
      meta: { lugar: "Ciudad de las Artes", lat: null, lon: null },
    });
    expect(filas.map((f) => [f.nombre, f.valor])).toEqual([
      ["Recogida de dorsal", "Feria del Corredor · 4 dic 2026 10:00–20:00"],
      ["Consigna", "cierra 07:45"],
      ["Meta", "Ciudad de las Artes"],
    ]);
    expect(filasDeLaLogistica(null)).toEqual([]);
  });

  it("5.4: nada de claves del código", () => {
    expect(nombreDelDeporte("run")).toBe("Carrera a pie");
    expect(nombreDelDeporte("triathlon")).toBe("Triatlón");
    expect(nombreDeLaFuente("logistica.meta")).toBe("Logística · meta");
    expect(nombreDeLaFuente("extra.recorrido_planos")).toBe("Otros · planos del recorrido");
    expect(nombreDeLaFuente("recorrido.carrera.tipo_circuito")).toBe("Recorrido · carrera a pie · tipo de circuito");
    expect(nombreDeLaFuente("logistica[2]")).toBe("Logística (2)");
    expect(nombreDeLaFuente("web_oficial")).toBe("Web oficial");
    for (const e of ESTADOS_DE_FECHA) expect(ESTADO_DE_LA_FECHA[e]).not.toMatch(/_/);
  });

  it("la fecha corta, en castellano", () => {
    expect(fechaCorta("2026-12-06")).toBe("6 dic 2026");
    expect(fechaCorta(null)).toBe("por anunciar");
  });
});
