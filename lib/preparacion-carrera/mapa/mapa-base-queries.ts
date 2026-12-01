/**
 * LEER LO DEL MAPA de una carrera del catálogo (MAPA-RECORRIDO.md §1): su
 * `extra` (de donde salen la línea, `lineasDelMapaDe`, y el perfil, `altimetriaDe`) y
 * su `mapa_base` (la que escribe `scripts/catalogo/perfiles-de-desnivel.ts --apply`),
 * para pintar una hoja. Solo SELECT de UNA fila, con el cliente de quien llama (la
 * sesión y la RLS de siempre: `carreras_catalogo_leer`). Lo llaman la guía
 * (`guia-de-la-version.ts`), las páginas del A4 personal y las de Nexo.
 *
 * Un fallo NO tumba la hoja: sin base, «El recorrido» sale como antes. Si la columna
 * aún no existe (la migración 38 sin pegar), se lee `extra` y la base queda en `null`.
 *
 * ESPEJO idéntico en entrenos-atleta.
 */
import type { ClienteDelCatalogo } from "../catalogo-queries";
import { TABLAS_PREPARAR, type InformeDeCarrera } from "../modelo";

import { mapaBaseDe, type MapaBaseDeLaCarrera } from "./base";
import { mapasDelInforme, type PlanoParaPintar } from "./plano";

/** La columna (migración `docs/entregables/aplicar-en-supabase/38-mapa-base.sql`). */
export const COLUMNA_DEL_MAPA_BASE = "mapa_base";

export interface LoDelMapa {
  extra: Record<string, unknown> | null;
  mapaBase: MapaBaseDeLaCarrera | null;
  error: string | null;
}

export async function leerLoDelMapa(cliente: ClienteDelCatalogo, clave: string, edicion: number): Promise<LoDelMapa> {
  const pedir = (columnas: string) => cliente.from(TABLAS_PREPARAR.catalogo).select(columnas).eq("clave", clave).eq("edicion", edicion).maybeSingle();
  let { data, error } = await pedir(`extra, ${COLUMNA_DEL_MAPA_BASE}`);
  if (error && (error.code === "42703" || /mapa_base/i.test(error.message ?? ""))) ({ data, error } = await pedir("extra"));
  if (error) return { extra: null, mapaBase: null, error: `${error.code ?? ""} ${error.message ?? ""}`.trim() };
  const fila = (data ?? null) as Record<string, unknown> | null;
  const extra = fila && fila.extra && typeof fila.extra === "object" && !Array.isArray(fila.extra) ? (fila.extra as Record<string, unknown>) : null;
  return { extra, mapaBase: mapaBaseDe(fila?.[COLUMNA_DEL_MAPA_BASE]), error: null };
}

/**
 * Los mapas de un informe personal (el A4 del entrenador y Nexo): lee lo del catálogo
 * de SU carrera y edición y los arma (`mapasDelInforme`). Sin base o con un fallo de
 * lectura, ninguno: el informe sale como antes.
 */
export async function leerMapasDelInforme(cliente: ClienteDelCatalogo, o: Omit<Parameters<typeof mapasDelInforme>[0], "extra" | "mapaBase"> & { clave: string; edicion: number }): Promise<PlanoParaPintar[]> {
  try {
    const r = await leerLoDelMapa(cliente, o.clave, o.edicion);
    if (r.error || !r.mapaBase) return [];
    return mapasDelInforme({ ...o, extra: r.extra, mapaBase: r.mapaBase });
  } catch {
    return [];
  }
}

/**
 * Los mapas de un informe ya entregado o en revisión, de su fila (`entradas.carrera`, la
 * foto; `cifras.plan.triatlon`; `cifras.avituallamientos`; `entradas.entorno`). Lo
 * llaman las páginas de Nexo que pintan `InformeImpreso` y la pestaña «Nexo» de la
 * revisión del entrenador.
 */
export async function leerMapasDeLaFila(cliente: ClienteDelCatalogo, informe: Pick<InformeDeCarrera, "entradas" | "cifras">): Promise<PlanoParaPintar[]> {
  const o = entradaDeLosMapasDeLaFila(informe);
  return o ? leerMapasDelInforme(cliente, o) : [];
}

/** Lo que piden los mapas de un informe, de su fila (sin `extra` ni base: eso es del catálogo). null sin carrera. */
export function entradaDeLosMapasDeLaFila(informe: Pick<InformeDeCarrera, "entradas" | "cifras">): (Omit<Parameters<typeof mapasDelInforme>[0], "extra" | "mapaBase"> & { clave: string; edicion: number }) | null {
  const carrera = informe.entradas.carrera;
  if (!carrera) return null;
  return {
    clave: carrera.clave,
    edicion: carrera.edicion,
    triatlon: !!informe.cifras?.plan?.triatlon,
    logistica: carrera.logistica,
    recorrido: carrera.recorrido,
    avituallamientos: informe.cifras?.avituallamientos ?? null,
    lugares: informe.entradas.entorno?.lugares ?? null,
    ritmo: informe.cifras?.plan?.ritmo ?? null,
    parametros: informe.entradas.parametros ?? null,
  };
}
