import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { conservarProductosRef } from "./catalogo-desde-json";
import type { Avituallamientos } from "./modelo";
import { carrerasDesdeJson, productosDesdeJson, productosRefDeLaFicha, reconciliarClaves } from "./productos-desde-json";

const DATOS = path.resolve(__dirname, "../../docs/specs/preparar-carrera/datos");
const leer = (f: string): unknown => JSON.parse(readFileSync(path.join(DATOS, f), "utf8"));

describe("productosDesdeJson — el fichero real (formato marca → producto → sabor)", () => {
  const r = productosDesdeJson(leer("productos-2026-11.json"));
  const por = new Map(r.filas.map((f) => [f.clave, f]));

  it("sin más error que la cafeína con decimal de la fila #75 (la columna es entera: se arregla en el fichero, no se redondea)", () => {
    expect(r.errores.filter((e) => !/^#75 .*cafeína 60\.5/.test(e))).toEqual([]);
    expect(r.filas.length).toBeGreaterThan(100);
    expect(new Set(r.filas.map((f) => f.clave)).size).toBe(r.filas.length);
    for (const d of r.descartados) expect(d.motivo).not.toBe("");
  });

  it("las claves de siempre siguen (las citan los productos_ref de Valencia y las versiones)", () => {
    for (const k of ["enervit-liquid-gel-orange", "enervit-liquid-gel-competition-caffeine-citrus", "maurten-gel-100", "maurten-gel-100-caf-100", "crown-energy-gel-orange"]) expect(por.has(k), k).toBe(true);
    expect(r.derivadas).toEqual([]);
  });

  it("la variante: producto sin el sabor, sabor o sabores, y el color de la tabla del sabor", () => {
    expect(por.get("enervit-carbo-gel-c21-pro-caffeine-cola")).toMatchObject({ producto: "Carbo Gel C2:1 PRO Caffeine", sabor: "Cola", sabores: [], color: "#5b3a29", cafeina_mg: 100, sodio_mg: 0 });
    expect(por.get("enervit-liquid-gel-orange")).toMatchObject({ producto: "Liquid Gel", sabor: null, sabores: ["Naranja", "Limón"], color: "#f28c28", sodio_origen: "derivado_de_sal" });
    for (const f of r.filas) expect(f.color, f.clave).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("chew → gominola, drink → bebida, bar → barrita; las cifras corregidas del 29-nov", () => {
    expect(por.get("enervit-pre-sport-cola-caffeine")).toMatchObject({ tipo: "gominola", hidratos_g: 26.5, cafeina_mg: 50 });
    expect(por.get("maurten-drink-mix-320")).toMatchObject({ tipo: "bebida", hidratos_g: 78 });
    expect(r.filas.some((f) => f.tipo === "barrita")).toBe(true);
  });

  it("verificación del 1-dic: solo queda sin verificar Beta Fuel Neutral (SiS no publica su sodio) y se retiran las dos filas agregadas antiguas", () => {
    expect(r.filas.filter((f) => !f.verificado).map((f) => f.clave)).toEqual(["sis-beta-fuel-gel-neutral"]);
    expect(r.retirados.map((x) => x.clave)).toEqual(["226ers-high-energy-gel-76", "gu-roctane-energy-gel"]);
    expect(por.get("crown-energy-gel-cafeina")).toMatchObject({ sabor: "Cola (con cafeína)", hidratos_g: 25.4, cafeina_mg: 64, sodio_mg: 110, verificado: true });
    expect(por.get("crown-energy-gel-red-fruits-cafeina")).toMatchObject({ hidratos_g: 25.6, cafeina_mg: 64, sodio_mg: 110, verificado: true });
  });

  it("imagen_url no se guarda (el dibujo es nuestro) y la nota tampoco", () => {
    for (const f of r.filas) {
      expect(f).not.toHaveProperty("imagen_url");
      expect(f).not.toHaveProperty("nota");
    }
  });
});

describe("productosDesdeJson — el formato nuevo, reglas", () => {
  const v = { marca: "Crown", producto: "Energy Gel", tipo: "gel", unidad: { ml: 40 }, hidratos_g: 25, cafeina_mg: 0, sodio_mg: 50, sodio_origen: "etiqueta", verificado: true, fuente_url: "https://c.es/gel", fuente_tipo: "fabricante", verificado_at: "2026-11-29", nota: "x", imagen_url: "https://c.es/foto.jpg" };

  it("la lista sola o en { productos }; sabores en lista o en texto; nombre con el sabor; clave de marca + producto + sabor", () => {
    const r = productosDesdeJson({ productos: [{ ...v, sabor: null, sabores: "naranja, limón" }] });
    expect(r.errores).toEqual([]);
    expect(r.filas[0]).toMatchObject({ clave: "crown-energy-gel", producto: "Energy Gel", sabor: null, sabores: ["naranja", "limón"], nombre: "Energy Gel (naranja, limón)", color: "#f28c28" });
    expect(r.derivadas).toEqual(["crown-energy-gel"]);
  });

  it("dos variantes del mismo producto: la que no trae sabor toma el de sus sabores (si cabe en 60), y cada una su color", () => {
    const r = productosDesdeJson([
      { ...v, sabor: null, sabores: ["naranja", "limón"] },
      { ...v, sabor: "cola", sabores: null, cafeina_mg: 40 },
    ]);
    expect(r.filas.map((f) => [f.clave, f.sabor, f.color])).toEqual([
      ["crown-energy-gel-naranja-limon", "naranja, limón", "#f28c28"],
      ["crown-energy-gel-cola", "cola", "#5b3a29"],
    ]);
    const largos = productosDesdeJson([{ ...v, sabor: null, sabores: ["Lemon Sublime", "Raspberry Lemonade", "Strawberry Banana", "Sour Peach"], clave: "a-1" }, { ...v, sabor: "cola", clave: "a-2" }]);
    expect(largos.errores).toEqual([]);
    expect(largos.filas[0]!.sabor).toBeNull();
  });

  it("la unidad «60 ml» en texto; un color a mano se respeta si es #rrggbb", () => {
    const r = productosDesdeJson([{ ...v, unidad: "45 g", sabor: "cola", color: "#123456" }]);
    expect(r.filas[0]).toMatchObject({ unidad_g: 45, unidad_ml: null, color: "#123456" });
  });

  it("errores: más de 12 sabores, cafeína con decimal", () => {
    expect(productosDesdeJson([{ ...v, sabores: Array.from({ length: 13 }, (_, i) => `s${i}`) }]).errores[0]).toMatch(/12 sabores/);
    expect(productosDesdeJson([{ ...v, cafeina_mg: 60.5 }]).errores[0]).toMatch(/cafeína/);
  });
});

describe("reconciliarClaves — la clave es estable", () => {
  const v = { marca: "Enervit", producto: "Liquid Gel", sabor: null, sabores: ["naranja"], tipo: "gel", unidad: { ml: 60 }, hidratos_g: 30, cafeina_mg: 0, sodio_mg: 3, verificado: true, fuente_url: "https://e.es", verificado_at: "2026-11-29" };

  it("una clave derivada que no está en la base toma la de la misma fila de la base (marca + nombre o producto + sabor)", () => {
    const leidos = productosDesdeJson([v, { ...v, producto: "Otro", clave: "enervit-otro" }]);
    const r = reconciliarClaves(leidos, [
      { clave: "enervit-liquid-gel-orange", marca: "ENERVIT", nombre: "Liquid Gel (naranja)" },
      { clave: "enervit-otro", marca: "Enervit", nombre: "Otro" },
    ]);
    expect(r.filas.map((f) => f.clave)).toEqual(["enervit-liquid-gel-orange", "enervit-otro"]);
    expect(r.cambiadas).toEqual([{ de: "enervit-liquid-gel", a: "enervit-liquid-gel-orange" }]);
  });

  it("una clave que trae el fichero no se toca; sin parecido, se queda la derivada", () => {
    const conClave = productosDesdeJson([{ ...v, clave: "mia" }]);
    expect(reconciliarClaves(conClave, [{ clave: "enervit-liquid-gel-orange", marca: "Enervit", nombre: "Liquid Gel (naranja)" }]).filas[0]!.clave).toBe("mia");
    const sin = productosDesdeJson([v]);
    expect(reconciliarClaves(sin, [{ clave: "maurten-gel-100", marca: "Maurten", nombre: "Gel 100" }]).filas[0]!.clave).toBe("enervit-liquid-gel");
  });

  it("dos del fichero no se quedan con la misma clave de la base", () => {
    const [f] = productosDesdeJson([{ ...v, sabor: "naranja", sabores: [] }]).filas;
    const leidos = { filas: [f!, { ...f!, clave: "otra-naranja" }], derivadas: [f!.clave, "otra-naranja"] };
    const r = reconciliarClaves(leidos, [{ clave: "base-1", marca: "Enervit", nombre: "Liquid Gel (naranja)", producto: "Liquid Gel", sabor: "naranja" }]);
    expect(r.filas.filter((f) => f.clave === "base-1")).toHaveLength(1);
    expect(r.avisos).toHaveLength(1);
  });
});

describe("productosDesdeJson — el formato de antes (nombre con el sabor), reglas", () => {
  const base = { marca: "M", nombre: "Gel", tipo: "gel", unidad: { ml: 60 }, hidratos_g: 25, cafeina_mg: 0, sodio_mg: 50, verificado: true, fuente_url: "https://m.es/gel", visto: "2026-11-29", nota: "" };

  it("la clave sale de marca + nombre si no viene; sin producto ni sabores, y el color sale del nombre", () => {
    expect(productosDesdeJson([base]).filas[0]).toMatchObject({ clave: "m-gel", producto: null, sabor: null, sabores: [], color: "#9aa3ad" });
    expect(productosDesdeJson([{ ...base, nombre: "Gel Orange (naranja)" }]).filas[0]!.color).toBe("#f28c28");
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

  it("retirar: `{ clave, retirar }` no es una fila, es una de la base que se desactiva; sin clave buena o con la clave de una fila del fichero, error", () => {
    const r = productosDesdeJson([base, { clave: "m-gel-viejo", retirar: "fila agregada antigua" }]);
    expect(r.errores).toEqual([]);
    expect(r.filas.map((f) => f.clave)).toEqual(["m-gel"]);
    expect(r.retirados).toEqual([{ n: 2, clave: "m-gel-viejo", motivo: "fila agregada antigua" }]);
    expect(productosDesdeJson([{ retirar: "x" }]).errores[0]).toMatch(/retirar sin una clave/);
    expect(productosDesdeJson([base, { clave: "m-gel", retirar: "x" }]).errores[0]).toMatch(/también una fila/);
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

