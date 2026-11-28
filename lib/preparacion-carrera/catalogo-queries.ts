/**
 * ORIGINAL; `entrenos-atleta/lib/preparacion-carrera/catalogo-queries.ts` es su
 * ESPEJO idéntico (`npm run espejo:check` del atleta).
 *
 * LEER EL CATÁLOGO COMÚN de carreras (`carreras_catalogo`, migración
 * 20261127100000). Lo lee cualquiera (también sin sesión: es público), así que
 * vale el cliente con sesión de las dos apps y el sin sesión. Lo llaman: el
 * calendario del entrenador (enlazar una carrera suya a su ficha), la pantalla
 * de la carrera de Nexo y, cuando exista, la página pública.
 *
 * Sin la migración aplicada (la tabla no existe): `{ ok: false, sinActivar:
 * true }`, nunca «no hay carreras» — un vacío es «no hay nada», no «no lo sé».
 *
 * LA LOGÍSTICA (`carreras_catalogo.logistica`) y EL ENTORNO (`carreras_entorno`)
 * llegan con la migración del 28-nov, que puede aplicarse después que la del
 * catálogo. Por eso la logística se pide aparte: si la columna aún no existe,
 * se vuelve a pedir sin ella (la carrera sale con `logistica: null`, nunca
 * «sin activar» por culpa de una columna nueva). `leerEntornoDeLaCarrera` lo
 * lee cualquiera, como el catálogo (lo llaman los generadores del informe).
 */
import { esChatSinActivar as esSinActivar } from "@/lib/grupo-chat/contrato";

import { desdeLaMejorReferencia, filasDeLaUltimaCarga, lugarDeFila, TABLA_DEL_ENTORNO, type LugarDelEntorno } from "./entorno-del-informe";
import { COLUMNA_LOGISTICA, COLUMNAS_CATALOGO, entradaDelCatalogoDeFila, TABLAS_PREPARAR, type EntradaDelCatalogo } from "./modelo";

export interface ClienteDelCatalogo {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (tabla: string) => any;
}

export type LecturaDelCatalogo<T> = { ok: true; datos: T } | { ok: false; sinActivar: boolean };

export interface FiltroDelCatalogo {
  /** Vocabulario de `carreras.deporte` («run», «triathlon»…). */
  deporte?: string;
  /** Solo las de esta fecha en adelante (AAAA-MM-DD). Las sin fecha, fuera. */
  desde?: string;
  /** Solo las de antes de esta fecha (AAAA-MM-DD). */
  hasta?: string;
  edicion?: number;
}

type Respuesta = { data: unknown; error: { code?: string; message?: string } | null };

/** ¿Falta solo la columna `logistica` (la migración del 28-nov sin aplicar)? */
const faltaLaLogistica = (e: Respuesta["error"]) => !!e && /logistica/i.test(e.message ?? "") && (e.code === "42703" || /does not exist/i.test(e.message ?? ""));

/** Pide con la logística; si la columna aún no existe, otra vez sin ella. */
async function conLogistica(pedir: (columnas: string) => PromiseLike<Respuesta>): Promise<Respuesta> {
  const r = await pedir(`${COLUMNAS_CATALOGO}, ${COLUMNA_LOGISTICA}`);
  return faltaLaLogistica(r.error) ? pedir(COLUMNAS_CATALOGO) : r;
}

/** Las entradas del catálogo, por fecha. PostgREST corta en 1.000 filas: el catálogo tiene ~140. */
export async function leerCatalogo(
  cliente: ClienteDelCatalogo,
  filtro: FiltroDelCatalogo = {},
): Promise<LecturaDelCatalogo<EntradaDelCatalogo[]>> {
  try {
    const { data, error } = await conLogistica((columnas) => {
      let consulta = cliente.from(TABLAS_PREPARAR.catalogo).select(columnas);
      if (filtro.deporte) consulta = consulta.eq("deporte", filtro.deporte);
      if (filtro.edicion) consulta = consulta.eq("edicion", filtro.edicion);
      if (filtro.desde) consulta = consulta.gte("fecha", filtro.desde);
      if (filtro.hasta) consulta = consulta.lt("fecha", filtro.hasta);
      return consulta.order("fecha", { ascending: true, nullsFirst: false }).order("clave");
    });
    if (error) {
      if (!esSinActivar(error)) console.error("[preparacion.catalogo.leer]", error.code, error.message);
      return { ok: false, sinActivar: esSinActivar(error) };
    }
    return { ok: true, datos: ((data ?? []) as Array<Record<string, unknown>>).map(entradaDelCatalogoDeFila) };
  } catch (e) {
    console.error("[preparacion.catalogo.leer]", e);
    return { ok: false, sinActivar: false };
  }
}

/** Una entrada por id; `datos: null` si no existe o no es visible para quien lee. */
export async function leerEntradaDelCatalogo(
  cliente: ClienteDelCatalogo,
  id: string,
): Promise<LecturaDelCatalogo<EntradaDelCatalogo | null>> {
  try {
    const { data, error } = await conLogistica((columnas) => cliente.from(TABLAS_PREPARAR.catalogo).select(columnas).eq("id", id).maybeSingle());
    if (error) {
      if (!esSinActivar(error)) console.error("[preparacion.catalogo.una]", error.code, error.message);
      return { ok: false, sinActivar: esSinActivar(error) };
    }
    return { ok: true, datos: data ? entradaDelCatalogoDeFila(data as Record<string, unknown>) : null };
  } catch (e) {
    console.error("[preparacion.catalogo.una]", e);
    return { ok: false, sinActivar: false };
  }
}

/**
 * La edición más próxima (de hoy en adelante) de una carrera por su `clave`
 * («maraton-sevilla», «im-barcelona»): la URL de la página pública. `datos:
 * null` si no hay ninguna visible por venir.
 */
export async function leerEntradaPorClave(
  cliente: ClienteDelCatalogo,
  clave: string,
  hoy: string,
): Promise<LecturaDelCatalogo<EntradaDelCatalogo | null>> {
  try {
    const { data, error } = await conLogistica((columnas) =>
      cliente.from(TABLAS_PREPARAR.catalogo).select(columnas).eq("clave", clave).gte("fecha", hoy).order("fecha", { ascending: true }).limit(1),
    );
    if (error) {
      if (!esSinActivar(error)) console.error("[preparacion.catalogo.clave]", error.code, error.message);
      return { ok: false, sinActivar: esSinActivar(error) };
    }
    const fila = ((data ?? []) as Array<Record<string, unknown>>)[0];
    return { ok: true, datos: fila ? entradaDelCatalogoDeFila(fila) : null };
  } catch (e) {
    console.error("[preparacion.catalogo.clave]", e);
    return { ok: false, sinActivar: false };
  }
}

/**
 * Los lugares de OpenStreetMap alrededor de una carrera del catálogo, todos
 * los tipos, por distancia. La tabla guarda como mucho unos 150 por carrera
 * y carga: el tope de 1.000 de PostgREST no se toca. Solo la ÚLTIMA carga de
 * cada tipo y, si ya hay filas medidas desde la salida, sin las de la sede
 * (`filasDeLaUltimaCarga`, `desdeLaMejorReferencia`). Sin la tabla, `sinActivar`.
 */
export async function leerEntornoDeLaCarrera(cliente: ClienteDelCatalogo, catalogoId: string): Promise<LecturaDelCatalogo<LugarDelEntorno[]>> {
  try {
    const { data, error } = await cliente.from(TABLA_DEL_ENTORNO).select("*").eq("carrera_id", catalogoId).order("distancia_m", { ascending: true }).limit(1000);
    if (error) {
      if (!esSinActivar(error)) console.error("[preparacion.entorno.leer]", error.code, error.message);
      return { ok: false, sinActivar: esSinActivar(error) };
    }
    const filas = filasDeLaUltimaCarga((data ?? []) as Array<Record<string, unknown>>);
    const lugares = desdeLaMejorReferencia(filas.map(lugarDeFila).filter((x): x is LugarDelEntorno => x !== null));
    return { ok: true, datos: lugares };
  } catch (e) {
    console.error("[preparacion.entorno.leer]", e instanceof Error ? e.message : "error");
    return { ok: false, sinActivar: false };
  }
}
