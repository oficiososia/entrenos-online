import "server-only";

/**
 * Del NOMBRE de un municipio a sus coordenadas (geocoding de Open-Meteo, solo
 * España, coordenadas a 2 decimales ~1 km): el sitio de una cita del grupo al
 * aire libre, para que el cron mire el tiempo a esa hora
 * (`components/grupos/chat/editor-de-cita.tsx`).
 *
 * DEUDA CONOCIDA (11-nov-2026): es el mismo contrato que
 * `entrenos-atleta/lib/meteo/localidad.ts` (`urlGeocoding` + `mapearGeocoding`),
 * que no se pudo hacer espejo en esta tanda porque ese fichero arrastra
 * Overpass y geo y otra sesión trabajaba en `lib/meteo` de Nexo.
 * `geocoding.test.ts` vigila que los parámetros y el filtro coinciden; el paso
 * siguiente es sacar esas dos funciones a un espejo común y borrar esto.
 */

import { claveOpenMeteo, hostOpenMeteo, redondearCoordenada } from "@/lib/meteo/open-meteo";

export interface Municipio {
  nombre: string;
  zona: string | null;
  lat: number;
  lon: number;
}

/** `pais` (ISO 3166-1 alfa-2): España por defecto; el importador del catálogo de carreras pide también las de fuera. */
export function urlGeocoding(texto: string, clave: string | null, pais = "ES"): string {
  const params = new URLSearchParams({ name: texto, count: "8", language: "es", countryCode: pais, format: "json" });
  if (clave) params.set("apikey", clave);
  return `${hostOpenMeteo("geocoding-api", clave)}/v1/search?${params.toString()}`;
}

/** JSON → municipios de ese país (España por defecto; sin repetidos). `null` = forma inesperada. */
export function mapearGeocoding(json: unknown, pais = "ES"): Municipio[] | null {
  if (!json || typeof json !== "object") return null;
  const r = (json as { results?: unknown }).results;
  if (r === undefined) return [];
  if (!Array.isArray(r)) return null;
  const vistos = new Set<string>();
  const fuera: Municipio[] = [];
  for (const x of r as Record<string, unknown>[]) {
    if (x.country_code !== pais || typeof x.name !== "string" || typeof x.latitude !== "number" || typeof x.longitude !== "number") continue;
    const zona = typeof x.admin2 === "string" ? x.admin2 : typeof x.admin1 === "string" ? x.admin1 : null;
    const m = { nombre: x.name, zona, lat: redondearCoordenada(x.latitude), lon: redondearCoordenada(x.longitude) };
    const k = `${m.nombre}|${m.lat}|${m.lon}`;
    if (vistos.has(k)) continue;
    vistos.add(k);
    fuera.push(m);
  }
  return fuera;
}

export async function buscarMunicipios(texto: string): Promise<{ ok: true; municipios: Municipio[] } | { ok: false; error: string }> {
  const t = texto.trim();
  if (t.length < 2 || t.length > 80) return { ok: true, municipios: [] };
  try {
    const r = await fetch(urlGeocoding(t, claveOpenMeteo()), { signal: AbortSignal.timeout(8_000), next: { revalidate: 86_400 } });
    if (!r.ok) return { ok: false, error: `El buscador ha respondido ${r.status}.` };
    const m = mapearGeocoding(await r.json());
    return m ? { ok: true, municipios: m } : { ok: false, error: "El buscador ha devuelto una forma inesperada." };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
