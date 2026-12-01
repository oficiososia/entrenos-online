import { describe, expect, it } from "vitest";

import { entradasParaLaIA, validarRespuestas, type EntradaDelCatalogo } from "../modelo";
import { leerPuntoEscrito, mismoPunto, puntoDelHotel, textoDelHotel, validarHotel } from "./respuesta";

/** La batería de la respuesta `hotel` (la paridad con la base: migracion-hotel.test.ts). */
const CASOS_DEL_HOTEL: ReadonlyArray<readonly [unknown, boolean]> = [
  [{ lat: 39.459, lon: -0.351 }, true],
  [{ lat: 39, lon: 0 }, true],
  [{ lat: -90, lon: 180 }, true],
  [{ lat: 39.4593, lon: -0.351 }, false], // 4 decimales: más preciso de lo que se guarda
  [{ lat: 91, lon: 0 }, false],
  [{ lat: 0, lon: -180.001 }, false],
  [{ lat: "39.459", lon: -0.351 }, false],
  [{ lat: 39.459 }, false],
  [{ lat: 39.459, lon: -0.351, nombre: "Hotel X" }, false],
  [{ lat: 39.459, lon: -0.351, direccion: "Calle 1" }, false],
  [[39.459, -0.351], false],
  ["39.459, -0.351", false],
  [{}, false],
];

describe("la respuesta hotel", () => {
  it("valida la forma: dos claves, rango y 3 decimales como mucho", () => {
    for (const [v, ok] of CASOS_DEL_HOTEL) expect(validarHotel(v) !== null, JSON.stringify(v)).toBe(ok);
  });

  it("redondea a 3 decimales (~110 m) y lo redondeado valida", () => {
    const p = puntoDelHotel(39.45934, -0.35096)!;
    expect(p).toEqual({ lat: 39.459, lon: -0.351 });
    expect(validarHotel(p)).toEqual(p);
    expect(puntoDelHotel(-0.0001, 0)).toEqual({ lat: 0, lon: 0 });
    expect(Object.is(puntoDelHotel(-0.0001, 0)!.lat, -0)).toBe(false);
    expect(puntoDelHotel(Number.NaN, 0)).toBeNull();
  });

  it("lee un punto escrito o un enlace de un mapa sin preguntar a nadie", () => {
    const esperado = { lat: 39.459, lon: -0.351 };
    for (const t of [
      "39.4593, -0.3509",
      "39.4593 -0.3509",
      "39.4593;-0.3509",
      "https://www.openstreetmap.org/?mlat=39.4593&mlon=-0.3509#map=18/39.4593/-0.3509",
      "https://www.openstreetmap.org/#map=18/39.4593/-0.3509",
      "https://www.google.com/maps/place/Hotel/@39.4593,-0.3509,17z/data=!3m1",
      "https://maps.google.com/?q=39.4593,-0.3509",
      "geo:39.4593,-0.3509",
    ]) {
      expect(leerPuntoEscrito(t), t).toEqual(esperado);
    }
    expect(leerPuntoEscrito("Avinguda de França 11, València")).toBeNull();
    expect(leerPuntoEscrito("Calle 1, 46001")).toBeNull();
    expect(leerPuntoEscrito("200, 300")).toBeNull();
  });

  it("dice el punto sin dirección y compara redondeando", () => {
    expect(textoDelHotel({ lat: 39.459, lon: -0.351 })).toBe("≈ 39,459, -0,351");
    expect(mismoPunto({ lat: 39.459, lon: -0.351 }, { lat: 39.4591, lon: -0.3509 })).toBe(true);
    expect(mismoPunto({ lat: 39.459, lon: -0.351 }, { lat: 39.46, lon: -0.351 })).toBe(false);
    expect(mismoPunto(null, { lat: 1, lon: 1 })).toBe(false);
  });
});

describe("el hotel en las respuestas", () => {
  it("validarRespuestas lo acepta con su forma y rechaza lo demás", () => {
    expect(validarRespuestas({ objetivo: "mejorar", hotel: { lat: 39.459, lon: -0.351 } })).toEqual({ objetivo: "mejorar", hotel: { lat: 39.459, lon: -0.351 } });
    expect(validarRespuestas({ hotel: null })).toEqual({});
    expect(validarRespuestas({ hotel: { lat: 39.4593, lon: -0.351 } })).toBeNull();
    expect(validarRespuestas({ hotel: "Hotel Primus" })).toBeNull();
  });

  it("NO va a la IA", () => {
    const carrera = { clave: "x", edicion: 2026, nombre: "Maratón", deporte: "running", distancia: "marathon", fecha: "2026-12-06", ciudad: "València", pais: "España" } as unknown as EntradaDelCatalogo;
    const ia = entradasParaLaIA(carrera, { objetivo: "mejorar", hotel: { lat: 39.459, lon: -0.351 } }, {} as never, null);
    expect(ia.respuestas).toEqual({ objetivo: "mejorar" });
    expect(JSON.stringify(ia)).not.toContain("39.459");
  });
});
