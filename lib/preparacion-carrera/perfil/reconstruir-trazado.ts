/**
 * EL TRAZADO RECONSTRUIDO (docs/specs/preparar-carrera/MAPA-RECORRIDO.md §7): para las
 * carreras de asfalto SIN track oficial, la línea se rehace sobre las calles de
 * OpenStreetMap a partir de la DESCRIPCIÓN OFICIAL del recorrido: la tabla de la
 * organización que dice en qué calle cae cada km («km 5 · Avenida Tarongers»), la del
 * reglamento o la de la página del recorrido.
 *
 * Cómo (todo nuestro, sin servidor de rutas de nadie):
 *   1. las vías de OSM de la zona, de una consulta a Overpass (`consultaDeLasCalles`;
 *      la llamada, 1/s y con User-Agent, es `../overpass-por-lotes.ts`);
 *   2. un GRAFO con ellas (`grafoDeOverpass`): nodos compartidos = cruces;
 *   3. por cada km de la tabla, los nodos de las vías con el nombre de su calle
 *      (`casaLaCalle`: el nombre oficial, en castellano o en valenciano/catalán, y los
 *      alias que el fichero declara);
 *   4. el encaje (Viterbi): de todos los caminos que pisan esas calles en ese orden,
 *      el que mejor cumple que de un km al siguiente hay lo que dice la tabla (el
 *      camino entre dos puntos, Dijkstra, prefiere las calles del recorrido);
 *   5. la línea = esos caminos encadenados.
 *
 * NO SE PUBLICA (`ok: false`, y el script no guarda nada) si: algún km no encuentra su
 * calle; la línea no mide la distancia oficial ±`TOLERANCIA_DE_LA_RECONSTRUCCION`; o la
 * salida o la meta caen a más de `CASA_CON_LA_LINEA_M` de las de la logística (la misma
 * vara con la que el mapa decide si el punto de la logística es el extremo de la línea).
 *
 * Fuentes: OSM (ODbL, «© OpenStreetMap») y la descripción OFICIAL; NUNCA Strava,
 * Wikiloc ni Garmin, y tampoco el visor de Google My Maps de la organización (sus
 * condiciones no permiten sacar la geometría).
 *
 * Puro (sin red). Lo llama `scripts/catalogo/perfiles-de-desnivel.ts`. Test al lado.
 */
import { esPosicion } from "@/lib/actividades/traza";

import { OVERPASS_TIMEOUT_S } from "../entorno";
import { CASA_CON_LA_LINEA_M } from "../mapa/plano";
import { metrosEntre, type LatLon } from "../mapa/trazado";

/** La línea reconstruida tiene que medir la distancia oficial ± esto (decisión del dueño, 29-nov). */
export const TOLERANCIA_DE_LA_RECONSTRUCCION = 0.02;
/** Radio por defecto alrededor de la salida en el que se piden las calles (m). */
export const RADIO_DE_LAS_CALLES_M = 5_000;
/** Cuántos candidatos sigue el encaje en cada km (los mejores). */
const HAZ = 60;
/**
 * Lo que «cuesta» pisar cada metro según la vía: las calles de la tabla, lo justo; otra
 * calle, algo más; un paseo peatonal o un carril bici, el doble (la carrera va por la
 * calzada salvo donde la tabla dice otra cosa). Solo eligen el camino; lo que se mide
 * es la longitud real.
 */
const COSTE_POR_METRO = { del_recorrido: 1, calle: 1.3, peatonal: 2 } as const;
const PEATONALES = new Set(["footway", "path", "cycleway", "pedestrian", "steps", "bridleway", "track", "corridor"]);
/** Lo que no es una vía por la que se corre (ni se pide). */
export const FUERA = "proposed|construction|abandoned|razed|platform|raceway|bus_guideway|escape|elevator|via_ferrata|motorway|motorway_link|steps|corridor|services|rest_area";

/* ── Lo que entra ────────────────────────────────────────────────────────── */

/** Un km de la tabla oficial: dónde cae y en qué calle. */
export interface PuntoDePaso {
  km: number;
  /** La calle TAL CUAL la escribe la organización; `null` para la meta o un punto sin calle. */
  calle: string | null;
  /** El nombre de esa misma calle en OSM cuando no casa solo (traducción, no otra calle). */
  osm?: string[];
  /** Este punto es la salida o la meta de la logística (sus coordenadas, del catálogo). */
  en?: "salida" | "meta";
}

/** La descripción oficial del recorrido de un tramo (va en el fichero de la investigación). */
export interface DescripcionDelRecorrido {
  /** La página o el documento oficial de donde sale la tabla. */
  fuente_url: string;
  /** Qué documento es («Tiempos de paso 2026, tabla km a km»). */
  cita: string | null;
  /** La distancia oficial del tramo (km). */
  distancia_km: number;
  puntos: PuntoDePaso[];
  /** Radio (m) alrededor de la salida en el que se piden las calles. */
  radio_m?: number;
}

/** Lee y valida la descripción (del fichero JSON); `null` y el motivo si no vale. */
export function descripcionDesdeJson(v: unknown): { descripcion: DescripcionDelRecorrido | null; error: string | null } {
  const o = v as Partial<DescripcionDelRecorrido> | null;
  if (!o || typeof o !== "object") return { descripcion: null, error: "no es un objeto" };
  if (typeof o.fuente_url !== "string" || !/^https:\/\/[A-Za-z0-9]\S*$/.test(o.fuente_url)) return { descripcion: null, error: "fuente_url no es https" };
  if (/strava\.|wikiloc\.|garmin\.|google\.[a-z.]+\/maps|maps\.app\.goo\.gl/i.test(o.fuente_url)) return { descripcion: null, error: "fuente prohibida" };
  if (typeof o.distancia_km !== "number" || !(o.distancia_km > 0)) return { descripcion: null, error: "sin distancia_km" };
  if (!Array.isArray(o.puntos) || o.puntos.length < 2) return { descripcion: null, error: "menos de dos puntos" };
  const puntos: PuntoDePaso[] = [];
  for (const [i, p] of o.puntos.entries()) {
    if (!p || typeof p.km !== "number" || p.km < 0 || p.km > o.distancia_km + 1e-6) return { descripcion: null, error: `puntos[${i}]: km fuera del recorrido` };
    if (puntos.length > 0 && p.km <= puntos[puntos.length - 1]!.km) return { descripcion: null, error: `puntos[${i}]: los km no van en orden` };
    if (p.calle !== null && (typeof p.calle !== "string" || !p.calle.trim())) return { descripcion: null, error: `puntos[${i}]: calle vacía` };
    if (p.calle === null && !p.en) return { descripcion: null, error: `puntos[${i}]: sin calle ni salida/meta` };
    puntos.push({ km: p.km, calle: p.calle, ...(Array.isArray(p.osm) ? { osm: p.osm.filter((x) => typeof x === "string") } : {}), ...(p.en === "salida" || p.en === "meta" ? { en: p.en } : {}) });
  }
  return {
    descripcion: { fuente_url: o.fuente_url, cita: typeof o.cita === "string" ? o.cita : null, distancia_km: o.distancia_km, puntos, ...(typeof o.radio_m === "number" && o.radio_m > 0 ? { radio_m: o.radio_m } : {}) },
    error: null,
  };
}

/** Las vías de la zona (con sus nodos) para el grafo: una consulta. */
export function consultaDeLasCalles(lat: number, lon: number, radioM = RADIO_DE_LAS_CALLES_M): string {
  if (!esPosicion(lat, lon)) throw new Error(`Coordenadas no válidas: ${lat}, ${lon}`);
  const dLat = radioM / 111_320;
  const dLon = radioM / (111_320 * Math.cos((lat * Math.PI) / 180));
  const caja = [lat - dLat, lon - dLon, lat + dLat, lon + dLon].map((x) => x.toFixed(5)).join(",");
  return `[out:json][timeout:${OVERPASS_TIMEOUT_S}];
way["highway"]["highway"!~"^(${FUERA})$"]["area"!="yes"](${caja})->.v;
.v out body qt;
node(w.v);
out skel qt;`;
}

/* ── Los nombres ─────────────────────────────────────────────────────────── */

/** Palabras que no distinguen una calle de otra (tipo de vía y artículos, en castellano y en catalán/valenciano). */
const GENERICAS = new Set([
  "calle", "carrer", "c", "avenida", "avinguda", "av", "avda", "plaza", "placa", "pl", "paseo", "passeig", "pg", "puente", "pont",
  "camino", "cami", "ronda", "glorieta", "rotonda", "travesia", "via", "gran", "bulevar", "boulevard", "de", "del", "dels", "d", "la", "les",
  "el", "els", "l", "los", "las", "y", "i", "a", "en",
]);

/** Las palabras que distinguen una calle («Avinguda dels Tarongers» → `tarongers`). */
export function palabrasDeLaCalle(nombre: string): string[] {
  return nombre
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((p) => p.length > 0 && !GENERICAS.has(p));
}

/** Los nombres de una vía de OSM (los de las etiquetas que suelen llevarlo). */
export function nombresDeLaVia(tags: Record<string, string> | undefined): string[] {
  if (!tags) return [];
  return ["name", "name:es", "name:ca", "name:va", "official_name", "alt_name", "old_name", "bridge:name"].flatMap((k) => (tags[k] ? tags[k].split(";") : [])).map((x) => x.trim()).filter(Boolean);
}

/**
 * ¿Es esta vía la calle oficial (o uno de sus alias)? Las mismas palabras distintivas
 * («Avenida Tarongers» = «Avinguda dels Tarongers»); con dos o más, vale que la vía
 * lleve UNA de más («Avenida Blasco Ibáñez» = «Avinguda de Vicent Blasco Ibáñez»). Con
 * una sola palabra, exacta: «Calle de la Reina» no es «Carrer de la Reina Violant».
 */
export function casaLaCalle(oficial: string, alias: readonly string[], nombresDeVia: readonly string[]): boolean {
  const deLaVia = nombresDeVia.map((n) => new Set(palabrasDeLaCalle(n)));
  return [oficial, ...alias].some((nombre) => {
    const buscadas = [...new Set(palabrasDeLaCalle(nombre))];
    if (buscadas.length === 0) return false;
    return deLaVia.some((via) => buscadas.every((p) => via.has(p)) && (via.size === buscadas.length || (buscadas.length >= 2 && via.size === buscadas.length + 1)));
  });
}

/* ── El grafo ────────────────────────────────────────────────────────────── */

interface Arista {
  a: number;
  m: number;
  via: number;
}

export interface GrafoDeCalles {
  nodos: Map<number, LatLon>;
  aristas: Map<number, Arista[]>;
  vias: Map<number, { nombres: string[]; tipo: string; nodos: number[] }>;
}

/** El grafo de la respuesta de `consultaDeLasCalles` (vías con `nodes` + nodos con `lat/lon`). Sin sentido único: se corre por las dos. */
export function grafoDeOverpass(respuesta: unknown): GrafoDeCalles {
  const elementos = (respuesta as { elements?: Array<Record<string, unknown>> } | null)?.elements ?? [];
  const nodos = new Map<number, LatLon>();
  for (const e of elementos) if (e.type === "node" && typeof e.id === "number" && typeof e.lat === "number" && typeof e.lon === "number") nodos.set(e.id, [e.lat, e.lon]);
  const aristas = new Map<number, Arista[]>();
  const vias: GrafoDeCalles["vias"] = new Map();
  const unir = (x: number, y: number, m: number, via: number) => {
    if (!aristas.has(x)) aristas.set(x, []);
    aristas.get(x)!.push({ a: y, m, via });
  };
  for (const e of elementos) {
    if (e.type !== "way" || typeof e.id !== "number" || !Array.isArray(e.nodes)) continue;
    const tags = (e.tags ?? {}) as Record<string, string>;
    const ns = (e.nodes as unknown[]).filter((n): n is number => typeof n === "number" && nodos.has(n));
    if (ns.length < 2) continue;
    vias.set(e.id, { nombres: nombresDeLaVia(tags), tipo: tags.highway ?? "", nodos: ns });
    for (let i = 1; i < ns.length; i++) {
      const m = metrosEntre(nodos.get(ns[i - 1]!)!, nodos.get(ns[i]!)!);
      unir(ns[i - 1]!, ns[i]!, m, e.id);
      unir(ns[i]!, ns[i - 1]!, m, e.id);
    }
  }
  return { nodos, aristas, vias };
}

/* ── El camino entre dos puntos ──────────────────────────────────────────── */

/** Un montículo mínimo de [coste, nodo]. */
class Monticulo {
  private c: number[] = [];
  private n: number[] = [];
  get vacio() {
    return this.c.length === 0;
  }
  meter(coste: number, nodo: number) {
    const c = this.c;
    const n = this.n;
    c.push(coste);
    n.push(nodo);
    let i = c.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (c[p]! <= c[i]!) break;
      [c[p], c[i]] = [c[i]!, c[p]!];
      [n[p], n[i]] = [n[i]!, n[p]!];
      i = p;
    }
  }
  sacar(): [number, number] {
    const c = this.c;
    const n = this.n;
    const top: [number, number] = [c[0]!, n[0]!];
    const uc = c.pop()!;
    const un = n.pop()!;
    if (c.length > 0) {
      c[0] = uc;
      n[0] = un;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < c.length && c[l]! < c[m]!) m = l;
        if (r < c.length && c[r]! < c[m]!) m = r;
        if (m === i) break;
        [c[m], c[i]] = [c[i]!, c[m]!];
        [n[m], n[i]] = [n[i]!, n[m]!];
        i = m;
      }
    }
    return top;
  }
}

export interface Alcance {
  /** Metros reales del camino más barato hasta cada nodo alcanzado. */
  metros: Map<number, number>;
  previo: Map<number, number>;
}

/** Dijkstra por coste desde `origen` hasta `topeCoste`, con los metros reales de cada camino. */
export function alcanzar(g: GrafoDeCalles, origen: number, topeCoste: number, costeDeVia: (via: number) => number): Alcance {
  const coste = new Map<number, number>([[origen, 0]]);
  const metros = new Map<number, number>([[origen, 0]]);
  const previo = new Map<number, number>();
  const h = new Monticulo();
  h.meter(0, origen);
  while (!h.vacio) {
    const [c, n] = h.sacar();
    if (c > (coste.get(n) ?? Infinity)) continue;
    if (c > topeCoste) break;
    for (const e of g.aristas.get(n) ?? []) {
      const nc = c + e.m * costeDeVia(e.via);
      if (nc < (coste.get(e.a) ?? Infinity)) {
        coste.set(e.a, nc);
        metros.set(e.a, metros.get(n)! + e.m);
        previo.set(e.a, n);
        h.meter(nc, e.a);
      }
    }
  }
  return { metros, previo };
}

/* ── El encaje ───────────────────────────────────────────────────────────── */

export interface ResiduoDelKm {
  desde_km: number;
  hasta_km: number;
  /** Lo que mide el camino reconstruido menos lo que dice la tabla (m). */
  error_m: number;
}

export type Reconstruccion =
  | {
      ok: true;
      puntos: LatLon[];
      distancia_m: number;
      residuos: ResiduoDelKm[];
      /** A cuánto quedan la salida y la meta de la línea de las de la logística (m); `null` sin ellas. */
      salida_m: number | null;
      meta_m: number | null;
      avisos: string[];
    }
  | { ok: false; motivo: string; distancia_m: number | null; avisos: string[] };

/**
 * Rehace la línea sobre el grafo con la descripción oficial. `salida` y `meta` son las
 * de la logística del catálogo (sus coordenadas): los puntos `en: "salida" | "meta"`
 * se buscan alrededor de ellas.
 */
export function reconstruirTrazado(o: { grafo: GrafoDeCalles; descripcion: DescripcionDelRecorrido; salida: LatLon | null; meta: LatLon | null }): Reconstruccion {
  const { grafo: g, descripcion: d } = o;
  const avisos: string[] = [];
  const pts = d.puntos;
  // Las vías de cada punto y las del recorrido entero.
  const viasDe = pts.map((p) => (p.calle ? [...g.vias].filter(([, v]) => casaLaCalle(p.calle!, p.osm ?? [], v.nombres)).map(([id]) => id) : []));
  const delRecorrido = new Set(viasDe.flat());
  const costeDeVia = (via: number) => {
    if (delRecorrido.has(via)) return COSTE_POR_METRO.del_recorrido;
    return PEATONALES.has(g.vias.get(via)?.tipo ?? "") ? COSTE_POR_METRO.peatonal : COSTE_POR_METRO.calle;
  };

  // Los candidatos de cada punto (y lo que cuesta elegirlos: la distancia a la salida o la meta).
  const candidatos: Array<Map<number, number>> = [];
  for (const [i, p] of pts.entries()) {
    const c = new Map<number, number>();
    const ancla = p.en === "salida" ? o.salida : p.en === "meta" ? o.meta : null;
    if (p.en && !ancla) return { ok: false, motivo: `el km ${p.km} es la ${p.en} y la logística no tiene sus coordenadas`, distancia_m: null, avisos };
    if (p.calle) {
      for (const via of viasDe[i]!) for (const n of g.vias.get(via)!.nodos) c.set(n, ancla ? metrosEntre(g.nodos.get(n)!, ancla) : 0);
      if (ancla) for (const [n, m] of c) if (m > CASA_CON_LA_LINEA_M) c.delete(n);
    } else {
      for (const [n, q] of g.nodos) {
        const m = metrosEntre(q, ancla!);
        if (m <= CASA_CON_LA_LINEA_M && g.aristas.has(n)) c.set(n, m);
      }
    }
    if (c.size === 0) {
      return {
        ok: false,
        motivo: p.calle ? `el km ${p.km} («${p.calle}») no casa con ninguna calle de OSM${ancla ? ` a menos de ${CASA_CON_LA_LINEA_M} m de la ${p.en}` : ""}` : `nada de OSM a menos de ${CASA_CON_LA_LINEA_M} m de la ${p.en}`,
        distancia_m: null,
        avisos,
      };
    }
    candidatos.push(c);
  }

  // Viterbi con haz: coste = Σ |lo que mide − lo que dice la tabla| + lo lejos de la salida y la meta.
  type Estado = { coste: number; previo: number | null };
  let capa = new Map<number, Estado>([...candidatos[0]!].map(([n, m]) => [n, { coste: m, previo: null }]));
  const capas: Array<Map<number, Estado>> = [capa];
  for (let i = 1; i < pts.length; i++) {
    const objetivo = (pts[i]!.km - pts[i - 1]!.km) * 1000;
    const vivos = [...capa].sort((a, b) => a[1].coste - b[1].coste).slice(0, HAZ);
    const destino = candidatos[i]!;
    // Solo los candidatos al alcance de alguno vivo (en línea recta).
    const alcance = objetivo * 1.15 + 250;
    const cerca = [...destino.keys()].filter((n) => vivos.some(([v]) => metrosEntre(g.nodos.get(v)!, g.nodos.get(n)!) <= alcance));
    const nueva = new Map<number, Estado>();
    for (const [v, ev] of vivos) {
      const r = alcanzar(g, v, alcance * COSTE_POR_METRO.peatonal, costeDeVia);
      for (const n of cerca) {
        const m = r.metros.get(n);
        if (m === undefined) continue;
        const coste = ev.coste + Math.abs(m - objetivo) + destino.get(n)!;
        if (coste < (nueva.get(n)?.coste ?? Infinity)) nueva.set(n, { coste, previo: v });
      }
    }
    if (nueva.size === 0) return { ok: false, motivo: `no hay camino por las calles del km ${pts[i - 1]!.km} al ${pts[i]!.km}`, distancia_m: null, avisos };
    capa = nueva;
    capas.push(capa);
  }

  // La mejor cadena, hacia atrás.
  const elegidos: number[] = [];
  let actual = [...capa].sort((a, b) => a[1].coste - b[1].coste)[0]![0];
  for (let i = capas.length - 1; i >= 0; i--) {
    elegidos.unshift(actual);
    const p = capas[i]!.get(actual)!.previo;
    if (p === null) break;
    actual = p;
  }

  // La línea: los caminos entre los elegidos, encadenados; y lo que mide cada tramo.
  const linea: LatLon[] = [g.nodos.get(elegidos[0]!)!];
  const residuos: ResiduoDelKm[] = [];
  let total = 0;
  for (let i = 1; i < elegidos.length; i++) {
    const objetivo = (pts[i]!.km - pts[i - 1]!.km) * 1000;
    const r = alcanzar(g, elegidos[i - 1]!, (objetivo * 1.15 + 250) * COSTE_POR_METRO.peatonal, costeDeVia);
    const camino: number[] = [];
    for (let n: number | undefined = elegidos[i]!; n !== undefined && n !== elegidos[i - 1]; n = r.previo.get(n)) camino.unshift(n);
    for (const n of camino) linea.push(g.nodos.get(n)!);
    const m = r.metros.get(elegidos[i]!) ?? 0;
    total += m;
    residuos.push({ desde_km: pts[i - 1]!.km, hasta_km: pts[i]!.km, error_m: Math.round(m - objetivo) });
  }
  // Lo que falta de la tabla al final o sobra al principio (la tabla no empieza en 0 o no acaba en la meta).
  const sinTabla = pts[0]!.km + (d.distancia_km - pts[pts.length - 1]!.km);
  if (sinTabla > 0.05) avisos.push(`${sinTabla.toFixed(2)} km de la distancia oficial quedan fuera de la tabla`);

  const distancia_m = total;
  const esperado = (pts[pts.length - 1]!.km - pts[0]!.km) * 1000;
  const salida_m = o.salida ? Math.round(metrosEntre(linea[0]!, o.salida)) : null;
  const meta_m = o.meta ? Math.round(metrosEntre(linea[linea.length - 1]!, o.meta)) : null;
  const peor = residuos.reduce((a, r) => (Math.abs(r.error_m) > Math.abs(a.error_m) ? r : a), residuos[0]!);
  if (peor && Math.abs(peor.error_m) > 150) avisos.push(`el tramo del km ${peor.desde_km} al ${peor.hasta_km} se desvía ${peor.error_m > 0 ? "+" : ""}${peor.error_m} m de la tabla`);

  if (Math.abs(distancia_m - esperado) > TOLERANCIA_DE_LA_RECONSTRUCCION * esperado) {
    return { ok: false, motivo: `mide ${(distancia_m / 1000).toFixed(2)} km y la tabla dice ${(esperado / 1000).toFixed(2)} (más de ±${TOLERANCIA_DE_LA_RECONSTRUCCION * 100} %)`, distancia_m, avisos };
  }
  if (salida_m !== null && salida_m > CASA_CON_LA_LINEA_M) return { ok: false, motivo: `la línea empieza a ${salida_m} m de la salida de la logística`, distancia_m, avisos };
  if (meta_m !== null && meta_m > CASA_CON_LA_LINEA_M) return { ok: false, motivo: `la línea acaba a ${meta_m} m de la meta de la logística`, distancia_m, avisos };
  if (salida_m === null || meta_m === null) return { ok: false, motivo: "sin la salida o la meta de la logística no se puede comprobar dónde empieza y acaba", distancia_m, avisos };
  return { ok: true, puntos: linea, distancia_m, residuos, salida_m, meta_m, avisos };
}
