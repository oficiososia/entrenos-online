/**
 * LAS SUBIDAS DE UNA SALIDA, sacadas de su perfil de altitud: dónde empieza y
 * dónde acaba cada cuesta que el atleta subió ese día. Se PROPONEN en el
 * detalle de la actividad y él guarda la que quiera como segmento (decisión
 * D3 del dueño, 18-nov-2026: `docs/specs/mis-rutas/MIS-SEGMENTOS.md` §3.3 y
 * §9.7, entrenos-online). Sin categorías (ni HC ni 1.ª ni 2.ª) y sin guardar
 * nada solas: se calculan al pintar.
 *
 * Entra `(d_m[], alt_m[])` — la distancia y la altitud de la traza resumida
 * de la actividad— y salen las subidas, cada una entre dos DISTANCIAS:
 *
 *   1. La altitud se lleva a la distancia y se suaviza con las piezas de
 *      `lib/actividades/altitud.ts` (tramos de `PASO_M`, media móvil de
 *      `VENTANA_M`): no se escribe otro suavizado.
 *   2. Una subida se abre en el punto más bajo desde la anterior y se cierra
 *      cuando, desde su punto más alto, se baja más de
 *      `max(cierreM, cierrePct × lo ganado)`. Un bache menor que eso no la
 *      parte en dos.
 *   3. De ese trozo (del pie a la cima) se queda la parte que MÁS GANA POR
 *      ENCIMA DE LA PENDIENTE MÍNIMA: el llano de antes y el de después, y una
 *      aproximación tendida, se quedan fuera. Sin esto, cinco kilómetros de
 *      falso llano delante de un puerto lo dejan en un 2 % de media y se
 *      pierde. Lo que sobra a cada lado se vuelve a mirar: dos cuestas unidas
 *      por un llano sin bajada son dos.
 *   4. Se queda si mide y sube lo mínimo de su deporte (la pendiente mínima ya
 *      la cumple por cómo se recorta).
 *
 * `UMBRALES_DE_SUBIDA` son parámetros con nombre y CONFIGURABLES. MEDIDOS el
 * 20-nov-2026 sobre 154 salidas reales de 4 atletas (`scripts/medir-subidas.ts`
 * de entrenos-online; las cifras, en `MIS-SEGMENTOS.md` §9.9) y NO CAMBIADOS:
 *   · bici (76 salidas, 238 subidas, 5,7 por cada 100 km): por salida, p50 2,
 *     p90 7, máximo 12 (ninguna llega al tope de 20) y el 10,5 % sin ninguna;
 *     largo p50 830 m (el 40,8 % mide menos de 750), pendiente p50 4,9 %,
 *     desnivel p50 41 m (el 18,1 % sube menos de 30);
 *   · carrera (78 salidas, 15 subidas): el 84,6 % de las salidas sin ninguna.
 * Qué umbral conviene es decisión del entrenador: con esas cifras se le
 * pregunta, no se recalibra aquí. De dónde salieron: los de bici son los de
 * `docs/specs/tramos-propios/propuesta.md` §5 (largo y pendiente mínimos como
 * los de la detección de subidas de los ciclocomputadores, citados de memoria,
 * sin leer la fuente); los de carrera son nuestros. La
 * «puntuación» (largo en m × pendiente en %) del diseño NO está: es 100 × el
 * desnivel neto, así que era `subidaMinM` dicho de otra forma (1.500 puntos =
 * 15 m; 800 = 8 m) y siempre mandaba el desnivel mínimo.
 *
 * LÍMITE LEGAL (§6.3 del diseño): esto mide lo que YA se subió. No compara el
 * perfil de una subida con el de otra ni con un entreno.
 *
 * Lo usa `en-la-actividad.ts` (las subidas que se proponen en el detalle de
 * una actividad). PURO, con su test al lado. ES EL MISMO FICHERO EN LAS DOS APPS.
 */
import { PASO_M, perfilDeAltitud } from "@/lib/actividades/altitud";

import type { DeporteDeSegmento } from "./segmento";

export interface UmbralesDeSubida {
  /** Lo que mide como poco (m). */
  largoMinM: number;
  /** Su pendiente media como poco (%). */
  pendienteMinPct: number;
  /** Lo que sube como poco, de su pie a su cima (m). */
  subidaMinM: number;
  /** Se cierra al bajar esto desde su punto más alto (m)… */
  cierreM: number;
  /** …o esta parte de lo ganado, lo que sea más. */
  cierrePct: number;
  /** Como mucho estas por actividad: las que más suben. */
  maximasPorActividad: number;
}

/** CONFIGURABLES · MEDIDOS el 20-nov-2026 sobre 154 salidas reales y sin cambiar (ver la cabecera). */
export const UMBRALES_DE_SUBIDA: Record<DeporteDeSegmento, UmbralesDeSubida> = {
  bici: { largoMinM: 500, pendienteMinPct: 3, subidaMinM: 20, cierreM: 10, cierrePct: 0.1, maximasPorActividad: 20 },
  carrera: { largoMinM: 200, pendienteMinPct: 4, subidaMinM: 15, cierreM: 10, cierrePct: 0.1, maximasPorActividad: 20 },
};

/** Una subida de la salida, entre dos distancias de su recorrido. */
export interface Subida {
  /** Dónde empieza y dónde acaba (m recorridos de la actividad). */
  desdeM: number;
  hastaM: number;
  largoM: number;
  /** Lo que sube de su pie a su cima, sobre el perfil suavizado (m). */
  subidaM: number;
  /** Pendiente media (%), con un decimal. */
  pendientePct: number;
}

/**
 * Las subidas de la salida, en el orden en que se subieron. `d_m` y `alt_m`
 * van a la par y `d_m` no baja. Sin altitud o sin recorrido, lista vacía.
 */
export function detectarSubidas(d_m: readonly number[], alt_m: readonly number[], u: UmbralesDeSubida): Subida[] {
  const n = Math.min(d_m.length, alt_m.length);
  if (n < 2) return [];
  // El perfil ENTERO, a un punto cada `PASO_M` (sin el tope de puntos del que se pinta).
  const perfil = perfilDeAltitud(
    { t: [], distancia: d_m.slice(0, n), altitud: alt_m.slice(0, n), lat: null, lng: null, fc: null, vatios: null, cadencia: null },
    Number.POSITIVE_INFINITY,
  );
  if (!perfil) return [];
  const a = perfil.puntos.map((p) => p[1]);
  /** La altitud en el punto `k` medida desde la recta que sube a la pendiente mínima: lo que se gana DE MÁS. */
  const sobre = (u.pendienteMinPct / 100) * PASO_M;
  const deMas = (k: number): number => a[k] - sobre * k;

  const subidas: Subida[] = [];
  /** 3 y 4. Del trozo `i0`–`i1`, la parte que más gana por encima de la pendiente mínima; y lo mismo con lo que sobra. */
  const cerrar = (i0: number, i1: number): void => {
    if ((i1 - i0) * PASO_M < u.largoMinM) return;
    let bajo = i0;
    let desde = i0;
    let hasta = i0;
    let mejor = 0;
    for (let k = i0 + 1; k <= i1; k++) {
      if (deMas(k - 1) < deMas(bajo)) bajo = k - 1;
      const gana = deMas(k) - deMas(bajo);
      if (gana > mejor) {
        mejor = gana;
        desde = bajo;
        hasta = k;
      }
    }
    if (!(mejor > 0)) return;
    cerrar(i0, desde);
    const largoM = (hasta - desde) * PASO_M;
    const subidaM = a[hasta] - a[desde];
    if (largoM >= u.largoMinM && subidaM >= u.subidaMinM) {
      subidas.push({ desdeM: desde * PASO_M, hastaM: hasta * PASO_M, largoM, subidaM: Math.round(subidaM), pendientePct: Math.round((subidaM / largoM) * 1000) / 10 });
    }
    cerrar(hasta, i1);
  };

  // 2. El pie (lo más bajo desde la subida anterior) y la cima (lo más alto desde el pie).
  let pie = 0;
  let cima = 0;
  for (let k = 1; k < a.length; k++) {
    if (a[k] < a[pie]) {
      // Más bajo que el pie: lo ganado hasta aquí era menos que un bache. Se empieza de nuevo.
      pie = k;
      cima = k;
      continue;
    }
    if (a[k] > a[cima]) cima = k;
    else if (a[cima] - a[k] > Math.max(u.cierreM, u.cierrePct * (a[cima] - a[pie]))) {
      cerrar(pie, cima);
      pie = k;
      cima = k;
    }
  }
  cerrar(pie, cima);

  if (subidas.length <= u.maximasPorActividad) return subidas;
  const lasQueMasSuben = new Set([...subidas].sort((x, y) => y.subidaM - x.subidaM).slice(0, u.maximasPorActividad));
  return subidas.filter((s) => lasQueMasSuben.has(s));
}
