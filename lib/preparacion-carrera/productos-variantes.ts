/**
 * ORIGINAL; `entrenos-atleta/lib/preparacion-carrera/productos-variantes.ts`
 * es su ESPEJO idéntico (`npm run espejo:check` del atleta). Un cambio aquí se
 * copia allí en el mismo paso.
 *
 * LOS PRODUCTOS POR MARCA → PRODUCTO → SABOR (decisión del dueño, 29-nov;
 * migración 20261129160000_productos_variantes.sql). Cada fila de
 * `productos_nutricion` es UNA VARIANTE: lo que tiene sus propias cifras y su
 * propia verificación. Los sabores con las mismas cifras comparten fila
 * (`sabores`); un sabor con cifras distintas es su propia variante (`sabor`).
 * Aquí, en un solo sitio:
 *   · la TABLA DE COLORES del sabor (`COLORES_DEL_SABOR`) y el color del
 *     dibujo de una variante (`colorDeLaVariante`). El dibujo es NUESTRO, por
 *     tipo y en el color del sabor (`components/preparacion-carrera/dibujo-del-producto.tsx`):
 *     ninguna foto de la marca (sus derechos);
 *   · el árbol del selector (`marcasDelCatalogo`): marca → producto →
 *     variantes, y si hay que PREGUNTAR el sabor (solo si hay más de una
 *     variante y sus cifras no son iguales);
 *   · la búsqueda, el atajo del selector (`variantesQueCasan`);
 *   · cómo se nombra una variante en todas partes: «marca · producto · sabor»
 *     (`nombreDeLaVariante`; los pintores lo usan por `pintar-tomas.ts`).
 *
 * Las filas de antes de la migración no tienen `producto`: su producto es su
 * `nombre` (que ya lleva el sabor) y su color sale del nombre.
 *
 * Lo usan los dos selectores (`components/competiciones/productos-elegidos.tsx`
 * del entrenador y `components/preparacion-carrera/elegir-productos.tsx` de
 * Nexo), la tabla de productos del entrenador (`/competiciones/productos`),
 * el importador (`productos-desde-json.ts`, el color de cada sabor) y
 * `pintar-tomas.ts`. Puro: sin red, sin base, sin reloj, sin React.
 */

import type { ProductoDeNutricion, TipoDeProducto } from "./productos";

/* ── La tabla de colores del sabor (UN sitio) ────────────────────────────── */

/** El color de lo que no tiene sabor reconocible (y de la entrada libre). */
export const COLOR_NEUTRO = "#9aa3ad";

/**
 * Cada color con las palabras (en minúsculas y sin tildes, castellano e
 * inglés, que es como vienen las fichas) que lo eligen. Una palabra casa
 * ENTERA («cola» no casa con «chocolate»). Si un texto nombra varios sabores
 * («naranja, limón»), manda el que sale primero.
 */
export const COLORES_DEL_SABOR: ReadonlyArray<{ sabor: string; color: string; palabras: readonly string[] }> = [
  { sabor: "naranja", color: "#f28c28", palabras: ["naranja", "orange", "mandarina", "tangerine"] },
  { sabor: "limón", color: "#e8c81e", palabras: ["limon", "lemon", "limonada", "lemonade", "citrico", "citricos", "citrus", "pomelo", "grapefruit"] },
  { sabor: "lima", color: "#6fb43f", palabras: ["lima", "lime", "mojito", "menta", "mint"] },
  { sabor: "cereza", color: "#b0173a", palabras: ["cereza", "cherry", "guinda"] },
  { sabor: "frutos rojos", color: "#a4243b", palabras: ["frutos rojos", "red fruits", "frutas del bosque", "frutos del bosque", "berry", "berries", "frambuesa", "raspberry", "mora", "arandano", "blueberry", "grosella"] },
  { sabor: "fresa", color: "#e0475b", palabras: ["fresa", "strawberry"] },
  { sabor: "sandía", color: "#e85a71", palabras: ["sandia", "watermelon"] },
  { sabor: "cola", color: "#5b3a29", palabras: ["cola"] },
  { sabor: "tropical", color: "#f6b93b", palabras: ["tropical", "mango", "pina", "pineapple", "maracuya", "passion fruit", "fruta de la pasion", "melocoton", "peach"] },
  { sabor: "manzana", color: "#8cc63f", palabras: ["manzana", "apple"] },
  { sabor: "plátano", color: "#f0d060", palabras: ["platano", "banana"] },
  { sabor: "café", color: "#6f4e37", palabras: ["cafe", "coffee", "espresso", "mocha"] },
  { sabor: "chocolate", color: "#4e342e", palabras: ["chocolate", "cacao", "cocoa"] },
  { sabor: "vainilla", color: "#e6d7b8", palabras: ["vainilla", "vanilla"] },
  { sabor: "neutro", color: COLOR_NEUTRO, palabras: ["neutro", "neutral", "sin sabor", "unflavoured", "unflavored", "natural", "original"] },
];

const sinTildes = (s: string): string =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const PATRONES = COLORES_DEL_SABOR.map((c) => ({
  color: c.color,
  re: new RegExp(`(^|[^a-z0-9])(${c.palabras.map(escapar).join("|")})(?=$|[^a-z0-9])`),
}));

/** El color del sabor que nombra un texto («Liquid Gel Orange», «naranja, limón»); `null` si no nombra ninguno. */
export function colorDelSabor(texto: string | null | undefined): string | null {
  if (!texto) return null;
  const t = sinTildes(texto);
  let mejor: { color: string; i: number } | null = null;
  for (const p of PATRONES) {
    const m = p.re.exec(t);
    if (!m) continue;
    const i = m.index + m[1]!.length;
    if (!mejor || i < mejor.i) mejor = { color: p.color, i };
  }
  return mejor?.color ?? null;
}

/** El color del dibujo: el guardado; si no, el del sabor; si no, el del nombre; si no, el neutro. */
export function colorDeLaVariante(p: { nombre: string | null; color?: string | null; sabor?: string | null; sabores?: string[] }): string {
  return p.color || colorDelSabor(p.sabor) || colorDelSabor(p.sabores?.join(", ")) || colorDelSabor(p.nombre) || COLOR_NEUTRO;
}

/* ── Cómo se nombra una variante ─────────────────────────────────────────── */

/** El producto comercial, sin el sabor; en las filas de antes de la migración, su `nombre`. */
export const productoComercial = (p: { producto?: string | null; nombre: string | null }): string => p.producto?.trim() || p.nombre?.trim() || "";

/** El sabor de la variante: el suyo o los que comparten la fila («naranja, limón»); `null` si no se sabe. */
export const etiquetaDelSabor = (p: { sabor?: string | null; sabores?: string[] }): string | null =>
  p.sabor?.trim() || (p.sabores && p.sabores.length > 0 ? p.sabores.join(", ") : null);

/** Lo que se lee de los sabores de una fila: «cola» o «sabores: naranja, limón»; `null` si no hay. */
export function textoDeLosSabores(p: { sabor?: string | null; sabores?: string[] }): string | null {
  if (p.sabor?.trim()) return p.sabor.trim();
  const s = p.sabores ?? [];
  if (s.length === 0) return null;
  return s.length === 1 ? s[0]! : `sabores: ${s.join(", ")}`;
}

/**
 * «Enervit · Liquid Gel · naranja»: marca · producto · sabor. Sin `producto`
 * (las filas de antes, y lo congelado en las versiones de antes): «marca ·
 * nombre», que ya lleva el sabor.
 */
export function nombreDeLaVariante(p: { marca: string | null; nombre: string | null; producto?: string | null; sabor?: string | null }): string {
  const producto = p.producto?.trim();
  return [p.marca?.trim(), producto || p.nombre?.trim(), producto ? p.sabor?.trim() : null].filter((x): x is string => !!x).join(" · ");
}

const coma = (x: number) => x.toLocaleString("es-ES", { maximumFractionDigits: 1 });

/** «40 g · 100 mg cafeína · ≈ 3 mg sodio»: las cifras POR UNIDAD de una variante, como se leen en los selectores y en la tabla. «?» = no se sabe. */
export function cifrasCortas(p: Pick<ProductoDeNutricion, "hidratos_g" | "cafeina_mg" | "sodio_mg" | "sodio_origen">): string {
  const hidratos = p.hidratos_g === null ? "? g" : `${coma(p.hidratos_g)} g`;
  const cafeina = p.cafeina_mg === null ? "? cafeína" : p.cafeina_mg > 0 ? `${p.cafeina_mg} mg cafeína` : "sin cafeína";
  const sodio = p.sodio_mg === null ? "sodio ?" : `${p.sodio_origen === "derivado_de_sal" ? "≈ " : ""}${p.sodio_mg} mg sodio`;
  return `${hidratos} · ${cafeina} · ${sodio}`;
}

/* ── El árbol del selector ───────────────────────────────────────────────── */

/** Lo que hace que dos variantes sean «la misma» para quien elige: sus cifras, su unidad y si cuentan. */
const cifrasDe = (p: ProductoDeNutricion) =>
  [p.tipo, p.unidad_ml, p.unidad_g, p.hidratos_g, p.cafeina_mg, p.sodio_mg, p.sodio_origen, p.verificado].map((x) => String(x ?? "?")).join("|");

/** ¿Tienen todas las mismas cifras? Entonces el sabor no se pregunta. */
export const mismasCifras = (variantes: readonly ProductoDeNutricion[]): boolean => new Set(variantes.map(cifrasDe)).size <= 1;

export interface ProductoDeLaMarca {
  /** `marca|producto|tipo`, estable para las claves de React y para volver a él. */
  clave: string;
  marca: string;
  producto: string;
  tipo: TipoDeProducto;
  /** Por sabor (las del mismo sabor juntas), la verificada antes. */
  variantes: ProductoDeNutricion[];
  /** Solo si hay más de una variante y sus cifras no son iguales. */
  preguntarSabor: boolean;
  /** La que se elige sin preguntar (`preguntarSabor` falso): la primera verificada, o la primera. */
  unica: ProductoDeNutricion;
}

export interface MarcaDelCatalogo {
  marca: string;
  productos: ProductoDeLaMarca[];
}

const es = (a: string, b: string) => a.localeCompare(b, "es", { sensitivity: "base" });

/** El catálogo como lo recorre el selector: marca → producto → variantes, todo por orden alfabético. */
export function marcasDelCatalogo(catalogo: readonly ProductoDeNutricion[]): MarcaDelCatalogo[] {
  const marcas = new Map<string, Map<string, ProductoDeNutricion[]>>();
  for (const p of catalogo) {
    const marca = p.marca.trim();
    const clave = `${marca}|${productoComercial(p)}|${p.tipo}`;
    const deLaMarca = marcas.get(marca) ?? new Map<string, ProductoDeNutricion[]>();
    deLaMarca.set(clave, [...(deLaMarca.get(clave) ?? []), p]);
    marcas.set(marca, deLaMarca);
  }
  return [...marcas.entries()]
    .sort(([a], [b]) => es(a, b))
    .map(([marca, productos]) => ({
      marca,
      productos: [...productos.entries()]
        .map(([clave, vs]): ProductoDeLaMarca => {
          const variantes = [...vs].sort((a, b) => es(etiquetaDelSabor(a) ?? "", etiquetaDelSabor(b) ?? "") || Number(b.verificado) - Number(a.verificado));
          return {
            clave,
            marca,
            producto: productoComercial(variantes[0]!),
            tipo: variantes[0]!.tipo,
            variantes,
            preguntarSabor: variantes.length > 1 && !mismasCifras(variantes),
            unica: variantes.find((v) => v.verificado) ?? variantes[0]!,
          };
        })
        .sort((a, b) => es(a.producto, b.producto) || es(a.tipo, b.tipo)),
    }));
}

/**
 * Dónde se queda el selector después de elegir `p` (30-nov, el dueño): en SU
 * marca, para coger el segundo gel de la misma sin volver a abrirla («‹ Elegir
 * otra marca» vuelve atrás); en las marcas (null) si de esa ya no queda nada
 * por elegir. `elegidos`: los ids, en minúsculas, ya elegidos ANTES de `p`.
 * Lo usan los dos selectores (`productos-elegidos.tsx` del entrenador y
 * `elegir-productos.tsx` de Nexo).
 */
export function marcaTrasElegir(arbol: readonly MarcaDelCatalogo[], elegidos: ReadonlySet<string>, p: Pick<ProductoDeNutricion, "id" | "marca">): string | null {
  const m = arbol.find((x) => x.marca === p.marca.trim());
  if (!m) return null;
  const id = p.id.toLowerCase();
  const quedan = m.productos.some((q) => q.variantes.some((v) => v.id.toLowerCase() !== id && !elegidos.has(v.id.toLowerCase())));
  return quedan ? m.marca : null;
}

/* ── La búsqueda (el atajo) ──────────────────────────────────────────────── */

const PALABRAS_DEL_TIPO: Record<TipoDeProducto, string> = {
  gel: "gel geles",
  bebida: "bebida bebidas drink isotonica",
  barrita: "barrita barritas bar",
  gominola: "gominola gominolas chew",
};

/** Las variantes que casan con lo escrito: marca, producto, sabor, sabores, nombre o tipo; todas las palabras, sin tildes. */
export function variantesQueCasan(catalogo: readonly ProductoDeNutricion[], busca: string): ProductoDeNutricion[] {
  const palabras = sinTildes(busca.trim()).split(/\s+/).filter(Boolean);
  if (palabras.length === 0) return [...catalogo];
  return catalogo.filter((p) => {
    const todo = sinTildes([p.marca, p.producto, p.nombre, p.sabor, ...(p.sabores ?? []), PALABRAS_DEL_TIPO[p.tipo]].filter(Boolean).join(" "));
    return palabras.every((x) => todo.includes(x));
  });
}
