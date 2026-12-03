import { describe, expect, it } from "vitest";

import { BIBLIOTECA_DEL_SISTEMA, fuenteDe, TOPES, type AlimentoDeLaBiblioteca } from "@/lib/preparacion-carrera/bibliotecas/biblioteca";
import { validarBiblioteca, type ResultadoDeLaBiblioteca } from "@/lib/preparacion-carrera/bibliotecas/validar";
import RACIONES from "@/lib/preparacion-carrera/raciones-de-hidratos.json";

/** La biblioteca del sistema tal como está en el JSON, para cambiarla en cada caso. */
const delJson = () => structuredClone({ alimentos: RACIONES.alimentos, plantillas: RACIONES.plantillas }) as { alimentos: Record<string, unknown>[]; plantillas: Record<string, unknown> };

/** Las claves de los motivos de un resultado o, si se le da una biblioteca, de validarla. */
const claves = (x: unknown) => {
  const r = typeof x === "object" && x !== null && "ok" in x ? (x as ResultadoDeLaBiblioteca) : validarBiblioteca(x);
  return r.ok ? [] : r.motivos.map((m) => m.clave);
};

/** El JSON con el primer alimento (arroz) cambiado. */
function conArroz(cambios: Record<string, unknown>) {
  const b = delJson();
  b.alimentos[0] = { ...b.alimentos[0], ...cambios };
  return b;
}

const ETIQUETA: AlimentoDeLaBiblioteca = {
  clave: "barrita_cereales",
  hidratos_100: 68,
  unidad: "pieza",
  g_por_pieza: 25,
  fija: 1,
  paso: 1,
  tope: 3,
  texto: "{n} barritas de cereales",
  texto_una: "una barrita de cereales",
  segun_etiqueta: true,
};

describe("la biblioteca del sistema", () => {
  it("el JSON pasa el validador y sale igual (la copia limpia no cambia nada)", () => {
    const r = validarBiblioteca(delJson());
    expect(r).toEqual({ ok: true, biblioteca: { alimentos: RACIONES.alimentos, plantillas: RACIONES.plantillas } });
  });

  it("`BIBLIOTECA_DEL_SISTEMA` (la de los parámetros por defecto) también, y su fuente es USDA", () => {
    expect(validarBiblioteca(BIBLIOTECA_DEL_SISTEMA).ok).toBe(true);
    expect(BIBLIOTECA_DEL_SISTEMA.alimentos.map(fuenteDe).every((f) => f.tipo === "usda")).toBe(true);
  });
});

describe("X1 · solo hidratos", () => {
  it("un campo de otro nutriente se rechaza: el modelo no lo tiene", () => {
    expect(claves(conArroz({ kcal: 350 }))).toContain("campo_desconocido");
    expect(claves(conArroz({ proteina_100: 7 }))).toContain("campo_desconocido");
    expect(claves({ ...delJson(), kcal_dia: 2500 })).toContain("campo_desconocido");
  });

  it("«kcal», «20 g de proteína» o la grasa, ni escritos", () => {
    expect(claves(conArroz({ texto: "{x} g de arroz (350 kcal)" }))).toEqual(expect.arrayContaining(["calorias", "cifra_en_el_texto"]));
    expect(claves(conArroz({ texto: "{x} g de arroz con 20 g de proteína" }))).toEqual(expect.arrayContaining(["otros_nutrientes_en_gramos", "otro_nutriente", "cifra_en_el_texto"]));
    expect(claves(conArroz({ texto: "{x} g de arroz bajo en grasa" }))).toContain("otro_nutriente");
  });

  it("lo que no es fuente de hidratos se rechaza (sólidos con menos de 5 g por 100 g)", () => {
    expect(claves(conArroz({ hidratos_100: 3 }))).toContain("no_es_fuente_de_hidratos");
    expect(claves(conArroz({ hidratos_100: 0 }))).toContain("hidratos_no_validos");
    expect(claves(conArroz({ hidratos_100: 120 }))).toContain("hidratos_no_validos");
  });
});

describe("X2 · ni menús, ni dietas, ni platos", () => {
  it.each([
    ["{x} g de pasta del menú", "dieta_o_menu"],
    ["{x} g de pasta de tu dieta", "dieta_o_menu"],
    ["{x} g de pasta con pollo", "plato_completo"],
    ["{x} g de pasta con aceite", "plato_completo"],
  ])("«%s» → %s", (texto, clave) => {
    expect(claves(conArroz({ texto }))).toContain(clave);
  });
});

describe("sin marcas (decisión 6 del dueño: las ideas son genéricas)", () => {
  it("«Maurten» escrito a mano, en el texto o en la clave", () => {
    expect(claves(conArroz({ texto: "{x} g de gel Maurten" }))).toContain("marca_comercial");
    expect(claves(conArroz({ clave: "maurten_gel" }))).toContain("marca_comercial");
    expect(claves(conArroz({ texto: "{x} g de arroz Marca®" }))).toContain("marca_comercial");
  });

  it("ni las marcas ni los productos del catálogo", () => {
    const catalogo = [
      { marca: "HSN", nombre: "Evogel (Limón)" },
      { marca: "SiS", nombre: "Beta Fuel Gel (Neutral)" },
    ];
    expect(claves(validarBiblioteca(conArroz({ texto: "{x} g de arroz HSN" }), { catalogo }))).toContain("producto_del_catalogo");
    expect(claves(validarBiblioteca(conArroz({ texto: "{x} g de beta fuel gel" }), { catalogo }))).toContain("producto_del_catalogo");
    expect(validarBiblioteca(delJson(), { catalogo }).ok).toBe(true);
  });

  it("el nombre de USDA no se mira (es su nombre, no se enseña: «RALSTON CRISP RICE»)", () => {
    const b = conArroz({ usda: { fdc_id: 173904, conjunto: "SR Legacy 2018-04", nombre_en: "Cereals ready-to-eat, RALSTON CRISP RICE" } });
    expect(validarBiblioteca(b).ok).toBe(true);
    const catalogo = [{ marca: "Ralston", nombre: "Crisp Rice" }];
    expect(validarBiblioteca(b, { catalogo }).ok).toBe(true);
  });
});

describe("la fuente: USDA o «según etiqueta»", () => {
  it("una ración «según etiqueta» vale", () => {
    const b = delJson();
    b.alimentos.push(ETIQUETA as unknown as Record<string, unknown>);
    const r = validarBiblioteca(b);
    expect(r.ok).toBe(true);
    if (r.ok) expect(fuenteDe(r.biblioteca.alimentos.at(-1)!)).toEqual({ tipo: "etiqueta" });
  });

  it("las dos a la vez, ninguna o un `fdc_id` malo, no", () => {
    expect(claves(conArroz({ segun_etiqueta: true }))).toContain("fuente_no_valida");
    expect(claves(conArroz({ usda: undefined }))).toContain("fuente_no_valida");
    expect(claves(conArroz({ usda: { fdc_id: -1, conjunto: "SR Legacy 2018-04", nombre_en: "Rice" } }))).toContain("fuente_no_valida");
    expect(claves(conArroz({ usda: { fdc_id: 169756, conjunto: "SR Legacy 2018-04", nombre_en: "Rice", producto_ref: "x" } }))).toContain("campo_desconocido");
  });
});

describe("las raciones y sus textos", () => {
  it("la cifra la pone el código: un solo marcador y ninguna cifra", () => {
    expect(claves(conArroz({ texto: "arroz blanco" }))).toContain("marcador_no_valido");
    expect(claves(conArroz({ texto: "{n} g de arroz" }))).toContain("marcador_no_valido");
    expect(claves(conArroz({ texto: "{x} g de arroz, 2 tazas" }))).toContain("cifra_en_el_texto");
    expect(claves(conArroz({ texto_fija: "un plato de 90 g de arroz" }))).toContain("cifra_en_el_texto");
    expect(validarBiblioteca(conArroz({ texto_fija: "un plato de 80 g de arroz" })).ok).toBe(true);
  });

  it("cantidades coherentes y campos de su unidad", () => {
    expect(claves(conArroz({ fija: 500 }))).toContain("racion_no_valida");
    expect(claves(conArroz({ paso: 1, tope: 200 }))).toContain("demasiados_pasos");
    expect(claves(conArroz({ g_por_pieza: 10 }))).toContain("campo_que_no_va");
    expect(claves(conArroz({ texto_una: "un arroz" }))).toContain("campo_que_no_va");
    expect(claves(conArroz({ unidad: "taza" }))).toContain("unidad_no_valida");
    expect(claves(conArroz({ clave: "Arroz Blanco" }))).toContain("clave_no_valida");
    expect(claves(conArroz({ clave: "pasta" }))).toContain("clave_repetida");
  });
});

describe("X3 · los momentos, un enum cerrado", () => {
  it("un momento fuera de la carga, del día D y de después de meta se rechaza", () => {
    const b = delJson();
    b.plantillas.almuerzo_d3 = [["arroz"]];
    expect(claves(validarBiblioteca(b))).toContain("momento_desconocido");
  });

  it("los siete de la carga y del día D son obligatorios", () => {
    const b = delJson();
    delete b.plantillas.cena;
    const r = validarBiblioteca(b);
    expect(r.ok ? [] : r.motivos).toContainEqual(expect.objectContaining({ donde: "plantillas.cena", clave: "falta_momento" }));
  });

  it("R13 · después de meta: hidratos y bebida, sí; proteína, no", () => {
    const b = delJson();
    b.plantillas.despues_de_meta = [["zumo", "platano"], ["batido_cacao"]];
    const r = validarBiblioteca(b);
    expect(r.ok && r.biblioteca.plantillas.despues_de_meta).toEqual([["zumo", "platano"], ["batido_cacao"]]);

    const p = delJson();
    p.alimentos.push({ clave: "batido_proteinas", hidratos_100: 6, unidad: "ml", fija: 300, paso: 100, tope: 500, texto: "{x} ml de batido de proteínas", segun_etiqueta: true });
    p.plantillas.despues_de_meta = [["batido_proteinas"]];
    expect(claves(validarBiblioteca(p))).toContain("otro_nutriente");
  });

  it("ideas: alimentos que existen, sin repetir, ni la idea ni el alimento", () => {
    const b = delJson();
    b.plantillas.comida = [["pasta", "lentejas"], ["pasta", "pasta"], ["arroz"], ["arroz"]];
    expect(claves(validarBiblioteca(b))).toEqual(expect.arrayContaining(["alimento_desconocido", "alimento_repetido", "idea_repetida"]));
  });
});

describe("topes de tamaño", () => {
  it("ideas por momento y alimentos por idea", () => {
    const b = delJson();
    b.plantillas.cena = Array.from({ length: TOPES.ideas_por_momento + 1 }, (_, i) => [RACIONES.alimentos[i]!.clave]);
    b.plantillas.comida = [RACIONES.alimentos.slice(0, TOPES.alimentos_por_idea + 1).map((a) => a.clave)];
    expect(claves(validarBiblioteca(b))).toEqual(expect.arrayContaining(["ideas_no_validas", "idea_no_valida"]));
  });

  it("número de alimentos y bytes (el CHECK de la migración 54)", () => {
    const b = delJson();
    b.alimentos = Array.from({ length: TOPES.alimentos + 1 }, (_, i) => ({ ...b.alimentos[0], clave: `a${i}` }));
    expect(claves(validarBiblioteca(b))).toContain("demasiados_alimentos");
    expect(claves(conArroz({ texto: `{x} g de ${"arroz ".repeat(6000)}` }))).toContain("demasiado_grande");
  });

  it("lo que no es una biblioteca", () => {
    expect(claves(validarBiblioteca(null))).toEqual(["no_es_biblioteca"]);
    expect(claves(validarBiblioteca({}))).toEqual(expect.arrayContaining(["sin_alimentos", "sin_plantillas"]));
  });
});
