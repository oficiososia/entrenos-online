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

import { aClave, catalogoDesdeJson, columnasQueCambian, conservarClimaTipico, formatoDe } from "./catalogo-desde-json";

const DATOS = path.resolve(__dirname, "../../docs/specs/preparar-carrera/datos");
const leer = (f: string) => JSON.parse(readFileSync(path.join(DATOS, f), "utf8")) as unknown[];
const PIE = leer("medias-maratones-espana-2027.json");
const TRI = leer("triatlones-2027.json");

describe("los ficheros reales", () => {
  it("carrera a pie: entran las 60, con clave distancia-ciudad única", () => {
    expect(formatoDe(PIE)).toBe("pie");
    const r = catalogoDesdeJson(PIE, 2027, "medias-maratones-espana-2027.json");
    expect(r.errores).toEqual([]);
    // La logística que traigan, bien formada: nada descartado.
    expect(r.avisos).toEqual([]);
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
    // (El circuito y su tipo sí vienen, de la web oficial.)
    expect(sevilla.recorrido).toEqual({ carrera: { circuito: expect.stringMatching(/María Luisa/), tipo_circuito: "urbano" } });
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
    // La logística que traigan, bien formada: nada descartado.
    expect(r.avisos).toEqual([]);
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
      // (las de `logistica.<bloque>` salen también de las URL de la logística: se cuentan aparte)
      const sinLogistica = (ks: string[]) => ks.filter((k) => !k.startsWith("logistica"));
      expect(sinLogistica(Object.keys(fila.fuentes))).toHaveLength(sinLogistica(Object.keys(e.fuentes)).length);
    }
  });

  it("triatlón: la hora de salida (HH:MM, el resto a notas), la logística y las notas de tramo", () => {
    const r = catalogoDesdeJson(TRI, 2027, "triatlones-2027.json");
    const bcn = r.filas.find((f) => f.clave === "im-barcelona")!;
    expect(bcn.hora_salida).toBe("07:55");
    expect(bcn.fuentes.hora_salida).toMatch(/^https:\/\/www\.ironman\.com\//);
    // La guía oficial 2026 nombra la Platja Gran para la salida; la meta solo sale en un mapa (sin nombre: no se pone).
    expect(bcn.logistica!.salida).toEqual({ lugar: "Platja Gran, Calella", lat: null, lon: null });
    expect(bcn.logistica!.meta ?? null).toBeNull();
    expect(bcn.logistica!.dorsal!.url).toMatch(/^https:\/\//);
    expect(bcn.fuentes["logistica.dorsal"]).toBe(bcn.logistica!.dorsal!.url);
    // La lista de URL de `fuentes.logistica` del fichero: la primera y las demás numeradas.
    expect(bcn.fuentes.logistica).toMatch(/^https:\/\//);
    expect(bcn.fuentes["logistica[1]"]).toMatch(/^https:\/\//);
    const lzt = r.filas.find((f) => f.clave === "im-lanzarote")!;
    expect(lzt.logistica).toEqual({ salida: { lugar: "Playa Grande, Puerto del Carmen", lat: null, lon: null } });

    const uno = TRI.find((e) => (e as { id: string }).id === "im-barcelona") as Record<string, unknown>;
    const con = (extra: Record<string, unknown>) => catalogoDesdeJson([{ ...uno, ...extra }], 2027, "x").filas[0]!;
    expect(con({ hora_salida: "7:55" }).hora_salida).toBeNull();
    expect(con({ hora_salida: "7:55" }).notas).toContain("Salida: 7:55");
    expect(con({ hora_salida: "07:55 (rolling start hasta 08:35)" })).toMatchObject({ hora_salida: "07:55" });
    expect(con({ hora_salida: null }).hora_salida).toBeNull();
    // Las notas de neopreno, desnivel y drafting de cada tramo se leen.
    const notas = con({
      natacion: { ...(uno.natacion as object), nota_neopreno: "Neopreno obligatorio por debajo de 16 °C" },
      bici: { ...(uno.bici as object), nota_desnivel: "Dos subidas largas" },
      carrera: { ...(uno.carrera as object), nota_desnivel: "Llano junto al mar" },
    }).recorrido;
    expect(notas.natacion!.notas).toContain("Neopreno obligatorio por debajo de 16 °C");
    expect(notas.bici!.notas).toContain("Dos subidas largas");
    expect(notas.carrera!.notas).toContain("Llano junto al mar");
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

  it("logistica: entra la forma de §7.2, sus URL van a fuentes, lo mal formado se avisa sin parar nada", () => {
    const uno = PIE[0] as Record<string, unknown>;
    const r = catalogoDesdeJson(
      [
        {
          ...uno,
          fuentes: { ...(uno.fuentes as object), "logistica.feria": "https://otra.example/feria" },
          logistica: {
            salida: { lugar: "Avenida de María Luisa", lat: 37.4, lon: -5.9 },
            dorsal: { lugar: "FIBES", dias: [{ fecha: "2027-02-19", desde: "10:00", hasta: "20:00" }, { fecha: "19/02", desde: "10:00" }], url: "https://dorsal.example" },
            feria: { nombre: "Expo", url: "https://feria.example" },
            cajones: { cierre: "8:15" },
          },
        },
      ],
      2027,
      "x",
    );
    expect(r.errores).toEqual([]);
    const [f] = r.filas;
    expect(f!.logistica).toEqual({
      salida: { lugar: "Avenida de María Luisa", lat: null, lon: null },
      dorsal: { lugar: "FIBES", direccion: null, dias: [{ fecha: "2027-02-19", desde: "10:00", hasta: "20:00" }], url: "https://dorsal.example" },
      feria: { nombre: "Expo", lugar: null, url: "https://feria.example" },
    });
    expect(f!.fuentes["logistica.dorsal"]).toBe("https://dorsal.example");
    // La del fichero manda sobre la del bloque.
    expect(f!.fuentes["logistica.feria"]).toBe("https://otra.example/feria");
    expect(r.avisos).toHaveLength(4);
    expect(r.avisos.every((a) => a.startsWith("fila 1 ("))).toBe(true);
    // Sin logística: null, y ningún aviso.
    const sinLogistica = catalogoDesdeJson([{ ...uno, logistica: undefined }], 2027, "x");
    expect(sinLogistica.filas[0]!.logistica).toBeNull();
    expect(sinLogistica.avisos).toEqual([]);
  });

  it("la pasada en seco dice qué columnas cambian, sin falsos cambios por el orden de las claves", () => {
    const [f] = catalogoDesdeJson([PIE[0]], 2027, "x").filas;
    const igual = JSON.parse(JSON.stringify(f)) as Record<string, unknown>;
    igual.fuentes = Object.fromEntries(Object.entries(f!.fuentes).reverse());
    expect(columnasQueCambian(f!, igual)).toEqual([]);
    expect(columnasQueCambian(f!, { ...igual, fecha: "2027-02-28" })).toEqual(["fecha"]);
  });
});

describe("conservarClimaTipico: reimportar el fichero no borra el clima típico calculado (scripts/catalogo/clima-tipico.ts)", () => {
  const calculado = { mes: "diciembre", aire_max_c: 12, aire_min_c: 8, aire_medio_c: 10, agua_c: null, viento_kmh: 10, humedad_pct: 86, nota: "ERA5" };
  const base = { clima_tipico: calculado, fuentes: { clima_tipico: "https://open-meteo.com/en/docs/historical-weather-api", web: "https://x.es" } };

  it("el fichero sin clima: se queda el de la base, con su fuente", () => {
    const f = { clima_tipico: null, fuentes: { web: "https://x.es" } };
    expect(conservarClimaTipico(f, base)).toEqual({ clima_tipico: calculado, fuentes: { web: "https://x.es", clima_tipico: base.fuentes.clima_tipico } });
  });

  it("el fichero con el suyo (la web oficial) manda; sin nada en la base, nada", () => {
    const oficial = { ...calculado, aire_max_c: 14, nota: null };
    const f = { clima_tipico: oficial, fuentes: { clima_tipico: "https://oficial.es" } };
    expect(conservarClimaTipico(f, base)).toEqual(f);
    expect(conservarClimaTipico({ clima_tipico: null, fuentes: {} }, undefined)).toEqual({ clima_tipico: null, fuentes: {} });
  });
});
