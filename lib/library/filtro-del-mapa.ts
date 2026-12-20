/**
 * EL FILTRO DEL MAPA DE BLOQUES — por zona, por objetivo y «Tiene algo que
 * revisar» (fase 7, 20-dic).
 *
 * Qué hace: lee el filtro de la dirección (`?zona=Z4&objetivo=…&revisar=1`,
 * `filtroDelMapa`), dice si una casilla pasa (`pasaElFiltro`) y escribe la
 * dirección de un filtro cambiado (`hrefDelFiltro`). Vive en la dirección para
 * que el mapa siga siendo un Server Component y que volver atrás desde un
 * bloque deje el filtro como estaba. Puro.
 *
 * Quién lo llama: `app/(app)/library/page.tsx` (lee), `catalog-map.tsx`
 * (filtra) y `components/library/filtros-del-mapa.tsx` (cambia).
 */

import { SCAFFOLD_OBJECTIVES, SCAFFOLD_ZONE_CODES } from "@/lib/library/catalog-scaffold";
import { tieneAlgoQueRevisar } from "@/lib/library/avisos-del-bloque";
import type { CatalogMapCell } from "@/lib/library/catalog-map";

export interface FiltroDelMapa {
  zona: string | null;
  objetivo: string | null;
  revisar: boolean;
}

export const SIN_FILTRO: FiltroDelMapa = { zona: null, objetivo: null, revisar: false };

type Crudo = Record<string, string | string[] | undefined>;

function uno(raw: Crudo, k: string): string {
  const v = raw[k];
  return (Array.isArray(v) ? v[0] : v) ?? "";
}

/** El filtro de la dirección. Lo que no es una zona u objetivo del scaffold se ignora. */
export function filtroDelMapa(raw: Crudo): FiltroDelMapa {
  const zona = uno(raw, "zona").toUpperCase();
  const objetivo = uno(raw, "objetivo");
  return {
    zona: (SCAFFOLD_ZONE_CODES as readonly string[]).includes(zona) ? zona : null,
    objetivo: SCAFFOLD_OBJECTIVES.some((o) => o.code === objetivo) ? objetivo : null,
    revisar: uno(raw, "revisar") === "1",
  };
}

export function hayFiltro(f: FiltroDelMapa): boolean {
  return f.zona !== null || f.objetivo !== null || f.revisar;
}

export function pasaElFiltro(cell: CatalogMapCell, f: FiltroDelMapa): boolean {
  if (f.zona && cell.zone !== f.zona) return false;
  if (f.objetivo && cell.objective.code !== f.objetivo) return false;
  if (f.revisar && !tieneAlgoQueRevisar(cell)) return false;
  return true;
}

/** La dirección de la biblioteca con el filtro cambiado; conserva lo demás (`type`, `disc`…). */
export function hrefDelFiltro(actual: URLSearchParams | string, cambio: Partial<FiltroDelMapa>): string {
  const p = new URLSearchParams(typeof actual === "string" ? actual : actual.toString());
  const poner = (k: string, v: string | null) => (v ? p.set(k, v) : p.delete(k));
  if ("zona" in cambio) poner("zona", cambio.zona ?? null);
  if ("objetivo" in cambio) poner("objetivo", cambio.objetivo ?? null);
  if ("revisar" in cambio) poner("revisar", cambio.revisar ? "1" : null);
  const q = p.toString();
  return q ? `/library?${q}` : "/library";
}
