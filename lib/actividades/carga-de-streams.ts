// ESPEJO de entrenos-atleta/lib/actividades/carga-de-streams.ts — idéntico (28-oct-2026). Un arreglo aquí debe llevarse allí (y al revés).
/**
 * LA INTENSIDAD DE UNA ACTIVIDAD DESDE SUS STREAMS (las series por segundo del
 * reloj, `StreamsCompactos`, lib/actividades/streams.ts). Lo calculamos
 * NOSOTROS sobre lo medido —potencia, velocidad, pendiente, pulso—, nunca lo
 * que intervals.icu deriva de ello (decisión del dueño, 28-oct-2026: «los TSS
 * los tenemos que calcular nosotros de todo, igual que los ECOs; no nos fiamos
 * de intervals en los cálculos»).
 *
 * Tres reducciones, todas como FRACCIÓN DEL UMBRAL del atleta por muestra:
 *   · bici    → potencia suavizada a 30 s / FTP           (la base de la NP)
 *   · carrera → velocidad ajustada por pendiente, suavizada a 30 s / velocidad
 *               de umbral                                  (la base del NGP)
 *   · pulso   → FC / FC umbral                             (la del hrTSS)
 *
 * De esa serie salen el IF «normalizado» (media de la 4.ª potencia, Coggan) y
 * el reparto del tiempo por zonas del ECO. Lo llaman `computeTSS`
 * (lib/actividades/metrics.ts) y `computeEco` (lib/actividades/eco-de-actividad.ts).
 *
 * Puro. ES EL MISMO FICHERO EN LAS DOS APPS.
 */
import type { StreamsCompactos } from "./streams";

/* ------------------------------------------------- Parámetros de doctrina --- */

/**
 * Ventana del suavizado, en segundos: la media móvil de 30 s de la Normalized
 * Power (Allen & Coggan, «Training and Racing with a Power Meter», 2.ª ed.
 * 2010, cap. 7) y del NGP de TrainingPeaks, que la copia sobre la velocidad.
 */
export const VENTANA_NORMALIZADA_S = 30;

/** Exponente de la media normalizada (Allen & Coggan 2010): la 4.ª potencia. */
export const EXPONENTE_NORMALIZADA = 4;

/**
 * Por debajo de esta velocidad (m/s) la muestra de una carrera es PARADA: no
 * entra en el ritmo normalizado ni en el reparto por zonas (semáforos, una
 * fuente). 0,5 m/s = 33 min/km: nadie corre más despacio. Decisión de
 * implementación, no doctrina del entrenador.
 */
export const VELOCIDAD_PARADO_MS = 0.5;

/**
 * Pendiente que se aplica en el ajuste por pendiente de la carrera, como mucho
 * (fracción): el rango medido del polinomio de Minetti et al. (2002), ±45 %.
 * Fuera de él, la pendiente se recorta a ese borde.
 */
export const PENDIENTE_MAXIMA = 0.45;

/**
 * ¿Se ajusta la velocidad de carrera por la pendiente (`grade_smooth`)? Sí: el
 * rTSS de TrainingPeaks va sobre el NGP («Normalized Graded Pace»), que es la
 * velocidad equivalente en llano. El coste es el de Minetti et al. 2002
 * (J Appl Physiol 93:1039-1046), coste energético de correr con pendiente `i`:
 *   C(i) = 155,4 i⁵ − 30,4 i⁴ − 43,3 i³ + 46,3 i² + 19,5 i + 3,6  (J·kg⁻¹·m⁻¹)
 * y la velocidad equivalente en llano es v · C(i) / C(0).
 */
export const NGP_CON_PENDIENTE = true;

/* ----------------------------------------------------------------- helpers --- */

const vale = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);

/** El coste relativo de correr con pendiente `i` (fracción) frente al llano (Minetti 2002). */
export function costeRelativoDePendiente(i: number): number {
  const g = Math.max(-PENDIENTE_MAXIMA, Math.min(PENDIENTE_MAXIMA, i));
  const c = 155.4 * g ** 5 - 30.4 * g ** 4 - 43.3 * g ** 3 + 46.3 * g ** 2 + 19.5 * g + 3.6;
  return c / 3.6;
}

/** Media móvil de `ventana` muestras (las primeras, con lo que haya). Los huecos cuentan como `hueco`. */
function mediaMovil(serie: ReadonlyArray<number | null>, ventana: number, hueco: number): number[] {
  const out: number[] = new Array(serie.length);
  let suma = 0;
  for (let i = 0; i < serie.length; i++) {
    const v = serie[i];
    suma += vale(v) ? v : hueco;
    if (i >= ventana) {
      const w = serie[i - ventana];
      suma -= vale(w) ? w : hueco;
    }
    out[i] = suma / Math.min(i + 1, ventana);
  }
  return out;
}

/**
 * La serie de intensidad de una actividad: por muestra, la fracción del umbral
 * (1 = umbral). `null` si los streams no traen la serie de esa base o no hay
 * muestras útiles. Solo lleva las muestras EN MOVIMIENTO (en la bici, todas:
 * la NP cuenta los ceros de rueda libre).
 */
export type BaseDeStream = "power" | "pace" | "hr";

export interface SerieDeIntensidad {
  base: BaseDeStream;
  /** Fracción del umbral, una por muestra útil. */
  fracciones: number[];
}

export function serieDeIntensidad(
  streams: StreamsCompactos | null | undefined,
  base: BaseDeStream,
  umbral: number | null | undefined,
): SerieDeIntensidad | null {
  if (!streams || !vale(umbral) || umbral <= 0) return null;
  const v = VENTANA_NORMALIZADA_S / Math.max(streams.bucket_s || 1, 1);

  if (base === "power") {
    const w = streams.watts;
    if (!w || !w.some((x) => vale(x) && x > 0)) return null;
    // Los huecos (sin dato) cuentan como 0 W, como la rueda libre.
    const suave = mediaMovil(w, v, 0);
    return { base, fracciones: suave.map((x) => x / umbral) };
  }

  if (base === "pace") {
    // `umbral` aquí es la VELOCIDAD de umbral, en m/s.
    const vel = streams.velocity_smooth;
    if (!vel || !vel.some((x) => vale(x) && x > VELOCIDAD_PARADO_MS)) return null;
    const pend = streams.grade_smooth;
    const ajustada: Array<number | null> = vel.map((x, i) => {
      if (!vale(x) || x <= VELOCIDAD_PARADO_MS) return null;
      const g = pend?.[i];
      return NGP_CON_PENDIENTE && vale(g) ? x * costeRelativoDePendiente(g / 100) : x;
    });
    const enMovimiento = ajustada.filter(vale);
    if (enMovimiento.length === 0) return null;
    const suave = mediaMovil(enMovimiento, v, 0);
    return { base, fracciones: suave.map((x) => x / umbral) };
  }

  const hr = streams.heartrate;
  if (!hr) return null;
  const fr = hr.filter((x): x is number => vale(x) && x > 0).map((x) => x / umbral);
  return fr.length > 0 ? { base, fracciones: fr } : null;
}

/**
 * El IF de una serie de intensidad: la media de la 4.ª potencia (NP, NGP) en
 * potencia y ritmo; en pulso, la raíz de la media del CUADRADO (el hrTSS suma
 * `tiempo × (FC/FCu)²`, así que su IF equivalente es ese). `null` sin muestras.
 */
export function ifDeLaSerie(s: SerieDeIntensidad): number | null {
  if (s.fracciones.length === 0) return null;
  const e = s.base === "hr" ? 2 : EXPONENTE_NORMALIZADA;
  let suma = 0;
  for (const f of s.fracciones) suma += Math.max(f, 0) ** e;
  const r = (suma / s.fracciones.length) ** (1 / e);
  return Number.isFinite(r) && r > 0 ? r : null;
}
