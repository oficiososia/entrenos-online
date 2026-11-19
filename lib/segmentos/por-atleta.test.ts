import { describe, expect, it } from "vitest";

import {
  alTocarLaCabeceraPorAtleta,
  atletasDelSegmento,
  columnasPorAtleta,
  filasPorAtleta,
  ordenarLosDelEntrenador,
  ordenarPorAtleta,
  ORDEN_INICIAL_POR_ATLETA,
  resumenDelEntrenador,
  wKgCorto,
  wKgDe,
} from "./por-atleta";
import type { PasoPorSegmento } from "./segmento";

const paso = (id: string, athleteId: string | null, dia: string, duracionS: number, extra: Partial<PasoPorSegmento> = {}): PasoPorSegmento => ({
  id,
  segmentoId: "s",
  athleteId,
  actividadId: `i-${id}`,
  indice: 1,
  inicioAt: `${dia}T08:00:00Z`,
  duracionS,
  pausaS: 0,
  distanciaM: 6900,
  potenciaW: null,
  npW: null,
  fcMedia: null,
  cadencia: null,
  velocidadMs: null,
  vamMh: null,
  calidad: "ok",
  ...extra,
});

const NOMBRES = new Map([
  ["ana", "Ana Ruiz"],
  ["bea", "Bea Gil"],
]);

describe("wKgDe", () => {
  it("la potencia entre el peso de ese día", () => {
    expect(wKgDe(260, 65)).toBe(4);
  });
  it("sin potencia, sin peso o con un peso que no se cree, nada", () => {
    expect(wKgDe(null, 65)).toBeNull();
    expect(wKgDe(0, 65)).toBeNull();
    expect(wKgDe(260, null)).toBeNull();
    expect(wKgDe(260, undefined)).toBeNull();
    expect(wKgDe(260, 0)).toBeNull();
    expect(wKgDe(260, 143_000)).toBeNull();
    expect(wKgDe(260, Number.NaN)).toBeNull();
  });
  it("se escribe con dos decimales", () => {
    expect(wKgCorto(3.4169)).toBe("3,42");
    expect(wKgCorto(null)).toBe("—");
  });
});

describe("filasPorAtleta", () => {
  const PASOS = [
    paso("a1", "ana", "2026-06-03", 1264, { potenciaW: 268 }),
    paso("a2", "ana", "2026-10-12", 1330, { potenciaW: 251 }),
    paso("a3", "ana", "2026-11-02", 1200, { calidad: "gps_dudoso" }),
    paso("b1", "bea", "2026-10-12", 1100, { potenciaW: 300 }),
    paso("b2", "bea", "2026-10-20", 1090, { calidad: "con_pausa", pausaS: 40 }),
    paso("x1", "otro", "2026-10-12", 900),
    paso("x2", null, "2026-10-12", 900),
  ];
  const PESOS = new Map([
    ["i-a1", 64],
    ["i-a2", 66],
    ["i-b1", 0],
  ]);
  const filas = filasPorAtleta(PASOS, NOMBRES, PESOS);
  const de = (id: string) => filas.find((f) => f.paso.id === id)!;

  it("cada paso lleva su atleta; los de quien no es suyo (o sin atleta) no salen", () => {
    expect(filas.map((f) => [f.paso.id, f.atleta])).toEqual([
      ["a1", "Ana Ruiz"],
      ["a2", "Ana Ruiz"],
      ["a3", "Ana Ruiz"],
      ["b1", "Bea Gil"],
      ["b2", "Bea Gil"],
    ]);
  });

  it("la diferencia es contra el mejor de ESE atleta, nunca contra el de otro", () => {
    expect(de("a1")).toMatchObject({ esSuMejor: true, deltaS: 0 });
    expect(de("a2")).toMatchObject({ esSuMejor: false, deltaS: 66 });
    // Bea es más rápida que Ana: su mejor es el suyo.
    expect(de("b1")).toMatchObject({ esSuMejor: true, deltaS: 0 });
  });

  it("un paso que no es limpio no es marca, aunque sea más rápido: sale con su diferencia en negativo", () => {
    expect(de("a3")).toMatchObject({ esSuMejor: false, deltaS: -64 });
    expect(de("b2")).toMatchObject({ esSuMejor: false, deltaS: -10 });
  });

  it("quien no tiene ningún paso limpio no tiene mejor", () => {
    const solas = filasPorAtleta([paso("a3", "ana", "2026-11-02", 1200, { calidad: "gps_dudoso" })], NOMBRES);
    expect(solas[0]).toMatchObject({ esSuMejor: false, deltaS: null });
  });

  it("los W/kg salen del peso del día de CADA actividad", () => {
    expect(de("a1").wKg).toBeCloseTo(268 / 64, 6);
    expect(de("a2").wKg).toBeCloseTo(251 / 66, 6);
    // Sin potencia, sin peso guardado, o con un peso que no se cree.
    expect(de("a3").wKg).toBeNull();
    expect(de("b1").wKg).toBeNull();
    expect(de("b2").wKg).toBeNull();
  });

  it("las columnas: solo las que tienen dato; carrera lleva ritmo", () => {
    expect(columnasPorAtleta(filas, "bici")).toEqual(["atleta", "fecha", "tiempo", "delta", "potencia", "wkg"]);
    const corriendo = filasPorAtleta([paso("a1", "ana", "2026-06-03", 300, { velocidadMs: 4, fcMedia: 160, vamMh: 900 })], NOMBRES);
    expect(columnasPorAtleta(corriendo, "carrera")).toEqual(["atleta", "fecha", "tiempo", "delta", "ritmo", "fc", "vam"]);
    expect(columnasPorAtleta([], "bici")).toEqual(["atleta", "fecha", "tiempo", "delta"]);
  });

  it("los atletas con pasos, por nombre, con sus veces", () => {
    expect(atletasDelSegmento(filas)).toEqual([
      { id: "ana", nombre: "Ana Ruiz", veces: 3 },
      { id: "bea", nombre: "Bea Gil", veces: 2 },
    ]);
  });

  it("ordenar: por defecto el más reciente; por atleta, de la A a la Z y cada uno con lo último primero; sin dato, al final", () => {
    expect(ordenarPorAtleta(filas, ORDEN_INICIAL_POR_ATLETA).map((f) => f.paso.id)).toEqual(["a3", "b2", "a2", "b1", "a1"]);
    const porAtleta = alTocarLaCabeceraPorAtleta(ORDEN_INICIAL_POR_ATLETA, "atleta");
    expect(porAtleta).toEqual({ por: "atleta", ascendente: true });
    expect(ordenarPorAtleta(filas, porAtleta).map((f) => f.paso.id)).toEqual(["a3", "a2", "a1", "b2", "b1"]);
    const porVatios = alTocarLaCabeceraPorAtleta(porAtleta, "potencia");
    expect(porVatios).toEqual({ por: "potencia", ascendente: false });
    expect(ordenarPorAtleta(filas, porVatios).map((f) => f.paso.id)).toEqual(["b1", "a1", "a2", "a3", "b2"]);
    expect(alTocarLaCabeceraPorAtleta(porVatios, "potencia")).toEqual({ por: "potencia", ascendente: true });
    expect(alTocarLaCabeceraPorAtleta(porVatios, "tiempo")).toEqual({ por: "tiempo", ascendente: true });
  });
});

describe("la lista del entrenador", () => {
  it("el resumen: atletas distintos, veces y el último paso", () => {
    expect(resumenDelEntrenador([])).toEqual({ atletas: 0, veces: 0, ultimoAt: null });
    expect(
      resumenDelEntrenador([
        { athleteId: "ana", inicioAt: "2026-06-03T08:00:00Z" },
        { athleteId: "ana", inicioAt: "2026-10-12T08:00:00Z" },
        { athleteId: "bea", inicioAt: "2026-08-01T08:00:00Z" },
      ]),
    ).toEqual({ atletas: 2, veces: 3, ultimoAt: "2026-10-12T08:00:00Z" });
  });

  it("los archivados al final; antes, el de paso más reciente; sin pasos, por nombre", () => {
    const s = (nombre: string, ultimoAt: string | null, archivado = false) => ({
      nombre,
      archivadoAt: archivado ? "2026-11-01T00:00:00Z" : null,
      resumen: { atletas: 0, veces: ultimoAt ? 1 : 0, ultimoAt },
    });
    const lista = [s("Zeta", null), s("Viejo", "2026-12-01T00:00:00Z", true), s("Alfa", null), s("Junio", "2026-06-01T00:00:00Z"), s("Octubre", "2026-10-01T00:00:00Z")];
    expect(ordenarLosDelEntrenador(lista).map((x) => x.nombre)).toEqual(["Octubre", "Junio", "Alfa", "Zeta", "Viejo"]);
  });
});
