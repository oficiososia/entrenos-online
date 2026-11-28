import { describe, expect, it } from "vitest";

import {
  CLAVES_DE_RESPUESTA,
  entradaDelCatalogoDeFila,
  entradasParaLaIA,
  informeDeFila,
  momentoDeRegenerar,
  tieneClavesProhibidasParaLaIA,
  USAR_PESO_DEL_ATLETA,
  validarRespuestas,
  type CifrasDelInforme,
} from "./modelo";

const CIFRAS: CifrasDelInforme = {
  duracion_estimada_min: 225,
  hidratos_g_h: { min: 60, max: 90 },
  hidratacion: { banda: "moderada", motivo: null },
  sodio: { banda: null, motivo: "sin_datos" },
  clima: null,
  avisos: [],
};

describe("momentoDeRegenerar — la D-7", () => {
  it("siete días antes, a las 5:00 UTC", () => {
    expect(momentoDeRegenerar("2027-02-21")).toBe("2027-02-14T05:00:00.000Z");
    expect(momentoDeRegenerar("2027-03-03")).toBe("2027-02-24T05:00:00.000Z");
  });

  it("sin fecha o con una que no existe, null", () => {
    expect(momentoDeRegenerar(null)).toBeNull();
    expect(momentoDeRegenerar("2027-02-30")).toBeNull();
    expect(momentoDeRegenerar("21/02/2027")).toBeNull();
  });
});

describe("validarRespuestas — la misma regla que la base", () => {
  it("acepta los tramos y un tiempo entero; deja fuera los null", () => {
    expect(validarRespuestas({ objetivo: "terminar", tiempo_objetivo_min: 210, sesion_larga_min: null })).toEqual({
      objetivo: "terminar",
      tiempo_objetivo_min: 210,
    });
    expect(validarRespuestas({})).toEqual({});
  });

  it("rechaza el peso, el texto libre, valores inventados y tiempos raros", () => {
    expect(validarRespuestas({ peso_kg: 70 })).toBeNull();
    expect(validarRespuestas({ comentario: "algo" })).toBeNull();
    expect(validarRespuestas({ hidratos_entreno_g_h: "90" })).toBeNull();
    expect(validarRespuestas({ tiempo_objetivo_min: 12.5 })).toBeNull();
    expect(validarRespuestas({ tiempo_objetivo_min: 5 })).toBeNull();
    expect(validarRespuestas("x")).toBeNull();
  });

  it("no hay ninguna clave de salud ni de peso en la lista", () => {
    expect(CLAVES_DE_RESPUESTA.some((k) => /peso|kg|digest|sexo|nacim|salud/.test(k))).toBe(false);
    expect(USAR_PESO_DEL_ATLETA).toBe(false);
  });
});

describe("lectura de filas", () => {
  it("una entrada del catálogo con huecos sale con valores seguros", () => {
    const e = entradaDelCatalogoDeFila({ id: "c1", clave: "maraton-sevilla", edicion: 2027, nombre: "Sevilla", deporte: "run", lat: "37.38", fuentes: { fecha: "https://x", malo: 3 } });
    expect(e).toMatchObject({ clave: "maraton-sevilla", edicion: 2027, fecha: null, fecha_estado: "pendiente_anuncio", pais: "España", lat: 37.38, recorrido: {}, notas: [] });
    expect(e.fuentes).toEqual({ fecha: "https://x" });
  });

  it("un informe: estado y origen del clima en su vocabulario, respuestas siempre objeto", () => {
    const i = informeDeFila({ id: "i1", peticion_id: "p1", version: 3, estado: "raro", clima_origen: "tipico", entradas: {} });
    expect(i).toMatchObject({ peticion_id: "p1", athlete_id: null, version: 3, estado: "pendiente", clima_origen: "tipico" });
    expect(i.entradas.respuestas).toEqual({});
  });
});

describe("entradasParaLaIA — lo único que va al modelo", () => {
  const carrera = entradaDelCatalogoDeFila({
    id: "c1",
    clave: "maraton-sevilla",
    edicion: 2027,
    nombre: "Zurich Maratón de Sevilla",
    deporte: "run",
    distancia: "marathon",
    fecha: "2027-02-21",
    extra: { secreto: "no va" },
  });

  it("solo la foto pública de la carrera, los tramos, las cifras y el tiempo", () => {
    const ia = entradasParaLaIA(carrera, { objetivo: "terminar" }, CIFRAS, null);
    expect(Object.keys(ia).sort()).toEqual(["carrera", "cifras", "clima", "respuestas"]);
    expect(ia.carrera).not.toHaveProperty("id");
    expect(ia.carrera).not.toHaveProperty("extra");
    expect(tieneClavesProhibidasParaLaIA(ia)).toBe(false);
  });

  it("si algo prohibido se cuela, no se genera", () => {
    const conId = { ...carrera, recorrido: { carrera: { notas: [], id: "x" } as never } };
    expect(() => entradasParaLaIA(conId, {}, CIFRAS, null)).toThrow(/prohibida/);
    expect(() => entradasParaLaIA(carrera, { peso_kg: 70 } as never, CIFRAS, null)).toThrow(/respuestas/);
    expect(tieneClavesProhibidasParaLaIA({ a: [{ b: { email: "x" } }] })).toBe(true);
  });
});

describe("la logística en la ficha (su lectura es de logistica.ts)", () => {
  it("la IA no ve la logística: la foto que le llega va sin ella", () => {
    const carrera = entradaDelCatalogoDeFila({ id: "c", clave: "k", nombre: "Maratón", logistica: { cajones: { cierre: "08:15", url: null } } });
    expect(carrera.logistica).toEqual({ cajones: { cierre: "08:15", url: null } });
    expect(entradaDelCatalogoDeFila({ id: "x", nombre: "y" }).logistica).toBeNull();
    const ia = entradasParaLaIA(carrera, {}, CIFRAS, null);
    expect("logistica" in ia.carrera).toBe(false);
  });
});
