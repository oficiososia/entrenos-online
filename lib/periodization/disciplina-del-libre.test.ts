import { describe, expect, it } from "vitest";

import { conCabecera, disciplinaDelLibre, partirLibre } from "./disciplina-del-libre";
import { libreDeSesionPlanificada } from "@/lib/importacion-tp/planificadas-al-calendario";

describe("disciplinaDelLibre", () => {
  it("lee la etiqueta de la primera línea, con o sin título", () => {
    expect(disciplinaDelLibre("Ciclismo\n120'Z1")).toBe("ciclismo");
    expect(disciplinaDelLibre("Carrera · Rodaje largo\n60' Z1")).toBe("carrera");
    expect(disciplinaDelLibre("Natación · Técnica\n4x100")).toBe("natacion");
    expect(disciplinaDelLibre("natación")).toBe("natacion");
  });

  it("la fuerza cuenta como gimnasio", () => {
    expect(disciplinaDelLibre("Fuerza · 3 x 8 (20) ~65% 1RM. R:1m30\nSentadilla")).toBe("gimnasio");
    expect(disciplinaDelLibre("Fuerza")).toBe("gimnasio");
  });

  it("una frase libre NO es un deporte: no se adivina", () => {
    expect(disciplinaDelLibre("Carrera suave 40'")).toBeNull();
    expect(disciplinaDelLibre("Descanso")).toBeNull();
    expect(disciplinaDelLibre("")).toBeNull();
    expect(disciplinaDelLibre(null)).toBeNull();
    expect(disciplinaDelLibre("\nCiclismo")).toBeNull();
  });

  it("lee lo que escribe el importador de TrainingPeaks (misma cabecera)", () => {
    const casos: Array<[string, string, ReturnType<typeof disciplinaDelLibre>]> = [
      ["Swim", "4x400", "natacion"],
      ["Bike", "", "ciclismo"],
      ["Run", "Rodaje", "carrera"],
      ["Strength", "Sentadilla", "gimnasio"],
    ];
    for (const [tipo, descripcion, esperado] of casos) {
      const r = libreDeSesionPlanificada({
        workout_day: "2026-10-20",
        tipo,
        titulo: tipo === "Strength" ? "3 x 8 (20) ~65% 1RM" : null,
        descripcion,
        duracion_planificada_h: 1,
      });
      expect(r.ok).toBe(true);
      if (r.ok) expect(disciplinaDelLibre(r.libre.texto)).toBe(esperado);
    }
  });
});


describe("conCabecera — el texto que ya sabe su deporte recibe su cabecera", () => {
  it("sin cabecera: la del deporte en la primera línea; y entonces se lee", () => {
    const t = conCabecera("Rodaje 45' Z2", "carrera");
    expect(t).toBe("Carrera\nRodaje 45' Z2");
    expect(disciplinaDelLibre(t)).toBe("carrera");
    expect(partirLibre(t).cuerpo).toBe("Rodaje 45' Z2");
    expect(conCabecera("3 x 8 sentadilla", "gimnasio")).toBe("Fuerza\n3 x 8 sentadilla");
  });
  it("con cabecera (aunque sea de otro deporte), sin deporte conocido o vacío: igual", () => {
    expect(conCabecera("Ciclismo · Rodillo\n60'", "carrera")).toBe("Ciclismo · Rodillo\n60'");
    expect(conCabecera("Estiramientos", "otro")).toBe("Estiramientos");
    expect(conCabecera("Estiramientos", null)).toBe("Estiramientos");
    expect(conCabecera("  ", "carrera")).toBe("  ");
  });
});
