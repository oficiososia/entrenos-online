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
 * LO QUE DECIDE (y no inventa):
 *   · `chew` → `gominola`, `drink` → `bebida`, `bar` → `barrita`. El agua, la
 *     fruta y la meta no son productos: se descartan con su motivo;
 *   · sin unidad (ni ml ni g) o sin fuente https: se descarta (la base lo
 *     exige); una entrada con `descartar` también, con el motivo que trae;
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
  LIMITES_DEL_PRODUCTO,
  ORIGENES_DEL_SODIO,
  TIPOS_DE_FUENTE,
  type Certeza,
  type OrigenDelSodio,
  type ProductoDeLaCarrera,
  type TipoDeFuente,
  type TipoDeProducto,
} from "./productos";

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
}

export interface ProductosLeidos {
  filas: FilaDeProducto[];
  /** Lo que no es (o no puede ser) un producto del catálogo, con su motivo. */
  descartados: Array<{ n: number; nombre: string; motivo: string }>;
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

/**
 * El fichero de productos de la investigación → filas del catálogo. Cada
 * entrada: `marca`, `nombre`, `tipo`, `unidad: { ml | g }`, `hidratos_g`,
 * `cafeina_mg`, `sodio_mg`, `verificado`, `fuente_url`, `visto` y `nota`; y lo
 * que se decide a mano: `clave` (si no, sale de marca + nombre),
 * `nombre_catalogo`, `sodio_origen`, `fuente_tipo` (por defecto «fabricante»),
 * `discrepancia` y `descartar` (el motivo para no darlo de alta).
 */
export function productosDesdeJson(datos: unknown): ProductosLeidos {
  const fuera: ProductosLeidos = { filas: [], descartados: [], errores: [] };
  if (!Array.isArray(datos)) {
    fuera.errores.push("el fichero no es una lista");
    return fuera;
  }
  const vistas = new Map<string, number>();
  datos.forEach((e, i) => {
    const n = i + 1;
    const p = obj(e);
    if (!p) {
      fuera.errores.push(`#${n}: no es un objeto`);
      return;
    }
    const marca = txt(p.marca);
    const nombreOriginal = txt(p.nombre);
    const etiqueta = `#${n} ${marca ?? "?"} · ${nombreOriginal ?? "?"}`;
    const descartar = (motivo: string) => fuera.descartados.push({ n, nombre: `${marca ?? "?"} · ${nombreOriginal ?? "?"}`, motivo });
    if (txt(p.descartar)) return descartar(txt(p.descartar)!);
    const tipo = TIPOS[String(p.tipo ?? "").toLowerCase()];
    if (!tipo) return descartar(`«${String(p.tipo)}» no es un producto del catálogo (el agua, la fruta y la meta no tienen medida)`);
    if (!marca || !nombreOriginal) {
      fuera.errores.push(`${etiqueta}: sin marca o sin nombre`);
      return;
    }
    const unidad = obj(p.unidad) ?? {};
    const ml = num(unidad.ml);
    const g = num(unidad.g);
    if (ml === null && g === null) return descartar("sin unidad (ni ml ni g): la base la exige");
    const url = txt(p.fuente_url);
    if (!url || !/^https:\/\//.test(url)) return descartar("sin fuente https");
    const sodio = num(p.sodio_mg);
    const fila: FilaDeProducto = {
      clave: txt(p.clave) ?? aClave(`${marca} ${nombreOriginal}`),
      marca,
      nombre: txt(p.nombre_catalogo) ?? nombreOriginal,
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
      verificado_at: String(txt(p.verificado_at) ?? txt(p.visto) ?? ""),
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
  });
  return fuera;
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
