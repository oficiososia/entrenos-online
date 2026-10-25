// ESPEJO de entrenos-atleta/lib/actividades/mejores-marcas.ts — idéntico. Un arreglo aquí debe llevarse allí (y al revés).
/**
 * LAS MEJORES MARCAS de una actividad — el mejor tiempo por DISTANCIA (400 m,
 * 1 km, 5 km, 10 km, media, maratón) y, por TIEMPO, la potencia (la MMP de
 * `mmp.ts`/`mmp-guardada.ts`: no se cuenta aquí otra vez).
 *
 * El mejor tiempo por distancia es el MISMO concepto que la curva de picos de
 * carrera de «Carga» (`lib/carga/picos-de-carrera.ts`) y la misma cuenta: la
 * serie de velocidad a cubos de 1 s, el mejor tramo CONTINUO que cubre la
 * distancia (dos punteros, con el último segundo interpolado). Vive aquí, en
 * `lib/actividades/`, porque lo usan las dos apps: la curva de «Carga» y el
 * detalle de una actividad (`detalle-queries.ts`).
 *
 * La forma guardada es `{ "<metros>": segundos }`, solo las distancias que la
 * sesión cubre: `{"400": 82, "1000": 221, "5000": 1210}` (`trainingpeaks_mmp.ritmo`).
 *
 * Puro. ES EL MISMO FICHERO EN LAS DOS APPS.
 */

/** Las distancias de la curva de picos de carrera, en metros. */
export const DISTANCIAS_DE_PICOS_M: readonly number[] = [400, 800, 1000, 3000, 5000, 10000, 21097, 42195];

/** Las que enseña el detalle de una carrera (un subconjunto de las de la curva). */
export const DISTANCIAS_DE_MARCAS_M: readonly number[] = [400, 1000, 5000, 10000, 21097, 42195];

/** Las duraciones de potencia que enseña el detalle (subconjunto de las de la curva de picos). */
export const DURACIONES_DE_MARCAS_S: readonly number[] = [5, 60, 300, 1200, 3600];

/** Metros (como texto: es una clave de JSON) → segundos, solo las distancias cubiertas. */
export type RitmoGuardado = Readonly<Record<string, number>>;

/**
 * Más rápido que esto (m/s, 43 km/h) no corre nadie: es un salto del GPS. Esa
 * muestra no suma distancia (si la sumara, regalaría un 400 m imposible).
 */
const VELOCIDAD_IMPOSIBLE = 12;

/** Un tiempo más corto que este para una distancia es basura (récord del mundo con margen). */
const SEGUNDOS_MINIMOS_POR_KM = 95;

/**
 * Un hueco entre muestras mayor que esto es una pausa (el mismo umbral que
 * `PAUSA_S` de `serie.ts`): esa muestra cuenta un cubo, no el hueco entero.
 */
const PAUSA_S = 10;

/**
 * El mejor tiempo (s) para cada distancia de una serie de velocidad (m/s) a
 * cubos de `bucketS` segundos, o `null` si no cubre ninguna. Sin dato o
 * imposible = 0 m en ese cubo.
 *
 * `tiempos` (los `sampled_at_s` de `compactarStreams`): el instante de cada
 * muestra. HACE FALTA con la «grabación inteligente» de muchos relojes (una
 * muestra cada 3-7 s): `compactarStreams` solo crea cubo donde hubo muestra,
 * y contar cada una como `bucketS` segundos dejaba una carrera de 13 km en
 * ~3 km — por eso no salían ni el 5 km ni el 10 km (25-oct). Con ellos, cada
 * muestra dura el hueco desde la anterior, salvo que sea una pausa.
 */
export function mejoresDeVelocidad(
  velocidad: ReadonlyArray<number | null | undefined>,
  bucketS = 1,
  distancias: readonly number[] = DISTANCIAS_DE_PICOS_M,
  tiempos?: ReadonlyArray<number> | null,
): RitmoGuardado | null {
  if (!Number.isFinite(bucketS) || bucketS <= 0 || velocidad.length === 0) return null;
  const conTiempos = tiempos != null && tiempos.length === velocidad.length;
  // Lo que dura cada muestra: su hueco desde la anterior (si no es pausa) o un cubo.
  const dura = velocidad.map((_, k) => {
    if (!conTiempos || k === 0) return bucketS;
    const dt = tiempos![k] - tiempos![k - 1];
    return Number.isFinite(dt) && dt > 0 && dt <= PAUSA_S ? dt : bucketS;
  });
  const paso = velocidad.map((v, k) => (typeof v === "number" && Number.isFinite(v) && v > 0 && v <= VELOCIDAD_IMPOSIBLE ? v * dura[k] : 0));
  const acum = new Float64Array(paso.length + 1);
  const reloj = new Float64Array(paso.length + 1);
  for (let k = 0; k < paso.length; k++) {
    acum[k + 1] = acum[k] + paso[k];
    reloj[k + 1] = reloj[k] + dura[k];
  }
  const total = acum[paso.length];

  const out: Record<string, number> = {};
  for (const d of distancias) {
    if (total < d) continue;
    let mejor = Infinity;
    let j = 0;
    for (let i = 0; i < paso.length; i++) {
      if (j < i) j = i;
      while (j < paso.length && acum[j] - acum[i] < d) j++;
      if (acum[j] - acum[i] < d) break; // desde aquí ya no se cubre
      // El tramo [i, j) cubre `d`: el último cubo, solo la parte que hace falta.
      const sobra = acum[j] - acum[i] - d;
      const t = reloj[j] - reloj[i] - (paso[j - 1] > 0 ? (sobra / paso[j - 1]) * dura[j - 1] : 0);
      if (t < mejor) mejor = t;
    }
    if (Number.isFinite(mejor) && mejor >= (d / 1000) * SEGUNDOS_MINIMOS_POR_KM) out[String(d)] = Math.round(mejor);
  }
  return Object.keys(out).length > 0 ? out : null;
}

/** Lo que llega (del navegador o de la base) → el ritmo guardado, o `null` si no tiene la forma. */
export function leerRitmoGuardado(v: unknown): RitmoGuardado | null {
  if (v === null || typeof v !== "object" || Array.isArray(v)) return null;
  const out: Record<string, number> = {};
  for (const [k, s] of Object.entries(v as Record<string, unknown>)) {
    if (!/^[1-9]\d{0,5}$/.test(k)) return null;
    if (typeof s !== "number" || !Number.isInteger(s) || s <= 0 || s > 7 * 86_400) return null;
    out[k] = s;
  }
  return Object.keys(out).length > 0 ? out : null;
}

/** Una marca para pintar: la distancia (m) o la duración (s), y su valor. */
export interface Marca {
  clave: number;
  valor: number;
}

/** De un `{clave: valor}` guardado, las de `claves` que tiene, en ese orden. */
export function marcasEnOrden(guardado: Readonly<Record<string, number>> | null | undefined, claves: readonly number[]): Marca[] {
  if (!guardado) return [];
  const out: Marca[] = [];
  for (const c of claves) {
    const v = guardado[String(c)];
    if (typeof v === "number" && Number.isFinite(v) && v > 0) out.push({ clave: c, valor: v });
  }
  return out;
}
