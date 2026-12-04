/**
 * EL CLIMA TÍPICO DE LA FECHA DE LA CARRERA (`carreras_catalogo.clima_tipico`)
 * cuando la web oficial no lo da (3-dic-2026: la media de Sevilla, movida al
 * 13-dic, no tenía ninguno y la guía salía «sin clima típico»). Del ARCHIVO de
 * Open-Meteo (`/v1/archive`, reanálisis ERA5; el plan gratuito, aceptado por el
 * dueño, o el de pago con la clave): los mismos días alrededor de la fecha
 * (±`MARGEN_DIAS`) en los `ANIOS` años de antes, a las horas de la carrera (la
 * ventana de `ventanaDelTiempo`), en hora de Madrid. De cada día, el aire
 * mínimo, máximo y medio, la humedad media y el viento máximo de esas horas; lo
 * típico es la MEDIANA de todos los días. Sin la mitad de los días, nada: nunca
 * un típico inventado. Lo de la web oficial (el agua sobre todo) manda: esto
 * solo rellena lo que falta (lo decide el script).
 *
 * Puro: arma las URL y calcula. Lo llama `scripts/catalogo/clima-tipico.ts`, que
 * pide, enseña en seco y, con `--apply`, guarda en el catálogo (se calcula una
 * vez por edición: el pasado no cambia). Lo lee `climaTipicoDelInforme`
 * (informe.ts), que solo lo usa si su `mes` es el de la carrera.
 */

import { hostOpenMeteo, redondearCoordenada } from "@/lib/meteo/open-meteo";

import { mesDeLaFecha } from "./informe";
import type { ClimaTipico } from "./modelo";

/** Los años que se miran (los de antes del de hoy: el archivo va unos días por detrás). */
export const ANIOS_DEL_CLIMA_TIPICO = 20;
/** Los días a cada lado de la fecha de la carrera. */
export const MARGEN_DIAS = 7;
/** La fuente (`fuentes.clima_tipico`): la API del archivo de Open-Meteo (CC BY 4.0, ERA5). */
export const FUENTE_DEL_CLIMA_TIPICO = "https://open-meteo.com/en/docs/historical-weather-api";

const VARIABLES = ["temperature_2m", "relative_humidity_2m", "wind_speed_10m"] as const;
const DIA_MS = 86_400_000;

const isoDia = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** La misma fecha en otro año (el 29-feb, en un año sin él, el 28). */
function enElAnio(fecha: string, anio: number): number {
  const [, m, d] = fecha.split("-").map(Number) as [number, number, number];
  const ms = Date.UTC(anio, m - 1, d);
  return new Date(ms).getUTCMonth() === m - 1 ? ms : Date.UTC(anio, m - 1, d - 1);
}

/** Una petición por año al archivo: del día −`margenDias` al +`margenDias` de la fecha. */
export function consultasDelClimaTipico(p: {
  lat: number;
  lon: number;
  fecha: string;
  hoy: string;
  anios?: number;
  margenDias?: number;
  clave: string | null;
}): Array<{ anio: number; url: string }> {
  const anios = p.anios ?? ANIOS_DEL_CLIMA_TIPICO;
  const margen = p.margenDias ?? MARGEN_DIAS;
  const hoy = Number(p.hoy.slice(0, 4));
  const out: Array<{ anio: number; url: string }> = [];
  for (let anio = hoy - anios; anio < hoy; anio++) {
    const centro = enElAnio(p.fecha, anio);
    const params = new URLSearchParams({
      latitude: redondearCoordenada(p.lat).toFixed(2),
      longitude: redondearCoordenada(p.lon).toFixed(2),
      start_date: isoDia(centro - margen * DIA_MS),
      end_date: isoDia(centro + margen * DIA_MS),
      hourly: VARIABLES.join(","),
      timezone: "Europe/Madrid",
    });
    if (p.clave) params.set("apikey", p.clave);
    out.push({ anio, url: `${hostOpenMeteo("archive-api", p.clave)}/v1/archive?${params}` });
  }
  return out;
}

const aMin = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const deMin = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const num = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);

function mediana(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const o = [...xs].sort((a, b) => a - b);
  const k = Math.floor(o.length / 2);
  return o.length % 2 ? o[k]! : (o[k - 1]! + o[k]!) / 2;
}

interface DiaDeLaVentana {
  min: number;
  max: number;
  medio: number;
  humedad: number | null;
  viento: number | null;
}

/** De una respuesta del archivo, cada día con sus horas de la ventana (de la hora en punto de la salida a la llegada). */
function diasDe(json: unknown, desde: number, hasta: number): DiaDeLaVentana[] {
  const h = (json as { hourly?: Record<string, unknown> } | null)?.hourly;
  if (!h || !Array.isArray(h.time)) return [];
  const t = h.temperature_2m as unknown[];
  const hr = h.relative_humidity_2m as unknown[];
  const v = h.wind_speed_10m as unknown[];
  const porDia = new Map<string, { t: number[]; hr: number[]; v: number[] }>();
  (h.time as unknown[]).forEach((x, i) => {
    if (typeof x !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(x)) return;
    const m = aMin(x.slice(11, 16));
    if (m < desde || m > hasta) return;
    const temp = num(t?.[i]);
    if (temp === null) return;
    const d = porDia.get(x.slice(0, 10)) ?? { t: [], hr: [], v: [] };
    d.t.push(temp);
    const hu = num(hr?.[i]);
    if (hu !== null) d.hr.push(hu);
    const vi = num(v?.[i]);
    if (vi !== null) d.v.push(vi);
    porDia.set(x.slice(0, 10), d);
  });
  return [...porDia.values()].map((d) => ({
    min: Math.min(...d.t),
    max: Math.max(...d.t),
    medio: d.t.reduce((a, b) => a + b, 0) / d.t.length,
    humedad: d.hr.length ? d.hr.reduce((a, b) => a + b, 0) / d.hr.length : null,
    viento: d.v.length ? Math.max(...d.v) : null,
  }));
}

/** Los años que trae una respuesta (para la nota). */
const anioDe = (json: unknown): number | null => {
  const t = (json as { hourly?: { time?: unknown[] } } | null)?.hourly?.time?.[0];
  return typeof t === "string" ? Number(t.slice(0, 4)) : null;
};

/**
 * Las respuestas del archivo (una por año, `consultasDelClimaTipico`) → lo típico de la
 * ventana de la carrera, o null si no llega a la mitad de los días que se pidieron.
 */
export function climaTipicoDeLasRespuestas(
  respuestas: readonly unknown[],
  v: { fecha: string; hora: string | null; duracionMin: number | null },
  margenDias: number = MARGEN_DIAS,
): ClimaTipico | null {
  const salida = v.hora && /^([01]\d|2[0-3]):[0-5]\d$/.test(v.hora) ? v.hora : "09:00";
  const desde = Math.floor(aMin(salida) / 60) * 60;
  const hasta = aMin(salida) + (v.duracionMin ?? 240);
  const dias = respuestas.flatMap((r) => diasDe(r, desde, hasta));
  const pedidos = respuestas.length * (2 * margenDias + 1);
  if (dias.length === 0 || dias.length * 2 < pedidos) return null;
  const r0 = (x: number | null) => (x === null ? null : Math.round(x));
  const anios = respuestas.map(anioDe).filter((x): x is number => x !== null);
  const [d, m] = [Number(v.fecha.slice(8, 10)), mesDeLaFecha(v.fecha)];
  const llegada = deMin(hasta);
  return {
    mes: m,
    aire_min_c: r0(mediana(dias.map((x) => x.min))),
    aire_max_c: r0(mediana(dias.map((x) => x.max))),
    aire_medio_c: r0(mediana(dias.map((x) => x.medio))),
    agua_c: null,
    viento_kmh: r0(mediana(dias.flatMap((x) => (x.viento === null ? [] : [x.viento])))),
    humedad_pct: r0(mediana(dias.flatMap((x) => (x.humedad === null ? [] : [x.humedad])))),
    nota:
      `Mediana de ${Math.min(...anios)}–${Math.max(...anios)} (ERA5, archivo de Open-Meteo, CC BY 4.0), ` +
      `${margenDias} días a cada lado del ${d} de ${m}, de ${deMin(desde)} a ${llegada}: lo habitual, no es una previsión.`,
  };
}
