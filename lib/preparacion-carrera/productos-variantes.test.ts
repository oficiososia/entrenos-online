import { describe, expect, it } from "vitest";

import { CATALOGO_CON_VARIANTES, ID_CROWN_COLA, ID_CROWN_NARANJA, ID_VICTORY } from "./motor/tomas-de-muestra";
import {
  cifrasCortas,
  COLOR_NEUTRO,
  COLORES_DEL_SABOR,
  colorDelSabor,
  colorDeLaVariante,
  etiquetaDelSabor,
  marcaTrasElegir,
  marcasDelCatalogo,
  mismasCifras,
  nombreDeLaVariante,
  textoDeLosSabores,
  variantesQueCasan,
} from "./productos-variantes";

describe("la tabla de colores del sabor", () => {
  it("cada color es #rrggbb en minúsculas (el CHECK de la base) y cada palabra está una sola vez", () => {
    for (const c of COLORES_DEL_SABOR) expect(c.color).toMatch(/^#[0-9a-f]{6}$/);
    const palabras = COLORES_DEL_SABOR.flatMap((c) => c.palabras);
    expect(new Set(palabras).size).toBe(palabras.length);
  });

  it("castellano e inglés, sin tildes ni mayúsculas; la palabra entera («cola» no es «chocolate»); manda la primera", () => {
    expect(colorDelSabor("Naranja")).toBe("#f28c28");
    expect(colorDelSabor("Liquid Gel Orange")).toBe("#f28c28");
    expect(colorDelSabor("LIMÓN")).toBe(colorDelSabor("lemon"));
    expect(colorDelSabor("Chocolate")).toBe("#4e342e");
    expect(colorDelSabor("Cola")).toBe("#5b3a29");
    expect(colorDelSabor("Red Fruits")).toBe(colorDelSabor("frutos rojos"));
    expect(colorDelSabor("naranja, limón")).toBe("#f28c28");
    expect(colorDelSabor("limón y naranja")).toBe(colorDelSabor("limón"));
    expect(colorDelSabor("Gel 100")).toBeNull();
    expect(colorDelSabor(null)).toBeNull();
  });

  it("el color de la variante: el guardado, el del sabor, el de los sabores, el del nombre o el neutro", () => {
    expect(colorDeLaVariante({ nombre: "x", color: "#123456", sabor: "cola" })).toBe("#123456");
    expect(colorDeLaVariante({ nombre: "x", sabor: "cola" })).toBe("#5b3a29");
    expect(colorDeLaVariante({ nombre: "x", sabores: ["cereza"] })).toBe("#b0173a");
    expect(colorDeLaVariante({ nombre: "Gel Orange" })).toBe("#f28c28");
    expect(colorDeLaVariante({ nombre: "Gel 100" })).toBe(COLOR_NEUTRO);
  });
});

describe("cómo se nombra", () => {
  it("«marca · producto · sabor»; sin producto (lo de antes), «marca · nombre»", () => {
    expect(nombreDeLaVariante({ marca: "Enervit", nombre: "Liquid Gel (naranja)", producto: "Liquid Gel", sabor: "naranja" })).toBe("Enervit · Liquid Gel · naranja");
    expect(nombreDeLaVariante({ marca: "Victory", nombre: "Energy Up! (limón, naranja)", producto: "Energy Up!", sabor: null })).toBe("Victory · Energy Up!");
    expect(nombreDeLaVariante({ marca: "Maurten", nombre: "Gel 100" })).toBe("Maurten · Gel 100");
    expect(nombreDeLaVariante({ marca: null, nombre: "Mi gel" })).toBe("Mi gel");
  });

  it("el sabor y los sabores", () => {
    expect(etiquetaDelSabor({ sabor: "cola", sabores: ["cola"] })).toBe("cola");
    expect(etiquetaDelSabor({ sabor: null, sabores: ["naranja", "limón"] })).toBe("naranja, limón");
    expect(etiquetaDelSabor({})).toBeNull();
    expect(textoDeLosSabores({ sabores: ["naranja", "limón"] })).toBe("sabores: naranja, limón");
    expect(textoDeLosSabores({ sabores: ["naranja"] })).toBe("naranja");
    expect(textoDeLosSabores({ sabores: [] })).toBeNull();
  });

  it("las cifras cortas: «?» si no se sabe, «sin cafeína», «≈» el sodio de la sal", () => {
    expect(cifrasCortas({ hidratos_g: 25.3, cafeina_mg: 40, sodio_mg: 51, sodio_origen: "etiqueta" })).toBe("25,3 g · 40 mg cafeína · 51 mg sodio");
    expect(cifrasCortas({ hidratos_g: null, cafeina_mg: 0, sodio_mg: 3, sodio_origen: "derivado_de_sal" })).toBe("? g · sin cafeína · ≈ 3 mg sodio");
    expect(cifrasCortas({ hidratos_g: 30, cafeina_mg: null, sodio_mg: null, sodio_origen: "sin_dato" })).toBe("30 g · ? cafeína · sodio ?");
  });
});

describe("el árbol del selector", () => {
  const arbol = marcasDelCatalogo(CATALOGO_CON_VARIANTES);
  const producto = (marca: string, p: string) => arbol.find((m) => m.marca === marca)!.productos.find((x) => x.producto === p)!;

  it("marcas por orden alfabético; dentro, productos por orden; las filas de antes son un producto cada una", () => {
    expect(arbol.map((m) => m.marca)).toEqual(["Crown Sport Nutrition", "Enervit", "HSN", "Maurten", "PowerBar", "Victory Endurance"]);
    expect(arbol.find((m) => m.marca === "Maurten")!.productos.map((p) => p.producto)).toEqual(["Gel 100", "Gel 100 CAF 100"]);
  });

  it("el sabor se pregunta solo si hay más de una variante con cifras distintas", () => {
    const crown = producto("Crown Sport Nutrition", "Energy Gel");
    expect(crown.variantes.map((v) => v.id)).toEqual([ID_CROWN_COLA, ID_CROWN_NARANJA]);
    expect(crown.preguntarSabor).toBe(true);
    const victory = producto("Victory Endurance", "Energy Up!");
    expect(victory.preguntarSabor).toBe(false);
    expect(victory.unica.id).toBe(ID_VICTORY);
  });

  it("dos filas con las mismas cifras: no se pregunta y se elige la verificada", () => {
    const a = { ...CATALOGO_CON_VARIANTES.find((p) => p.id === ID_CROWN_NARANJA)!, id: "a", verificado: false };
    const b = { ...a, id: "b", sabor: "fresa", verificado: false };
    expect(mismasCifras([a, b])).toBe(true);
    const c = { ...b, id: "c", verificado: true };
    expect(mismasCifras([a, c])).toBe(false);
    const [m] = marcasDelCatalogo([a, b]);
    expect(m!.productos[0]!.preguntarSabor).toBe(false);
  });
});

describe("la búsqueda", () => {
  it("marca, producto, sabor, sabores o tipo; todas las palabras y sin tildes", () => {
    expect(variantesQueCasan(CATALOGO_CON_VARIANTES, "crown cola").map((p) => p.id)).toEqual([ID_CROWN_COLA]);
    expect(variantesQueCasan(CATALOGO_CON_VARIANTES, "sandia").map((p) => p.id)).toEqual([ID_VICTORY]);
    expect(variantesQueCasan(CATALOGO_CON_VARIANTES, "CITRICO enervit")).toHaveLength(1);
    expect(variantesQueCasan(CATALOGO_CON_VARIANTES, "bebida")).toHaveLength(1);
    expect(variantesQueCasan(CATALOGO_CON_VARIANTES, " ")).toHaveLength(CATALOGO_CON_VARIANTES.length);
  });
});

describe("tras elegir, en su marca (30-nov)", () => {
  const arbol = marcasDelCatalogo(CATALOGO_CON_VARIANTES);
  const de = (id: string) => CATALOGO_CON_VARIANTES.find((p) => p.id === id)!;

  it("se queda en la marca si le queda algo por elegir; si no, a las marcas", () => {
    expect(marcaTrasElegir(arbol, new Set(), de(ID_CROWN_COLA))).toBe("Crown Sport Nutrition");
    expect(marcaTrasElegir(arbol, new Set([ID_CROWN_NARANJA.toLowerCase()]), de(ID_CROWN_COLA))).toBeNull();
    // Victory tiene una sola variante: elegida, no queda nada.
    expect(marcaTrasElegir(arbol, new Set(), de(ID_VICTORY))).toBeNull();
  });

  it("una marca que no está en el árbol (o con espacios): sin romper", () => {
    expect(marcaTrasElegir(arbol, new Set(), { id: "x", marca: "Nadie" })).toBeNull();
    expect(marcaTrasElegir(arbol, new Set(), { ...de(ID_CROWN_COLA), marca: " Crown Sport Nutrition " })).toBe("Crown Sport Nutrition");
  });
});
