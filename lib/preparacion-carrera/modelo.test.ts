import { describe, expect, it } from "vitest";

import {
  CLAVES_DE_RESPUESTA,
  entradaDelCatalogoDeFila,
  entradasParaLaIA,
  informeDeFila,
  rutaDelFormularioPublico,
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

describe("los productos y la cafeína (NUTRICION-TOMAS.md §1.3)", () => {
  const GEL = "00000000-0000-0000-0000-000000002001";
  const carrera = entradaDelCatalogoDeFila({
    id: "c1",
    clave: "maraton-valencia",
    edicion: 2026,
    nombre: "Maratón Valencia",
    deporte: "run",
    avituallamientos: {
      puntos: [{ tramo: "carrera", km: "16,2; 25,8; 34", da: ["geles"] }],
      productos: null,
      textos_oficiales: [],
      nota: null,
      productos_ref: [
        { da: "geles", texto_oficial: "gel de naranja sin cafeína", producto_id: GEL, certeza: "probable", cafeina: false, fuente_url: "https://x.es/guia", verificado_at: "2026-11-29" },
        { da: "geles", texto_oficial: "sin forma", certeza: "quizá" },
      ],
    },
  });

  it("las dos respuestas de cafeína son tramos sí/no y `productos` es una clave de respuesta", () => {
    expect(validarRespuestas({ cafeina_quiere: "si", cafeina_probada: "no" })).toEqual({ cafeina_quiere: "si", cafeina_probada: "no" });
    expect(validarRespuestas({ cafeina_quiere: "mucha" })).toBeNull();
    expect(CLAVES_DE_RESPUESTA).toContain("productos");
    expect(CLAVES_DE_RESPUESTA).toContain("cafeina_quiere");
  });

  it("los productos se validan con su regla (productos.ts)", () => {
    const r = validarRespuestas({ productos: [{ ref: GEL }, { libre: { tipo: "gel", hidratos_g: 25 } }] });
    expect(r?.productos).toEqual([{ ref: GEL }, { libre: { tipo: "gel", nombre: null, hidratos_g: 25, cafeina_mg: null, sodio_mg: null } }]);
    expect(validarRespuestas({ productos: [{ libre: { tipo: "gel", nombre: "Juan 666555444", hidratos_g: 25 } }] })).toBeNull();
    expect(validarRespuestas({ productos: "Maurten" })).toBeNull();
  });

  it("la IA no ve los productos (ni el nombre libre) ni el productos_ref; sí las dos respuestas de cafeína", () => {
    const respuestas = { objetivo: "terminar" as const, cafeina_quiere: "si" as const, cafeina_probada: "si" as const, productos: [{ ref: GEL }, { libre: { tipo: "gel" as const, nombre: "Gel de Juan", hidratos_g: 25, cafeina_mg: null, sodio_mg: null } }] };
    const ia = entradasParaLaIA(carrera, respuestas, CIFRAS, null);
    expect(ia.respuestas).toEqual({ objetivo: "terminar", cafeina_quiere: "si", cafeina_probada: "si" });
    expect(ia.carrera.avituallamientos).not.toHaveProperty("productos_ref");
    expect(JSON.stringify(ia)).not.toMatch(/Juan|2001/);
    expect(() => entradasParaLaIA(carrera, { productos: [{ libre: { tipo: "gel", nombre: "Juan 666555444", hidratos_g: 25, cafeina_mg: null, sodio_mg: null } }] }, CIFRAS, null)).toThrow(/respuestas/);
  });

  it("la ficha lee el productos_ref con tolerancia: lo que no tiene forma se cae", () => {
    expect(carrera.avituallamientos?.productos_ref).toEqual([
      { da: "geles", texto_oficial: "gel de naranja sin cafeína", producto_id: GEL, certeza: "probable", cafeina: false, fuente_url: "https://x.es/guia", verificado_at: "2026-11-29" },
    ]);
    const sin = entradaDelCatalogoDeFila({ id: "c", nombre: "x", avituallamientos: { puntos: [], productos: null, textos_oficiales: [], nota: null } });
    expect(sin.avituallamientos).not.toHaveProperty("productos_ref");
  });
});

describe("rutaDelFormularioPublico — la dirección del formulario de cada entrenador", () => {
  it("`/preparar/<entrenador>/<carrera>` con la forma de la base (la 49)", () => {
    expect(rutaDelFormularioPublico("borja", "maraton-valencia")).toBe("/preparar/borja/maraton-valencia");
    expect(rutaDelFormularioPublico("club-2", "im-barcelona")).toBe("/preparar/club-2/im-barcelona");
  });

  it("sin dirección, o con una que no vale, ninguna (nunca un enlace roto)", () => {
    for (const e of [null, undefined, "", "Borja", "bo", "-borja", "borja-", "bor ja", "9388b85d-83e4-49c9-8627-af64c789cb37-x".repeat(2)]) {
      expect(rutaDelFormularioPublico(e, "maraton-valencia"), String(e)).toBeNull();
    }
    expect(rutaDelFormularioPublico("borja", null)).toBeNull();
    expect(rutaDelFormularioPublico("borja", "Maraton Valencia")).toBeNull();
  });
});
