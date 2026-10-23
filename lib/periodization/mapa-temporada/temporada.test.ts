import { describe, expect, it } from "vitest";

import { borradorEnBlanco, semanasDelBorrador } from "./borrador";
import {
  aperturaDelMes,
  carrilesDeCarreras,
  esMes,
  etiquetaDelMes,
  finParaVerElMes,
  lunesDelMes,
  mesesDeLasSemanas,
  mesParaLaSemana,
  semanaDeFecha,
  semanasDeLaTemporada,
  sumarMeses,
} from "./temporada";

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

describe("el MES debajo del mapa: sus semanas, de lunes a domingo", () => {
  it("octubre de 2026 (el 1 es jueves, el 31 sábado): cinco filas, la primera partida con septiembre", () => {
    expect(lunesDelMes("2026-10")).toEqual(["2026-09-28", "2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26"]);
  });

  it("noviembre de 2026 (el 1 es domingo): seis filas, de la que tiene el 1 a la que tiene el 30", () => {
    expect(lunesDelMes("2026-11")).toEqual([
      "2026-10-26",
      "2026-11-02",
      "2026-11-09",
      "2026-11-16",
      "2026-11-23",
      "2026-11-30",
    ]);
  });

  it("febrero de 2027 (empieza en lunes y acaba en domingo): cuatro filas justas, ninguna partida", () => {
    expect(lunesDelMes("2027-02")).toEqual(["2027-02-01", "2027-02-08", "2027-02-15", "2027-02-22"]);
  });

  it("febrero bisiesto de 2028: el 29 (martes) mete su semana", () => {
    expect(lunesDelMes("2028-02").at(-1)).toBe("2028-02-28");
  });

  it("una semana partida sale en los DOS meses", () => {
    expect(lunesDelMes("2026-09")).toContain("2026-09-28");
    expect(lunesDelMes("2026-10")).toContain("2026-09-28");
  });

  it("sumar meses cruza el año en los dos sentidos", () => {
    expect(sumarMeses("2026-10", 1)).toBe("2026-11");
    expect(sumarMeses("2026-12", 1)).toBe("2027-01");
    expect(sumarMeses("2027-01", -1)).toBe("2026-12");
    expect(sumarMeses("2026-10", -22)).toBe("2024-12");
    expect(sumarMeses("2026-10", 0)).toBe("2026-10");
  });

  it("`?mes=` solo vale si es YYYY-MM con un mes de verdad", () => {
    expect(esMes("2026-10")).toBe(true);
    expect(esMes("2026-13")).toBe(false);
    expect(esMes("2026-00")).toBe(false);
    expect(esMes("2026-1")).toBe(false);
    expect(esMes("2026-10-01")).toBe(false);
    expect(esMes(undefined)).toBe(false);
  });

  it("«Octubre 2026»", () => {
    expect(etiquetaDelMes("2026-10")).toBe("Octubre 2026");
    expect(etiquetaDelMes("2027-01")).toBe("Enero 2027");
    expect(etiquetaDelMes("2027-12")).toBe("Diciembre 2027");
  });
});

describe("la temporada crece al navegar: el fin que hace falta para ver el mes", () => {
  it("un mes más allá del fin: el domingo de su última semana (también la partida con el mes siguiente)", () => {
    // Plan hasta el domingo 31-ene-2027.
    expect(finParaVerElMes("2027-01-31", "2027-02")).toBe("2027-02-28");
    // Marzo de 2027 acaba en miércoles: su última semana llega al 4-abr.
    expect(finParaVerElMes("2027-01-31", "2027-03")).toBe("2027-04-04");
  });

  it("un mes que el plan ya cubre (o anterior) no cambia nada: nunca acorta", () => {
    expect(finParaVerElMes("2027-01-31", "2027-01")).toBeNull();
    expect(finParaVerElMes("2027-01-31", "2026-10")).toBeNull();
  });

  it("la semana partida del final del mes cuenta: noviembre de 2026 llega al 6-dic", () => {
    expect(finParaVerElMes("2026-12-06", "2026-11")).toBeNull();
    expect(finParaVerElMes("2026-11-29", "2026-11")).toBe("2026-12-06");
    expect(finParaVerElMes("2026-12-27", "2026-12")).toBe("2027-01-03");
  });
});

describe("tocar una semana en el mapa salta a su mes", () => {
  it("una semana que no se ve: al mes de su lunes (el mismo bajo el que la pone la tabla)", () => {
    expect(mesParaLaSemana("2026-12-07", "2026-10")).toBe("2026-12");
    expect(mesParaLaSemana("2026-11-30", "2026-10")).toBe("2026-11");
  });

  it("una semana partida que ya se ve no mueve el mes", () => {
    // 26-oct → 1-nov: está en octubre y en noviembre.
    expect(mesParaLaSemana("2026-10-26", "2026-11")).toBe("2026-11");
    expect(mesParaLaSemana("2026-10-26", "2026-10")).toBe("2026-10");
    expect(mesParaLaSemana("2026-09-28", "2026-10")).toBe("2026-10");
  });

  it("sin mes a la vista, el de su lunes", () => {
    expect(mesParaLaSemana("2026-09-28", null)).toBe("2026-09");
  });
});

describe("con qué semana y mes se abre", () => {
  const plan = { inicio: "2026-10-19", fin: "2027-01-31" };

  it("sin pedir nada, hoy dentro del plan: su semana resaltada y su mes", () => {
    expect(aperturaDelMes({ plan, hoy: "2026-11-11" })).toEqual({ semana: "2026-11-09", mes: "2026-11" });
  });

  it("hoy antes del plan: la primera semana del plan y SU mes", () => {
    expect(aperturaDelMes({ plan: { inicio: "2026-12-07", fin: "2027-03-28" }, hoy: "2026-10-16" })).toEqual({
      semana: "2026-12-07",
      mes: "2026-12",
    });
  });

  it("hoy es 1-oct (semana del 28-sep): se abre OCTUBRE, el mes de hoy", () => {
    expect(aperturaDelMes({ plan: { inicio: "2026-09-07", fin: "2026-12-27" }, hoy: "2026-10-01" })).toEqual({
      semana: "2026-09-28",
      mes: "2026-10",
    });
  });

  it("la semana pedida se resalta y abre su mes", () => {
    expect(aperturaDelMes({ plan, hoy: "2026-10-16", semana: "2026-12-14" })).toEqual({ semana: "2026-12-14", mes: "2026-12" });
  });

  it("`?mes=` manda; sin semana pedida no se resalta ninguna", () => {
    expect(aperturaDelMes({ plan, hoy: "2026-10-16", mes: "2027-01" })).toEqual({ semana: null, mes: "2027-01" });
    expect(aperturaDelMes({ plan, hoy: "2026-10-16", mes: "2027-01", semana: "2027-01-11" })).toEqual({
      semana: "2027-01-11",
      mes: "2027-01",
    });
  });

  it("un `?mes=` que no es un mes se ignora", () => {
    expect(aperturaDelMes({ plan, hoy: "2026-11-11", mes: "noviembre" })).toEqual({ semana: "2026-11-09", mes: "2026-11" });
  });
});
