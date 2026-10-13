import { describe, expect, it } from "vitest";

import {
  esDescarga,
  estructuraDelPlanDelGrupo,
  estructuraParaElAtleta,
  lunesDe,
  semanasHastaLaCarrera,
} from "./estructura-del-plan";

describe("la estructura del plan del grupo", () => {
  it("bloques contiguos y una semana por lunes, del inicio a la carrera", () => {
    const e = estructuraDelPlanDelGrupo({ inicioLunes: "2026-10-19", semanas: 16, distancia: "olympic", ciclo: 3 });
    expect(e.semanas).toHaveLength(16);
    expect(e.semanas[0]!.week_start).toBe("2026-10-19");
    expect(e.semanas[15]!.week_start).toBe("2027-02-01");
    expect(e.end_date).toBe("2027-02-07");
    expect(e.bloques[0]!.start_date).toBe("2026-10-19");
    // Con ciclo 3+1 hay descargas en el plan.
    expect(e.semanas.some((s) => esDescarga(s.microcycle_type))).toBe(true);
  });

  it("D7 · la copia para un atleta con ciclo propio: mismas semanas, SUS descargas", () => {
    const grupo = estructuraDelPlanDelGrupo({ inicioLunes: "2026-10-19", semanas: 12, ciclo: 3 });
    const atleta = estructuraParaElAtleta(grupo, 1);
    expect(atleta.semanas.map((s) => s.week_start)).toEqual(grupo.semanas.map((s) => s.week_start));
    const descargasGrupo = grupo.semanas.filter((s) => esDescarga(s.microcycle_type)).length;
    const descargasAtleta = atleta.semanas.filter((s) => esDescarga(s.microcycle_type)).length;
    expect(descargasAtleta).toBeGreaterThan(descargasGrupo);
    // Sin ciclo propio: idéntica a la del grupo.
    expect(estructuraParaElAtleta(grupo, null).semanas).toEqual(grupo.semanas);
  });

  it("semanas hasta la carrera (incluida) y el lunes de una fecha", () => {
    expect(lunesDe("2026-10-22")).toBe("2026-10-19");
    expect(semanasHastaLaCarrera("2026-10-19", "2027-02-06")).toBe(16);
    expect(semanasHastaLaCarrera("2026-10-19", "2026-10-01")).toBeNull();
  });
});
