import { describe, expect, it } from "vitest";

import {
  candidatosDeCiudad,
  candidatosDeLugar,
  elegirLugarOsm,
  elegirSede,
  elegirSedeOsm,
  fuenteDeCoordenadas,
  LUGAR_MAXIMO_DE_LA_SEDE_M,
  urlDeLaSede,
  urlNominatim,
  urlNominatimLugar,
  zonasEsperadas,
} from "./coordenadas";

const RESPUESTA = {
  results: [
    { name: "Calella", latitude: 41.6136, longitude: 2.6568, country_code: "ES", admin1: "Cataluña", admin2: "Barcelona" },
    { name: "Calella", latitude: 41.886, longitude: 3.163, country_code: "ES", admin1: "Cataluña", admin2: "Girona" },
    { name: "Calella", latitude: 45.1, longitude: 9.1, country_code: "IT" },
  ],
};

describe("coordenadas de la sede", () => {
  it("sin la clave de pago va a OpenStreetMap (el Open-Meteo gratuito es no comercial)", () => {
    expect(fuenteDeCoordenadas(null)).toBe("osm");
    expect(fuenteDeCoordenadas("k")).toBe("open-meteo");
  });

  it("la URL lleva el país de la carrera y el host de pago con clave", () => {
    expect(urlDeLaSede("Roth", "Alemania", "k")).toMatch(/^https:\/\/customer-geocoding-api\.open-meteo\.com\/v1\/search\?.*countryCode=DE/);
    expect(urlDeLaSede("Sitio", "Atlántida", "k")).toBeNull();
  });

  it("elige la de su provincia si la hay; si no, la primera; solo del país", () => {
    expect(elegirSede(RESPUESTA, "España", "Girona")).toMatchObject({ lat: 41.89, lon: 3.16 });
    expect(elegirSede(RESPUESTA, "España", null)).toMatchObject({ lat: 41.61, lon: 2.66 });
    expect(elegirSede(RESPUESTA, "Italia", null)).toMatchObject({ lat: 45.1 });
    expect(elegirSede({ results: [] }, "España", null)).toBeNull();
  });

  describe("OpenStreetMap", () => {
    const OSM = [
      { name: "Barcelona", addresstype: "province", lat: "41.7", lon: "1.9", address: { province: "Barcelona", state: "Cataluña" } },
      { name: "Calella", addresstype: "town", lat: "41.8860", lon: "3.1630", address: { town: "Calella", province: "Girona", state: "Cataluña" } },
      { name: "Calella", addresstype: "town", lat: "41.6136", lon: "2.6568", address: { town: "Calella", province: "Barcelona", state: "Cataluña" } },
    ];

    it("la URL lleva ciudad y provincia, el país y la respuesta con dirección", () => {
      const u = new URL(urlNominatim("Calella", "Barcelona", "España")!);
      expect(u.host).toBe("nominatim.openstreetmap.org");
      expect(u.searchParams.get("q")).toBe("Calella, Barcelona");
      expect(u.searchParams.get("countrycodes")).toBe("es");
      expect(u.searchParams.get("addressdetails")).toBe("1");
      expect(urlNominatim("Sitio", null, "Atlántida")).toBeNull();
    });

    it("nunca el centro de una provincia: solo poblaciones, la de su provincia", () => {
      expect(elegirSedeOsm(OSM, zonasEsperadas("Barcelona", "X"))).toMatchObject({ nombre: "Calella", lat: 41.6136, enSuZona: true });
      expect(elegirSedeOsm(OSM, zonasEsperadas("Girona", "X"))).toMatchObject({ lat: 41.886, enSuZona: true });
    });

    it("marca la que cae fuera de su provincia y la que no tiene con qué comprobarse", () => {
      expect(elegirSedeOsm(OSM, zonasEsperadas("Tarragona", "X"))).toMatchObject({ lat: 41.886, enSuZona: false });
      expect(elegirSedeOsm(OSM, [])).toMatchObject({ lat: 41.886, enSuZona: null });
      expect(elegirSedeOsm([OSM[0]], zonasEsperadas("Barcelona", "X"))).toBeNull();
      expect(elegirSedeOsm({ error: "x" }, [])).toBeNull();
    });

    it("la provincia casa sin tildes y contenida en la de OSM («Araba/Álava», «Castelló / Castellón»)", () => {
      const r = [{ name: "Marbella", addresstype: "city", lat: "36.5", lon: "-4.9", address: { province: "Malaga" } }];
      expect(elegirSedeOsm(r, zonasEsperadas("Málaga", "X"))).toMatchObject({ enSuZona: true });
    });
  });

  it("la provincia en su otro nombre (Gipuzkoa = Guipúzcoa, Illes Balears = Islas Baleares)", () => {
    const r = (prov: string) => [{ name: "X", addresstype: "town", lat: "43", lon: "-2", address: { province: prov } }];
    expect(elegirSedeOsm(r("Guipúzcoa"), zonasEsperadas("Gipuzkoa", "X"))).toMatchObject({ enSuZona: true });
    expect(elegirSedeOsm(r("Islas Baleares"), zonasEsperadas("Illes Balears", "X"))).toMatchObject({ enSuZona: true });
    expect(elegirSedeOsm(r("Vizcaya"), zonasEsperadas("Gipuzkoa", "X"))).toMatchObject({ enSuZona: false });
  });

  it("de una ciudad compuesta, cada parte", () => {
    expect(candidatosDeCiudad("Peguera (Calvià, Mallorca)")).toEqual(["Peguera (Calvià, Mallorca)", "Peguera", "Calvià", "Mallorca"]);
    expect(candidatosDeCiudad("Puerto del Carmen - Arrecife (Lanzarote)")).toEqual([
      "Puerto del Carmen - Arrecife (Lanzarote)", "Puerto del Carmen - Arrecife", "Puerto del Carmen", "Arrecife", "Lanzarote",
    ]);
    expect(candidatosDeCiudad("Sevilla")).toEqual(["Sevilla"]);
  });

  it("sin provincia, comprueba con lo que va entre paréntesis (el Peguera de Mallorca, no el de Barcelona)", () => {
    const r = [
      { name: "Peguera", addresstype: "village", lat: "42.16", lon: "1.77", display_name: "Peguera, Fígols, Berguedà, Barcelona, Cataluña, España", address: { province: "Barcelona" } },
      { name: "Peguera", addresstype: "village", lat: "39.54", lon: "2.45", display_name: "Peguera, Calvià, Islas Baleares, España", address: { province: "Islas Baleares" } },
    ];
    expect(zonasEsperadas(null, "Peguera (Calvià, Mallorca)")).toEqual(["calvia", "mallorca", "islas baleares"]);
    expect(zonasEsperadas(null, "Mogán (Gran Canaria)")).toEqual(["gran canaria", "las palmas"]);
    expect(elegirSedeOsm(r, zonasEsperadas(null, "Peguera (Calvià, Mallorca)"))).toMatchObject({ lat: 39.54, enSuZona: true });
    expect(elegirSedeOsm([r[0]], zonasEsperadas(null, "Peguera (Calvià, Mallorca)"))).toMatchObject({ enSuZona: false });
    expect(zonasEsperadas(null, "Sevilla")).toEqual([]);
  });
});

describe("la salida y la meta (logistica)", () => {
  const SEDE_SEVILLA = { lat: 37.3886, lon: -5.9953 };

  it("busca el lugar con la ciudad (sin lo de entre paréntesis, sin repetirla) y el país", () => {
    const u = new URL(urlNominatimLugar("Avenida de María Luisa", "Sevilla", "España")!);
    expect(u.searchParams.get("q")).toBe("Avenida de María Luisa, Sevilla");
    expect(u.searchParams.get("countrycodes")).toBe("es");
    expect(new URL(urlNominatimLugar("Playa Grande, Puerto del Carmen", "Puerto del Carmen", "España")!).searchParams.get("q")).toBe(
      "Playa Grande, Puerto del Carmen",
    );
    expect(new URL(urlNominatimLugar("Platja de Palmira", "Peguera (Calvià, Mallorca)", "España")!).searchParams.get("q")).toBe("Platja de Palmira, Peguera");
    expect(urlNominatimLugar("x", "y", "Marte")).toBeNull();
    expect(urlNominatimLugar("  ", "Sevilla", "España")).toBeNull();
  });

  it("sin coletillas: lo de antes de la primera coma", () => {
    expect(candidatosDeLugar("Avenida de María Luisa, a la altura del Casino de la Exposición")).toEqual([
      "Avenida de María Luisa, a la altura del Casino de la Exposición",
      "Avenida de María Luisa",
    ]);
    expect(candidatosDeLugar("  Passeig de Gràcia ")).toEqual(["Passeig de Gràcia"]);
  });

  it("se queda con el primero a menos de 15 km de la sede; si ninguno, «lejos» y no se escribe", () => {
    expect(LUGAR_MAXIMO_DE_LA_SEDE_M).toBe(15_000);
    const lejos = { display_name: "Avenida de María Luisa, Madrid", lat: "40.4", lon: "-3.7" };
    const cerca = { display_name: "Avenida de María Luisa, Sevilla", lat: "37.3770", lon: "-5.9890" };
    const r = elegirLugarOsm([lejos, cerca], SEDE_SEVILLA);
    expect(r).toMatchObject({ estado: "ok", nombre: "Avenida de María Luisa, Sevilla", lat: 37.377, lon: -5.989 });
    expect(r.estado === "ok" && r.distanciaSedeM).toBeLessThan(2_000);
    expect(elegirLugarOsm([lejos], SEDE_SEVILLA)).toMatchObject({ estado: "lejos", nombre: "Avenida de María Luisa, Madrid" });
    expect(elegirLugarOsm([], SEDE_SEVILLA)).toEqual({ estado: "no_encontrado" });
    expect(elegirLugarOsm({ error: "x" }, SEDE_SEVILLA)).toEqual({ estado: "no_encontrado" });
  });

  it("un término municipal grande cede su centro geométrico al punto de la ciudad (Zaragoza)", () => {
    const r = [
      { osm_type: "relation", addresstype: "city", name: "Zaragoza", lat: "41.6915847", lon: "-0.9101268", display_name: "Zaragoza, Aragón, España", address: { province: "Zaragoza" } },
      { osm_type: "node", addresstype: "city", name: "Zaragoza", lat: "41.6521342", lon: "-0.8809428", display_name: "Zaragoza, Aragón, 50001, España", address: { province: "Zaragoza" } },
    ];
    expect(elegirSedeOsm(r, zonasEsperadas("Zaragoza", "Zaragoza"))).toMatchObject({ lat: 41.6521342, lon: -0.8809428, enSuZona: true });
    // Un homónimo lejano no se cuela: el término se queda con lo suyo.
    const lejos = [r[0], { ...r[1], lat: "40.0", lon: "-3.0" }];
    expect(elegirSedeOsm(lejos, [])).toMatchObject({ lat: 41.6915847 });
  });
});
