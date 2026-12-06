/**
 * LO QUE PINTA EL MAPA DEL RECORRIDO (MAPA-RECORRIDO.md §3): la base guardada
 * (`base.ts`) y, encima y con la MISMA proyección, ya en coordenadas del lienzo:
 *
 *   · la LÍNEA del tramo (el trazado de `extra.altimetria.<tramo>.trazado`, la misma
 *     del perfil); con vueltas, una vuelta y la nota lo dice. Rediseño del 6-dic (el dueño:
 *     «es lioso y no se entiende»): la línea va COLOREADA POR LA DISTANCIA (`trozos`, de
 *     claro en la salida a la noche en la meta), con FLECHAS del sentido de la marcha
 *     (`flechas`) y, donde se pasa dos veces por la misma calle, cada pasada DESPLAZADA a su
 *     lado (`recorrido-en-el-lienzo.ts`);
 *   · la SALIDA y la META con su nombre (`logistica`): en triatlón, T1 y T2 en la bici
 *     y T2 y la meta a pie (la `logistica.salida` es la del agua); juntas a menos de
 *     `JUNTOS_M`, una sola etiqueta. El nombre solo si el punto de la logística cae a
 *     menos de `CASA_CON_LA_LINEA_M` del extremo de la línea (si no, es otro sitio);
 *   · los AVITUALLAMIENTOS en su km, con los colores del perfil
 *     (`colores-de-avituallamiento.ts`): un punto en la línea y, TODOS, una etiqueta con
 *     la gota y su km; si cerca no cabe, más lejos y unida por una raya (como «Alrededores»);
 *   · un HITO de km cada `cadaKmDeLosHitos` (en una media, 3): una muesca en la línea y el
 *     número a su lado, sin caja (que no parezca un puesto);
 *   · SUPERMERCADOS, FARMACIAS y URGENCIAS con el número de su lista, solo en mapas de
 *     menos de `LADO_CON_LUGARES_M` de lado (en uno de 40 km se amontonarían en la salida);
 *   · los SITIOS de la logística (MAPA-RECORRIDO.md §8): la consigna, los cajones y los
 *     puntos de encuentro, solo los que el catálogo tiene situados (`logistica.*.lat/lon`)
 *     y solo en el mapa de la salida y la meta (en el del recorrido se amontonarían);
 *   · la VISTA (`vista`): el recorte del lienzo con TODO lo pintado dentro y margen, en
 *     cualquier carrera (si no cabe en la base, se sale de ella con el fondo liso).
 *
 * LAS ETIQUETAS SON CHINCHETAS COMPACTAS (rediseño 2-dic, el dueño: «META y SALIDA tapan
 * medio mapa»): en el mapa solo la palabra (SALIDA, META, T1…), en una caja pequeña unida
 * a su punto por una raya; el nombre ENTERO del sitio (nunca cortado) va en la leyenda de
 * debajo (`nombre`). La caja, donde menos pisa y NUNCA encima de la línea del recorrido
 * si hay un hueco libre (la línea pesa como otra etiqueta), y siempre dentro del lienzo.
 *
 * Sin trazado (`salida_meta`) no hay línea, ni hitos, ni puestos: la salida, la meta y
 * los sitios. La línea NO se inventa nunca: sin trazado no se une la salida con la meta.
 *
 * Lo llaman la guía (`guia-carrera.ts`), el A4 personal y Nexo; lo pinta
 * `components/preparacion-carrera/mapa-de-la-carrera.tsx`. Puro: ESPEJO idéntico en
 * entrenos-atleta.
 */
import { claseDeColorDelPuesto, type ColorDelPuesto } from "../colores-de-avituallamiento";

import { ASPECTO, LETRA_DEL_NOMBRE, ladoDelEncuadreM, proyector, type BaseDelMapa, type ClaveDelMapa, type MapaBaseDeLaCarrera } from "./base";
import { cadaKmDeLosHitos, colorDeLaRampa, esOscuroEnLaRampa, puntoDelRecorrido, recorridoEnElLienzo, trozoDelRecorrido, type RecorridoEnElLienzo } from "./recorrido-en-el-lienzo";
import { acumulado, decodificarTrazado, metrosEntre, type LatLon } from "./trazado";
/** Salida y meta a menos de esto: una etiqueta. */
export const JUNTOS_M = 150;
/** El punto de la logística a más de esto del extremo de la línea es otro sitio: sin nombre. */
export const CASA_CON_LA_LINEA_M = 500;
/** Mapas de más lado no llevan los sitios cercanos. */
export const LADO_CON_LUGARES_M = 15_000;
/** Los sitios de la logística que van al mapa de la salida y la meta. */
export const SITIOS_DE_LA_LOGISTICA = ["consigna", "cajones", "encuentro"] as const;
export type SitioDeLaLogisticaEnElMapa = (typeof SITIOS_DE_LA_LOGISTICA)[number];
export const COLORES_DEL_SITIO: Record<SitioDeLaLogisticaEnElMapa, string> = { consigna: "#6b4c9a", cajones: "#1f5f8b", encuentro: "#0f766e" };
export const NOMBRE_DEL_SITIO: Record<SitioDeLaLogisticaEnElMapa, string> = { consigna: "CONSIGNA", cajones: "CAJONES", encuentro: "ENCUENTRO" };

/** Los sitios de `carreras_entorno` que van al mapa (decisión del dueño). */
export const TIPOS_EN_EL_MAPA = ["supermercado", "farmacia", "urgencias"] as const;
export type TipoEnElMapa = (typeof TIPOS_EN_EL_MAPA)[number];
/** Los colores de esos sitios (los de la hoja «Alrededores»). */
export const COLORES_DEL_LUGAR: Record<TipoEnElMapa, string> = { supermercado: "#7d5f2c", farmacia: "#147739", urgencias: "#c30000" };
export const NOMBRE_DEL_LUGAR: Record<TipoEnElMapa, string> = { supermercado: "supermercado", farmacia: "farmacia", urgencias: "urgencias" };

/**
 * El crédito que va IMPRESO y a la vista bajo cada mapa (VALIDACION-SALUD-CONSUMO §6.4:
 * la URL entera de la licencia en papel; openfreemap.org: «© OpenMapTiles Data from
 * OpenStreetMap» en impresos). En español, con la fórmula de la ODbL («colaboradores de
 * OpenStreetMap»), como el crédito dentro del mapa de «Alrededores» (6-dic). Lo usa también
 * esa hoja.
 */
export const ATRIBUCION_DEL_MAPA = "Mapa: OpenFreeMap © OpenMapTiles · © colaboradores de OpenStreetMap, ODbL · openstreetmap.org/copyright";

/* ── Lo que entra ────────────────────────────────────────────────────────── */

export interface PuntoConNombre {
  lat: number;
  lon: number;
  lugar: string | null;
}

export interface EntradaDelPlano {
  clave: ClaveDelMapa;
  base: BaseDelMapa;
  /** La línea de UNA vuelta, [lat, lon]; `null` sin trazado. */
  trazado: readonly LatLon[] | null;
  /** La distancia OFICIAL del tramo entero (km); sin ella, la de la línea por las vueltas. */
  distancia_km: number | null;
  vueltas: number;
  triatlon: boolean;
  /** La salida y la meta de la logística del catálogo. */
  salida: PuntoConNombre | null;
  meta: PuntoConNombre | null;
  /** Los puestos del tramo, en km del tramo entero. */
  puestos: ReadonlyArray<{ km: number; clases: readonly string[] }>;
  /** Los sitios cercanos ya numerados (los mismos números que la lista); los de otros tipos se ignoran. */
  lugares: ReadonlyArray<{ lat: number; lon: number; tipo: string; n: number | null; nombre: string }>;
  /** La línea es de OpenStreetMap (no del organizador). */
  trazado_de_osm: boolean;
  /** La línea se rehízo sobre las calles de OSM con la descripción oficial (`osm_reconstruido`). */
  trazado_reconstruido?: boolean;
  /** Los sitios de la logística situados (consigna, cajones, puntos de encuentro). */
  sitios?: ReadonlyArray<{ lat: number; lon: number; tipo: SitioDeLaLogisticaEnElMapa; letra: string | null; lugar: string }>;
}

/* ── Lo que sale ─────────────────────────────────────────────────────────── */

export interface CajaDeEtiqueta {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

export interface ExtremoDelPlano {
  x: number;
  y: number;
  etiqueta: string;
  /** El nombre ENTERO del sitio (nunca cortado): va en la leyenda, no en el mapa. */
  nombre: string | null;
  /** «salida» tinta, «meta» latón, «juntos» tinta con borde latón. */
  tono: "salida" | "meta" | "juntos";
  caja: CajaDeEtiqueta;
}

export interface PlanoParaPintar {
  clave: ClaveDelMapa;
  base: BaseDelMapa;
  /** El trazo SVG de la línea (ya con las pasadas repetidas desplazadas); `null` sin trazado. */
  linea: string | null;
  /** La línea en trozos, cada uno con su color de la rampa por la distancia (de la salida a la meta). */
  trozos: Array<{ d: string; color: string }>;
  /** Las flechas del sentido de la marcha: su punto, su dirección y si van en claro (sobre lo oscuro de la rampa). */
  flechas: Array<{ x: number; y: number; dx: number; dy: number; clara: boolean }>;
  /** Los hitos de km: la muesca en la línea (`x`, `y`, con la dirección `dx`, `dy`) y el número en `caja` (centrado). */
  hitos: Array<{ km: number; x: number; y: number; dx: number; dy: number; caja: CajaDeEtiqueta }>;
  /** Los puestos: su punto en la línea y su etiqueta (la gota y el km) en `caja`, unida por una raya si se aparta. */
  puestos: Array<{ x: number; y: number; color: ColorDelPuesto; km: string; caja: CajaDeEtiqueta }>;
  extremos: ExtremoDelPlano[];
  lugares: Array<{ x: number; y: number; n: number | null; tipo: TipoEnElMapa; nombre: string }>;
  /** Los sitios de la logística, con su etiqueta corta en el mapa; su lugar entero va en la leyenda. */
  sitios: Array<{ x: number; y: number; tipo: SitioDeLaLogisticaEnElMapa; letra: string | null; etiqueta: string; lugar: string; caja: CajaDeEtiqueta }>;
  /** `cadaKm`: cada cuántos km un hito (0 sin hitos); `sentido`: lleva flechas. */
  leyenda: { puestos: ColorDelPuesto[]; lugares: TipoEnElMapa[]; hitos: boolean; cadaKm: number; sentido: boolean };
  /** El recorte del lienzo que se pinta (`viewBox`): todo lo pintado, con margen. */
  vista: CajaDeEtiqueta;
  /** Lo que hay que decir de la línea (vueltas, OSM). */
  nota: string | null;
  credito: string;
  /** Las vueltas de la línea: con una, se le ponen encima los tramos del ritmo (`capaDelRitmo`). */
  vueltas?: number;
  /**
   * (4-dic) Lo mismo en coordenadas, para el mapa INTERACTIVO de la web de Nexo (`mapa-vivo-del-recorrido.tsx`,
   * MapLibre): la línea de UNA vuelta [lat, lon], la distancia del tramo entero, la salida, la meta y los
   * puestos (km del tramo entero). El SVG de arriba no lo usa; el PDF sigue con el SVG.
   */
  geo?: {
    trazado: LatLon[] | null;
    distancia_km: number;
    salida: PuntoConNombre | null;
    meta: PuntoConNombre | null;
    puestos: Array<{ km: number; clases: string[] }>;
  };
}

/* ── Medidas (unidades del lienzo, 1000 de ancho) ────────────────────────── */

/**
 * Medidas en unidades del lienzo (1000 de ancho). El mapa se ve de ~340 px (el móvil) a
 * ~830 px (Nexo en escritorio) y ~680 px (A4): la letra de la etiqueta, 26 unidades, da
 * de 9 a 21 px; la caja de una etiqueta, ~100 × 38 unidades.
 */
export const MEDIDAS_DEL_PLANO = {
  letraEtiqueta: 26,
  /** El relleno de la caja de una etiqueta, a cada lado y arriba y abajo. */
  rellenoEtiqueta: 11,
  letraSitio: 20,
  radioSitio: 15,
  /** El número del hito (sin caja), junto a la línea. */
  letraHito: 25,
  /** El punto del puesto en la línea. */
  radioPuesto: 8.5,
  /** La etiqueta del puesto: la gota y su km. */
  letraPuesto: 24,
  gotaPuesto: 17,
  radioLugar: 18,
  letraLugar: 20,
  linea: 10,
  /** La línea con los tramos del ritmo, coloreada (`colorDelTrazo`): más gruesa, que el color se lea en el PDF móvil. Su halo, `MEDIA_LINEA` a cada lado. */
  lineaDelRitmo: 12,
} as const;

/** Lo que ocupa a lo ancho un texto (unidades del lienzo): por encima, para que nunca se salga de su caja. */
const anchoDe = (t: string, letra: number, mayusculas = false) => t.length * letra * (mayusculas ? 0.72 : 0.6);
const solapan = (a: CajaDeEtiqueta, b: CajaDeEtiqueta, holgura = 0) =>
  a.x < b.x + b.ancho + holgura && a.x + a.ancho + holgura > b.x && a.y < b.y + b.alto + holgura && a.y + a.alto + holgura > b.y;
const redondo = (v: number) => Math.round(v * 10) / 10;

/** Lo que ocupa un nombre de la base (pintado centrado en x, con la línea base en y). */
export function cajaDelNombre(n: BaseDelMapa["nombres"][number]): CajaDeEtiqueta {
  const letra = LETRA_DEL_NOMBRE[n.rango];
  const ancho = (n.rango === 3 ? 0.72 : 0.6) * letra * n.texto.length + (n.rango === 3 ? n.texto.length : 0);
  return { x: n.x - ancho / 2, y: n.y - letra, ancho, alto: letra + 4 };
}

/** Lo que paga una etiqueta por irse lejos de su punto (en las unidades del coste: una etiqueta pisada pesa 20, un sitio 8). */
const LEJOS = 6;

/**
 * La caja de una etiqueta junto a su punto: de las cuatro esquinas (arriba o abajo, a la
 * derecha o a la izquierda), la que menos pisa lo que ya hay (otras etiquetas, los
 * sitios numerados, los nombres de la base) sin salirse del lienzo.
 */
/** Lo que una etiqueta no debería pisar, con lo que pesa pisarlo (un sitio numerado es un dato; un nombre de barrio, contexto). */
type Obstaculo = CajaDeEtiqueta & { peso: number };
/**
 * Lo que pesa pisar OTRA etiqueta o el punto de un sitio de la logística (QA 4-dic, el mapa de
 * «mi hotel»: con la consigna, los cajones y los puntos de encuentro cerca de la salida, la META
 * y sus etiquetas se pisaban entre sí). Más que unos cuantos trozos de línea (12 cada uno): una
 * etiqueta encima de otra no se lee; encima de la línea, sí.
 */
const PISAR_OTRA_ETIQUETA = 60;

/** Los obstáculos repartidos en celdas de `LADO` unidades: `cerca(c)` da los que pueden tocar `c` (con 4 de holgura), cada uno una vez. */
function indiceDeObstaculos<T extends CajaDeEtiqueta>(obstaculos: readonly T[]): (c: CajaDeEtiqueta) => T[] {
  const LADO = 64;
  const celdas = new Map<number, number[]>();
  const clave = (i: number, j: number) => i * 100_003 + j;
  const rango = (c: CajaDeEtiqueta, h: number) => [Math.floor((c.x - h) / LADO), Math.floor((c.x + c.ancho + h) / LADO), Math.floor((c.y - h) / LADO), Math.floor((c.y + c.alto + h) / LADO)] as const;
  obstaculos.forEach((o, k) => {
    const [i0, i1, j0, j1] = rango(o, 0);
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const lista = celdas.get(clave(i, j));
        if (lista) lista.push(k);
        else celdas.set(clave(i, j), [k]);
      }
  });
  return (c) => {
    const [i0, i1, j0, j1] = rango(c, 4);
    const vistos = new Set<number>();
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const k of celdas.get(clave(i, j)) ?? []) vistos.add(k);
    return [...vistos].map((k) => obstaculos[k]!);
  };
}

function cajaDe(
  x: number,
  y: number,
  etiqueta: string,
  b: BaseDelMapa,
  prefiereArriba: boolean,
  obstaculos: readonly Obstaculo[],
  letra: number = MEDIDAS_DEL_PLANO.letraEtiqueta,
  /** La medida de la caja, si no es la de la palabra en mayúsculas (la del puesto lleva la gota). */
  medida?: { ancho: number; alto: number },
): CajaDeEtiqueta {
  const R = MEDIDAS_DEL_PLANO.rellenoEtiqueta;
  const ancho = Math.min(b.ancho - 12, medida?.ancho ?? anchoDe(etiqueta, letra, true) + 2 * R);
  const alto = medida?.alto ?? letra + 2 * R;
  const dentro = (bx: number, by: number): CajaDeEtiqueta => ({
    x: redondo(Math.max(6, Math.min(b.ancho - 6 - ancho, bx))),
    y: redondo(Math.max(6, Math.min(b.alto - 6 - alto, by))),
    ancho: redondo(ancho),
    alto: redondo(alto),
  });
  // Cerca del punto primero; si ahí pisa algo, un poco más lejos (sigue la raya del punto).
  const verticales = (prefiereArriba ? [y - alto - 12, y + 12] : [y + 12, y - alto - 12]).flatMap((v, i) => [v, v + (v < y ? -1 : 1) * (50 + i)]);
  const candidatas = verticales.flatMap((by) => [dentro(x + 14, by), dentro(x - 14 - ancho, by), dentro(x - ancho / 2, by)]);
  // La raya de la caja a su punto también cruza cosas: cada trozo que pisa una (la línea, un puesto) cuenta un poco.
  // Los obstáculos, por celdas del lienzo: cada caja candidata mira solo los de su zona (un maratón con sus
  // puestos y sus etiquetas son miles; mirarlos todos en cada candidata de la rejilla tardaba segundos).
  const todos = indiceDeObstaculos(obstaculos);
  const fuertes = indiceDeObstaculos(obstaculos.filter((o) => o.peso >= 3));
  const coste = (c: CajaDeEtiqueta) => {
    const tapaElPunto = x >= c.x - 10 && x <= c.x + c.ancho + 10 && y >= c.y - 10 && y <= c.y + c.alto + 10 ? 50 : 0;
    // Cruzar la línea, poco; pasar por encima de un puesto o de otra etiqueta, mucho.
    const muestras = muestrasDeLaRaya(x, y, c, 6);
    let raya = 0;
    if (muestras.length > 0) {
      const xs = muestras.map((m) => m[0]);
      const ys = muestras.map((m) => m[1]);
      const cerca = fuertes({ x: Math.min(...xs), y: Math.min(...ys), ancho: Math.max(...xs) - Math.min(...xs), alto: Math.max(...ys) - Math.min(...ys) });
      for (const [px, py] of muestras) {
        const pisa = cerca.filter((o) => px > o.x && px < o.x + o.ancho && py > o.y && py < o.y + o.alto);
        raya += pisa.some((o) => o.peso >= 20) ? 5 : pisa.length > 0 ? 0.25 : 0;
      }
    }
    return tapaElPunto + raya + todos(c).reduce((n, o) => n + (solapan(c, o, 2) ? o.peso : 0), 0);
  };
  // A igual coste, la más cercana (las primeras de la lista).
  const cerca = candidatas.reduce((mejor, c) => (coste(c) < coste(mejor) ? c : mejor), candidatas[0]!);
  // Si cerca no queda sitio libre de otra etiqueta o de un sitio numerado (QA 30-nov,
  // Valencia: la salida y la meta a 300 m, al borde del lienzo, y la meta tapaba la
  // salida), más lejos: la raya une la caja con su punto. Lejos paga `LEJOS`: solo gana
  // si de verdad pisa menos (un nombre de barrio no basta para alejarla).
  if (coste(cerca) < LEJOS) return cerca;
  const lejos = [120, 200, 290]
    .flatMap((d) => [y - alto - 12 - d, y + 12 + d])
    .flatMap((by) => [dentro(x + 14, by), dentro(x - 14 - ancho, by), dentro(x - ancho / 2, by)]);
  let mejor = { caja: cerca, n: coste(cerca) };
  for (const c of lejos) {
    const n = coste(c) + LEJOS;
    if (n < mejor.n) mejor = { caja: c, n };
  }
  if (mejor.n < 2 * LEJOS) return mejor.caja;
  // Último recurso (QA 30-nov, «que no se sobreescriba nada»): una rejilla por todo el
  // lienzo; gana la que menos pisa y, a igual, la más cercana (la raya llega).
  for (let gy = 6; gy <= b.alto - alto - 6; gy += 30)
    for (let gx = 6; gx <= b.ancho - ancho - 6; gx += 30) {
      const c = dentro(gx, gy);
      const n = coste(c) + 2 * LEJOS + Math.hypot(c.x + c.ancho / 2 - x, c.y + c.alto / 2 - y) / 40;
      if (n < mejor.n) mejor = { caja: c, n };
    }
  return mejor.caja;
}

/**
 * La línea como puntos cada `paso` unidades del lienzo (para saber si algo la pisa:
 * con solo los vértices, un tramo recto largo no estorbaría).
 */
export function muestrasDeLaLinea(puntos: ReadonlyArray<readonly [number, number]>, paso = 6): Array<[number, number]> {
  const fuera: Array<[number, number]> = [];
  for (let i = 0; i < puntos.length; i++) {
    const [x, y] = puntos[i]!;
    if (i === 0) {
      fuera.push([x, y]);
      continue;
    }
    const [ax, ay] = puntos[i - 1]!;
    const n = Math.max(1, Math.ceil(Math.hypot(x - ax, y - ay) / paso));
    for (let k = 1; k <= n; k++) fuera.push([ax + ((x - ax) * k) / n, ay + ((y - ay) * k) / n]);
  }
  return fuera;
}

/** La raya de un punto a su caja (hasta el borde más cercano), en puntos cada `paso`; la pinta `mapa-de-la-carrera.tsx`. */
export function muestrasDeLaRaya(x: number, y: number, c: CajaDeEtiqueta, paso = 6): Array<[number, number]> {
  const fx = Math.min(Math.max(x, c.x), c.x + c.ancho);
  const fy = Math.min(Math.max(y, c.y), c.y + c.alto);
  const largo = Math.hypot(fx - x, fy - y);
  // Sin el arranque (el punto) ni la llegada (la caja): eso no es cruzar nada.
  const n = Math.floor(largo / paso);
  const fuera: Array<[number, number]> = [];
  for (let k = 2; k < n - 1; k++) fuera.push([x + ((fx - x) * k) / n, y + ((fy - y) * k) / n]);
  return fuera;
}

/** Medio grosor de la línea con su halo blanco (lo que no debe pisar nada que no sea un puesto). */
export const MEDIA_LINEA = MEDIDAS_DEL_PLANO.linea + 2;


/** Los extremos de la línea (o de la logística sin línea), con su etiqueta y su caja. */
function extremosDe(e: EntradaDelPlano, p: (q: LatLon) => [number, number], obstaculos: readonly Obstaculo[]): ExtremoDelPlano[] {
  const t = e.trazado && e.trazado.length >= 2 ? e.trazado : null;
  const etiquetas: [string, string] = e.triatlon && e.clave === "bici" ? ["T1", "T2"] : e.triatlon && e.clave === "carrera" ? ["T2", "META"] : ["SALIDA", "META"];
  const conNombre = (etq: string) => etq === "SALIDA" || etq === "META";
  const elegir = (extremo: LatLon | null, oficial: PuntoConNombre | null, etq: string): { punto: LatLon; nombre: string | null } | null => {
    const o = oficial && conNombre(etq) ? ([oficial.lat, oficial.lon] as LatLon) : null;
    if (!extremo) return o ? { punto: o, nombre: oficial!.lugar } : null;
    if (o && metrosEntre(o, extremo) <= CASA_CON_LA_LINEA_M) return { punto: o, nombre: oficial!.lugar };
    return { punto: extremo, nombre: null };
  };
  const ini = elegir(t ? t[0]! : null, e.salida, etiquetas[0]);
  const fin = elegir(t ? t[t.length - 1]! : null, e.meta, etiquetas[1]);
  const fuera: ExtremoDelPlano[] = [];
  // El punto del OTRO extremo tampoco se tapa (el suyo ya lo mira `cajaDe`).
  const puntoDe = (q: LatLon): Obstaculo => {
    const [x, y] = p(q);
    return { x: x - 16, y: y - 16, ancho: 32, alto: 32, peso: 20 };
  };
  const poner = (punto: LatLon, etiqueta: string, nombre: string | null, tono: ExtremoDelPlano["tono"], arriba: boolean) => {
    const [x, y] = p(punto);
    const otros = [ini, fin].filter((u): u is NonNullable<typeof u> => !!u && u.punto !== punto).map((u) => puntoDe(u.punto));
    const caja = cajaDe(x, y, etiqueta, e.base, arriba, [...obstaculos, ...otros, ...fuera.map((f) => ({ ...f.caja, peso: 20 }))]);
    fuera.push({ x: redondo(x), y: redondo(y), etiqueta, nombre, tono, caja });
  };
  if (ini && fin && metrosEntre(ini.punto, fin.punto) <= JUNTOS_M) {
    const nombre = ini.nombre ?? fin.nombre;
    poner(ini.punto, `${etiquetas[0]} Y ${etiquetas[1]}`, nombre, "juntos", true);
  } else {
    if (ini) poner(ini.punto, etiquetas[0], ini.nombre, etiquetas[0] === "META" ? "meta" : "salida", true);
    if (fin) poner(fin.punto, etiquetas[1], fin.nombre, etiquetas[1] === "META" ? "meta" : "salida", false);
  }
  return fuera;
}

/** El margen de la vista alrededor de todo lo pintado (unidades del lienzo). */
export const MARGEN_DE_LA_VISTA = 24;
/** La vista nunca es más estrecha que esta parte del lienzo: más cerca, la letra crecería de más. */
const VISTA_MINIMA = 0.62;

/** Lo que ocupa la etiqueta de un puesto (la gota y el km), centrada en su caja. */
export function medidaDelPuesto(km: string): { ancho: number; alto: number } {
  const M = MEDIDAS_DEL_PLANO;
  return { ancho: redondo(9 + M.gotaPuesto * 0.7 + 5 + anchoDe(km, M.letraPuesto) + 9), alto: M.letraPuesto + 12 };
}

/** Lo que ocupa el número de un hito (sin caja: el número con su halo blanco). */
const medidaDelHito = (km: number) => ({ ancho: String(km).length * MEDIDAS_DEL_PLANO.letraHito * 0.64 + 6, alto: MEDIDAS_DEL_PLANO.letraHito + 4 });

/**
 * LA VISTA: la caja que lleva todo lo pintado con `MARGEN_DE_LA_VISTA`, con la forma de la base
 * permitida (`ASPECTO`), dentro de la base si cabe y, si no, centrada en lo pintado (fuera de la
 * base, el fondo liso). Vale para cualquier carrera: es lo pintado lo que manda, no la base.
 */
export function vistaDe(cosas: readonly CajaDeEtiqueta[], b: Pick<BaseDelMapa, "ancho" | "alto">, aspecto?: number): CajaDeEtiqueta {
  if (cosas.length === 0) return { x: 0, y: 0, ancho: b.ancho, alto: b.alto };
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const c of cosas) {
    x0 = Math.min(x0, c.x);
    y0 = Math.min(y0, c.y);
    x1 = Math.max(x1, c.x + c.ancho);
    y1 = Math.max(y1, c.y + c.alto);
  }
  [x0, y0, x1, y1] = [x0 - MARGEN_DE_LA_VISTA, y0 - MARGEN_DE_LA_VISTA, x1 + MARGEN_DE_LA_VISTA, y1 + MARGEN_DE_LA_VISTA];
  const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
  let w = Math.max(x1 - x0, VISTA_MINIMA * b.ancho);
  let h = y1 - y0;
  if (aspecto) {
    // La forma ya decidida (la de la vista del plano): se crece por el lado que haga falta.
    if (h / w > aspecto) w = h / aspecto;
    else h = w * aspecto;
  } else {
    if (h / w < ASPECTO.min) h = w * ASPECTO.min;
    if (h / w > ASPECTO.max) w = h / ASPECTO.max;
  }
  const colocar = (centro: number, lado: number, tope: number) => (lado <= tope ? Math.min(Math.max(0, centro - lado / 2), tope - lado) : centro - lado / 2);
  return { x: redondo(colocar(cx, w, b.ancho)), y: redondo(colocar(cy, h, b.alto)), ancho: redondo(w), alto: redondo(h) };
}

/** La vista de un plano con más cosas dentro (las etiquetas de los tramos del ritmo), con su MISMA forma. */
export function vistaConCajas(pl: Pick<PlanoParaPintar, "vista" | "base">, cajas: readonly CajaDeEtiqueta[]): CajaDeEtiqueta {
  const v = pl.vista;
  const fuera = cajas.filter((c) => c.x < v.x + MARGEN_DE_LA_VISTA || c.y < v.y + MARGEN_DE_LA_VISTA || c.x + c.ancho > v.x + v.ancho - MARGEN_DE_LA_VISTA || c.y + c.alto > v.y + v.alto - MARGEN_DE_LA_VISTA);
  if (fuera.length === 0) return v;
  const dentro = { x: v.x + MARGEN_DE_LA_VISTA, y: v.y + MARGEN_DE_LA_VISTA, ancho: v.ancho - 2 * MARGEN_DE_LA_VISTA, alto: v.alto - 2 * MARGEN_DE_LA_VISTA };
  return vistaDe([dentro, ...cajas], pl.base, v.alto / v.ancho);
}

export function planoParaPintar(e: EntradaDelPlano): PlanoParaPintar {
  const b = e.base;
  const p = proyector(b);
  const M = MEDIDAS_DEL_PLANO;
  const t = e.trazado && e.trazado.length >= 2 ? e.trazado : null;
  const vueltas = Math.max(1, Math.round(e.vueltas || 1));
  const acum = t ? acumulado(t) : [];
  const largoKm = acum.length ? acum[acum.length - 1]! / 1000 : 0;
  const total = e.distancia_km && e.distancia_km > 0 ? e.distancia_km : largoKm * vueltas;
  const vuelta = total / vueltas;

  // La línea en el lienzo, con las pasadas repetidas separadas (`recorrido-en-el-lienzo.ts`).
  const rec: RecorridoEnElLienzo | null = t ? recorridoEnElLienzo(t.map((q) => p(q))) : null;
  const linea = rec ? rec.puntos.map(([x, y], i) => `${i === 0 ? "M" : "L"}${redondo(x)} ${redondo(y)}`).join("") : null;
  const muestras = rec ? muestrasDeLaLinea(rec.puntos) : [];
  /** Un km de la vuelta → su sitio en la línea (proporcional a lo recorrido). */
  const enElKm = (km: number) => (rec && vuelta > 0 ? puntoDelRecorrido(rec, km / vuelta) : null);
  const pisaLaLinea = (c: CajaDeEtiqueta, holgura = MEDIA_LINEA) => muestras.some(([x, y]) => x > c.x - holgura && x < c.x + c.ancho + holgura && y > c.y - holgura && y < c.y + c.alto + holgura);
  const circuloPisaLaLinea = (cx: number, cy: number, r: number) => muestras.some(([x, y]) => Math.hypot(x - cx, y - cy) < r + MEDIA_LINEA);
  const caja = (x: number, y: number, r: number): CajaDeEtiqueta => ({ x: x - r, y: y - r, ancho: 2 * r, alto: 2 * r });

  // La línea por la distancia: trozos cortos, cada uno con su color de la rampa.
  const TROZOS = 48;
  const trozos: PlanoParaPintar["trozos"] = rec ? Array.from({ length: TROZOS }, (_, k) => ({ d: trozoDelRecorrido(rec, k / TROZOS, (k + 1) / TROZOS), color: colorDeLaRampa((k + 0.5) / TROZOS) })) : [];

  // Los puestos: en su sitio de la vuelta; dos en el mismo sitio, uno (con el color que manda).
  const crudos: Array<{ x: number; y: number; color: ColorDelPuesto; kms: number[] }> = [];
  if (rec && vuelta > 0) {
    const peso: Record<ColorDelPuesto, number> = { agua: 0, solido: 1, gel: 2 };
    for (const q of e.puestos) {
      if (!(q.km >= 0) || q.km > total + 1e-9) continue;
      let k = vueltas > 1 ? q.km % vuelta : q.km;
      if (vueltas > 1 && k < 1e-6 && q.km > 0) k = vuelta;
      const r = enElKm(Math.min(k, vuelta));
      if (!r) continue;
      if (r.x < 0 || r.x > b.ancho || r.y < 0 || r.y > b.alto) continue;
      const color = claseDeColorDelPuesto(q.clases);
      // Con vueltas, el km de la vuelta (la nota dice cuántas se dan); sin ellas, el de la carrera.
      const km = vueltas > 1 ? k : q.km;
      const ya = crudos.find((u) => Math.hypot(u.x - r.x, u.y - r.y) < M.radioPuesto);
      if (ya) {
        if (peso[color] > peso[ya.color]) ya.color = color;
        if (!ya.kms.some((x) => Math.abs(x - km) < 0.05)) ya.kms.push(km);
        continue;
      }
      crudos.push({ x: redondo(r.x), y: redondo(r.y), color, kms: [km] });
    }
  }
  const cajasDePuestos: Obstaculo[] = crudos.map((q) => ({ ...caja(q.x, q.y, M.radioPuesto + 2), peso: 20 }));

  const nombresDeLaBase: CajaDeEtiqueta[] = b.nombres.map(cajaDelNombre);
  // Los sitios de la logística: dentro del lienzo, con su etiqueta corta (el lugar entero, en la leyenda).
  const sitiosDentro = (e.sitios ?? [])
    .map((s) => {
      const [x, y] = p([s.lat, s.lon]);
      return { ...s, x, y };
    })
    .filter((s) => s.x >= M.radioSitio && s.x <= b.ancho - M.radioSitio && s.y >= M.radioSitio && s.y <= b.alto - M.radioSitio);
  // La línea estorba: una etiqueta encima tapa por dónde se corre (QA 30-nov: «que no se sobreescriba
  // nada»; rediseño 2-dic: «que nunca tape el recorrido»). Con su halo blanco, y cada trozo pisado pesa
  // más que un sitio: solo se pisa si no queda hueco. La raya de una etiqueta sí puede cruzarla.
  const tramosDeLinea: Obstaculo[] = muestras.map(([x, y]) => ({ x: x - MEDIA_LINEA, y: y - MEDIA_LINEA, ancho: 2 * MEDIA_LINEA, alto: 2 * MEDIA_LINEA, peso: 12 }));
  const pinesDeSitios: CajaDeEtiqueta[] = sitiosDentro.map((s) => caja(s.x, s.y, M.radioSitio));
  const extremos = extremosDe(e, p, [...cajasDePuestos, ...pinesDeSitios.map((c) => ({ ...c, peso: PISAR_OTRA_ETIQUETA })), ...nombresDeLaBase.map((c) => ({ ...c, peso: 0.5 })), ...tramosDeLinea]);
  const puntosDeExtremos = extremos.map((x) => caja(x.x, x.y, 16));
  const sitios: PlanoParaPintar["sitios"] = [];
  for (const s of sitiosDentro) {
    const etiqueta = s.letra ? `${NOMBRE_DEL_SITIO[s.tipo]} ${s.letra}` : NOMBRE_DEL_SITIO[s.tipo];
    const ocupado: Obstaculo[] = [
      ...extremos.map((x) => ({ ...x.caja, peso: PISAR_OTRA_ETIQUETA })),
      ...puntosDeExtremos.map((c) => ({ ...c, peso: PISAR_OTRA_ETIQUETA })),
      ...sitios.map((x) => ({ ...x.caja, peso: PISAR_OTRA_ETIQUETA })),
      ...pinesDeSitios.filter((c) => !(Math.abs(c.x + c.ancho / 2 - s.x) < 1e-6 && Math.abs(c.y + c.alto / 2 - s.y) < 1e-6)).map((c) => ({ ...c, peso: PISAR_OTRA_ETIQUETA })),
      ...cajasDePuestos,
      ...nombresDeLaBase.map((c) => ({ ...c, peso: 0.5 })),
      ...tramosDeLinea,
    ];
    const cajaS = cajaDe(s.x, s.y, etiqueta, b, true, ocupado, M.letraSitio);
    sitios.push({ x: redondo(s.x), y: redondo(s.y), tipo: s.tipo, letra: s.letra, etiqueta, lugar: s.lugar, caja: cajaS });
  }

  // Las etiquetas de los puestos (la gota y su km), TODAS: junto a su punto si cabe; si no, más lejos
  // y unida por una raya (como los pines apartados de «Alrededores»). Nunca encima de otra etiqueta.
  const rayaComoObstaculo = (x: number, y: number, c: CajaDeEtiqueta): Obstaculo[] => muestrasDeLaRaya(x, y, c).map(([px, py]) => ({ ...caja(px, py, 3), peso: 20 }));
  const puestos: PlanoParaPintar["puestos"] = [];
  for (const [i, q] of crudos.map((q, i) => [i, q] as const).sort((a, z) => a[1].kms[0]! - z[1].kms[0]!)) {
    const km = q.kms.sort((a, z) => a - z).map(fmtKm).join(" y ");
    const ocupado: Obstaculo[] = [
      ...extremos.flatMap((x) => [{ ...x.caja, peso: PISAR_OTRA_ETIQUETA }, ...rayaComoObstaculo(x.x, x.y, x.caja)]),
      ...puntosDeExtremos.map((c) => ({ ...c, peso: PISAR_OTRA_ETIQUETA })),
      ...sitios.flatMap((x) => [{ ...x.caja, peso: PISAR_OTRA_ETIQUETA }, ...rayaComoObstaculo(x.x, x.y, x.caja)]),
      ...pinesDeSitios.map((c) => ({ ...c, peso: PISAR_OTRA_ETIQUETA })),
      ...puestos.flatMap((x) => [{ ...x.caja, peso: PISAR_OTRA_ETIQUETA }, ...rayaComoObstaculo(x.x, x.y, x.caja)]),
      ...cajasDePuestos.filter((_, j) => j !== i),
      ...nombresDeLaBase.map((c) => ({ ...c, peso: 0.5 })),
      ...tramosDeLinea,
    ];
    puestos.push({ x: q.x, y: q.y, color: q.color, km, caja: cajaDe(q.x, q.y, km, b, true, ocupado, M.letraPuesto, medidaDelPuesto(km)) });
  }

  // Las rayas de las etiquetas a sus puntos: nada se pone encima (un hito sobre la raya de la META parecía suyo).
  const rayas: CajaDeEtiqueta[] = [...extremos, ...sitios, ...puestos].flatMap((x) => muestrasDeLaRaya(x.x, x.y, x.caja).map(([px, py]) => caja(px, py, 3)));
  const ocupadoFijo: CajaDeEtiqueta[] = [...extremos.map((x) => x.caja), ...puntosDeExtremos, ...sitios.map((x) => x.caja), ...pinesDeSitios, ...cajasDePuestos, ...puestos.map((x) => x.caja), ...rayas];

  // Los sitios cercanos: solo en mapas pequeños, dentro del lienzo y SOLO SI CABEN (sin pisar la
  // línea, los puestos, las etiquetas ni otro sitio). Los que no, en la lista de «Alrededores» y su mapa.
  const lugares: PlanoParaPintar["lugares"] = [];
  if (ladoDelEncuadreM(b.caja) <= LADO_CON_LUGARES_M) {
    for (const l of e.lugares) {
      if (!(TIPOS_EN_EL_MAPA as readonly string[]).includes(l.tipo)) continue;
      const [x, y] = p([l.lat, l.lon]);
      if (x < M.radioLugar || x > b.ancho - M.radioLugar || y < M.radioLugar || y > b.alto - M.radioLugar) continue;
      const c = caja(x, y, M.radioLugar + 2);
      if (circuloPisaLaLinea(x, y, M.radioLugar + 2) || ocupadoFijo.some((o) => solapan(c, o, 2)) || lugares.some((u) => Math.hypot(u.x - x, u.y - y) < 2 * M.radioLugar + 4)) continue;
      lugares.push({ x: redondo(x), y: redondo(y), n: l.n, tipo: l.tipo as TipoEnElMapa, nombre: l.nombre });
    }
  }
  const pines: CajaDeEtiqueta[] = lugares.map((l) => caja(l.x, l.y, M.radioLugar));

  // Los hitos: cada `cadaKm` km de la vuelta, sin el de la llegada. Una muesca en la línea y el número
  // al lado, en su perpendicular, sin pisar la línea ni nada (más lejos si hace falta); si no cabe, no va.
  // Donde ya hay un puesto (su gota dice el km), no va: el «15» salía dos veces (QA 6-dic). Y el número
  // no puede quedar más cerca de OTRA pasada que de la suya: no se sabría a cuál va (el «18» de Triana).
  const cadaKm = rec && vuelta > 0 ? cadaKmDeLosHitos(vuelta) : 0;
  const hitos: PlanoParaPintar["hitos"] = [];
  if (cadaKm > 0 && rec) {
    const kmsDePuestos = crudos.flatMap((q) => q.kms);
    for (let km = cadaKm; km < vuelta - 0.5; km += cadaKm) {
      if (kmsDePuestos.some((k) => Math.abs(k - km) < 0.35)) continue;
      const r = enElKm(km);
      if (!r) continue;
      if (crudos.some((q) => Math.hypot(q.x - r.x, q.y - r.y) < 3 * M.radioPuesto)) continue;
      const sHito = (km / vuelta) * rec.largo;
      /** Lo cerca que queda el centro de la caja de otra pasada (más de 120 unidades recorridas de la suya). */
      const otraPasadaMasCerca = (c: CajaDeEtiqueta): boolean => {
        const [cx, cy] = [c.x + c.ancho / 2, c.y + c.alto / 2];
        const propia = Math.hypot(cx - r.x, cy - r.y);
        return rec.puntos.some(([x, y], i) => Math.abs(rec.recorrido[i]! - sHito) > 120 && Math.hypot(cx - x, cy - y) < propia);
      };
      const [nx, ny] = [-r.dy, r.dx];
      const m = medidaDelHito(km);
      const cajaEn = (d: number, sg: number): CajaDeEtiqueta => {
        // El borde de la caja más cercano a la línea queda a `d` de ella.
        const alcance = Math.abs(nx) * (m.ancho / 2) + Math.abs(ny) * (m.alto / 2);
        const [cx, cy] = [r.x + sg * nx * (d + alcance), r.y + sg * ny * (d + alcance)];
        return { x: redondo(cx - m.ancho / 2), y: redondo(cy - m.alto / 2), ancho: redondo(m.ancho), alto: redondo(m.alto) };
      };
      const choques = (c: CajaDeEtiqueta): number => {
        if (c.x < 2 || c.y < 2 || c.x + c.ancho > b.ancho - 2 || c.y + c.alto > b.alto - 2) return 99;
        let n = 0;
        if (pisaLaLinea(c, MEDIA_LINEA - 1)) n += 10;
        if (ocupadoFijo.some((o) => solapan(c, o, 3)) || pines.some((o) => solapan(c, o, 3))) n += 10;
        if (hitos.some((h) => solapan(c, h.caja, 4))) n += 10;
        if (otraPasadaMasCerca(c)) n += 10;
        n += 0.5 * nombresDeLaBase.filter((o) => solapan(c, o, 1)).length;
        return n;
      };
      const lados = [0, 10, 22]
        .flatMap((extra) => [1, -1].map((sg) => ({ c: cajaEn(MEDIA_LINEA + 6 + extra, sg), extra })))
        .map((l) => ({ ...l, n: choques(l.c) + l.extra / 100 }));
      const mejor = lados.reduce((a, c) => (c.n < a.n ? c : a), lados[0]!);
      if (mejor.n >= 10) continue;
      hitos.push({ km, x: redondo(r.x), y: redondo(r.y), dx: redondo(r.dx * 1000) / 1000, dy: redondo(r.dy * 1000) / 1000, caja: mejor.c });
    }
  }

  // Las flechas del sentido de la marcha: a medio camino entre hitos (cada `cadaKm`), sobre la línea,
  // lejos de los puntos, de las muescas y de otra flecha; en claro sobre lo oscuro de la rampa.
  const flechas: PlanoParaPintar["flechas"] = [];
  if (cadaKm > 0) {
    const puntos: Array<readonly [number, number]> = [...crudos.map((q) => [q.x, q.y] as const), ...extremos.map((x) => [x.x, x.y] as const), ...hitos.map((h) => [h.x, h.y] as const)];
    for (let km = cadaKm / 2; km < vuelta - cadaKm * 0.3; km += cadaKm) {
      const r = enElKm(km);
      if (!r) continue;
      if (puntos.some(([x, y]) => Math.hypot(x - r.x, y - r.y) < 42) || flechas.some((f) => Math.hypot(f.x - r.x, f.y - r.y) < 60)) continue;
      flechas.push({ x: redondo(r.x), y: redondo(r.y), dx: redondo(r.dx * 1000) / 1000, dy: redondo(r.dy * 1000) / 1000, clara: esOscuroEnLaRampa(km / vuelta) });
    }
  }

  // La vista: todo lo pintado dentro, con margen (sin línea, la base entera).
  const vista = rec
    ? vistaDe(
        [
          ...muestras.map(([x, y]) => caja(x, y, MEDIA_LINEA + 2)),
          ...extremos.flatMap((x) => [x.caja, caja(x.x, x.y, 16)]),
          ...puestos.flatMap((q) => [q.caja, caja(q.x, q.y, M.radioPuesto)]),
          ...sitios.flatMap((s) => [s.caja, caja(s.x, s.y, M.radioSitio)]),
          ...lugares.map((l) => caja(l.x, l.y, M.radioLugar)),
          ...hitos.map((h) => h.caja),
        ],
        b,
      )
    : { x: 0, y: 0, ancho: b.ancho, alto: b.alto };

  // Los nombres de la base (barrios, pueblos) son contexto: el que pisa la línea o un dato se
  // aparta un poco (arriba, abajo o a un lado de su sitio); si aun así pisa o se sale de la vista, no se pinta.
  const datos: CajaDeEtiqueta[] = [...ocupadoFijo, ...pines, ...hitos.map((h) => h.caja), ...flechas.map((f) => caja(f.x, f.y, 21))];
  const nombresVisibles: BaseDelMapa["nombres"] = [];
  for (const n of b.nombres) {
    const c0 = cajaDelNombre(n);
    const dy = c0.alto + 6;
    const dx = c0.ancho / 2 + 10;
    const libre = [[0, 0], [0, -dy], [0, dy], [dx, 0], [-dx, 0], [0, -2 * dy], [0, 2 * dy]]
      .map(([ox, oy]) => ({ ...n, x: redondo(n.x + ox!), y: redondo(n.y + oy!) }))
      .find((m) => {
        const c = cajaDelNombre(m);
        const enLaVista = c.x >= vista.x + 2 && c.y >= vista.y + 2 && c.x + c.ancho <= vista.x + vista.ancho - 2 && c.y + c.alto <= vista.y + vista.alto - 2;
        return enLaVista && c.x >= 2 && c.y >= 2 && c.x + c.ancho <= b.ancho - 2 && c.y + c.alto <= b.alto - 2 && !pisaLaLinea(c, MEDIA_LINEA - 2) && !datos.some((o) => solapan(c, o, 2)) && !nombresVisibles.some((o) => solapan(c, cajaDelNombre(o), 2));
      });
    if (libre) nombresVisibles.push(libre);
  }

  const notas = [
    vueltas > 1 && t ? `una vuelta de ${fmtKm(vuelta)} km: se da ${vueltas} veces` : null,
    t && e.trazado_reconstruido
      ? "trazado reconstruido sobre OpenStreetMap con la tabla oficial de km"
      : t && e.trazado_de_osm
        ? "trazado de OpenStreetMap: puede no ser el de esta edición"
        : null,
  ].filter((x): x is string => !!x);
  const orden: ColorDelPuesto[] = ["agua", "solido", "gel"];
  return {
    clave: e.clave,
    base: { ...b, nombres: nombresVisibles },
    linea,
    trozos,
    flechas,
    hitos,
    puestos,
    extremos,
    lugares,
    sitios,
    leyenda: {
      puestos: orden.filter((c) => puestos.some((q) => q.color === c)),
      lugares: TIPOS_EN_EL_MAPA.filter((x) => lugares.some((l) => l.tipo === x)),
      hitos: hitos.length > 0,
      cadaKm: hitos.length > 0 ? cadaKm : 0,
      sentido: flechas.length > 0,
    },
    vista,
    nota: notas.length > 0 ? notas.join(" · ") : null,
    credito: t && e.trazado_de_osm ? `${ATRIBUCION_DEL_MAPA} · Trazado © OpenStreetMap` : ATRIBUCION_DEL_MAPA,
    vueltas,
    geo: { trazado: t ? t.map((q) => [q[0], q[1]] as LatLon) : null, distancia_km: total, salida: e.salida, meta: e.meta, puestos: e.puestos.map((q) => ({ km: q.km, clases: [...q.clases] })) },
  };
}

/* ── El plan de ritmo, encima de la línea ────────────────────────────────── */

/** Un tramo del plan de ritmo tal como va al mapa: sus km, su pendiente y su etiqueta ya escrita (la de la gráfica). */
export interface TramoParaElPlano {
  desde_km: number;
  hasta_km: number;
  tipo: "subida" | "bajada" | "llano";
  /** El texto entero de su etiqueta («+2 % ↓ 7»): mide su caja. */
  etiqueta: string;
}

/** Lo que el mapa pinta del plan de ritmo: la línea por tramos, los cortes y una etiqueta por tramo. */
export interface CapaDelRitmo {
  trozos: Array<{ i: number; tipo: TramoParaElPlano["tipo"]; d: string }>;
  /** Los km donde cambia de tramo: un punto de la línea y su dirección (para la raya de corte). */
  cortes: Array<{ km: number; x: number; y: number; dx: number; dy: number }>;
  /** La etiqueta de cada tramo, en su caja libre, unida al punto medio del tramo por una raya. */
  etiquetas: Array<{ i: number; x: number; y: number; caja: CajaDeEtiqueta }>;
  /** Los nombres de la base que quedan: un barrio que pisa la etiqueta de un tramo CEDE (se oculta); la etiqueta, no. */
  nombres: BaseDelMapa["nombres"];
  /** La letra con la que caben todas las etiquetas (`LETRAS_DEL_TRAMO`): la pinta `mapa-de-la-carrera.tsx`. */
  letra: number;
}

/**
 * Las letras de las etiquetas de los tramos (unidades del lienzo), de mayor a menor: la mayor con la
 * que caben todas sin pisar otra etiqueta, un punto ni un hito, y cerca de su tramo. En la hoja del
 * móvil el mapa mide ~226 px (1000 unidades): 34 son ~8 px; la menor, 22, aún más que los hitos (19).
 * QA 4-dic: a 20 eran diminutas (Sevilla, 8 tramos, cabe a 34); con 12 tramos en un mapa apaisado
 * (Valencia) a 34 se pisaban.
 */
export const LETRAS_DEL_TRAMO = [34, 30, 26, 22] as const;
/** Lo más lejos de su punto (unidades del lienzo) que va una etiqueta antes de probar una letra menor: más, y la raya cruza el mapa. */
const LEJOS_DE_SU_TRAMO = 160;

/**
 * LOS TRAMOS DEL PLAN DE RITMO EN EL MAPA (encargo del dueño, 4-dic: «píntalo también en el mapa
 * del recorrido»): la línea partida en los mismos km que la gráfica y su tabla (`plan.tramos`),
 * una raya en cada corte y una etiqueta por tramo. Las etiquetas se colocan con el MISMO
 * mecanismo que la salida, la meta y los sitios (`cajaDe`): sin pisar otra etiqueta, un punto,
 * un hito, un puesto ni la línea si hay hueco. Solo con UNA vuelta (con varias, los tramos se
 * superponen); si no, `null` y el mapa sale como siempre. Los km, los del plan: su último
 * tramo acaba en la meta, que es el final de la línea. Un nombre de barrio no aparta a una
 * etiqueta de tramo: si la pisa, el nombre se oculta (`nombres`; encargo del dueño, 4-dic).
 */
export function capaDelRitmo(pl: PlanoParaPintar, tramos: readonly TramoParaElPlano[]): CapaDelRitmo | null {
  if (!pl.linea || tramos.length === 0 || (pl.vueltas ?? 1) !== 1) return null;
  const total = tramos.at(-1)!.hasta_km;
  if (!(total > 0)) return null;
  const pts = [...pl.linea.matchAll(/[ML]([\d.-]+) ([\d.-]+)/g)].map((m) => [Number(m[1]), Number(m[2])] as [number, number]);
  if (pts.length < 2) return null;
  const acum = [0];
  for (let i = 1; i < pts.length; i++) acum.push(acum[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]));
  const largo = acum.at(-1)!;
  if (!(largo > 0)) return null;
  // Un km del tramo → su sitio en la línea (la línea es el tramo entero: km proporcional a lo recorrido).
  const enElKm = (km: number) => {
    const d = Math.max(0, Math.min(largo, (km / total) * largo));
    let j = acum.findIndex((a) => a >= d);
    if (j <= 0) j = 1;
    const [a, b] = [pts[j - 1]!, pts[j]!];
    const f = acum[j]! === acum[j - 1]! ? 0 : (d - acum[j - 1]!) / (acum[j]! - acum[j - 1]!);
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return { x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f, j, d, dx: (b[0] - a[0]) / l, dy: (b[1] - a[1]) / l };
  };
  const trozos: CapaDelRitmo["trozos"] = tramos.map((t, i) => {
    const a = enElKm(t.desde_km);
    const b = enElKm(t.hasta_km);
    const medio = pts.slice(a.j, b.j).filter((_, k) => acum[a.j + k]! > a.d && acum[a.j + k]! < b.d);
    const camino = [[a.x, a.y], ...medio, [b.x, b.y]];
    return { i, tipo: t.tipo, d: camino.map(([x, y], k) => `${k === 0 ? "M" : "L"}${redondo(x!)} ${redondo(y!)}`).join("") };
  });
  const cortes: CapaDelRitmo["cortes"] = tramos.slice(1).map((t) => {
    const c = enElKm(t.desde_km);
    return { km: t.desde_km, x: redondo(c.x), y: redondo(c.y), dx: c.dx, dy: c.dy };
  });

  // Lo que ya hay en el mapa: nada de eso se pisa. Otra etiqueta, un punto o un hito pesan MÁS que cruzar la
  // línea (`NO_SE_PISA`): en un mapa lleno (Valencia, doce tramos y trece puestos) la etiqueta de tramo cruza
  // la línea con su halo antes que tapar otra etiqueta.
  const M = MEDIDAS_DEL_PLANO;
  const NO_SE_PISA = 400;
  const circulo = (x: number, y: number, r: number, peso: number): Obstaculo => ({ x: x - r, y: y - r, ancho: 2 * r, alto: 2 * r, peso });
  const muestras = muestrasDeLaLinea(pts);
  const fijos: Obstaculo[] = [
    ...pl.extremos.flatMap((e) => [{ ...e.caja, peso: NO_SE_PISA }, circulo(e.x, e.y, 16, NO_SE_PISA)]),
    ...pl.sitios.flatMap((x) => [{ ...x.caja, peso: NO_SE_PISA }, circulo(x.x, x.y, M.radioSitio, NO_SE_PISA)]),
    ...[...pl.extremos, ...pl.sitios].flatMap((x) => muestrasDeLaRaya(x.x, x.y, x.caja).map(([px, py]) => circulo(px, py, 3, 20))),
    ...pl.hitos.map((h) => ({ ...h.caja, peso: NO_SE_PISA })),
    ...pl.puestos.flatMap((q) => [{ ...q.caja, peso: NO_SE_PISA }, circulo(q.x, q.y, M.radioPuesto + 2, 20), ...muestrasDeLaRaya(q.x, q.y, q.caja).map(([px, py]) => circulo(px, py, 3, 20))]),
    ...pl.flechas.map((f) => circulo(f.x, f.y, 21, 20)),
    ...pl.lugares.map((l) => circulo(l.x, l.y, M.radioLugar + 2, NO_SE_PISA)),
    ...cortes.map((c) => circulo(c.x, c.y, 20, 20)),
    // Los nombres de la base NO apartan una etiqueta de tramo (el dueño, 4-dic): si la pisan, ceden ellos (`nombres`, abajo).
    ...muestras.map(([x, y]) => ({ x: x - MEDIA_LINEA, y: y - MEDIA_LINEA, ancho: 2 * MEDIA_LINEA, alto: 2 * MEDIA_LINEA, peso: 12 })),
  ];
  // Primero los tramos largos (los que mejor se leen junto a su trozo).
  const orden = tramos.map((_, i) => i).sort((p, q) => tramos[q]!.hasta_km - tramos[q]!.desde_km - (tramos[p]!.hasta_km - tramos[p]!.desde_km));
  const colocar = (letra: number) => {
    const ocupado = [...fijos];
    const etiquetas: CapaDelRitmo["etiquetas"] = [];
    let choques = 0;
    let lejos = 0;
    for (const i of orden) {
      const t = tramos[i]!;
      // Sin texto (la guía con viento, un tramo flojo): sin etiqueta.
      if (!t.etiqueta.trim()) continue;
      const m = enElKm((t.desde_km + t.hasta_km) / 2);
      const caja = cajaDe(m.x, m.y, t.etiqueta, pl.base, true, ocupado, letra);
      if (ocupado.some((o) => o.peso >= NO_SE_PISA && solapan(caja, o))) choques++;
      const borde = [Math.min(Math.max(m.x, caja.x), caja.x + caja.ancho), Math.min(Math.max(m.y, caja.y), caja.y + caja.alto)] as const;
      if (Math.hypot(borde[0] - m.x, borde[1] - m.y) > LEJOS_DE_SU_TRAMO) lejos++;
      etiquetas.push({ i, x: redondo(m.x), y: redondo(m.y), caja });
      ocupado.push({ ...caja, peso: NO_SE_PISA }, ...muestrasDeLaRaya(m.x, m.y, caja).map(([px, py]) => circulo(px, py, 3, 20)));
    }
    return { etiquetas, choques, lejos, letra };
  };
  // La que menos choca y, a igual, la que deja menos etiquetas lejos de su tramo; a igual, la mayor letra.
  const pruebas = LETRAS_DEL_TRAMO.map(colocar);
  const elegida = pruebas.reduce((a, b) => (b.choques < a.choques || (b.choques === a.choques && b.lejos < a.lejos) ? b : a));
  const { etiquetas, letra } = elegida;
  const nombres = pl.base.nombres.filter((n) => !etiquetas.some((e) => solapan(cajaDelNombre(n), e.caja, 2)));
  return { trozos, cortes, etiquetas: etiquetas.sort((a, b) => a.i - b.i), nombres, letra };
}

function fmtKm(v: number): string {
  return (Math.round(v * 10) / 10).toLocaleString("es-ES", { maximumFractionDigits: 1 });
}

/* ── Los mapas de una carrera (la guía, el A4 personal y Nexo) ───────────── */

export type TramoDelMapa = "bici" | "carrera";

/** Lo que el mapa lee de la línea de un tramo (el perfil lo lee `perfil/altimetria.ts`). */
export interface LineaDelMapa {
  /** Polilínea codificada (`trazado.ts`). */
  trazado: string;
  vueltas: number;
  /** Lo que mide el perfil (por las vueltas). */
  distancia_km: number | null;
  de_osm: boolean;
  /** Rehecha sobre las calles de OSM con la descripción oficial (`osm_reconstruido`). */
  reconstruido?: boolean;
  /** El perfil guardado, `[km, m]` (el mismo de la guía): de él sale el plan de ritmo (`plan-de-ritmo.ts`). */
  perfil?: Array<[number, number]>;
}

/** Cuántos sitios de cada tipo van al mapa sin lista numerada al lado (los de la guía: `TOPES_DE_ALREDEDORES`). */
export const SITIOS_EN_EL_MAPA: Record<TipoEnElMapa, number> = { supermercado: 4, farmacia: 2, urgencias: 1 };

const esObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/**
 * SOLO la línea del mapa de `carreras_catalogo.extra.altimetria.<tramo>` (`trazado`,
 * `vueltas`, `distancia_km` y si es de OSM). El perfil y sus cifras los lee
 * `perfil/altimetria.ts` (`altimetriaDe`); esto es lo que necesita quien no tiene ese
 * módulo (Nexo).
 */
export function lineasDelMapaDe(extra: unknown): Partial<Record<TramoDelMapa, LineaDelMapa>> {
  const a = esObj(extra) ? extra.altimetria : null;
  const fuera: Partial<Record<TramoDelMapa, LineaDelMapa>> = {};
  if (!esObj(a)) return fuera;
  for (const t of ["bici", "carrera"] as const) {
    const x = a[t];
    if (!esObj(x) || typeof x.trazado !== "string" || !/^[?-~]+$/.test(x.trazado)) continue;
    const p = esObj(x.procedencia) ? x.procedencia : {};
    fuera[t] = {
      trazado: x.trazado,
      vueltas: typeof x.vueltas === "number" && x.vueltas >= 1 ? x.vueltas : 1,
      distancia_km: typeof x.distancia_km === "number" && x.distancia_km > 0 ? x.distancia_km : null,
      de_osm: p.track_fuente === "osm_relacion" || p.track_fuente === "osm_reconstruido",
      reconstruido: p.track_fuente === "osm_reconstruido",
      perfil: Array.isArray(x.puntos)
        ? (x.puntos as unknown[]).filter((q): q is [number, number] => Array.isArray(q) && q.length === 2 && Number.isFinite(q[0]) && Number.isFinite(q[1]))
        : [],
    };
  }
  return fuera;
}

/** Los sitios del entorno que van al mapa sin números: los `SITIOS_EN_EL_MAPA` más cerca de cada tipo. */
export function sitiosDelEntorno(lugares: ReadonlyArray<{ tipo: string; lat: number; lon: number; nombre: string; distancia_m: number }>): EntradaDelPlano["lugares"] {
  return TIPOS_EN_EL_MAPA.flatMap((tipo) =>
    lugares
      .filter((l) => l.tipo === tipo && Number.isFinite(l.lat) && Number.isFinite(l.lon))
      .sort((a, b) => a.distancia_m - b.distancia_m)
      .slice(0, SITIOS_EN_EL_MAPA[tipo])
      .map((l) => ({ lat: l.lat, lon: l.lon, tipo, n: null, nombre: l.nombre })),
  );
}

export interface EntradaDeLosMapas {
  mapaBase: MapaBaseDeLaCarrera | null;
  lineas: Partial<Record<TramoDelMapa, LineaDelMapa>>;
  triatlon: boolean;
  salida: PuntoConNombre | null;
  meta: PuntoConNombre | null;
  /** La distancia OFICIAL de cada tramo (km), si se sabe. */
  distancias: Partial<Record<TramoDelMapa, number | null>>;
  puestos: Partial<Record<TramoDelMapa, ReadonlyArray<{ km: number; clases: readonly string[] }>>>;
  lugares: EntradaDelPlano["lugares"];
  /** Los sitios de la logística situados (`sitiosDelMapa`): van al mapa de la salida y la meta. */
  sitios?: EntradaDelPlano["sitios"];
}

/**
 * Los mapas de una carrera, en el orden de la carrera: uno por tramo con línea Y base
 * guardadas (en triatlón, bici y carrera a pie; si no, la carrera); si no hay ninguno,
 * el de la salida y la meta (sin línea: nunca se inventa). Y, con sitios de la logística
 * situados y base de la salida y la meta, ese mapa también, tras los del recorrido, con
 * la consigna, los cajones y los puntos de encuentro (y el trozo de línea que caiga en
 * él, si es una carrera a pie). Sin base, ninguno.
 */
export function planosDeLaCarrera(e: EntradaDeLosMapas): PlanoParaPintar[] {
  const mapas = e.mapaBase?.mapas ?? {};
  const tramos: readonly TramoDelMapa[] = e.triatlon ? ["bici", "carrera"] : ["carrera"];
  const fuera: PlanoParaPintar[] = [];
  for (const t of tramos) {
    const linea = e.lineas[t];
    const base = mapas[t];
    const trazado = linea ? decodificarTrazado(linea.trazado) : null;
    if (!linea || !base || !trazado || trazado.length < 2) continue;
    fuera.push(
      planoParaPintar({
        clave: t,
        base,
        trazado,
        distancia_km: e.distancias[t] ?? linea.distancia_km,
        vueltas: linea.vueltas,
        triatlon: e.triatlon,
        salida: e.salida,
        meta: e.meta,
        puestos: e.puestos[t] ?? [],
        lugares: e.lugares,
        trazado_de_osm: linea.de_osm,
        trazado_reconstruido: linea.reconstruido ?? false,
      }),
    );
  }
  const sitios = e.sitios ?? [];
  if (mapas.salida_meta && (e.salida || e.meta) && (fuera.length === 0 || sitios.length > 0)) {
    // Con la línea de la carrera a pie (no en triatlón: T1/T2 y la meta no son la misma línea).
    const linea = !e.triatlon ? e.lineas.carrera : undefined;
    const trazado = linea ? decodificarTrazado(linea.trazado) : null;
    const conLinea = !!(linea && trazado && trazado.length >= 2);
    fuera.push(
      planoParaPintar({
        clave: "salida_meta",
        base: mapas.salida_meta,
        trazado: conLinea ? trazado : null,
        distancia_km: conLinea ? (e.distancias.carrera ?? linea!.distancia_km) : null,
        vueltas: conLinea ? linea!.vueltas : 1,
        triatlon: e.triatlon,
        salida: e.salida,
        meta: e.meta,
        puestos: conLinea ? (e.puestos.carrera ?? []) : [],
        lugares: e.lugares,
        trazado_de_osm: conLinea ? linea!.de_osm : false,
        trazado_reconstruido: conLinea ? (linea!.reconstruido ?? false) : false,
        sitios,
      }),
    );
  }
  return fuera;
}

/** «Mapa del recorrido de la bici», para el lector de pantalla. */
export function tituloDelPlano(p: Pick<PlanoParaPintar, "clave">): string {
  return p.clave === "bici" ? "Mapa del recorrido de la bici" : p.clave === "carrera" ? "Mapa del recorrido a pie" : "Mapa de la salida y la meta";
}

type SitioCrudo = { lat?: number | null; lon?: number | null; lugar?: string | null; referencia?: string | null } | null | undefined;

/**
 * Los sitios de la logística que van al mapa: la consigna, los cajones y los puntos de
 * encuentro QUE TIENEN coordenadas (las pone `--coordenadas`); lo que no está situado no
 * se dibuja (no se inventa).
 */
export function sitiosDelMapa(l: { consigna?: SitioCrudo; cajones?: SitioCrudo; encuentro?: { puntos?: ReadonlyArray<SitioCrudo & { nombre?: string | null }> | null } | null } | null | undefined): NonNullable<EntradaDelPlano["sitios"]> {
  const uno = (x: SitioCrudo, tipo: SitioDeLaLogisticaEnElMapa, letra: string | null) =>
    x && typeof x.lat === "number" && typeof x.lon === "number" && Number.isFinite(x.lat) && Number.isFinite(x.lon) ? [{ lat: x.lat, lon: x.lon, tipo, letra, lugar: x.lugar ?? x.referencia ?? "" }] : [];
  return [...uno(l?.consigna, "consigna", null), ...uno(l?.cajones, "cajones", null), ...(l?.encuentro?.puntos ?? []).flatMap((x) => uno(x, "encuentro", x?.nombre ?? null))];
}

/** Un punto de la logística con coordenadas (`logistica.salida` / `meta`), o `null`. */
function puntoConNombre(p: { lat?: number | null; lon?: number | null; lugar?: string | null } | null | undefined): PuntoConNombre | null {
  return p && typeof p.lat === "number" && typeof p.lon === "number" ? { lat: p.lat, lon: p.lon, lugar: p.lugar ?? null } : null;
}

/**
 * Los mapas de un INFORME PERSONAL (el A4 del entrenador y Nexo) con lo que la versión
 * ya trae (la foto de la carrera, los avituallamientos, el entorno) y lo del catálogo
 * (`extra` y `mapa_base`, `leerLoDelMapa`). Los sitios, sin números: el informe no
 * tiene la lista numerada de la guía.
 */
export function mapasDelInforme(o: {
  extra: unknown;
  mapaBase: MapaBaseDeLaCarrera | null;
  triatlon: boolean;
  logistica:
    | ({ salida?: { lat?: number | null; lon?: number | null; lugar?: string | null } | null; meta?: { lat?: number | null; lon?: number | null; lugar?: string | null } | null } & Parameters<typeof sitiosDelMapa>[0])
    | null
    | undefined;
  /** `foto.recorrido`: la distancia oficial de cada tramo. */
  recorrido: Partial<Record<TramoDelMapa, { distancia_m?: number | null } | null | undefined>> | null | undefined;
  avituallamientos: ReadonlyArray<{ tramo: string; distancia_km: number | null; puestos: ReadonlyArray<{ km: number; clases: readonly string[] }> }> | null | undefined;
  lugares: ReadonlyArray<{ tipo: string; lat: number; lon: number; nombre: string; distancia_m: number }> | null | undefined;
}): PlanoParaPintar[] {
  const av = (t: TramoDelMapa) => (o.avituallamientos ?? []).find((x) => x.tramo === t) ?? null;
  const ficha = (t: TramoDelMapa) => {
    const m = o.recorrido?.[t]?.distancia_m;
    return typeof m === "number" && m > 0 ? m / 1000 : null;
  };
  return planosDeLaCarrera({
    mapaBase: o.mapaBase,
    lineas: lineasDelMapaDe(o.extra),
    triatlon: o.triatlon,
    salida: puntoConNombre(o.logistica?.salida),
    meta: puntoConNombre(o.logistica?.meta),
    distancias: { bici: av("bici")?.distancia_km ?? ficha("bici"), carrera: av("carrera")?.distancia_km ?? ficha("carrera") },
    puestos: { bici: av("bici")?.puestos ?? [], carrera: av("carrera")?.puestos ?? [] },
    lugares: sitiosDelEntorno(o.lugares ?? []),
    sitios: sitiosDelMapa(o.logistica),
  });
}

/* ── Ningún solape (QA 30-nov: «revisa que no se sobreescriba nada en el mapa») ─ */

/**
 * Los solapes de un plano ya colocado, uno por frase («META pisa la línea», «hito 25 pisa
 * un puesto»): etiquetas, sitios numerados, hitos, puestos, puntos de la salida y la meta
 * y nombres de la base, entre sí y contra la línea (los puestos y los puntos van SOBRE la
 * línea a propósito). Vacío = el mapa se lee entero. Lo usa el test con Valencia y Mallorca;
 * el SVG es el mismo en el móvil y en A4 (escala sin cambiar el lienzo).
 */
export function solapesDelPlano(pl: PlanoParaPintar, linea: ReadonlyArray<readonly [number, number]> | null): string[] {
  const M = MEDIDAS_DEL_PLANO;
  type Cosa = { que: string; c: CajaDeEtiqueta; contraLinea: boolean; r?: number };
  const circulo = (x: number, y: number, r: number): CajaDeEtiqueta & { r: number } => ({ x: x - r, y: y - r, ancho: 2 * r, alto: 2 * r, r });
  const de = (que: string, c: CajaDeEtiqueta & { r?: number }, contraLinea: boolean): Cosa => ({ que, c, contraLinea, ...(c.r ? { r: c.r } : {}) });
  // Círculo contra círculo, por distancia; círculo contra caja, por el punto más cercano; cajas, por sus lados.
  const tocan = (a: Cosa, b: Cosa): boolean => {
    if (a.r && b.r) return Math.hypot(a.c.x + a.r - (b.c.x + b.r), a.c.y + a.r - (b.c.y + b.r)) < a.r + b.r - 1;
    const [o, k] = a.r ? [a, b] : b.r ? [b, a] : [null, null];
    if (o && k) {
      const [cx, cy] = [o.c.x + o.r!, o.c.y + o.r!];
      const px = Math.min(Math.max(cx, k.c.x), k.c.x + k.c.ancho);
      const py = Math.min(Math.max(cy, k.c.y), k.c.y + k.c.alto);
      return Math.hypot(cx - px, cy - py) < o.r! - 1;
    }
    return solapan(a.c, b.c, -1);
  };
  const cosas: Cosa[] = [
    ...pl.extremos.map((e) => de(`etiqueta ${e.etiqueta}`, e.caja, true)),
    ...pl.extremos.map((e) => de(`punto de ${e.etiqueta}`, circulo(e.x, e.y, 14), false)),
    ...pl.sitios.map((s) => de(`etiqueta ${s.etiqueta}`, s.caja, true)),
    ...pl.sitios.map((s) => de(`punto de ${s.etiqueta}`, circulo(s.x, s.y, M.radioSitio), false)),
    ...pl.lugares.map((l) => de(`sitio ${l.n ?? l.tipo}`, circulo(l.x, l.y, M.radioLugar), true)),
    ...pl.hitos.map((h) => de(`hito ${h.km}`, h.caja, true)),
    ...pl.puestos.map((q, i) => de(`puesto ${i + 1}`, circulo(q.x, q.y, M.radioPuesto), false)),
    ...pl.puestos.map((q) => de(`etiqueta del puesto ${q.km}`, q.caja, true)),
    ...pl.base.nombres.map((n) => de(`nombre «${n.texto}»`, cajaDelNombre(n), true)),
  ];
  const fuera: string[] = [];
  // Las rayas de las etiquetas: ni un hito, ni un sitio, ni un nombre, ni otra etiqueta encima.
  const rayas = [...pl.extremos, ...pl.sitios, ...pl.puestos.map((q) => ({ ...q, etiqueta: `del puesto ${q.km}` }))].flatMap((x) => muestrasDeLaRaya(x.x, x.y, x.caja).map(([px, py]) => ({ de: x.etiqueta, px, py })));
  for (const c of cosas.filter((y) => !y.que.startsWith("puesto") && !y.que.startsWith("punto de")))
    for (const r of rayas) {
      if (c.que === `etiqueta ${r.de}`) continue;
      const dentro = c.r ? Math.hypot(r.px - (c.c.x + c.r), r.py - (c.c.y + c.r)) < c.r : r.px > c.c.x && r.px < c.c.x + c.c.ancho && r.py > c.c.y && r.py < c.c.y + c.c.alto;
      if (dentro) {
        fuera.push(`${c.que} pisa la raya de ${r.de}`);
        break;
      }
    }
  // Dos puestos o dos puntos sobre la línea pueden tocarse (van en su km); lo demás, no.
  const sobreLaLinea = (x: Cosa) => x.que.startsWith("puesto") || x.que.startsWith("punto de");
  for (let i = 0; i < cosas.length; i++)
    for (let j = i + 1; j < cosas.length; j++) {
      const [a, b] = [cosas[i]!, cosas[j]!];
      if (sobreLaLinea(a) && sobreLaLinea(b)) continue;
      if (tocan(a, b)) fuera.push(`${a.que} pisa ${b.que}`);
    }
  if (linea) {
    const muestras = muestrasDeLaLinea(linea);
    for (const x of cosas.filter((y) => y.contraLinea)) {
      const h = MEDIA_LINEA - 3;
      const pisa = x.r
        ? muestras.some(([px, py]) => Math.hypot(px - (x.c.x + x.r!), py - (x.c.y + x.r!)) < x.r! + h)
        : muestras.some(([px, py]) => px > x.c.x - h && px < x.c.x + x.c.ancho + h && py > x.c.y - h && py < x.c.y + x.c.alto + h);
      if (pisa) fuera.push(`${x.que} pisa la línea`);
    }
  }
  return fuera;
}
