// @vitest-environment node
/**
 * Los alimentos de referencia (A1, PLAN-INTEGRACION-PABLO §2.1-§2.2):
 *   1. el filtro sobre las tablas OFICIALES de USDA: categorías de hidratos,
 *      hidratos disponibles (1005 − 1079) ≥ 5 g, fibra medida;
 *   2. nuestro glosario inglés → español;
 *   3. el fichero versionado: válido, sin columnas de otros nutrientes, sin
 *      BEDCA ni Open Food Facts, y con las 16 raciones de raciones-de-hidratos.json.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  CATEGORIAS,
  COLUMNAS_CSV,
  csvDeFilas,
  filasDesdeCsv,
  filasDesdeUsda,
  leerCsv,
  MOTIVOS,
  registrosDeCsv,
  traduccionesDesdeCsv,
  traducirNombre,
  traducirRacion,
} from "./alimentos-desde-csv";

const CSV_REPO = path.resolve(__dirname, "../../../docs/specs/nutricion/datos/usda-hidratos-2026-12.csv");
const TRADUCCIONES_REPO = path.resolve(__dirname, "../../../docs/specs/nutricion/datos/traducciones-usda-es.csv");
const RACIONES = JSON.parse(readFileSync(path.resolve(__dirname, "../raciones-de-hidratos.json"), "utf8")) as {
  alimentos: Array<{ clave: string; hidratos_100: number; usda: { fdc_id: number; conjunto: string; nombre_en: string } }>;
};

// Tablas con la forma de los zips oficiales de USDA (todo entre comillas), solo con lo que se lee.
const FOOD = (...f: Array<[string, string, string, string]>) =>
  `"fdc_id","data_type","description","food_category_id","publication_date"\n${f.map(([id, tipo, d, c]) => `"${id}","${tipo}","${d.replace(/"/g, '""')}","${c}","2019-04-01"`).join("\n")}\n`;
const NUTRIENTES = (...n: Array<[string, string, string]>) =>
  `"id","fdc_id","nutrient_id","amount","data_points"\n${n.map(([id, nu, a], i) => `"${i + 1}","${id}","${nu}","${a}","1"`).join("\n")}\n`;
const RACIONES_CSV = (...r: Array<[string, string, string, string, string]>) =>
  `"id","fdc_id","seq_num","amount","measure_unit_id","portion_description","modifier","gram_weight"\n${r.map(([id, seq, a, u, g], i) => `"${i + 1}","${id}","${seq}","${a}","${u}","","","${g}"`).join("\n")}\n`;
const UNIDADES = `"id","name"\n"1000","cup"\n"1009","fl oz"\n"1038","oz"\n"9999","undetermined"\n`;
const sr = (food: string, foodNutrient: string, foodPortion = RACIONES_CSV()) => ({
  conjunto: "SR Legacy 2018-04" as const,
  food,
  foodNutrient,
  foodPortion,
  measureUnit: UNIDADES,
});

describe("1 · el subconjunto sobre las tablas oficiales de USDA", () => {
  it("hidratos disponibles = por diferencia − fibra; cada descarte, con su motivo", () => {
    const r = filasDesdeUsda(
      sr(
        FOOD(
          ["1", "sr_legacy_food", "Rice, white, raw", "20"],
          ["2", "sr_legacy_food", "Beef, raw", "13"],
          ["3", "sr_legacy_food", "Cucumber, raw", "11"],
          ["4", "sr_legacy_food", "Flour, fibre not measured", "20"],
          ["5", "sr_legacy_food", "Sweet thing without carbs", "19"],
          ["6", "foundation_food", "De otro conjunto", "20"],
          ["7", "sr_legacy_food", "Beer, alcoholic", "28"],
        ),
        NUTRIENTES(
          ["1", "1005", "79.95"],
          ["1", "1079", "1.3"],
          ["1", "1003", "6.6"],
          ["2", "1005", "0"],
          ["3", "1005", "3.63"],
          ["3", "1079", "0.5"],
          ["4", "1005", "70"],
          ["6", "1005", "50"],
          ["6", "1079", "1"],
          ["7", "1005", "3.6"],
          ["7", "1079", "0"],
        ),
      ),
      "2026-12-03",
    );
    expect(r.vistos).toBe(6); // el que es de otro conjunto ni se mira
    expect(r.filas.map((f) => [f.fdc_id, f.hidratos_100])).toEqual([[1, 78.65]]);
    expect(r.descartadas.map((d) => d.motivo).sort()).toEqual(
      [MOTIVOS.categoria, MOTIVOS.pocos_hidratos, MOTIVOS.sin_fibra, MOTIVOS.sin_hidratos, MOTIVOS.categoria].sort(),
    );
  });

  it("guarda solo nuestras columnas y nuestro nombre en español", () => {
    const [f] = filasDesdeUsda(sr(FOOD(["1", "sr_legacy_food", "Rice, white, raw", "20"]), NUTRIENTES(["1", "1005", "80"], ["1", "1079", "1"])), "2026-12-03").filas;
    expect(f!.nombre_es).toBe("Arroz, blanco, crudo");
    expect(f!.nombre_en).toBe("Rice, white, raw");
    expect(JSON.stringify(f)).not.toMatch(/kcal|proteina|grasa|sodio/i);
    expect(Object.keys(f!).sort()).toEqual([...COLUMNAS_CSV].sort());
  });

  it("la tabla de traducciones manda sobre el glosario; sin ella, el glosario", () => {
    const tablas = sr(FOOD(["1", "sr_legacy_food", "Rice, white, raw", "20"]), NUTRIENTES(["1", "1005", "80"], ["1", "1079", "1"]));
    const [con] = filasDesdeUsda(tablas, "2026-12-03", new Set(), new Map([[1, "Arroz blanco crudo (grano)"]])).filas;
    const [sin] = filasDesdeUsda(tablas, "2026-12-03").filas;
    expect(con!.nombre_es).toBe("Arroz blanco crudo (grano)");
    expect(con!.hidratos_100).toBe(sin!.hidratos_100); // las cifras no cambian
    expect(sin!.nombre_es).toBe("Arroz, blanco, crudo");
  });

  it("lee la tabla de traducciones (; de separador, USDA-id, comillas) e ignora lo que no es USDA", () => {
    const m = traduccionesDesdeCsv('food_id;nombre_es\r\nUSDA-1;Ajo, crudo\r\nUSDA-2;"Pizza 14"" grande"\r\nBEDCA-3;Leche\r\nUSDA-4;\r\n');
    expect([...m]).toEqual([
      [1, "Ajo, crudo"],
      [2, 'Pizza 14" grande'],
    ]);
  });

  it("fibra alta (≥ 3 g), unidad por la ración (fl oz = ml), primera ración y conjunto", () => {
    const r = filasDesdeUsda(
      sr(
        FOOD(["1", "sr_legacy_food", "Bread", "18"], ["2", "sr_legacy_food", "Bran", "8"], ["3", "sr_legacy_food", "Cola", "14"]),
        NUTRIENTES(["1", "1005", "52.9"], ["1", "1079", "2.9"], ["2", "1005", "60"], ["2", "1079", "3"], ["3", "1005", "10.4"], ["3", "1079", "0"]),
        RACIONES_CSV(["1", "2", "1", "1038", "28.35"], ["1", "1", "1", "1000", "100"], ["3", "1", "8", "1009", "248"], ["2", "1", "1", "9999", "30"]),
      ),
      "2026-12-03",
    ).filas;
    expect(r.map((f) => f.fibra_alta)).toEqual([false, true, false]);
    expect(r[0]).toMatchObject({ unidad: "g", porcion_g: 100, descripcion_porcion: "1 taza", conjunto: "SR Legacy 2018-04" });
    expect(r[2]).toMatchObject({ unidad: "ml", porcion_g: 248 });
    expect(r[1]!.descripcion_porcion).toBe("1");
  });

  it("Foundation: solo foundation_food, no sus muestras", () => {
    const f = filasDesdeUsda(
      {
        ...sr(
          FOOD(["1", "foundation_food", "Bananas, raw", "9"], ["2", "sample_food", "Bananas, raw", "9"]),
          NUTRIENTES(["1", "1005", "23"], ["1", "1079", "1.7"], ["2", "1005", "23"], ["2", "1079", "1.7"]),
        ),
        conjunto: "Foundation 2026-04-30",
      },
      "2026-12-03",
    ).filas;
    expect(f.map((x) => [x.fdc_id, x.hidratos_100, x.conjunto])).toEqual([[1, 21.3, "Foundation 2026-04-30"]]);
  });

  it("los imprescindibles entran sin fibra medida o por debajo de 5 g (la leche), pero no de otra categoría", () => {
    const t = sr(FOOD(["322559", "sr_legacy_food", "Milk, nonfat, fluid", "1"], ["9", "sr_legacy_food", "Beef", "13"]), NUTRIENTES(["322559", "1005", "4.89"], ["9", "1005", "6"]));
    expect(filasDesdeUsda(t, "2026-12-03").filas).toHaveLength(0);
    const r = filasDesdeUsda(t, "2026-12-03", new Set([322559, 9]));
    expect(r.filas.map((f) => [f.fdc_id, f.hidratos_100, f.fibra_alta])).toEqual([[322559, 4.89, false]]);
  });

  it("el CSV de salida se lee igual (comas, comillas y saltos dentro de comillas)", () => {
    const filas = filasDesdeUsda(sr(FOOD(["1", "sr_legacy_food", 'Cookies, "Marie", biscuit', "18"]), NUTRIENTES(["1", "1005", "70"], ["1", "1079", "1"])), "2026-12-03").filas;
    const vuelta = filasDesdeCsv(csvDeFilas(filas));
    expect(vuelta.errores).toEqual([]);
    expect(vuelta.filas).toEqual(filas);
    expect(leerCsv('a,"b\nc",d\n1,2,3\n')).toEqual([
      ["a", "b\nc", "d"],
      ["1", "2", "3"],
    ]);
  });

  it("filasDesdeCsv rechaza lo que la base rechazaría", () => {
    const buena = csvDeFilas(filasDesdeUsda(sr(FOOD(["1", "sr_legacy_food", "Rice", "20"]), NUTRIENTES(["1", "1005", "80"], ["1", "1079", "1"])), "2026-12-03").filas).trim().split("\n");
    const mala = (k: string, v: string) => {
      const [cab, f] = buena as [string, string];
      const i = cab.split(",").indexOf(k);
      const celdas = f.split(",");
      celdas[i] = v;
      return `${cab}\n${celdas.join(",")}\n`;
    };
    expect(filasDesdeCsv(mala("conjunto", "BEDCA")).errores).toHaveLength(1);
    expect(filasDesdeCsv(mala("categoria", "carne")).errores).toHaveLength(1);
    expect(filasDesdeCsv(mala("hidratos_100", "120")).errores).toHaveLength(1);
    expect(filasDesdeCsv(mala("unidad", "kg")).errores).toHaveLength(1);
    expect(filasDesdeCsv(mala("fibra_alta", "si")).errores).toHaveLength(1);
    expect(filasDesdeCsv(`${buena.join("\n")}\n${buena[1]}\n`).errores.join()).toMatch(/repetido/);
  });
});

describe("2 · el glosario es nuestro", () => {
  it.each([
    ["Rice, white, long-grain, regular, raw, unenriched", "Arroz, blanco, de grano largo, normal, crudo, sin enriquecer"],
    ["Pasta, dry, unenriched", "Pasta, seca, sin enriquecer"],
    ["Potatoes, boiled, cooked without skin, flesh, without salt", "Patatas, hervidas, cocidas sin piel, pulpa, sin sal"],
    ["Bread, white, commercially prepared, toasted", "Pan, blanco, comercialmente preparado, tostado"],
    ["Orange juice, chilled, includes from concentrate", "Zumo de naranja, refrigerado, incluye de concentrado"],
    ["Honey", "Miel"],
  ])("%s", (en, es) => {
    expect(traducirNombre(en)).toBe(es);
  });

  it("concuerda género y número con el primer nombre y deja las marcas como vienen", () => {
    expect(traducirNombre("Carrots, mature, raw")).toBe("Zanahorias, maduras, crudas");
    expect(traducirNombre("Milk, nonfat, fluid")).toMatch(/^Leche, desnatada/);
    expect(traducirNombre("Cereals, QUAKER, dry")).toBe("Cereales, QUAKER, secos");
  });

  it("quita los sinónimos entre paréntesis y la ración se traduce por palabras", () => {
    expect(traducirNombre("Chickpeas (garbanzo beans, bengal gram), mature seeds, cooked")).toBe("Garbanzos, semillas maduras, cocidos");
    expect(traducirRacion("1 cup, chopped")).toBe("1 taza, troceado");
  });
});

describe("3 · el fichero versionado", () => {
  // En un checkout de Windows con core.autocrlf el fichero llega con CRLF: se
  // compara el contenido, no el fin de línea que pone git.
  const texto = readFileSync(CSV_REPO, "utf8").replace(/\r\n/g, "\n");
  const { filas, errores } = filasDesdeCsv(texto);

  it("es válido, del tamaño del plan (~2.600) y con las columnas exactas", () => {
    expect(errores).toEqual([]);
    expect(filas.length).toBeGreaterThan(2500);
    expect(filas.length).toBeLessThan(2700);
    expect(Object.keys(registrosDeCsv(texto)[0]!)).toEqual([...COLUMNAS_CSV]);
    expect(texto).toBe(csvDeFilas(filas)); // generado por el importador, no a mano
  });

  it("solo USDA, solo categorías de hidratos, hidratos disponibles y sin kcal, proteína, grasa o sodio", () => {
    expect(new Set(filas.map((f) => f.conjunto))).toEqual(new Set(["SR Legacy 2018-04", "Foundation 2026-04-30"]));
    expect(new Set(filas.map((f) => f.categoria))).toEqual(new Set(CATEGORIAS));
    expect(filas.every((f) => f.hidratos_100 >= 4.89 && f.hidratos_100 <= 100)).toBe(true);
    expect(filas.filter((f) => f.hidratos_100 < 5).map((f) => f.fdc_id)).toEqual([322559]); // la leche, a propósito
    expect(texto.split("\n")[0]).not.toMatch(/kcal|prote|grasa|sodio|fibra_g|bedca|off/i);
    expect(texto).not.toMatch(/BEDCA|OpenFoodFacts|openfoodfacts|Pablo/i);
  });

  it("el fichero versionado lleva los nombres de la tabla de traducciones (y solo cambian ellos)", () => {
    const trad = traduccionesDesdeCsv(readFileSync(TRADUCCIONES_REPO, "utf8"));
    const conTabla = filas.filter((f) => trad.has(f.fdc_id));
    expect(conTabla.length).toBeGreaterThan(2600);
    for (const f of conTabla) expect(f.nombre_es, String(f.fdc_id)).toBe(trad.get(f.fdc_id));
    expect(filas.length - conTabla.length).toBeLessThan(60); // el resto sigue en el glosario
  });

  it("los nombres caben en la tabla", () => {
    for (const f of filas) {
      expect(f.nombre_es.length, String(f.fdc_id)).toBeLessThanOrEqual(300);
      expect(f.nombre_en.length, String(f.fdc_id)).toBeLessThanOrEqual(300);
      expect((f.descripcion_porcion ?? "").length, String(f.fdc_id)).toBeLessThanOrEqual(200);
    }
  });

  it("los 16 fdc_id de raciones-de-hidratos.json están y sus hidratos_100 coinciden", () => {
    expect(RACIONES.alimentos).toHaveLength(16);
    const por = new Map(filas.map((f) => [f.fdc_id, f]));
    for (const a of RACIONES.alimentos) {
      const f = por.get(a.usda.fdc_id);
      expect(f, `${a.clave} ${a.usda.fdc_id} falta`).toBeDefined();
      expect(Math.abs(f!.hidratos_100 - a.hidratos_100), `${a.clave}: ${f!.hidratos_100} vs ${a.hidratos_100}`).toBeLessThanOrEqual(0.06); // el JSON redondea a un decimal
      expect(f!.nombre_en, a.clave).toBe(a.usda.nombre_en);
      expect(f!.conjunto.startsWith(a.usda.conjunto), a.clave).toBe(true); // el JSON dice «SR Legacy» / «Foundation»; la tabla, con la edición
    }
  });
});
