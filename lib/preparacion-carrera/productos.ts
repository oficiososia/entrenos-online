/**
 * ORIGINAL; `entrenos-atleta/lib/preparacion-carrera/productos.ts` es su ESPEJO
 * idéntico (`npm run espejo:check` del atleta). Un cambio aquí se copia allí
 * en el mismo paso.
 *
 * LOS PRODUCTOS DE NUTRICIÓN de «Preparar carrera» (diseño
 * docs/specs/preparar-carrera/NUTRICION-TOMAS.md §1 y §2; migración
 * 20261129120000_productos_nutricion.sql), en un solo sitio:
 *   · el CATÁLOGO común `productos_nutricion` (geles, bebidas, barritas y
 *     gominolas con sus cifras POR UNIDAD, su fuente y su fecha): su forma y su
 *     lectura tolerante (`productoDeFila`);
 *   · lo que ELIGE la persona (la respuesta `productos`): una lista de hasta 6
 *     `ProductoElegido`, del catálogo (`ref`) o escritos por ella (`libre`, la
 *     entrada libre: NO es catálogo, vive solo en sus respuestas). Se valida con
 *     `validarProductosElegidos`, regla a regla la MISMA que
 *     `private.productos_elegidos_validos` de la base (un test con una batería
 *     de casos vigila que coinciden);
 *   · lo que DA LA CARRERA (`carreras_catalogo.avituallamientos.productos_ref`):
 *     el enlace del texto oficial de un puesto a un producto del catálogo, con
 *     su certeza (`productosDeLaCarreraDesdeJson`, tolerante);
 *   · la FOTO que usan las tomas (`ProductoDelPlan`, `productoDelPlan`): las
 *     cifras resueltas que se congelan en la versión del informe.
 *
 * Solo cuentan las cifras de un producto del catálogo VERIFICADO o las que la
 * persona copia de su envase (entrada libre). El sodio es POR UNIDAD y nunca
 * se suma por hora (H-04). El atleta no escribe nunca en el catálogo.
 *
 * Lo usan: `modelo.ts` (la respuesta `productos` y `productos_ref`), el
 * importador (`productos-desde-json.ts`, `scripts/catalogo/productos-nutricion.ts`),
 * el motor (`motor/preparar.ts`, `tomas.ts`) y los formularios de las dos apps.
 * Puro: sin red, sin base, sin reloj.
 */

/* ── Los nombres en la base (un sitio) ───────────────────────────────────── */

export const TABLA_DE_PRODUCTOS = "productos_nutricion";

/** Lo que se pide a la base de un producto ANTES de la migración 20261129160000 (sin las variantes). */
export const COLUMNAS_PRODUCTO_SIN_VARIANTES =
  "id, clave, marca, nombre, tipo, unidad_ml, unidad_g, hidratos_g, cafeina_mg, sodio_mg, sodio_origen, verificado, " +
  "discrepancia, fuente_url, fuente_tipo, verificado_at, activo";

/** Las columnas de la variante (marca → producto → sabor), migración 20261129160000. */
export const COLUMNAS_DE_LA_VARIANTE = "producto, sabor, sabores, color";

/** Lo que se pide a la base de un producto (todas sus columnas de contenido). */
export const COLUMNAS_PRODUCTO = `${COLUMNAS_PRODUCTO_SIN_VARIANTES}, ${COLUMNAS_DE_LA_VARIANTE}`;

/** Lo que viaja al navegador de la persona: todo menos `discrepancia` (solo la ve el entrenador). */
export const columnasSinDiscrepancia = (columnas: string): string =>
  columnas
    .split(",")
    .map((c) => c.trim())
    .filter((c) => c !== "discrepancia")
    .join(", ");

/**
 * ¿Falla la lectura porque la base aún no tiene una columna (la 20261129160000
 * sin aplicar)? PostgREST responde `42703` (columna que no existe). Quien lee
 * repite entonces con `COLUMNAS_PRODUCTO_SIN_VARIANTES`: sin las variantes,
 * el selector va por marca y nombre.
 */
export const esColumnaQueFalta = (error: { code?: string | null; message?: string | null } | null | undefined): boolean =>
  !!error && (error.code === "42703" || /column .* does not exist/i.test(error.message ?? ""));

/* ── Los vocabularios (los mismos CHECK que la base) ─────────────────────── */

/** `agua` y `fruta` NO son productos del catálogo: el vaso y la fruta no tienen medida. */
export const TIPOS_DE_PRODUCTO = ["gel", "bebida", "barrita", "gominola"] as const;
export type TipoDeProducto = (typeof TIPOS_DE_PRODUCTO)[number];

/** De dónde sale el sodio: la etiqueta, la sal ÷ 2,5 («≈ 3 mg, de la sal») o no se sabe. */
export const ORIGENES_DEL_SODIO = ["etiqueta", "derivado_de_sal", "sin_dato"] as const;
export type OrigenDelSodio = (typeof ORIGENES_DEL_SODIO)[number];

export const TIPOS_DE_FUENTE = ["fabricante", "etiqueta", "tienda"] as const;
export type TipoDeFuente = (typeof TIPOS_DE_FUENTE)[number];

/** Lo seguro que es el enlace de un puesto a un producto: `probable` = deducido (el sabor, la gama…). */
export const CERTEZAS = ["confirmado", "probable"] as const;
export type Certeza = (typeof CERTEZAS)[number];

/** Las cifras POR UNIDAD, con sus topes (los de la base y los de la entrada libre). */
export const LIMITES_DEL_PRODUCTO = {
  hidratos_g: [0, 150],
  cafeina_mg: [0, 400],
  sodio_mg: [0, 3000],
} as const;

/** Hasta 6 productos: seis entradas libres caben de sobra en los 2 KB de `respuestas`. */
export const MAX_PRODUCTOS_ELEGIDOS = 6;
export const MAX_NOMBRE_LIBRE = 40;

/* ── El catálogo ─────────────────────────────────────────────────────────── */

/** Una fila de `productos_nutricion`. Las cifras son POR UNIDAD; `null` = no se sabe (distinto de 0). */
export interface ProductoDeNutricion {
  id: string;
  clave: string;
  marca: string;
  /** Incluye el sabor. */
  nombre: string;
  tipo: TipoDeProducto;
  unidad_ml: number | null;
  unidad_g: number | null;
  hidratos_g: number | null;
  cafeina_mg: number | null;
  sodio_mg: number | null;
  sodio_origen: OrigenDelSodio;
  /** Solo los verificados entran en el cálculo. */
  verificado: boolean;
  /** Lo que no cuadra entre fuentes (p. ej. el sodio de la ficha UK y la IT). Lo ve solo el entrenador. */
  discrepancia: string | null;
  fuente_url: string;
  fuente_tipo: TipoDeFuente | null;
  /** «Cifras del fabricante a {fecha}» (YYYY-MM-DD). */
  verificado_at: string;
  /** No se borra nunca (las versiones aprobadas lo citan): se desactiva. */
  activo: boolean;
  /**
   * LA VARIANTE (migración 20261129160000; `productos-variantes.ts`): cada fila
   * es una variante con sus cifras y su verificación. `producto`: el nombre
   * comercial sin el sabor (`null` en las filas de antes: se usa `nombre`);
   * `sabor`: el de esta variante (`null` si las cifras no cambian con el
   * sabor); `sabores`: los que comparten la fila; `color`: el del dibujo.
   * Opcionales: sin la migración no llegan.
   */
  producto?: string | null;
  sabor?: string | null;
  sabores?: string[];
  color?: string | null;
}

const texto = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);
const numero = (v: unknown): number | null => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};
const objeto = (v: unknown): Record<string, unknown> | null =>
  v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
const deLista = <T extends string>(v: unknown, lista: readonly T[]): T | null =>
  typeof v === "string" && (lista as readonly string[]).includes(v) ? (v as T) : null;

/** El color del dibujo: `#rrggbb` en minúsculas (el CHECK de la base). */
export const COLOR_HEX = /^#[0-9a-f]{6}$/;

/**
 * Una fila de `productos_nutricion` tal cual llega de la base (los `numeric`
 * pueden venir como texto) → producto tipado; `null` si no tiene lo mínimo
 * (id, tipo conocido, fuente https y fecha). Lo que sobra o no tiene forma se cae.
 */
export function productoDeFila(f: Record<string, unknown>): ProductoDeNutricion | null {
  const id = texto(f.id);
  const tipo = deLista(f.tipo, TIPOS_DE_PRODUCTO);
  const fuente = texto(f.fuente_url);
  const fecha = texto(f.verificado_at);
  if (!id || !tipo || !fuente || !/^https:\/\//.test(fuente) || !fecha) return null;
  const sodio = numero(f.sodio_mg);
  return {
    id,
    clave: String(f.clave ?? ""),
    marca: String(f.marca ?? ""),
    nombre: String(f.nombre ?? ""),
    tipo,
    unidad_ml: numero(f.unidad_ml),
    unidad_g: numero(f.unidad_g),
    hidratos_g: numero(f.hidratos_g),
    cafeina_mg: numero(f.cafeina_mg),
    sodio_mg: sodio,
    sodio_origen: sodio === null ? "sin_dato" : (deLista(f.sodio_origen, ORIGENES_DEL_SODIO) ?? "etiqueta"),
    verificado: f.verificado === true,
    discrepancia: texto(f.discrepancia),
    fuente_url: fuente,
    fuente_tipo: deLista(f.fuente_tipo, TIPOS_DE_FUENTE),
    verificado_at: fecha.slice(0, 10),
    activo: f.activo !== false,
    producto: texto(f.producto),
    sabor: texto(f.sabor),
    sabores: Array.isArray(f.sabores) ? f.sabores.filter((x): x is string => typeof x === "string" && x.trim() !== "") : [],
    color: typeof f.color === "string" && COLOR_HEX.test(f.color) ? f.color : null,
  };
}

/* ── Lo que elige la persona (la respuesta `productos`) ───────────────────── */

/** Lo que escribe la persona de su envase: cifras POR UNIDAD. */
export interface ProductoLibre {
  tipo: TipoDeProducto;
  /** Opcional, ≤ 40 caracteres, sin correo, enlace ni teléfono (`nombreLibreValido`). */
  nombre: string | null;
  hidratos_g: number;
  cafeina_mg: number | null;
  sodio_mg: number | null;
}

export type ProductoElegido = { ref: string } | { libre: ProductoLibre };

export const esDelCatalogo = (p: ProductoElegido): p is { ref: string } => "ref" in p;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Los caracteres del nombre libre: letras latinas (con tildes, ñ, ç, ü…),
 * cifras, espacio y `. , ' + ( ) / % -`. Rangos de Latin-1 y no `\p{L}`: la
 * base (`private.producto_nombre_libre_valido`) no tiene `\p{…}` y las dos
 * tienen que decir lo mismo. Sin «@» ni «:», no cabe un correo ni un
 * `https://`.
 */
export const NOMBRE_LIBRE = /^[A-Za-z0-9À-ÖØ-öø-ÿ .,'+()/%-]+$/;
/**
 * Un teléfono: nueve cifras o más con un espacio, punto o guion como mucho
 * entre dos. LA MISMA expresión que `TELEFONO` de `motor/enmiendas.ts` y que
 * `private.informe_texto_corto_valido` (copiada: `motor/enmiendas.ts` no vive
 * en Nexo; `productos.test.ts` vigila que no se separen).
 */
export const TELEFONO_EN_EL_NOMBRE = /\+?[0-9](?:[ .-]?[0-9]){8,}/;

/** El nombre de una entrada libre: 1–40 caracteres permitidos, sin `www.` ni teléfono. */
export function nombreLibreValido(nombre: string): boolean {
  return (
    nombre.length <= MAX_NOMBRE_LIBRE &&
    nombre.trim().length >= 1 &&
    NOMBRE_LIBRE.test(nombre) &&
    !/www\./i.test(nombre) &&
    !TELEFONO_EN_EL_NOMBRE.test(nombre)
  );
}

/**
 * LO DE SALUD Y DIETA EN EL NOMBRE LIBRE (VALIDACION-DATOS.md §5, art. 9 RGPD):
 * «gel sin gluten» deja deducir una celiaquía; una dieta por convicción
 * («vegano», «halal») podría ser una creencia. El nombre con uno de estos
 * trozos NO se guarda: se queda en `null` y la cifra sigue (`libreValido`). La
 * base dice lo mismo (`private.producto_nombre_libre_valido`, migración
 * 20261129140000, con la MISMA lista y las MISMAS tildes: un test las compara).
 * Se busca el trozo en el nombre en minúsculas y sin tildes (`TILDES`).
 */
export const TERMINOS_DE_SALUD_EN_EL_NOMBRE = [
  "gluten",
  "celiac",
  "celiaq",
  "lactosa",
  "lactose",
  "diabet",
  "alerg",
  "intoleran",
  "vegan",
  "vegetarian",
  "sin azucar",
  "sugar free",
  "hipertens",
  "sin sal",
  "colesterol",
  "insulin",
  "glucemi",
  "halal",
  "kosher",
  "embaraz",
  "lactancia",
  "fodmap",
  "dieta",
  "farmac",
  "medicament",
] as const;

/** Las letras con tilde del nombre libre (Latin-1) y su letra sin ella: el `translate` de la base, en el mismo orden. */
export const TILDES = { con: "àáâãäåèéêëìíîïòóôõöùúûüýÿñçÀÁÂÃÄÅÈÉÊËÌÍÎÏÒÓÔÕÖÙÚÛÜÝÑÇ", sin: "aaaaaaeeeeiiiiooooouuuuyyncaaaaaaeeeeiiiiooooouuuuync" } as const;

const sinTildes = (s: string): string => [...s].map((c) => (TILDES.con.includes(c) ? TILDES.sin[TILDES.con.indexOf(c)]! : c)).join("");

/** ¿Dice el nombre algo de salud o de dieta? (en minúsculas y sin tildes). */
export function nombreConDatoDeSalud(nombre: string): boolean {
  const n = sinTildes(nombre).toLowerCase();
  return TERMINOS_DE_SALUD_EN_EL_NOMBRE.some((t) => n.includes(t));
}

const entero = (v: unknown, [min, max]: readonly [number, number]): boolean =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
/** Un decimal como mucho (la columna es `numeric(5,1)`). */
const conUnDecimal = (v: unknown, [min, max]: readonly [number, number]): boolean =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max && Math.round(v * 10) / 10 === v;

const CLAVES_DEL_LIBRE = ["tipo", "nombre", "hidratos_g", "cafeina_mg", "sodio_mg"] as const;

function libreValido(v: unknown): ProductoLibre | null {
  const o = objeto(v);
  if (!o) return null;
  if (Object.keys(o).some((k) => !(CLAVES_DEL_LIBRE as readonly string[]).includes(k))) return null;
  const tipo = deLista(o.tipo, TIPOS_DE_PRODUCTO);
  if (!tipo) return null;
  const escrito = o.nombre ?? null;
  if (escrito !== null && (typeof escrito !== "string" || !nombreLibreValido(escrito))) return null;
  // Con un dato de salud o de dieta, el nombre no se guarda; el producto y sus cifras, sí.
  const nombre = escrito !== null && nombreConDatoDeSalud(escrito) ? null : escrito;
  if (!conUnDecimal(o.hidratos_g, LIMITES_DEL_PRODUCTO.hidratos_g)) return null;
  const cafeina = o.cafeina_mg ?? null;
  if (cafeina !== null && !entero(cafeina, LIMITES_DEL_PRODUCTO.cafeina_mg)) return null;
  const sodio = o.sodio_mg ?? null;
  if (sodio !== null && !entero(sodio, LIMITES_DEL_PRODUCTO.sodio_mg)) return null;
  return { tipo, nombre, hidratos_g: o.hidratos_g as number, cafeina_mg: cafeina as number | null, sodio_mg: sodio as number | null };
}

/**
 * La respuesta `productos`, validada con la MISMA regla que la base
 * (`private.productos_elegidos_validos`): una lista de 0 a 6; cada elemento
 * con UNA sola clave, `ref` (un uuid, sin repetir) o `libre` (tipo, hidratos
 * obligatorios; nombre, cafeína y sodio opcionales; nada más). `null` si algo
 * no vale (la base lo rechazaría). La existencia del `ref` no se mira aquí:
 * la resuelve el servidor (`productoDelPlan`).
 */
export function validarProductosElegidos(v: unknown): ProductoElegido[] | null {
  if (!Array.isArray(v) || v.length > MAX_PRODUCTOS_ELEGIDOS) return null;
  const fuera: ProductoElegido[] = [];
  const vistos = new Set<string>();
  for (const e of v) {
    const o = objeto(e);
    if (!o || Object.keys(o).length !== 1) return null;
    if ("ref" in o) {
      if (typeof o.ref !== "string" || !UUID.test(o.ref)) return null;
      const ref = o.ref.toLowerCase();
      if (vistos.has(ref)) return null;
      vistos.add(ref);
      fuera.push({ ref: o.ref });
    } else if ("libre" in o) {
      const libre = libreValido(o.libre);
      if (!libre) return null;
      fuera.push({ libre });
    } else {
      return null;
    }
  }
  return fuera;
}

/* ── Lo que da la carrera (`avituallamientos.productos_ref`) ─────────────── */

/**
 * El enlace de lo que da un puesto a un producto del catálogo. Los km NO van
 * aquí: siguen en `puntos[].km`, y el enlace es por el texto `da` del puesto.
 * El agua, la isotónica en vaso y la fruta no se enlazan (no tienen medida).
 */
export interface ProductoDeLaCarrera {
  /** El mismo texto que un `puntos[].da` de la ficha («geles»). */
  da: string;
  /** Lo que dice la organización («gel de naranja sin cafeína»). */
  texto_oficial: string;
  /** `null` = la organización no dice cuál. */
  producto_id: string | null;
  certeza: Certeza;
  /** Lo que dice la organización de la cafeína; `null` = no lo dice. */
  cafeina: boolean | null;
  fuente_url: string;
  verificado_at: string;
}

/** `productos_ref` tal cual llega de la base → lista tipada; lo que no tiene forma se cae. */
export function productosDeLaCarreraDesdeJson(v: unknown): ProductoDeLaCarrera[] {
  if (!Array.isArray(v)) return [];
  const fuera: ProductoDeLaCarrera[] = [];
  for (const e of v) {
    const o = objeto(e);
    if (!o) continue;
    const da = texto(o.da);
    const oficial = texto(o.texto_oficial);
    const certeza = deLista(o.certeza, CERTEZAS);
    const fuente = texto(o.fuente_url);
    const fecha = texto(o.verificado_at);
    const id = o.producto_id === null || o.producto_id === undefined ? null : typeof o.producto_id === "string" && UUID.test(o.producto_id) ? o.producto_id : undefined;
    if (!da || !oficial || !certeza || !fuente || !/^https:\/\//.test(fuente) || !fecha || id === undefined) continue;
    fuera.push({
      da,
      texto_oficial: oficial,
      producto_id: id,
      certeza,
      cafeina: typeof o.cafeina === "boolean" ? o.cafeina : null,
      fuente_url: fuente,
      verificado_at: fecha.slice(0, 10),
    });
  }
  return fuera;
}

/* ── La foto que usan las tomas ──────────────────────────────────────────── */

/**
 * Un producto RESUELTO, tal cual se congela en la versión del informe
 * (`cifras.plan.tomas.productos`): las cifras, de dónde salen y si cuentan.
 */
export interface ProductoDelPlan {
  origen: "catalogo" | "libre";
  /** El de `productos_nutricion`; `null` en la entrada libre. */
  producto_id: string | null;
  /** `null` en la entrada libre. */
  marca: string | null;
  /** El del catálogo o el que escribió la persona (`null` si no lo escribió). */
  nombre: string | null;
  tipo: TipoDeProducto;
  unidad_ml: number | null;
  unidad_g: number | null;
  hidratos_g: number | null;
  cafeina_mg: number | null;
  sodio_mg: number | null;
  sodio_origen: OrigenDelSodio;
  /** ¿Cuentan sus cifras? Del catálogo: si está verificado. La entrada libre: sí (son las de su envase). */
  verificado: boolean;
  fuente_url: string | null;
  verificado_at: string | null;
  /** Solo los de la carrera: la del `productos_ref`. Los suyos: `null`. */
  certeza: Certeza | null;
  /** La variante (migración 20261129160000), para pintar «marca · producto · sabor» y el dibujo. Las versiones de antes no la tienen. */
  producto?: string | null;
  sabor?: string | null;
  color?: string | null;
}

const delCatalogo = (p: ProductoDeNutricion, certeza: Certeza | null): ProductoDelPlan => ({
  origen: "catalogo",
  producto_id: p.id,
  marca: p.marca,
  nombre: p.nombre,
  tipo: p.tipo,
  unidad_ml: p.unidad_ml,
  unidad_g: p.unidad_g,
  hidratos_g: p.hidratos_g,
  cafeina_mg: p.cafeina_mg,
  sodio_mg: p.sodio_mg,
  sodio_origen: p.sodio_origen,
  verificado: p.verificado,
  fuente_url: p.fuente_url,
  verificado_at: p.verificado_at,
  certeza,
  producto: p.producto ?? null,
  sabor: p.sabor ?? null,
  color: p.color ?? null,
});

/**
 * Lo que eligió la persona, resuelto contra el catálogo leído (por id, también
 * los inactivos: una versión aprobada lo cita). `null` si el `ref` no está.
 */
export function productoDelPlan(elegido: ProductoElegido, catalogo: readonly ProductoDeNutricion[]): ProductoDelPlan | null {
  if (esDelCatalogo(elegido)) {
    const ref = elegido.ref.toLowerCase();
    const p = catalogo.find((c) => c.id.toLowerCase() === ref);
    return p ? delCatalogo(p, null) : null;
  }
  const l = elegido.libre;
  return {
    origen: "libre",
    producto_id: null,
    marca: null,
    nombre: l.nombre,
    tipo: l.tipo,
    unidad_ml: null,
    unidad_g: null,
    hidratos_g: l.hidratos_g,
    cafeina_mg: l.cafeina_mg,
    sodio_mg: l.sodio_mg,
    sodio_origen: l.sodio_mg === null ? "sin_dato" : "etiqueta",
    verificado: true,
    fuente_url: null,
    verificado_at: null,
    certeza: null,
  };
}

/** Lo que da un puesto, resuelto contra el catálogo leído; `null` si la organización no dice cuál o no está. */
export function productoDeLaCarreraDelPlan(ref: ProductoDeLaCarrera, catalogo: readonly ProductoDeNutricion[]): ProductoDelPlan | null {
  if (!ref.producto_id) return null;
  const id = ref.producto_id.toLowerCase();
  const p = catalogo.find((c) => c.id.toLowerCase() === id);
  return p ? delCatalogo(p, ref.certeza) : null;
}

/** Los ids que hay que leer del catálogo para resolver una solicitud (los elegidos y los de la carrera), sin repetir. */
export function idsDeProductos(elegidos: readonly ProductoElegido[], deLaCarrera: readonly ProductoDeLaCarrera[]): string[] {
  const ids = new Set<string>();
  for (const e of elegidos) if (esDelCatalogo(e)) ids.add(e.ref.toLowerCase());
  for (const r of deLaCarrera) if (r.producto_id) ids.add(r.producto_id.toLowerCase());
  return [...ids].sort();
}
