import { describe, expect, it } from "vitest";

import { leerEntreno, piezasParaColgar } from "@/lib/library/lectura-de-entreno";

/**
 * La lectura del panel «Escribir un entreno». No se re-prueba el lector de
 * TrainingPeaks (tiene sus tests): se prueba lo que el panel promete encima —
 * la principal va a la celda, lo que no se entiende sale en ámbar con su trozo
 * literal, el calentamiento y la vuelta a la calma salen como piezas, y un
 * pegado con varios entrenos se reconoce como tal.
 */
describe("leerEntreno", () => {
  it("vacío es vacío: ni ámbar ni partes", () => {
    expect(leerEntreno("   ", "natacion")).toEqual({ estado: "vacio" });
  });

  it("una serie suya, sola, va entera a la celda y sin ámbar", () => {
    const l = leerEntreno('6x200Z2 r=20"', "natacion");
    expect(l.estado).toBe("uno");
    if (l.estado !== "uno") return;
    expect(l.principal).toBe('6x200Z2 r=20"');
    expect(l.ambar).toBe(false);
    expect(l.zona).toBe("Z2");
    expect(l.volumen).toBe("1200 m");
    expect(l.accesorias).toEqual([]);
  });

  it("una sesión de tres partes: la principal a la celda, las otras dos como piezas", () => {
    // Con la zona escrita (`200Z1`): sin ella, el segmentador —calibrado contra
    // sus dos años— lee un «200 suave» final como serie, y aquí no se le corrige.
    const l = leerEntreno('400Z1\n8x100Z4 r=15"\n200Z1', "natacion");
    expect(l.estado).toBe("uno");
    if (l.estado !== "uno") return;
    expect(l.partes).toHaveLength(3);
    expect(l.principal).toBe('8x100Z4 r=15"');
    expect(l.partes.filter((p) => p.esPrincipal)).toHaveLength(1);
    const piezas = piezasParaColgar(l.accesorias);
    expect(piezas.calentamiento).toEqual(["400Z1"]);
    expect(piezas.vuelta).toEqual(["200Z1"]);
  });

  it("lo que no entiende va en ÁMBAR con el trozo literal", () => {
    const l = leerEntreno("algo de remolino largo con la mano abierta", "natacion");
    expect(l.estado).toBe("uno");
    if (l.estado !== "uno") return;
    expect(l.ambar).toBe(true);
    const rara = l.partes.find((p) => p.entendida === "no");
    expect(rara?.atascoEn).toContain("remolino");
  });

  it("varios entrenos separados por línea en blanco se reconocen como VARIOS", () => {
    const l = leerEntreno('6x200Z2 r=20"\n\n10x100Z4 r=15"', "natacion");
    expect(l).toMatchObject({ estado: "varios", cuantos: 2 });
  });

  it("la disciplina decide la unidad: en carrera los minutos se leen como tiempo", () => {
    const l = leerEntreno("6x8'Z4 r=2'", "carrera");
    expect(l.estado).toBe("uno");
    if (l.estado !== "uno") return;
    expect(l.volumen).toBe("48'");
  });
});
