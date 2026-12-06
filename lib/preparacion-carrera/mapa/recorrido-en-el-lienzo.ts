/**
 * LA LÍNEA DEL RECORRIDO YA EN EL LIENZO (rediseño del mapa, 6-dic; el dueño: «es lioso y no se
 * entiende»): lo geométrico que `plano.ts` necesita para que se lea POR DÓNDE se va, en unidades
 * del lienzo (1000 de ancho):
 *
 *   · `recorridoEnElLienzo`: la línea remuestreada y, donde se pasa DOS VECES por la misma calle
 *     (ida y vuelta, o el mismo sentido en otra vuelta del circuito), cada pasada DESPLAZADA en
 *     paralelo a su lado, `DESPLAZAMIENTO` cada una, para que se vean las dos. Lo que se cruza en
 *     perpendicular no se toca. Cada punto guarda lo recorrido en la línea ORIGINAL: los km no
 *     cambian por desplazarla;
 *   · `puntoDelRecorrido`: el punto y la dirección de un km (proporcional a lo recorrido);
 *   · `colorDeLaRampa`: el color de la línea por la distancia, de claro (salida) a la noche
 *     (meta), con los dorados de la guía en medio (`RAMPA`);
 *   · `cadaKmDeLosHitos`: cada cuántos km un hito, según lo que mide la vuelta (en una media, 3).
 *
 * Puro, sin dependencias. Lo llama `plano.ts`. ESPEJO idéntico en entrenos-atleta.
 */

export type Punto = readonly [number, number];

/** Cada cuánto se remuestrea la línea (unidades del lienzo). */
const PASO = 3;
/** Dos trozos a menos de esto (centro a centro) se pisan: se separan. La línea mide 10 de grueso. */
const CERCA = 18;
/** Cuánto se aparta cada pasada de su eje (las dos quedan a ~2 × esto). */
export const DESPLAZAMIENTO = 10;
/** Lo mínimo recorrido entre dos trozos para que sean dos pasadas (no la misma curva). */
const OTRA_PASADA = 60;
/** Lo paralelos que tienen que ir (|coseno|): un cruce en perpendicular no es una calle repetida. */
const PARALELOS = 0.75;
/** La transición de una pasada desplazada a la línea normal, en muestras a cada lado. */
const SUAVIZADO = 6;

export interface RecorridoEnElLienzo {
  /** La línea ya desplazada donde se repite, simplificada. */
  puntos: Punto[];
  /** Lo recorrido en la línea original hasta cada punto (unidades del lienzo). */
  recorrido: number[];
  /** Lo que mide la línea original. */
  largo: number;
  /** Cuántos trozos se han desplazado (para el test y el registro). */
  desplazados: number;
}

const largoDe = (a: Punto, b: Punto) => Math.hypot(b[0] - a[0], b[1] - a[1]);

function remuestrear(puntos: readonly Punto[], paso: number): { p: Punto[]; s: number[] } {
  const p: Punto[] = [puntos[0]!];
  const s: number[] = [0];
  let total = 0;
  for (let i = 1; i < puntos.length; i++) {
    const [a, b] = [puntos[i - 1]!, puntos[i]!];
    const l = largoDe(a, b);
    if (l === 0) continue;
    const n = Math.max(1, Math.ceil(l / paso));
    for (let k = 1; k <= n; k++) {
      p.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
      s.push(total + (l * k) / n);
    }
    total += l;
  }
  return { p, s };
}

/** Douglas-Peucker en el lienzo, devolviendo los índices que quedan. */
function simplificar(p: readonly Punto[], tolerancia: number): number[] {
  if (p.length <= 2) return p.map((_, i) => i);
  const queda = new Uint8Array(p.length);
  queda[0] = 1;
  queda[p.length - 1] = 1;
  const pila: Array<[number, number]> = [[0, p.length - 1]];
  while (pila.length > 0) {
    const [i, j] = pila.pop()!;
    const [a, b] = [p[i]!, p[j]!];
    const l = largoDe(a, b) || 1;
    let mejor = -1;
    let d = tolerancia;
    for (let k = i + 1; k < j; k++) {
      const q = p[k]!;
      const dist = Math.abs((b[0] - a[0]) * (a[1] - q[1]) - (a[0] - q[0]) * (b[1] - a[1])) / l;
      if (dist > d) {
        d = dist;
        mejor = k;
      }
    }
    if (mejor > 0) {
      queda[mejor] = 1;
      pila.push([i, mejor], [mejor, j]);
    }
  }
  const fuera: number[] = [];
  for (let i = 0; i < p.length; i++) if (queda[i]) fuera.push(i);
  return fuera;
}

/**
 * La línea en el lienzo con las pasadas repetidas separadas. Para cada trozo, el trozo de OTRA
 * pasada más cercano (a más de `OTRA_PASADA` de recorrido) que vaya paralelo y a menos de
 * `CERCA`: cada uno se aparta del otro hasta quedar a 2 × `DESPLAZAMIENTO`. Si van justo encima,
 * en sentidos contrarios cada uno a su derecha (como se circula); en el mismo sentido, la
 * segunda pasada a la derecha y la primera a la izquierda.
 */
export function recorridoEnElLienzo(linea: readonly Punto[]): RecorridoEnElLienzo | null {
  if (linea.length < 2) return null;
  const { p, s } = remuestrear(linea, PASO);
  const n = p.length;
  const largo = s[n - 1]!;
  if (!(largo > 0)) return null;
  // La dirección de cada muestra, con un poco de vista (que un quiebro de la calle no la tuerza).
  const dir: Punto[] = p.map((_, i) => {
    const [a, b] = [p[Math.max(0, i - 2)]!, p[Math.min(n - 1, i + 2)]!];
    const l = largoDe(a, b) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  });
  // Una rejilla para buscar vecinos sin mirar todos con todos.
  const celda = CERCA;
  const rejilla = new Map<string, number[]>();
  const clave = (x: number, y: number) => `${Math.floor(x / celda)},${Math.floor(y / celda)}`;
  p.forEach(([x, y], i) => {
    const k = clave(x, y);
    const v = rejilla.get(k);
    if (v) v.push(i);
    else rejilla.set(k, [i]);
  });
  const objetivo = new Float64Array(n);
  let desplazados = 0;
  for (let i = 0; i < n; i++) {
    const [x, y] = p[i]!;
    const [cx, cy] = [Math.floor(x / celda), Math.floor(y / celda)];
    let mejor = -1;
    let dMejor = CERCA;
    for (let gx = cx - 1; gx <= cx + 1; gx++)
      for (let gy = cy - 1; gy <= cy + 1; gy++)
        for (const j of rejilla.get(`${gx},${gy}`) ?? []) {
          if (Math.abs(s[i]! - s[j]!) <= OTRA_PASADA) continue;
          const d = largoDe(p[i]!, p[j]!);
          if (d >= dMejor) continue;
          if (Math.abs(dir[i]![0] * dir[j]![0] + dir[i]![1] * dir[j]![1]) < PARALELOS) continue;
          dMejor = d;
          mejor = j;
        }
    if (mejor < 0) continue;
    desplazados++;
    const derecha: Punto = [-dir[i]![1], dir[i]![0]];
    const haciaElOtro = derecha[0] * (p[mejor]![0] - x) + derecha[1] * (p[mejor]![1] - y);
    const opuestos = dir[i]![0] * dir[mejor]![0] + dir[i]![1] * dir[mejor]![1] < 0;
    // Lejos del otro; si van justo encima, la regla de arriba.
    const lado = Math.abs(haciaElOtro) > 1.5 ? -Math.sign(haciaElOtro) : opuestos ? 1 : s[i]! > s[mejor]! ? 1 : -1;
    objetivo[i] = lado * Math.max(0, DESPLAZAMIENTO - Math.abs(haciaElOtro) / 2);
  }
  // Suave al entrar y al salir de la calle repetida (sin escalones).
  const desp = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let suma = 0;
    let pesos = 0;
    for (let k = -SUAVIZADO; k <= SUAVIZADO; k++) {
      const j = i + k;
      if (j < 0 || j >= n) continue;
      const w = SUAVIZADO + 1 - Math.abs(k);
      suma += objetivo[j]! * w;
      pesos += w;
    }
    // La meseta se queda entera: el suavizado solo ablanda los bordes.
    const media = suma / pesos;
    desp[i] = Math.abs(objetivo[i]!) > Math.abs(media) ? objetivo[i]! : media;
  }
  const movidos: Punto[] = p.map(([x, y], i) => [x - dir[i]![1] * desp[i]!, y + dir[i]![0] * desp[i]!]);
  const quedan = simplificar(movidos, 0.6);
  return { puntos: quedan.map((i) => movidos[i]!), recorrido: quedan.map((i) => s[i]!), largo, desplazados };
}

/** El punto de la línea a una parte `f` (0–1) de lo recorrido, con su dirección (unitaria). */
export function puntoDelRecorrido(r: Pick<RecorridoEnElLienzo, "puntos" | "recorrido" | "largo">, f: number): { x: number; y: number; dx: number; dy: number; i: number } {
  const d = Math.max(0, Math.min(r.largo, f * r.largo));
  let j = r.recorrido.findIndex((a) => a >= d);
  if (j <= 0) j = 1;
  if (j >= r.puntos.length) j = r.puntos.length - 1;
  const [a, b] = [r.puntos[j - 1]!, r.puntos[j]!];
  const [sa, sb] = [r.recorrido[j - 1]!, r.recorrido[j]!];
  const t = sb === sa ? 0 : (d - sa) / (sb - sa);
  // La dirección, con algo de vista (un vértice de la simplificación no la tuerce).
  const [c, e] = [puntoEn(r, d - 9), puntoEn(r, d + 9)];
  const l = Math.hypot(e[0] - c[0], e[1] - c[1]) || 1;
  return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, dx: (e[0] - c[0]) / l, dy: (e[1] - c[1]) / l, i: j };
}

function puntoEn(r: Pick<RecorridoEnElLienzo, "puntos" | "recorrido" | "largo">, d0: number): Punto {
  const d = Math.max(0, Math.min(r.largo, d0));
  let j = r.recorrido.findIndex((a) => a >= d);
  if (j <= 0) j = 1;
  if (j >= r.puntos.length) j = r.puntos.length - 1;
  const [a, b] = [r.puntos[j - 1]!, r.puntos[j]!];
  const [sa, sb] = [r.recorrido[j - 1]!, r.recorrido[j]!];
  const t = sb === sa ? 0 : (d - sa) / (sb - sa);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

/** El trozo de línea entre dos partes de lo recorrido (0–1), como trazo SVG. */
export function trozoDelRecorrido(r: Pick<RecorridoEnElLienzo, "puntos" | "recorrido" | "largo">, desde: number, hasta: number): string {
  const [d0, d1] = [desde * r.largo, hasta * r.largo];
  const medio = r.puntos.filter((_, k) => r.recorrido[k]! > d0 && r.recorrido[k]! < d1);
  const camino = [puntoEn(r, d0), ...medio, puntoEn(r, d1)];
  return camino.map(([x, y], k) => `${k === 0 ? "M" : "L"}${Math.round(x * 10) / 10} ${Math.round(y * 10) / 10}`).join("");
}

/**
 * EL COLOR DE LA LÍNEA POR LA DISTANCIA: de un dorado claro en la salida al latón y a la noche en
 * la meta (los de la guía: `--laton-claro`, `--laton`, `--laton-tinta`, `--noche`). El corredor
 * ve de un golpe por dónde empieza y por dónde acaba, aunque la línea se cruce.
 */
export const RAMPA: ReadonlyArray<readonly [number, string]> = [
  [0, "#e2b868"],
  [0.38, "#b08a4a"],
  [0.7, "#6e5330"],
  [1, "#121a26"],
];

const rgb = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

export function colorDeLaRampa(f: number): string {
  const t = Math.max(0, Math.min(1, f));
  let k = 1;
  while (k < RAMPA.length - 1 && RAMPA[k]![0] < t) k++;
  const [[ta, ca], [tb, cb]] = [RAMPA[k - 1]!, RAMPA[k]!];
  const u = tb === ta ? 0 : (t - ta) / (tb - ta);
  const [a, b] = [rgb(ca), rgb(cb)];
  return `#${[0, 1, 2].map((i) => Math.round(a[i]! + (b[i]! - a[i]!) * u).toString(16).padStart(2, "0")).join("")}`;
}

/** ¿Es oscuro ese tramo de la rampa? (una flecha encima va en claro; si no, en tinta). */
export function esOscuroEnLaRampa(f: number): boolean {
  const [r, g, b] = rgb(colorDeLaRampa(f));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 150;
}

/** Los pasos de los hitos (km), del más corto al más largo. */
const PASOS_DE_LOS_HITOS = [1, 2, 3, 5, 10, 15, 20, 25, 50] as const;
/** Cuántos hitos como mucho en una vuelta: más, y se amontonan. */
export const HITOS_COMO_MUCHO = 8;

/** Cada cuántos km un hito: el paso más corto que deja `HITOS_COMO_MUCHO` o menos (10 km → 2, media → 3, maratón → 5, 90 km → 10). */
export function cadaKmDeLosHitos(vueltaKm: number): number {
  if (!(vueltaKm > 0)) return PASOS_DE_LOS_HITOS[0];
  return PASOS_DE_LOS_HITOS.find((p) => Math.floor((vueltaKm - 0.5) / p) <= HITOS_COMO_MUCHO) ?? PASOS_DE_LOS_HITOS.at(-1)!;
}
