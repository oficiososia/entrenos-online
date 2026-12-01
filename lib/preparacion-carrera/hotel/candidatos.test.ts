import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { candidatosDeNominatim, desdeDondeSeMide, MAXIMO_DE_CANDIDATOS, nombreCorto, textoDeLaDistancia } from "./candidatos";
import { buscarCandidatos, urlDeLaBusqueda } from "./geocodificar";

const SALIDA = { lat: 39.4628, lon: -0.3245 };

/** Un resultado de Nominatim `jsonv2` con `addressdetails=1`, como llega. */
const RESULTADO = {
  lat: "39.46934",
  lon: "-0.37612",
  name: "Hotel Primus",
  display_name: "Hotel Primus, 22, Carrer de Menorca, Camins al Grau, València, Comunitat Valenciana, 46023, España",
  address: { tourism: "Hotel Primus", house_number: "22", road: "Carrer de Menorca", suburb: "Camins al Grau", city: "València", postcode: "46023", country: "España" },
};

describe("los candidatos de «mi hotel»", () => {
  it("el nombre corto: nombre · calle y número · pueblo; sin código postal ni país", () => {
    expect(nombreCorto(RESULTADO)).toBe("Hotel Primus · Carrer de Menorca 22 · València");
    expect(nombreCorto({ ...RESULTADO, name: "" })).toBe("Carrer de Menorca 22 · València");
    // Sin `address`, los tres primeros trozos del nombre largo.
    expect(nombreCorto({ display_name: "Hotel X, Calle Y, Sevilla, Andalucía, España" })).toBe("Hotel X · Calle Y · Sevilla");
    expect(nombreCorto(null)).toBe("");
    expect(nombreCorto({ name: "x".repeat(300) }).length).toBeLessThanOrEqual(110);
  });

  it("el punto sale YA redondeado (~110 m), con la distancia a la salida; sin repetidos ni basura, 5 como mucho", () => {
    const muchos = [RESULTADO, RESULTADO, { lat: "nope", lon: "1", name: "Malo" }, ...Array.from({ length: 8 }, (_, i) => ({ ...RESULTADO, name: `Hotel ${i}` }))];
    const c = candidatosDeNominatim(muchos, SALIDA);
    expect(c).toHaveLength(MAXIMO_DE_CANDIDATOS);
    expect(c[0]).toEqual({ nombre: "Hotel Primus · Carrer de Menorca 22 · València", punto: { lat: 39.469, lon: -0.376 }, distancia_m: expect.any(Number) });
    expect(c[0]!.distancia_m).toBeGreaterThan(4000);
    expect(c[0]!.distancia_m).toBeLessThan(5000);
    expect(candidatosDeNominatim([RESULTADO], null)[0]!.distancia_m).toBeNull();
    expect(candidatosDeNominatim("no", SALIDA)).toEqual([]);
  });

  it("«a X m de la salida»: de 50 en 50 m, y en km con una cifra", () => {
    expect(textoDeLaDistancia(20)).toBe("junto a la salida");
    expect(textoDeLaDistancia(830)).toBe("a 850 m de la salida");
    expect(textoDeLaDistancia(990)).toBe("a 1 km de la salida");
    expect(textoDeLaDistancia(2349, "la carrera")).toBe("a 2,3 km de la carrera");
  });

  it("se mide desde la salida situada; si no, desde la carrera", () => {
    expect(desdeDondeSeMide({ lat: 1, lon: 2, logistica: { salida: { lat: 39, lon: -0.3 } } })).toEqual({ lat: 39, lon: -0.3, de: "la salida" });
    expect(desdeDondeSeMide({ lat: 1, lon: 2, logistica: null })).toEqual({ lat: 1, lon: 2, de: "la carrera" });
    expect(desdeDondeSeMide({ lat: null, lon: null })).toBeNull();
  });
});

describe("buscar los candidatos (servidor)", () => {
  const carrera = { lat: 39.47, lon: -0.37, logistica: { salida: SALIDA } } as unknown as Parameters<typeof buscarCandidatos>[1];

  it("la URL pide 5 con la dirección por partes, acotada a la carrera; la de un solo resultado, como antes", () => {
    const u = new URL(urlDeLaBusqueda("Hotel Primus", SALIDA, 5));
    expect(u.searchParams.get("limit")).toBe("5");
    expect(u.searchParams.get("addressdetails")).toBe("1");
    expect(u.searchParams.get("bounded")).toBe("1");
    expect(new URL(urlDeLaBusqueda("x", SALIDA)).searchParams.get("addressdetails")).toBeNull();
  });

  it("una búsqueda: sin caché, con el User-Agent del programa y nada de la persona más que el texto", async () => {
    const pedir = vi.fn(async () => new Response(JSON.stringify([RESULTADO]), { status: 200 }));
    const r = await buscarCandidatos("  Hotel   Primus ", carrera, pedir as unknown as typeof fetch);
    expect(r).toMatchObject({ ok: true, candidatos: [{ punto: { lat: 39.469, lon: -0.376 } }] });
    const [url, init] = pedir.mock.calls[0] as unknown as [string, RequestInit];
    expect(new URL(url).searchParams.get("q")).toBe("Hotel Primus");
    expect(init.cache).toBe("no-store");
    expect(Object.keys(init.headers as Record<string, string>)).toEqual(["User-Agent", "Accept"]);
  });

  it("un punto o un enlace de mapa no pregunta a nadie", async () => {
    const pedir = vi.fn();
    const r = await buscarCandidatos("https://www.openstreetmap.org/?mlat=39.4693&mlon=-0.3761#map=18/39.4693/-0.3761", carrera, pedir as unknown as typeof fetch);
    expect(r).toMatchObject({ ok: true, candidatos: [{ punto: { lat: 39.469, lon: -0.376 } }] });
    expect(pedir).not.toHaveBeenCalled();
  });

  it("sin resultados, corto o el buscador caído: un error que dice qué hacer", async () => {
    expect(await buscarCandidatos("ab", carrera, vi.fn() as unknown as typeof fetch)).toMatchObject({ ok: false });
    expect(await buscarCandidatos("Calle Inventada", carrera, (async () => new Response("[]")) as unknown as typeof fetch)).toMatchObject({ ok: false, error: expect.stringContaining("No lo encuentro") });
    expect(await buscarCandidatos("Calle Inventada", carrera, (async () => new Response("", { status: 429 })) as unknown as typeof fetch)).toMatchObject({ ok: false, error: expect.stringContaining("429") });
  });
});
