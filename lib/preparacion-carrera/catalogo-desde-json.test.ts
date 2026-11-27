// @vitest-environment node
/**
 * El importador del catálogo contra los DOS ficheros de datos reales
 * (docs/specs/preparar-carrera/datos/): todas las entradas entran, las claves
 * son únicas y estables, las fuentes se conservan con su ruta y nada se
 * inventa.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { aClave, catalogoDesdeJson, columnasQueCambian, formatoDe } from "./catalogo-desde-json";

const DATOS = path.resolve(__dirname, "../../docs/specs/preparar-carrera/datos");
const leer = (f: string) => JSON.parse(readFileSync(path.join(DATOS, f), "utf8")) as unknown[];
const PIE = leer("medias-maratones-espana-2027.json");
const TRI = leer("triatlones-2027.json");

describe("los ficheros reales", () => {
  it("carrera a pie: entran las 60, con clave distancia-ciudad única", () => {
    expect(formatoDe(PIE)).toBe("pie");
    const r = catalogoDesdeJson(PIE, 2027, "medias-maratones-espana-2027.json");
    expect(r.errores).toEqual([]);
    expect(r.filas).toHaveLength(PIE.length);
    expect(new Set(r.filas.map((f) => f.clave)).size).toBe(PIE.length);
    const sevilla = r.filas.find((f) => f.clave === "maraton-sevilla")!;
    expect(sevilla).toMatchObject({
      deporte: "run",
      distancia: "marathon",
      fecha: "2027-02-21",
      fecha_anterior: "2026-02-15",
      fecha_estado: "confirmada_oficial",
      hora_salida: "08:30",
      normativa_url: "https://www.zurichmaratonsevilla.es/zms-reglamento",
      participantes_aprox: 20000,
      origen_detalle: "medias-maratones-espana-2027.json",
    });
    expect(sevilla.avituallamientos!.puntos[1]).toMatchObject({ tramo: "carrera", km: "20, 25, 30, 35, 40 y meta" });
    expect(sevilla.cortes!.resumen).toMatch(/6 h/);
    expect(sevilla.fuentes).toMatchObject({
      fecha: "https://www.zurichmaratonsevilla.es",
      fecha_anterior: "https://www.hdsports.org/running/maraton-espana",
      hora_salida: "https://www.zurichmaratonsevilla.es/zms-reglamento",
      normativa_url: "https://www.zurichmaratonsevilla.es/zms-reglamento",
    });
    // Nada estimado: ni la distancia de la maratón ni un desnivel que no viene.
    expect(sevilla.recorrido).toEqual({});
  });

  it("una salida con oleadas guarda la primera hora y el texto entero en notas", () => {
    const r = catalogoDesdeJson(PIE, 2027, "x");
    const conOleadas = r.filas.find((f) => f.notas.some((n) => n.startsWith("Salida: 08:15 (primera")))!;
    expect(conOleadas.hora_salida).toBe("08:15");
  });

  it("triatlón: entran las 79 con su id; recorrido por tramo en metros; fuentes con su ruta", () => {
    expect(formatoDe(TRI)).toBe("triatlon");
    const r = catalogoDesdeJson(TRI, 2027, "triatlones-2027.json");
    expect(r.errores).toEqual([]);
    expect(r.filas).toHaveLength(TRI.length);
    const austria = r.filas.find((f) => f.clave === "im-austria")!;
    expect(austria).toMatchObject({ deporte: "triathlon", distancia: "ironman", fecha: "2027-06-13", pais: "Austria", region: "europa" });
    expect(austria.recorrido.natacion).toMatchObject({ distancia_m: 3800, agua: "lago", temperatura_agua_c: 23, idioma_texto: "en" });
    expect(austria.recorrido.bici).toMatchObject({ distancia_m: 180200, perfil: "Rolling", drafting_permitido: false });
    expect(austria.clima_tipico).toMatchObject({ mes: "junio", aire_max_c: 24, agua_c: 23 });
    expect(austria.fuentes).toMatchObject({
      fecha: "https://www.ironman.com/races/im-austria",
      "recorrido.natacion.agua": "https://www.ironman.com/races/im-austria/course",
      "recorrido.natacion.temperatura_agua_c": "https://www.ironman.com/races/im-austria/course",
      "recorrido.bici.perfil": "https://www.ironman.com/races/im-austria/course",
      "recorrido.bici.drafting_permitido": "https://www.ironman.com/races/im-austria/faqs",
    });
    // Cada fuente del fichero llega (con su nombre nuevo o el de siempre).
    for (const e of TRI as Array<{ id: string; fuentes: Record<string, string> }>) {
      const fila = r.filas.find((f) => f.clave === e.id)!;
      expect(Object.keys(fila.fuentes)).toHaveLength(Object.keys(e.fuentes).length);
    }
  });

  it("los cortes y avituallamientos con texto oficial y por tramo", () => {
    const r = catalogoDesdeJson(TRI, 2027, "x");
    expect(r.filas.find((f) => f.clave === "im-france")!.cortes!.textos_oficiales.length).toBeGreaterThan(0);
    const deltebre = r.filas.find((f) => f.clave === "tritour-deltebre")!;
    expect(deltebre.avituallamientos!.puntos.map((p) => p.tramo)).toEqual(["bici", "carrera"]);
  });
});

describe("las reglas", () => {
  it("la clave sale sin tildes ni espacios", () => {
    expect(aClave("A Coruña")).toBe("a-coruna");
    expect(aClave("Vitoria-Gasteiz")).toBe("vitoria-gasteiz");
    expect(aClave("  L'Hospitalet  ")).toBe("l-hospitalet");
  });

  it("una clave repetida o una distancia desconocida paran TODO el fichero", () => {
    const uno = (PIE[0] as Record<string, unknown>);
    expect(catalogoDesdeJson([uno, { ...uno, nombre_oficial: "Otra" }], 2027, "x")).toMatchObject({ filas: [] });
    expect(catalogoDesdeJson([uno, { ...uno, nombre_oficial: "Otra" }], 2027, "x").errores[0]).toMatch(/repetida/);
    expect(catalogoDesdeJson([{ ...uno, distancia: "10k" }], 2027, "x").errores[0]).toMatch(/desconocida/);
    expect(catalogoDesdeJson({}, 2027, "x").errores).toEqual(["el fichero no es una lista"]);
  });

  it("la pasada en seco dice qué columnas cambian, sin falsos cambios por el orden de las claves", () => {
    const [f] = catalogoDesdeJson([PIE[0]], 2027, "x").filas;
    const igual = JSON.parse(JSON.stringify(f)) as Record<string, unknown>;
    igual.fuentes = Object.fromEntries(Object.entries(f!.fuentes).reverse());
    expect(columnasQueCambian(f!, igual)).toEqual([]);
    expect(columnasQueCambian(f!, { ...igual, fecha: "2027-02-28" })).toEqual(["fecha"]);
  });
});
