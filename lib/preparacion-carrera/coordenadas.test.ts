import { describe, expect, it } from "vitest";

import { elegirSede, puedeGeocodificar, urlDeLaSede } from "./coordenadas";

const RESPUESTA = {
  results: [
    { name: "Calella", latitude: 41.6136, longitude: 2.6568, country_code: "ES", admin1: "Cataluña", admin2: "Barcelona" },
    { name: "Calella", latitude: 41.886, longitude: 3.163, country_code: "ES", admin1: "Cataluña", admin2: "Girona" },
    { name: "Calella", latitude: 45.1, longitude: 9.1, country_code: "IT" },
  ],
};

describe("coordenadas de la sede", () => {
  it("sin la clave de pago no se geocodifica (el gratuito es no comercial)", () => {
    expect(puedeGeocodificar(null).ok).toBe(false);
    expect(puedeGeocodificar("k").ok).toBe(true);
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
});
