/**
 * DIBUJAR LA BASE DEL MAPA (MAPA-RECORRIDO.md §2): de las teselas vectoriales de
 * OpenFreeMap ya leídas (`mvt.ts`, esquema OpenMapTiles) a la `BaseDelMapa` que se
 * guarda en `carreras_catalogo.mapa_base`: lo que se ve de una carta clara (Positron)
 * y nada más.
 *
 *   · agua (`water`, sin piscinas ni túneles), verde (`park` y bosque de `landcover`),
 *     ríos y canales (`waterway`; arroyos solo de cerca) y tren (`transportation`,
 *     `rail`, sin túneles);
 *   · vías por clase: principal (autopista, autovía, nacional), secundaria
 *     (secundaria, terciaria) y local (calles, solo desde el zoom 12); ni caminos,
 *     ni servicio, ni túneles;
 *   · nombres de sitios (`place`) en castellano si lo hay (`name:es`), sin chocar
 *     entre ellos, como mucho `NOMBRES_MAXIMOS`.
 *
 * Todo se RECORTA al lienzo (con un margen), se SIMPLIFICA (Douglas-Peucker en
 * unidades del lienzo) y se guarda en coordenadas ENTERAS y RELATIVAS: una base de
 * ciudad pesa decenas de KB, no megas. Lo llama `scripts/catalogo/perfiles-de-desnivel.ts`.
 * Puro.
 */
import { LETRA_DEL_NOMBRE, mercator, type BaseDelMapa, type ClaseDeVia, type ColoresDeLaBase, type NombreDeLaBase } from "./base";
import type { CapaMvt } from "./mvt";

/** Lo que se sale del lienzo y aún se dibuja (unidades): que una vía no se corte en el borde a la vista. */
export const MARGEN_DE_RECORTE = 12;
/** Tolerancia de la simplificación (unidades del lienzo: 1 = 1/1000 del ancho). */
export const TOLERANCIA_LINEAS = 0.7;
export const TOLERANCIA_POLIGONOS = 1;
export const NOMBRES_MAXIMOS = 18;

export interface TeselaLeida {
  z: number;
  x: number;
  y: number;
  capas: Record<string, CapaMvt>;
}

type Pt = [number, number];

/* ── Recortes ────────────────────────────────────────────────────────────── */

/** Sutherland-Hodgman de un anillo contra el rectángulo [x0,x1]×[y0,y1]. */
export function recortarAnillo(anillo: readonly Pt[], x0: number, y0: number, x1: number, y1: number): Pt[] {
  let pts: Pt[] = [...anillo];
  const lados: Array<[(p: Pt) => boolean, (a: Pt, b: Pt) => Pt]> = [
    [(p) => p[0] >= x0, (a, b) => [x0, a[1] + ((b[1] - a[1]) * (x0 - a[0])) / (b[0] - a[0])]],
    [(p) => p[0] <= x1, (a, b) => [x1, a[1] + ((b[1] - a[1]) * (x1 - a[0])) / (b[0] - a[0])]],
    [(p) => p[1] >= y0, (a, b) => [a[0] + ((b[0] - a[0]) * (y0 - a[1])) / (b[1] - a[1]), y0]],
    [(p) => p[1] <= y1, (a, b) => [a[0] + ((b[0] - a[0]) * (y1 - a[1])) / (b[1] - a[1]), y1]],
  ];
  for (const [dentro, corte] of lados) {
    if (pts.length === 0) break;
    const sal: Pt[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]!;
      const b = pts[(i + 1) % pts.length]!;
      const da = dentro(a);
      const db = dentro(b);
      if (da) sal.push(a);
      if (da !== db) sal.push(corte(a, b));
    }
    pts = sal;
  }
  return pts;
}

/** Liang-Barsky de una línea: los trozos que caen dentro del rectángulo. */
export function recortarLinea(linea: readonly Pt[], x0: number, y0: number, x1: number, y1: number): Pt[][] {
  const fuera: Pt[][] = [];
  let actual: Pt[] = [];
  const cerrar = () => {
    if (actual.length >= 2) fuera.push(actual);
    actual = [];
  };
  for (let i = 1; i < linea.length; i++) {
    const a = linea[i - 1]!;
    const b = linea[i]!;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    let t0 = 0;
    let t1 = 1;
    let vale = true;
    for (const [p, q] of [
      [-dx, a[0] - x0],
      [dx, x1 - a[0]],
      [-dy, a[1] - y0],
      [dy, y1 - a[1]],
    ] as const) {
      if (p === 0) {
        if (q < 0) vale = false;
      } else {
        const r = q / p;
        if (p < 0) t0 = Math.max(t0, r);
        else t1 = Math.min(t1, r);
      }
    }
    if (!vale || t0 > t1) {
      cerrar();
      continue;
    }
    const pa: Pt = [a[0] + t0 * dx, a[1] + t0 * dy];
    const pb: Pt = [a[0] + t1 * dx, a[1] + t1 * dy];
    if (actual.length === 0 || t0 > 0) {
      cerrar();
      actual.push(pa);
    }
    actual.push(pb);
    if (t1 < 1) cerrar();
  }
  cerrar();
  return fuera;
}

/* ── Simplificar y escribir ──────────────────────────────────────────────── */

function dp(pts: readonly Pt[], tol: number): Pt[] {
  if (pts.length <= 2) return [...pts];
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const pila: Array<[number, number]> = [[0, pts.length - 1]];
  while (pila.length) {
    const [i, j] = pila.pop()!;
    const [ax, ay] = pts[i]!;
    const [bx, by] = pts[j]!;
    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy;
    let peor = -1;
    let k = -1;
    for (let m = i + 1; m < j; m++) {
      const [px, py] = pts[m]!;
      const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
      const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
      if (d > peor) {
        peor = d;
        k = m;
      }
    }
    if (k > 0 && peor > tol) {
      keep[k] = 1;
      pila.push([i, k], [k, j]);
    }
  }
  return pts.filter((_, i) => keep[i] === 1);
}

/** Enteros, sin puntos repetidos seguidos. */
function enteros(pts: readonly Pt[]): Pt[] {
  const fuera: Pt[] = [];
  for (const p of pts) {
    const q: Pt = [Math.round(p[0]), Math.round(p[1])];
    const u = fuera[fuera.length - 1];
    if (!u || u[0] !== q[0] || u[1] !== q[1]) fuera.push(q);
  }
  return fuera;
}

/** Un trazo relativo: «M12 34l3 4 -5 6» (+ «z» si es un anillo). */
export function trazoDe(pts: readonly Pt[], cerrado: boolean): string {
  if (pts.length === 0) return "";
  let s = `M${pts[0]![0]} ${pts[0]![1]}`;
  if (pts.length > 1) {
    s += "l";
    for (let i = 1; i < pts.length; i++) s += `${i > 1 ? " " : ""}${pts[i]![0] - pts[i - 1]![0]} ${pts[i]![1] - pts[i - 1]![1]}`;
  }
  return cerrado ? `${s}z` : s;
}

/* ── La base ─────────────────────────────────────────────────────────────── */

const VIA: Record<string, ClaseDeVia> = {
  motorway: "principal",
  trunk: "principal",
  primary: "principal",
  secondary: "secundaria",
  tertiary: "secundaria",
  minor: "local",
};

const RANGO_DEL_SITIO: Record<string, NombreDeLaBase["rango"]> = { city: 1, town: 2, village: 2, suburb: 3, quarter: 3, neighbourhood: 3, hamlet: 3 };
/** Desde qué zoom sale cada clase de sitio. */
const ZOOM_DEL_SITIO: Record<string, number> = { city: 0, town: 0, village: 10, suburb: 12, quarter: 13, neighbourhood: 13, hamlet: 12 };

const s = (v: unknown) => (typeof v === "string" ? v : "");
/** El nombre en castellano si lo hay; sin saltos de línea ni caracteres de control. */
export function nombreDelSitio(p: Record<string, unknown>): string {
  const n = s(p["name:es"]) || s(p["name:latin"]) || s(p.name);
  return n.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim();
}

export function dibujarBase(o: { caja: BaseDelMapa["caja"]; ancho: number; alto: number; zoom: number; teselas: readonly TeselaLeida[]; colores: ColoresDeLaBase }): BaseDelMapa {
  const [X0, Y1] = mercator(o.caja[1], o.caja[0]);
  const [X1, Y0] = mercator(o.caja[3], o.caja[2]);
  const sx = o.ancho / (X1 - X0);
  const sy = o.alto / (Y1 - Y0);
  const m = MARGEN_DE_RECORTE;
  const [rx0, ry0, rx1, ry1] = [-m, -m, o.ancho + m, o.alto + m];

  const agua: string[] = [];
  const verde: string[] = [];
  const rios: string[] = [];
  const tren: string[] = [];
  const vias: Record<ClaseDeVia, string[]> = { principal: [], secundaria: [], local: [] };
  const sitios: Array<{ x: number; y: number; texto: string; rango: NombreDeLaBase["rango"]; orden: number }> = [];

  for (const t of o.teselas) {
    const n = 2 ** t.z;
    const aLienzo = (extent: number) => (p: readonly [number, number]): Pt => [((t.x + p[0] / extent) / n - X0) * sx, ((t.y + p[1] / extent) / n - Y0) * sy];
    const poligonos = (capa: CapaMvt | undefined, vale: (p: Record<string, unknown>) => boolean, a: string[]) => {
      if (!capa) return;
      const f = aLienzo(capa.extent);
      for (const e of capa.elementos) {
        if (e.tipo !== 3 || !vale(e.propiedades)) continue;
        for (const anillo of e.geometria) {
          const r = enteros(dp(recortarAnillo(anillo.map(f), rx0, ry0, rx1, ry1), TOLERANCIA_POLIGONOS));
          if (r.length >= 3) a.push(trazoDe(r, true));
        }
      }
    };
    const lineas = (capa: CapaMvt | undefined, donde: (p: Record<string, unknown>) => string[] | null) => {
      if (!capa) return;
      const f = aLienzo(capa.extent);
      for (const e of capa.elementos) {
        if (e.tipo !== 2) continue;
        const a = donde(e.propiedades);
        if (!a) continue;
        for (const l of e.geometria) {
          for (const trozo of recortarLinea(l.map(f), rx0, ry0, rx1, ry1)) {
            const r = enteros(dp(trozo, TOLERANCIA_LINEAS));
            if (r.length >= 2) a.push(trazoDe(r, false));
          }
        }
      }
    };
    const tunel = (p: Record<string, unknown>) => p.brunnel === "tunnel";
    poligonos(t.capas.water, (p) => p.class !== "swimming_pool" && !tunel(p), agua);
    poligonos(t.capas.park, () => true, verde);
    poligonos(t.capas.landcover, (p) => p.class === "wood", verde);
    lineas(t.capas.waterway, (p) => (!tunel(p) && (p.class === "river" || p.class === "canal" || (p.class === "stream" && o.zoom >= 13)) ? rios : null));
    lineas(t.capas.transportation, (p) => {
      if (tunel(p)) return null;
      if (p.class === "rail" && (p.subclass === undefined || p.subclass === "rail")) return tren;
      const c = VIA[s(p.class)];
      if (!c || (c === "local" && o.zoom < 12)) return null;
      return vias[c];
    });
    const lugar = t.capas.place;
    if (lugar) {
      const f = aLienzo(lugar.extent);
      for (const e of lugar.elementos) {
        if (e.tipo !== 1) continue;
        const clase = s(e.propiedades.class);
        const rango = RANGO_DEL_SITIO[clase];
        if (!rango || o.zoom < (ZOOM_DEL_SITIO[clase] ?? 99)) continue;
        const texto = nombreDelSitio(e.propiedades);
        const p = e.geometria[0]?.[0];
        if (!texto || !p) continue;
        const [x, y] = f(p);
        const r = typeof e.propiedades.rank === "number" ? e.propiedades.rank : 50;
        sitios.push({ x: Math.round(x), y: Math.round(y), texto, rango, orden: rango * 100 + r });
      }
    }
  }

  // Nombres: los importantes primero, sin repetir ni chocar, dentro del lienzo.
  const nombres: NombreDeLaBase[] = [];
  const cajas: Array<[number, number, number, number]> = [];
  const vistos = new Set<string>();
  for (const x of sitios.sort((a, b) => a.orden - b.orden)) {
    if (nombres.length >= NOMBRES_MAXIMOS || vistos.has(x.texto)) continue;
    const letra = LETRA_DEL_NOMBRE[x.rango];
    const w = 0.58 * letra * x.texto.length;
    const c: [number, number, number, number] = [x.x - w / 2 - 4, x.y - letra, x.x + w / 2 + 4, x.y + 4];
    if (c[0] < 2 || c[2] > o.ancho - 2 || c[1] < 2 || c[3] > o.alto - 2) continue;
    if (cajas.some((d) => c[0] < d[2] && c[2] > d[0] && c[1] < d[3] && c[3] > d[1])) continue;
    vistos.add(x.texto);
    cajas.push(c);
    nombres.push({ x: x.x, y: x.y, texto: x.texto, rango: x.rango });
  }

  return {
    caja: o.caja,
    ancho: o.ancho,
    alto: o.alto,
    zoom: o.zoom,
    capas: {
      agua: agua.join(""),
      verde: verde.join(""),
      rios: rios.join(""),
      tren: tren.join(""),
      vias: { principal: vias.principal.join(""), secundaria: vias.secundaria.join(""), local: vias.local.join("") },
    },
    nombres,
    colores: o.colores,
  };
}

/**
 * Los colores de Positron leídos de su estilo (solo los que son texto; los que
 * cambian con el zoom se quedan con los de `COLORES_DE_POSITRON`).
 */
export function coloresDelEstilo(estilo: unknown, por: ColoresDeLaBase): ColoresDeLaBase {
  const capas = (estilo && typeof estilo === "object" && Array.isArray((estilo as { layers?: unknown }).layers) ? (estilo as { layers: unknown[] }).layers : []) as Array<Record<string, unknown>>;
  const pintura = (id: string, k: string): string | null => {
    const l = capas.find((x) => x && x.id === id);
    const v = l && l.paint && typeof l.paint === "object" ? (l.paint as Record<string, unknown>)[k] : null;
    return typeof v === "string" ? v.replace(/\s+/g, "") : null;
  };
  return {
    fondo: pintura("background", "background-color") ?? por.fondo,
    agua: pintura("water", "fill-color") ?? por.agua,
    verde: pintura("park", "fill-color") ?? por.verde,
    via: pintura("highway_major_inner", "line-color") ?? por.via,
    via_borde: pintura("highway_major_casing", "line-color") ?? por.via_borde,
    via_local: pintura("highway_minor", "line-color") ?? por.via_local,
    tren: pintura("railway", "line-color") ?? por.tren,
  };
}
