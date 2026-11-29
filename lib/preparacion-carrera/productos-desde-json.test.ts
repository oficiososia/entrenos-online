import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { conservarProductosRef } from "./catalogo-desde-json";
import type { Avituallamientos } from "./modelo";
import { carrerasDesdeJson, productosDesdeJson, productosRefDeLaFicha } from "./productos-desde-json";

const DATOS = path.resolve(__dirname, "../../docs/specs/preparar-carrera/datos");
const leer = (f: string): unknown => JSON.parse(readFileSync(path.join(DATOS, f), "utf8"));

describe("productosDesdeJson — el fichero real del 29-nov", () => {
  const r = productosDesdeJson(leer("productos-2026-11.json"));

  it("sin errores: 24 productos, 9 verificados y 5 descartados con su motivo", () => {
    expect(r.errores).toEqual([]);
    expect(r.filas).toHaveLength(24);
    expect(r.filas.filter((f) => f.verificado).map((f) => f.clave).sort()).toEqual([
      "crown-energy-gel-orange",
      "enervit-carbo-gel-c21-pro-caffeine-cola",
      "enervit-carbo-gel-c21-pro-sodium-limon",
      "enervit-liquid-gel-competition-caffeine-citrus",
      "enervit-liquid-gel-orange",
      "maurten-gel-100",
      "maurten-gel-100-caf-100",
      "victory-energy-up",
      "victory-energy-up-caffeine",
    ]);
    expect(r.descartados.map((d) => d.n)).toEqual([5, 9, 12, 18, 29]);
    for (const d of r.descartados) expect(d.motivo).not.toBe("");
  });

  it("chew → gominola, drink → bebida", () => {
    const por = new Map(r.filas.map((f) => [f.clave, f]));
    expect(por.get("enervit-pre-sport-cola-caffeine")?.tipo).toBe("gominola");
    expect(por.get("maurten-drink-mix-320")?.tipo).toBe("bebida");
  });

  it("el sodio: de la sal donde la nota lo dice, de la etiqueta con cifra, sin dato sin ella", () => {
    const por = new Map(r.filas.map((f) => [f.clave, f]));
    expect(por.get("enervit-liquid-gel-orange")).toMatchObject({ sodio_mg: 3, sodio_origen: "derivado_de_sal", nombre: "Liquid Gel Orange (naranja)", unidad_ml: 60, hidratos_g: 30, cafeina_mg: 0 });
    expect(por.get("maurten-gel-100")).toMatchObject({ sodio_mg: 20, sodio_origen: "derivado_de_sal", fuente_tipo: "etiqueta", unidad_g: 40 });
    expect(por.get("crown-energy-gel-orange")).toMatchObject({ sodio_mg: 112, sodio_origen: "etiqueta", fuente_tipo: "fabricante" });
    expect(por.get("sis-beta-fuel-gel")).toBeUndefined();
    expect(por.get("sis-go-isotonic-energy-gel")).toMatchObject({ sodio_mg: null, sodio_origen: "sin_dato" });
  });

  it("la discrepancia de Enervit (sodio UK frente a IT) va en su columna", () => {
    const enervit = r.filas.find((f) => f.clave === "enervit-carbo-gel-c21-pro-caffeine-cola")!;
    expect(enervit.discrepancia).toMatch(/UK.*IT/);
    expect(enervit.verificado_at).toBe("2026-11-29");
  });
});

describe("productosDesdeJson — reglas", () => {
  const base = { marca: "M", nombre: "Gel", tipo: "gel", unidad: { ml: 60 }, hidratos_g: 25, cafeina_mg: 0, sodio_mg: 50, verificado: true, fuente_url: "https://m.es/gel", visto: "2026-11-29", nota: "" };

  it("la clave sale de marca + nombre si no viene", () => {
    expect(productosDesdeJson([base]).filas[0]!.clave).toBe("m-gel");
  });

  it("el agua y la fruta no son productos; sin unidad o sin fuente https, fuera", () => {
    const r = productosDesdeJson([{ ...base, tipo: "agua" }, { ...base, tipo: "fruta" }, { ...base, unidad: { ml: null } }, { ...base, fuente_url: "http://m.es" }]);
    expect(r.filas).toEqual([]);
    expect(r.descartados).toHaveLength(4);
    expect(r.errores).toEqual([]);
  });

  it("errores que paran todo: verificado sin hidratos, cifra fuera de tope, clave repetida, clave mala", () => {
    expect(productosDesdeJson([{ ...base, hidratos_g: null }]).errores[0]).toMatch(/verificado sin hidratos/);
    expect(productosDesdeJson([{ ...base, cafeina_mg: 401 }]).errores[0]).toMatch(/cafeína/);
    expect(productosDesdeJson([{ ...base, sodio_mg: 12.5 }]).errores[0]).toMatch(/sodio/);
    expect(productosDesdeJson([base, base]).errores[0]).toMatch(/repetida/);
    expect(productosDesdeJson([{ ...base, clave: "Mala Clave" }]).errores[0]).toMatch(/clave/);
    expect(productosDesdeJson({}).errores).toHaveLength(1);
  });
});

/* ── Lo que da la carrera ────────────────────────────────────────────────── */

const ORANGE = "00000000-0000-0000-0000-000000002001";
const CITRUS = "00000000-0000-0000-0000-000000002002";
const ids = new Map([
  ["enervit-liquid-gel-orange", ORANGE],
  ["enervit-liquid-gel-competition-caffeine-citrus", CITRUS],
]);
/** Como está la ficha `maraton-valencia` 2026 del catálogo (docs/specs/preparar-carrera/datos/valencia-2026.json). */
const VALENCIA: Avituallamientos = {
  puntos: [
    { tramo: "carrera", km: "5,5; 10; 14,5; 18,7; 23; 28,3; 33,1; 37,1; 40,4", da: ["agua", "isotónica"] },
    { tramo: "carrera", km: "desde el 23 (mismos puestos)", da: ["plátano", "orejones"] },
    { tramo: "carrera", km: "16,2; 25,8; 34 (puntos de geles)", da: ["geles", "geles con cafeína"] },
    { tramo: "carrera", km: "meta", da: ["agua", "isotónica"] },
  ],
  productos: null,
  textos_oficiales: [],
  nota: null,
};

describe("carrerasDesdeJson y productosRefDeLaFicha — Valencia 2026", () => {
  const { carreras, errores } = carrerasDesdeJson(leer("valencia-2026-productos.json"));
  const maraton = carreras.find((c) => c.clave === "maraton-valencia")!;
  const media = carreras.find((c) => c.clave === "media-valencia")!;

  it("el fichero real se lee sin errores", () => {
    expect(errores).toEqual([]);
    expect(carreras.map((c) => `${c.clave} ${c.edicion}`)).toEqual(["maraton-valencia 2026", "media-valencia 2026"]);
  });

  it("la maratón: los dos geles PROBABLES en los km de la ficha, con su fuente y su fecha", () => {
    const r = productosRefDeLaFicha(maraton, VALENCIA, ids);
    expect(r.avisos).toEqual([]);
    expect(r.escritos).toEqual(["geles", "geles con cafeína"]);
    expect(r.productos_ref).toEqual([
      { da: "geles", texto_oficial: "gel de naranja sin cafeína", producto_id: ORANGE, certeza: "probable", cafeina: false, fuente_url: maraton.fuente_url, verificado_at: "2026-11-29" },
      { da: "geles con cafeína", texto_oficial: "gel cítrico con cafeína", producto_id: CITRUS, certeza: "probable", cafeina: true, fuente_url: maraton.fuente_url, verificado_at: "2026-11-29" },
    ]);
  });

  it("km distintos (el reglamento dice otros): se informa y NO se toca", () => {
    const otra: Avituallamientos = { ...VALENCIA, puntos: [{ tramo: "carrera", km: "19 y 29", da: ["geles", "geles con cafeína"] }] };
    const r = productosRefDeLaFicha(maraton, otra, ids);
    expect(r.productos_ref).toEqual([]);
    expect(r.avisos).toHaveLength(2);
    expect(r.avisos[0]).toMatch(/16\.2, 25\.8, 34.*19, 29.*no se toca/);
  });

  it("la media de 2027 no tiene punto de geles: no se toca", () => {
    const ficha2027: Avituallamientos = { puntos: [{ tramo: "carrera", km: "5, 10, 15, 19 (aprox.)", da: ["líquidos"] }], productos: null, textos_oficiales: [], nota: null };
    const r = productosRefDeLaFicha({ ...media, edicion: 2027 }, ficha2027, ids);
    expect(r.escritos).toEqual([]);
    expect(r.avisos.every((a) => /no tiene ningún punto/.test(a))).toBe(true);
  });

  it("un producto que aún no está en el catálogo no se enlaza; lo de otros `da` se conserva", () => {
    const previo = { da: "isotónica", texto_oficial: "Aquarius", producto_id: null, certeza: "confirmado" as const, cafeina: null, fuente_url: "https://x.es", verificado_at: "2026-11-01" };
    const r = productosRefDeLaFicha(maraton, { ...VALENCIA, productos_ref: [previo] }, new Map([["enervit-liquid-gel-orange", ORANGE]]));
    expect(r.escritos).toEqual(["geles"]);
    expect(r.avisos[0]).toMatch(/competition-caffeine-citrus.*no está en el catálogo/);
    expect(r.productos_ref.map((p) => p.da)).toEqual(["isotónica", "geles"]);
  });

  it("los errores del fichero: sin producto_clave (ni null), certeza rara, sin km", () => {
    const una = (p: Record<string, unknown>) => [{ clave: "x-y", edicion: 2026, fuente_url: "https://x.es", verificado_at: "2026-11-29", productos: [p] }];
    const ok = { da: "geles", texto_oficial: "gel", producto_clave: null, certeza: "confirmado", cafeina: null, km: [5] };
    expect(carrerasDesdeJson(una(ok)).errores).toEqual([]);
    const { producto_clave: _fuera, ...sinClave } = ok;
    void _fuera;
    expect(carrerasDesdeJson(una(sinClave)).errores).toHaveLength(1);
    expect(carrerasDesdeJson(una({ ...ok, certeza: "segura" })).errores).toHaveLength(1);
    expect(carrerasDesdeJson(una({ ...ok, km: [] })).errores).toHaveLength(1);
    expect(carrerasDesdeJson([{ clave: "x", edicion: 2026 }]).errores).toHaveLength(1);
  });
});

describe("conservarProductosRef — reimportar el calendario no borra el enlace", () => {
  const ref = { da: "geles", texto_oficial: "gel", producto_id: ORANGE, certeza: "probable", cafeina: false, fuente_url: "https://x.es", verificado_at: "2026-11-29" };
  it("se queda el de la base", () => {
    expect(conservarProductosRef(VALENCIA, { ...VALENCIA, productos_ref: [ref] })?.productos_ref).toEqual([ref]);
    expect(conservarProductosRef(VALENCIA, { ...VALENCIA })).toEqual(VALENCIA);
    expect(conservarProductosRef(null, { productos_ref: [ref] })).toBeNull();
  });
});

