import { describe, expect, it } from "vitest";

import { conservarCoordenadas, enlaceSeguro, fuentesDeLogistica, horarioDelDia, logisticaDesdeJson, puntoDeSalida } from "./logistica";

// La forma de DISENO-chatbot-y-entorno.md §7.2, con datos de Sevilla 2027.
const SEVILLA = {
  salida: { lugar: "Avenida de María Luisa", lat: null, lon: null },
  meta: { lugar: "Paseo de las Delicias", lat: null, lon: null },
  dorsal: { lugar: "FIBES", direccion: null, dias: [{ fecha: "2027-02-19", desde: "10:00", hasta: "20:00" }, { fecha: "2027-02-20", desde: "10:00", hasta: "20:00" }], url: "https://www.zurichmaratonsevilla.es/feria" },
  feria: { nombre: "Feria del corredor", lugar: "FIBES", url: "https://www.zurichmaratonsevilla.es/feria" },
  consigna: { lugar: "Junto a la salida", cierre: "07:45", url: null },
  cajones: { cierre: "08:15", url: "https://www.zurichmaratonsevilla.es/zms-reglamento" },
  transporte: { nota: "Metro hasta Prado de San Sebastián.", url: null },
};

describe("logisticaDesdeJson", () => {
  it("la forma de §7.2 entra entera", () => {
    const r = logisticaDesdeJson(SEVILLA, { conCoordenadas: false });
    expect(r.descartes).toEqual([]);
    expect(r.logistica).toEqual({
      salida: { lugar: "Avenida de María Luisa", lat: null, lon: null },
      meta: { lugar: "Paseo de las Delicias", lat: null, lon: null },
      dorsal: SEVILLA.dorsal,
      feria: SEVILLA.feria,
      consigna: SEVILLA.consigna,
      cajones: SEVILLA.cajones,
      transporte: SEVILLA.transporte,
    });
  });

  it("cualquier bloque puede faltar o ser null; sin nada, null", () => {
    expect(logisticaDesdeJson({ dorsal: null, feria: { nombre: "Expo" } }).logistica).toEqual({ feria: { nombre: "Expo", lugar: null, url: null } });
    expect(logisticaDesdeJson(null)).toEqual({ logistica: null, descartes: [] });
    expect(logisticaDesdeJson({ consigna: { lugar: null, cierre: null, url: null } }).logistica).toBeNull();
  });

  it("descarta lo mal formado y lo dice", () => {
    const r = logisticaDesdeJson(
      {
        dorsal: { lugar: "FIBES", dias: [{ fecha: "2027-02-30", desde: "10:00" }, { fecha: "2027-02-19", desde: "10h", hasta: "24:00" }], url: "zurichmaratonsevilla.es" },
        consigna: { cierre: "7:45" },
        cajones: "a las 8",
        hotel: { nombre: "x" },
      },
      { conCoordenadas: false },
    );
    expect(r.logistica).toEqual({ dorsal: { lugar: "FIBES", direccion: null, dias: [{ fecha: "2027-02-19", desde: null, hasta: null }], url: null } });
    expect(r.descartes).toEqual([
      "logistica.dorsal.dias[0]: sin fecha YYYY-MM-DD válida",
      "logistica.dorsal.dias[1].desde: «10h» no es HH:MM",
      "logistica.dorsal.dias[1].hasta: «24:00» no es HH:MM",
      "logistica.dorsal.url: «zurichmaratonsevilla.es» no es una URL https",
      "logistica.consigna.cierre: «7:45» no es HH:MM",
      "logistica.cajones: no es un objeto",
      "logistica.hotel: bloque desconocido",
    ]);
    expect(logisticaDesdeJson([]).descartes).toEqual(["logistica: no es un objeto"]);
  });

  it("del fichero, las coordenadas no entran; de la base, sí (y solo si vienen las dos y son válidas)", () => {
    const conCoords = { salida: { lugar: "Avenida de María Luisa", lat: 37.377, lon: -5.99 } };
    const delFichero = logisticaDesdeJson(conCoords, { conCoordenadas: false });
    expect(delFichero.logistica!.salida).toEqual({ lugar: "Avenida de María Luisa", lat: null, lon: null });
    expect(delFichero.descartes).toHaveLength(2);
    expect(logisticaDesdeJson(conCoords).logistica!.salida).toEqual(conCoords.salida);
    expect(logisticaDesdeJson({ salida: { lugar: "X", lat: 37.3, lon: null } }).logistica!.salida).toEqual({ lugar: "X", lat: null, lon: null });
    expect(logisticaDesdeJson({ salida: { lugar: "X", lat: 99, lon: 1 } }).logistica!.salida!.lat).toBeNull();
  });
});

describe("enlaceSeguro (el CHECK https del catálogo, en un sitio)", () => {
  it("solo https con anfitrión, sin espacios y con tope", () => {
    expect(enlaceSeguro(" https://www.zurichmaratonsevilla.es/feria ")).toBe("https://www.zurichmaratonsevilla.es/feria");
    for (const malo of ["http://x.es", "javascript:alert(1)", "data:text/html,x", "https://", "https:///x", "//x.es", "https://x.es/a b", `https://x.es/${"a".repeat(500)}`, 3, null]) {
      expect(enlaceSeguro(malo), String(malo)).toBeNull();
    }
  });

  it("la logística no guarda una URL http", () => {
    const r = logisticaDesdeJson({ feria: { nombre: "Feria", url: "http://x.es/feria" } }, { conCoordenadas: false });
    expect(r.logistica?.feria?.url).toBeNull();
    expect(r.descartes).toEqual(["logistica.feria.url: «http://x.es/feria» no es una URL https"]);
  });
});

describe("fuentesDeLogistica", () => {
  it("una URL por bloque, con su ruta", () => {
    expect(fuentesDeLogistica(logisticaDesdeJson(SEVILLA).logistica)).toEqual({
      "logistica.dorsal": "https://www.zurichmaratonsevilla.es/feria",
      "logistica.feria": "https://www.zurichmaratonsevilla.es/feria",
      "logistica.cajones": "https://www.zurichmaratonsevilla.es/zms-reglamento",
    });
    expect(fuentesDeLogistica(null)).toEqual({});
  });
});

describe("conservarCoordenadas", () => {
  const delFichero = logisticaDesdeJson(SEVILLA, { conCoordenadas: false }).logistica;
  it("reimportar el fichero no borra las coordenadas puestas, si el lugar es el mismo", () => {
    const base = { salida: { lugar: "Avenida de Maria Luisa", lat: 37.377, lon: -5.99 }, meta: { lugar: "Otra meta", lat: 37.37, lon: -5.98 } };
    const r = conservarCoordenadas(delFichero, base)!;
    expect(r.salida).toEqual({ lugar: "Avenida de María Luisa", lat: 37.377, lon: -5.99 });
    // La meta cambió de lugar: sus coordenadas viejas no valen.
    expect(r.meta).toEqual({ lugar: "Paseo de las Delicias", lat: null, lon: null });
    expect(r.dorsal).toEqual(delFichero!.dorsal);
  });
  it("sin nada en la base o sin logística en el fichero", () => {
    expect(conservarCoordenadas(delFichero, null)).toEqual(delFichero);
    expect(conservarCoordenadas(null, { salida: { lugar: "x", lat: 1, lon: 1 } })).toBeNull();
  });
});

describe("puntoDeSalida", () => {
  it("la salida con coordenadas; si no, null (se mide desde la sede)", () => {
    expect(puntoDeSalida({ salida: { lugar: "x", lat: 37.377, lon: -5.99 } })).toEqual({ lat: 37.377, lon: -5.99 });
    expect(puntoDeSalida({ salida: { lugar: "x", lat: null, lon: null } })).toBeNull();
    expect(puntoDeSalida(null)).toBeNull();
    expect(puntoDeSalida("basura")).toBeNull();
  });
});

describe("horarioDelDia", () => {
  it("con las dos horas, con solo una (Santa Pola, 24 de enero: «hasta 09:00») o sin ninguna", () => {
    expect(horarioDelDia({ desde: "10:00", hasta: "20:00" })).toBe("10:00–20:00");
    expect(horarioDelDia({ desde: null, hasta: "09:00" })).toBe("hasta 09:00");
    expect(horarioDelDia({ desde: "10:00", hasta: null })).toBe("desde 10:00");
    expect(horarioDelDia({ desde: null, hasta: null })).toBe("sin horario publicado");
  });
});

describe("la logística ampliada (29-nov)", () => {
  const url = "https://www.ejemplo.org/guia";
  it("oleadas, horas de la consigna, encuentro y hechos; lo mal formado, fuera y dicho", () => {
    const r = logisticaDesdeJson(
      {
        consigna: { lugar: "Carpas", abre: "06:30", hasta: "16:00", referencia: "Avenida X", cierre: null, url },
        cajones: { abre: "07:15", cierre: null, url, oleadas: [{ n: 1, hora: "08:15", marca_desde: null, marca_hasta: "2:49:59" }, { n: 2, hora: "8:25" }] },
        encuentro: { url, puntos: [{ nombre: "A", lugar: "Rotonda", referencia: "CC Aqua" }, { nombre: "B" }] },
        llegada: { hechos: [{ tema: "transporte", texto: "Metro.", url }, { tema: "transporte", texto: "Sin fuente." }] },
      },
      { conCoordenadas: false },
    );
    expect(r.logistica?.consigna).toEqual({ lugar: "Carpas", cierre: null, url, abre: "06:30", hasta: "16:00", referencia: "Avenida X" });
    expect(r.logistica?.cajones?.oleadas).toEqual([{ n: 1, hora: "08:15", marca_desde: null, marca_hasta: "2:49:59" }]);
    expect(r.logistica?.encuentro?.puntos).toEqual([{ nombre: "A", lugar: "Rotonda", referencia: "CC Aqua" }]);
    expect(r.logistica?.llegada?.hechos).toEqual([{ tema: "transporte", texto: "Metro.", url }]);
    expect(r.descartes).toEqual([
      "logistica.cajones.oleadas[1]: sin n, hora HH:MM o marcas H:MM:SS",
      "logistica.encuentro.puntos[1]: sin nombre o sin lugar",
      "logistica.llegada.hechos[1]: sin tema conocido, texto de 1 a 200 caracteres o URL https",
    ]);
  });

  it("los sitios del mapa: se buscan por su referencia y reimportar no borra sus coordenadas", async () => {
    const { sitiosDeLaLogistica, conCoordenadas } = await import("./logistica");
    const delFichero = logisticaDesdeJson({ consigna: { lugar: "Carpas", referencia: "Avenida X" }, encuentro: { puntos: [{ nombre: "A", lugar: "Rotonda" }] } }, { conCoordenadas: false }).logistica!;
    expect(sitiosDeLaLogistica(delFichero).map((s) => [s.clave, s.buscar])).toEqual([
      ["consigna", "Avenida X"],
      ["encuentro.0", "Rotonda"],
    ]);
    const enLaBase = conCoordenadas(conCoordenadas(delFichero, "consigna", 39.45, -0.35), "encuentro.0", 39.46, -0.34);
    const r = conservarCoordenadas(delFichero, enLaBase)!;
    expect(r.consigna).toMatchObject({ lat: 39.45, lon: -0.35 });
    expect(r.encuentro?.puntos[0]).toMatchObject({ lat: 39.46, lon: -0.34 });
  });
});
