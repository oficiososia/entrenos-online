/**
 * zonas-de-foco.ts — La ZONA DE FOCO de una casilla del mapa de temporada
 * puede ser UNA o VARIAS («zona 5 y zona 7», el entrenador, 17-oct-2026).
 * Puro.
 *
 * LA FORMA (`ZonasDeFoco`, tipos.ts): una zona se escribe como siempre
 * (`"Z5"`) y dos o más como lista ordenada y sin repetir (`["Z5", "Z7"]`).
 * Así lo guardado con una sola zona —filas, borradores y tests— no cambia de
 * forma, y nadie tiene que convertir nada. En BD (`focus_zone`, texto) varias
 * zonas van unidas por comas («Z5,Z7»: migración
 * 20261017120000_mapa_temporada_varias_zonas).
 *
 * Quien necesite las zonas las pide con `zonasDeFoco` (siempre una lista
 * limpia, acepta cualquiera de las formas); quien escriba, con `zonaDeFoco`.
 *
 * Lo usan `borrador.ts` (textos y `ponerCasilla`), `casillas.ts` (la mezcla
 * del motor: el % de foco se reparte a partes iguales entre las zonas),
 * `avisos.ts`, `casillas-guardadas.ts` (fila ↔ casilla), `borrador-schema.ts`
 * y el editor de la casilla (`components/periodization/mapa-temporada/editor-de-bloque.tsx`).
 */

import { VALID_ZONE_CODES, type ZoneCode } from "@/lib/library/types";

/** Una zona (lo de siempre) o varias, ordenadas y sin repetir. */
export type ZonasDeFoco = ZoneCode | ZoneCode[];

function esZona(v: unknown): v is ZoneCode {
  return typeof v === "string" && (VALID_ZONE_CODES as readonly string[]).includes(v);
}

/**
 * Las zonas de foco como lista limpia (válidas, sin repetir, de Z1 a Z8).
 * Acepta `"Z5"`, `["Z7", "Z5"]` y el texto de la columna («Z5,Z7»); lo que no
 * sea una zona se ignora.
 */
export function zonasDeFoco(v: unknown): ZoneCode[] {
  const crudas: unknown[] = Array.isArray(v) ? v : typeof v === "string" ? v.split(",").map((s) => s.trim()) : [];
  const set = new Set(crudas.filter(esZona));
  return VALID_ZONE_CODES.filter((z) => set.has(z));
}

/** La forma que se guarda en la casilla: ninguna → `null`, una → `"Z5"`, varias → `["Z5", "Z7"]`. */
export function zonaDeFoco(v: unknown): ZonasDeFoco | null {
  const zs = zonasDeFoco(v);
  if (zs.length === 0) return null;
  return zs.length === 1 ? zs[0]! : zs;
}

/** Tocar una zona en el editor: si estaba, se quita; si no, se añade a las que hay. */
export function alternarZonaDeFoco(actual: unknown, z: ZoneCode): ZonasDeFoco | null {
  const zs = zonasDeFoco(actual);
  return zonaDeFoco(zs.includes(z) ? zs.filter((x) => x !== z) : [...zs, z]);
}

/** «Z5» / «Z5 + Z7» — como se lee en la celda y en los textos. `null` sin zona. */
export function textoDeZonasDeFoco(v: unknown): string | null {
  const zs = zonasDeFoco(v);
  return zs.length > 0 ? zs.join(" + ") : null;
}

/** Al texto de `focus_zone`: «Z5», «Z5,Z7» o `null`. */
export function zonaDeFocoAColumna(v: unknown): string | null {
  const zs = zonasDeFoco(v);
  return zs.length > 0 ? zs.join(",") : null;
}
