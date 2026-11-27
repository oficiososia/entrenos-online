/**
 * LAS COORDENADAS DE LA SEDE de cada carrera del catálogo (`lat`/`lon`, para
 * la previsión de la D-7): del nombre de la ciudad, con el geocoding de
 * Open-Meteo que ya usa el proyecto (`lib/meteo/geocoding.ts`; sus datos son
 * de GeoNames, CC BY 4.0). Puro: la red la pone quien llama
 * (`scripts/importar-catalogo-carreras.ts --coordenadas`).
 *
 * LICENCIA: el geocoding GRATUITO de Open-Meteo es solo para uso NO comercial;
 * con la clave de pago (`OPEN_METEO_API_KEY`, host `customer-…`) sí vale.
 * Por eso el importador se niega sin clave (`puedeGeocodificar`).
 *
 * Elección: entre los resultados del país, el que cae en su provincia si la
 * hay; si no, el primero (Open-Meteo los da por población). La sede real (un
 * puerto, una playa) puede estar a unos km del centro: para una previsión con
 * rejilla de ~7 km, basta.
 */

import { mapearGeocoding, urlGeocoding, type Municipio } from "@/lib/meteo/geocoding";

/** El país del catálogo (como lo escriben los ficheros) → ISO 3166-1 alfa-2. */
export const PAIS_ISO: Record<string, string> = {
  España: "ES",
  Francia: "FR",
  Alemania: "DE",
  Italia: "IT",
  "Reino Unido": "GB",
  Polonia: "PL",
  Austria: "AT",
  Portugal: "PT",
  "Países Bajos": "NL",
  Dinamarca: "DK",
  Suecia: "SE",
  Suiza: "CH",
  Estonia: "EE",
  Bélgica: "BE",
  Serbia: "RS",
  Croacia: "HR",
  Grecia: "GR",
  Chequia: "CZ",
  Luxemburgo: "LU",
  Rumanía: "RO",
  Turquía: "TR",
  Eslovaquia: "SK",
  Finlandia: "FI",
};

const sinTildes = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export function puedeGeocodificar(clave: string | null): { ok: true } | { ok: false; motivo: string } {
  return clave
    ? { ok: true }
    : { ok: false, motivo: "Sin OPEN_METEO_API_KEY: el geocoding gratuito de Open-Meteo es solo NO comercial. Pon la clave de pago o rellena lat/lon a mano." };
}

/** La URL para la ciudad de una carrera (null si el país no está en la tabla). */
export function urlDeLaSede(ciudad: string, pais: string, clave: string | null): string | null {
  const iso = PAIS_ISO[pais];
  return iso ? urlGeocoding(ciudad, clave, iso) : null;
}

/** De la respuesta al municipio elegido (o null). */
export function elegirSede(json: unknown, pais: string, provincia: string | null): Municipio | null {
  const iso = PAIS_ISO[pais];
  if (!iso) return null;
  const lista = mapearGeocoding(json, iso);
  if (!lista || lista.length === 0) return null;
  if (provincia) {
    const p = sinTildes(provincia);
    const enSuProvincia = lista.find((m) => m.zona && sinTildes(m.zona).includes(p));
    if (enSuProvincia) return enSuProvincia;
  }
  return lista[0]!;
}
