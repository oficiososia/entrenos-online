// ESPEJO en entrenos-atleta/lib/grupo-social/metas-mes.test.ts — idéntico (ORIGINAL aquí, 8-nov-2026).
import { describe, expect, it } from "vitest";

import {
  PARAMETROS_METAS_MES,
  aporteConTope,
  cifrasVisibles,
  diaDelMes,
  filasDeMetas,
  formatearMeta,
  hechoContado,
  mesesAMostrar,
  nombreDelMes,
  objetivoDelMes,
  participantesEfectivos,
  recordDelGrupo,
  referenciaDeAtleta,
  resumenDelMesCerrado,
  ritmoDelMes,
  vistaDeMetaMensual,
  type FilaMetaMes,
} from "@/lib/grupo-social/metas-mes";

describe("la referencia de un atleta", () => {
  it("es la media de lo hecho en los meses de su ventana", () => {
    expect(referenciaDeAtleta([10, 10, 10])).toBe(10);
    expect(referenciaDeAtleta([6, 0, 12])).toBe(6);
  });

  it("sin datos en la ventana no pesa: 0", () => {
    expect(referenciaDeAtleta([])).toBe(0);
  });

  it("un lesionado: el plan adaptado por el entrenador la recorta, sin mirar ninguna lesión", () => {
    expect(referenciaDeAtleta([10, 10, 10], 4)).toBe(4);
    expect(referenciaDeAtleta([10, 10, 10], 40)).toBe(10); // el plan no la SUBE
  });

  it("un plan sin dato en esa unidad (null) o a cero no recorta", () => {
    expect(referenciaDeAtleta([10, 10], null)).toBe(10);
    expect(referenciaDeAtleta([10, 10], 0)).toBe(10);
  });
});

describe("el tope del 130 %", () => {
  it("corta al fuera de serie en la barra", () => {
    expect(aporteConTope(30, 10)).toBeCloseTo(13);
    expect(aporteConTope(12, 10)).toBe(12);
  });

  it("sin referencia o sin nada hecho no suma", () => {
    expect(aporteConTope(5, 0)).toBe(0);
    expect(aporteConTope(0, 10)).toBe(0);
  });

  it("el grupo del ejemplo del diseño: nadie lo carga solo", () => {
    const partes = [
      { real: 30, referencia: 10 },
      { real: 10, referencia: 10 },
      { real: 10, referencia: 10 },
      { real: 10, referencia: 4 }, // lesionada, plan de 4
      { real: 3, referencia: 2 },
    ];
    expect(hechoContado(partes)).toBeCloseTo(13 + 10 + 10 + 5.2 + 2.6);
    // sin tope, el primero aportaría 30 de 63 (48 %); con tope, 13 de 40,8 (32 %)
    expect(13 / hechoContado(partes)).toBeLessThan(0.33);
  });
});

describe("el objetivo del mes", () => {
  const partes = [
    { real: 0, referencia: 10 },
    { real: 0, referencia: 10 },
    { real: 0, referencia: 10 },
    { real: 0, referencia: 4 },
    { real: 0, referencia: 2 },
  ];

  it("suma de referencias × 1,05", () => {
    expect(objetivoDelMes(partes)).toBeCloseTo(36 * 1.05);
  });

  it("descarga ×0,75; sin meta, nada; el manual manda sobre todo", () => {
    expect(objetivoDelMes(partes, { modo: "descarga" })).toBeCloseTo(36 * 1.05 * 0.75);
    expect(objetivoDelMes(partes, { modo: "sin_meta" })).toBeNull();
    expect(objetivoDelMes(partes, { manual: 50 })).toBe(50);
    expect(objetivoDelMes(partes, { modo: "sin_meta", manual: 50 })).toBeNull();
  });

  it("excluir a un atleta (en silencio): no pesa ni suma", () => {
    const sin = partes.map((p, i) => (i === 0 ? { ...p, excluido: true } : p));
    expect(participantesEfectivos(sin)).toHaveLength(4);
    expect(objetivoDelMes(sin)).toBeCloseTo(26 * 1.05);
    expect(hechoContado(sin.map((p) => ({ ...p, real: 10 })))).toBeCloseTo(10 + 10 + 5.2 + 2.6);
  });

  it("nadie con referencia: no hay meta", () => {
    expect(objetivoDelMes([{ real: 3, referencia: 0 }])).toBeNull();
    expect(objetivoDelMes([])).toBeNull();
  });
});

describe("el récord del grupo", () => {
  const mes = (mesIso: string, partes: [number, number][]) => ({ mes: mesIso, partes: partes.map(([real, referencia]) => ({ real, referencia })) });

  it("es el mejor mes con topes; hace falta histórico", () => {
    const h = [mes("2026-08", [[5, 0], [5, 0]]), mes("2026-09", [[10, 10], [8, 10]]), mes("2026-10", [[40, 10], [8, 10]])];
    // octubre: 13 + 8 = 21 (el 40 se corta a 13)
    expect(recordDelGrupo(h)).toBeCloseTo(21);
  });

  it("con menos de 3 meses con actividad no hay récord", () => {
    expect(recordDelGrupo([mes("2026-09", [[10, 10]]), mes("2026-10", [[10, 10]])])).toBeNull();
  });
});

describe("el mínimo de participantes", () => {
  it("con menos de 3 OTROS no se enseñan cifras; el entrenador ve siempre", () => {
    expect(cifrasVisibles(2, false)).toBe(false);
    expect(cifrasVisibles(3, false)).toBe(true);
    expect(cifrasVisibles(0, true)).toBe(true);
  });
});

describe("el cierre del mes (día 1)", () => {
  it("el día 1 se enseña el mes que cierra, con su resumen; hasta el 7", () => {
    expect(mesesAMostrar("2026-12-01")).toEqual({ actual: "2026-12", cerrado: "2026-11" });
    expect(mesesAMostrar("2026-12-07")).toEqual({ actual: "2026-12", cerrado: "2026-11" });
    expect(mesesAMostrar("2026-12-08")).toEqual({ actual: "2026-12", cerrado: null });
  });

  it("enero mira a diciembre del año anterior; el último día del mes aún no cierra", () => {
    expect(mesesAMostrar("2027-01-02")).toEqual({ actual: "2027-01", cerrado: "2026-12" });
    expect(mesesAMostrar("2026-11-30")).toEqual({ actual: "2026-11", cerrado: null });
  });

  it("el día y los días del mes (febrero bisiesto incluido)", () => {
    expect(diaDelMes("2026-11-08")).toEqual({ dia: 8, dias: 30 });
    expect(diaDelMes("2028-02-29")).toEqual({ dia: 29, dias: 29 });
  });

  it("«4 metas de 6» y el récord", () => {
    const f = (alcanzada: boolean, record_batido = false): FilaMetaMes => ({
      mes: "2026-11", clave: "total", unidad: "h", modo: "auto", hecho: 1, objetivo: 1, record: null, alcanzada, record_batido, mi_parte: null, participantes: 5,
    });
    expect(resumenDelMesCerrado([f(true), f(true, true), f(false)])).toEqual({ conseguidas: 2, total: 3, record: true });
    expect(resumenDelMesCerrado([])).toBeNull();
  });
});

describe("el ritmo del mes: solo en positivo", () => {
  it("por delante, al ritmo, o nada (nunca «atrasado»)", () => {
    // día 15 de 30: lo ideal es la mitad
    expect(ritmoDelMes(60, 100, 15, 30)).toBe("por_delante");
    expect(ritmoDelMes(50, 100, 15, 30)).toBe("al_ritmo");
    expect(ritmoDelMes(46, 100, 15, 30)).toBe("al_ritmo");
    expect(ritmoDelMes(20, 100, 15, 30)).toBeNull();
  });

  it("sin cifras o sin objetivo, nada", () => {
    expect(ritmoDelMes(null, 100, 15, 30)).toBeNull();
    expect(ritmoDelMes(10, null, 15, 30)).toBeNull();
    expect(ritmoDelMes(10, 0, 15, 30)).toBeNull();
  });
});

describe("lo que se pinta", () => {
  const fila = (campos: Partial<FilaMetaMes> = {}): FilaMetaMes => ({
    mes: "2026-11", clave: "natacion", unidad: "km", modo: "auto",
    hecho: 31, objetivo: 101, record: 118, alcanzada: false, record_batido: false, mi_parte: 6.4, participantes: 6,
    ...campos,
  });

  it("escribe las cifras con su unidad", () => {
    expect(formatearMeta("km", 31)).toBe("31 km");
    expect(formatearMeta("km", 6.44)).toBe("6,4 km");
    expect(formatearMeta("h", 212)).toBe("212 h");
    expect(formatearMeta("sesiones", 19)).toBe("19 ses.");
    expect(nombreDelMes("2026-11")).toBe("noviembre");
  });

  it("la barra tiene escala común y las dos marcas", () => {
    const v = vistaDeMetaMensual(fila(), "2026-11-08");
    expect(v.tipo).toBe("barra");
    expect(v.relleno).toBeCloseTo((31 / 118) * 100);
    expect(v.marcaMeta).toBeCloseTo((101 / 118) * 100);
    expect(v.marcaRecord).toBe(100);
    expect(v.miParte).toBe("6,4 km");
  });

  it("si lo hecho pasa del récord, la escala sube y la barra no se sale", () => {
    const v = vistaDeMetaMensual(fila({ hecho: 130, record_batido: true, alcanzada: true }), "2026-11-20");
    expect(v.relleno).toBe(100);
    expect(v.marcaRecord).toBeLessThan(100);
  });

  it("en un grupo pequeño no hay cifras: solo si se llegó", () => {
    const sin = vistaDeMetaMensual(fila({ hecho: null, objetivo: null, record: null, alcanzada: true, participantes: null }), "2026-11-08");
    expect(sin).toMatchObject({ tipo: "sin_cifras", hecho: null, objetivo: null, ritmo: null });
    expect(sin.texto).toContain("meta conseguida");
    expect(vistaDeMetaMensual(fila({ hecho: null, objetivo: null, record: null }), "2026-11-08").texto).toContain("en marcha");
  });

  it("un mes cerrado no lleva ritmo", () => {
    expect(vistaDeMetaMensual(fila({ hecho: 101 }), "2026-12-01", true).ritmo).toBeNull();
  });

  it("las filas de la base se validan y se ordenan: el Total primero", () => {
    const filas = filasDeMetas([
      { mes: "2026-11-01", clave: "ciclismo", modo: "auto", hecho: "74.0", objetivo: "96.0", record: null, alcanzada: false, record_batido: false, mi_parte: "12.0", participantes: 6 },
      { mes: "2026-11-01", clave: "total", modo: "descarga", hecho: "212", objetivo: "240", record: "308", alcanzada: true, record_batido: false, mi_parte: null, participantes: 6 },
      { mes: "2026-11-01", clave: "otra" },
      null,
    ]);
    expect(filas.map((f) => f.clave)).toEqual(["total", "ciclismo"]);
    expect(filas[0]).toMatchObject({ mes: "2026-11", unidad: "h", modo: "descarga", hecho: 212, record: 308, mi_parte: null });
    expect(filas[1]).toMatchObject({ hecho: 74, record: null, mi_parte: 12 });
    expect(filasDeMetas("nada")).toEqual([]);
  });

  it("los parámetros son los del diseño", () => {
    expect(PARAMETROS_METAS_MES).toMatchObject({ factor: 1.05, tope: 1.3, mesesReferencia: 3, descarga: 0.75, recordMinimoMeses: 3 });
  });
});
