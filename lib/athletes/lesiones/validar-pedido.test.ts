/** «Pide un entreno» para un atleta con lesión: los avisos de lo que pide, antes de enseñarlo. Puro. */
import { describe, expect, it } from "vitest";

import { lesionSinCarrera } from "@/lib/athletes/lesiones/datos-de-prueba";
import { avisosDeLesionDelPedido } from "@/lib/athletes/lesiones/validar-pedido";

const CUANDO = { fecha: "2026-10-28", hoy: "2026-10-22" };

describe("avisosDeLesionDelPedido", () => {
  it("disciplina excluida", () => {
    expect(avisosDeLesionDelPedido({ disciplina: "carrera", zona: "Z4", duracionS: 3600, principal: null }, [lesionSinCarrera()], CUANDO)).toEqual([
      "Este entreno es de carrera y la rodilla derecho está en aguda: sin carrera.",
    ]);
  });

  it("zona por encima del tope, duración y tramo seguido", () => {
    const l = lesionSinCarrera({}, { restrictions: ["tope_zona:carrera:Z2", "tope_duracion:carrera:40", "tope_bloque:carrera:8"], solo_aviso: [] });
    const a = avisosDeLesionDelPedido({ disciplina: "carrera", zona: "Z4", duracionS: 3600, principal: "20' Z2" }, [l], CUANDO);
    expect(a).toEqual([
      "Este entreno pide Z4 en carrera y la rodilla derecho está en aguda: nada por encima de Z2.",
      "Este entreno dura 60′ y la rodilla derecho está en aguda: 40′ como máximo.",
      "Este entreno lleva un tramo seguido de 20′ y la rodilla derecho está en aguda: 8′ como máximo.",
    ]);
  });

  it("lo que él marcó solo como aviso, otra disciplina o sin lesión: nada", () => {
    const aviso = lesionSinCarrera({}, { solo_aviso: ["sin:carrera"] });
    expect(avisosDeLesionDelPedido({ disciplina: "carrera", zona: "Z4", duracionS: null, principal: null }, [aviso], CUANDO)).toEqual([]);
    expect(avisosDeLesionDelPedido({ disciplina: "ciclismo", zona: "Z4", duracionS: null, principal: null }, [lesionSinCarrera()], CUANDO)).toEqual([]);
    expect(avisosDeLesionDelPedido({ disciplina: "carrera", zona: "Z4", duracionS: null, principal: null }, [], CUANDO)).toEqual([]);
  });
});
