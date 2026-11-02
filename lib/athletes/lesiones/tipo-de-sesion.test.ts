import { describe, expect, it } from "vitest";

import { deducirTipoDeSesion, tipoSeguroAlPoner } from "@/lib/athletes/lesiones/tipo-de-sesion";

const carrera = (duracionS: number, zona: string | null = "Z1") => ({ disciplina: "carrera", zona, duracionS });

describe("tipoSeguroAlPoner", () => {
  it("gym, series por zona y técnica por el título; lo demás depende de la semana", () => {
    expect(tipoSeguroAlPoner({ disciplina: "gimnasio", zona: null })).toBe("gym");
    expect(tipoSeguroAlPoner({ disciplina: "carrera", zona: "Z5" })).toBe("series");
    expect(tipoSeguroAlPoner({ disciplina: "natacion", zona: "Z1", titulo: "Técnica de crol" })).toBe("tecnica");
    expect(tipoSeguroAlPoner({ disciplina: "carrera", zona: "Z1" })).toBeNull();
  });

  it("unos esfuerzos al máximo sin zona escrita son series, no un rodaje (batería del 2-nov)", () => {
    expect(tipoSeguroAlPoner({ disciplina: "ciclismo", zona: null, titulo: 'Ciclismo\n2x(6x10" ALL OUT)' })).toBe("series");
    expect(tipoSeguroAlPoner({ disciplina: "carrera", zona: null, titulo: 'Carrera\n5x6" al 100%' })).toBe("series");
  });
});

describe("deducirTipoDeSesion", () => {
  it("la más larga de su disciplina en la semana es la larga", () => {
    const semana = [carrera(1800), carrera(3600), carrera(2400)];
    expect(semana.map((s) => deducirTipoDeSesion(s, semana))).toEqual(["suave", "larga", "suave"]);
  });

  it("dos empatadas en la más larga no son «larga» ninguna (dos rodajes de 30′)", () => {
    const semana = [carrera(1800), carrera(1800), carrera(3000, "Z5")];
    expect(semana.map((s) => deducirTipoDeSesion(s, semana))).toEqual(["suave", "suave", "series"]);
  });

  it("sola en su disciplina no hay con qué comparar: suave", () => {
    const semana = [carrera(5400)];
    expect(deducirTipoDeSesion(semana[0]!, semana)).toBe("suave");
  });

  it("las de calidad no compiten por la larga", () => {
    const semana = [carrera(1800), carrera(2400), carrera(6000, "Z4")];
    expect(semana.map((s) => deducirTipoDeSesion(s, semana))).toEqual(["suave", "larga", "series"]);
  });
});

describe("un «tope» suelto no hace series (validador del 2-nov)", () => {
  it("«FC tope 150» y «tope Z2» no son series", () => {
    expect(tipoSeguroAlPoner({ disciplina: "carrera", zona: null, titulo: "Carrera\n45' Z2 con FC tope 150" })).toBeNull();
    expect(tipoSeguroAlPoner({ disciplina: "carrera", zona: null, titulo: "Carrera\nRodaje suave 50', tope Z2" })).toBeNull();
  });
});
