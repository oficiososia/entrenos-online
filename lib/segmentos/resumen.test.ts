import { describe, expect, it } from "vitest";

import {
  alTocarLaCabecera,
  columnasDeTiempos,
  fechaDeTabla,
  kmSolos,
  largoCorto,
  marcaDelPaso,
  masQueElMejor,
  medidasDelSegmento,
  ORDEN_INICIAL,
  ordenarLaLista,
  ordenarPasos,
  pendienteSola,
  reloj,
  resumenDePasos,
  ritmoDe,
  type SegmentoEnLaLista,
} from "./resumen";
import type { PasoPorSegmento } from "./segmento";

const paso = (id: string, dia: string, duracionS: number, extra: Partial<PasoPorSegmento> = {}): PasoPorSegmento => ({
  id,
  segmentoId: "s",
  athleteId: null,
  actividadId: `i${id}`,
  indice: 1,
  inicioAt: `${dia}T08:00:00.000Z`,
  duracionS,
  pausaS: 0,
  distanciaM: 6900,
  potenciaW: null,
  npW: null,
  fcMedia: null,
  cadencia: null,
  velocidadMs: 5,
  vamMh: null,
  calidad: "ok",
  ...extra,
});

describe("resumenDePasos", () => {
  it("el mejor es el más rápido de los `ok`; el último, el más reciente", () => {
    const pasos = [paso("1", "2026-06-03", 1264), paso("2", "2026-10-12", 1330), paso("3", "2026-08-01", 1300)];
    const r = resumenDePasos(pasos);
    expect(r.veces).toBe(3);
    expect(r.mejor?.duracionS).toBe(1264);
    expect(r.ultimo?.duracionS).toBe(1330);
    expect(r.deltaS).toBe(66);
  });

  it("un paso con el GPS dudoso o con parada no es el mejor, aunque sea el más rápido", () => {
    const r = resumenDePasos([paso("1", "2026-06-03", 1264), paso("2", "2026-07-01", 1100, { calidad: "gps_dudoso" }), paso("3", "2026-07-02", 1200, { calidad: "con_pausa", pausaS: 40 })]);
    expect(r.mejor?.duracionS).toBe(1264);
    expect(r.ultimo?.duracionS).toBe(1200);
    // El último va más rápido que el mejor y no es marca: la diferencia no baja de 0.
    expect(r.deltaS).toBe(0);
  });

  it("sin pasos, o sin ninguno `ok`", () => {
    expect(resumenDePasos([])).toEqual({ veces: 0, mejor: null, ultimo: null, deltaS: null });
    const r = resumenDePasos([paso("1", "2026-06-03", 900, { calidad: "gps_dudoso" })]);
    expect(r.mejor).toBeNull();
    expect(r.ultimo?.duracionS).toBe(900);
    expect(r.deltaS).toBeNull();
  });
});

describe("ordenarLaLista", () => {
  const seg = (nombre: string, ultimoDia: string | null, archivado = false): SegmentoEnLaLista => ({
    id: nombre,
    delEntrenador: false,
    athleteId: "a",
    nombre,
    deporte: "bici",
    tipo: "subida",
    largoM: 1000,
    subidaM: 50,
    pendientePct: 5,
    toleranciaM: 25,
    caja: [0, 0, 1, 1],
    version: 1,
    buscadoAt: null,
    archivadoAt: archivado ? "2026-11-01T00:00:00Z" : null,
    resumen: resumenDePasos(ultimoDia ? [paso("1", ultimoDia, 600)] : []),
  });
  it("los de pasada más reciente primero; sin pasadas, por nombre; los archivados, al final", () => {
    const lista = ordenarLaLista([seg("Zeta", null), seg("Viejo", "2026-03-01"), seg("Archivado", "2026-11-10", true), seg("Alfa", null), seg("Nuevo", "2026-11-12")]);
    expect(lista.map((s) => s.nombre)).toEqual(["Nuevo", "Viejo", "Alfa", "Zeta", "Archivado"]);
  });
});

describe("la tabla «Tiempos»", () => {
  const pasos = [
    paso("1", "2026-06-03", 1264, { potenciaW: 268, fcMedia: 164, vamMh: 1396 }),
    paso("2", "2026-10-12", 1330, { potenciaW: 251, fcMedia: null, vamMh: 1326 }),
    paso("3", "2025-08-01", 1300, { potenciaW: null, fcMedia: 150, vamMh: 1357 }),
  ];

  it("solo las columnas con dato en algún paso; en carrera, el ritmo antes que los vatios", () => {
    expect(columnasDeTiempos(pasos, "bici")).toEqual(["fecha", "tiempo", "potencia", "fc", "vam"]);
    expect(columnasDeTiempos(pasos, "carrera")).toEqual(["fecha", "tiempo", "ritmo", "potencia", "fc", "vam"]);
    expect(columnasDeTiempos([paso("1", "2026-06-03", 600)], "bici")).toEqual(["fecha", "tiempo"]);
  });

  it("al abrir, el más reciente primero", () => {
    expect(ordenarPasos(pasos, ORDEN_INICIAL).map((p) => p.id)).toEqual(["2", "1", "3"]);
  });

  it("tocar una cabecera ordena por ella; otra vez, al revés; el tiempo empieza por el más rápido", () => {
    const porTiempo = alTocarLaCabecera(ORDEN_INICIAL, "tiempo");
    expect(porTiempo).toEqual({ por: "tiempo", ascendente: true });
    expect(ordenarPasos(pasos, porTiempo).map((p) => p.id)).toEqual(["1", "3", "2"]);
    expect(ordenarPasos(pasos, alTocarLaCabecera(porTiempo, "tiempo")).map((p) => p.id)).toEqual(["2", "3", "1"]);
    // Los vatios, de más a menos, y el que no los tiene, al final (en los dos sentidos).
    const porW = alTocarLaCabecera(porTiempo, "potencia");
    expect(ordenarPasos(pasos, porW).map((p) => p.id)).toEqual(["1", "2", "3"]);
    expect(ordenarPasos(pasos, alTocarLaCabecera(porW, "potencia")).map((p) => p.id)).toEqual(["2", "1", "3"]);
  });
});

describe("cómo se escribe", () => {
  it("el reloj y la diferencia", () => {
    expect(reloj(1264)).toBe("21:04");
    expect(reloj(221)).toBe("3:41");
    expect(reloj(3730)).toBe("1:02:10");
    expect(masQueElMejor(66)).toBe("+1:06");
    expect(masQueElMejor(0)).toBe("—");
    expect(masQueElMejor(null)).toBe("—");
    expect(masQueElMejor(-12)).toBe("−0:12");
  });

  it("la fecha, en la hora de Madrid y sin el año si es el de ahora", () => {
    expect(fechaDeTabla("2026-10-12T08:00:00Z")).toBe("12-oct-26");
    expect(fechaDeTabla("2026-10-12T08:00:00Z", 2026)).toBe("12-oct");
    expect(fechaDeTabla("2026-10-12T08:00:00Z", 2027)).toBe("12-oct-26");
    // Las 23:30 UTC del 31 de diciembre ya son el 1 de enero en Madrid.
    expect(fechaDeTabla("2026-12-31T23:30:00Z")).toBe("1-ene-27");
  });

  it("las medidas", () => {
    expect(largoCorto(6900)).toBe("6,9 km");
    expect(largoCorto(1820)).toBe("1,82 km");
    expect(largoCorto(42_300)).toBe("42,3 km");
    expect(largoCorto(850)).toBe("850 m");
    expect(kmSolos(6900)).toBe("6,9");
    expect(kmSolos(850)).toBe("0,85");
    expect(pendienteSola(7.1)).toBe("7,1");
    expect(pendienteSola(0.2)).toBe("—");
    expect(medidasDelSegmento({ largoM: 6900, pendientePct: 7.1, subidaM: 490 })).toBe("6,9 km · 7,1 % · 490 m+");
    expect(medidasDelSegmento({ largoM: 1200, pendientePct: 0.1, subidaM: 0 })).toBe("1,2 km");
    expect(ritmoDe(1000 / 272)).toBe("4:32");
    expect(ritmoDe(null)).toBe("—");
  });

  it("la marca de un paso que no es limpio", () => {
    expect(marcaDelPaso({ calidad: "ok", pausaS: 0 })).toBeNull();
    expect(marcaDelPaso({ calidad: "gps_dudoso", pausaS: 0 })).toEqual({ signo: "~", texto: "GPS dudoso" });
    expect(marcaDelPaso({ calidad: "con_pausa", pausaS: 95 })).toEqual({ signo: "⏸", texto: "Con una parada de 1:35" });
  });
});
