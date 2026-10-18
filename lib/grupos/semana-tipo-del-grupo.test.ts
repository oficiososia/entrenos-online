import { describe, expect, it } from "vitest";

import { MAX_QUALITY_PINS_PER_DISCIPLINE, type DayPreferenceItem } from "@/lib/periodization/day-preferences";
import { alternarDia, diasMarcados, propuestaDelEntrenador } from "./semana-tipo-del-grupo";

const larga = (d: string, dia: number): DayPreferenceItem => ({ disciplineCode: d, slotKind: "larga", dayOfWeek: dia });
const calidad = (d: string, dia: number): DayPreferenceItem => ({ disciplineCode: d, slotKind: "calidad", dayOfWeek: dia });

describe("alternarDia — el gesto de un chip de la semana tipo", () => {
  it("la larga es UNA por deporte: marcar otro día la mueve", () => {
    const r = alternarDia([larga("ciclismo", 6)], { disciplina: "ciclismo", tipo: "larga", dia: 7 });
    expect(r).toEqual({ ok: true, activar: true, prefs: [larga("ciclismo", 7)] });
  });

  it("la calidad AÑADE días y tocar uno marcado lo quita", () => {
    const una = alternarDia([calidad("carrera", 2)], { disciplina: "carrera", tipo: "calidad", dia: 4 });
    expect(una.ok && diasMarcados(una.prefs, "carrera", "calidad")).toEqual([2, 4]);
    const quitada = alternarDia(una.ok ? una.prefs : [], { disciplina: "carrera", tipo: "calidad", dia: 2 });
    expect(quitada).toEqual({ ok: true, activar: false, prefs: [calidad("carrera", 4)] });
  });

  it("el máximo de días de calidad: el siguiente no entra; los de otro deporte sí", () => {
    const llenas = [1, 3, 5].slice(0, MAX_QUALITY_PINS_PER_DISCIPLINE).map((d) => calidad("carrera", d));
    expect(alternarDia(llenas, { disciplina: "carrera", tipo: "calidad", dia: 6 })).toEqual({ ok: false, motivo: "tope" });
    expect(alternarDia(llenas, { disciplina: "natacion", tipo: "calidad", dia: 6 }).ok).toBe(true);
    // Lleno, quitar uno sí se puede.
    expect(alternarDia(llenas, { disciplina: "carrera", tipo: "calidad", dia: 1 }).ok).toBe(true);
  });

  it("larga y calidad del mismo deporte no se pisan", () => {
    const r = alternarDia([calidad("ciclismo", 7)], { disciplina: "ciclismo", tipo: "larga", dia: 7 });
    expect(r.ok && r.prefs).toEqual([calidad("ciclismo", 7), larga("ciclismo", 7)]);
  });
});

describe("propuestaDelEntrenador — su semana tipo como propuesta del grupo", () => {
  it("solo los tres deportes, la larga única y la calidad hasta el máximo", () => {
    const p = propuestaDelEntrenador([
      larga("ciclismo", 7),
      larga("ciclismo", 6),
      calidad("carrera", 2),
      calidad("carrera", 2),
      calidad("carrera", 4),
      calidad("carrera", 5),
      calidad("carrera", 6),
      calidad("gimnasio", 1),
    ]);
    expect(diasMarcados(p, "ciclismo", "larga")).toEqual([7]);
    expect(diasMarcados(p, "carrera", "calidad")).toHaveLength(MAX_QUALITY_PINS_PER_DISCIPLINE);
    expect(p.some((x) => x.disciplineCode === "gimnasio")).toBe(false);
  });
});
