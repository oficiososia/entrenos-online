/**
 * EL EDITOR DE UNA BIBLIOTECA DE IDEAS DE HIDRATOS, LO PURO (PLAN-INTEGRACION-PABLO §4 A5).
 *
 * Lo que la pantalla `/competiciones/hidratos/[id]` hace con el borrador SIN red:
 *   · los nombres de los momentos (el enum cerrado `MOMENTOS`, X3);
 *   · una ración nueva desde una fila de USDA (`racionDeUsda`) o «según etiqueta»
 *     (`racionSegunEtiqueta`): clave única, ración por defecto de ~30 g de hidratos y el texto
 *     con su marcador («{x} g de …»). Nunca un producto del catálogo (decisión 6 del dueño);
 *   · los GRAMOS los calcula el código: `hidratosDe` del motor (carga-de-hidratos.ts), la
 *     ración en su `fija` y la idea como suma;
 *   · quitar una ración de la biblioteca y de sus ideas;
 *   · la VISTA PREVIA: la tabla de la carga de una carrera de muestra con esta biblioteca,
 *     con el código del motor y del informe (`aParametros` → `planDelInforme` →
 *     `seccionDeLaCarga`): la misma tabla que verá el atleta;
 *   · el filtro de la búsqueda de alimentos (con y sin tildes, español o inglés), que usa la
 *     action `buscarAlimentosAction`.
 *
 * Puro. Lo usan `editor-de-biblioteca.tsx`, `editor-de-idea.tsx`, `vista-previa.tsx` y
 * `app/(app)/competiciones/hidratos/actions.ts`.
 */

import { aParametros } from "@/lib/preparacion-carrera/bibliotecas/a-parametros";
import { MOMENTOS, TOPES, type AlimentoDeLaBiblioteca, type Biblioteca, type Momento } from "@/lib/preparacion-carrera/bibliotecas/biblioteca";
import { hidratosDe } from "@/lib/preparacion-carrera/carga-de-hidratos";
import { seccionDeLaCarga, type SeccionDeLaCarga } from "@/lib/preparacion-carrera/informe";
import { planDelInforme } from "@/lib/preparacion-carrera/plan";
import type { EntradaDeLasReglas, ParametrosDelEntrenador, RacionDeHidratos } from "@/lib/preparacion-carrera/reglas";

export const NOMBRE_DEL_MOMENTO: Record<Momento, string> = {
  desayuno: "Desayuno",
  media_manana: "Media mañana",
  comida: "Comida",
  merienda: "Merienda",
  cena: "Cena",
  desayuno_d0: "Desayuno del día D",
  desayuno_d0_liquido: "Desayuno del día D, líquido",
  despues_de_meta: "Después de meta",
};

export const ORDEN_DE_LOS_MOMENTOS: readonly Momento[] = MOMENTOS;

/** Una fila de `alimentos_de_referencia` (migración 53), lo que devuelve la búsqueda. */
export interface AlimentoDeReferencia {
  fdc_id: number;
  conjunto: string;
  nombre_es: string;
  nombre_en: string;
  categoria: string;
  hidratos_100: number;
  fibra_alta: boolean;
  unidad: "g" | "ml";
}

/** Una ración escrita a mano copiando el envase. */
export interface DatosDeLaEtiqueta {
  nombre: string;
  hidratos_100: number;
  unidad: "g" | "ml" | "pieza";
  g_por_pieza?: number;
}

/* ── Texto ───────────────────────────────────────────────────────────────── */

/** NFKD, sin tildes y en minúsculas (como compara el validador). */
export const sinTildes = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

/** «Arroz blanco, grano largo» → «arroz blanco, grano largo»: sin cifras (las pone el código) ni llaves. */
function nombreParaElTexto(nombre: string): string {
  const limpio = nombre
    .replace(/[{}®™©%]/g, "")
    .replace(/\p{Nd}+(?:[.,]\p{Nd}+)?/gu, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.;)])/g, "$1")
    .replace(/[,;(\s]+$/g, "")
    .trim();
  const corto = limpio.slice(0, TOPES.texto - 12).trim();
  return corto.charAt(0).toLowerCase() + corto.slice(1);
}

/** Lo que se lee de una ración en una idea: «arroz blanco (peso en crudo)», «un plátano mediano». */
export function nombreCorto(a: Pick<AlimentoDeLaBiblioteca, "texto" | "texto_una" | "unidad">): string {
  if (a.unidad === "pieza" && a.texto_una) return a.texto_una;
  return a.texto
    .replace(/\{[xn]\}\s*(?:(?:g|ml)\b\s*)?(?:de\s+)?/u, "")
    .trim();
}

/** Una clave nueva (minúsculas, cifras y «_», hasta `TOPES.clave`) que no esté en `existentes`. */
export function claveNueva(nombre: string, existentes: Iterable<string>): string {
  const usadas = new Set(existentes);
  const base =
    sinTildes(nombre)
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, TOPES.clave - 3)
      .replace(/_+$/g, "") || "racion";
  if (!usadas.has(base)) return base;
  for (let i = 2; i < 1000; i++) {
    const c = `${base}_${i}`;
    if (!usadas.has(c)) return c;
  }
  return `${base}_${Date.now() % 1000}`;
}

/* ── Raciones nuevas ─────────────────────────────────────────────────────── */

/** Los hidratos de una ración por defecto (lo que da un ejemplo legible en una comida). */
const HIDRATOS_POR_DEFECTO = 30;
const redondearA = (x: number, paso: number) => Math.max(paso, Math.round(x / paso) * paso);

/** fija · paso · tope para g o ml, a partir de los hidratos por 100 (dentro de los topes del validador). */
function cantidadesPorPeso(h100: number, unidad: "g" | "ml"): Pick<AlimentoDeLaBiblioteca, "fija" | "paso" | "tope"> {
  const paso = unidad === "ml" ? 50 : h100 >= 40 ? 10 : 25;
  const cruda = h100 > 0 ? (HIDRATOS_POR_DEFECTO * 100) / h100 : 100;
  const fija = Math.min(TOPES.g_o_ml / 2, redondearA(cruda, paso));
  const tope = Math.min(TOPES.g_o_ml, paso * TOPES.pasos, Math.max(fija * 2, paso * 4));
  return { fija, paso, tope };
}

/** Una ración desde una fila de USDA: el texto «{x} g de …» con nuestro nombre en español. */
export function racionDeUsda(f: AlimentoDeReferencia, existentes: Iterable<string>): AlimentoDeLaBiblioteca {
  const nombre = nombreParaElTexto(f.nombre_es) || "alimento";
  return {
    clave: claveNueva(f.nombre_es, existentes),
    hidratos_100: Number(f.hidratos_100),
    unidad: f.unidad,
    ...cantidadesPorPeso(Number(f.hidratos_100), f.unidad),
    texto: `{x} ${f.unidad} de ${nombre}`,
    usda: { fdc_id: f.fdc_id, conjunto: f.conjunto, nombre_en: f.nombre_en.slice(0, TOPES.nombre_en) },
  };
}

/** Una ración «según etiqueta» (genérica: sin marca; lo comprueba el validador). */
export function racionSegunEtiqueta(d: DatosDeLaEtiqueta, existentes: Iterable<string>): AlimentoDeLaBiblioteca {
  const nombre = nombreParaElTexto(d.nombre) || "alimento";
  const clave = claveNueva(d.nombre, existentes);
  if (d.unidad === "pieza") {
    const g = d.g_por_pieza ?? 0;
    const porPieza = (g * d.hidratos_100) / 100;
    const fija = porPieza > 0 ? Math.min(TOPES.piezas, Math.max(1, Math.round(HIDRATOS_POR_DEFECTO / porPieza))) : 1;
    return {
      clave,
      hidratos_100: d.hidratos_100,
      unidad: "pieza",
      g_por_pieza: g,
      fija,
      paso: 1,
      tope: Math.min(TOPES.piezas, Math.max(fija * 2, 3)),
      texto: `{n} unidades de ${nombre}`,
      texto_una: `una unidad de ${nombre}`,
      segun_etiqueta: true,
    };
  }
  return { clave, hidratos_100: d.hidratos_100, unidad: d.unidad, ...cantidadesPorPeso(d.hidratos_100, d.unidad), texto: `{x} ${d.unidad} de ${nombre}`, segun_etiqueta: true };
}

/* ── Gramos (el código del motor) ────────────────────────────────────────── */

const comoRacion = (a: AlimentoDeLaBiblioteca) => a as unknown as RacionDeHidratos;

/** Los gramos de hidratos de una ración en su `fija`, a 1 g; null si sus cifras aún no valen. */
export function gramosDeLaRacion(a: AlimentoDeLaBiblioteca): number | null {
  const g = hidratosDe(comoRacion(a), a.fija);
  return Number.isFinite(g) && g >= 0 ? Math.round(g) : null;
}

/** Los gramos de una idea con cada ración en su `fija` (la primera es la que el motor ajusta). */
export function gramosDeLaIdea(idea: readonly string[], alimentos: readonly AlimentoDeLaBiblioteca[]): number | null {
  let total = 0;
  for (const c of idea) {
    const a = alimentos.find((x) => x.clave === c);
    const g = a ? gramosDeLaRacion(a) : null;
    if (g === null) return null;
    total += g;
  }
  return total;
}

/* ── Cambios en el borrador ──────────────────────────────────────────────── */

/** Quita una ración de la biblioteca y de cada idea; una idea que se queda vacía se va. */
export function quitarRacion(b: Biblioteca, clave: string): Biblioteca {
  const plantillas = Object.fromEntries(
    Object.entries(b.plantillas).map(([m, ideas]) => [m, (ideas ?? []).map((i) => i.filter((c) => c !== clave)).filter((i) => i.length > 0)]),
  ) as Biblioteca["plantillas"];
  return { alimentos: b.alimentos.filter((a) => a.clave !== clave), plantillas };
}

/** Pone (o quita, con null) la idea `j` de un momento; `j` = -1 añade. Después de meta, sin ideas, desaparece. */
export function ponerIdea(b: Biblioteca, momento: Momento, j: number, idea: string[] | null): Biblioteca {
  const ideas = [...(b.plantillas[momento] ?? [])];
  if (idea === null) ideas.splice(j, 1);
  else if (j < 0 || j >= ideas.length) ideas.push(idea);
  else ideas[j] = idea;
  const plantillas = { ...b.plantillas, [momento]: ideas };
  if (momento === "despues_de_meta" && ideas.length === 0) delete plantillas.despues_de_meta;
  return { ...b, plantillas };
}

/** Las raciones que ninguna idea usa (se pueden quitar sin tocar ninguna idea). */
export function racionesSinUsar(b: Biblioteca): Set<string> {
  const usadas = new Set(Object.values(b.plantillas).flatMap((ideas) => (ideas ?? []).flat()));
  return new Set(b.alimentos.map((a) => a.clave).filter((c) => !usadas.has(c)));
}

/* ── La vista previa ─────────────────────────────────────────────────────── */

export interface MuestraDeCarrera {
  clave: string;
  etiqueta: string;
  distancia: string;
  deporte: string;
  hora_salida: string;
  tiempo_objetivo_min: number;
}

/** Tres carreras de muestra: salida de mañana, de tarde y un triatlón largo de madrugada. */
export const MUESTRAS_DE_CARRERA: readonly MuestraDeCarrera[] = [
  { clave: "maraton", etiqueta: "Maratón · 08:30 · 3 h 45 min", distancia: "marathon", deporte: "run", hora_salida: "08:30", tiempo_objetivo_min: 225 },
  { clave: "media_tarde", etiqueta: "Media maratón · 18:00 · 1 h 50 min", distancia: "half_marathon", deporte: "run", hora_salida: "18:00", tiempo_objetivo_min: 110 },
  { clave: "medio_ironman", etiqueta: "Medio Ironman · 07:00 · 5 h 30 min", distancia: "70.3", deporte: "triathlon", hora_salida: "07:00", tiempo_objetivo_min: 330 },
];

const FECHA_DE_MUESTRA = "2027-03-14";
const HOY_DE_MUESTRA = "2027-01-10";

/**
 * La sección «Tu carga de hidratos» de una carrera de muestra (adulto) con ESTA biblioteca, ya
 * validada: el mismo camino que el informe (`planDelInforme` con la copia en los parámetros y
 * `seccionDeLaCarga`). Null si no hay sección.
 */
export function vistaPrevia(b: Biblioteca, muestra: MuestraDeCarrera): SeccionDeLaCarga | null {
  const e: EntradaDeLasReglas = {
    distancia: muestra.distancia,
    deporte: muestra.deporte,
    fecha: FECHA_DE_MUESTRA,
    hora_salida: muestra.hora_salida,
    metros: { natacion: null, bici: null, carrera: null },
    puntos: [],
    respuestas: { tiempo_objetivo_min: muestra.tiempo_objetivo_min },
    clima: null,
    adulto: true,
    hoy: HOY_DE_MUESTRA,
    parametros: aParametros(b) as unknown as ParametrosDelEntrenador,
  };
  return seccionDeLaCarga(planDelInforme(e), FECHA_DE_MUESTRA);
}

/* ── La búsqueda de alimentos ────────────────────────────────────────────── */

/** Lo escrito, limpio para la consulta (sin los caracteres que rompen el filtro de PostgREST); null si no hay qué buscar. */
export function textoDeLaBusqueda(q: string): string | null {
  const t = q
    .replace(/[%_*,()"'\\.:]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
  return t.length >= 2 ? t : null;
}

/** El patrón de `ilike` para el nombre en español: cada vocal vale con o sin tilde (`_`); lo demás, tal cual. */
export const patronSinTildes = (t: string) => `%${t.toLowerCase().replace(/[aeiouáéíóúàèìòùäëïöü]/g, "_")}%`;

/** ¿Casa la fila con lo escrito? Cada palabra, sin tildes, en el nombre en español o en inglés. */
export function casaConLaBusqueda(f: Pick<AlimentoDeReferencia, "nombre_es" | "nombre_en">, t: string): boolean {
  const es = sinTildes(f.nombre_es);
  const en = sinTildes(f.nombre_en);
  return sinTildes(t)
    .split(" ")
    .filter(Boolean)
    .every((p) => es.includes(p) || en.includes(p));
}

/** Primero lo que empieza por lo escrito (en español), luego lo más corto. */
export function ordenarResultados<T extends Pick<AlimentoDeReferencia, "nombre_es">>(filas: T[], t: string): T[] {
  const q = sinTildes(t);
  const peso = (f: T) => (sinTildes(f.nombre_es).startsWith(q) ? 0 : sinTildes(f.nombre_es).includes(q) ? 1 : 2);
  return [...filas].sort((a, b) => peso(a) - peso(b) || a.nombre_es.length - b.nombre_es.length || a.nombre_es.localeCompare(b.nombre_es, "es"));
}

/* ── La unidad de una ración ─────────────────────────────────────────────── */

/**
 * Cambia la unidad de una ración y deja sus textos y cantidades coherentes con ella: el
 * marcador (`{x}` en g y ml, `{n}` en piezas), `g_por_pieza` solo en piezas, `texto_una`
 * solo en piezas y `texto_fija` solo en g y ml.
 */
export function cambiarUnidad(a: AlimentoDeLaBiblioteca, unidad: AlimentoDeLaBiblioteca["unidad"]): AlimentoDeLaBiblioteca {
  if (a.unidad === unidad) return a;
  const nombre = nombreCorto({ ...a, texto_una: undefined });
  const { g_por_pieza: _g, texto_una: _u, texto_fija: _f, ...resto } = a;
  void _g;
  void _u;
  void _f;
  if (unidad === "pieza") {
    return { ...resto, unidad, g_por_pieza: 50, fija: 1, paso: 1, tope: 3, texto: `{n} unidades de ${nombre}`, texto_una: `una unidad de ${nombre}` } as AlimentoDeLaBiblioteca;
  }
  return { ...resto, unidad, ...cantidadesPorPeso(a.hidratos_100, unidad), texto: `{x} ${unidad} de ${nombre}` } as AlimentoDeLaBiblioteca;
}

/** Dónde dice un motivo del validador, en palabras de la pantalla. */
export function lugarDelMotivo(donde: string, b: Biblioteca): string {
  const al = /^alimentos\[(\d+)\]/.exec(donde);
  if (al) {
    const a = b.alimentos[Number(al[1])];
    return a && typeof a.texto === "string" ? nombreCorto(a) || `Ración ${Number(al[1]) + 1}` : `Ración ${Number(al[1]) + 1}`;
  }
  const pl = /^plantillas\.([a-z_0-9]+)(?:\[(\d+)\])?/.exec(donde);
  if (pl) {
    const m = NOMBRE_DEL_MOMENTO[pl[1] as Momento] ?? pl[1]!;
    return pl[2] !== undefined ? `${m}, idea ${Number(pl[2]) + 1}` : m;
  }
  return "Biblioteca";
}
