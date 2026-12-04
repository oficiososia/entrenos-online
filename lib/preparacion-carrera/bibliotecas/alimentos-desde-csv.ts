/**
 * LOS ALIMENTOS DE REFERENCIA, la parte pura (PLAN-INTEGRACION-PABLO §2.1, A1):
 * pasa las tablas OFICIALES de USDA FoodData Central (descargas de
 * fdc.nal.usda.gov/download-datasets: SR Legacy 2018-04 y Foundation Foods
 * 2026-04-30; dominio público, CC0 1.0) al fichero versionado
 * `docs/specs/nutricion/datos/usda-hidratos-2026-12.csv`, y lee ese fichero
 * para la tabla `alimentos_de_referencia` (migración 53). Lo llama
 * `scripts/catalogo/alimentos-usda.ts` (en seco por defecto, `--apply`).
 *
 * LAS CIFRAS salen SOLO de los ficheros oficiales (nunca las de la compilación
 * de Pablo). Los NOMBRES en español: si hay una tabla de traducciones (la de
 * Pablo, cotitular del proyecto: trabajo del propio equipo, sin licencia aparte;
 * `docs/specs/nutricion/datos/traducciones-usda-es.csv`, por `fdc_id`) manda
 * esa; si no, el glosario de este fichero (`traducirNombre`). Lo que el
 * glosario no conoce (marcas, rarezas) se queda como lo escribe USDA; el
 * entrenador busca también por el inglés.
 *
 * QUÉ SE QUEDA (la cuenta de §2.2): alimentos del conjunto (`sr_legacy_food` o
 * `foundation_food`) de una categoría de fuente de hidratos (cereal, panadería,
 * fruta, dulces, lácteo, bebida, legumbre, verdura, snack: tabla
 * `CATEGORIA_DE_USDA`), con `hidratos disponibles ≥ 5 g/100 g` y fibra medida.
 * `hidratos_100` = carbohidrato por diferencia (1005) − fibra total (1079): los
 * hidratos DISPONIBLES, sin fibra, como el etiquetado de la UE. Sin fibra
 * medida no se sabe y se descarta, salvo los `fdc_id` que ya usan las raciones
 * de ejemplo (la leche). No se guarda kcal, proteína, grasa ni sodio; nunca
 * BEDCA ni Open Food Facts.
 *
 * `fibra_alta`: solo una marca para la línea de «poca fibra» (≥ 3 g de fibra
 * por 100 g: «fuente de fibra» del Reglamento (CE) 1924/2006). Los gramos de
 * fibra no se guardan ni se enseñan. `unidad`: `ml` si USDA mide la primera
 * ración en volumen líquido (onzas líquidas, ml, litros...); `g` en lo demás
 * (1 ml ≈ 1 g, como en raciones-de-hidratos.json).
 *
 * Puro: sin red, sin base, sin reloj, sin ficheros.
 */

/* ── Tipos ─────────────────────────────────────────────────────────────── */

export const CONJUNTOS = ["SR Legacy 2018-04", "Foundation 2026-04-30"] as const;
export type ConjuntoUsda = (typeof CONJUNTOS)[number];

export const CATEGORIAS = [
  "cereal",
  "panaderia",
  "fruta",
  "dulces",
  "lacteo",
  "bebida",
  "legumbre",
  "verdura",
  "snack",
] as const;
export type CategoriaDeAlimento = (typeof CATEGORIAS)[number];

/** Una fila de `alimentos_de_referencia`, con las columnas de §2.1 y ninguna más. */
export interface FilaDeAlimento {
  fdc_id: number;
  conjunto: ConjuntoUsda;
  nombre_es: string;
  nombre_en: string;
  categoria: CategoriaDeAlimento;
  hidratos_100: number;
  fibra_alta: boolean;
  unidad: "g" | "ml";
  porcion_g: number | null;
  descripcion_porcion: string | null;
  consultado: string;
}

export const COLUMNAS_CSV = [
  "fdc_id",
  "conjunto",
  "nombre_es",
  "nombre_en",
  "categoria",
  "hidratos_100",
  "fibra_alta",
  "unidad",
  "porcion_g",
  "descripcion_porcion",
  "consultado",
] as const satisfies readonly (keyof FilaDeAlimento)[];

/** USDA publica la fibra «alta» a partir de 3 g/100 g (fuente de fibra, Reglamento CE 1924/2006). */
export const FIBRA_ALTA_G_100 = 3;
/** Por debajo no es una fuente de hidratos. */
export const HIDRATOS_MINIMOS_100 = 5;

/* ── CSV ───────────────────────────────────────────────────────────────── */

/** Lee un CSV (comillas dobles, `""` dentro, saltos de línea dentro de comillas). Devuelve filas de celdas. */
export function leerCsv(texto: string): string[][] {
  const filas: string[][] = [];
  let fila: string[] = [];
  let celda = "";
  let entre = false;
  const t = texto.charCodeAt(0) === 0xfeff ? texto.slice(1) : texto;
  for (let i = 0; i < t.length; i++) {
    const c = t[i]!;
    if (entre) {
      if (c === '"') {
        if (t[i + 1] === '"') {
          celda += '"';
          i++;
        } else entre = false;
      } else celda += c;
    } else if (c === '"') entre = true;
    else if (c === ",") {
      fila.push(celda);
      celda = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      fila.push(celda);
      celda = "";
      if (fila.length > 1 || fila[0] !== "") filas.push(fila);
      fila = [];
    } else celda += c;
  }
  if (celda !== "" || fila.length > 0) {
    fila.push(celda);
    filas.push(fila);
  }
  return filas;
}

/** Filas con nombre de columna (la primera fila es la cabecera). */
export function registrosDeCsv(texto: string): Record<string, string>[] {
  const [cab, ...resto] = leerCsv(texto);
  if (!cab) return [];
  return resto.map((f) => Object.fromEntries(cab.map((k, i) => [k, f[i] ?? ""])));
}

const celdaCsv = (v: string | number | boolean | null): string => {
  const s = v === null ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** El fichero versionado: cabecera + una fila por alimento, ordenadas por `fdc_id`. */
export function csvDeFilas(filas: readonly FilaDeAlimento[]): string {
  const orden = [...filas].sort((a, b) => a.fdc_id - b.fdc_id);
  const lineas = [COLUMNAS_CSV.join(",")];
  for (const f of orden) lineas.push(COLUMNAS_CSV.map((c) => celdaCsv(f[c])).join(","));
  return `${lineas.join("\n")}\n`;
}

/* ── De las tablas OFICIALES de USDA a la nuestra ──────────────────────── */

export interface Descartada {
  fdc_id: string;
  nombre_en: string;
  motivo: string;
}

export interface ResultadoDeUsda {
  filas: FilaDeAlimento[];
  descartadas: Descartada[];
  /** Cuántos alimentos del conjunto se miraron (los del tipo pedido). */
  vistos: number;
}

export const MOTIVOS = {
  categoria: "categoría que no es fuente de hidratos",
  sin_hidratos: "sin cifra de hidratos (carbohidrato por diferencia)",
  sin_fibra: "sin fibra medida (no se sabe el hidrato disponible)",
  pocos_hidratos: `menos de ${HIDRATOS_MINIMOS_100} g de hidratos disponibles por 100 g`,
} as const;

/** Nuestra tabla de categorías de USDA (`food_category_id`) → fuentes de hidratos. Lo demás no entra. */
export const CATEGORIA_DE_USDA: Readonly<Record<string, CategoriaDeAlimento>> = {
  "1": "lacteo", // Dairy and Egg Products (los quesos y huevos se quedan fuera por el mínimo de 5 g)
  "8": "cereal", // Breakfast Cereals
  "9": "fruta", // Fruits and Fruit Juices
  "11": "verdura", // Vegetables and Vegetable Products
  "14": "bebida", // Beverages (las alcohólicas, 28, no)
  "16": "legumbre", // Legumes and Legume Products
  "18": "panaderia", // Baked Products
  "19": "dulces", // Sweets
  "20": "cereal", // Cereal Grains and Pasta
  "23": "snack", // Snacks
};

/** Los dos conjuntos oficiales (descargas de fdc.nal.usda.gov/download-datasets), con el nombre de su edición. */
export const TIPO_DE_CONJUNTO: Readonly<Record<ConjuntoUsda, string>> = {
  "SR Legacy 2018-04": "sr_legacy_food",
  "Foundation 2026-04-30": "foundation_food",
};

export interface TablasDeUsda {
  conjunto: ConjuntoUsda;
  /** food.csv, food_nutrient.csv, food_portion.csv y measure_unit.csv del zip oficial (texto). */
  food: string;
  foodNutrient: string;
  foodPortion: string;
  measureUnit: string;
}

const NUTRIENTE_HIDRATOS = "1005"; // Carbohydrate, by difference
const NUTRIENTE_FIBRA = "1079"; // Fiber, total dietary

const numero = (s: string | undefined): number | null => {
  if (s === undefined || s.trim() === "") return null;
  const n = Number(s.replace(",", "."));
  return Number.isFinite(n) ? n : null;
};

/** Hidratos por diferencia y fibra por alimento. `food_nutrient.csv` pesa decenas de MB: se lee por líneas, solo los dos nutrientes. */
function hidratosYFibra(texto: string, ids: ReadonlySet<string>): Map<string, { hidratos?: number; fibra?: number }> {
  const salida = new Map<string, { hidratos?: number; fibra?: number }>();
  const sinComillas = (x: string) => x.replace(/^"|"$/g, "");
  let desde = 0;
  while (desde < texto.length) {
    let fin = texto.indexOf("\n", desde);
    if (fin === -1) fin = texto.length;
    // «id»,«fdc_id»,«nutrient_id»,«amount»,…: los cuatro primeros son siempre numéricos (sin comas dentro).
    const c = texto.slice(desde, fin).split(",", 4);
    desde = fin + 1;
    if (c.length < 4) continue;
    const nutriente = sinComillas(c[2]!);
    if (nutriente !== NUTRIENTE_HIDRATOS && nutriente !== NUTRIENTE_FIBRA) continue;
    const fdc = sinComillas(c[1]!);
    if (!ids.has(fdc)) continue;
    const n = numero(sinComillas(c[3]!.trim()));
    if (n === null) continue;
    const e = salida.get(fdc) ?? {};
    if (nutriente === NUTRIENTE_HIDRATOS) e.hidratos = n;
    else e.fibra = n;
    salida.set(fdc, e);
  }
  return salida;
}

const UNIDADES_LIQUIDAS = new Set(["fl oz", "milliliter", "liter", "pint", "quart", "gallon"]);

/** La primera ración de USDA (la de menor `seq_num`) con su peso y si se mide en volumen líquido. */
function primerasRaciones(portion: string, unidades: ReadonlyMap<string, string>, ids: ReadonlySet<string>) {
  const mejor = new Map<string, { orden: number; g: number; texto: string; liquida: boolean }>();
  for (const r of registrosDeCsv(portion)) {
    const fdc = r.fdc_id ?? "";
    const g = numero(r.gram_weight);
    if (!ids.has(fdc) || g === null || g <= 0) continue;
    const orden = numero(r.seq_num) ?? 9999;
    if ((mejor.get(fdc)?.orden ?? Infinity) <= orden) continue;
    const cantidad = numero(r.amount);
    const unidad = unidades.get(r.measure_unit_id ?? "") ?? "";
    const texto = [
      cantidad === null ? "" : String(cantidad),
      unidad === "undetermined" ? "" : unidad,
      (r.portion_description ?? "").trim(),
      (r.modifier ?? "").trim(),
    ]
      .filter((x) => x !== "")
      .join(" ");
    mejor.set(fdc, { orden, g, texto, liquida: UNIDADES_LIQUIDAS.has(unidad) });
  }
  return mejor;
}

/**
 * El subconjunto de §2.2 sobre las tablas OFICIALES de USDA FoodData Central
 * (SR Legacy 2018-04 o Foundation 2026-04-30; dominio público). Hidratos
 * DISPONIBLES = carbohidrato por diferencia (1005) − fibra total (1079); sin
 * fibra medida no se sabe y se descarta. `imprescindibles` son los `fdc_id` de
 * `raciones-de-hidratos.json`: entran siempre que sean de una categoría de
 * hidratos, aunque no lleguen a 5 g o no tengan fibra medida (la leche,
 * 4,89 g: sin fibra en USDA porque no la tiene).
 */
export function filasDesdeUsda(
  t: TablasDeUsda,
  consultado: string,
  imprescindibles: ReadonlySet<number> = new Set(),
  traducciones: ReadonlyMap<number, string> = new Map(),
): ResultadoDeUsda {
  const tipo = TIPO_DE_CONJUNTO[t.conjunto];
  const alimentos = registrosDeCsv(t.food).filter((r) => r.data_type === tipo);
  const ids = new Set(alimentos.map((r) => r.fdc_id!));
  const nutrientes = hidratosYFibra(t.foodNutrient, ids);
  const unidades = new Map(registrosDeCsv(t.measureUnit).map((r) => [r.id!, r.name!]));
  const raciones = primerasRaciones(t.foodPortion, unidades, ids);
  const filas: FilaDeAlimento[] = [];
  const descartadas: Descartada[] = [];
  for (const a of alimentos) {
    const fdc = Number(a.fdc_id);
    const nombre_en = (a.description ?? "").trim();
    const forzada = imprescindibles.has(fdc);
    const descartar = (motivo: string) => descartadas.push({ fdc_id: a.fdc_id!, nombre_en, motivo });
    const categoria = CATEGORIA_DE_USDA[a.food_category_id ?? ""];
    if (!categoria) {
      descartar(MOTIVOS.categoria);
      continue;
    }
    const n = nutrientes.get(a.fdc_id!);
    if (n?.hidratos === undefined) {
      descartar(MOTIVOS.sin_hidratos);
      continue;
    }
    if (n.fibra === undefined && !forzada) {
      descartar(MOTIVOS.sin_fibra);
      continue;
    }
    const fibra = n.fibra ?? 0;
    const disponibles = Math.round((n.hidratos - fibra) * 100) / 100;
    if (disponibles < HIDRATOS_MINIMOS_100 && !forzada) {
      descartar(MOTIVOS.pocos_hidratos);
      continue;
    }
    if (disponibles > 100) continue;
    const r = raciones.get(a.fdc_id!);
    filas.push({
      fdc_id: fdc,
      conjunto: t.conjunto,
      nombre_es: traducciones.get(fdc) ?? traducirNombre(nombre_en),
      nombre_en,
      categoria,
      hidratos_100: disponibles,
      fibra_alta: fibra >= FIBRA_ALTA_G_100,
      unidad: r?.liquida ? "ml" : "g",
      porcion_g: r ? Math.min(r.g, 2000) : null,
      descripcion_porcion: r && r.texto !== "" ? traducirRacion(r.texto).slice(0, 200) : null,
      consultado,
    });
  }
  return { filas, descartadas, vistos: alimentos.length };
}

/**
 * La tabla de traducciones (`food_id;nombre_es`, separador `;`, `food_id` =
 * `USDA-<fdc_id>`) como mapa `fdc_id → nombre`. Ignora lo que no es USDA, los
 * nombres vacíos y recorta a 300 (el tope de la tabla).
 */
export function traduccionesDesdeCsv(texto: string): Map<number, string> {
  const mapa = new Map<number, string>();
  const t = texto.charCodeAt(0) === 0xfeff ? texto.slice(1) : texto;
  for (const linea of t.split(/\r?\n/).slice(1)) {
    const i = linea.indexOf(";");
    if (i < 0) continue;
    const m = /^USDA-(\d+)$/.exec(linea.slice(0, i).trim());
    if (!m) continue;
    let nombre = linea.slice(i + 1).trim();
    if (nombre.startsWith('"') && nombre.endsWith('"') && nombre.length >= 2) nombre = nombre.slice(1, -1).replace(/""/g, '"');
    nombre = nombre.replace(/\s+/g, " ").trim();
    if (nombre !== "") mapa.set(Number(m[1]), nombre.slice(0, 300));
  }
  return mapa;
}

/** Las filas del fichero versionado, validadas (los errores no se importan a medias). */
export function filasDesdeCsv(texto: string): { filas: FilaDeAlimento[]; errores: string[] } {
  const filas: FilaDeAlimento[] = [];
  const errores: string[] = [];
  const vistos = new Set<number>();
  registrosDeCsv(texto).forEach((r, i) => {
    const n = i + 2;
    const fdc = Number(r.fdc_id);
    const hidratos = numero(r.hidratos_100);
    const porcion = numero(r.porcion_g);
    const falla = (m: string) => errores.push(`fila ${n} (fdc_id ${r.fdc_id}): ${m}`);
    if (!Number.isInteger(fdc) || fdc <= 0) return falla("fdc_id no es un entero positivo");
    if (vistos.has(fdc)) return falla("fdc_id repetido");
    vistos.add(fdc);
    if (!(CONJUNTOS as readonly string[]).includes(r.conjunto ?? "")) return falla(`conjunto «${r.conjunto}» desconocido`);
    if (!(CATEGORIAS as readonly string[]).includes(r.categoria ?? "")) return falla(`categoría «${r.categoria}» desconocida`);
    if (hidratos === null || hidratos < 0 || hidratos > 100) return falla("hidratos_100 fuera de 0-100");
    if (r.fibra_alta !== "true" && r.fibra_alta !== "false") return falla("fibra_alta debe ser true o false");
    if (r.unidad !== "g" && r.unidad !== "ml") return falla("unidad debe ser g o ml");
    if (porcion !== null && !(porcion > 0 && porcion <= 2000)) return falla("porcion_g fuera de rango");
    if ((r.nombre_es ?? "").trim() === "" || (r.nombre_en ?? "").trim() === "") return falla("falta el nombre");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.consultado ?? "")) return falla("consultado no es una fecha ISO");
    filas.push({
      fdc_id: fdc,
      conjunto: r.conjunto as ConjuntoUsda,
      nombre_es: r.nombre_es!,
      nombre_en: r.nombre_en!,
      categoria: r.categoria as CategoriaDeAlimento,
      hidratos_100: hidratos,
      fibra_alta: r.fibra_alta === "true",
      unidad: r.unidad,
      porcion_g: porcion,
      descripcion_porcion: (r.descripcion_porcion ?? "") === "" ? null : r.descripcion_porcion!,
      consultado: r.consultado!,
    });
  });
  return { filas, errores };
}

/* ── Nuestro glosario inglés → español ─────────────────────────────────── */
// Formato: `en=es` y, tras `|`, banderas: a = adjetivo (concuerda en género y
// número con el nombre principal), h = nombre principal (pasa al principio),
// m = nombre que modifica a otro («apple juice» → «zumo de manzana»).
// Sin banderas: palabra invariable (partícula, número, marca).
const GLOSARIO_TEXTO = `
rice=arroz|hm;pasta=pasta|h;potato=patata|hm;potatoes=patatas|hm;bread=pan|h;flour=harina|h;cereal=cereal|h;cereals=cereales|h
milk=leche|hm;juice=zumo|h;yogurt=yogur|h;yogurts=yogures|h;cheese=queso|hm;cream=nata|hm;butter=mantequilla|hm;oil=aceite|hm
sugar=azúcar|hm;honey=miel|hm;syrup=almíbar|h;syrups=siropes|h;jam=mermelada|h;jams=mermeladas|h;jelly=gelatina de fruta|h;jellies=gelatinas de fruta|h
cake=bizcocho|h;cakes=bizcochos|h;pie=tarta|h;pies=tartas|h;cookie=galleta|h;cookies=galletas|h;cracker=galleta salada|h;crackers=galletas saladas|h
candy=caramelo|h;candies=caramelos|h;chocolate=chocolate|hm;chips=chips|h;chip=chips|m;snack=aperitivo|hm;snacks=aperitivos|h
bar=barrita|h;bars=barritas|h;beans=alubias|h;bean=alubia|hm;peas=guisantes|h;lentils=lentejas|h;chickpeas=garbanzos|h;soybeans=soja|h
corn=maíz|hm;wheat=trigo|hm;oat=avena|hm;oats=avena|hm;oatmeal=copos de avena|h;barley=cebada|hm;rye=centeno|hm;quinoa=quinoa|h;millet=mijo|h;sorghum=sorgo|h
bran=salvado|hm;granola=granola|h;muesli=muesli|h;popcorn=palomitas|h;pretzels=pretzels|h;cornmeal=harina de maíz|h;semolina=sémola|h;couscous=cuscús|h;noodles=fideos|h
spaghetti=espaguetis|h;macaroni=macarrones|h;tortilla=tortilla|h;tortillas=tortillas|h;bagels=bagels|h;bagel=bagel|h;rolls=panecillos|h;roll=panecillo|h;buns=bollos|h
muffins=magdalenas|h;muffin=magdalena|h;pancakes=tortitas|h;pancake=tortita|h;waffles=gofres|h;waffle=gofre|h;doughnuts=donuts|h;croissants=cruasanes|h
biscuits=panecillos tipo biscuit|h;biscuit=panecillo tipo biscuit|h;wafers=obleas|h;wafer=oblea|h;pudding=pudin|h;puddings=pudines|h;custard=natillas|h;flan=flan|h;gelatin=gelatina|h
fruit=fruta|hm;fruits=frutas|h;apple=manzana|hm;apples=manzanas|h;banana=plátano|hm;bananas=plátanos|h;orange=naranja|hm;oranges=naranjas|h;pear=pera|hm;pears=peras|h
grape=uva|hm;grapes=uvas|h;peach=melocotón|hm;peaches=melocotones|h;cherry=cereza|hm;cherries=cerezas|h;strawberry=fresa|hm;strawberries=fresas|h
raspberry=frambuesa|hm;raspberries=frambuesas|h;blueberry=arándano|hm;blueberries=arándanos|h;cranberry=arándano rojo|hm;cranberries=arándanos rojos|h
pineapple=piña|hm;mango=mango|hm;mangos=mangos|h;papaya=papaya|hm;melon=melón|hm;melons=melones|h;lemon=limón|hm;lime=lima|hm;grapefruit=pomelo|hm
apricot=albaricoque|hm;apricots=albaricoques|h;plum=ciruela|hm;plums=ciruelas|h;prunes=ciruelas pasas|h;raisins=pasas|h;raisin=pasa|hm;figs=higos|h;dates=dátiles|h
coconut=coco|hm;tangerines=mandarinas|h;mandarin=mandarina|hm;kiwifruit=kiwi|h;guava=guayaba|hm;guavas=guayabas|h;pomegranate=granada|hm
blackberries=moras|h;currants=grosellas|h;cantaloupe=melón cantalupo|h;watermelon=sandía|h;berries=frutos del bosque|h;applesauce=compota de manzana|h
carrots=zanahorias|h;carrot=zanahoria|hm;onions=cebollas|h;onion=cebolla|hm;tomato=tomate|hm;tomatoes=tomates|h;squash=calabaza|h;pumpkin=calabaza|hm
beets=remolachas|h;cassava=yuca|h;yam=ñame|h;plantains=plátanos macho|h;plantain=plátano macho|h;peppers=pimientos|h;pepper=pimiento|hm;spinach=espinacas|h
mushrooms=setas|h;cabbage=repollo|h;parsnips=chirivías|h;turnips=nabos|h;leeks=puerros|h;eggplant=berenjena|h;artichokes=alcachofas|h;taro=taro|h;radishes=rábanos|h
peanut=cacahuete|hm;peanuts=cacahuetes|h;almond=almendra|hm;almonds=almendras|h;nuts=frutos secos|h;nut=fruto seco|hm;pecan=nuez pecana|hm;hazelnut=avellana|hm;walnut=nuez|hm
seeds=semillas|h;seed=semilla|hm;sesame=sésamo|hm;pistachio=pistacho|hm;soy=soja|hm;soymilk=bebida de soja|h;tofu=tofu|h
vanilla=vainilla|hm;cinnamon=canela|hm;caramel=caramelo|hm;fudge=fudge|hm;marshmallow=nube|hm;marshmallows=nubes|h;toffee=toffee|h;mint=menta|hm
coffee=café|hm;tea=té|hm;cocoa=cacao|hm;beverage=bebida|h;beverages=bebidas|h;drink=bebida|h;water=agua|hm;lemonade=limonada|h;soda=refresco|h;cola=cola|h
smoothie=batido|h;smoothies=batidos|h;shake=batido|h;punch=ponche|h;nectar=néctar|hm;tonic=tónica|h;beer=cerveza|h;wine=vino|h;eggnog=ponche de huevo|h
sauce=salsa|hm;soup=sopa|hm;salad=ensalada|h;stuffing=relleno|h;filling=relleno|hm;frosting=cobertura|h;frostings=coberturas|h;topping=cobertura|h;toppings=coberturas|h
icing=glaseado|h;glaze=glaseado|h;dough=masa|h;crust=base|h;pastry=masa de hojaldre|h;pastries=pasteles|h;dessert=postre|h;desserts=postres|h;novelties=helados|h
mix=mezcla|h;blend=mezcla|h;blends=mezclas|h;powder=polvo|h;starch=almidón|hm;tapioca=tapioca|h;grits=sémola de maíz|h;hash=picadillo|h;puree=puré|h
flakes=copos|h;kernels=granos|h;kernel=grano|h;germ=germen|hm;groats=granos|h;grain=grano|hm;grains=granos|h;puffs=bolitas|h;crisps=crujientes|h;bites=bocados|h
ice=hielo|hm;sweetener=edulcorante|h;sweeteners=edulcorantes|h;spread=untable|h;margarine=margarina|h;molasses=melaza|h;pickles=pepinillos|h;relish=salsa de pepinillos|h
protein=proteína|hm;food=alimento|h;foods=alimentos|h;product=producto|h;products=productos|h;substitute=sustituto|h;substitutes=sustitutos|h;creamer=sustituto de nata|h
sandwich=sándwich|hm;hamburger=hamburguesa|hm;pizza=pizza|h;burritos=burritos|h;dinner=comida preparada|h;dinners=comidas preparadas|h;entree=plato principal|h
whey=suero de leche|hm;buttermilk=suero de mantequilla|hm;kefir=kéfir|h;sorbet=sorbete|h;sherbet=sorbete|h;sundae=copa de helado|h;cone=cucurucho|h
white=blanco|a;brown=integral|a;whole=entero|a;whole-wheat=de trigo integral|a;whole-grain=integral|a;multigrain=multicereales|a;multi-grain=multicereales|a
raw=crudo|a;cooked=cocido|a;boiled=hervido|a;baked=horneado|a;fried=frito|a;toasted=tostado|a;roasted=asado|a;steamed=al vapor|a;stewed=estofado|a;mashed=en puré|a
dried=seco|a;dry=seco|a;frozen=congelado|a;canned=en conserva|a;fresh=fresco|a;prepared=preparado|a;unprepared=sin preparar|a;uncooked=sin cocer|a;heated=calentado|a
sweet=dulce|a;sweetened=azucarado|a;unsweetened=sin azúcar|a;salted=salado|a;unsalted=sin sal|a;plain=natural|a;flavored=con sabor|a;regular=normal|a
enriched=enriquecido|a;unenriched=sin enriquecer|a;fortified=fortificado|a;bleached=blanqueado|a;unbleached=sin blanquear|a;degermed=desgerminado|a
instant=instantáneo|a;quick=rápido|a;light=ligero|a;lite=ligero|a;low=bajo|a;reduced=reducido|a;nonfat=desnatado|a;lowfat=bajo en grasa|a;low-fat=bajo en grasa|a;fat-free=sin grasa|a
skim=desnatado|a;heavy=espeso|a;thick=espeso|a;thin=fino|a;soft=blando|a;hard=duro|a;crispy=crujiente|a;crunchy=crujiente|a;creamy=cremoso|a;chewy=masticable|a
red=rojo|a;green=verde|a;yellow=amarillo|a;black=negro|a;pink=rosa|a;purple=morado|a;golden=dorado|a;dark=negro|a;wild=silvestre|a;sour=agrio|a
mature=maduro|a;immature=inmaduro|a;ripe=maduro|a;seedless=sin pepitas|a;peeled=pelado|a;sliced=en rodajas|a;chopped=troceado|a;diced=en dados|a;shredded=rallado|a
drained=escurrido|a;sulfured=sulfitado|a;pitted=sin hueso|a;refrigerated=refrigerado|a;microwaved=al microondas|a;pasteurized=pasteurizado|a
long-grain=de grano largo|a;medium-grain=de grano medio|a;short-grain=de grano corto|a;parboiled=vaporizado|a;glutinous=glutinoso|a;self-rising=con levadura|a
gluten-free=sin gluten|a;organic=ecológico|a;natural=natural|a;original=original|a;classic=clásico|a;mini=mini|a;large=grande|a;small=pequeño|a;medium=mediano|a
mixed=mixto|a;assorted=surtido|a;imitation=de imitación|a;artificial=artificial|a;commercial=comercial|a;commercially=comercialmente;homemade=casero|a;home-prepared=casero|a
carbonated=con gas|a;alcoholic=alcohólico|a;decaffeinated=descafeinado|a;diluted=diluido|a;undiluted=sin diluir|a;concentrated=concentrado|a;reconstituted=reconstituido|a
sprouted=germinado|a;toaster-type=para tostadora|a;ready-to-eat=listo para comer|a;ready-to-drink=listo para beber|a;ready-to-heat=listo para calentar|a
ready-to-bake=listo para hornear|a;prepared-from-recipe=preparado según receta|a;home-prepared=casero|a;chocolate-flavored=sabor chocolate|a;chocolate-flavor=sabor chocolate|a
sugared=azucarado|a;frosted=glaseado|a;glazed=glaseado|a;coated=cubierto|a;covered=cubierto|a;filled=relleno|a;stuffed=relleno|a;dehydrated=deshidratado|a;powdered=en polvo|a
puffed=inflado|a;extruded=extrusionado|a;salted=salado|a;seasoned=sazonado|a;pickled=encurtido|a;smoked=ahumado|a;candied=confitado|a;freeze-dried=liofilizado|a;sun-dried=secado al sol|a
with=con;without=sin;and=y;or=o;in=en;for=para;from=de;of=de;added=añadido;no=sin;not=no;made=hecho;includes=incluye;include=incluye;other=otros;all=todo;type=tipo;style=estilo;flavor=sabor;flavors=sabores
salt=sal|m;fat=grasa|m;calcium=calcio|m;vitamin=vitamina|m;vitamins=vitaminas|m;minerals=minerales|m;sodium=sodio|m;acid=ácido|m;fiber=fibra|m;solids=sólidos|m;liquids=líquidos|m;liquid=líquido|m
pack=envase|m;package=paquete|m;french=francés|a;english=inglés|a;greek=griego|a;american=americano|a;chinese=chino|a;mexican=mexicano|a;spanish=español|a;italian=italiano|a;japanese=japonés|a
fruity=afrutado|a;gluten=gluten|m;sodas=refrescos|h;sauces=salsas|h;soups=sopas|h;oils=aceites|h;nutritional=nutricional|a;energy=energía|m;sports=deportivo|a
skin=piel|m;free=libre|a;concentrate=concentrado|a;recipe=receta|m;creams=natas|h;ascorbic=ascórbico|a;home=casero|a;flesh=pulpa|m;egg=huevo|hm;creme=crema|hm;bottled=embotellado|a
calorie=calorías|m;winter=de invierno|a;lima=lima|m;kidney=rojo|a;processing=procesado|a;cowpeas=caupís|h;blackeyes=caupís|h;fluid=líquido|a;breakfast=desayuno|m;cob=mazorca|m
maple=arce|m;vegetable=de verduras|a;coating=cobertura|h;cocktail=cóctel|hm;cut=cortado|a;graham=graham|m;high=alto|a;process=procesado|a;microwave=microondas|m;baby=para bebé|a;root=raíz|hm
pinto=pinto|a;ready=listo|a;squares=cuadrados|a;berry=baya|hm;buckwheat=trigo sarraceno|hm;malt=malta|hm;whiskey=whisky|hm;baking=de hornear|a;leaves=hojas|h;sourdough=de masa madre|a
danish=danés|a;caffeine=cafeína|m;garbanzo=garbanzos|h;table=de mesa|a;chilled=refrigerado|a;cheddar=cheddar|m;reduced-calorie=bajo en calorías|a;low-calorie=bajo en calorías|a;crisp=crujiente|a
cacao=cacao|hm;broadbeans=habas|h;toast=tostada|h;citrus=cítricos|m;smooth=suave|a;coffeecake=bizcocho de café|h;common=común|a;chews=masticables|h;caramels=caramelos|h;saltines=galletas saladas|h
seaweed=alga|h;fava=haba|m;mung=mungo|m;masa=masa de maíz|h;vegetables=verduras|h;medleys=mezclas|h;incomplete=incompleto|a;cornbread=pan de maíz|h;pulp=pulpa|m;poppy=amapola|m;pieces=trozos|h
puff=hojaldre|h;iced=glaseado|a;whipped=montado|a;preserves=conservas de fruta|h;yeast=levadura|hm;seeded=con semillas|a;toaster=tostadora|m;butternut=calabaza violín|h;sticks=palitos|h
chili=chile|hm;oyster=ostra|m;hominy=maíz cocido|h;scalloped=gratinado|a;hydrogenated=hidrogenado|a;evaporated=evaporado|a;refried=refrito|a;crumb=migas|m;matzo=matzá|h;pita=pan de pita|h
pork=cerdo|m;navy=blanco|a;shells=conchas|h;extract=extracto|hm;peel=piel|m;semisweet=semidulce|a;butterscotch=caramelo de mantequilla|hm;potassium=potasio|m;spice=especias|m;fast=rápido|a
standard=estándar|a;lemon-lime=limón y lima|m;fat-free=sin grasa|a;sugar-free=sin azúcar|a;cholesterol-free=sin colesterol|a;lactose-free=sin lactosa|a;reduced-fat=reducido en grasa|a;deep-dish=de masa gruesa|a
unbaked=sin hornear|a;marie-biscuit=galleta María|m;all-types=de todas las variedades|a;shell=cáscara|m;unfortified=sin fortificar|a;presweetened=azucarado|a;higher=con más|a;chocolate-chip=con pepitas de chocolate|a;dutch=holandés|a;layer=de capas|a;golden=dorado|a;sulfate=sulfato|m;iron=hierro|m;thiamin=tiamina|m;riboflavin=riboflavina|m;niacin=niacina|m;folic=fólico|a;oven-heated=calentado al horno|a
`;

export interface EntradaDeGlosario {
  es: string;
  /** a = adjetivo, h = nombre principal, m = modificador («de X»). */
  banderas: string;
}

const GLOSARIO: ReadonlyMap<string, EntradaDeGlosario> = new Map(
  GLOSARIO_TEXTO.split(/[;\n]/)
    .map((p) => p.trim())
    .filter((p) => p !== "")
    .map((p): [string, EntradaDeGlosario] => {
      const [par, banderas = ""] = p.split("|");
      const [en, es] = par!.split("=");
      return [en!.trim(), { es: es!.trim(), banderas }];
    }),
);

/** Palabras que cortan la frase: lo de antes se reordena («nombre + adjetivos»), lo de después sigue en orden. */
const CORTES = new Set(["with", "without", "and", "or", "in", "for", "from", "of", "made", "no", "not"]);

/** Frases enteras que no se dicen palabra a palabra. */
const FRASES: ReadonlyMap<string, string> = new Map([
  ["sweet potato", "boniato"],
  ["sweet potatoes", "boniatos"],
  ["ice cream", "helado"],
  ["ice creams", "helados"],
  ["peanut butter", "crema de cacahuete"],
  ["french fries", "patatas fritas"],
  ["sour cream", "nata agria"],
  ["heavy cream", "nata para montar"],
  ["corn syrup", "sirope de maíz"],
  ["maple syrup", "sirope de arce"],
  ["brown sugar", "azúcar moreno"],
  ["rice cakes", "tortitas de arroz"],
  ["corn flakes", "copos de maíz"],
  ["apple juice", "zumo de manzana"],
  ["orange juice", "zumo de naranja"],
  ["grape juice", "zumo de uva"],
  ["fruit juice", "zumo de fruta"],
  ["cream cheese", "queso crema"],
  ["cottage cheese", "queso fresco"],
  ["hot dog", "perrito caliente"],
  ["pizza crust", "base de pizza"],
  ["baking powder", "levadura química"],
  ["baking soda", "bicarbonato"],
  ["not further specified", "sin especificar"],
]);

/** Género y número del nombre principal ya traducido: acaba en -a/-ión/-dad → femenino; en -s → plural. */
function generoDe(es: string): { femenino: boolean; plural: boolean } {
  const palabra = es.split(" ")[0]!.toLowerCase();
  const plural = palabra.endsWith("s") && palabra !== "cuscús";
  const base = plural ? palabra.replace(/(?<=ión)es$/, "").replace(/s$/, "") : palabra;
  const masculinas = new Set(["mapa", "día", "tomate"]);
  const femeninas = new Set(["leche", "miel", "sal", "nuez"]);
  return { femenino: femeninas.has(base) || (!masculinas.has(base) && /(a|ión|dad|tud)$/.test(base)), plural };
}

function concuerda(es: string, femenino: boolean, plural: boolean): string {
  return es
    .split(" ")
    .map((p, i, todas) => {
      // Solo el primer término del adjetivo concuerda («de grano largo» no).
      if (i > 0 || todas[0] === "de" || todas[0] === "al" || todas[0] === "sin" || todas[0] === "con" || todas[0] === "en") return p;
      let w = p;
      if (femenino && /o$/.test(w)) w = `${w.slice(0, -1)}a`;
      if (plural) w = /[aeiouáéíóú]$/.test(w) ? `${w}s` : /s$/.test(w) ? w : `${w}es`;
      return w;
    })
    .join(" ");
}

const sinPuntuacion = (t: string) => t.replace(/[;:.!]+$/g, "");

const COMPUESTOS = /\b(fat|sugar|gluten|cholesterol|lactose) free\b|\b(low|reduced) fat\b|\bdeep dish\b|\bchocolate chip\b|\bmarie biscuit\b|\ball types\b|\blemon[- ]lime\b/gi;

function traducirSegmento(segmento: string, genero: { femenino: boolean; plural: boolean } | null): { texto: string; principal: string | null } {
  const frase = FRASES.get(segmento.toLowerCase().trim());
  if (frase) return { texto: frase, principal: frase };
  // Se conservan las mayúsculas de lo que el glosario no conoce (marcas).
  const originales = segmento
    .replace(/\([^)]*\)/g, " ")
    .trim()
    .replace(COMPUESTOS, (m) => m.replace(/ /g, "-"))
    .split(/\s+/)
    .map(sinPuntuacion);
  const bajo = (t: string) => t.toLowerCase();
  // Tramo reordenable: lo que va antes del primer corte.
  const corte = originales.findIndex((t) => CORTES.has(bajo(t)));
  const antes = corte === -1 ? originales : originales.slice(0, corte);
  const despues = corte === -1 ? [] : originales.slice(corte);

  const traducido = (t: string): string => {
    const e = GLOSARIO.get(bajo(t));
    if (e) return e.es;
    const trozos = t.split("-");
    // «corn-based»: si todos los trozos se conocen, se dicen sueltos; si no, se deja como viene.
    return trozos.length > 1 && trozos.every((x) => GLOSARIO.has(bajo(x))) ? trozos.map((x) => GLOSARIO.get(bajo(x))!.es).join(" ") : t;
  };
  const banderas = (t: string): string => GLOSARIO.get(bajo(t))?.banderas ?? "";

  // El nombre principal: el último «h» del tramo.
  let idxPrincipal = -1;
  antes.forEach((t, i) => {
    if (banderas(t).includes("h")) idxPrincipal = i;
  });

  let principal: string | null = null;
  const partes: string[] = [];
  let g = genero;
  const adjetivo = (t: string): string | null => {
    const e = GLOSARIO.get(bajo(t));
    return e?.banderas.includes("a") && g ? concuerda(e.es, g.femenino, g.plural) : null;
  };
  if (idxPrincipal >= 0) {
    principal = traducido(antes[idxPrincipal]!);
    g = generoDe(principal);
    partes.push(principal);
    const adjetivos: string[] = [];
    const modificadores: string[] = [];
    const resto: string[] = [];
    antes.forEach((t, i) => {
      if (i === idxPrincipal) return;
      const adj = adjetivo(t);
      if (adj !== null) adjetivos.push(adj);
      else if (banderas(t).includes("m") && i < idxPrincipal) modificadores.push(traducido(t));
      else resto.push(traducido(t));
    });
    partes.push(...adjetivos);
    if (modificadores.length > 0) partes.push(`de ${modificadores.join(" ")}`);
    partes.push(...resto);
  } else {
    for (const t of antes) partes.push(adjetivo(t) ?? traducido(t));
  }
  for (const t of despues) partes.push(adjetivo(t) ?? traducido(t));
  return { texto: partes.filter((p) => p !== "").join(" "), principal };
}

/**
 * El nombre en español de un alimento de USDA («Rice, white, long-grain, raw»
 * → «Arroz, blanco, de grano largo, crudo»). Va por segmentos separados por
 * coma: el primero manda en género y número. Lo que no está en el glosario
 * (marcas, rarezas) se deja como está.
 */
export function traducirNombre(nombreEn: string): string {
  const segmentos = nombreEn.replace(/\([^)]*\)/g, "").split(/,\s*/).map((s) => s.trim()).filter((s) => s !== "");
  let genero: { femenino: boolean; plural: boolean } | null = null;
  const salida = segmentos.map((s, i) => {
    const r = traducirSegmento(s, i === 0 ? null : genero);
    if (i === 0 && r.principal) genero = generoDe(r.principal);
    return r.texto;
  });
  const texto = salida.join(", ").replace(/\s+/g, " ").trim();
  return texto === "" ? nombreEn : texto.charAt(0).toUpperCase() + texto.slice(1);
}

const UNIDADES_DE_RACION: ReadonlyMap<string, string> = new Map([
  ["cup", "taza"],
  ["cups", "tazas"],
  ["oz", "oz"],
  ["fl", "fl"],
  ["tbsp", "cucharada"],
  ["tsp", "cucharadita"],
  ["tablespoon", "cucharada"],
  ["serving", "ración"],
  ["piece", "pieza"],
  ["pieces", "piezas"],
  ["slice", "rebanada"],
  ["slices", "rebanadas"],
  ["package", "paquete"],
  ["packet", "sobre"],
  ["container", "envase"],
  ["bar", "barrita"],
  ["large", "grande"],
  ["small", "pequeño"],
  ["medium", "mediano"],
  ["cookie", "galleta"],
  ["cookies", "galletas"],
  ["cake", "bizcocho"],
  ["roll", "panecillo"],
  ["can", "lata"],
  ["bag", "bolsa"],
  ["bottle", "botella"],
  ["cubes", "cubitos"],
  ["halves", "mitades"],
  ["sections", "gajos"],
  ["peeled", "pelado"],
  ["chopped", "troceado"],
  ["sliced", "en rodajas"],
  ["cooked", "cocido"],
  ["dry", "seco"],
  ["drained", "escurrido"],
  ["without", "sin"],
  ["with", "con"],
  ["of", "de"],
  ["or", "o"],
  ["and", "y"],
]);

/** La ración de USDA («1 cup, chopped») en español; lo desconocido se deja como viene. */
export function traducirRacion(descripcion: string): string {
  return descripcion
    .split(/(\s+)/)
    .map((p) => UNIDADES_DE_RACION.get(p.toLowerCase().replace(/[,.;]$/, "")) !== undefined && /^[A-Za-z]/.test(p)
      ? `${UNIDADES_DE_RACION.get(p.toLowerCase().replace(/[,.;]$/, ""))}${/[,.;]$/.test(p) ? p.slice(-1) : ""}`
      : p)
    .join("")
    .trim();
}

/** Qué palabras del nombre en inglés el glosario no conoce (para ver la cobertura; las marcas salen aquí). */
export function palabrasSinTraducir(nombresEn: readonly string[]): Map<string, number> {
  const cuenta = new Map<string, number>();
  for (const n of nombresEn) {
    if (FRASES.has(n.toLowerCase())) continue;
    for (const t of n.toLowerCase().split(/[\s,()/]+/).map(sinPuntuacion)) {
      if (t === "" || /^[\d.%&-]+$/.test(t) || GLOSARIO.has(t)) continue;
      if (t.includes("-") && t.split("-").every((x) => GLOSARIO.has(x))) continue;
      cuenta.set(t, (cuenta.get(t) ?? 0) + 1);
    }
  }
  return cuenta;
}
