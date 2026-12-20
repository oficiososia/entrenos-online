import { describe, expect, it } from "vitest";

import { leerEntreno } from "@/lib/library/lectura-de-entreno";

/**
 * La lectura de la ventana «Meter un entreno». No se re-prueba el lector de
 * TrainingPeaks (tiene sus tests): se prueba lo que la ventana promete encima —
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
    expect(l.accesorias.filter((a) => a.role !== "cooldown").map((a) => a.text)).toEqual(["400Z1"]);
    expect(l.accesorias.filter((a) => a.role === "cooldown").map((a) => a.text)).toEqual(["200Z1"]);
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

describe("leerEntreno · el punto antes de SU descanso (16-oct: se guardaba «16x1' PZ4 en llano.»)", () => {
  it.each([
    ["16x1’ PZ4 en llano. R’:1’PZ1", "16x1' PZ4 en llano. R':1'PZ1", 60],
    ["11x2’ PZ4 en llano. R’:2’PZ1", "11x2' PZ4 en llano. R':2'PZ1", 120],
    ["10x2’ PZ5 cuesta 5%. R’:2’ activo", "10x2' PZ5 cuesta 5%. R':2' activo", 120],
  ])("«%s» se lee entero, con su descanso", (texto, principal, descanso) => {
    const l = leerEntreno(texto, "ciclismo");
    if (l.estado !== "uno") throw new Error(l.estado);
    expect(l.partes).toHaveLength(1);
    expect(l.principal).toBe(principal);
    expect(l.ambar).toBe(false);
    const rep = l.estructura!.steps[0]!;
    expect(rep.type).toBe("repeat");
    expect(rep.children?.[1]).toMatchObject({ type: "rest", duration_s: descanso });
  });

  it("si la serie ya tiene su descanso, el segundo «R:» es la pausa entre series y sigue aparte", () => {
    const l = leerEntreno("2x30\" al 100% R’=3’. R:5’Z1  + 3x20\" al 100% R’=2’", "ciclismo");
    if (l.estado !== "uno") throw new Error(l.estado);
    expect(l.principal).toBe("2x30\" al 100% R'=3'.");
  });
});

describe("leerEntreno · varias series principales seguidas (fallo de los 900 m, 20-dic)", () => {
  const TRES_BLOQUES = `3x100z6 C/1'45 R=200Z1 + 6x50Z6 C/1' R=150Z1 + 12X25Z6 C/30"`;

  it("a la casilla va la serie ENTERA: 900 m en zona, no 300", () => {
    const l = leerEntreno(TRES_BLOQUES, "natacion");
    if (l.estado !== "uno") throw new Error(l.estado);
    expect(l.principal).toBe(TRES_BLOQUES);
    expect(l.volumen).toBe("900 m");
    expect(l.zona).toBe("Z6");
    expect(l.partes.filter((p) => p.esPrincipal)).toHaveLength(1);
    expect(l.partes[0].bloques).toHaveLength(3);
  });
});
