/**
 * LAS COORDENADAS DE LA SEDE de cada carrera del catálogo (`lat`/`lon`, para
 * la previsión de la D-7): del nombre de la ciudad. Puro: la red la pone quien
 * llama (`scripts/importar-catalogo-carreras.ts --coordenadas`). Dos fuentes:
 *
 *   · OpenStreetMap (Nominatim), la de por defecto: gratis y válida para uso
 *     comercial (datos ODbL; las coordenadas solo se usan dentro, para pedir
 *     la previsión, no se publican como mapa). Su política: como mucho una
 *     petición por segundo, un User-Agent que diga quién llama, y nada de
 *     cargas masivas repetidas: es una carga puntual de ~140 sedes.
 *   · Open-Meteo, solo con la clave de pago (`OPEN_METEO_API_KEY`, host
 *     `customer-…`): su geocoding GRATUITO es solo para uso NO comercial.
 *
 * Elección: de los resultados del país, una POBLACIÓN (nunca el centro de una
 * provincia o comunidad), la que cae en su provincia si la hay; si no, la
 * primera. La sede real (un puerto, una playa) puede estar a unos km del
 * centro: para una previsión con rejilla de ~7 km, basta.
 *
 * Y LA SALIDA Y LA META (`logistica.salida/meta.lugar`, para medir el entorno
 * desde donde se corre: DISENO-chatbot-y-entorno.md §7.1): con Nominatim, el
 * lugar + la ciudad, y solo si cae a menos de `LUGAR_MAXIMO_DE_LA_SEDE_M` de
 * la sede (`elegirLugarOsm`).
 */

import { distanciaM } from "@/lib/actividades/traza";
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

/** Con la clave de pago, Open-Meteo; sin ella, OpenStreetMap (el gratuito de Open-Meteo no es comercial). */
export function fuenteDeCoordenadas(clave: string | null): "open-meteo" | "osm" {
  return clave ? "open-meteo" : "osm";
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

// ── OpenStreetMap (Nominatim) ───────────────────────────────────────────────

export const NOMINATIM_USER_AGENT = "entrenos-catalogo-carreras/1.0 (carga puntual de sedes; contacto vía github)";
/** Su política: como mucho 1 petición por segundo. */
export const NOMINATIM_PAUSA_MS = 1100;

/** Lo que es una población (no una provincia, comunidad o país). */
const ES_POBLACION = new Set([
  "city", "town", "village", "hamlet", "municipality", "suburb", "quarter", "neighbourhood",
  "borough", "city_district", "locality", "isolated_dwelling",
]);

export interface SedeOsm extends Municipio {
  /** true = cae donde dice la ficha (su provincia o lo que va entre paréntesis); false = no; null = no hay con qué comprobarla. */
  enSuZona: boolean | null;
}

/** La búsqueda de la ciudad (con su provincia si la hay); null si el país no está en la tabla. */
export function urlNominatim(ciudad: string, provincia: string | null, pais: string): string | null {
  const iso = PAIS_ISO[pais];
  if (!iso) return null;
  const params = new URLSearchParams({
    q: provincia ? `${ciudad}, ${provincia}` : ciudad,
    countrycodes: iso.toLowerCase(),
    format: "jsonv2",
    addressdetails: "1",
    limit: "5",
    "accept-language": "es",
  });
  return `https://nominatim.openstreetmap.org/search?${params.toString()}`;
}

/**
 * La provincia en sus dos nombres: el catálogo la escribe en la lengua
 * cooficial (Gipuzkoa, Illes Balears) y OpenStreetMap, en castellano
 * (Guipúzcoa, Islas Baleares). Sin tildes y en minúscula.
 */
const PROVINCIA_EQUIVALENTE: Record<string, string[]> = {
  "illes balears": ["islas baleares", "baleares"],
  gipuzkoa: ["guipuzcoa"],
  bizkaia: ["vizcaya"],
  alava: ["araba"],
  girona: ["gerona"],
  lleida: ["lerida"],
  "a coruna": ["la coruna"],
  ourense: ["orense"],
  castellon: ["castello"],
  alicante: ["alacant"],
  valencia: ["valencia"],
};

/** La isla (como la escribe la ficha entre paréntesis) → su provincia: OSM no pone la isla en la dirección. */
const ISLA_PROVINCIA: Record<string, string> = {
  mallorca: "islas baleares",
  menorca: "islas baleares",
  ibiza: "islas baleares",
  eivissa: "islas baleares",
  formentera: "islas baleares",
  "gran canaria": "las palmas",
  lanzarote: "las palmas",
  fuerteventura: "las palmas",
  tenerife: "santa cruz de tenerife",
  "la palma": "santa cruz de tenerife",
  "la gomera": "santa cruz de tenerife",
  "el hierro": "santa cruz de tenerife",
};

/** La ciudad del catálogo y, si es compuesta, sus partes: «Peguera (Calvià, Mallorca)» → Peguera, Calvià, Mallorca. */
export function candidatosDeCiudad(ciudad: string): string[] {
  const limpio = (t: string) => t.replace(/\s+/g, " ").trim();
  const sinParentesis = limpio(ciudad.replace(/\([^)]*\)/g, " "));
  const dentro = [...ciudad.matchAll(/\(([^)]*)\)/g)].flatMap((m) => m[1]!.split(","));
  const partes = sinParentesis.split(/\s+-\s+|\s*\/\s*|,\s*/);
  const todos = [ciudad, sinParentesis, ...partes, ...dentro].map(limpio).filter((t) => t.length > 1);
  return [...new Set(todos)];
}

function zonasDe(a: Record<string, unknown>): string[] {
  return ["province", "county", "state_district", "state", "region"]
    .map((k) => a[k])
    .filter((v): v is string => typeof v === "string" && v.length > 0);
}

/**
 * Con qué se comprueba la sede: la provincia (en sus dos nombres) y lo que la
 * ciudad lleva entre paréntesis («Peguera (Calvià, Mallorca)» → Calvià,
 * Mallorca y, por ser isla, Islas Baleares). Sin tildes y en minúscula; vacío = no hay con qué.
 */
export function zonasEsperadas(provincia: string | null, ciudad: string): string[] {
  const dentro = [...ciudad.matchAll(/\(([^)]*)\)/g)].flatMap((m) => m[1]!.split(","));
  const p = provincia ? [sinTildes(provincia), ...(PROVINCIA_EQUIVALENTE[sinTildes(provincia)] ?? [])] : [];
  const d = dentro.map(sinTildes).flatMap((t) => (ISLA_PROVINCIA[t] ? [t, ISLA_PROVINCIA[t]] : [t]));
  return [...new Set([...p, ...d].filter((t) => t.length > 1))];
}

/** De la respuesta de Nominatim a la población elegida (o null): la que cae donde dice la ficha; si ninguna, la primera, marcada. */
/** Un término municipal y su punto de población a menos de esto son el mismo sitio. */
const MISMO_SITIO_M = 20_000;

export function elegirSedeOsm(json: unknown, esperadas: string[]): SedeOsm | null {
  if (!Array.isArray(json)) return null;
  const poblaciones = json
    .map((r) => (r && typeof r === "object" ? (r as Record<string, unknown>) : null))
    .filter((r): r is Record<string, unknown> => !!r && ES_POBLACION.has(String(r.addresstype ?? r.type ?? "")))
    .map((r) => {
      const lat = Number(r.lat);
      const lon = Number(r.lon);
      const a = r.address && typeof r.address === "object" ? (r.address as Record<string, unknown>) : {};
      const zonas = zonasDe(a);
      const donde = sinTildes([...zonas, String(r.display_name ?? "")].join(" | "));
      return Number.isFinite(lat) && Number.isFinite(lon)
        ? { nombre: String(r.name ?? ""), zona: zonas[0] ?? null, donde, lat, lon, nodo: r.osm_type === "node" }
        : null;
    })
    .filter((r): r is NonNullable<typeof r> => r !== null)
    .map((m, _i, todas) => {
      // Un término municipal grande (relación) trae el centro GEOMÉTRICO del término, a
      // kilómetros de la ciudad (Zaragoza: 4,5 km). Si Nominatim da también el punto de esa
      // misma población (mismo nombre, a menos de MISMO_SITIO_M), ese punto manda.
      if (m.nodo) return m;
      const punto = todas.find((o) => o.nodo && sinTildes(o.nombre) === sinTildes(m.nombre) && distanciaM([m.lat, m.lon], [o.lat, o.lon]) < MISMO_SITIO_M);
      return punto ? { ...m, lat: punto.lat, lon: punto.lon } : m;
    });
  if (poblaciones.length === 0) return null;
  const quitar = (m: (typeof poblaciones)[number]): Municipio => ({ nombre: m.nombre, zona: m.zona, lat: m.lat, lon: m.lon });
  if (esperadas.length === 0) return { ...quitar(poblaciones[0]!), enSuZona: null };
  const buena = poblaciones.find((m) => esperadas.some((e) => m.donde.includes(e)));
  return buena ? { ...quitar(buena), enSuZona: true } : { ...quitar(poblaciones[0]!), enSuZona: false };
}

// ── La salida y la meta (logistica.salida/meta.lugar) ───────────────────────

/**
 * Una salida o una meta tiene que caer a menos de esto de la sede (el centro de
 * la ciudad del catálogo). Más lejos es otra «Playa Grande» u otra «Avenida de
 * la Constitución»: mejor sin coordenadas que con las de otro sitio. 15 km
 * cubren un IRONMAN cuya salida está en la playa de al lado del pueblo.
 */
export const LUGAR_MAXIMO_DE_LA_SEDE_M = 15_000;

/** La búsqueda de un lugar de la carrera: «Avenida de María Luisa, Sevilla» (sin la ciudad si no se da). */
export function urlNominatimLugar(lugar: string, ciudad: string | null, pais: string): string | null {
  const iso = PAIS_ISO[pais];
  if (!iso || !lugar.trim()) return null;
  // La ciudad sin lo de entre paréntesis («Peguera (Calvià, Mallorca)» → Peguera).
  const pueblo = ciudad ? ciudad.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim() : "";
  const params = new URLSearchParams({
    q: pueblo && !sinTildes(lugar).includes(sinTildes(pueblo)) ? `${lugar}, ${pueblo}` : lugar,
    countrycodes: iso.toLowerCase(),
    format: "jsonv2",
    limit: "5",
    "accept-language": "es",
  });
  return `https://nominatim.openstreetmap.org/search?${params.toString()}`;
}

/**
 * Las formas en que se busca un lugar: tal cual y, si lleva coletillas tras
 * una coma («Avenida de María Luisa, a la altura del Casino de la
 * Exposición»), solo lo de antes de la primera coma. Medido el 28-nov: con la
 * coletilla, Nominatim no encuentra nada.
 */
export function candidatosDeLugar(lugar: string): string[] {
  const limpio = lugar.replace(/\s+/g, " ").trim();
  const cabeza = limpio.split(",")[0]!.trim();
  return [...new Set([limpio, cabeza].filter((t) => t.length > 2))];
}

export type LugarOsm =
  | { estado: "ok"; nombre: string; lat: number; lon: number; distanciaSedeM: number }
  | { estado: "lejos"; nombre: string; distanciaSedeM: number }
  | { estado: "no_encontrado" };

const metrosEntre = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => Math.round(distanciaM([a.lat, a.lon], [b.lat, b.lon]));

/**
 * De la respuesta de Nominatim al lugar elegido: el PRIMERO (Nominatim ordena
 * por relevancia) que cae a menos de `maximoM` de la sede. Si ninguno, «lejos»
 * con el más cercano (para enseñarlo en la pasada en seco), y no se escribe.
 */
export function elegirLugarOsm(json: unknown, sede: { lat: number; lon: number }, maximoM = LUGAR_MAXIMO_DE_LA_SEDE_M): LugarOsm {
  if (!Array.isArray(json)) return { estado: "no_encontrado" };
  const puntos = json
    .map((r) => (r && typeof r === "object" ? (r as Record<string, unknown>) : null))
    .map((r) => (r ? { nombre: String(r.display_name ?? r.name ?? ""), lat: Number(r.lat), lon: Number(r.lon) } : null))
    .filter((p): p is { nombre: string; lat: number; lon: number } => !!p && Number.isFinite(p.lat) && Number.isFinite(p.lon))
    .map((p) => ({ ...p, distanciaSedeM: metrosEntre(sede, p) }));
  if (puntos.length === 0) return { estado: "no_encontrado" };
  const bueno = puntos.find((p) => p.distanciaSedeM <= maximoM);
  if (bueno) return { estado: "ok", ...bueno };
  const cercano = [...puntos].sort((a, b) => a.distanciaSedeM - b.distanciaSedeM)[0]!;
  return { estado: "lejos", nombre: cercano.nombre, distanciaSedeM: cercano.distanciaSedeM };
}
