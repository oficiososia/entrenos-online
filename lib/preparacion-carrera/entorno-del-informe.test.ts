import { describe, expect, it } from "vitest";

import MUESTRA from "./entorno-de-muestra.json";
import {
  cabeceraDeDistancia,
  delTipo,
  desdeLaMejorReferencia,
  diasDeApertura,
  distanciaEnLaTabla,
  EN_EL_INFORME,
  entornoDelInforme,
  filasDeLaUltimaCarga,
  fmtDistancia,
  lugarDeFila,
  type LugarDelEntorno,
} from "./entorno-del-informe";

const lugares = (clave: "maraton-sevilla" | "im-barcelona"): LugarDelEntorno[] =>
  (MUESTRA[clave].entorno as Array<Record<string, unknown>>).map(lugarDeFila).filter((x): x is LugarDelEntorno => x !== null);

describe("los formatos y las fechas de apertura", () => {
  it("distancias y el día antes", () => {
    expect(fmtDistancia(234)).toBe("230 m");
    expect(fmtDistancia(2340)).toBe("2,3 km");
    // Se redondea ANTES de elegir la unidad: 996 m son «1 km», no «1000 m».
    expect(fmtDistancia(996)).toBe("1 km");
    expect(fmtDistancia(994)).toBe("990 m");
    expect(fmtDistancia(1000)).toBe("1 km");
    expect(diasDeApertura("2027-03-01")).toEqual({ dia_antes: "2027-02-28", dia_d: "2027-03-01" });
    expect(diasDeApertura(null)).toBeNull();
  });
});

describe("lugarDeFila", () => {
  it("lee una fila de la base y tira lo que no tiene forma", () => {
    const l = lugarDeFila({ tipo: "hotel", nombre: " Hotel  X ", lat: "41.6", lon: 2.6, distancia_m: 120.4, osm_tipo: "way", osm_id: 9, referencia: "salida", datos: { web: "ftp://x", estrellas: 9, telefono: "600" } });
    expect(l).toMatchObject({ tipo: "hotel", nombre: "Hotel X", lat: 41.6, distancia_m: 120, osm: "way/9", referencia: "salida", datos: {} });
    expect(lugarDeFila({ tipo: "bar", nombre: "X", lat: 1, lon: 1, distancia_m: 1 })).toBeNull();
    expect(lugarDeFila({ tipo: "hotel", nombre: "", lat: 1, lon: 1, distancia_m: 1 })).toBeNull();
    // Sin `referencia` (una fila de antes): la sede.
    expect(lugarDeFila({ tipo: "hotel", nombre: "X", lat: 1, lon: 1, distancia_m: 1 })?.referencia).toBe("sede");
  });
});

describe("entornoDelInforme — el recorte", () => {
  it("los más cercanos de cada tipo, hasta el tope, con su horario tal cual", () => {
    const e = entornoDelInforme(lugares("maraton-sevilla"), "2027-02-21");
    expect(e).toMatchObject({ fecha: "2027-02-21", referencia: "salida" });
    expect(delTipo(e, "hotel").length).toBeLessThanOrEqual(EN_EL_INFORME.hotel);
    expect(delTipo(e, "farmacia")).toHaveLength(2);
    const s = delTipo(e, "supermercado");
    expect(s.map((x) => x.distancia_m)).toEqual([...s.map((x) => x.distancia_m)].sort((a, b) => a - b));
    expect(s[0]!.datos.horario).toBe("Mo-Sa 09:00-21:30; Su off");
  });

  it("cada tipo se corta en su tope", () => {
    const muchos = Array.from({ length: 20 }, (_, i) => ({ ...lugares("maraton-sevilla")[0]!, nombre: `H${i}`, distancia_m: 1000 - i }));
    const e = entornoDelInforme(muchos, null);
    expect(e.fecha).toBeNull();
    expect(delTipo(e, "hotel").map((l) => l.distancia_m)).toEqual([981, 982, 983, 984, 985, 986, 987, 988]);
  });

  it("filas medidas desde sitios distintos: si hay de la salida, las de la sede se descartan", () => {
    const [a, b] = lugares("im-barcelona");
    const e = entornoDelInforme([a!, { ...b!, referencia: "sede" }], "2027-10-03");
    expect(e.referencia).toBe("salida");
    expect(e.lugares.map((l) => l.nombre)).toEqual([a!.nombre]);
    expect(entornoDelInforme([{ ...a!, referencia: "sede" }, { ...b!, referencia: "sede" }], null).referencia).toBe("sede");
  });
});

describe("la última carga y la mejor referencia", () => {
  const fila = (tipo: string, nombre: string, actualizado_at: string, referencia = "salida") => ({ tipo, nombre, actualizado_at, referencia });

  it("por tipo, solo las filas de su última carga (el importador pone el mismo `actualizado_at` a toda una carga)", () => {
    const filas = [
      fila("hotel", "Viejo, ya no sale en OSM", "2026-11-20T10:00:00+00:00"),
      fila("hotel", "Nuevo", "2026-11-28T09:00:00.123+00:00"),
      fila("hotel", "Nuevo 2", "2026-11-28T09:00:00.123+00:00"),
      // Una carga con `--tipos=farmacia` después: no tira los hoteles.
      fila("farmacia", "Farmacia vieja", "2026-11-28T09:00:00.123+00:00"),
      fila("farmacia", "Farmacia", "2026-11-28T12:00:00+00:00"),
    ];
    expect(filasDeLaUltimaCarga(filas).map((f) => f.nombre)).toEqual(["Nuevo", "Nuevo 2", "Farmacia"]);
    // Sin `actualizado_at` en ninguna (una lectura sin la columna): todas.
    expect(filasDeLaUltimaCarga([{ tipo: "hotel", nombre: "A" }, { tipo: "hotel", nombre: "B" }])).toHaveLength(2);
  });

  it("si hay filas medidas desde la salida, las de la sede fuera", () => {
    const [a, b] = lugares("im-barcelona");
    expect(desdeLaMejorReferencia([a!, { ...b!, referencia: "sede" }]).map((l) => l.nombre)).toEqual([a!.nombre]);
    expect(desdeLaMejorReferencia([{ ...a!, referencia: "sede" }])).toHaveLength(1);
  });

  it("la cabecera y la celda de la distancia, también con un informe viejo «mixto»", () => {
    const [a] = lugares("im-barcelona");
    expect(cabeceraDeDistancia("salida")).toBe("A la salida");
    expect(cabeceraDeDistancia("sede")).toBe("A la sede");
    expect(cabeceraDeDistancia("mixta")).toBe("Distancia");
    expect(distanciaEnLaTabla({ ...a!, distancia_m: 850, referencia: "sede" }, "mixta")).toBe("850 m · desde la sede");
    expect(distanciaEnLaTabla({ ...a!, distancia_m: 850, referencia: "salida" }, "mixta")).toBe("850 m · desde la salida");
    expect(distanciaEnLaTabla({ ...a!, distancia_m: 850 }, "salida")).toBe("850 m");
  });
});
