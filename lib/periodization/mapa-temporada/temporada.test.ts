import { describe, expect, it } from "vitest";

import { borradorEnBlanco, semanasDelBorrador } from "./borrador";
import { carrilesDeCarreras, mesesDeLasSemanas, semanaDeFecha, semanasDeLaTemporada } from "./temporada";

function plan(inicio: string, fin: string) {
  const r = borradorEnBlanco(inicio, fin);
  if (!r.ok) throw new Error(r.error);
  return r.borrador;
}

describe("las semanas de la temporada", () => {
  const p = plan("2026-10-19", "2027-01-31"); // 15 semanas

  it("van más allá del plan hasta la última carrera y su transición: ninguna fuera", () => {
    const s = semanasDeLaTemporada({
      semanasDelPlan: semanasDelBorrador(p),
      inicioDelPlan: p.inicio,
      carreras: [
        { fecha: "2027-01-30", diasTransicion: 7 },
        { fecha: "2027-09-25", diasTransicion: 14 }, // Banyoles, sábado
      ],
      semanasMinimas: 1,
    });
    expect(s[0]).toEqual({ lunes: "2026-10-19", bloque: 0 });
    // 25-sep-2027 + 14 días = 9-oct-2027 → semana del lunes 4-oct-2027.
    expect(s[s.length - 1]).toEqual({ lunes: "2027-10-04", bloque: null });
    expect(s.filter((x) => x.bloque != null)).toHaveLength(15);
    expect(semanaDeFecha(s.map((x) => x.lunes), "2027-09-25")).not.toBeNull();
  });

  it("si una carrera cae antes del inicio, la tabla empieza en su semana", () => {
    const s = semanasDeLaTemporada({
      semanasDelPlan: semanasDelBorrador(p),
      inicioDelPlan: p.inicio,
      carreras: [{ fecha: "2026-10-11", diasTransicion: 0 }],
      semanasMinimas: 1,
    });
    expect(s[0]).toEqual({ lunes: "2026-10-05", bloque: null });
    expect(s[2]).toEqual({ lunes: "2026-10-19", bloque: 0 });
  });

  it("sin carreras, son las del plan; y como poco un año entero (oct → oct)", () => {
    expect(semanasDeLaTemporada({ semanasDelPlan: semanasDelBorrador(p), inicioDelPlan: p.inicio, carreras: [], semanasMinimas: 1 })).toHaveLength(15);
    const año = semanasDeLaTemporada({ semanasDelPlan: semanasDelBorrador(p), inicioDelPlan: p.inicio, carreras: [] });
    expect(año).toHaveLength(52);
    expect(año[51]!.lunes).toBe("2027-10-11");
  });
});

describe("las carreras en carriles", () => {
  it("una que pisaría el nombre de la anterior baja de carril; las de subgrupo van debajo", () => {
    const c = carrilesDeCarreras(
      [
        { item: "nucia", semana: 15, ancho: 8, delGrupo: true },
        { item: "ciudad-real", semana: 19, ancho: 8, delGrupo: true },
        { item: "roquetas", semana: 26, ancho: 8, delGrupo: true },
        { item: "huesca", semana: 21, ancho: 4, delGrupo: false },
      ],
      52,
    );
    expect(c.map((l) => l.map((x) => x.item))).toEqual([["nucia", "roquetas"], ["ciudad-real"], ["huesca"]]);
    // La Nucía puede alargarse hasta Roquetas; Roquetas, 12 semanas.
    expect(c[0]!.map((x) => x.hasta)).toEqual([26, 38]);
    expect(c[1]![0]!.hasta).toBe(31);
  });
});

describe("los meses de la cabecera", () => {
  it("agrupan semanas consecutivas por el mes de su lunes", () => {
    expect(mesesDeLasSemanas(["2026-10-19", "2026-10-26", "2026-11-02", "2026-11-09", "2026-11-30", "2026-12-07"])).toEqual([
      { mes: "2026-10-01", semanas: 2 },
      { mes: "2026-11-01", semanas: 3 },
      { mes: "2026-12-01", semanas: 1 },
    ]);
  });
});
