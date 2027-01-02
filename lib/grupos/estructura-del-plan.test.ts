import { describe, expect, it } from "vitest";

import {
  esDescarga,
  estructuraParaElAtleta,
  lunesDe,
  tiposDeSemana,
  type EstructuraDelPlan,
} from "./estructura-del-plan";
import { shiftIso } from "@/lib/periodization/utils";

/** El plan de un grupo de 12 semanas: tres bloques de 4 y el tipo de cada semana con SU ciclo. */
function planDelGrupo(ciclo: number | null): EstructuraDelPlan {
  const inicio = "2026-10-19";
  const bloques = [1, 2, 3].map((phase_id, i) => ({
    phase_id,
    start_date: shiftIso(inicio, i * 28),
    end_date: shiftIso(inicio, i * 28 + 27),
    order_index: i,
    loading_pattern: null,
  }));
  const semanas = Array.from({ length: 12 }, (_, i) => ({
    bloque: Math.floor(i / 4),
    week_start: shiftIso(inicio, i * 7),
  }));
  const tipos = tiposDeSemana(bloques, semanas, ciclo);
  return {
    start_date: inicio,
    end_date: shiftIso(inicio, 12 * 7 - 1),
    bloques,
    semanas: semanas.map((s, i) => ({ ...s, microcycle_type: tipos[i]! })),
  };
}

describe("la estructura del plan del grupo", () => {
  it("con ciclo 3+1 hay descargas en el plan, una por bloque de 4 semanas", () => {
    const e = planDelGrupo(3);
    expect(e.semanas).toHaveLength(12);
    expect(e.semanas.filter((s) => esDescarga(s.microcycle_type)).map((s) => s.bloque)).toEqual([0, 1, 2]);
  });

  it("D7 · la copia para un atleta con ciclo propio: mismas semanas, SUS descargas", () => {
    const grupo = planDelGrupo(3);
    const atleta = estructuraParaElAtleta(grupo, 1);
    expect(atleta.semanas.map((s) => s.week_start)).toEqual(grupo.semanas.map((s) => s.week_start));
    const descargasGrupo = grupo.semanas.filter((s) => esDescarga(s.microcycle_type)).length;
    const descargasAtleta = atleta.semanas.filter((s) => esDescarga(s.microcycle_type)).length;
    expect(descargasAtleta).toBeGreaterThan(descargasGrupo);
    // Sin ciclo propio: idéntica a la del grupo.
    expect(estructuraParaElAtleta(grupo, null).semanas).toEqual(grupo.semanas);
  });

  it("el lunes de una fecha", () => {
    expect(lunesDe("2026-10-22")).toBe("2026-10-19");
  });
});
