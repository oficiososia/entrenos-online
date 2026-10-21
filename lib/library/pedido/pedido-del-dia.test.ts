import { describe, expect, it } from "vitest";

import type { SesionTipo } from "@/lib/periodization/mini-semana";
import { leerPedido } from "./leer-pedido";
import { pedidoDeLaSesionTipo } from "./pedido-del-dia";

const ses = (o: Partial<SesionTipo>): SesionTipo => ({
  id: "x",
  dia: 1,
  orden: 0,
  disciplina: "natacion",
  tipo: "suave",
  zonas: [],
  caracter: null,
  duracionS: null,
  nota: null,
  ...o,
});

describe("pedidoDeLaSesionTipo", () => {
  it("lo dice con las palabras que entiende el lector, sin nada «sin leer»", () => {
    const casos: Array<[Partial<SesionTipo>, string]> = [
      [{ tipo: "larga", zonas: ["Z2"], duracionS: 5400 }, "natación continuo Z2 1h30"],
      [{ disciplina: "ciclismo", tipo: "series", zonas: ["Z4", "Z6"], caracter: "especifico", duracionS: 3600 }, "bici series Z4 1h"],
      // `suave` sin zona entiende Z1 desde el 21-oct-2026 (en Cejuela el rodaje es Z1).
      [{ disciplina: "carrera", tipo: "suave", duracionS: 2700 }, "carrera Z1 45'"],
      [{ tipo: "tecnica" }, "natación Z1"],
      [{ disciplina: "ciclismo", tipo: "series" }, "bici series"],
    ];
    for (const [o, esperado] of casos) {
      const t = pedidoDeLaSesionTipo(ses(o));
      expect(t).toBe(esperado);
      expect(leerPedido(t!).sinLeer).toBe("");
    }
  });

  it("el lector recupera deporte, zona, duración y forma", () => {
    const p = leerPedido(pedidoDeLaSesionTipo(ses({ disciplina: "carrera", tipo: "larga", zonas: ["Z2"], duracionS: 5400 }))!);
    expect(p).toMatchObject({ disciplina: "carrera", zona: "Z2", duracionS: 5400, forma: "continuo" });
  });

  it("el gimnasio se pide como «gimnasio» y el lector lo lee como fuerza, sin nada sin leer", () => {
    const t = pedidoDeLaSesionTipo(ses({ disciplina: "gimnasio", tipo: "gym" }));
    expect(t).toBe("gimnasio");
    expect(leerPedido(t!)).toMatchObject({ fuerza: { plantilla: null }, sinLeer: "", falta: [] });
  });
});
