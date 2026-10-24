/**
 * El «＋» con una lesión: lo que su lesión cambia baja al final con «por
 * lesión» (no desaparece) y lo que propone en su lugar sube arriba con su
 * registro para «Devolver». Puro.
 */
import { describe, expect, it } from "vitest";

import { entrada, indice } from "@/lib/athletes/lesiones/datos-de-prueba";
import type { Sugerencia, SugerenciasPorDisciplina } from "./sugeridor-de-huecos";
import { sugerenciasConLesion, type EntradaDelHuecoPorLesion } from "./sugeridor-por-lesion";

const sug = (over: Partial<Sugerencia>): Sugerencia => ({
  clave: "k",
  disciplina: "carrera",
  regla: "fase_y_semana",
  etiquetas: [{ texto: "Foto", aviso: false }],
  puntos: 10,
  workoutId: 304,
  copiarDe: null,
  familia: "fam-3-4",
  zona: "Z4",
  nivel: 6,
  peldano: { de: null, a: 1, total: 1 },
  titulo: null,
  ...over,
});

function hueco(): EntradaDelHuecoPorLesion {
  const { lesiones, fases, diasDePiscina, catalogo, hoy } = entrada();
  return {
    fecha: "2026-10-28",
    estaSemana: [],
    index: indice(),
    nivelNPorId: new Map([[60, 6]]),
    lesion: { lesiones, ...(fases ? { fases } : {}), diasDePiscina, catalogo, hoy },
  };
}

describe("sugerenciasConLesion", () => {
  it("la de carrera baja al final marcada y la bici que propone sube arriba", () => {
    const porDisciplina: SugerenciasPorDisciplina[] = [
      { disciplina: "carrera", sugerencias: [sug({ clave: "c1" })], nota: null },
      { disciplina: "ciclismo", sugerencias: [sug({ clave: "b1", disciplina: "ciclismo", workoutId: 202, zona: "Z2" })], nota: null },
    ];
    const out = sugerenciasConLesion(porDisciplina, hueco());
    const carrera = out.find((d) => d.disciplina === "carrera")!;
    expect(carrera.sugerencias[0]).toMatchObject({ clave: "c1", porLesion: { prohibida: true } });
    expect(carrera.sugerencias[0]!.etiquetas[0]).toEqual({ texto: "por lesión", aviso: true });
    const bici = out.find((d) => d.disciplina === "ciclismo")!;
    expect(bici.sugerencias.map((s) => s.clave)).toEqual(["c1:lesion", "b1"]);
    expect(bici.sugerencias[0]).toMatchObject({
      workoutId: 204,
      porLesion: { prohibida: false, registro: { injuryId: "inj", stageId: "e1", accion: "sustituir", antes: { workoutId: 304, disciplina: "carrera" } } },
    });
  });

  it("sin nada que la lesión toque, todo igual", () => {
    const d: SugerenciasPorDisciplina[] = [{ disciplina: "natacion", sugerencias: [sug({ disciplina: "natacion", workoutId: 104 })], nota: null }];
    expect(sugerenciasConLesion(d, hueco())).toEqual(d);
  });

  it("cada sugerencia se adapta sola: dos de carrera dura el mismo día no se estorban", () => {
    const d: SugerenciasPorDisciplina[] = [
      { disciplina: "carrera", sugerencias: [sug({ clave: "c1" }), sug({ clave: "c2", workoutId: 305, zona: "Z5" })], nota: null },
    ];
    const bici = sugerenciasConLesion(d, hueco()).find((x) => x.disciplina === "ciclismo")!;
    expect(bici.sugerencias.map((s) => s.zona)).toEqual(["Z4", "Z5"]);
  });
});
