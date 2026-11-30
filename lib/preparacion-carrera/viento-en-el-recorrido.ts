/**
 * EL VIENTO EN EL RECORRIDO (QA 30-nov, petición del dueño para la guía de Valencia):
 * con la línea del recorrido (`extra.altimetria.<tramo>.trazado`, la del mapa y el
 * perfil) y la previsión HORA A HORA (`ClimaDelInforme.horas`), cómo pega el viento en
 * cada km: de cara, a favor o de lado, y con cuánto. La hora de cada km es la de un
 * corredor de referencia (la primera salida y la duración típica de la distancia, la
 * misma «llegada de un tiempo típico» del día D): una guía es igual para todos.
 *
 * Convención meteorológica: `viento_dir` es de dónde VIENE el viento. Si vienes de cara
 * hacia el viento (tu rumbo ≈ su origen), es de cara. La componente de cara es
 * `v · cos(ángulo)`: positiva de cara, negativa a favor.
 *
 * Puro: lo llama `guia-carrera.ts` (el resumen y las bandas del mapa, `mapa/plano.ts`);
 * el pintor solo pinta. Sin horas (lo típico del mes) no hay viento por tramos.
 */

import type { HoraDelClima } from "./modelo";
import { acumulado, puntoEnElKm, type LatLon } from "./mapa/trazado";

export type ClaseDeViento = "cara" | "favor" | "lado";

export interface KmConViento {
  km: number;
  /** «10:00»: la hora de la previsión que se usó para ese km. */
  hora: string;
  clase: ClaseDeViento;
  viento_kmh: number;
  /** Componente de cara (km/h): positiva de cara, negativa a favor. */
  de_cara_kmh: number;
}

export interface TramoConViento {
  desde_km: number;
  hasta_km: number;
  clase: ClaseDeViento;
  /** Media del viento y de su componente de cara en el tramo (km/h, redondeados). */
  viento_kmh: number;
  de_cara_kmh: number;
  /** La hora del corredor de referencia a mitad del tramo («11:30»). */
  hora: string;
}

export interface VientoEnElRecorrido {
  kms: KmConViento[];
  tramos: TramoConViento[];
  /** Los tramos que se pintan en el mapa: de cara o a favor con una componente que se nota (`COMPONENTE_MINIMA_KMH`). */
  marcados: TramoConViento[];
  /** Frases cortas, ya escritas («km 25–33 con viento de cara ~15 km/h hacia las 11:30»). */
  resumen: string[];
  /** El viento más fuerte de la ventana (km/h): por debajo de `VIENTO_FLOJO_KMH`, no marca. */
  maximo_kmh: number;
  flojo: boolean;
}

/** De cara o a favor si el ángulo con el rumbo es de 45° o menos (o 135° o más); entre medias, de lado. */
export const ANGULO_DE_CARA = 45;
/** Por debajo, el viento no marca la carrera (a pie, ~10 km/h apenas se nota). */
export const VIENTO_FLOJO_KMH = 10;
/** Un tramo de cara o a favor entra en el resumen si dura al menos esto (km) y su componente pasa de esto (km/h); en el mapa, solo por la componente. */
export const TRAMO_MINIMO_KM = 2;
export const COMPONENTE_MINIMA_KMH = 6;

const rad = (g: number) => (g * Math.PI) / 180;

/** El rumbo (0° = norte, 90° = este) de `a` a `b`. */
export function rumbo(a: LatLon, b: LatLon): number {
  const [f1, f2] = [rad(a[0]), rad(b[0])];
  const dl = rad(b[1] - a[1]);
  const y = Math.sin(dl) * Math.cos(f2);
  const x = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** El ángulo (0–180°) entre el rumbo del corredor y el origen del viento: 0 = de cara, 180 = a favor. */
export function anguloConElViento(rumboDelCorredor: number, vientoDir: number): number {
  const d = Math.abs(((vientoDir - rumboDelCorredor) % 360) + 360) % 360;
  return d > 180 ? 360 - d : d;
}

export function claseDelViento(angulo: number): ClaseDeViento {
  return angulo <= ANGULO_DE_CARA ? "cara" : angulo >= 180 - ANGULO_DE_CARA ? "favor" : "lado";
}

const aMin = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const deMin = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(Math.round(m % 60)).padStart(2, "0")}`;
/** A la media hora más cercana («11:30»): una referencia, no un horario. */
const mediaHora = (m: number) => deMin(Math.round(m / 30) * 30);

/** La hora de la previsión que vale para un minuto del día: la de su hora en punto (la más cercana por debajo). */
function horaDe(horas: readonly HoraDelClima[], min: number): HoraDelClima | null {
  let mejor: HoraDelClima | null = null;
  for (const h of horas) if (aMin(h.hora) <= min + 1e-9 && (!mejor || aMin(h.hora) > aMin(mejor.hora))) mejor = h;
  return mejor ?? horas[0] ?? null;
}

const fmtKm = (k: number) => String(Math.round(k * 10) / 10).replace(".", ",");

/**
 * El viento km a km y por tramos. `trazado`: la línea de UNA vuelta; `distanciaKm`:
 * la oficial (la línea se lleva a ella, con las vueltas); `salida` «08:15» y
 * `duracionMin` la del corredor de referencia. `null` si falta algo.
 */
export function vientoEnElRecorrido(o: {
  trazado: readonly LatLon[] | null;
  vueltas?: number;
  distanciaKm: number | null;
  salida: string | null;
  duracionMin: number | null;
  horas: readonly HoraDelClima[] | null | undefined;
}): VientoEnElRecorrido | null {
  const t = o.trazado && o.trazado.length >= 2 ? o.trazado : null;
  const horas = o.horas ?? [];
  if (!t || horas.length === 0 || !o.distanciaKm || o.distanciaKm <= 0 || !o.salida || !/^\d{2}:\d{2}$/.test(o.salida) || !o.duracionMin || o.duracionMin <= 0) return null;
  const vueltas = Math.max(1, Math.round(o.vueltas ?? 1));
  const total = o.distanciaKm;
  const vuelta = total / vueltas;
  const acum = acumulado(t);
  const inicio = aMin(o.salida);
  const kms: KmConViento[] = [];
  for (let k = 0; k < Math.ceil(total - 1e-9); k++) {
    const hasta = Math.min(total, k + 1);
    const enVuelta = (x: number) => x - Math.floor(x / vuelta - 1e-9) * vuelta;
    const a = puntoEnElKm(t, Math.min(vuelta, enVuelta(k)), vuelta, acum);
    const b = puntoEnElKm(t, Math.min(vuelta, enVuelta(hasta)), vuelta, acum);
    if (!a || !b) continue;
    const r = rumbo(a.punto, b.punto);
    const min = inicio + ((k + hasta) / 2 / total) * o.duracionMin;
    const h = horaDe(horas, min);
    if (!h) continue;
    const ang = anguloConElViento(r, h.viento_dir);
    kms.push({ km: k, hora: h.hora, clase: claseDelViento(ang), viento_kmh: h.viento_kmh, de_cara_kmh: Math.round(h.viento_kmh * Math.cos(rad(ang)) * 10) / 10 });
  }
  if (kms.length === 0) return null;

  // Los km seguidos de la misma clase, en tramos.
  const tramos: TramoConViento[] = [];
  for (const x of kms) {
    const u = tramos.at(-1);
    const fin = Math.min(total, x.km + 1);
    if (u && u.clase === x.clase && Math.abs(u.hasta_km - x.km) < 1e-9) {
      const n = u.hasta_km - u.desde_km;
      u.viento_kmh = (u.viento_kmh * n + x.viento_kmh * (fin - x.km)) / (n + fin - x.km);
      u.de_cara_kmh = (u.de_cara_kmh * n + x.de_cara_kmh * (fin - x.km)) / (n + fin - x.km);
      u.hasta_km = fin;
    } else tramos.push({ desde_km: x.km, hasta_km: fin, clase: x.clase, viento_kmh: x.viento_kmh, de_cara_kmh: x.de_cara_kmh, hora: x.hora });
  }
  for (const u of tramos) {
    u.viento_kmh = Math.round(u.viento_kmh);
    u.de_cara_kmh = Math.round(u.de_cara_kmh);
    u.hora = mediaHora(inicio + ((u.desde_km + u.hasta_km) / 2 / total) * o.duracionMin);
  }

  const maximo = Math.max(...horas.map((h) => h.viento_kmh));
  const flojo = maximo < VIENTO_FLOJO_KMH;
  const resumen: string[] = [];
  if (flojo) resumen.push(`Viento flojo toda la mañana (como mucho ~${maximo} km/h): no debería marcar la carrera.`);
  else {
    const fuertes = tramos
      .filter((u) => u.clase !== "lado" && u.hasta_km - u.desde_km >= TRAMO_MINIMO_KM - 1e-9 && Math.abs(u.de_cara_kmh) >= COMPONENTE_MINIMA_KMH)
      .sort((a, b) => Math.abs(b.de_cara_kmh) * (b.hasta_km - b.desde_km) - Math.abs(a.de_cara_kmh) * (a.hasta_km - a.desde_km));
    const deCara = fuertes.filter((u) => u.clase === "cara").slice(0, 2).sort((a, b) => a.desde_km - b.desde_km);
    const aFavor = fuertes.filter((u) => u.clase === "favor").slice(0, 1);
    for (const u of deCara) resumen.push(`km ${fmtKm(u.desde_km)}–${fmtKm(u.hasta_km)} con viento de cara ~${u.viento_kmh} km/h hacia las ${u.hora}`);
    for (const u of aFavor) resumen.push(`km ${fmtKm(u.desde_km)}–${fmtKm(u.hasta_km)} con viento a favor ~${u.viento_kmh} km/h hacia las ${u.hora}`);
    if (resumen.length === 0) resumen.push(`Viento de hasta ~${maximo} km/h, sobre todo de lado: ningún tramo largo de cara.`);
  }
  const marcados = flojo ? [] : tramos.filter((u) => u.clase !== "lado" && Math.abs(u.de_cara_kmh) >= COMPONENTE_MINIMA_KMH);
  return { kms, tramos, marcados, resumen, maximo_kmh: maximo, flojo };
}
