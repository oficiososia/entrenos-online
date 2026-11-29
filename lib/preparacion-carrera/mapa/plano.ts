/**
 * LO QUE PINTA EL MAPA DEL RECORRIDO (MAPA-RECORRIDO.md §3): la base guardada
 * (`base.ts`) y, encima y con la MISMA proyección, ya en coordenadas del lienzo:
 *
 *   · la LÍNEA del tramo (el trazado de `extra.altimetria.<tramo>.trazado`, la misma
 *     del perfil); con vueltas, una vuelta y la nota lo dice;
 *   · la SALIDA y la META con su nombre (`logistica`): en triatlón, T1 y T2 en la bici
 *     y T2 y la meta a pie (la `logistica.salida` es la del agua); juntas a menos de
 *     `JUNTOS_M`, una sola etiqueta. El nombre solo si el punto de la logística cae a
 *     menos de `CASA_CON_LA_LINEA_M` del extremo de la línea (si no, es otro sitio);
 *   · los AVITUALLAMIENTOS en su km, con los colores del perfil
 *     (`colores-de-avituallamiento.ts`); con vueltas, cada puesto en su sitio de la vuelta;
 *   · un HITO cada `CADA_KM` km, al lado de la línea (en su perpendicular);
 *   · SUPERMERCADOS, FARMACIAS y URGENCIAS con el número de su lista, solo en mapas de
 *     menos de `LADO_CON_LUGARES_M` de lado (en uno de 40 km se amontonarían en la salida);
 *   · los SITIOS de la logística (MAPA-RECORRIDO.md §8): la consigna, los cajones y los
 *     puntos de encuentro, solo los que el catálogo tiene situados (`logistica.*.lat/lon`)
 *     y solo en el mapa de la salida y la meta (en el del recorrido se amontonarían).
 *
 * LAS ETIQUETAS NO SE CORTAN NUNCA (29-nov): el nombre entero, partido en líneas de
 * `LETRAS_POR_LINEA` como mucho; la caja, donde menos pisa (otras etiquetas, los sitios,
 * los nombres de la base) y siempre dentro del lienzo.
 *
 * Sin trazado (`salida_meta`) no hay línea, ni hitos, ni puestos: la salida, la meta y
 * los sitios. La línea NO se inventa nunca: sin trazado no se une la salida con la meta.
 *
 * Lo llaman la guía (`guia-carrera.ts`), el A4 personal y Nexo; lo pinta
 * `components/preparacion-carrera/mapa-de-la-carrera.tsx`. Puro: ESPEJO idéntico en
 * entrenos-atleta.
 */
import { claseDeColorDelPuesto, type ColorDelPuesto } from "../colores-de-avituallamiento";
import { parametrosCon, type ParametrosDelEntrenador, type RitmoDeCarrera } from "../reglas";
import { ritmoPorDesnivel, type RitmoPorDesnivel } from "../ritmo-por-desnivel";

import { LETRA_DEL_NOMBRE, ladoDelEncuadreM, proyector, type BaseDelMapa, type ClaveDelMapa, type MapaBaseDeLaCarrera } from "./base";
import { acumulado, decodificarTrazado, metrosEntre, puntoEnElKm, type LatLon } from "./trazado";

/** Cada cuántos km un hito. */
export const CADA_KM = 5;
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
/** Las líneas de un nombre en una etiqueta: como mucho tantas letras (se parte por palabras; nunca se corta). */
export const LETRAS_POR_LINEA = 26;

/** Los sitios de `carreras_entorno` que van al mapa (decisión del dueño). */
export const TIPOS_EN_EL_MAPA = ["supermercado", "farmacia", "urgencias"] as const;
export type TipoEnElMapa = (typeof TIPOS_EN_EL_MAPA)[number];
/** Los colores de esos sitios (los de la hoja «Alrededores»). */
export const COLORES_DEL_LUGAR: Record<TipoEnElMapa, string> = { supermercado: "#7d5f2c", farmacia: "#147739", urgencias: "#c30000" };
export const NOMBRE_DEL_LUGAR: Record<TipoEnElMapa, string> = { supermercado: "supermercado", farmacia: "farmacia", urgencias: "urgencias" };

/**
 * El crédito que va IMPRESO y a la vista bajo cada mapa (VALIDACION-SALUD-CONSUMO §6.4:
 * la URL entera de la licencia en papel; openfreemap.org: «© OpenMapTiles Data from
 * OpenStreetMap» en impresos). Lo usa también la hoja «Alrededores».
 */
export const ATRIBUCION_DEL_MAPA = "Mapa: OpenFreeMap © OpenMapTiles · Datos © OpenStreetMap contributors, ODbL · openstreetmap.org/copyright";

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
  /** El nombre ENTERO (nunca cortado). */
  nombre: string | null;
  /** El nombre partido en líneas (`LETRAS_POR_LINEA`); vacío sin nombre. */
  lineas: string[];
  /** «salida» tinta, «meta» latón, «juntos» tinta con borde latón. */
  tono: "salida" | "meta" | "juntos";
  caja: CajaDeEtiqueta;
}

export interface PlanoParaPintar {
  clave: ClaveDelMapa;
  base: BaseDelMapa;
  /** El trazo SVG de la línea; `null` sin trazado. */
  linea: string | null;
  hitos: Array<{ km: number; x: number; y: number; ex: number; ey: number }>;
  puestos: Array<{ x: number; y: number; color: ColorDelPuesto }>;
  extremos: ExtremoDelPlano[];
  lugares: Array<{ x: number; y: number; n: number | null; tipo: TipoEnElMapa; nombre: string }>;
  /** Los sitios de la logística, con su etiqueta corta en el mapa; su lugar entero va en la leyenda. */
  sitios: Array<{ x: number; y: number; tipo: SitioDeLaLogisticaEnElMapa; letra: string | null; etiqueta: string; lugar: string; caja: CajaDeEtiqueta }>;
  leyenda: { puestos: ColorDelPuesto[]; lugares: TipoEnElMapa[]; hitos: boolean };
  /** Lo que hay que decir de la línea (vueltas, OSM). */
  nota: string | null;
  credito: string;
  /**
   * El perfil de ESTE tramo con sus tramos de ritmo (`ritmoPorDesnivel`,
   * RITMO-POR-DESNIVEL.md): solo en el mapa de la carrera a pie con perfil y ritmo de R7.
   * Lo pinta `perfil-por-tramos.tsx` bajo el mapa.
   */
  perfil_por_tramos?: { perfil: Array<[number, number]>; distancia_km: number; ritmo: RitmoPorDesnivel; puestos: ReadonlyArray<{ km: number; clases: readonly string[] }> } | null;
}

/* ── Medidas (unidades del lienzo, 1000 de ancho) ────────────────────────── */

/**
 * Medidas en unidades del lienzo (1000 de ancho). El mapa se ve de ~300 px (dos en el
 * móvil) a ~600 px (A4): una letra de 28 unidades da de 8,5 a 17 px.
 */
export const MEDIDAS_DEL_PLANO = {
  letraEtiqueta: 28,
  letraNombre: 22,
  /** El alto de cada línea del nombre. */
  lineaNombre: 26,
  letraSitio: 20,
  radioSitio: 15,
  radioHito: 19,
  letraHito: 19,
  separacionHito: 34,
  radioPuesto: 11,
  radioLugar: 18,
  letraLugar: 20,
  linea: 8,
} as const;

/** Un nombre en líneas de `max` letras como mucho, por palabras (una palabra más larga va sola, entera). */
export function enLineas(t: string, max = LETRAS_POR_LINEA): string[] {
  const fuera: string[] = [];
  for (const p of t.replace(/\s+/g, " ").trim().split(" ")) {
    const u = fuera[fuera.length - 1];
    if (u !== undefined && `${u} ${p}`.length <= max) fuera[fuera.length - 1] = `${u} ${p}`;
    else if (p) fuera.push(p);
  }
  return fuera;
}
/** Lo que ocupa a lo ancho un texto (unidades del lienzo): por encima, para que nunca se salga de su caja. */
const anchoDe = (t: string, letra: number, mayusculas = false) => t.length * letra * (mayusculas ? 0.72 : 0.6);
const solapan = (a: CajaDeEtiqueta, b: CajaDeEtiqueta, holgura = 0) =>
  a.x < b.x + b.ancho + holgura && a.x + a.ancho + holgura > b.x && a.y < b.y + b.alto + holgura && a.y + a.alto + holgura > b.y;
const redondo = (v: number) => Math.round(v * 10) / 10;

/**
 * La caja de una etiqueta junto a su punto: de las cuatro esquinas (arriba o abajo, a la
 * derecha o a la izquierda), la que menos pisa lo que ya hay (otras etiquetas, los
 * sitios numerados, los nombres de la base) sin salirse del lienzo.
 */
/** Lo que una etiqueta no debería pisar, con lo que pesa pisarlo (un sitio numerado es un dato; un nombre de barrio, contexto). */
type Obstaculo = CajaDeEtiqueta & { peso: number };

function cajaDe(
  x: number,
  y: number,
  etiqueta: string,
  lineas: readonly string[],
  b: BaseDelMapa,
  prefiereArriba: boolean,
  obstaculos: readonly Obstaculo[],
  letra: number = MEDIDAS_DEL_PLANO.letraEtiqueta,
): CajaDeEtiqueta {
  const M = MEDIDAS_DEL_PLANO;
  const ancho = Math.min(b.ancho - 12, Math.max(anchoDe(etiqueta, letra, true), ...lineas.map((l) => anchoDe(l, M.letraNombre))) + 26);
  const alto = letra + 16 + lineas.length * M.lineaNombre;
  const dentro = (bx: number, by: number): CajaDeEtiqueta => ({
    x: redondo(Math.max(6, Math.min(b.ancho - 6 - ancho, bx))),
    y: redondo(Math.max(6, Math.min(b.alto - 6 - alto, by))),
    ancho: redondo(ancho),
    alto: redondo(alto),
  });
  // Cerca del punto primero; si ahí pisa algo, un poco más lejos (sigue la raya del punto).
  const verticales = (prefiereArriba ? [y - alto - 12, y + 12] : [y + 12, y - alto - 12]).flatMap((v, i) => [v, v + (v < y ? -1 : 1) * (50 + i)]);
  const candidatas = verticales.flatMap((by) => [dentro(x + 14, by), dentro(x - 14 - ancho, by), dentro(x - ancho / 2, by)]);
  const coste = (c: CajaDeEtiqueta) => {
    const tapaElPunto = x >= c.x - 10 && x <= c.x + c.ancho + 10 && y >= c.y - 10 && y <= c.y + c.alto + 10 ? 50 : 0;
    return tapaElPunto + obstaculos.reduce((n, o) => n + (solapan(c, o, 2) ? o.peso : 0), 0);
  };
  // A igual coste, la más cercana (las primeras de la lista).
  return candidatas.reduce((mejor, c) => (coste(c) < coste(mejor) ? c : mejor), candidatas[0]!);
}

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
  const poner = (punto: LatLon, etiqueta: string, nombre: string | null, tono: ExtremoDelPlano["tono"], arriba: boolean) => {
    const [x, y] = p(punto);
    const lineas = nombre ? enLineas(nombre) : [];
    const caja = cajaDe(x, y, etiqueta, lineas, e.base, arriba, [...obstaculos, ...fuera.map((f) => ({ ...f.caja, peso: 20 }))]);
    fuera.push({ x: redondo(x), y: redondo(y), etiqueta, nombre, lineas, tono, caja });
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

  const linea = t ? t.map((q, i) => { const [x, y] = p(q); return `${i === 0 ? "M" : "L"}${redondo(x)} ${redondo(y)}`; }).join("") : null;
  // Los sitios cercanos: solo en mapas pequeños y dentro del lienzo.
  const lugares: PlanoParaPintar["lugares"] = [];
  if (ladoDelEncuadreM(b.caja) <= LADO_CON_LUGARES_M) {
    for (const l of e.lugares) {
      if (!(TIPOS_EN_EL_MAPA as readonly string[]).includes(l.tipo)) continue;
      const [x, y] = p([l.lat, l.lon]);
      if (x < M.radioLugar || x > b.ancho - M.radioLugar || y < M.radioLugar || y > b.alto - M.radioLugar) continue;
      lugares.push({ x: redondo(x), y: redondo(y), n: l.n, tipo: l.tipo as TipoEnElMapa, nombre: l.nombre });
    }
  }

  const nombresDeLaBase: CajaDeEtiqueta[] = b.nombres.map((n) => {
    const letra = LETRA_DEL_NOMBRE[n.rango];
    const ancho = 0.58 * letra * n.texto.length;
    return { x: n.x - ancho / 2, y: n.y - letra, ancho, alto: letra + 4 };
  });
  const pines: CajaDeEtiqueta[] = lugares.map((l) => ({ x: l.x - M.radioLugar, y: l.y - M.radioLugar, ancho: 2 * M.radioLugar, alto: 2 * M.radioLugar }));
  // Los sitios de la logística: dentro del lienzo, con su etiqueta corta (el lugar entero, en la leyenda).
  const sitiosDentro = (e.sitios ?? [])
    .map((s) => {
      const [x, y] = p([s.lat, s.lon]);
      return { ...s, x, y };
    })
    .filter((s) => s.x >= M.radioSitio && s.x <= b.ancho - M.radioSitio && s.y >= M.radioSitio && s.y <= b.alto - M.radioSitio);
  // La línea también estorba (poco): una etiqueta encima de la línea tapa por dónde se corre.
  const tramosDeLinea: Obstaculo[] = t ? t.map((q) => p(q)).map(([x, y]) => ({ x: x - 5, y: y - 5, ancho: 10, alto: 10, peso: 0.4 })) : [];
  const pinesDeSitios: CajaDeEtiqueta[] = sitiosDentro.map((s) => ({ x: s.x - M.radioSitio, y: s.y - M.radioSitio, ancho: 2 * M.radioSitio, alto: 2 * M.radioSitio }));
  const extremos = extremosDe(e, p, [...pines.map((c) => ({ ...c, peso: 8 })), ...pinesDeSitios.map((c) => ({ ...c, peso: 8 })), ...nombresDeLaBase.map((c) => ({ ...c, peso: 1 })), ...tramosDeLinea]);
  const sitios: PlanoParaPintar["sitios"] = [];
  for (const s of sitiosDentro) {
    const etiqueta = s.letra ? `${NOMBRE_DEL_SITIO[s.tipo]} ${s.letra}` : NOMBRE_DEL_SITIO[s.tipo];
    const ocupado: Obstaculo[] = [
      ...extremos.map((x) => ({ ...x.caja, peso: 20 })),
      ...sitios.map((x) => ({ ...x.caja, peso: 20 })),
      ...pinesDeSitios.map((c) => ({ ...c, peso: 8 })),
      ...pines.map((c) => ({ ...c, peso: 8 })),
      ...nombresDeLaBase.map((c) => ({ ...c, peso: 1 })),
      ...tramosDeLinea,
    ];
    const caja = cajaDe(s.x, s.y, etiqueta, [], b, true, ocupado, M.letraSitio);
    sitios.push({ x: redondo(s.x), y: redondo(s.y), tipo: s.tipo, letra: s.letra, etiqueta, lugar: s.lugar, caja });
  }

  // Los puestos: en su sitio de la vuelta; dos en el mismo sitio, uno (con el color que manda).
  const puestos: PlanoParaPintar["puestos"] = [];
  if (t && vuelta > 0) {
    const peso: Record<ColorDelPuesto, number> = { agua: 0, solido: 1, gel: 2 };
    for (const q of e.puestos) {
      if (!(q.km >= 0) || q.km > total + 1e-9) continue;
      let k = vueltas > 1 ? q.km % vuelta : q.km;
      if (vueltas > 1 && k < 1e-6 && q.km > 0) k = vuelta;
      const r = puntoEnElKm(t, Math.min(k, vuelta), vuelta, acum);
      if (!r) continue;
      const [x, y] = p(r.punto);
      if (x < 0 || x > b.ancho || y < 0 || y > b.alto) continue;
      const color = claseDeColorDelPuesto(q.clases);
      const ya = puestos.find((u) => Math.hypot(u.x - x, u.y - y) < M.radioPuesto);
      if (ya) {
        if (peso[color] > peso[ya.color]) ya.color = color;
        continue;
      }
      puestos.push({ x: redondo(x), y: redondo(y), color });
    }
  }

  // Los hitos: cada CADA_KM km de la vuelta, sin el de la llegada; al lado de la línea.
  const hitos: PlanoParaPintar["hitos"] = [];
  const nombres = [...nombresDeLaBase, ...pines];
  if (t && vuelta > 0) {
    for (let km = CADA_KM; km < vuelta - 0.5; km += CADA_KM) {
      const r = puntoEnElKm(t, km, vuelta, acum);
      if (!r) continue;
      const [x, y] = p(r.punto);
      const [ax, ay] = p(r.antes);
      const [bx, by] = p(r.despues);
      const largo = Math.hypot(bx - ax, by - ay) || 1;
      // A un lado de la línea (su perpendicular): el que no se sale del lienzo ni pisa un nombre, una etiqueta u otro hito.
      const nx = -(by - ay) / largo;
      const ny = (bx - ax) / largo;
      const choques = (ex: number, ey: number): number => {
        if (ex < M.radioHito || ex > b.ancho - M.radioHito || ey < M.radioHito || ey > b.alto - M.radioHito) return 99;
        const caja = { x: ex - M.radioHito, y: ey - M.radioHito, ancho: 2 * M.radioHito, alto: 2 * M.radioHito };
        let n = 0;
        if (extremos.some((x2) => solapan(caja, x2.caja, 2)) || sitios.some((x2) => solapan(caja, x2.caja, 2))) n += 10;
        if (hitos.some((h) => Math.hypot(h.ex - ex, h.ey - ey) < 2 * M.radioHito + 2)) n += 10;
        // Un hito encima de un puesto lo tapa (o el puesto al número): al otro lado si se puede.
        n += 5 * puestos.filter((q) => Math.hypot(q.x - ex, q.y - ey) < M.radioHito + M.radioPuesto + 2).length;
        n += nombres.filter((c) => solapan(caja, c, 1)).length;
        return n;
      };
      const lados = [1, -1].map((sg) => ({ ex: x + sg * nx * M.separacionHito, ey: y + sg * ny * M.separacionHito })).map((l) => ({ ...l, n: choques(l.ex, l.ey) }));
      const mejor = lados[0]!.n <= lados[1]!.n ? lados[0]! : lados[1]!;
      if (mejor.n >= 10) continue;
      const { ex, ey } = mejor;
      hitos.push({ km, x: redondo(x), y: redondo(y), ex: redondo(ex), ey: redondo(ey) });
    }
  }

  const notas = [
    vueltas > 1 && t ? `una vuelta de ${fmtKm(vuelta)} km: se da ${vueltas} veces` : null,
    t && e.trazado_reconstruido
      ? "trazado reconstruido sobre las calles de OpenStreetMap con la tabla oficial del recorrido (km a km)"
      : t && e.trazado_de_osm
        ? "trazado de OpenStreetMap: puede no ser el de esta edición"
        : null,
  ].filter((x): x is string => !!x);
  const orden: ColorDelPuesto[] = ["agua", "solido", "gel"];
  return {
    clave: e.clave,
    base: b,
    linea,
    hitos,
    puestos,
    extremos,
    lugares,
    sitios,
    leyenda: { puestos: orden.filter((c) => puestos.some((q) => q.color === c)), lugares: TIPOS_EN_EL_MAPA.filter((x) => lugares.some((l) => l.tipo === x)), hitos: hitos.length > 0 },
    nota: notas.length > 0 ? notas.join(" · ") : null,
    credito: t && e.trazado_de_osm ? `${ATRIBUCION_DEL_MAPA} · Trazado © OpenStreetMap` : ATRIBUCION_DEL_MAPA,
  };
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
  /** El perfil guardado, `[km, m]` (el mismo de la guía): de él sale el ritmo por desnivel. */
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
  /** El ritmo de R7 (`cifras.plan.ritmo`) y los parámetros del entrenador: con perfil, el ritmo por desnivel. */
  ritmo?: Pick<RitmoDeCarrera, "aplica" | "tiempo_s"> | null;
  parametros?: ParametrosDelEntrenador | null;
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
    // El perfil con sus tramos de ritmo, bajo el mapa de la carrera a pie (no en triatlón: R7 no da ritmo).
    const distancia = e.distancias[t] ?? linea.distancia_km;
    if (t === "carrera" && !e.triatlon && e.ritmo?.aplica && linea.perfil && linea.perfil.length >= 2 && distancia) {
      const ritmo = ritmoPorDesnivel({ perfil: linea.perfil, distancia_km: distancia, ritmo: e.ritmo }, parametrosCon(e.parametros));
      if (ritmo.aplica) fuera[fuera.length - 1]!.perfil_por_tramos = { perfil: linea.perfil, distancia_km: distancia, ritmo, puestos: e.puestos.carrera ?? [] };
    }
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
  /** `cifras.plan.ritmo` y `entradas.parametros`: para el perfil con sus tramos de ritmo. */
  ritmo?: Pick<RitmoDeCarrera, "aplica" | "tiempo_s"> | null;
  parametros?: ParametrosDelEntrenador | null;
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
    ritmo: o.ritmo ?? null,
    parametros: o.parametros ?? null,
  });
}
