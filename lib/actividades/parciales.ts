// ESPEJO de entrenos-atleta/lib/actividades/parciales.ts — idéntico. Un arreglo aquí debe llevarse allí (y al revés).
/**
 * LOS TRAMOS de una actividad: los PARCIALES por distancia fija (cada km en
 * carrera, cada 5 km en bici) y las VUELTAS del reloj (las que marcó el atleta
 * o el reloj, del .FIT o de intervals.icu). Las dos cosas son filas de la misma
 * tabla, así que tienen la misma forma (`Tramo`).
 *
 *   · `parcialesPorDistancia`: de la serie. El tiempo es en MARCHA (sin pausas:
 *     `dtEnMarcha`); la FC, los vatios y la cadencia, medias ponderadas por ese
 *     tiempo; el desnivel, la altitud del final menos la del principio. El
 *     último parcial, si es corto, sale con su distancia real (si llega a una
 *     décima del tramo; si no, se queda fuera).
 *   · `vueltasDeFit` / `vueltasDeIntervals`: del resumen que trae cada vuelta.
 *
 * Puro. ES EL MISMO FICHERO EN LAS DOS APPS.
 */
import { dtEnMarcha, mediaEnMarcha, type SerieActividad } from "./serie";

export interface Tramo {
  /** 1, 2, 3… */
  n: number;
  /** Donde empieza (m desde la salida), en los parciales; `null` en las vueltas. */
  desde_m: number | null;
  distancia_m: number | null;
  /** Tiempo en marcha (s). */
  tiempo_s: number;
  velocidad_ms: number | null;
  fc: number | null;
  vatios: number | null;
  cadencia: number | null;
  /** Altitud del final menos la del principio (m), en los parciales. */
  desnivel_m: number | null;
  /** Desnivel positivo (m), en las vueltas (lo que da el reloj). */
  subida_m: number | null;
}

/** La distancia de cada parcial por disciplina; `null` = no se parte (natación: van los largos). */
export function cadaCuantoParcial(disciplina: string | null | undefined): number | null {
  if (disciplina === "carrera") return 1000;
  if (disciplina === "ciclismo") return 5000;
  return null;
}

const redondo = (v: number | null, dec = 0): number | null => (v == null ? null : Math.round(v * 10 ** dec) / 10 ** dec);

/** Los parciales de `cada_m` metros. Sin distancia, ninguno. */
export function parcialesPorDistancia(serie: SerieActividad | null, cada_m: number): Tramo[] {
  if (!serie?.distancia || !(cada_m > 0)) return [];
  const d = serie.distancia;
  const total = d[d.length - 1];
  if (!(total > 0)) return [];

  // Índice de la primera muestra de cada parcial (la muestra va al parcial donde CAE).
  const inicios: number[] = [0];
  let siguiente = cada_m;
  for (let i = 1; i < d.length; i++) {
    while (d[i] >= siguiente) {
      inicios.push(i);
      siguiente += cada_m;
    }
  }
  const out: Tramo[] = [];
  for (let k = 0; k < inicios.length; k++) {
    const desde = inicios[k];
    const hasta = k + 1 < inicios.length ? inicios[k + 1] : d.length - 1;
    const completo = k + 1 < inicios.length;
    const distancia = completo ? cada_m : total - k * cada_m;
    if (!completo && distancia < cada_m / 10) break;
    if (hasta <= desde) continue;
    let tiempo = 0;
    for (let i = desde + 1; i <= hasta; i++) tiempo += dtEnMarcha(serie.t, i);
    if (tiempo <= 0) continue;
    const alt = serie.altitud;
    const altIni = alt ? primeraCon(alt, desde, hasta) : null;
    const altFin = alt ? ultimaCon(alt, desde, hasta) : null;
    out.push({
      n: out.length + 1,
      desde_m: k * cada_m,
      distancia_m: Math.round(distancia),
      tiempo_s: Math.round(tiempo),
      velocidad_ms: redondo(distancia / tiempo, 3),
      fc: redondo(mediaEnMarcha(serie, serie.fc, desde + 1, hasta, { sinCeros: true })),
      vatios: redondo(mediaEnMarcha(serie, serie.vatios, desde + 1, hasta)),
      cadencia: redondo(mediaEnMarcha(serie, serie.cadencia, desde + 1, hasta, { sinCeros: true })),
      desnivel_m: altIni != null && altFin != null ? Math.round(altFin - altIni) : null,
      subida_m: null,
    });
  }
  return out;
}

function primeraCon(v: ReadonlyArray<number | null>, a: number, b: number): number | null {
  for (let i = a; i <= b; i++) if (v[i] != null) return v[i];
  return null;
}
function ultimaCon(v: ReadonlyArray<number | null>, a: number, b: number): number | null {
  for (let i = b; i >= a; i--) if (v[i] != null) return v[i];
  return null;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const positivo = (v: unknown): number | null => {
  const x = num(v);
  return x != null && x > 0 ? x : null;
};

/** Las vueltas de un .FIT (los `laps` de `fit-file-parser`: s, m, m/s). Una sola vuelta no es una tabla: `[]`. */
export function vueltasDeFit(laps: ReadonlyArray<Record<string, unknown>> | null | undefined): Tramo[] {
  if (!laps || laps.length < 2) return [];
  const out: Tramo[] = [];
  for (const l of laps) {
    const tiempo = positivo(l.total_timer_time) ?? positivo(l.total_elapsed_time);
    if (tiempo == null) continue;
    const distancia = positivo(l.total_distance);
    out.push({
      n: out.length + 1,
      desde_m: null,
      distancia_m: redondo(distancia),
      tiempo_s: Math.round(tiempo),
      velocidad_ms: redondo(positivo(l.enhanced_avg_speed) ?? positivo(l.avg_speed) ?? (distancia != null ? distancia / tiempo : null), 3),
      fc: redondo(positivo(l.avg_heart_rate)),
      vatios: redondo(positivo(l.avg_power)),
      cadencia: redondo(positivo(l.avg_cadence)),
      desnivel_m: null,
      subida_m: redondo(num(l.total_ascent)),
    });
  }
  return out.length >= 2 ? out : [];
}

/** Las vueltas de intervals.icu (las de `intervalosComoVueltas`). Una sola no es una tabla: `[]`. */
export function vueltasDeIntervals(laps: ReadonlyArray<Record<string, unknown>> | null | undefined): Tramo[] {
  if (!laps || laps.length < 2) return [];
  const out: Tramo[] = [];
  for (const l of laps) {
    const tiempo = positivo(l.moving_time) ?? positivo(l.elapsed_time);
    if (tiempo == null) continue;
    const distancia = positivo(l.distance);
    out.push({
      n: out.length + 1,
      desde_m: null,
      distancia_m: redondo(distancia),
      tiempo_s: Math.round(tiempo),
      velocidad_ms: redondo(positivo(l.average_speed) ?? (distancia != null ? distancia / tiempo : null), 3),
      fc: redondo(positivo(l.average_heartrate)),
      vatios: redondo(positivo(l.average_watts)),
      cadencia: redondo(positivo(l.average_cadence)),
      desnivel_m: null,
      subida_m: redondo(num(l.total_elevation_gain)),
    });
  }
  return out.length >= 2 ? out : [];
}
