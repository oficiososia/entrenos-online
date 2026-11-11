import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { mapearGeocoding, urlGeocoding } from "@/lib/meteo/geocoding";

describe("geocoding", () => {
  it("solo España, 2 decimales, sin repetidos; sin resultados = []", () => {
    expect(
      mapearGeocoding({
        results: [
          { name: "Alcobendas", latitude: 40.5475, longitude: -3.6419, country_code: "ES", admin2: "Madrid" },
          { name: "Alcobendas", latitude: 40.5475, longitude: -3.6419, country_code: "ES", admin2: "Madrid" },
          { name: "Lisboa", latitude: 38.7, longitude: -9.1, country_code: "PT" },
        ],
      }),
    ).toEqual([{ nombre: "Alcobendas", zona: "Madrid", lat: 40.55, lon: -3.64 }]);
    expect(mapearGeocoding({})).toEqual([]);
    expect(mapearGeocoding({ results: 3 })).toBeNull();
  });

  it("la URL pide España y castellano", () => {
    const u = new URL(urlGeocoding("Tres Cantos", null));
    expect(u.searchParams.get("countryCode")).toBe("ES");
    expect(u.searchParams.get("language")).toBe("es");
  });
});

const NEXO = path.resolve(__dirname, "../../../entrenos-atleta/lib/meteo/localidad.ts");
describe.skipIf(!existsSync(NEXO))("mismo contrato que Nexo (deuda: hacerlo espejo)", () => {
  it("mismos parámetros y el mismo filtro de país", () => {
    const s = readFileSync(NEXO, "utf8");
    for (const p of ['count: "8"', 'language: "es"', 'countryCode: "ES"', 'format: "json"', 'x.country_code !== "ES"']) expect(s).toContain(p);
  });
});
