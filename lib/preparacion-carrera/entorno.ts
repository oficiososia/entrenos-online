/**
 * EL ENTORNO DE LA CARRERA, sacado SOLO de OpenStreetMap (Overpass API: gratis,
 * sin clave): alrededor de la SALIDA oficial (`logistica.salida`, si ya tiene
 * coordenadas) o, si no, de la SEDE (el centro de la ciudad), los hoteles,
 * supermercados, atracciones, farmacias, hospitales con urgencias, estaciones,
 * aparcamientos públicos, fuentes de agua potable y parques. Se guardan en
 * `carreras_entorno` (migración 20261128100000), una fila por sitio y tipo, con
 * `referencia` = desde dónde se midió (DISENO-chatbot-y-entorno.md §7.1).
 *
 * Puro: construir la consulta, mapear la respuesta a filas, la distancia a la
 * referencia y quedarse con N por tipo (los más cercanos; en algunos tipos,
 * antes los notables: `PRIMERO_LOS_QUE`). La red la pone quien llama:
 * `scripts/importar-entorno-carreras.ts` (carga puntual, 1 petición/s). Lo
 * LEERÁN el chatbot de Nexo y las secciones del informe; ninguno pregunta a
 * Overpass en vivo.
 *
 * LICENCIA (ODbL 1.0): TODO lo que muestre estos datos —pantalla, informe A4,
 * PDF, respuesta del chatbot— DEBE llevar «© OpenStreetMap contributors» (con
 * enlace a https://www.openstreetmap.org/copyright donde se pueda). La tabla es
 * una base derivada: si algún día se ofrece para descargar, va bajo ODbL.
 *
 * DATOS PERSONALES: de las etiquetas de OSM solo se guardan las útiles para el
 * viajero y no personales (`ETIQUETAS_GUARDADAS`): estrellas, web, horario,
 * dirección, accesibilidad, wikidata, marca y (aparcamiento) plazas y si es de
 * pago. NUNCA teléfono, correo, fax,
 * `operator` (en una casa rural suele ser el nombre de una persona) ni
 * `contact:*` salvo la web.
 *
 * NO HAY CLIENTE DE OVERPASS AQUÍ. El de la app es `entrenos-atleta/lib/
 * overpass.ts` (Nexo, «Dónde entrenar»): reintenta por cuatro servidores
 * dentro de un presupuesto y cachea con Next, que es lo que pide una pantalla
 * delante del atleta. Una carga por lotes quiere lo contrario —un servidor y
 * PARAR al primer 429/5xx—, así que no se copia como espejo: se reutiliza su
 * forma (el User-Agent obligatorio —sin él Overpass da 406—, el servidor que
 * mejor responde según su medición del 26-oct, `out center tags` para que un
 * polígono tenga punto) y la distancia es la de `lib/actividades/traza.ts`.
 * La llamada por lotes (un servidor, 1/s, parar al primer fallo) vive en
 * `overpass-por-lotes.ts`, con estas constantes.
 */

import { distanciaM } from "@/lib/actividades/traza";

// La tabla, los tipos, la referencia y lo que va en `datos` son UN concepto con
// un sitio: `entorno-del-informe.ts` (puro y espejo en Nexo, que lo lee).
import { TIPOS_DEL_ENTORNO, type DatosDelLugar, type ReferenciaDelEntorno, type TipoDelEntorno } from "./entorno-del-informe";

/**
 * El radio de búsqueda alrededor de la referencia (la salida o la sede), por
 * tipo. Pensado para el atleta que viaja a la carrera:
 *   · hotel 3 km: a pie o en un trayecto corto a la salida/meta y a la recogida
 *     del dorsal (la mañana de la carrera no se quiere coche ni transporte);
 *   · supermercado 1,5 km: andando desde el hotel, a por el desayuno y el agua;
 *   · atracción 5 km: lo que se puede ver sin salir de la ciudad;
 *   · farmacia 1,5 km: a pie (vaselina, tiritas, lo olvidado);
 *   · urgencias 15 km: un hospital con urgencias rara vez está a menos, y en
 *     Calella o Puerto del Carmen el más cercano queda fuera del pueblo;
 *   · estación 1,5 km: la que deja andando en la salida;
 *   · aparcamiento 1,5 km: lo que queda a un paseo de la salida;
 *   · fuente 1,5 km: para el rodaje suave del día antes;
 *   · parque 3 km: dónde soltar piernas.
 * Son parámetros, no doctrina: se cambian aquí.
 */
export const RADIO_ENTORNO_M: Record<TipoDelEntorno, number> = {
  hotel: 3_000,
  supermercado: 1_500,
  atraccion: 5_000,
  farmacia: 1_500,
  urgencias: 15_000,
  estacion: 1_500,
  aparcamiento: 1_500,
  fuente: 1_500,
  parque: 3_000,
};

/** Cuántos se guardan por tipo y carrera. Para elegir sobra; más es ruido. */
export const MAXIMO_POR_TIPO: Record<TipoDelEntorno, number> = {
  hotel: 30,
  supermercado: 30,
  atraccion: 30,
  farmacia: 10,
  urgencias: 3,
  estacion: 15,
  aparcamiento: 10,
  fuente: 15,
  parque: 10,
};

/**
 * Algunos tipos NO se eligen solo por cercanía, sino primero los que pasan
 * este criterio y, entre ellos, los más cercanos; si no llegan a N, se rellena
 * con los demás por cercanía.
 *   · atracción y parque: con `wikidata` (notables). Medido el 28-nov en el
 *     centro de Sevilla: por cercanía pura salían una estatua, el punto de
 *     encuentro de un «free tour» y una plaza.
 *   · aparcamiento: con nombre propio (un parking con nombre es uno de verdad;
 *     los sin nombre suelen ser una explanada o la zona de un edificio).
 * Los demás, por cercanía pura: lo que importa es tenerlo al lado.
 */
export const PRIMERO_LOS_QUE: Partial<Record<TipoDelEntorno, (f: FilaEntorno) => boolean>> = {
  atraccion: (f) => !!f.datos.wikidata,
  parque: (f) => !!f.datos.wikidata,
  aparcamiento: (f) => !f.datos.nombre_generico,
};

/**
 * El nombre que se pone cuando OSM no trae uno, en los tipos donde un sitio
 * sin nombre SIGUE sirviendo (una fuente casi nunca tiene nombre). En los
 * demás, sin nombre no entra: no se puede recomendar. La fila lo marca con
 * `datos.nombre_generico`.
 */
export const NOMBRE_SI_NO_TIENE: Partial<Record<TipoDelEntorno, string>> = {
  farmacia: "Farmacia",
  aparcamiento: "Aparcamiento",
  fuente: "Fuente de agua potable",
};

/**
 * Lo que entra en cada tipo (selectores de Overpass). `[name]` en el servidor
 * en los tipos sin nombre de repuesto: así la respuesta pesa menos.
 *   · hotel: también hostal, pensión, apartamento turístico y motel (la casa
 *     rural `chalet` y el camping, no: no son para la semana de una carrera).
 *   · supermercado: solo `shop=supermarket` (la tienda de conveniencia no:
 *     taparía a los supermercados en los 30 más cercanos del centro).
 *   · atracción: museos, miradores, galerías, zoo, acuario, parques temáticos,
 *     lo marcado como atracción, castillos y monumentos (no `artwork`: cada
 *     estatua de una rotonda; no todo `historic`: placas y mojones).
 *   · farmacia: `amenity=pharmacy`.
 *   · urgencias: hospital CON `emergency=yes` (un hospital sin urgencias no
 *     sirve la mañana de la carrera; los que no lo marcan en OSM se pierden).
 *   · estación: tren, metro y tranvía (`railway=station|halt|tram_stop`, sin
 *     trenes de juguete) y la ESTACIÓN de autobuses (`amenity=bus_station`, la
 *     de guaguas de Lanzarote; las paradas de bus no: son demasiadas).
 *   · aparcamiento: `amenity=parking` público: fuera lo privado, de clientes,
 *     de residentes y el aparcamiento en la calle (cada tramo de acera).
 *   · fuente: `amenity=drinking_water` (no si dice `drinking_water=no`) y la
 *     fuente ornamental que dice ser potable.
 *   · parque: `leisure=park` con nombre.
 */
export const FILTROS: Record<TipoDelEntorno, string[]> = {
  hotel: ['nwr[tourism~"^(hotel|hostel|guest_house|apartment|motel)$"][name]'],
  supermercado: ["nwr[shop=supermarket][name]"],
  atraccion: [
    'nwr[tourism~"^(attraction|museum|viewpoint|gallery|zoo|aquarium|theme_park)$"][name]',
    'nwr[historic~"^(castle|monument)$"][name]',
  ],
  farmacia: ["nwr[amenity=pharmacy]"],
  urgencias: ["nwr[amenity=hospital][emergency=yes][name]", "nwr[healthcare=hospital][emergency=yes][name]"],
  estacion: [
    'nwr[railway~"^(station|halt|tram_stop)$"][station!=miniature][name]',
    "nwr[amenity=bus_station][name]",
  ],
  aparcamiento: [
    'nwr[amenity=parking][access!~"^(private|no|customers|permit|residents|delivery|employees)$"][parking!~"^(street_side|lane|on_kerb|half_on_kerb|shoulder)$"]',
  ],
  fuente: ['nwr[amenity=drinking_water][drinking_water!=no]', "nwr[amenity=fountain][drinking_water=yes]"],
  parque: ["nwr[leisure=park][name]"],
};

// ── Overpass: quién llama, adónde y a qué ritmo ─────────────────────────────

/** Obligatorio (sin él, 406). Sin datos personales: dice qué es y por dónde contactar. */
export const OVERPASS_USER_AGENT = "entrenos-catalogo-carreras/1.0 (carga puntual del entorno de las sedes; contacto vía github)";
/** El que mejor respondió en la medición de Nexo (26-oct-2026); `--servidor=` lo cambia. */
export const OVERPASS_SERVIDOR = "https://overpass.openstreetmap.fr/api/interpreter";
/** Como mucho una petición por segundo (y la instancia pública penaliza las ráfagas). */
export const OVERPASS_PAUSA_MS = 1_100;
/** El tope que se le pide al servidor; el `fetch` espera un poco más. */
export const OVERPASS_TIMEOUT_S = 60;

/** La consulta de un tipo alrededor de la referencia (la salida o la sede). */
export function consultaOverpass(tipo: TipoDelEntorno, lat: number, lon: number, radioM: number = RADIO_ENTORNO_M[tipo]): string {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    throw new Error(`Coordenadas no válidas: ${lat}, ${lon}`);
  }
  if (!Number.isInteger(radioM) || radioM <= 0 || radioM > 20_000) throw new Error(`Radio no válido: ${radioM}`);
  const donde = `(around:${radioM},${lat.toFixed(6)},${lon.toFixed(6)})`;
  const cuerpo = FILTROS[tipo].map((f) => `${f}${donde};`).join("\n  ");
  // `out center`: un hotel o un museo suelen ser polígonos, y sin esto no tendrían punto.
  return `[out:json][timeout:${OVERPASS_TIMEOUT_S}];
(
  ${cuerpo}
);
out center tags;`;
}

/**
 * Overpass responde 200 aunque la consulta muera por tiempo o memoria: lo dice
 * en `remark` («runtime error: Query timed out…») y devuelve los elementos que
 * le dio tiempo. Eso NO es «no hay más hoteles»: es un fallo, y se trata como tal.
 */
export function errorDeOverpass(json: unknown): string | null {
  if (!json || typeof json !== "object") return "respuesta ilegible";
  const r = json as { remark?: unknown; elements?: unknown };
  if (typeof r.remark === "string" && /error/i.test(r.remark)) return r.remark;
  if (!Array.isArray(r.elements)) return "respuesta sin `elements`";
  return null;
}

/** La fecha de los datos de OSM que tiene el servidor (`osm3s.timestamp_osm_base`), si la da. */
export function fechaDeLosDatos(json: unknown): string | null {
  const t = (json as { osm3s?: { timestamp_osm_base?: unknown } } | null)?.osm3s?.timestamp_osm_base;
  return typeof t === "string" ? t : null;
}

// ── De la respuesta a filas ─────────────────────────────────────────────────

export interface ElementoOsm {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

/** Las etiquetas de OSM que se leen para `datos` (cualquier otra se descarta). */
export const ETIQUETAS_GUARDADAS = [
  "stars",
  "website",
  "contact:website",
  "url",
  "opening_hours",
  "addr:street",
  "addr:housenumber",
  "addr:postcode",
  "addr:city",
  "wheelchair",
  "wikidata",
  "brand",
  "capacity",
  "fee",
] as const;

/** Una fila de `carreras_entorno` tal como se escribe (sin `id`). */
export interface FilaEntorno {
  carrera_id: string;
  tipo: TipoDelEntorno;
  osm_tipo: "node" | "way" | "relation";
  osm_id: number;
  nombre: string;
  lat: number;
  lon: number;
  /** A la referencia, en línea recta. */
  distancia_m: number;
  /** Desde dónde se midió `distancia_m` (y alrededor de qué se buscó). */
  referencia: ReferenciaDelEntorno;
  subtipo: string | null;
  datos: DatosDelLugar;
}

const texto = (v: string | undefined, max: number): string | undefined => {
  const t = v?.replace(/\s+/g, " ").trim();
  return t && t.length <= max ? t : undefined;
};

/** El valor de OSM como subtipo de la base (`^[a-z_]+$`: «multi-storey» → «multi_storey»). */
const comoSubtipo = (v: string): string | null => {
  const s = v.toLowerCase().replace(/[-\s]+/g, "_");
  return /^[a-z_]{1,40}$/.test(s) ? s : null;
};

/** El subtipo (y la prueba de que el elemento ES de ese tipo: null = no entra). */
export function subtipoDe(tipo: TipoDelEntorno, tags: Record<string, string>): string | null {
  const tourism = tags.tourism ?? "";
  const amenity = tags.amenity ?? "";
  switch (tipo) {
    case "hotel":
      return /^(hotel|hostel|guest_house|apartment|motel)$/.test(tourism) ? tourism : null;
    case "supermercado":
      return tags.shop === "supermarket" ? "supermarket" : null;
    case "atraccion": {
      const historic = tags.historic ?? "";
      // Una «attraction» que además es castillo o monumento: lo más concreto.
      if (/^(museum|viewpoint|gallery|zoo|aquarium|theme_park)$/.test(tourism)) return tourism;
      if (/^(castle|monument)$/.test(historic)) return historic;
      return tourism === "attraction" ? "attraction" : null;
    }
    case "farmacia":
      return amenity === "pharmacy" ? "pharmacy" : null;
    case "urgencias":
      return (amenity === "hospital" || tags.healthcare === "hospital") && tags.emergency === "yes" ? "hospital" : null;
    case "estacion": {
      if (amenity === "bus_station") return "bus_station";
      const railway = tags.railway ?? "";
      if (!/^(station|halt|tram_stop)$/.test(railway) || tags.station === "miniature") return null;
      // `station=subway|light_rail|train` dice más que `railway=station`.
      if (railway === "tram_stop") return "tram_stop";
      return comoSubtipo(tags.station ?? "") ?? railway;
    }
    case "aparcamiento": {
      if (amenity !== "parking") return null;
      if (/^(private|no|customers|permit|residents|delivery|employees)$/.test(tags.access ?? "")) return null;
      const parking = tags.parking ?? "";
      if (/^(street_side|lane|on_kerb|half_on_kerb|shoulder)$/.test(parking)) return null;
      return comoSubtipo(parking) ?? "parking";
    }
    case "fuente":
      if (amenity === "drinking_water") return tags.drinking_water === "no" ? null : "drinking_water";
      return amenity === "fountain" && tags.drinking_water === "yes" ? "fountain" : null;
    case "parque":
      return tags.leisure === "park" ? "park" : null;
  }
}

/** Las etiquetas útiles y no personales, ya limpias. */
export function datosDe(tags: Record<string, string>): DatosDelLugar {
  const d: DatosDelLugar = {};
  const estrellas = Number.parseFloat(tags.stars ?? "");
  if (Number.isFinite(estrellas) && estrellas >= 1 && estrellas <= 7) d.estrellas = estrellas;
  const web = [tags.website, tags["contact:website"], tags.url]
    .map((w) => texto(w, 500))
    .find((w) => w !== undefined && /^https?:\/\/\S+$/i.test(w));
  if (web) d.web = web;
  const horario = texto(tags.opening_hours, 300);
  if (horario) d.horario = horario;
  const calle = texto(tags["addr:street"], 160);
  if (calle) {
    const numero = texto(tags["addr:housenumber"], 20);
    const cp = texto(tags["addr:postcode"], 12);
    const ciudad = texto(tags["addr:city"], 80);
    const lugar = [cp, ciudad].filter(Boolean).join(" ");
    d.direccion = `${calle}${numero ? ` ${numero}` : ""}${lugar ? `, ${lugar}` : ""}`;
  }
  if (tags.wheelchair === "yes" || tags.wheelchair === "limited" || tags.wheelchair === "no") d.silla_de_ruedas = tags.wheelchair;
  if (/^Q[1-9][0-9]*$/.test(tags.wikidata ?? "")) d.wikidata = tags.wikidata;
  const marca = texto(tags.brand, 120);
  if (marca) d.marca = marca;
  if (/^[1-9][0-9]{0,5}$/.test(tags.capacity ?? "")) d.plazas = Number(tags.capacity);
  if (tags.fee === "yes" || tags.fee === "no") d.de_pago = tags.fee === "yes";
  return d;
}

const normalizar = (t: string) =>
  t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Mismo nombre a menos de esto: es el mismo sitio dibujado dos veces (punto y edificio, o los dos andenes del tranvía). */
const MISMO_SITIO_M = 75;

export interface ResultadoMapeo {
  /** Las que se guardan: `maximo`, sin duplicados (las más cercanas o, con `PRIMERO_LOS_QUE`, antes las que lo cumplen), por cercanía. */
  filas: FilaEntorno[];
  /** Cuántas había en el radio, del tipo y con nombre (o con el de repuesto), antes del corte. */
  enElRadio: number;
  /** Cuántas se tiraron: sin nombre, sin punto, de otro tipo o fuera del radio. */
  descartadas: number;
  /** Cuántas eran el mismo sitio repetido. */
  repetidas: number;
}

/**
 * De la respuesta de Overpass a las filas de una carrera y un tipo. `desde` es
 * el punto alrededor del cual se buscó (la salida o la sede) y `referencia`
 * dice cuál de los dos es.
 */
export function mapearRespuesta(
  json: unknown,
  tipo: TipoDelEntorno,
  carrera: { id: string; lat: number; lon: number; referencia?: ReferenciaDelEntorno },
  {
    radioM = RADIO_ENTORNO_M[tipo],
    maximo = MAXIMO_POR_TIPO[tipo],
    primeroLosQue = PRIMERO_LOS_QUE[tipo] ?? null,
  }: { radioM?: number; maximo?: number; primeroLosQue?: ((f: FilaEntorno) => boolean) | null } = {},
): ResultadoMapeo {
  const elementos = ((json as { elements?: unknown } | null)?.elements ?? []) as ElementoOsm[];
  const vistos = new Set<string>();
  const candidatas: FilaEntorno[] = [];
  const repuesto = NOMBRE_SI_NO_TIENE[tipo];
  let descartadas = 0;
  for (const el of Array.isArray(elementos) ? elementos : []) {
    const tags = el?.tags ?? {};
    const propio = texto(tags.name, 200);
    const nombre = propio ?? repuesto;
    const lat = el?.lat ?? el?.center?.lat;
    const lon = el?.lon ?? el?.center?.lon;
    const subtipo = subtipoDe(tipo, tags);
    const valido =
      nombre !== undefined &&
      subtipo !== null &&
      (el.type === "node" || el.type === "way" || el.type === "relation") &&
      Number.isSafeInteger(el.id) &&
      el.id > 0 &&
      typeof lat === "number" &&
      typeof lon === "number" &&
      Number.isFinite(lat) &&
      Number.isFinite(lon);
    if (!valido) {
      descartadas++;
      continue;
    }
    const ref = `${el.type}/${el.id}`;
    if (vistos.has(ref)) continue;
    vistos.add(ref);
    const distancia = Math.round(distanciaM([carrera.lat, carrera.lon], [lat, lon]));
    // `around` cuenta desde el borde del polígono; aquí, desde su centro.
    if (distancia > radioM) {
      descartadas++;
      continue;
    }
    const datos = datosDe(tags);
    if (propio === undefined) datos.nombre_generico = true;
    candidatas.push({
      carrera_id: carrera.id,
      tipo,
      osm_tipo: el.type,
      osm_id: el.id,
      nombre,
      lat,
      lon,
      distancia_m: distancia,
      referencia: carrera.referencia ?? "sede",
      subtipo,
      datos,
    });
  }
  candidatas.sort((a, b) => a.distancia_m - b.distancia_m || a.osm_id - b.osm_id);

  const filas: FilaEntorno[] = [];
  let repetidas = 0;
  for (const c of candidatas) {
    const clave = normalizar(c.nombre);
    const gemela = filas.find((f) => normalizar(f.nombre) === clave && distanciaM([f.lat, f.lon], [c.lat, c.lon]) < MISMO_SITIO_M);
    if (gemela) {
      repetidas++;
      // Se queda la más cercana (ya está), con lo que la otra traiga de más.
      gemela.datos = { ...c.datos, ...gemela.datos };
      continue;
    }
    filas.push(c);
  }
  const elegidas = primeroLosQue
    ? [...filas.filter(primeroLosQue), ...filas.filter((f) => !primeroLosQue(f))].slice(0, maximo)
    : filas.slice(0, maximo);
  // Se devuelven siempre por cercanía (las elegidas, no todas).
  elegidas.sort((a, b) => a.distancia_m - b.distancia_m || a.osm_id - b.osm_id);
  return { filas: elegidas, enElRadio: filas.length, descartadas, repetidas };
}

// ── Las cifras ──────────────────────────────────────────────────────────────

export function mediana(valores: readonly number[]): number | null {
  if (valores.length === 0) return null;
  const v = [...valores].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m]! : Math.round((v[m - 1]! + v[m]!) / 2);
}

export interface CifrasEntorno {
  encontrados: number;
  conWeb: number;
  conWikidata: number;
  medianaDistanciaM: number | null;
  porSubtipo: Record<string, number>;
}

/** Cuántos, cuántos con web, la mediana de distancia y el reparto por subtipo. */
export function cifras(filas: readonly FilaEntorno[]): CifrasEntorno {
  const porSubtipo: Record<string, number> = {};
  for (const f of filas) porSubtipo[f.subtipo ?? "—"] = (porSubtipo[f.subtipo ?? "—"] ?? 0) + 1;
  return {
    encontrados: filas.length,
    conWeb: filas.filter((f) => f.datos.web).length,
    conWikidata: filas.filter((f) => f.datos.wikidata).length,
    medianaDistanciaM: mediana(filas.map((f) => f.distancia_m)),
    porSubtipo,
  };
}
