import { describe, expect, it } from "vitest";

import { COLORES_DE_POSITRON, encuadre, type BaseDelMapa, type MapaBaseDeLaCarrera } from "./base";
import { lineasDelMapaDe, planoParaPintar, planosDeLaCarrera, sitiosDelEntorno, type EntradaDelPlano } from "./plano";
import { codificarTrazado, type LatLon } from "./trazado";

/** Un bucle de ~10 km: 5 km al norte y vuelta 70 m al este. */
const IDA: LatLon[] = Array.from({ length: 51 }, (_, i) => [39 + i * 0.0009, 3]);
const BUCLE: LatLon[] = [...IDA, ...IDA.map(([la]) => [la, 3.0008] as LatLon).reverse()];

const base = (puntos: readonly LatLon[]): BaseDelMapa => ({
  ...encuadre(puntos, { ladoMinimoM: 1500 })!,
  zoom: 13,
  capas: { agua: "", verde: "", rios: "", tren: "", vias: { principal: "", secundaria: "", local: "" } },
  nombres: [],
  colores: COLORES_DE_POSITRON,
});

const entrada = (o: Partial<EntradaDelPlano> = {}): EntradaDelPlano => ({
  clave: "carrera",
  base: base(BUCLE),
  trazado: BUCLE,
  distancia_km: 10,
  vueltas: 1,
  triatlon: false,
  salida: null,
  meta: null,
  puestos: [],
  lugares: [],
  trazado_de_osm: false,
  ...o,
});

describe("lo que pinta el mapa", () => {
  it("salida y meta juntas: UNA etiqueta, con el nombre de la logística si casa con la línea", () => {
    const p = planoParaPintar(entrada({ salida: { lat: 39.0001, lon: 3.0004, lugar: "Plaza Mayor" }, meta: { lat: 39.0001, lon: 3.0004, lugar: "Plaza Mayor" } }));
    expect(p.extremos).toHaveLength(1);
    expect(p.extremos[0]).toMatchObject({ etiqueta: "SALIDA Y META", nombre: "Plaza Mayor", tono: "juntos" });
    // La logística lejos de la línea es otro sitio: sin nombre, en el extremo de la línea.
    const lejos = planoParaPintar(entrada({ salida: { lat: 39.2, lon: 3.2, lugar: "Otro" } }));
    expect(lejos.extremos[0]!.nombre).toBeNull();
  });

  it("triatlón: T1 y T2 en la bici; T2 y META a pie", () => {
    const ida = IDA;
    const bici = planoParaPintar(entrada({ clave: "bici", triatlon: true, trazado: ida, base: base(ida), distancia_km: 5 }));
    expect(bici.extremos.map((e) => e.etiqueta)).toEqual(["T1", "T2"]);
    const pie = planoParaPintar(entrada({ triatlon: true, trazado: ida, base: base(ida), distancia_km: 5 }));
    expect(pie.extremos.map((e) => e.etiqueta)).toEqual(["T2", "META"]);
  });

  it("un hito cada 5 km (sin el de la llegada) y los puestos con el color del perfil; con vueltas, en su sitio de la vuelta", () => {
    const p = planoParaPintar(entrada({ distancia_km: 10, puestos: [{ km: 2.5, clases: ["agua"] }, { km: 7.5, clases: ["agua", "gel"] }] }));
    expect(p.hitos.map((h) => h.km)).toEqual([5]);
    expect(p.puestos.map((q) => q.color)).toEqual(["agua", "gel"]);
    expect(p.leyenda).toMatchObject({ puestos: ["agua", "gel"], hitos: true });
    // Cuatro vueltas de 10 km: el hito de la vuelta y los puestos del mismo sitio, uno (manda el gel).
    const v = planoParaPintar(entrada({ distancia_km: 40, vueltas: 4, puestos: [{ km: 2.5, clases: ["agua"] }, { km: 12.5, clases: ["gel"] }] }));
    expect(v.hitos.map((h) => h.km)).toEqual([5]);
    expect(v.puestos).toHaveLength(1);
    expect(v.puestos[0]!.color).toBe("gel");
    expect(v.nota).toContain("se da 4 veces");
  });

  it("sin trazado no hay línea, ni hitos, ni puestos: la línea no se inventa", () => {
    const p = planoParaPintar(
      entrada({ clave: "salida_meta", trazado: null, salida: { lat: 39.001, lon: 3, lugar: "A" }, meta: { lat: 39.03, lon: 3, lugar: "B" }, puestos: [{ km: 5, clases: ["agua"] }] }),
    );
    expect(p.linea).toBeNull();
    expect(p.hitos).toEqual([]);
    expect(p.puestos).toEqual([]);
    expect(p.extremos.map((e) => [e.etiqueta, e.nombre])).toEqual([
      ["SALIDA", "A"],
      ["META", "B"],
    ]);
  });

  it("los sitios: solo supermercado, farmacia y urgencias, dentro del lienzo y en mapas pequeños", () => {
    const lugares = [
      { lat: 39.02, lon: 3.004, tipo: "farmacia", n: 3, nombre: "F" },
      { lat: 39.02, lon: 3.004, tipo: "hotel", n: 1, nombre: "H" },
      { lat: 40, lon: 3, tipo: "urgencias", n: 4, nombre: "lejos" },
      // Encima de la línea (entre la ida y la vuelta, a 70 m): no cabe, va solo en la lista (QA 30-nov).
      { lat: 39.02, lon: 3.0004, tipo: "supermercado", n: 5, nombre: "S" },
    ];
    const p = planoParaPintar(entrada({ lugares }));
    expect(p.lugares.map((l) => [l.tipo, l.n])).toEqual([["farmacia", 3]]);
    const grande = planoParaPintar(entrada({ lugares, base: base([[39, 3], [39.5, 3.5]]) }));
    expect(grande.lugares).toEqual([]);
    expect(sitiosDelEntorno([
      { tipo: "farmacia", lat: 1, lon: 1, nombre: "lejos", distancia_m: 900 },
      { tipo: "farmacia", lat: 1, lon: 1, nombre: "cerca", distancia_m: 100 },
      { tipo: "farmacia", lat: 1, lon: 1, nombre: "media", distancia_m: 500 },
      { tipo: "hotel", lat: 1, lon: 1, nombre: "h", distancia_m: 1 },
    ]).map((l) => l.nombre)).toEqual(["cerca", "media"]);
  });

  it("los mapas de una carrera: por tramo con línea y base; si no, el de la salida y la meta; sin base, ninguno", () => {
    const extra = { altimetria: { carrera: { trazado: codificarTrazado(BUCLE), vueltas: 1, distancia_km: 10, procedencia: { track_fuente: "osm_relacion" } }, bici: { trazado: "<x>" } } };
    const lineas = lineasDelMapaDe(extra);
    expect(Object.keys(lineas)).toEqual(["carrera"]);
    expect(lineas.carrera!.de_osm).toBe(true);
    const mapaBase: MapaBaseDeLaCarrera = { version: 1, recogido_at: "", teselas: "", mapas: { carrera: base(BUCLE), salida_meta: base(IDA) } };
    const comun = { triatlon: false, salida: { lat: 39, lon: 3, lugar: null }, meta: null, distancias: {}, puestos: {}, lugares: [] };
    expect(planosDeLaCarrera({ ...comun, mapaBase, lineas }).map((m) => [m.clave, m.nota])).toEqual([["carrera", "trazado de OpenStreetMap: puede no ser el de esta edición"]]);
    expect(planosDeLaCarrera({ ...comun, mapaBase, lineas: {} }).map((m) => m.clave)).toEqual(["salida_meta"]);
    expect(planosDeLaCarrera({ ...comun, mapaBase: null, lineas })).toEqual([]);
    expect(planosDeLaCarrera({ ...comun, salida: null, mapaBase, lineas: {} })).toEqual([]);
  });
});

describe("etiquetas enteras y sitios de la logística (29-nov)", () => {
  it("el nombre NO se corta: va entero, en líneas, y la caja cabe en el lienzo", () => {
    const largo = "Ciutat de les Arts i les Ciències, sobre el lago del Hemisfèric, Valencia";
    const p = planoParaPintar(entrada({ meta: { lat: 39.0001, lon: 3.0008, lugar: largo }, salida: { lat: 39.0001, lon: 3.0008, lugar: largo } }));
    const e = p.extremos[0]!;
    expect(e.nombre).toBe(largo);
    expect(e.lineas.join(" ")).toBe(largo);
    expect(e.lineas.length).toBeGreaterThan(1);
    expect(e.lineas.every((l) => !l.includes("…"))).toBe(true);
    expect(e.caja.x).toBeGreaterThanOrEqual(0);
    expect(e.caja.x + e.caja.ancho).toBeLessThanOrEqual(p.base.ancho);
  });

  it("enLineas parte por palabras y una palabra larga va entera", async () => {
    const { enLineas } = await import("./plano");
    expect(enLineas("Plaça de la Marató, Valencia", 12)).toEqual(["Plaça de la", "Marató,", "Valencia"]);
    expect(enLineas("Supercalifragilisticoespialidoso", 5)).toEqual(["Supercalifragilisticoespialidoso"]);
  });

  it("los sitios situados van al mapa con su etiqueta; los que no tienen coordenadas, no", async () => {
    const { sitiosDelMapa } = await import("./plano");
    const s = sitiosDelMapa({
      consigna: { lugar: "Carpas", lat: 39.001, lon: 3.0004 },
      cajones: { lugar: "Sin situar" },
      encuentro: { puntos: [{ nombre: "A", lugar: "Rotonda", lat: 39.002, lon: 3.0004 }] },
    });
    expect(s.map((x) => [x.tipo, x.letra])).toEqual([
      ["consigna", null],
      ["encuentro", "A"],
    ]);
    const p = planoParaPintar(entrada({ sitios: s }));
    expect(p.sitios.map((x) => x.etiqueta)).toEqual(["CONSIGNA", "ENCUENTRO A"]);
    expect(p.sitios[1]!.lugar).toBe("Rotonda");
  });

  it("la línea reconstruida lo dice y atribuye el trazado a OSM", () => {
    const p = planoParaPintar(entrada({ trazado_de_osm: true, trazado_reconstruido: true }));
    expect(p.nota).toContain("reconstruido");
    expect(p.credito).toContain("Trazado © OpenStreetMap");
  });

  it("con sitios y base de la salida y la meta, ese mapa va tras el del recorrido (con su trozo de línea)", () => {
    const mapaBase: MapaBaseDeLaCarrera = { version: 1, recogido_at: "2026-11-29", teselas: "x", mapas: { carrera: base(BUCLE), salida_meta: base(IDA.slice(0, 5)) } };
    const lineas = lineasDelMapaDe({ altimetria: { carrera: { trazado: codificarTrazado(BUCLE), vueltas: 1, distancia_km: 10, procedencia: { track_fuente: "osm_reconstruido" } } } });
    expect(lineas.carrera).toMatchObject({ de_osm: true, reconstruido: true });
    const planos = planosDeLaCarrera({
      mapaBase,
      lineas,
      triatlon: false,
      salida: { lat: 39, lon: 3, lugar: "Salida" },
      meta: { lat: 39, lon: 3.0008, lugar: "Meta" },
      distancias: { carrera: 10 },
      puestos: {},
      lugares: [],
      sitios: [{ lat: 39.0005, lon: 3.0004, tipo: "consigna", letra: null, lugar: "Carpas" }],
    });
    expect(planos.map((p) => p.clave)).toEqual(["carrera", "salida_meta"]);
    expect(planos[1]!.linea).not.toBeNull();
    // Sin sitios, solo el del recorrido (como hasta hoy).
    expect(planosDeLaCarrera({ mapaBase, lineas, triatlon: false, salida: null, meta: null, distancias: {}, puestos: {}, lugares: [] }).map((p) => p.clave)).toEqual(["carrera"]);
  });
});

describe("el viento en el mapa (QA 30-nov)", () => {
  it("los tramos de cara y a favor, en bandas sobre su trozo de línea; de lado, no", () => {
    const p = planoParaPintar(entrada({ viento: [{ desde_km: 0, hasta_km: 5, clase: "cara" }, { desde_km: 5, hasta_km: 7, clase: "lado" }, { desde_km: 7, hasta_km: 10, clase: "favor" }] }));
    expect(p.viento!.map((v) => v.clase)).toEqual(["cara", "favor"]);
    expect(p.viento![0]!.d).toMatch(/^M[\d.]+ [\d.]+(L[\d.]+ [\d.]+)+$/);
    expect(p.leyenda.viento).toEqual(["cara", "favor"]);
  });

  it("sin viento o con vueltas (se pisarían), ninguna banda", () => {
    expect(planoParaPintar(entrada()).viento).toBeUndefined();
    expect(planoParaPintar(entrada({ vueltas: 2, distancia_km: 20, viento: [{ desde_km: 0, hasta_km: 5, clase: "cara" }] })).viento).toBeUndefined();
  });
});

describe("las etiquetas de la salida y la meta no se pisan (QA 30-nov, Valencia: a 300 m y al borde del lienzo)", () => {
  it("si cerca no hay sitio, la segunda se va más lejos, sin tapar la primera", () => {
    // La salida y la meta a ~340 m, las dos en el borde de abajo del bucle.
    const p = planoParaPintar(entrada({ salida: { lat: 39, lon: 3, lugar: "Plaça de la Marató, Valencia" }, meta: { lat: 39.0001, lon: 3.004, lugar: "Ciutat de les Arts i les Ciències, sobre el lago del Hemisfèric, Valencia" }, trazado: BUCLE }));
    expect(p.extremos).toHaveLength(2);
    const [a, b] = p.extremos.map((e) => e.caja);
    const solapan = a!.x < b!.x + b!.ancho && a!.x + a!.ancho > b!.x && a!.y < b!.y + b!.alto && a!.y + a!.alto > b!.y;
    expect(solapan).toBe(false);
  });
});

