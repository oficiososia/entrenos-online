/**
 * EL IMPORTADOR DE PRODUCTOS, la parte pura: convierte los ficheros de la
 * investigación (docs/specs/preparar-carrera/datos/productos-2026-11.json y
 * valencia-2026-productos.json, 29-nov-2026) en
 *   · filas de `productos_nutricion` (migración 20261129120000), dadas de alta
 *     por su `clave` estable; y
 *   · el `productos_ref` de los avituallamientos de una ficha del catálogo
 *     (`carreras_catalogo.avituallamientos`, NUTRICION-TOMAS.md §1.2).
 * Lo llama `scripts/catalogo/productos-nutricion.ts` (en seco por defecto). Solo
 * entrenador: Nexo no importa nada.
 *
 * LOS DOS FORMATOS del fichero de productos (hasta que llegue el nuevo, vale el de antes):
 *   · el NUEVO (marca → producto → sabor, migración 20261129160000): cada
 *     entrada es UNA VARIANTE con `marca`, `producto` (sin el sabor), `sabor`
 *     (el de la variante, o null si las cifras no cambian con el sabor),
 *     `sabores` (los que comparten la fila), `tipo`, `unidad`, las cifras,
 *     `sodio_origen`, `verificado`, `fuente_url`, `fuente_tipo`,
 *     `verificado_at` y `nota`. La lista puede venir sola o en `{ productos: [...] }`.
 *     `imagen_url` se IGNORA: no se guarda ni se enseña (los derechos de la
 *     foto son de la marca; el dibujo es nuestro). La `nota` tampoco se
 *     guarda (vive en el fichero); lo que ve el entrenador es `discrepancia`;
 *   · el de ANTES (`nombre` con el sabor dentro, `unidad: { ml | g }`, `visto`):
 *     sin `producto` ni sabores; el selector usa el nombre.
 *   En los dos, el COLOR del dibujo sale de la tabla de colores del sabor
 *   (`colorDeLaVariante`, `productos-variantes.ts`) y la `clave` es la del
 *   fichero o, si no la trae, la de marca + producto + sabor (`reconciliarClaves`
 *   la cambia por la que ya tenga ese producto en la base: la clave es ESTABLE).
 *
 * LO QUE DECIDE (y no inventa):
 *   · `chew` → `gominola`, `drink` → `bebida`, `bar` → `barrita`. El agua, la
 *     fruta y la meta no son productos: se descartan con su motivo;
 *   · sin unidad (ni ml ni g) o sin fuente https: se descarta (la base lo
 *     exige); una entrada con `descartar` también, con el motivo que trae;
 *   · una entrada con solo `clave` y `retirar` (el motivo) es una fila de la
 *     base que se DESACTIVA (`activo = false`; nunca se borra: las versiones
 *     guardan su propia copia). Es lo único que toca `activo`, y solo hacia
 *     false: reactivar es del entrenador;
 *   · el sodio: con cifra y la nota dice «derivado» → `derivado_de_sal`; con
 *     cifra → `etiqueta`; sin cifra → `sin_dato`. Lo explícito manda;
 *   · un verificado sin hidratos, una cifra fuera de los topes o una clave
 *     repetida son ERRORES: no se importa nada (se arregla el fichero);
 *   · el `productos_ref` de un puesto solo se escribe si la ficha tiene un
 *     punto con ese `da` y sus km (leídos con `kmDelTexto`, el único lector de
 *     los km) son LOS MISMOS que dice la investigación. Si no, se informa y no
 *     se toca: la ficha se corrige en el catálogo (MOTOR-UNICO §9). Lo que la
 *     ficha ya tenía para otros `da` se conserva.
 * Puro: sin red, sin base, sin reloj.
 */

import { aClave } from "./catalogo-desde-json";
import { kmDelTexto } from "./estrategia-avituallamientos";
import type { Avituallamientos } from "./modelo";
import {
  CERTEZAS,
  COLOR_HEX,
  LIMITES_DEL_PRODUCTO,
  ORIGENES_DEL_SODIO,
  TIPOS_DE_FUENTE,
  type Certeza,
  type OrigenDelSodio,
  type ProductoDeLaCarrera,
  type TipoDeFuente,
  type TipoDeProducto,
} from "./productos";
import { colorDeLaVariante } from "./productos-variantes";

type Crudo = Record<string, unknown>;

const txt = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const obj = (v: unknown): Crudo | null => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Crudo) : null);
const deLista = <T extends string>(v: unknown, lista: readonly T[]): T | null =>
  typeof v === "string" && (lista as readonly string[]).includes(v) ? (v as T) : null;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const CLAVE = /^[a-z0-9-]{3,80}$/;

/* ── Los productos ───────────────────────────────────────────────────────── */

/** Una fila lista para `upsert` en `productos_nutricion` (onConflict: clave). `activo` no va: lo decide la base o el entrenador. */
export interface FilaDeProducto {
  clave: string;
  marca: string;
  nombre: string;
  tipo: TipoDeProducto;
  unidad_ml: number | null;
  unidad_g: number | null;
  hidratos_g: number | null;
  cafeina_mg: number | null;
  sodio_mg: number | null;
  sodio_origen: OrigenDelSodio;
  verificado: boolean;
  discrepancia: string | null;
  fuente_url: string;
  fuente_tipo: TipoDeFuente;
  verificado_at: string;
  /** La variante (migración 20261129160000): `null` / `[]` en el formato de antes. */
  producto: string | null;
  sabor: string | null;
  sabores: string[];
  /** El del dibujo, de la tabla de colores del sabor. */
  color: string;
}

export interface ProductosLeidos {
  filas: FilaDeProducto[];
  /** Las claves que NO trae el fichero (salen de marca + producto + sabor): `reconciliarClaves` las cambia por las de la base. */
  derivadas: string[];
  /** Lo que no es (o no puede ser) un producto del catálogo, con su motivo. */
  descartados: Array<{ n: number; nombre: string; motivo: string }>;
  /** Filas de la base que el fichero manda desactivar (`{ clave, retirar }`), con su motivo. */
  retirados: Array<{ n: number; clave: string; motivo: string }>;
  /** Lo que hay que arreglar en el fichero: con uno solo, no se importa nada. */
  errores: string[];
}

/** El tipo de la investigación → el del catálogo; `null` = no es un producto del catálogo. */
const TIPOS: Record<string, TipoDeProducto> = {
  gel: "gel",
  chew: "gominola",
  gominola: "gominola",
  drink: "bebida",
  bebida: "bebida",
  bar: "barrita",
  barrita: "barrita",
};

function sodioOrigen(p: Crudo, sodio: number | null): OrigenDelSodio {
  const explicito = deLista(p.sodio_origen, ORIGENES_DEL_SODIO);
  if (explicito) return explicito;
  if (sodio === null) return "sin_dato";
  return /derivad/i.test(String(p.nota ?? "")) ? "derivado_de_sal" : "etiqueta";
}

const dentro = (v: number | null, [min, max]: readonly [number, number], entero: boolean) =>
  v === null || (v >= min && v <= max && (!entero || Number.isInteger(v)) && Math.round(v * 10) / 10 === v);

/** Lo mismo que los CHECK de la tabla: `null` si la fila vale. */
function errorDeLaFila(f: FilaDeProducto): string | null {
  if (!CLAVE.test(f.clave)) return `clave «${f.clave}» no vale (a-z, 0-9 y guiones, 3-80)`;
  if (f.marca.length > 40) return "marca de más de 40 caracteres";
  if (f.nombre.length > 80) return "nombre de más de 80 caracteres (pon `nombre_catalogo`)";
  if (f.producto !== null && f.producto.length > 60) return "producto de más de 60 caracteres";
  if (f.sabor !== null && f.sabor.length > 60) return "sabor de más de 60 caracteres";
  if (f.sabores.length > 12 || f.sabores.some((x) => x.length > 40)) return "más de 12 sabores o un sabor de más de 40 caracteres";
  if (!COLOR_HEX.test(f.color)) return `color «${f.color}» no es #rrggbb`;
  if (f.unidad_ml !== null && f.unidad_ml <= 0) return "unidad_ml no positiva";
  if (f.unidad_g !== null && f.unidad_g <= 0) return "unidad_g no positiva";
  if (!dentro(f.hidratos_g, LIMITES_DEL_PRODUCTO.hidratos_g, false)) return `hidratos ${f.hidratos_g} fuera de 0-150 (o con más de un decimal)`;
  if (!dentro(f.cafeina_mg, LIMITES_DEL_PRODUCTO.cafeina_mg, true)) return `cafeína ${f.cafeina_mg} fuera de 0-400 o no entera`;
  if (!dentro(f.sodio_mg, LIMITES_DEL_PRODUCTO.sodio_mg, true)) return `sodio ${f.sodio_mg} fuera de 0-3000 o no entero`;
  if ((f.sodio_mg === null) !== (f.sodio_origen === "sin_dato")) return `sodio ${f.sodio_mg} con origen «${f.sodio_origen}»`;
  if (f.verificado && f.hidratos_g === null) return "verificado sin hidratos";
  if (f.discrepancia !== null && f.discrepancia.length > 300) return "discrepancia de más de 300 caracteres";
  if (f.fuente_url.length > 500 || /\s/.test(f.fuente_url)) return "fuente_url no vale";
  if (!FECHA.test(f.verificado_at)) return `fecha «${f.verificado_at}» no es AAAA-MM-DD`;
  return null;
}

/** La unidad: `{ ml | g }`, «60 ml» / «45 g», o `unidad_ml` / `unidad_g` sueltos. */
function unidadDe(p: Crudo): { ml: number | null; g: number | null } {
  const o = obj(p.unidad);
  if (o) return { ml: num(o.ml), g: num(o.g) };
  const t = txt(p.unidad);
  const m = t ? /^(\d+(?:[.,]\d+)?)\s*(ml|g)$/i.exec(t) : null;
  if (m) {
    const v = Number(m[1]!.replace(",", "."));
    return m[2]!.toLowerCase() === "ml" ? { ml: v, g: null } : { ml: null, g: v };
  }
  return { ml: num(p.unidad_ml), g: num(p.unidad_g) };
}

/** Los sabores de la fila: una lista o un texto «naranja, limón»; sin vacíos ni repetidos, en su orden. */
function saboresDe(v: unknown): string[] {
  const crudos = Array.isArray(v) ? v : typeof v === "string" ? v.split(/[,/]/) : [];
  const fuera: string[] = [];
  for (const x of crudos) {
    const t = typeof x === "string" ? x.trim() : "";
    if (t && !fuera.some((y) => y.toLowerCase() === t.toLowerCase())) fuera.push(t);
  }
  return fuera;
}

/** El `nombre` (que lleva el sabor) de una variante del formato nuevo: «Liquid Gel (naranja, limón)», hasta 80. */
export function nombreDeLaFila(producto: string, sabor: string | null, sabores: readonly string[]): string {
  const deSabor = sabor ?? (sabores.length > 0 ? sabores.join(", ") : null);
  const largo = deSabor ? `${producto} (${deSabor})` : producto;
  if (largo.length <= 80) return largo;
  const corto = sabor ?? sabores[0] ?? null;
  return corto && `${producto} (${corto})`.length <= 80 ? `${producto} (${corto})` : producto.slice(0, 80);
}

/** La lista de productos: sola o dentro de `{ productos: [...] }`. */
function listaDe(datos: unknown): unknown[] | null {
  if (Array.isArray(datos)) return datos;
  const dentro = obj(datos)?.productos;
  return Array.isArray(dentro) ? dentro : null;
}

const claveDeProducto = (p: Crudo, producto: string) => `${String(txt(p.marca) ?? "").toLowerCase()}|${producto.toLowerCase()}|${String(p.tipo ?? "").toLowerCase()}`;

/**
 * El fichero de productos de la investigación → filas del catálogo. Cada
 * entrada, en el formato NUEVO: `marca`, `producto`, `sabor`, `sabores`,
 * `tipo`, `unidad`, `hidratos_g`, `cafeina_mg`, `sodio_mg`, `sodio_origen`,
 * `verificado`, `fuente_url`, `fuente_tipo`, `verificado_at` y `nota`
 * (`imagen_url` se ignora). En el de ANTES: `marca`, `nombre`, `tipo`,
 * `unidad: { ml | g }`, las cifras, `verificado`, `fuente_url`, `visto` y
 * `nota`. En los dos, lo que se decide a mano: `clave` (si no, sale de marca +
 * producto + sabor, o de marca + nombre), `nombre_catalogo`, `fuente_tipo`
 * (por defecto «fabricante»), `discrepancia`, `color` (si no, el de la tabla
 * de colores del sabor) y `descartar` (el motivo para no darlo de alta).
 *
 * Dos variantes del mismo producto: si una no trae `sabor`, su sabor es el de
 * sus `sabores` («naranja, limón»), si cabe en 60: si no, no habría cómo
 * distinguirlas por el nombre (el selector las distingue por sus sabores).
 */
export function productosDesdeJson(datos: unknown): ProductosLeidos {
  const fuera: ProductosLeidos = { filas: [], derivadas: [], descartados: [], retirados: [], errores: [] };
  const lista = listaDe(datos);
  if (!lista) {
    fuera.errores.push("el fichero no es una lista");
    return fuera;
  }
  // Cuántas filas tiene cada producto del formato nuevo (para el sabor de sus variantes).
  const porProducto = new Map<string, number>();
  for (const e of lista) {
    const p = obj(e);
    const producto = txt(p?.producto);
    if (p && producto && !txt(p.descartar)) porProducto.set(claveDeProducto(p, producto), (porProducto.get(claveDeProducto(p, producto)) ?? 0) + 1);
  }
  const vistas = new Map<string, number>();
  lista.forEach((e, i) => {
    const n = i + 1;
    const p = obj(e);
    if (!p) {
      fuera.errores.push(`#${n}: no es un objeto`);
      return;
    }
    if (txt(p.retirar)) {
      const clave = txt(p.clave);
      if (!clave || !CLAVE.test(clave)) fuera.errores.push(`#${n}: retirar sin una clave que valga`);
      else fuera.retirados.push({ n, clave, motivo: txt(p.retirar)! });
      return;
    }
    const marca = txt(p.marca);
    const producto = txt(p.producto);
    const sabores = saboresDe(p.sabores);
    const variantes = producto ? (porProducto.get(claveDeProducto(p, producto)) ?? 1) : 1;
    // Si no cabe en los 60 del sabor, se queda en null: los sabores siguen en `sabores` y el selector los enseña.
    const unidos = sabores.join(", ");
    const sabor = producto ? (txt(p.sabor) ?? (variantes > 1 && sabores.length > 0 && unidos.length <= 60 ? unidos : null)) : null;
    const nombreOriginal = producto ? nombreDeLaFila(producto, sabor, sabores) : txt(p.nombre);
    const etiqueta = `#${n} ${marca ?? "?"} · ${nombreOriginal ?? "?"}`;
    const descartar = (motivo: string) => fuera.descartados.push({ n, nombre: `${marca ?? "?"} · ${nombreOriginal ?? "?"}`, motivo });
    if (txt(p.descartar)) return descartar(txt(p.descartar)!);
    const tipo = TIPOS[String(p.tipo ?? "").toLowerCase()];
    if (!tipo) return descartar(`«${String(p.tipo)}» no es un producto del catálogo (el agua, la fruta y la meta no tienen medida)`);
    if (!marca || !nombreOriginal) {
      fuera.errores.push(`${etiqueta}: sin marca o sin nombre`);
      return;
    }
    const { ml, g } = unidadDe(p);
    if (ml === null && g === null) return descartar("sin unidad (ni ml ni g): la base la exige");
    const url = txt(p.fuente_url);
    if (!url || !/^https:\/\//.test(url)) return descartar("sin fuente https");
    const sodio = num(p.sodio_mg);
    const nombre = txt(p.nombre_catalogo) ?? nombreOriginal;
    const fila: FilaDeProducto = {
      clave: txt(p.clave) ?? aClave(producto ? `${marca} ${producto} ${sabor ?? ""}` : `${marca} ${nombreOriginal}`),
      marca,
      nombre,
      tipo,
      unidad_ml: ml,
      unidad_g: g,
      hidratos_g: num(p.hidratos_g),
      cafeina_mg: num(p.cafeina_mg),
      sodio_mg: sodio,
      sodio_origen: sodioOrigen(p, sodio),
      verificado: p.verificado === true,
      discrepancia: txt(p.discrepancia),
      fuente_url: url,
      fuente_tipo: deLista(p.fuente_tipo, TIPOS_DE_FUENTE) ?? "fabricante",
      verificado_at: String(txt(p.verificado_at) ?? txt(p.visto) ?? "").slice(0, 10),
      producto,
      sabor,
      sabores,
      color: typeof p.color === "string" && COLOR_HEX.test(p.color) ? p.color : colorDeLaVariante({ nombre, sabor, sabores }),
    };
    const error = errorDeLaFila(fila);
    if (error) {
      fuera.errores.push(`${etiqueta}: ${error}`);
      return;
    }
    const previa = vistas.get(fila.clave);
    if (previa) {
      fuera.errores.push(`${etiqueta}: clave «${fila.clave}» repetida (ya la tiene la #${previa})`);
      return;
    }
    vistas.set(fila.clave, n);
    fuera.filas.push(fila);
    if (!txt(p.clave)) fuera.derivadas.push(fila.clave);
  });
  for (const r of fuera.retirados) {
    if (vistas.has(r.clave)) fuera.errores.push(`#${r.n}: retira «${r.clave}», que es también una fila del fichero (la #${vistas.get(r.clave)})`);
  }
  return fuera;
}

/** Lo que hace falta de una fila que ya está en la base para reconocerla. */
export interface ProductoExistente {
  clave: string;
  marca: string;
  nombre: string;
  producto?: string | null;
  sabor?: string | null;
}

const plano = (s: string | null | undefined) =>
  (s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

/**
 * LA CLAVE ES ESTABLE: una fila cuya clave NO trae el fichero (derivada) y no
 * está en la base, pero que es la misma que una que sí está (la misma marca y
 * el mismo nombre, o el mismo producto y sabor), se queda con la clave de la
 * base. Así el formato nuevo no duplica el catálogo ni rompe los
 * `productos_ref` de las carreras. Una clave que trae el fichero no se toca.
 * Dos filas del fichero no se quedan con la misma clave de la base: la
 * segunda conserva la suya y se avisa.
 */
export function reconciliarClaves(
  leidos: Pick<ProductosLeidos, "filas" | "derivadas">,
  existentes: readonly ProductoExistente[],
): { filas: FilaDeProducto[]; cambiadas: Array<{ de: string; a: string }>; avisos: string[] } {
  const enLaBase = new Set(existentes.map((e) => e.clave));
  const derivadas = new Set(leidos.derivadas);
  const usadas = new Set(leidos.filas.map((f) => f.clave));
  const cambiadas: Array<{ de: string; a: string }> = [];
  const avisos: string[] = [];
  const filas = leidos.filas.map((f) => {
    if (!derivadas.has(f.clave) || enLaBase.has(f.clave)) return f;
    const misma = existentes.find(
      (e) => plano(e.marca) === plano(f.marca) && (plano(e.nombre) === plano(f.nombre) || (!!f.producto && plano(e.producto) === plano(f.producto) && plano(e.sabor) === plano(f.sabor))),
    );
    if (!misma) return f;
    if (usadas.has(misma.clave)) {
      avisos.push(`«${f.clave}» es como «${misma.clave}» de la base, pero esa clave ya la usa otra fila del fichero: se queda la suya`);
      return f;
    }
    usadas.add(misma.clave);
    cambiadas.push({ de: f.clave, a: misma.clave });
    return { ...f, clave: misma.clave };
  });
  return { filas, cambiadas, avisos };
}

/* ── Lo que da la carrera ────────────────────────────────────────────────── */

/** Un puesto que da un producto, según la investigación (los km, para comprobar la ficha; NO se guardan). */
export interface RefDeLaInvestigacion {
  da: string;
  texto_oficial: string;
  /** La clave en `productos_nutricion`; `null` = la organización no dice cuál. */
  producto_clave: string | null;
  certeza: Certeza;
  cafeina: boolean | null;
  km: number[];
}

/** Una ficha del catálogo (clave + edición) y lo que da, con su fuente y su fecha. */
export interface ProductosDeUnaCarrera {
  clave: string;
  edicion: number;
  fuente_url: string;
  verificado_at: string;
  productos: RefDeLaInvestigacion[];
}

export function carrerasDesdeJson(datos: unknown): { carreras: ProductosDeUnaCarrera[]; errores: string[] } {
  const errores: string[] = [];
  const carreras: ProductosDeUnaCarrera[] = [];
  if (!Array.isArray(datos)) return { carreras, errores: ["el fichero no es una lista"] };
  datos.forEach((e, i) => {
    const c = obj(e);
    const clave = txt(c?.clave);
    const edicion = num(c?.edicion);
    const fuente = txt(c?.fuente_url);
    const fecha = txt(c?.verificado_at);
    const etiqueta = `#${i + 1} ${clave ?? "?"}`;
    if (!c || !clave || !edicion || !Number.isInteger(edicion) || !fuente || !/^https:\/\//.test(fuente) || !fecha || !FECHA.test(fecha)) {
      errores.push(`${etiqueta}: falta clave, edición, fuente https o fecha AAAA-MM-DD`);
      return;
    }
    const productos: RefDeLaInvestigacion[] = [];
    for (const [j, x] of (Array.isArray(c.productos) ? c.productos : []).entries()) {
      const r = obj(x);
      const da = txt(r?.da);
      const oficial = txt(r?.texto_oficial);
      const certeza = deLista(r?.certeza, CERTEZAS);
      // La clave tiene que estar (aunque sea null): una errata no puede dejar el puesto sin producto.
      const productoClave = !r || !("producto_clave" in r) ? undefined : r.producto_clave === null ? null : (txt(r.producto_clave) ?? undefined);
      const km = Array.isArray(r?.km) ? (r!.km as unknown[]).map(num) : [];
      if (!r || !da || !oficial || !certeza || productoClave === undefined || km.length === 0 || km.some((k) => k === null || k <= 0)) {
        errores.push(`${etiqueta}, producto ${j + 1}: falta da, texto_oficial, certeza o km`);
        continue;
      }
      if (productoClave !== null && !CLAVE.test(productoClave)) {
        errores.push(`${etiqueta}, producto ${j + 1}: producto_clave «${productoClave}» no vale`);
        continue;
      }
      productos.push({ da, texto_oficial: oficial, producto_clave: productoClave, certeza, cafeina: typeof r.cafeina === "boolean" ? r.cafeina : null, km: (km as number[]).map((k) => Math.round(k * 10) / 10) });
    }
    carreras.push({ clave, edicion, fuente_url: fuente, verificado_at: fecha, productos });
  });
  return { carreras, errores };
}

export interface ProductosRefDeLaFicha {
  /** El `productos_ref` que quedaría en la ficha (lo de otros `da` se conserva). */
  productos_ref: ProductoDeLaCarrera[];
  /** Los `da` que se escriben. */
  escritos: string[];
  /** Por qué un puesto no se toca (km distintos, sin punto, producto que no está). */
  avisos: string[];
}

const mismosKm = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((k, i) => Math.abs(k - b[i]!) < 0.05);

/**
 * El `productos_ref` de UNA ficha con lo de la investigación. `idPorClave`:
 * los ids de `productos_nutricion` que ya existen (un producto que aún no está
 * no se enlaza: se avisa y ese puesto no se toca).
 */
export function productosRefDeLaFicha(
  carrera: ProductosDeUnaCarrera,
  avituallamientos: Avituallamientos | null,
  idPorClave: ReadonlyMap<string, string>,
): ProductosRefDeLaFicha {
  const avisos: string[] = [];
  const nuevos: ProductoDeLaCarrera[] = [];
  const puntos = avituallamientos?.puntos ?? [];
  for (const r of carrera.productos) {
    const suyos = puntos.filter((p) => Array.isArray(p.da) && p.da.includes(r.da));
    if (suyos.length === 0) {
      avisos.push(`«${r.da}»: la ficha no tiene ningún punto que lo dé; no se toca`);
      continue;
    }
    const enLaFicha = [...new Set(suyos.flatMap((p) => kmDelTexto(p.km, null) ?? []))].sort((a, b) => a - b);
    const investigados = [...r.km].sort((a, b) => a - b);
    if (!mismosKm(enLaFicha, investigados)) {
      avisos.push(`«${r.da}»: km de la investigación [${investigados.join(", ")}] ≠ los de la ficha [${enLaFicha.join(", ")}]; no se toca (se corrige la ficha)`);
      continue;
    }
    let id: string | null = null;
    if (r.producto_clave !== null) {
      id = idPorClave.get(r.producto_clave) ?? null;
      if (!id) {
        avisos.push(`«${r.da}»: el producto «${r.producto_clave}» no está en el catálogo; no se enlaza todavía`);
        continue;
      }
    }
    nuevos.push({
      da: r.da,
      texto_oficial: r.texto_oficial,
      producto_id: id,
      certeza: r.certeza,
      cafeina: r.cafeina,
      fuente_url: carrera.fuente_url,
      verificado_at: carrera.verificado_at,
    });
  }
  const escritos = [...new Set(nuevos.map((n) => n.da))];
  const conservados = (Array.isArray(avituallamientos?.productos_ref) ? avituallamientos!.productos_ref : []).filter((p) => !escritos.includes(p.da));
  return { productos_ref: [...conservados, ...nuevos], escritos, avisos };
}
