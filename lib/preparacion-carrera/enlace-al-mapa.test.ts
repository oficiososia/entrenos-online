import { describe, expect, it } from "vitest";

import { DECIMALES, enlaceDelSitio, enlacesDeLaLogistica, urlDeLaDireccion, urlDelSitio, urlParaLlegar } from "./enlace-al-mapa";
import type { Logistica } from "./logistica";

describe("las URL de Google Maps", () => {
  it("un sitio: la chincheta en sus coordenadas, con 5 decimales, sin clave ni nada más", () => {
    expect(DECIMALES).toBe(5);
    expect(urlDelSitio({ lat: 39.4566277, lon: -0.3557615 })).toBe("https://www.google.com/maps/search/?api=1&query=39.45663%2C-0.35576");
  });

  it("cómo llegar: andando y SIN origen (el móvil pone el suyo)", () => {
    const u = urlParaLlegar({ lat: 37.3608398, lon: -5.9827581 })!;
    expect(u).toBe("https://www.google.com/maps/dir/?api=1&destination=37.36084%2C-5.98276&travelmode=walking");
    expect(u).not.toContain("origin");
  });

  it("sin coordenadas de verdad, sin enlace (ni el 0,0 de un dato vacío)", () => {
    for (const p of [null, undefined, { lat: null, lon: null }, { lat: 0, lon: 0 }, { lat: Number.NaN, lon: 1 }, { lat: 95, lon: 1 }, { lat: 1, lon: 181 }]) {
      expect(urlDelSitio(p)).toBeNull();
      expect(urlParaLlegar(p)).toBeNull();
    }
  });

  it("una dirección publicada: sin el paréntesis y con la ciudad si no la dice", () => {
    expect(urlDeLaDireccion("Feria Valencia (acceso en Metrovalencia línea 4)", "Valencia")).toBe("https://www.google.com/maps/search/?api=1&query=Feria%20Valencia");
    expect(urlDeLaDireccion("FIBES, Palacio de Exposiciones y Congresos", "Sevilla")).toBe(
      "https://www.google.com/maps/search/?api=1&query=FIBES%2C%20Palacio%20de%20Exposiciones%20y%20Congresos%2C%20Sevilla",
    );
    // «València» ya dice «Valencia» (sin acentos).
    expect(urlDeLaDireccion("Av. de les Fires, s/n, 46035 València", "Valencia")).not.toContain("%2C%20Valencia");
    expect(urlDeLaDireccion("  ", "Sevilla")).toBeNull();
    expect(urlDeLaDireccion(null)).toBeNull();
    expect(urlDeLaDireccion("x".repeat(250))).toBeNull();
  });
});

describe("lo que se enlaza de la logística", () => {
  const l = {
    salida: { lugar: "Plaça de la Marató", lat: 39.4566277, lon: -0.3557615 },
    meta: { lugar: "Ciutat de les Arts", lat: null, lon: null },
    dorsal: { lugar: "Expo 42K, Feria Valencia", direccion: "Av. de les Fires, s/n, 46035 València", dias: [], url: null },
    feria: { nombre: "Expo 42K", lugar: "Feria Valencia (acceso en Metrovalencia línea 4)", url: null },
    consigna: { lugar: "Junto a la zona de salida (sitio exacto sin publicar)", cierre: null, url: null },
    cajones: { cierre: null, url: null, lat: 39.455, lon: -0.354 },
    encuentro: { puntos: [{ nombre: "A", lugar: "Jardines", lat: 39.456598, lon: -0.3459145 }, { nombre: "B", lugar: "Sin situar" }], url: null },
  } as unknown as Logistica;

  it("con coordenadas, «Cómo llegar»; el dorsal y la feria, su dirección; la consigna sin situar, nada", () => {
    const m = enlacesDeLaLogistica(l, "Valencia");
    expect(m.salida).toEqual({ texto: "Cómo llegar", url: "https://www.google.com/maps/dir/?api=1&destination=39.45663%2C-0.35576&travelmode=walking" });
    expect(m.meta).toBeNull();
    expect(m.consigna).toBeNull();
    expect(m.cajones?.texto).toBe("Cómo llegar");
    expect(m.dorsal).toEqual({ texto: "Mapa", url: "https://www.google.com/maps/search/?api=1&query=Av.%20de%20les%20Fires%2C%20s%2Fn%2C%2046035%20Val%C3%A8ncia" });
    expect(m.feria?.url).toContain("query=Feria%20Valencia");
    expect(m.encuentro["A"]?.url).toContain("destination=39.4566%2C-0.34591");
    expect(m.encuentro["B"]).toBeNull();
  });

  it("sin logística, nada", () => {
    expect(enlacesDeLaLogistica(null)).toEqual({ salida: null, meta: null, consigna: null, cajones: null, dorsal: null, feria: null, encuentro: {} });
    expect(enlaceDelSitio({ lat: 1, lon: 2 })).toEqual({ texto: "Mapa", url: "https://www.google.com/maps/search/?api=1&query=1%2C2" });
  });
});
