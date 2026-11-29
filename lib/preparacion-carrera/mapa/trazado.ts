/**
 * EL TRAZADO DE UN TRAMO PARA EL MAPA (docs/specs/preparar-carrera/MAPA-RECORRIDO.md §1):
 * la línea del organizador (o de OSM, la misma que da el perfil) SIMPLIFICADA con
 * Douglas-Peucker hasta unos cientos de puntos (sobra para un A4) y guardada como
 * POLILÍNEA CODIFICADA (el formato de siempre, precisión 1e-5 ≈ 1 m) en
 * `carreras_catalogo.extra.altimetria.<tramo>.trazado`: ~1-2 KB por tramo.
 *
 * Y lo que el mapa pregunta a esa línea: dónde cae un km (`puntoEnElKm`), con la
 * línea llevada a la distancia oficial como el perfil (el track mide ±10 % distinto).
 *
 * Lo llaman el script del catálogo (`scripts/catalogo/perfiles-de-desnivel.ts`, al
 * guardar) y `plano.ts` (al pintar). Puro, sin dependencias: tiene ESPEJO idéntico
 * en entrenos-atleta (Nexo pinta el mismo mapa).
 */

/** [lat, lon] en grados. */
export type LatLon = readonly [lat: number, lon: number];

/** Puntos que se guardan como mucho (un A4 no distingue más). */
export const PUNTOS_DEL_TRAZADO = 350;
/** La primera tolerancia de Douglas-Peucker (m); sube hasta caber en `PUNTOS_DEL_TRAZADO`. */
export const TOLERANCIA_INICIAL_M = 8;

const R = 6_371_008.8;
const rad = (g: number) => (g * Math.PI) / 180;

/** Metros entre dos puntos (haversine). */
export function metrosEntre(a: LatLon, b: LatLon): number {
  const dLat = rad(b[0] - a[0]);
  const dLon = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Douglas-Peucker en metros (plano local equirrectangular: de sobra a escala de una carrera). */
export function douglasPeucker(puntos: readonly LatLon[], toleranciaM: number): LatLon[] {
  if (puntos.length <= 2) return [...puntos];
  const lat0 = rad(puntos.reduce((s, p) => s + p[0], 0) / puntos.length);
  const xy = puntos.map((p) => [rad(p[1]) * Math.cos(lat0) * R, rad(p[0]) * R] as const);
  const guardar = new Uint8Array(puntos.length);
  guardar[0] = 1;
  guardar[puntos.length - 1] = 1;
  const pila: Array<[number, number]> = [[0, puntos.length - 1]];
  while (pila.length > 0) {
    const [i, j] = pila.pop()!;
    const [ax, ay] = xy[i]!;
    const [bx, by] = xy[j]!;
    const dx = bx - ax;
    const dy = by - ay;
    const largo2 = dx * dx + dy * dy;
    let peor = -1;
    let k = -1;
    for (let m = i + 1; m < j; m++) {
      const [px, py] = xy[m]!;
      let d: number;
      if (largo2 === 0) d = Math.hypot(px - ax, py - ay);
      else {
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / largo2));
        d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
      }
      if (d > peor) {
        peor = d;
        k = m;
      }
    }
    if (k > 0 && peor > toleranciaM) {
      guardar[k] = 1;
      pila.push([i, k], [k, j]);
    }
  }
  return puntos.filter((_, i) => guardar[i] === 1);
}

/** La línea simplificada hasta caber en `maximo` puntos (la tolerancia sube ×1,5 cada vez). */
export function simplificarTrazado(puntos: readonly LatLon[], maximo = PUNTOS_DEL_TRAZADO): LatLon[] {
  const validos = puntos.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180);
  let tol = TOLERANCIA_INICIAL_M;
  let fuera = douglasPeucker(validos, tol);
  while (fuera.length > maximo && tol < 5_000) {
    tol *= 1.5;
    fuera = douglasPeucker(validos, tol);
  }
  return fuera;
}

/* ── Polilínea codificada (precisión 5) ───────────────────────────────────── */

function codificarNumero(v: number): string {
  let n = v < 0 ? ~(v << 1) : v << 1;
  let s = "";
  while (n >= 0x20) {
    s += String.fromCharCode((0x20 | (n & 0x1f)) + 63);
    n >>= 5;
  }
  return s + String.fromCharCode(n + 63);
}

/** [lat, lon][] → texto (el algoritmo de la polilínea codificada, 1e-5). */
export function codificarTrazado(puntos: readonly LatLon[]): string {
  let lat = 0;
  let lon = 0;
  let s = "";
  for (const p of puntos) {
    const la = Math.round(p[0] * 1e5);
    const lo = Math.round(p[1] * 1e5);
    s += codificarNumero(la - lat) + codificarNumero(lo - lon);
    lat = la;
    lon = lo;
  }
  return s;
}

/** Texto → [lat, lon][]; `null` si no se entiende (un carácter fuera de rango o un número a medias). */
export function decodificarTrazado(texto: string): LatLon[] | null {
  const fuera: LatLon[] = [];
  let i = 0;
  let lat = 0;
  let lon = 0;
  const leer = (): number | null => {
    let res = 0;
    let des = 0;
    for (;;) {
      if (i >= texto.length) return null;
      const b = texto.charCodeAt(i++) - 63;
      if (b < 0 || b > 63) return null;
      res |= (b & 0x1f) << des;
      des += 5;
      if (b < 0x20) break;
      if (des > 30) return null;
    }
    return res & 1 ? ~(res >> 1) : res >> 1;
  };
  while (i < texto.length) {
    const a = leer();
    const b = leer();
    if (a === null || b === null) return null;
    lat += a;
    lon += b;
    fuera.push([lat / 1e5, lon / 1e5]);
  }
  return fuera;
}

/* ── Los km sobre la línea ────────────────────────────────────────────────── */

/** Lo acumulado (m) en cada punto. */
export function acumulado(puntos: readonly LatLon[]): number[] {
  const a = [0];
  for (let i = 1; i < puntos.length; i++) a.push(a[i - 1]! + metrosEntre(puntos[i - 1]!, puntos[i]!));
  return a;
}

/**
 * El punto de la línea en el km `km` de una vuelta que mide oficialmente `kmDeLaVuelta`
 * (la línea se lleva a esa distancia, como el perfil); con el km fuera de la vuelta,
 * `null`. Devuelve también el rumbo de la línea ahí (para poner el hito al lado).
 */
export function puntoEnElKm(
  puntos: readonly LatLon[],
  km: number,
  kmDeLaVuelta: number,
  acum: readonly number[] = acumulado(puntos),
): { punto: LatLon; antes: LatLon; despues: LatLon } | null {
  const largo = acum[acum.length - 1] ?? 0;
  if (puntos.length < 2 || largo <= 0 || !(kmDeLaVuelta > 0) || km < 0 || km > kmDeLaVuelta + 1e-9) return null;
  const m = (km / kmDeLaVuelta) * largo;
  let j = acum.findIndex((x) => x >= m);
  if (j <= 0) j = 1;
  const a = puntos[j - 1]!;
  const b = puntos[j]!;
  const tramo = acum[j]! - acum[j - 1]!;
  const t = tramo > 0 ? Math.min(1, Math.max(0, (m - acum[j - 1]!) / tramo)) : 0;
  return { punto: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], antes: a, despues: b };
}
