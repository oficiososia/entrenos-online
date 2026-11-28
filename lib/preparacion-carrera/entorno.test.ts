import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  cifras,
  consultaOverpass,
  datosDe,
  errorDeOverpass,
  fechaDeLosDatos,
  mapearRespuesta,
  MAXIMO_POR_TIPO,
  mediana,
  NOMBRE_SI_NO_TIENE,
  RADIO_ENTORNO_M,
  subtipoDe,
  type ElementoOsm,
} from "./entorno";
import { TIPOS_DEL_ENTORNO } from "./entorno-del-informe";

// La sede: el centro de Sevilla. 0,001° de latitud ≈ 111 m.
const SEDE = { id: "00000000-0000-0000-0000-000000000031", lat: 37.3891, lon: -5.9845 };
const alNorte = (m: number) => SEDE.lat + m / 111_195;

const nodo = (id: number, metros: number, tags: Record<string, string>): ElementoOsm => ({
  type: "node",
  id,
  lat: alNorte(metros),
  lon: SEDE.lon,
  tags,
});

describe("consultaOverpass", () => {
  it("pide cada tipo en su radio, solo con nombre, y con punto también para los polígonos", () => {
    for (const tipo of TIPOS_DEL_ENTORNO) {
      const q = consultaOverpass(tipo, SEDE.lat, SEDE.lon);
      expect(q).toContain(`(around:${RADIO_ENTORNO_M[tipo]},37.389100,-5.984500)`);
      expect(q).toMatch(/^\[out:json\]\[timeout:\d+\];/);
      expect(q.trim().endsWith("out center tags;")).toBe(true);
      // Sin nombre de repuesto, `[name]` ya en el servidor.
      if (!NOMBRE_SI_NO_TIENE[tipo]) for (const linea of q.split("\n").filter((l) => l.includes("around"))) expect(linea).toContain("[name]");
    }
    expect(consultaOverpass("supermercado", SEDE.lat, SEDE.lon)).toContain("nwr[shop=supermarket][name]");
    expect(consultaOverpass("hotel", SEDE.lat, SEDE.lon)).toContain("guest_house");
    // Atracciones: dos selectores (turismo y castillos/monumentos).
    expect(consultaOverpass("atraccion", SEDE.lat, SEDE.lon).match(/around/g)).toHaveLength(2);
  });

  it("los filtros de los seis tipos nuevos", () => {
    const q = (t: Parameters<typeof consultaOverpass>[0]) => consultaOverpass(t, SEDE.lat, SEDE.lon);
    expect(q("farmacia")).toContain("nwr[amenity=pharmacy](around:1500,");
    expect(q("urgencias")).toContain("[amenity=hospital][emergency=yes][name](around:15000,");
    expect(q("urgencias")).toContain("[healthcare=hospital][emergency=yes]");
    expect(q("estacion")).toContain('nwr[railway~"^(station|halt|tram_stop)$"][station!=miniature][name]');
    expect(q("estacion")).toContain("nwr[amenity=bus_station][name]");
    expect(q("estacion")).not.toMatch(/bus_stop|highway/);
    expect(q("aparcamiento")).toContain('[amenity=parking][access!~"^(private|no|customers');
    expect(q("aparcamiento")).toContain("[parking!~");
    expect(q("fuente")).toContain("nwr[amenity=drinking_water][drinking_water!=no]");
    expect(q("fuente")).toContain("nwr[amenity=fountain][drinking_water=yes]");
    expect(q("parque")).toContain("nwr[leisure=park][name](around:3000,");
  });

  it("los radios propuestos y el tope por tipo", () => {
    expect(RADIO_ENTORNO_M).toEqual({
      hotel: 3000, supermercado: 1500, atraccion: 5000, farmacia: 1500, urgencias: 15000,
      estacion: 1500, aparcamiento: 1500, fuente: 1500, parque: 3000,
    });
    expect(MAXIMO_POR_TIPO).toEqual({
      hotel: 30, supermercado: 30, atraccion: 30, farmacia: 10, urgencias: 3,
      estacion: 15, aparcamiento: 10, fuente: 15, parque: 10,
    });
    expect(TIPOS_DEL_ENTORNO).toHaveLength(9);
  });

  it("rechaza coordenadas o radios absurdos", () => {
    expect(() => consultaOverpass("hotel", Number.NaN, 0)).toThrow();
    expect(() => consultaOverpass("hotel", 91, 0)).toThrow();
    expect(() => consultaOverpass("hotel", 0, 0, 0)).toThrow();
    expect(() => consultaOverpass("hotel", 0, 0, 1.5)).toThrow();
  });
});

describe("errorDeOverpass", () => {
  it("un 200 con `remark` de error es un fallo, no «no hay nada»", () => {
    expect(errorDeOverpass({ elements: [], remark: "runtime error: Query timed out in \"query\" at line 3 after 61 seconds." })).toMatch(/timed out/);
    expect(errorDeOverpass({ elements: [] })).toBeNull();
    expect(errorDeOverpass({})).toMatch(/elements/);
    expect(errorDeOverpass(null)).toMatch(/ilegible/);
  });

  it("lee la fecha de los datos del servidor", () => {
    expect(fechaDeLosDatos({ osm3s: { timestamp_osm_base: "2026-11-27T10:00:00Z" } })).toBe("2026-11-27T10:00:00Z");
    expect(fechaDeLosDatos({})).toBeNull();
  });
});

describe("subtipoDe", () => {
  it("es también el filtro: lo que no es del tipo no entra", () => {
    expect(subtipoDe("hotel", { tourism: "guest_house" })).toBe("guest_house");
    expect(subtipoDe("hotel", { tourism: "camp_site" })).toBeNull();
    expect(subtipoDe("supermercado", { shop: "supermarket" })).toBe("supermarket");
    expect(subtipoDe("supermercado", { shop: "convenience" })).toBeNull();
    expect(subtipoDe("atraccion", { tourism: "museum" })).toBe("museum");
    expect(subtipoDe("atraccion", { tourism: "attraction", historic: "castle" })).toBe("castle");
    expect(subtipoDe("atraccion", { tourism: "attraction" })).toBe("attraction");
    expect(subtipoDe("atraccion", { historic: "memorial" })).toBeNull();
    expect(subtipoDe("atraccion", { tourism: "artwork" })).toBeNull();
  });

  it("los seis tipos nuevos", () => {
    expect(subtipoDe("farmacia", { amenity: "pharmacy" })).toBe("pharmacy");
    expect(subtipoDe("urgencias", { amenity: "hospital", emergency: "yes" })).toBe("hospital");
    expect(subtipoDe("urgencias", { healthcare: "hospital", emergency: "yes" })).toBe("hospital");
    expect(subtipoDe("urgencias", { amenity: "hospital", emergency: "no" })).toBeNull();
    expect(subtipoDe("urgencias", { amenity: "hospital" })).toBeNull();
    expect(subtipoDe("estacion", { railway: "station", station: "subway" })).toBe("subway");
    expect(subtipoDe("estacion", { railway: "station", station: "light_rail" })).toBe("light_rail");
    expect(subtipoDe("estacion", { railway: "station" })).toBe("station");
    expect(subtipoDe("estacion", { railway: "halt" })).toBe("halt");
    expect(subtipoDe("estacion", { railway: "tram_stop" })).toBe("tram_stop");
    expect(subtipoDe("estacion", { amenity: "bus_station" })).toBe("bus_station");
    expect(subtipoDe("estacion", { railway: "station", station: "miniature" })).toBeNull();
    expect(subtipoDe("estacion", { highway: "bus_stop" })).toBeNull();
    expect(subtipoDe("aparcamiento", { amenity: "parking", parking: "multi-storey" })).toBe("multi_storey");
    expect(subtipoDe("aparcamiento", { amenity: "parking" })).toBe("parking");
    expect(subtipoDe("aparcamiento", { amenity: "parking", access: "private" })).toBeNull();
    expect(subtipoDe("aparcamiento", { amenity: "parking", access: "customers" })).toBeNull();
    expect(subtipoDe("aparcamiento", { amenity: "parking", parking: "street_side" })).toBeNull();
    expect(subtipoDe("fuente", { amenity: "drinking_water" })).toBe("drinking_water");
    expect(subtipoDe("fuente", { amenity: "drinking_water", drinking_water: "no" })).toBeNull();
    expect(subtipoDe("fuente", { amenity: "fountain", drinking_water: "yes" })).toBe("fountain");
    expect(subtipoDe("fuente", { amenity: "fountain" })).toBeNull();
    expect(subtipoDe("parque", { leisure: "park" })).toBe("park");
    expect(subtipoDe("parque", { leisure: "garden" })).toBeNull();
  });
});

describe("datosDe", () => {
  it("guarda solo lo útil y no personal", () => {
    const d = datosDe({
      name: "Hotel Sol",
      stars: "4S",
      website: "https://hotelsol.example",
      opening_hours: "24/7",
      "addr:street": "Calle Feria",
      "addr:housenumber": "12",
      "addr:postcode": "41003",
      "addr:city": "Sevilla",
      wheelchair: "limited",
      wikidata: "Q123",
      brand: "Sol",
      phone: "+34 600 000 000",
      email: "dueno@example.com",
      "contact:phone": "+34 600 000 001",
      operator: "Pepe Pérez",
      fax: "954000000",
    });
    expect(d).toEqual({
      estrellas: 4,
      web: "https://hotelsol.example",
      horario: "24/7",
      direccion: "Calle Feria 12, 41003 Sevilla",
      silla_de_ruedas: "limited",
      wikidata: "Q123",
      marca: "Sol",
    });
    expect(JSON.stringify(d)).not.toMatch(/600|dueno|Pepe|954/);
    expect(datosDe({ capacity: "450", fee: "yes" })).toEqual({ plazas: 450, de_pago: true });
    expect(datosDe({ capacity: "muchas", fee: "quizá" })).toEqual({});
  });

  it("descarta lo mal formado", () => {
    expect(datosDe({ stars: "muchas", website: "hotelsol.example", wikidata: "123", wheelchair: "quizá" })).toEqual({});
    expect(datosDe({ website: "ftp://x", "contact:website": "http://bueno.example" }).web).toBe("http://bueno.example");
    expect(datosDe({ "addr:housenumber": "12" }).direccion).toBeUndefined();
  });
});

describe("mapearRespuesta", () => {
  it("ordena por distancia, tira lo sin nombre, sin punto, de otro tipo o fuera del radio, y corta en N", () => {
    const json = {
      elements: [
        nodo(1, 900, { tourism: "hotel", name: "Lejos" }),
        nodo(2, 100, { tourism: "hotel", name: "Cerca" }),
        nodo(3, 50, { tourism: "hotel" }), // sin nombre
        nodo(4, 60, { tourism: "camp_site", name: "Camping" }), // otro tipo
        { type: "way", id: 5, center: { lat: alNorte(400), lon: SEDE.lon }, tags: { tourism: "hostel", name: "Albergue" } },
        { type: "way", id: 6, tags: { tourism: "hotel", name: "Sin centro" } }, // sin punto
        nodo(7, 3_500, { tourism: "hotel", name: "Fuera del radio" }),
        nodo(2, 100, { tourism: "hotel", name: "Cerca" }), // el mismo elemento dos veces
      ],
    };
    const r = mapearRespuesta(json, "hotel", SEDE);
    expect(r.filas.map((f) => f.nombre)).toEqual(["Cerca", "Albergue", "Lejos"]);
    expect(r.descartadas).toBe(4);
    expect(r.enElRadio).toBe(3);
    const cerca = r.filas[0]!;
    expect(cerca).toMatchObject({ carrera_id: SEDE.id, tipo: "hotel", osm_tipo: "node", osm_id: 2, subtipo: "hotel", referencia: "sede" });
    expect(Math.abs(cerca.distancia_m - 100)).toBeLessThanOrEqual(1);
    expect(Number.isInteger(cerca.distancia_m)).toBe(true);
    expect(r.filas[1]).toMatchObject({ osm_tipo: "way", osm_id: 5, subtipo: "hostel" });

    expect(mapearRespuesta(json, "hotel", { ...SEDE, referencia: "salida" }).filas.every((f) => f.referencia === "salida")).toBe(true);
    const dos = mapearRespuesta(json, "hotel", SEDE, { maximo: 2 });
    expect(dos.filas).toHaveLength(2);
    expect(dos.enElRadio).toBe(3);
  });

  it("el mismo sitio dibujado como punto y como edificio cuenta una vez, con lo que traigan los dos", () => {
    const json = {
      elements: [
        nodo(10, 200, { shop: "supermarket", name: "Mercadona", brand: "Mercadona" }),
        { type: "way", id: 11, center: { lat: alNorte(230), lon: SEDE.lon }, tags: { shop: "supermarket", name: "MERCADONA", opening_hours: "Mo-Sa 09:00-21:30" } },
        nodo(12, 900, { shop: "supermarket", name: "Mercadona" }), // otro Mercadona, de verdad otro
      ],
    };
    const r = mapearRespuesta(json, "supermercado", SEDE);
    expect(r.filas.map((f) => f.osm_id)).toEqual([10, 12]);
    expect(r.repetidas).toBe(1);
    expect(r.filas[0]!.datos).toEqual({ marca: "Mercadona", horario: "Mo-Sa 09:00-21:30" });
  });

  it("atracciones: antes las notables (wikidata), luego las demás por cercanía; se devuelven por cercanía", () => {
    const json = {
      elements: [
        nodo(1, 20, { tourism: "attraction", name: "Free tour" }),
        nodo(2, 40, { historic: "monument", name: "Estatua" }),
        nodo(3, 900, { tourism: "museum", name: "Museo de Bellas Artes", wikidata: "Q1" }),
        nodo(4, 2_000, { historic: "castle", name: "Alcázar", wikidata: "Q2" }),
      ],
    };
    expect(mapearRespuesta(json, "atraccion", SEDE, { maximo: 3 }).filas.map((f) => f.osm_id)).toEqual([1, 3, 4]);
    expect(mapearRespuesta(json, "atraccion", SEDE, { maximo: 3, primeroLosQue: null }).filas.map((f) => f.osm_id)).toEqual([1, 2, 3]);
    // Un hotel, por cercanía pura aunque el lejano tenga wikidata.
    const hoteles = { elements: [nodo(5, 100, { tourism: "hotel", name: "A" }), nodo(6, 800, { tourism: "hotel", name: "B", wikidata: "Q3" })] };
    expect(mapearRespuesta(hoteles, "hotel", SEDE, { maximo: 1 }).filas.map((f) => f.osm_id)).toEqual([5]);
  });

  it("fuente, farmacia y aparcamiento sin nombre entran con el de repuesto y marcados; el parking con nombre va antes", () => {
    const fuentes = mapearRespuesta({ elements: [nodo(20, 300, { amenity: "drinking_water" }), nodo(21, 600, { amenity: "drinking_water" })] }, "fuente", SEDE);
    expect(fuentes.filas.map((f) => [f.nombre, f.datos.nombre_generico])).toEqual([
      ["Fuente de agua potable", true],
      ["Fuente de agua potable", true],
    ]);
    // Un hotel sin nombre sigue sin entrar.
    expect(mapearRespuesta({ elements: [nodo(22, 100, { tourism: "hotel" })] }, "hotel", SEDE).filas).toEqual([]);
    const parkings = mapearRespuesta(
      { elements: [nodo(30, 100, { amenity: "parking" }), nodo(31, 900, { amenity: "parking", name: "Parking Plaza de Armas", parking: "underground", capacity: "300" })] },
      "aparcamiento",
      SEDE,
      { maximo: 1 },
    );
    expect(parkings.filas.map((f) => [f.osm_id, f.subtipo, f.datos.plazas])).toEqual([[31, "underground", 300]]);
  });

  it("una respuesta vacía o rara no rompe", () => {
    expect(mapearRespuesta({ elements: [] }, "atraccion", SEDE).filas).toEqual([]);
    expect(mapearRespuesta(null, "atraccion", SEDE).filas).toEqual([]);
    expect(mapearRespuesta({ elements: "no" }, "atraccion", SEDE).filas).toEqual([]);
  });
});

describe("cifras", () => {
  it("mediana", () => {
    expect(mediana([])).toBeNull();
    expect(mediana([5, 1, 3])).toBe(3);
    expect(mediana([1, 2, 3, 10])).toBe(3);
  });

  it("cuántos, cuántos con web, mediana y reparto por subtipo", () => {
    const { filas } = mapearRespuesta(
      {
        elements: [
          nodo(1, 100, { tourism: "museum", name: "Museo", website: "https://museo.example" }),
          nodo(2, 300, { tourism: "viewpoint", name: "Mirador" }),
          nodo(3, 500, { historic: "castle", name: "Castillo", website: "https://castillo.example" }),
        ],
      },
      "atraccion",
      SEDE,
    );
    const c = cifras(filas);
    expect(c.encontrados).toBe(3);
    expect(c.conWeb).toBe(2);
    expect(Math.abs(c.medianaDistanciaM! - 300)).toBeLessThanOrEqual(1);
    expect(c.porSubtipo).toEqual({ museum: 1, viewpoint: 1, castle: 1 });
  });
});

describe("un concepto, un sitio", () => {
  it("los tipos, la tabla, la referencia y los datos del entorno viven en entorno-del-informe.ts; entorno.ts no los redefine", () => {
    const fuente = readFileSync(path.join(__dirname, "entorno.ts"), "utf8");
    expect(fuente).not.toMatch(/export (?:const|type|interface) (?:TIPOS_ENTORNO|TipoEntorno|TABLA_ENTORNO|ReferenciaEntorno|DatosEntorno)\b/);
    expect(fuente).toMatch(/from "\.\/entorno-del-informe"/);
  });
});
