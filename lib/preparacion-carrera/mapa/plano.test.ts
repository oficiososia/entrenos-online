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
      { lat: 39.02, lon: 3.0004, tipo: "farmacia", n: 3, nombre: "F" },
      { lat: 39.02, lon: 3.0004, tipo: "hotel", n: 1, nombre: "H" },
      { lat: 40, lon: 3, tipo: "urgencias", n: 4, nombre: "lejos" },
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
